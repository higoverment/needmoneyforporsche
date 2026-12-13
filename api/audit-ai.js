export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { pkg, metrics } = req.body || {};
  if (!pkg || !pkg.kode) {
    return res.status(400).json({ error: 'Data paket tidak lengkap' });
  }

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
      hipotesis.push(
        `Hipotesis Penawaran Terkondisi / Pendampingan HPS: Pada paket "${nama}", nilai terkoreksi (${fmtRp(penawaran)}) hanya berselisih ${ratio.toFixed(2)}% dari HPS (${fmtRp(hps)}). Deviasi di bawah 1% berpotensi mengindikasikan minimnya kompetisi harga riil atau potensi kebocoran rincian HPS kepada penyedia.`
      );
    } else if (isBelow80) {
      hipotesis.push(
        `Hipotesis Penawaran Banting Harga (Predatory Pricing): Nilai penawaran paket "${nama}" turun ${ratio.toFixed(2)}% di bawah 80% HPS (${fmtRp(penawaran)} vs ${fmtRp(hps)}), sehingga memunculkan risiko penurunan mutu material di lapangan atau keterlambatan penyelesaian akibat tekanan arus kas.`
      );
    } else {
      hipotesis.push(
        `Hipotesis Efisiensi Harga Wajar: Penawaran terkoreksi sebesar ${fmtRp(penawaran)} menghasilkan efisiensi ${ratio.toFixed(2)}% dari HPS (${fmtRp(hps)}), berada dalam rentang kewajaran kompetisi pasar (1%–20% di bawah HPS).`
      );
    }
  } else {
    hipotesis.push(
      `Hipotesis Tahap Pra-Kontrak / Proses Pemilihan: Paket "${nama}" (${fmtRp(hps || pagu)}) berstatus "${tahapan || 'Berjalan'}" sehingga nilai kontrak final belum terbentuk di SPSE; fokus pengawasan diarahkan pada kesesuaian HPS dan dokumen pemilihan.`
    );
  }

  if (isUlang) {
    hipotesis.push(
      `Hipotesis Kegagalan Evaluasi / Revisi Dokumen Pemilihan: Status pengadaan ulang menandakan adanya ketidaklengkapan dokumen kualifikasi peserta pada tahap sebelumnya atau perlunya peninjauan ulang spesifikasi teknis dan kewajaran HPS.`
    );
  } else if ((durasi !== null && durasi <= 2) || (peserta === 1 && !/batal/i.test(tahapan))) {
    hipotesis.push(
      `Hipotesis Penyempitan Jendela Kompetisi: ${durasi !== null ? `Durasi tahapan yang singkat (${durasi} hari)` : 'Partisipasi peserta tunggal (1 penyedia)'} pada paket "${nama}" berpotensi membatasi kesempatan penyedia kompeten lainnya untuk menyusun penawaran optimal.`
    );
  }

  if (pemenang && sameWinnerCount > 1) {
    hipotesis.push(
      `Hipotesis Konsentrasi Pekerjaan & Kapasitas Teknis: Penyedia ${pemenang} tercatat memenangkan ${sameWinnerCount} paket di Dinas PUTR. Perlu diuji kecukupan Sisa Kemampuan Paket (SKP) serta potensi pengalihan pekerjaan utama (pinjam bendera).`
    );
  }

  const hukum = [];
  if (isJalanJembatan || isSumberDayaAir || isGedung) {
    const subSektor = isJalanJembatan ? 'Infrastruktur Jalan & Jembatan' : isSumberDayaAir ? 'Sumber Daya Air & Drainase' : 'Bangunan Gedung Negara';
    hukum.push(
      `Permen PUPR No. 8 Tahun 2023 tentang Pedoman Penyusunan Perkiraan Biaya Pekerjaan Konstruksi Bidang PUPR — mengatur perhitungan Analisa Harga Satuan Pekerjaan (AHSP) sektor ${subSektor} sebagai dasar validasi kewajaran HPS (${fmtRp(hps)}).`
    );
    hukum.push(
      `UU No. 2 Tahun 2017 tentang Jasa Konstruksi jo. UU No. 6 Tahun 2023 (Cipta Kerja) — mewajibkan kesesuaian Subklasifikasi SBU, Sertifikat Kompetensi Kerja (SKK) personel manajerial, serta melarang pengalihan pekerjaan utama kepada pihak lain.`
    );
  } else if (isKonsultan) {
    hukum.push(
      `Kepmen PUPR No. 524/KPTS/M/2022 tentang Besaran Remunerasi Minimal Tenaga Kerja Konstruksi pada Jenjang Jabatan Ahli untuk Layanan Jasa Konsultansi Konstruksi — menjadi tolok ukur audit kewajaran biaya langsung personel (billing rate) tenaga ahli pada paket "${nama}".`
    );
    hukum.push(
      `Peraturan LKPP No. 12 Tahun 2021 (Lampiran II Pedoman Jasa Konsultansi) — mengatur pembuktian kualifikasi tenaga ahli tetap/tidak tetap dan kewajaran biaya langsung non-personel.`
    );
  }

  if (isNonTender) {
    hukum.push(
      `Pasal 38 & Pasal 40 Perpres No. 16 Tahun 2018 jo. Perpres No. 46 Tahun 2025 — menetapkan batas maksimal Pengadaan Langsung (${isKonsultan ? 'paling banyak Rp100.000.000,00 untuk Jasa Konsultansi' : 'paling banyak Rp400.000.000,00 untuk Pekerjaan Konstruksi / Rp200.000.000,00 untuk Barang/Jasa Lainnya'}) serta larangan memecah paket untuk menghindari Tender/Seleksi (Pasal 20).`
    );
  } else {
    hukum.push(
      `Pasal 38 & Pasal 50 Perpres No. 16 Tahun 2018 jo. Perpres No. 46 Tahun 2025 — mengatur tata cara evaluasi penawaran Tender/Seleksi, prinsip persaingan usaha sehat, serta larangan persekongkolan vertikal maupun horizontal (Pasal 7 & Pasal 22 UU No. 5 Tahun 1999).`
    );
  }

  if (isBelow80) {
    hukum.push(
      `Surat Edaran Kepala LKPP No. 4 Tahun 2022 tentang Pedoman Pelaksanaan Tertib Evaluasi Kewajaran Harga — mewajibkan klarifikasi harga satuan dasar untuk penawaran di bawah 80% HPS dan mewajibkan kenaikan Jaminan Pelaksanaan menjadi 5% dari nilai total HPS.`
    );
  } else if (isUlang) {
    hukum.push(
      `Pasal 51 Perpres No. 16 Tahun 2018 jo. Perpres No. 46 Tahun 2025 — mengatur kriteria penetapan Tender/Seleksi Gagal dan prosedur tindak lanjut berupa evaluasi ulang, pemasukan penawaran ulang, atau penunjukan langsung setelah gagal ulang.`
    );
  } else {
    hukum.push(
      `PP No. 60 Tahun 2008 tentang Sistem Pengendalian Intern Pemerintah (SPIP) & Pasal 52–56 Perpres No. 16/2018 jo. Perpres No. 46/2025 — dasar pengendalian pelaksanaan kontrak oleh PPK dan pengawasan intern Inspektorat Daerah Kabupaten Cianjur.`
    );
  }

  const tindakLanjut = [];
  if (isBelow80) {
    tindakLanjut.push(
      `Pokja Pemilihan wajib melakukan klarifikasi tertulis atas harga satuan timpang dan komponen upah/bahan/alat sesuai SE LKPP No. 4 Tahun 2022, serta PPK memastikan nilai Jaminan Pelaksanaan sebesar 5% dari total HPS (${fmtRp(hps * 0.05)}) sebelum menerbitkan SPPBJ.`
    );
  } else if (isNearHps) {
    tindakLanjut.push(
      `PPK dan Pejabat Pengadaan/Pokja melampirkan kertas kerja survei harga pasar penyusunan HPS (Pasal 26 Perpres 46/2025) serta berita acara klarifikasi/negosiasi teknis dan harga untuk membuktikan tidak adanya kebocoran HPS.`
    );
  }

  if (pemenang && sameWinnerCount > 1) {
    tindakLanjut.push(
      `PPK melakukan verifikasi faktual atas Sisa Kemampuan Paket (SKP) ${pemenang}, ketersediaan personel lapangan yang berbeda antar-paket, serta bukti kepemilikan/sewa peralatan utama saat Rapat Persiapan Pelaksanaan Kontrak (PCM).`
    );
  }

  if (isKonsultan) {
    tindakLanjut.push(
      `PPK memeriksa daftar hadir, penugasan nyata tenaga ahli bersertifikat (SKK), dan kesesuaian produk laporan perencanaan/pengawasan terhadap Kerangka Acuan Kerja (KAK) sebelum pencairan termin.`
    );
  } else {
    tindakLanjut.push(
      `PPK dan Konsultan Pengawas melaksanakan pengujian mutu material (job mix formula / uji kuat tekan / sertifikat pabrikasi) sebelum pekerjaan fisik dilaksanakan serta memantau deviasi kurva-S mingguan di lokasi pekerjaan.`
    );
  }

  return res.status(200).json({
    source: 'smart-audit-engine',
    hipotesis,
    hukum,
    tindakLanjut
  });
}
