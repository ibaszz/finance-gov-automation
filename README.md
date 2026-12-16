# finance-gov-automation

Kumpulan userscript Tampermonkey untuk mengotomasi pekerjaan keuangan/perbendaharaan (SAKTI).

Halaman pasang: https://ibaszz.github.io/finance-gov-automation/

## Script

| Script | Fungsi | Pasang |
|---|---|---|
| `panel-sakti.user.js` | Panel bersama di kanan bawah SAKTI; wadah tombol untuk semua script di bawah | [Pasang](https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/panel-sakti.user.js) |
| `sakti-dana-titipan.user.js` | Isi + Simpan otomatis Mencatat Pembayaran Dana Titipan dari Google Sheet (Pencairan, SPM) | [Pasang](https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/sakti-dana-titipan.user.js) |
| `sakti-kas-bendahara.user.js` | Kas Bank Bendahara Pengeluaran: Terima SP2D, kategori LS Bendahara, Keterangan dari kolom Deskripsi sheet SPM; ulangi sampai tidak ada SP2D | [Pasang](https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/sakti-kas-bendahara.user.js) |

## Menambah script baru ke panel
Script baru mendaftarkan tombolnya ke panel (tidak perlu membuat tombol sendiri):

```js
const def = { id: 'nama-unik', title: 'Judul', icon: 'Rp', hint: 'Keterangan singkat', help: ['Langkah 1'],
  actions: [{ id: 'jalan', label: 'Jalankan', variant: 'primary', onClick: async (ctx) => { ctx.setBusy(true); ctx.setStatus('Berjalan...'); } },
            { id: 'stop', label: 'Stop', variant: 'danger', stop: true, onClick: (ctx) => ctx.setStatus('Berhenti') }] };
const UW = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window; // @grant unsafeWindow
if (UW.SaktiPanel) UW.SaktiPanel.register(def);
else UW.addEventListener('sakti-panel-ready', () => UW.SaktiPanel.register(def), { once: true });
```
Tombol bertanda `stop: true` hanya aktif saat `ctx.setBusy(true)`. Lihat `sakti-dana-titipan.user.js` untuk contoh lengkap beserta tombol cadangan bila panel tidak terpasang.

## Rilis versi baru
1. Naikkan `@version` di header skrip (mis. `3.1` -> `3.2`). Tampermonkey hanya memperbarui bila versi lebih tinggi.
2. Tambahkan catatan di `CHANGELOG.md`.
3. Commit dan push ke `main`. Opsional: `git tag v3.2 && git push --tags`.

Raw GitHub di-cache sekitar 5 menit. Tampermonkey memeriksa pembaruan secara berkala; manual: ikon Tampermonkey, Utilities, Check for userscript updates.
