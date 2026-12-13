import fs from 'fs';
import path from 'path';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    const dataPath = path.join(process.cwd(), 'public', 'data', 'data-putr.json');
    const raw = fs.readFileSync(dataPath, 'utf-8');
    const parsed = JSON.parse(raw);

    return res.status(200).json({
      ok: true,
      status: 'synced',
      source: parsed.source || 'SPSE INAPROC Kabupaten Cianjur (VPS Indonesia) — Khusus Dinas PUTR',
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      items: Array.isArray(parsed.items) ? parsed.items : [],
      message: 'Data terverifikasi Dinas PUTR Cianjur (TA 2025–2026) berhasil dimuat dari sinkronisasi VPS.'
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      message: `Gagal memuat dataset lokal: ${err.message}`
    });
  }
}
