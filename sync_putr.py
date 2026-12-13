import html
import json
import re
import subprocess
from datetime import datetime, timezone, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright

PUTR_SATKER_EXACT = [
    "dinas pekerjaan umum dan tata ruang",
    "dinas putr",
    "pekerjaan umum dan tata ruang",
    "dputr",
    "uptd wilayah",
    "bidang bina marga",
    "bidang sumber daya air",
    "bidang tata ruang",
    "bidang penataan bangunan"
]

NON_PUTR_HINTS = [
    "rumah sakit", "rsud", "puskesmas", "dinas kesehatan",
    "sdn ", "smpn ", "sekolah", "dinas pendidikan",
    "dinas pertanian", "dinas perikanan", "dinas sosial",
    "dinas perhubungan", "dishub", "dinas lingkungan hidup",
    "satpol pp", "dprd", "sekretariat daerah", "kecamatan ",
    "kelurahan ", "bappeda", "bkpsdm", "inspektorat", "bapenda",
    "disperkim", "perumahan dan kawasan permukiman"
]

PUTR_WORK_HINTS = [
    "jalan", "jembatan", "irigasi", "drainase", "talud", "tpt", "tembok penahan",
    "sungai", "bendung", "embung", "saluran", "tata ruang", "rdtr", "rtrw",
    "aspal", "hotmix", "beton", "rigid", "peningkatan", "rehabilitasi", "pemeliharaan",
    "rekonstruksi", "preservasi", "trotoar", "gorong-gorong", "box culvert", "bronjong",
    "gedung", "bangunan", "kantor", "pengawasan", "perencanaan", "ded", "konsultan",
    "air bersih", "spam", "sanitasi", "ipal", "spald", "sempadan", "kawasan"
]

MONTH_MAP = {
    "januari": 1, "jan": 1, "februari": 2, "feb": 2, "maret": 3, "mar": 3,
    "april": 4, "apr": 4, "mei": 5, "juni": 6, "jun": 6, "juli": 7, "jul": 7,
    "agustus": 8, "agu": 8, "ags": 8, "september": 9, "sep": 9,
    "oktober": 10, "okt": 10, "november": 11, "nov": 11, "desember": 12, "des": 12
}

def strip_html(text):
    clean = re.sub(r"<[^>]*>", " ", str(text or ""))
    return re.sub(r"\s+", " ", html.unescape(clean)).strip()

def parse_idr(val):
    if isinstance(val, (int, float)):
        return int(round(val))
    s = str(val or "").strip()
    if not s or "belum dibuat" in s.lower():
        return 0
    m = re.search(r"([\d.,]+)\s*(miliar|m|juta|jt|ribu|rb)\b", s, re.I)
    if m:
        num_str = m.group(1)
        if "," in num_str and "." in num_str:
            num_str = num_str.replace(".", "").replace(",", ".")
        elif "," in num_str:
            num_str = num_str.replace(",", ".")
        elif num_str.count(".") > 1:
            num_str = num_str.replace(".", "")
        try:
            num = float(num_str)
        except ValueError:
            return 0
        unit = m.group(2).lower()
        if unit in ("miliar", "m"):
            num *= 1_000_000_000
        elif unit in ("juta", "jt"):
            num *= 1_000_000
        elif unit in ("ribu", "rb"):
            num *= 1_000
        return int(round(num))
    s_clean = re.sub(r"[,.]00\b", "", s)
    digits = "".join(ch for ch in s_clean if ch.isdigit())
    return int(digits) if len(digits) >= 5 else 0

def infer_bidang(text):
    t = text.lower()
    if any(w in t for w in ["jalan", "jembatan", "preservasi", "rekonstruksi", "hotmix", "aspal", "tpt", "talud", "bronjong", "pju", "bina marga", "ruas"]):
        return "Bina Marga"
    if any(w in t for w in ["irigasi", "bendung", "embung", "sungai", "tanggul", "air baku", "spam", "sda", "sumber daya air", "pengairan", "drainase"]):
        return "Sumber Daya Air"
    if any(w in t for w in ["tata ruang", "rdtr", "rtrw", "zonasi"]):
        return "Tata Ruang"
    return "Cipta Karya"

def extract_dates(text):
    found = []
    for m in re.finditer(r"(\d{1,2})\s+([a-zA-Z]+)\s+(202[456])", text):
        d = int(m.group(1))
        mon = MONTH_MAP.get(m.group(2).lower())
        y = int(m.group(3))
        if mon and 1 <= d <= 31:
            try:
                found.append(datetime(y, mon, d))
            except ValueError:
                pass
    return found

def enrich_package_spse(context, base_section, kode, hps_val):
    if base_section == "lelang":
        ann_paths = [f"/cianjurkab/lelang/{kode}/pengumumanlelang"]
        win_paths = [f"/cianjurkab/evaluasi/{kode}/pemenang", f"/cianjurkab/evaluasi/{kode}/pemenangberkontrak", f"/cianjurkab/evaluasi/{kode}/hasil"]
        sch_paths = [f"/cianjurkab/lelang/{kode}/jadwal"]
    else:
        ann_paths = [f"/cianjurkab/pl/{kode}/pengumumanpl", f"/cianjurkab/nontender/{kode}/pengumumanpl"]
        win_paths = [f"/cianjurkab/evaluasi/{kode}/pemenangpl", f"/cianjurkab/pl/{kode}/pemenang", f"/cianjurkab/pl/{kode}/hasil"]
        sch_paths = [f"/cianjurkab/pl/{kode}/jadwal"]

    is_putr = None
    tgl_detail = None
    pemenang = ""
    kontrak_detail = 0
    durasi_hari = None
    jeda_awal_hari = None

    for dp in ann_paths:
        try:
            resp = context.request.get(f"https://spse.inaproc.id{dp}", timeout=5000)
            if resp.status != 200:
                continue
            body_text = strip_html(resp.text())
            lower_text = body_text.lower()
            if any(m in lower_text for m in PUTR_SATKER_EXACT):
                is_putr = True
                tgl_m = re.search(r"(\d{1,2}\s+[a-zA-Z]+\s+202[56])", body_text)
                tgl_detail = tgl_m.group(1).title() if tgl_m else None
                break
            if "satuan kerja" in lower_text or "k/l/pd" in lower_text:
                return False, None, "", 0, None, None
        except Exception:
            continue

    if is_putr is False:
        return False, None, "", 0, None, None

    # Ekstrak nama CV/PT pemenang & nilai kontrak aktual dari halaman pemenang/hasil
    for wp in win_paths:
        try:
            resp = context.request.get(f"https://spse.inaproc.id{wp}", timeout=4500)
            if resp.status != 200:
                continue
            raw_html = resp.text()
            body_text = strip_html(raw_html)
            cv_m = re.search(r"\b((?:CV|PT|KOPERASI|FIRMA)\.?\s+[A-Z0-9][A-Z0-9\s.,&'\-]{2,65}?)(?=\s+(?:NPWP|Jl\.|Jalan|Kab\.|Kota|Rp\.|\d{2}\.\d{3}|Harga|Pemenang|Negosiasi|$))", body_text)
            if cv_m:
                cand = re.sub(r"\s+", " ", cv_m.group(1)).strip(" ,.-")
                if "kode paket" not in cand.lower() and "nama paket" not in cand.lower():
                    pemenang = cand
            rp_matches = [parse_idr(x) for x in re.findall(r"Rp\.?\s*[\d.,]+", body_text)]
            valid_rp = [v for v in rp_matches if hps_val > 0 and int(hps_val * 0.5) <= v <= int(hps_val * 1.05) and v != hps_val]
            if valid_rp:
                kontrak_detail = min(valid_rp)
            if pemenang or kontrak_detail:
                break
        except Exception:
            continue

    # Ekstrak durasi jadwal tahapan dari tab jadwal
    for sp in sch_paths:
        try:
            resp = context.request.get(f"https://spse.inaproc.id{sp}", timeout=4500)
            if resp.status != 200:
                continue
            dates = extract_dates(strip_html(resp.text()))
            if len(dates) >= 2:
                durasi_hari = max(0, (max(dates) - min(dates)).days)
                jeda_awal_hari = max(0, (dates[1] - dates[0]).days)
                break
        except Exception:
            continue

    return is_putr, tgl_detail, pemenang, kontrak_detail, durasi_hari, jeda_awal_hari

def scrape_spse_fast(years=("2025", "2026")):
    items = []
    seen_codes = set()
    captured_rows = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--disable-blink-features=AutomationControlled"]
        )
        context = browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            locale="id-ID",
            timezone_id="Asia/Jakarta",
        )
        page = context.new_page()

        def handle_response(resp):
            if "/cianjurkab/dt/" in resp.url and resp.status == 200:
                try:
                    data = resp.json()
                    rows = data.get("data") if isinstance(data, dict) else []
                    if rows:
                        captured_rows.extend(rows)
                except Exception:
                    pass

        page.on("response", handle_response)

        sections = [
            ("lelang", "Tender", ["lelang"]),
            ("pl", "Non-Tender / PL", ["pl", "nontender"]),
        ]

        for base_sec, jenis_label, paths in sections:
            for yr in years:
                captured_rows.clear()
                for path_slug in paths:
                    if captured_rows:
                        break
                    target_url = f"https://spse.inaproc.id/cianjurkab/{path_slug}?tahun={yr}"
                    try:
                        page.goto(target_url, wait_until="networkidle", timeout=30000)
                        page.wait_for_timeout(1500)
                    except Exception:
                        continue

                    try:
                        yr_select = page.locator("select#tahun, select[name='tahun']").first
                        if yr_select.count() > 0 and yr_select.input_value() != yr:
                            captured_rows.clear()
                            yr_select.select_option(yr)
                            page.wait_for_timeout(1500)
                    except Exception:
                        pass

                    try:
                        select_len = page.locator("select[name$='_length']").first
                        if select_len.count() > 0:
                            select_len.select_option("100")
                            page.wait_for_timeout(1500)
                    except Exception:
                        pass

                    if base_sec == "pl":
                        try:
                            search_box = page.locator("input[type='search']").first
                            if search_box.count() > 0:
                                for kw in ["Pekerjaan Umum", "PUTR", "Jalan", "Irigasi", "Jembatan", "Tata Ruang", "RDTR", "Drainase", "Talud", "TPT", "Rehabilitasi", "Peningkatan", "Pemeliharaan", "Pengawasan", "Perencanaan", "Saluran", "Gedung", "Bendung"]:
                                    search_box.fill(kw)
                                    page.wait_for_timeout(1200)
                        except Exception:
                            pass

                print(f"{jenis_label} TA {yr}: {len(captured_rows)} baris kandidat tertangkap")

                for row in captured_rows:
                    cells = [strip_html(c) for c in (row if isinstance(row, list) else row.values())]
                    if len(cells) < 5:
                        continue
                    kode = cells[0]
                    nama = cells[1].lstrip(",").strip()
                    tahapan = cells[3] or "Proses Pengadaan"
                    hps = parse_idr(cells[4])
                    kategori_ta = cells[8] if len(cells) > 8 else f"TA {yr}"
                    peserta_str = cells[9] if len(cells) > 9 else "0"
                    kontrak_str = cells[10] if len(cells) > 10 else ""

                    if not kode or not nama or kode in seen_codes:
                        continue

                    lower_all = f"{nama} {kategori_ta}".lower()
                    if any(h in lower_all for h in NON_PUTR_HINTS):
                        continue
                    if not any(w in lower_all for w in PUTR_WORK_HINTS):
                        continue

                    is_putr, tgl_detail, pemenang, kontrak_detail, durasi_hari, jeda_awal_hari = enrich_package_spse(context, base_sec, kode, hps)
                    if is_putr is False:
                        continue
                    if is_putr is None and not any(k in lower_all for k in ["rdtr", "rtrw", "bina marga", "sumber daya air", "tata ruang", "pekerjaan umum", "putr"]):
                        continue

                    seen_codes.add(kode)
                    peserta = int("".join(ch for ch in peserta_str if ch.isdigit()) or 0)
                    penawaran = parse_idr(kontrak_str)
                    if hps > 0 and penawaran > hps * 5:
                        penawaran = penawaran // 100
                    if penawaran == 0 and kontrak_detail > 0:
                        penawaran = kontrak_detail

                    ta_match = re.search(r"202[56]", kategori_ta)
                    tahun_paket = ta_match.group(0) if ta_match else yr

                    items.append({
                        "kode": kode,
                        "tanggal": tgl_detail or f"TA {tahun_paket}",
                        "nama": nama,
                        "bidang": infer_bidang(lower_all),
                        "jenis": jenis_label,
                        "tahapan": tahapan,
                        "pagu": hps,
                        "hps": hps,
                        "penawaran": penawaran,
                        "peserta": peserta,
                        "pemenang": pemenang,
                        "durasiHari": durasi_hari,
                        "jedaAwalHari": jeda_awal_hari,
                        "adendum": 0,
                        "gagalUlang": bool(re.search(r"gagal|ulang", f"{nama} {tahapan}", re.I)),
                    })

                print(f"  -> Total PUTR terkumpul sementara: {len(items)}")

        browser.close()
    return items

repo_dir = Path("/opt/ews-cianjur")
subprocess.run(["git", "-C", str(repo_dir), "pull", "--rebase"], check=False)

collected = scrape_spse_fast(("2025", "2026"))

json_path = repo_dir / "public" / "data" / "data-putr.json"
json_path.parent.mkdir(parents=True, exist_ok=True)
existing = {}
if json_path.exists():
    try:
        existing = json.loads(json_path.read_text(encoding="utf-8"))
    except Exception:
        existing = {}

wib = timezone(timedelta(hours=7))
existing["updatedAt"] = datetime.now(wib).isoformat()

if collected:
    existing["source"] = "SPSE INAPROC Kabupaten Cianjur (TA 2025–2026) — Khusus Dinas PUTR"
# ews_merge_guard: gabungkan paket lama & baru agar jumlah paket tidak menyusut saat SPSE timeout
try:
    if json_path.exists():
        old_payload = json.loads(json_path.read_text(encoding="utf-8"))
        old_items = old_payload.get("items", []) if isinstance(old_payload, dict) else []
        merged_map = {str(x.get("kode")): x for x in old_items if x.get("kode")}
        for x in collected:
            if x.get("kode"):
                merged_map[str(x.get("kode"))] = x
        collected = list(merged_map.values())
except Exception as _merge_err:
    print("Peringatan merge:", _merge_err)

    existing["items"] = collected
    print(f"Total paket asli PUTR (TA 2025 & 2026) tersimpan: {len(collected)}")
else:
    existing.setdefault("source", "Dataset Terverifikasi Dinas PUTR Kabupaten Cianjur")
    existing.setdefault("items", [])
    print("Tidak ada paket baru lolos filter.")

json_path.write_text(json.dumps(existing, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
