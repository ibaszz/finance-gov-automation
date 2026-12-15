# finance-gov-automation

Kumpulan userscript Tampermonkey untuk mengotomasi pekerjaan keuangan/perbendaharaan (SAKTI).

Halaman pasang: https://ibaszz.github.io/finance-gov-automation/

## Script

| Script | Fungsi | Pasang |
|---|---|---|
| `sakti-dana-titipan.user.js` | Isi + Simpan otomatis Mencatat Pembayaran Dana Titipan dari Google Sheet (Pencairan, SPM) | [Pasang](https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/sakti-dana-titipan.user.js) |

## Rilis versi baru
1. Naikkan `@version` di header skrip (mis. `3.1` -> `3.2`). Tampermonkey hanya memperbarui bila versi lebih tinggi.
2. Tambahkan catatan di `CHANGELOG.md`.
3. Commit dan push ke `main`. Opsional: `git tag v3.2 && git push --tags`.

Raw GitHub di-cache sekitar 5 menit. Tampermonkey memeriksa pembaruan secara berkala; manual: ikon Tampermonkey, Utilities, Check for userscript updates.
