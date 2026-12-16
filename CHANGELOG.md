# Changelog

## Kas Bendahara 1.0
- Skrip baru: catat Kas Bank Bendahara Pengeluaran (Terima SP2D, LS Bendahara) otomatis; Keterangan dari kolom Deskripsi sheet SPM.

## Panel 1.0
- Rilis awal Panel SAKTI Tools: panel bersama (Shadow DOM) dengan API `SaktiPanel.register`, bisa dilipat, tema ESDM/terang/gelap, petunjuk per script.

## 3.2
- Dana Titipan mendaftar ke Panel SAKTI Tools; tombol lama tetap muncul sebagai cadangan bila panel tidak terpasang.

## 3.1
- Setiap langkah menunggu network idle (XHR/fetch selesai) sebelum lanjut.

## 3.0
- Simpan otomatis dan tombol "Jalankan Otomatis + Simpan semua" sampai tidak ada SP2D tertunda; tombol Stop; catatan lokal anti-ganda.

## 2.x
- Satu baris Pencairan = satu transaksi; baca sheet lewat export CSV per gid; tunggu Rekening Bank & Jumlah terisi otomatis.

## 1.x
- Versi awal: isi form dari sheet Pencairan dan SPM.
