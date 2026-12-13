const fs = require('fs');
const path = require('path');

const BASE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  'Connection': 'keep-alive'
};

function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRupiah(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  const mMatch = s.match(/([0-9.,]+)\s*(M|Miliar|Milyar)/i);
  if (mMatch) {
    const num = parseFloat(mMatch[1].replace(/\./g, '').replace(',', '.')) || 0;
    return Math.round(num * 1e9);
  }
  const jtMatch = s.match(/([0-9.,]+)\s*(Jt|Juta)/i);
  if (jtMatch) {
    const num = parseFloat(jtMatch[1].replace(/\./g, '').replace(',', '.')) || 0;
    return Math.round(num * 1e6);
  }
  const cleaned = s.replace(/Rp\.?/gi, '').replace(/,[0-9]{1,2}$/, '').replace(/[^0-9]/g, '');
  return Number(cleaned) || 0;
}

function guessBidang(nama) {
  const n = String(nama || '').toLowerCase();
  if (/(jalan|jembatan|aspal|beton|hotmix|ruas|bina marga|trotoar|pelebaran|rekonstruksi jalan|pemeliharaan jalan)/i.test(n)) {
    return 'Bina Marga';
  }
  if (/(irigasi|sungai|drainase|bendung|embung|air baku|bronjong|tebing|tpt|saluran|sumber daya air|banjir)/i.test(n)) {
    return 'Sumber Daya Air';
  }
  if (/(gedung|bangunan|kantor|puskesmas|sekolah|pasar|cipta karya|sanitasi|spam|rth|taman|alun|air bersih)/i.test(n)) {
    return 'Cipta Karya';
  }
  if (/(rdtr|rtrw|tata ruang|peta|zonasi|kawasan strategis|perencanaan ruang|tata bangunan)/i.test(n)) {
    return 'Tata Ruang';
  }
  return 'Bina Marga';
}

function normalizeDate(str) {
  const s = String(str || '').trim();
  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmySlash = s.match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (dmySlash) {
    return `${dmySlash[3]}-${dmySlash[2].padStart(2, '0')}-${dmySlash[1].padStart(2, '0')}`;
  }

  const months = {
    januari: '01', jan: '01', februari: '02', feb: '02', maret: '03', mar: '03',
    april: '04', apr: '04', mei: '05', juni: '06', jun: '06', juli: '07', jul: '07',
    agustus: '08', agu: '08', agt: '08', september: '09', sep: '09',
    oktober: '10', okt: '10', november: '11', nov: '11', desember: '12', des: '12'
  };
  const idMatch = s.match(/(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/);
  if (idMatch) {
    const d = idMatch[1].padStart(2, '0');
    const m = months[idMatch[2].toLowerCase()] || '01';
    return `${idMatch[3]}-${m}-${d}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function isPutrPackage(text) {
  return /(putr|pekerjaan umum|tata ruang|binamarga|bina marga|cipta karya|sumber daya air)/i.test(String(text || ''));
}

function parseSpseRows(rows, jenisLabel) {
  const items = [];
  for (const row of rows) {
    const rawCells = Array.isArray(row) ? row : Object.values(row);
    const cells = rawCells.map(stripTags);
    if (cells.length < 3) continue;

    const kodeMatch = cells[0].match(/\d{5,}/);
    const kode = kodeMatch ? kodeMatch[0] : cells[0];
    if (!kode) continue;

    const namaRaw = cells[1] || '';
    const instansi = cells[2] || 'Pemerintah Daerah Kabupaten Cianjur';
    const tahapan = cells[3] || 'Proses Pemilihan';
    const hpsText = cells[4] || cells[3] || '';
    const hps = parseRupiah(hpsText);

    const joined = `${namaRaw} ${instansi} ${tahapan}`;
    const gagalUlang = /(tender ulang|seleksi ulang|gagal|ulang)/i.test(joined);
    const adendumMatch = joined.match(/adendum\s*(\d+)/i);
    const adendum = adendumMatch ? Number(adendumMatch[1]) : (/adendum/i.test(joined) ? 1 : 0);

    items.push({
      kode,
      tanggal: normalizeDate(cells.join(' ')),
      nama: namaRaw.replace(/\[.*?\]/g, '').trim() || `Paket ${kode}`,
      instansi,
      isPutr: isPutrPackage(`${namaRaw} ${instansi}`),
      bidang: guessBidang(namaRaw),
      jenis: jenisLabel,
      tahapan,
      pagu: hps,
      hps,
      penawaran: 0,
      peserta: 0,
      adendum,
      gagalUlang
    });
  }
  return items;
}

function extractHtmlTableRows(html) {
  const rows = [];
  const trMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trMatches) {
    if (/<th/i.test(tr)) continue;
    const tds = tr.match(/<td[\s\S]*?<\/td>/gi) || [];
    if (tds.length >= 3) rows.push(tds);
  }
  return rows;
}

// Ambil sesi cookie SPSE dulu (banyak portal SPSE mewajibkan session cookie + CSRF/DataTables params)
async function fetchWithSpseSession(baseHost, pagePath, dtEndpoints, jenisLabel) {
  const pageUrl = `${baseHost}${pagePath}`;
  const pageResp = await fetch(pageUrl, {
    headers: {
      ...BASE_HEADERS,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    },
    signal: AbortSignal.timeout(9000)
  });

  if (!pageResp.ok) {
    throw new Error(`HTTP ${pageResp.status} pada ${pageUrl}`);
  }

  // Kumpulkan Set-Cookie jika tersedia
  let cookieHeader = '';
  if (typeof pageResp.headers.getSetCookie === 'function') {
    const cookies = pageResp.headers.getSetCookie();
    cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');
  } else {
    const rawCookie = pageResp.headers.get('set-cookie');
    if (rawCookie) {
      cookieHeader = rawCookie.split(',').map(c => c.split(';')[0].trim()).join('; ');
    }
  }

  const pageHtml = await pageResp.text();

  // Cari authenticityToken / csrf token jika ada di HTML SPSE
  const tokenMatch = pageHtml.match(/authenticityToken['"\s:=]+([a-zA-Z0-9_-]{16,})/i)
    || pageHtml.match(/csrf[_-]?token['"\s:=]+([a-zA-Z0-9_-]{16,})/i);
  const tokenParam = tokenMatch ? `&authenticityToken=${encodeURIComponent(tokenMatch[1])}` : '';

  // 1. Coba endpoint DataTables JSON dengan sesi cookie & Referer asli
  for (const ep of dtEndpoints) {
    try {
      const sep = ep.includes('?') ? '&' : '?';
      const dtUrl = `${baseHost}${ep}${sep}draw=1&start=0&length=150&search[value]=&search[regex]=false${tokenParam}`;
      const dtResp = await fetch(dtUrl, {
        headers: {
          ...BASE_HEADERS,
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'X-Requested-With': 'XMLHttpRequest',
          'Referer': pageUrl,
          ...(cookieHeader ? { 'Cookie': cookieHeader } : {})
        },
        signal: AbortSignal.timeout(9000)
      });

      if (dtResp.ok) {
        const bodyText = await dtResp.text();
        if (bodyText.trim().startsWith('{')) {
          const parsed = JSON.parse(bodyText);
          if (Array.isArray(parsed.data) && parsed.data.length > 0) {
            return {
              items: parseSpseRows(parsed.data, jenisLabel),
              sourceUrl: dtUrl,
              method: 'SPSE DataTables JSON Live'
            };
          }
        }
      }
    } catch {
      // Coba endpoint berikutnya
    }
  }

  // 2. Jika DataTables tidak terbuka, parse tabel HTML langsung dari pageHtml
  const htmlRows = extractHtmlTableRows(pageHtml);
  const htmlItems = parseSpseRows(htmlRows, jenisLabel);
  if (htmlItems.length > 0) {
    return {
      items: htmlItems,
      sourceUrl: pageUrl,
      method: 'SPSE HTML Live'
    };
  }

  throw new Error(`Halaman ${pageUrl} terbuka (${pageHtml.length} bytes), tetapi daftar paket kosong/terproteksi JS.`);
}

// Perkaya detail paket teratas (jumlah peserta & harga terkoreksi) langsung dari halaman pengumuman/peserta SPSE
async function enrichPackageDetails(baseHost, items, maxEnrich = 8) {
  const targets = items.slice(0, maxEnrich);
  await Promise.all(targets.map(async (it) => {
    try {
      const isNon = it.jenis === 'Non-Tender';
      const detailPath = isNon
        ? `/cianjurkab/nontender/${it.kode}/pengumumanpl`
        : `/cianjurkab/lelang/${it.kode}/pengumumanlelang`;
      const r = await fetch(`${baseHost}${detailPath}`, {
        headers: { ...BASE_HEADERS, Accept: 'text/html' },
        signal: AbortSignal.timeout(5500)
      });
      if (!r.ok) return;
      const html = await r.text();
      const plain = stripTags(html);

      const pesertaMatch = plain.match(/Peserta\s*(?:Tender|Lelang|Non-Tender)?\s*[:\-]?\s*(\d+)\s*peserta/i)
        || plain.match(/(\d+)\s*Penyedia/i);
      if (pesertaMatch) it.peserta = Number(pesertaMatch[1]) || it.peserta;

      const tglMatch = plain.match(/Tanggal\s*(?:Pembuatan|Pengumuman)\s*[:\-]?\s*(\d{1,2}\s+[a-zA-Z]+\s+\d{4})/i);
      if (tglMatch) it.tanggal = normalizeDate(tglMatch[1]);

      const hpsDetailMatch = plain.match(/Nilai\s*HPS\s*Paket\s*[:\-]?\s*(Rp\.?\s*[0-9.,]+)/i);
      if (hpsDetailMatch) {
        const val = parseRupiah(hpsDetailMatch[1]);
        if (val > 0) { it.hps = val; if (!it.pagu) it.pagu = val; }
      }
    } catch {
      // Abaikan jika halaman detail lambat
    }
  }));
}

function loadFallbackFile() {
  try {
    const p = path.join(process.cwd(), 'public', 'data', 'data-putr.json');
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return { items: [] };
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const tipe = (req.query.tipe || 'all').toLowerCase(); // 'all' | 'tender' | 'nontender'
  const scope = (req.query.scope || 'putr').toLowerCase(); // 'putr' | 'all'
  const hosts = ['https://spse.inaproc.id', 'https://lpse.cianjurkab.go.id'];

  const tasks = [];
  if (tipe === 'all' || tipe === 'tender') {
    tasks.push({
      jenis: 'Tender',
      pagePath: '/cianjurkab/lelang',
      dtEndpoints: ['/cianjurkab/dt/lelang', '/cianjurkab/dt/tender']
    });
  }
  if (tipe === 'all' || tipe === 'nontender') {
    tasks.push({
      jenis: 'Non-Tender',
      pagePath: '/cianjurkab/nontender',
      dtEndpoints: ['/cianjurkab/dt/pl', '/cianjurkab/dt/nontender']
    });
  }

  const errors = [];
  for (const host of hosts) {
    let hostItems = [];
    let methodUsed = '';

    for (const task of tasks) {
      try {
        const resTask = await fetchWithSpseSession(host, task.pagePath, task.dtEndpoints, task.jenis);
        hostItems = hostItems.concat(resTask.items);
        methodUsed = resTask.method;
      } catch (err) {
        errors.push(`${host}${task.pagePath}: ${err.message}`);
      }
    }

    if (hostItems.length > 0) {
      const putrFiltered = hostItems.filter(x => x.isPutr);
      const finalItems = (scope === 'putr' && putrFiltered.length > 0) ? putrFiltered : hostItems;

      // Perkaya detail peserta & tanggal tayang untuk paket teratas
      await enrichPackageDetails(host, finalItems, 8);

      return res.status(200).json({
        ok: true,
        live: true,
        host,
        method: methodUsed,
        source: `Live ${host.replace('https://', '')} (${methodUsed})`,
        syncedAt: new Date().toISOString(),
        totalAllOpd: hostItems.length,
        totalPutr: putrFiltered.length,
        showingAllOpdFallback: scope === 'putr' && putrFiltered.length === 0,
        items: finalItems
      });
    }
  }

  // Jika WAF portal SPSE memblokir IP cloud Vercel (403/timeout), kembalikan data lokal terverifikasi + info diagnostik jelas
  const fb = loadFallbackFile();
  let fbItems = fb.items || [];
  if (tipe === 'tender') fbItems = fbItems.filter(x => !String(x.jenis).toLowerCase().includes('non'));
  if (tipe === 'nontender') fbItems = fbItems.filter(x => String(x.jenis).toLowerCase().includes('non'));

  return res.status(200).json({
    ok: true,
    live: false,
    fallback: true,
    source: fb.source || 'Dataset Terverifikasi PUTR (WAF LPSE Membatasi IP Cloud)',
    syncedAt: new Date().toISOString(),
    diagnostics: errors,
    warning: `Server LPSE membatasi koneksi langsung dari IP Vercel (${errors[0] || 'akses dibatasi'}). Menampilkan ${fbItems.length} paket terakhir yang tersinkron.`,
    items: fbItems
  });
};
