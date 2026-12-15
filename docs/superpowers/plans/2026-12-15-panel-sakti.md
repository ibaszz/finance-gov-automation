# Panel SAKTI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Panel mengambang bersama untuk skrip SAKTI di repo ini, dengan API pendaftaran, dan skrip Dana Titipan memakainya.

**Architecture:** `panel-sakti.user.js` memasang `unsafeWindow.SaktiPanel` dan menggambar panel di dalam Shadow DOM. Skrip lain memanggil `register(def)`; panggilan sebelum panel siap masuk antrean `unsafeWindow.__saktiPanelQueue`. Skrip Dana Titipan menunggu panel 1,5 detik, lalu memakai tombol lamanya bila panel tidak ada.

**Tech Stack:** Userscript Tampermonkey (JavaScript biasa, tanpa build). Tes: Node `node:test` + `jsdom` (devDependency).

**Spec:** `docs/superpowers/specs/2026-12-15-panel-sakti-design.md`

## Global Constraints

- Panel: `@match https://sakti.kemenkeu.go.id/*`, `@grant unsafeWindow`, `@updateURL` dan `@downloadURL` ke `https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/panel-sakti.user.js`, `@homepageURL https://github.com/ibaszz/finance-gov-automation`.
- Versi: `panel-sakti.user.js` 1.0; `sakti-dana-titipan.user.js` 3.1 -> 3.2. `SaktiPanel.version` = 1.
- Panel di Shadow DOM, kanan-bawah, `position:fixed`; judul "SAKTI Tools"; tanpa logo.
- Tema lewat konstanta `TEMA` (`'esdm'` bawaan | `'terang'` | `'gelap'`); tanpa tombol ganti tema.
- Status lipat di `sessionStorage` (kunci `sakti-panel-collapsed`); bawaan terbuka.
- Batas tunggu panel oleh skrip pendaftar: 1500 ms.
- Teks dari skrip (judul, label, hint, status) dimasukkan dengan `textContent`, bukan `innerHTML`.
- Logika inti Dana Titipan (isi form, simpan, catatan anti-ganda) tidak diubah.
- Teks antarmuka berbahasa Indonesia.

## Review Focus

1. Skrip mendaftar sebelum panel siap: harus masuk antrean dan tampil setelah panel siap.
2. `register` dengan `id` yang sama dua kali: bagian lama diganti, tidak ada dua bagian.
3. Panel terpasang dua kali (dua salinan skrip): salinan kedua tidak membuat panel kembar.
4. `onClick` melempar error (sinkron atau reject): status merah, tombol kembali aktif, `busy` tidak macet.
5. Panel baru siap setelah cadangan tombol Dana Titipan muncul: tidak boleh ada tombol ganda; tombol cadangan dihapus dan skrip mendaftar ke panel.

---

### Task 1: Panel inti (API, antrean, bagian skrip, tombol, status)

**Files:**
- Create: `panel-sakti.user.js`, `package.json` (script `test`: `node --test tests/`; devDependency `jsdom`), `.gitignore` (`node_modules/`), `tests/helpers.js`, `tests/panel-sakti.test.js`

**Interfaces:**
- Produces `tests/helpers.js`: `loadPanel(opts?: { html?: string, queue?: object[], files?: string[] }): Promise<JSDOM>` — membuat JSDOM (`runScripts: 'outside-only'`, `url: 'https://sakti.kemenkeu.go.id/'`), men-set `window.unsafeWindow = window`, mengisi `__saktiPanelQueue` bila `queue` ada, lalu mengeksekusi isi `panel-sakti.user.js` (dan `files` tambahan) dengan `window.eval`. Juga `shadow(dom): ShadowRoot` (host `#sakti-panel-host`).
- Produces panel: `window.SaktiPanel = { version: 1, register(def): void }`; memicu `CustomEvent('sakti-panel-ready')` di `window` setelah terpasang dan antrean dikosongkan.
- `def` = `{ id: string, title: string, icon?: string, hint?: string, help?: string[], actions: Action[] }`; `Action` = `{ id: string, label: string, hint?: string, variant?: 'default'|'primary'|'danger', stop?: boolean, onClick: (ctx: { setStatus(text: string, isError?: boolean): void, setBusy(b: boolean): void }) => void | Promise<void> }`.
- DOM di shadow root: satu `section[data-id="<id>"]` per skrip; tombol `button[data-action="<action id>"]`; kotak status `.status` (kelas `.err` bila error).

- [ ] **Step 1: Tulis tes yang gagal** di `tests/panel-sakti.test.js` (setiap tes memakai `loadPanel`):
  - `register menampilkan bagian dengan judul dan tombol`: setelah `SaktiPanel.register({id:'a',title:'Judul A',actions:[{id:'x',label:'Tombol X',onClick(){}}]})`, shadow punya `section[data-id="a"]` dengan teks "Judul A" dan `button[data-action="x"]` bertulisan "Tombol X".
  - `antrean sebelum panel siap diproses`: `loadPanel({queue:[def]})` -> `section[data-id]` ada, dan `window.__saktiPanelQueue.length === 0`.
  - `event sakti-panel-ready terpicu`: pasang listener sebelum eval skrip (opsi `loadPanel({beforeEval})`), harus terpanggil sekali.
  - `id sama mengganti bagian`: dua kali `register` id `a` dengan judul berbeda -> tepat satu `section[data-id="a"]`, judul yang baru.
  - `salinan kedua panel tidak membuat host kembar`: eval skrip dua kali -> `querySelectorAll('#sakti-panel-host').length === 1` dan `SaktiPanel` yang sama.
  - `klik tombol memanggil onClick dengan ctx`: `setStatus('halo')` mengisi `.status` "halo"; `setStatus('buruk', true)` menambah kelas `err`.
  - `setBusy menonaktifkan tombol biasa dan mengaktifkan tombol stop`: aksi `run` (biasa) dan `stop` (`stop:true`); awal: `stop` disabled, `run` enabled; setelah `setBusy(true)`: `run` disabled, `stop` enabled.
  - `onClick yang melempar error`: sinkron `throw new Error('boom')` dan `async` reject -> status mengandung "boom", berkelas `err`, `busy` dilepas (tombol `run` enabled).
  - `teks skrip tidak dijalankan sebagai HTML`: `title: '<img src=x onerror=1>'` -> tidak ada elemen `img` di shadow; teks muncul apa adanya.
- [ ] **Step 2: Jalankan tes, pastikan gagal.** Run: `npm install && npm test`. Expected: gagal karena `panel-sakti.user.js` belum ada.
- [ ] **Step 3: Implementasi `panel-sakti.user.js`.** Header userscript sesuai Global Constraints. Satu IIFE: `const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;` bila `W.SaktiPanel` sudah ada, `return`. Buat host `div#sakti-panel-host` di `document.body` dengan `attachShadow({mode:'open'})`; render per `register` dengan `document.createElement` + `textContent`. `register` mengganti bagian ber-`id` sama. Pembungkus `onClick`: `try { await onClick(ctx) } catch (e) { setStatus('Error: ' + e.message, true) } finally { setBusy(false) }`; `busy` hanya diatur oleh skrip lewat `ctx.setBusy`; `finally` selalu melepasnya. Setelah `SaktiPanel` terpasang: kosongkan `W.__saktiPanelQueue` lewat `register`, lalu `W.dispatchEvent(new CustomEvent('sakti-panel-ready'))`. Bila `document.body` belum ada, tunggu `DOMContentLoaded`.
- [ ] **Step 4: Jalankan tes, pastikan lulus.** Run: `npm test`. Expected: semua tes Task 1 PASS.
- [ ] **Step 5: Commit.** `git add panel-sakti.user.js package.json .gitignore tests/ && git commit -m "panel-sakti: API register, antrean, bagian skrip, status"`

---

### Task 2: Tampilan panel (lipat, tema, bantuan, kosong disembunyikan)

**Files:**
- Modify: `panel-sakti.user.js`, `tests/panel-sakti.test.js`

**Interfaces:**
- Consumes: DOM dari Task 1 (`#sakti-panel-host`, shadow root, `section[data-id]`).
- Produces di shadow root: tombol kepala `.head` (mengubah kelas `.collapsed` pada elemen `.panel`), tombol bantuan `button.help` per bagian yang punya `help`, dialog `.help-dialog` berisi daftar `help` (muncul saat `button.help` diklik, tertutup oleh `button.help-close`). Konstanta `TEMA` menambahkan kelas `t-<tema>` pada `.panel`.

- [ ] **Step 1: Tulis tes yang gagal:**
  - `panel tersembunyi bila belum ada skrip`: tanpa `register`, host `hidden` atau `.panel` `display:none` (periksa atribut `hidden` pada host); setelah `register`, tidak tersembunyi.
  - `lipat dan buka lewat .head`: klik `.head` -> `.panel` berkelas `collapsed`; klik lagi -> tidak.
  - `status lipat disimpan di sessionStorage`: setelah lipat, `sessionStorage.getItem('sakti-panel-collapsed') === '1'`; `loadPanel` baru dengan nilai awal `'1'` (opsi `sessionStorage`) -> mulai terlipat.
  - `sessionStorage melempar error`: ganti `sessionStorage` dengan getter yang melempar -> panel tetap tampil terbuka tanpa error.
  - `bantuan`: `button.help` hanya ada bila `help` tidak kosong; klik menampilkan `.help-dialog` dengan semua butir; `.help-close` menutupnya.
  - `tema bawaan esdm`: `.panel` berkelas `t-esdm`.
  - `register tanpa actions`: bagian tetap tampil (judul, hint) tanpa error.
- [ ] **Step 2: Jalankan tes, pastikan gagal.** Run: `npm test`. Expected: tes baru FAIL.
- [ ] **Step 3: Implementasi.** CSS ditaruh dalam `<style>` di shadow root. Tema `esdm`: kepala kuning `#f5e62a`, teks `#111`, tombol utama hitam teks kuning (warna acuan dari `Panel_Tombol_INLINE.user.js`); `terang`: putih dengan aksen hijau `#1f6f43`; `gelap`: latar `#111827`. Terlipat = pil kecil bertuliskan "SAKTI Tools" dengan chevron. Tombol berukuran kartu (ikon di kiri, label tebal, hint kecil) seperti referensi. `@media (prefers-reduced-motion: reduce)` mematikan animasi. Lebar panel 304px, `max-width: calc(100vw - 40px)`, isi `max-height: calc(100vh - 190px)` dengan scroll.
- [ ] **Step 4: Jalankan tes, pastikan lulus.** Run: `npm test`. Expected: semua PASS.
- [ ] **Step 5: Commit.** `git add panel-sakti.user.js tests/ && git commit -m "panel-sakti: lipat, tema, petunjuk, sembunyi bila kosong"`

---

### Task 3: Skrip Dana Titipan mendaftar ke panel (dengan cadangan)

**Files:**
- Modify: `sakti-dana-titipan.user.js` (bagian "TOMBOL" di akhir file, header `@version`), `tests/dana-titipan.test.js` (baru)

**Interfaces:**
- Consumes: `SaktiPanel.register(def)`, event `sakti-panel-ready`, antrean `__saktiPanelQueue` (Task 1).
- Produces: `function buildPanelDef(): PanelDef` dan `function mountFallback(): void` di dalam IIFE, dipanggil dari `startUI()`. `CFG.PANEL_WAIT_MS = 1500`.
- Definisi yang didaftarkan: `id:'dana-titipan'`, `title:'Dana Titipan'`, `icon:'₪'`, aksi `one` ("Isi 1 baris (tanpa Simpan)", default), `all` ("Jalankan Otomatis + Simpan semua", `primary`), `stop` ("Stop", `danger`, `stop:true`), `reset` ("Reset catatan lokal", default). `help` memuat langkah singkat yang diambil dari README skrip ini.

- [ ] **Step 1: Tulis tes yang gagal** di `tests/dana-titipan.test.js` (memuat `sakti-dana-titipan.user.js` di JSDOM dengan stub `GM_xmlhttpRequest` dan `localStorage` bawaan jsdom; `helpers.loadPanel` dipakai untuk kasus ber-panel):
  - `dengan panel: terdaftar dan tanpa tombol lama`: panel dimuat lebih dulu -> `section[data-id="dana-titipan"]` ada dengan empat tombol (`one`, `all`, `stop`, `reset`); `#sakti-auto-fill` tidak ada di `document`.
  - `skrip lebih dulu dari panel`: muat skrip Dana Titipan, lalu panel dalam 500 ms -> bagian tampil dan `#sakti-auto-fill` tidak ada.
  - `tanpa panel: cadangan setelah 1,5 detik`: muat skrip saja; pada 1000 ms belum ada `#sakti-auto-fill`; pada 1700 ms ada (dengan tombol lama).
  - `panel terlambat menghapus cadangan`: muat skrip saja, tunggu 1700 ms (cadangan ada), lalu muat panel -> `#sakti-auto-fill` hilang dan bagian `dana-titipan` ada (tidak ada tombol ganda).
  - `aksi stop`: `stop` disabled sebelum `setBusy(true)`; klik `reset` memanggil penghapusan `localStorage['saktiDanaTitipanSaved']`.
- [ ] **Step 2: Jalankan tes, pastikan gagal.** Run: `npm test`. Expected: tes Task 3 FAIL.
- [ ] **Step 3: Implementasi.**
  - Pecah `addButton()` menjadi `mountFallback()` (isinya persis kode lama) dan `buildPanelDef()` yang membungkus `run(mode, setStatus)`, `state.stop`, dan `resetLog()` yang sudah ada. Konfirmasi `confirm(...)` untuk mode `all` tetap dipanggil di dalam `onClick` aksi `all`. `ctx.setBusy(true)` di awal `run`, dilepas oleh panel di `finally`.
  - `startUI()`: jika `W.SaktiPanel` ada -> `register(def)`; kalau tidak, taruh `def` ke `W.__saktiPanelQueue`, lalu `setTimeout(PANEL_WAIT_MS)` memanggil `mountFallback()` bila belum terdaftar; listener `sakti-panel-ready` (sekali) menghapus `#sakti-auto-fill` bila ada dan memastikan `def` sudah terdaftar (jangan mendaftar dua kali: pakai bendera `registered`).
  - Naikkan `@version` ke `3.2`. Tidak ada perubahan lain pada alur isi/simpan.
- [ ] **Step 4: Jalankan tes, pastikan lulus.** Run: `npm test`. Expected: semua PASS.
- [ ] **Step 5: Commit.** `git add sakti-dana-titipan.user.js tests/dana-titipan.test.js && git commit -m "dana-titipan 3.2: daftar ke panel, cadangan tombol lama"`

---

### Task 4: Dokumen, halaman pasang, rilis

**Files:**
- Modify: `index.html`, `README.md`, `CHANGELOG.md`; Test: `tests/docs.test.js`

**Interfaces:**
- Consumes: versi dan nama file dari Task 1 dan 3.

- [ ] **Step 1: Tulis tes yang gagal** di `tests/docs.test.js`:
  - `@version` di `panel-sakti.user.js` = `1.0` dan di `sakti-dana-titipan.user.js` = `3.2`.
  - `index.html` memuat `panel-sakti.user.js` di array `SCRIPTS`.
  - `README.md` punya baris tabel untuk `panel-sakti.user.js`.
  - `CHANGELOG.md` memuat `3.2` dan `Panel 1.0`.
- [ ] **Step 2: Jalankan tes, pastikan gagal.** Run: `npm test`. Expected: FAIL.
- [ ] **Step 3: Implementasi.** `index.html`: tambah entri panel di `SCRIPTS` (nama "Panel SAKTI Tools", deskripsi: wadah tombol untuk skrip SAKTI; opsional tetapi disarankan, pasang bersama skrip lain) dan satu langkah pemasangan baru. `README.md`: tambah baris tabel panel dan catatan cara skrip baru mendaftar (contoh `register` singkat). `CHANGELOG.md`: tambah bagian `## 3.2` (Dana Titipan mendaftar ke panel, cadangan tombol lama) dan `## Panel 1.0` (rilis awal).
- [ ] **Step 4: Jalankan semua tes.** Run: `npm test`. Expected: semua PASS.
- [ ] **Step 5: Commit.** `git add index.html README.md CHANGELOG.md tests/docs.test.js && git commit -m "rilis panel 1.0 dan dana-titipan 3.2: dokumen dan halaman pasang"`

## Self-Review

- Spec: API (T1), antrean/ready (T1), Shadow DOM, lipat, tema, bantuan, sembunyi bila kosong (T2), cadangan 1,5 dtk dan integrasi (T3), file dokumen dan rilis (T4), pengujian headless (jsdom, T1–T3). Tanpa logo/pengaturan/drag: tidak ada tugasnya (sesuai non-tujuan).
- Keputusan rencana (di luar spec): tes memakai `jsdom` + `package.json`/`.gitignore` di repo; panel terlambat menghapus tombol cadangan; ikon `₪` dan struktur kelas CSS ditentukan di rencana ini.
- Batas: alur isi/simpan SAKTI asli tidak diuji otomatis; dicoba manual oleh pengguna setelah pemasangan.
