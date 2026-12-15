# Panel SAKTI: wadah bersama untuk skrip finance-gov-automation

Tanggal: 2026-12-15. Status: menunggu persetujuan.

## Maksud dan alasan
Skrip SAKTI di repo ini akan bertambah. Sekarang `sakti-dana-titipan.user.js` (v3.1) membuat tombolnya sendiri (Isi 1 baris, Jalankan Otomatis + Simpan semua, Stop, reset catatan lokal, kotak status) dan menumpuk di kanan-bawah halaman. Kalau ada skrip kedua dan ketiga, tombol akan bertumpuk dan tampilannya tidak seragam. Dibutuhkan satu panel bersama yang rapi, bisa dilipat, dan dipakai semua skrip SAKTI. Pola tampilannya mengikuti `admun-esdm/inline-script-bkat` (Panel_Tombol_INLINE).

## Tujuan
- Satu panel mengambang di SAKTI yang menampung tombol dari banyak skrip, dikelompokkan per skrip.
- Skrip baru cukup memanggil satu fungsi pendaftaran.
- Bisa dilipat jadi pil kecil; petunjuk singkat per skrip.
- Skrip Dana Titipan tetap berjalan persis seperti sekarang bila panel tidak terpasang.

## Bukan tujuan
- Tidak ada layar pengaturan, token, atau login (skrip di repo ini memakai sesi Google dan SAKTI milik browser).
- Tidak ada penangkapan tombol lewat label (itu pendekatan A yang ditolak).
- Tidak ada geser-geser (drag) panel, logo bergambar, atau pilihan tema lewat tombol.
- Logika inti Dana Titipan (isi form, simpan, catatan anti-ganda) tidak diubah.

## Gagal bila
Panel merusak form SAKTI (gaya CSS bocor), skrip Dana Titipan berhenti berfungsi tanpa panel, atau memasang dua panel kembar.

## Pendekatan (dipilih: B)
- A. Panel menangkap tombol skrip lain lewat label: rapuh terhadap perubahan teks dan render ulang Angular. Ditolak.
- **B. Skrip mendaftar ke panel lewat API kecil: dipilih.** Tampilan seragam, urutan pemasangan tidak berpengaruh, skrip tetap punya cadangan tanpa panel.
- C. Panel di-`@require` ke tiap skrip: bisa muncul panel kembar dan pembaruan tampilan menyentuh semua skrip. Ditolak.

## Rancangan

### File
- Baru: `panel-sakti.user.js` (`@match https://sakti.kemenkeu.go.id/*`, `@grant unsafeWindow`, `@updateURL`/`@downloadURL` ke raw GitHub seperti skrip lain).
- Diubah: `sakti-dana-titipan.user.js` (didaftarkan ke panel), `index.html` (kartu pasang untuk panel + catatan "pasang panel dulu, opsional"), `README.md` (baris tabel), `CHANGELOG.md`.

### API (`unsafeWindow.SaktiPanel`, `version: 1`)
```
SaktiPanel.register({
  id: 'dana-titipan',            // unik; daftar ulang id yang sama = ganti
  title: 'Dana Titipan',
  icon: '₪',                     // satu karakter
  hint: 'Isi + Simpan otomatis dari Google Sheet',
  help: ['langkah 1', ...],      // isi petunjuk (teks biasa)
  actions: [
    { id, label, hint, variant: 'default'|'primary'|'danger',
      stop: false,               // true = hanya aktif saat skrip ini sibuk
      onClick: async (ctx) => {} }
  ]
})
ctx = { setStatus(teks, isError), setBusy(bool) }   // konfirmasi tetap dibuat skrip sendiri
```
- Panel memasang dirinya dengan `unsafeWindow.SaktiPanel` lalu memicu event `sakti-panel-ready`.
- Skrip yang jalan lebih dulu memasukkan definisi ke antrean `unsafeWindow.__saktiPanelQueue`; panel mengosongkan antrean saat siap.
- Skrip menunggu panel maksimal 1,5 detik. Bila tidak muncul, skrip membuat tombol cadangan seperti sekarang.
- `onClick` yang melempar error: ditangkap panel dan tampil merah di status; tombol kembali aktif.
- Saat `setBusy(true)`, semua tombol non-`stop` milik skrip itu dinonaktifkan, tombol `stop` aktif.
- Link "reset catatan lokal" menjadi aksi kecil biasa (`variant: 'default'`).

### Tampilan
- Kanan-bawah, `position:fixed`, di dalam **Shadow DOM** agar CSS PrimeNG/Angular SAKTI tidak bocor ke panel dan sebaliknya.
- Kepala panel: judul "SAKTI Tools" + tombol lipat. Terlipat = pil kecil. Status lipat disimpan di `sessionStorage`.
- Satu bagian per skrip terdaftar: judul, kartu tombol (ikon, label, hint), kotak status, tombol bantuan (?) yang membuka petunjuk.
- Tema dipilih lewat konstanta `TEMA` di skrip: `esdm` (kuning-hitam, bawaan), `terang`, `gelap`.
- Panel tersembunyi total bila belum ada skrip yang mendaftar.
- Menghormati `prefers-reduced-motion`.

### Rilis
- `panel-sakti.user.js` v1.0; `sakti-dana-titipan.user.js` naik ke 3.2; catatan di CHANGELOG, mengikuti aturan rilis di README.

### Pengujian
Tidak ada akses ke SAKTI yang asli. Panel diuji di halaman tiruan lokal dengan browser headless: pendaftaran sebelum dan sesudah panel siap, id ganda, error di `onClick`, status sibuk/Stop, lipat/buka, dan cadangan tanpa panel. Alur Dana Titipan asli tidak dapat diuji dari sini dan akan Anda coba sendiri.

## Keputusan saya (bukan dari Anda), mohon dikoreksi bila perlu
- Shadow DOM, bukan CSS berawalan `!important` seperti referensi.
- Tanpa logo; judul teks "SAKTI Tools".
- Dana Titipan naik ke 3.2 (bukan 4.0) karena perilaku intinya tidak berubah.
- Tema lewat konstanta, tanpa tombol ganti tema.
- Status lipat di `sessionStorage` (sama seperti referensi); bawaan awal terbuka.
- Batas tunggu panel 1,5 detik.

## Diserahkan ke pembangun
Pilihan ikon, ukuran dan warna persis, teks petunjuk Dana Titipan (diambil dari README dan perilaku skrip).
