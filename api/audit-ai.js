const aiCache = new Map();

function buildLocalAudit(pkg, metrics) {
  const nama = String(pkg.nama || '');
  const bidang = String(pkg.bidang || 'Dinas PUTR');
  const jenis = String(pkg.jenis || '');
  const tahapan = String(pkg.tahapan || '');
  const pemenang = String(pkg.pemenang || '').trim();
  const pagu = Number(pkg.pagu || 0);
  const hps = Number(pkg.hps || pagu || 0);
  const penawaran = Number(pkg.penawaran || 0);
  const peserta = Number(pkg.peserta || 0);
  const durasi = pkg.durasiHari != null ? Number(pkg.durasiHari) : null;
  const sameWinnerCount = Number(metrics?.sameWinnerCount || 0);

  const isNonTender = /non-tender|pl/i.test(jenis);
  const isUlang = Boolean(pkg.gagalUlang) || /ulang|batal/i.test(nama + ' ' + tahapan);
  const isJalanJembatan = /jalan|jembatan|aspal|hotmix|beton|rigid|preservasi|trotoar|simpang/i.test(nama + ' ' + bidang);
  const isSumberDayaAir = /irigasi|sungai|drainase|bendung|embung|tpt|tebing|banjir|saluran|air bersih|spam/i.test(nama + ' ' + bidang);
  const isGedung = /gedung|bangunan|kantor|sekolah|puskesmas|rumah|aula|pagar|renovasi/i.test(nama + ' ' + bidang);
  const isKonsultan = /konsultan|perencanaan|pengawasan|ded|fs|studi|kajian|review|desain|supervisi/i.test(nama + ' ' + jenis);

  const ratio = (hps > 0 && penawaran > 0) ? ((hps - penawaran) / hps) * 100 : null;
  const isBelow80 = (hps > 0 && penawaran > 0) ? (penawaran < hps * 0.8) : false;
  const isNearHps = (ratio !== null && ratio >= 0 && ratio < 1.0);
  const fmtRp = (v) => `Rp ${Number(v || 0).toLocaleString('id-ID')}`;

  const hipotesis = [];
  if (ratio !== null) {
    if (isNearHps) {
      hipotesis.push(`Hipotesis Penawaran Terkondisi / Pendampingan HPS: Nilai terkoreksi (${fmtRp(penawaran)}) hanya berselisih ${ratio.toFixed(2)}% dari HPS (${fmtRp(hps)}). Deviasi di bawah 1% mengindikasikan minimnya kompetisi harga riil atau potensi kebocoran rincian HPS.`);
    } else if (isBelow80) {
      hipotesis.push(`Hipotesis Penawaran Banting Harga (Predatory Pricing): Penawaran turun ${ratio.toFixed(2)}% di bawah 80% HPS (${fmtRp(penawaran)} vs ${fmtRp(hps)}), berisiko memicu penurunan kualitas material atau keterlambatan pelaksanaan fisik.`);
    } else {
      hipotesis.push(`Hipotesis Efisiensi Harga Wajar: Penawaran terkoreksi sebesar ${fmtRp(penawaran)} menghasilkan efisiensi ${ratio.toFixed(2)}% dari HPS (${fmtRp(hps)}), berada dalam rentang kewajaran kompetisi pasar.`);
    }
  } else {
    hipotesis.push(`Hipotesis Tahap Pra-Kontrak: Paket "${nama}" (${fmtRp(hps || pagu)}) berstatus "${tahapan || 'Berjalan'}" sehingga nilai kontrak final belum terbentuk di SPSE; pengawasan difokuskan pada kertas kerja HPS dan dokumen pemilihan.`);
  }

  if (isUlang) {
    hipotesis.push(`Hipotesis Kegagalan Evaluasi / Revisi Dokumen Pemilihan: Status pengadaan ulang menandakan adanya ketidaksesuaian kualifikasi peserta pada tahap sebelumnya atau perlunya peninjauan ulang spesifikasi teknis dan kewajaran HPS.`);
  } else if ((durasi !== null && durasi <= 2) || (peserta === 1 && !/batal/i.test(tahapan))) {
    hipotesis.push(`Hipotesis Penyempitan Jendela Kompetisi: ${durasi !== null ? `Durasi tahapan singkat (${durasi} hari)` : 'Partisipasi peserta tunggal (1 penyedia)'} berpotensi membatasi kesempatan penyedia kompeten lainnya untuk menyusun penawaran optimal.`);
  }

  if (pemenang && sameWinnerCount > 1) {
    hipotesis.push(`Hipotesis Konsentrasi Pekerjaan & Kapasitas Teknis: Penyedia ${pemenang} tercatat memenangkan ${sameWinnerCount} paket di Dinas PUTR; perlu verifikasi Sisa Kemampuan Paket (SKP) dan potensi pengalihan pekerjaan utama.`);
  }

  const hukum = [];
  if (isJalanJembatan || isSumberDayaAir || isGedung) {
    const subSektor = isJalanJembatan ? 'Infrastruktur Jalan & Jembatan' : isSumberDayaAir ? 'Sumber Daya Air & Drainase' : 'Bangunan Gedung Negara';
    hukum.push(`Permen PUPR No. 8 Tahun 2023 tentang Pedoman Penyusunan Perkiraan Biaya Pekerjaan Konstruksi Bidang PUPR — acuan validasi Analisa Harga Satuan Pekerjaan (AHSP) sektor ${subSektor}.`);
    hukum.push(`UU No. 2 Tahun 2017 tentang Jasa Konstruksi jo. UU No. 6 Tahun 2023 — mewajibkan kesesuaian Subklasifikasi SBU, SKK personel manajerial, serta melarang pengalihan pekerjaan utama.`);
  } else if (isKonsultan) {
    hukum.push(`Kepmen PUPR No. 524/KPTS/M/2022 tentang Besaran Remunerasi Minimal Tenaga Kerja Konstruksi — tolok ukur kewajaran biaya langsung personel (billing rate) tenaga ahli.`);
    hukum.push(`Peraturan LKPP No. 12 Tahun 2021 (Lampiran II Pedoman Jasa Konsultansi) — mengatur pembuktian kualifikasi tenaga ahli dan kewajaran biaya langsung non-personel.`);
  }

  if (isNonTender) {
    hukum.push(`Pasal 38 & Pasal 40 Perpres No. 16 Tahun 2018 jo. Perpres No. 46 Tahun 2025 — mengatur batasan nilai Pengadaan Langsung serta larangan memecah paket untuk menghindari Tender/Seleksi (Pasal 20).`);
  } else {
    hukum.push(`Pasal 38 & Pasal 50 Perpres No. 16 Tahun 2018 jo. Perpres No. 46 Tahun 2025 — mengatur evaluasi penawaran Tender/Seleksi serta larangan persekongkolan (Pasal 7 & Pasal 22 UU No. 5 Tahun 1999).`);
  }

  hukum.push(
    isBelow80
      ? `Surat Edaran Kepala LKPP No. 4 Tahun 2022 — mewajibkan klarifikasi harga satuan dasar untuk penawaran di bawah 80% HPS dan kenaikan Jaminan Pelaksanaan menjadi 5% dari total HPS.`
      : `PP No. 60 Tahun 2008 (SPIP) & Pasal 52–56 Perpres No. 16/2018 jo. Perpres No. 46/2025 — dasar pengendalian pelaksanaan kontrak oleh PPK dan pengawasan intern Inspektorat Daerah Kabupaten Cianjur.`
  );

  const tindakLanjut = [];
  if (isBelow80) {
    tindakLanjut.push(`Pokja Pemilihan melakukan klarifikasi harga satuan dasar sesuai SE LKPP No. 4 Tahun 2022, dan PPK memastikan Jaminan Pelaksanaan sebesar 5% dari HPS (${fmtRp(hps * 0.05)}).`);
  } else if (isNearHps) {
    tindakLanjut.push(`PPK dan Pejabat Pengadaan/Pokja melampirkan kertas kerja survei harga pasar penyusunan HPS (Pasal 26 Perpres 46/2025) serta berita acara klarifikasi/negosiasi harga.`);
  }
  if (pemenang && sameWinnerCount > 1) {
    tindakLanjut.push(`PPK memverifikasi Sisa Kemampuan Paket (SKP) ${pemenang}, personel lapangan yang berbeda antar-paket, dan bukti kepemilikan/sewa peralatan utama saat Rapat Persiapan Pelaksanaan Kontrak (PCM).`);
  }
  tindakLanjut.push(
    isKonsultan
      ? `PPK memeriksa daftar hadir, penugasan nyata tenaga ahli bersertifikat (SKK), dan kesesuaian produk laporan terhadap KAK sebelum pencairan termin.`
      : `PPK dan Konsultan Pengawas melaksanakan pengujian mutu material sebelum pekerjaan fisik dilaksanakan serta memantau deviasi kurva-S mingguan.`
  );

  return { source: 'smart-audit-fallback', hipotesis, hukum, tindakLanjut };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { pkg, metrics } = req.body || {};
  if (!pkg || !pkg.kode) {
    return res.status(400).json({ error: 'Data paket tidak lengkap' });
  }

  const cacheKey = `${pkg.kode}_${pkg.tahapan || ''}_${pkg.penawaran || ''}_${metrics?.sameWinnerCount || 0}`;
  if (aiCache.has(cacheKey)) {
    return res.status(200).json(aiCache.get(cacheKey));
  }

  // Membaca GEMINI_API_KEY yang sudah Anda simpan di Environment Variables Vercel
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const localRes = buildLocalAudit(pkg, metrics);
    aiCache.set(cacheKey, localRes);
    return res.status(200).json(localRes);
  }

  const prompt = `Anda adalah Auditor Pengadaan Barang/Jasa Pemerintah (APIP / Inspektorat) ahli untuk Dinas PUTR Kabupaten Cianjur (TA 2025-2026).
Analisis paket pengadaan berikut secara SPESIFIK dan KONTEKSTUAL berdasarkan angka dan fakta paket ini saja (hindari kalimat template umum):

- Kode Paket: ${pkg.kode}
- Nama Paket: ${pkg.nama}
- Bidang: ${pkg.bidang || 'PUTR'}
- Jenis Pengadaan: ${pkg.jenis || '-'}
- Tahapan Saat Ini: ${pkg.tahapan || '-'}
- Pagu Anggaran: Rp ${Number(pkg.pagu || 0).toLocaleString('id-ID')}
- Nilai HPS: Rp ${Number(pkg.hps || 0).toLocaleString('id-ID')}
- Penawaran Terkoreksi / Kontrak: Rp ${Number(pkg.penawaran || 0).toLocaleString('id-ID')}
- Selisih HPS: ${metrics?.ratioText || 'Belum tersedia'}
- Jumlah Peserta: ${pkg.peserta || 0}
- Durasi Tahapan: ${pkg.durasiHari ?? 'Tidak tercatat'} hari
- Penyedia Pemenang: ${pkg.pemenang || 'Belum ditetapkan'} (Memenangkan ${metrics?.sameWinnerCount || 0} paket di PUTR)
- Indikator Terdeteksi (Kolom D-H): ${JSON.stringify(metrics?.alerts || [])}

Kembalikan HANYA JSON valid dengan struktur:
{
  "hipotesis": ["2-3 poin hipotesis analitis spesifik yang menyebut angka dan nama paket ini"],
  "hukum": ["3 poin dasar hukum Indonesia yang paling relevan dengan jenis pekerjaan (Konstruksi/Konsultansi/Barang) dan temuan paket ini (misal Perpres 16/2018 jo. Perpres 46/2025, PerLKPP 12/2021, SE LKPP 4/2022, Permen PUPR 8/2023, Kepmen PUPR 524/2022, UU 2/2017 Jasa Konstruksi, UU 5/1999 Persaingan Usaha, atau PP 60/2008 SPIP) beserta alasan penerapannya"],
  "tindakLanjut": ["2-3 langkah pemeriksaan konkret bagi PPK, Pokja Pemilihan, atau Inspektorat khusus untuk paket ini"]
}`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const json = await response.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText);

    if (Array.isArray(parsed.hipotesis) && parsed.hipotesis.length > 0) {
      const result = {
        source: 'gemini-ai',
        hipotesis: parsed.hipotesis,
        hukum: Array.isArray(parsed.hukum) ? parsed.hukum : [],
        tindakLanjut: Array.isArray(parsed.tindakLanjut) ? parsed.tindakLanjut : []
      };
      aiCache.set(cacheKey, result);
      return res.status(200).json(result);
    }
    throw new Error('Format JSON AI kosong');
  } catch (err) {
    const fallbackRes = buildLocalAudit(pkg, metrics);
    aiCache.set(cacheKey, fallbackRes);
    return res.status(200).json(fallbackRes);
  }
}
