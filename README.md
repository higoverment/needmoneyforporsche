# EWS Pengadaan V2.4 — Auto-Sync Langsung dari Situs SPSE / LPSE Cianjur

Dashboard Early Warning System (EWS) pengawasan pengadaan Dinas PUTR Kabupaten Cianjur dengan penarikan data otomatis langsung dari portal resmi (`spse.inaproc.id/cianjurkab` & `lpse.cianjurkab.go.id`).

## Mekanisme Penarikan Otomatis dari Situs
1. **Handshake Sesi & Token SPSE (`api/sync.js`):**
   - Mengambil cookie sesi & token halaman SPSE terlebih dahulu, lalu menarik data JSON dari *endpoint* DataTables (`dt/lelang` dan `dt/pl`) maupun tabel HTML, sekaligus memperkaya jumlah peserta dan tanggal tayang dari halaman detail paket.
   - Otomatis berjalan saat dashboard dibuka setelah login, setiap 15 menit secara berkala, atau saat tombol **🔄 Sinkronisasi Live LPSE** ditekan.
2. **Penjadwalan Otomatis GitHub Actions (`.github/workflows/sync-lpse.yml`):**
   - Berjalan otomatis setiap hari pukul 07:00 WIB dan 13:00 WIB untuk menarik data dari situs SPSE dan memperbarui `public/data/data-putr.json`.
3. **Catatan Infrastruktur Cloud:**
   - Jika firewall/WAF SPSE memblokir IP *datacenter* Vercel pada jam tertentu, sistem menampilkan peringatan diagnostik jelas sambil tetap menjaga data terakhir agar dashboard tidak kosong.
