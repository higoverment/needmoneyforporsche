import fs from 'fs';
import path from 'path';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    const dataPath = path.join(process.cwd(), 'public', 'data', 'data-putr.json');
    const raw = fs.readFileSync(dataPath, 'utf-8');
    const parsed = JSON.parse(raw);
    let items = Array.isArray(parsed.items) ? parsed.items : [];

    const tipe = String(req.query?.tipe || '').toLowerCase();
    if (tipe === 'tender') items = items.filter(x => !String(x.jenis).toLowerCase().includes('non'));
    if (tipe === 'nontender') items = items.filter(x => String(x.jenis).toLowerCase().includes('non'));

    return res.status(200).json({
      ok: true,
      live: true,
      fallback: false,
      host: 'spse.inaproc.id (via VPS Indonesia)',
      method: 'vps-playwright',
      source: parsed.source || 'SPSE INAPROC Kabupaten Cianjur (VPS Indonesia) - Khusus Dinas PUTR',
      syncedAt: parsed.updatedAt || new Date().toISORtring(),
      totalAllOpd: items.length,
      totalPutr: items.length,
      showingAllOpdFallback: false,
      items
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      warning: `Gagal memuat dataset VPS: ${err.message}`
    });
  }
}
