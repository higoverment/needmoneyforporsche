const cache = new Map();

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { pkg, metrics } = req.body || {};
  if (!pkg || !pkg.kode) {
    return res.status(400).json({ error: 'Data paket tidak lengkap' });
  }

  const cacheKey = `${pkg.kode}_${pkg.tahapan || ''}_${pkg.penawaran || ''}_${metrics?.sameWinnerCount || 0}`;
  if (cache.has(cacheKey)) {
    return res.status(200).json(cache.get(cacheKey));
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({
      source: 'fallback',
      hipotesis: [
        `Paket "${pkg.nama}" (${pkg.jenis}) menunjukkan selisih HPS ${metrics?.ratioText || 'belum terukur'} dengan status "${pkg.tahapan || '-'}". Perlu pengujian kesesuaian harga satuan dan kewajaran jadwal tahapan SPSE.`
      ],
      hukum: [
        `Perpres No. 16 Tahun 2018 jo. Perpres No. 46 Tahun 2025 tentang Pengadaan Barang/Jasa Pemerintah — relevan untuk menguji kepatuhan penyusunan HPS (Pasal 26) dan metode pemilihan (${pkg.jenis || 'Tender/PL'}).`,
        `Peraturan LKPP No. 12 Tahun 2021 — acuan evaluasi kualifikasi, kewajaran harga, dan pembuktian kapasitas penyedia (${pkg.pemenang || 'calon penyedia'}).`
      ],
      tindakLanjut: [
        `Set GEMINI_API_KEY di Environment Variables Vercel agar setiap paket dianalisis secara otomatis dan unik oleh AI.`
      ]
    });
  }

  const prompt = `Anda adalah Auditor Pengadaan Barang/Jasa Pemerintah (APIP / Inspektorat) ahli untuk Dinas PUTR Kabupaten Cianjur (tahun anggaran 2025-2026).
Analisis paket pengadaan berikut secara SPESIFIK, OBJEKTIF, dan KONTEKSTUAL berdasarkan angka dan fakta paket ini saja (JANGAN gunakan kalimat template umum):

Data Paket:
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

Aturan Output:
1. Kembalikan HANYA JSON valid tanpa markdown dengan struktur:
{
  "hipotesis": ["2-3 poin hipotesis analitis yang spesifik menyebut angka, nama paket, atau kondisi riil paket ini"],
  "hukum": ["2-4 poin dasar hukum Indonesia yang PALING RELEVAN dengan jenis pekerjaan (Konstruksi/Konsultansi/Barang) dan temuan spesifik paket ini (misal Perpres 16/2018 jo. Perpres 46/2025, PerLKPP 12/2021, SE LKPP 4/2022, Permen PUPR 8/2023, Kepmen PUPR 524/2022, UU 2/2017 Jasa Konstruksi, UU 5/1999 Persaingan Usaha, atau PP 60/2008 SPIP) beserta alasan kenapa pasal tersebut berlaku pada paket ini"],
  "tindakLanjut": ["2-3 langkah pemeriksaan konkret bagi PPK, Pokja Pemilihan, atau Inspektorat khusus untuk paket ini"]
}
2. Gunakan bahasa Indonesia formal audit yang tajam, tidak bertele-tele, dan berbeda-beda menyesuaikan kasus tiap paket.`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    const json = await response.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);
    const result = {
      source: 'gemini-ai',
      hipotesis: Array.isArray(parsed.hipotesis) ? parsed.hipotesis : [],
      hukum: Array.isArray(parsed.hukum) ? parsed.hukum : [],
      tindakLanjut: Array.isArray(parsed.tindakLanjut) ? parsed.tindakLanjut : []
    };
    cache.set(cacheKey, result);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: String(err.message || err) });
  }
}
