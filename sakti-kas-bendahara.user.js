// ==UserScript==
// @name         SAKTI - Catat Kas Bendahara Pengeluaran (LS Bendahara)
// @namespace    https://sakti.kemenkeu.go.id/
// @version      1.0
// @description  Kas Bank Bendahara Pengeluaran: Terima SP2D kategori LS Bendahara, Keterangan dari kolom Deskripsi sheet monitoring SPM, ulangi sampai tidak ada SP2D
// @match        https://sakti.kemenkeu.go.id/*
// @updateURL    https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/sakti-kas-bendahara.user.js
// @downloadURL  https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/sakti-kas-bendahara.user.js
// @homepageURL  https://github.com/ibaszz/finance-gov-automation
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      docs.google.com
// @connect      google.com
// @connect      googleusercontent.com
// ==/UserScript==

(function () {
  'use strict';

  // ====== KONFIGURASI ======
  const CFG = {
    SPM_ID: '1jX9MRDTds80oPUbC1akMaS81l1QcPR51w5rE9uIF9jk', // sheet monitoring SPM
    SPM_SHEET: 'SPM',
    SPM_GID: '0',
    KATEGORI: 'LS BENDAHARA',        // pilihan "Kategori Kas"
    NET_QUIET_MS: 600,
    NET_TIMEOUT_MS: 20000,
    PANEL_WAIT_MS: 1500,
    MAX_PER_RUN: 500,                // batas pengaman jumlah transaksi per sekali jalan
  };

  // ====== UTIL ======
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const UW = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  async function waitFor(fn, timeout = 8000, step = 150) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  const visible = (el) => !!(el && (el.offsetParent !== null || el.getClientRects().length));
  const btn = (text) => [...document.querySelectorAll('button')].filter(visible).find((b) => b.textContent.trim() === text);

  // ====== NETWORK IDLE (XHR/fetch halaman) ======
  const net = { inflight: 0, last: Date.now() };
  (function patchNetwork() {
    if (UW.__saktiNetPatched) return;
    UW.__saktiNetPatched = true;
    const start = () => {
      net.inflight++;
      net.last = Date.now();
      let done = false;
      return () => { if (done) return; done = true; net.inflight = Math.max(0, net.inflight - 1); net.last = Date.now(); };
    };
    const send = UW.XMLHttpRequest.prototype.send;
    UW.XMLHttpRequest.prototype.send = function (...a) {
      const fin = start();
      this.addEventListener('loadend', fin);
      try { return send.apply(this, a); } catch (e) { fin(); throw e; }
    };
    const f = UW.fetch;
    if (f) {
      UW.fetch = function (...a) {
        const fin = start();
        const p = f.apply(this, a);
        p.then(fin, fin);
        return p;
      };
    }
  })();

  async function settle() {
    await sleep(150);
    const t0 = Date.now();
    while (Date.now() - t0 < CFG.NET_TIMEOUT_MS) {
      if (net.inflight === 0 && Date.now() - net.last >= CFG.NET_QUIET_MS) return;
      await sleep(100);
    }
    console.warn('[SAKTI kas] network idle timeout; melanjutkan (inflight=' + net.inflight + ')');
  }

  // ====== GOOGLE SHEET SPM (CSV export per gid) ======
  function fetchSheet(id, gid, sheet) {
    const url = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`;
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        onload: (r) => {
          if (r.status !== 200 || /^\s*<(!doctype|html)/i.test(r.responseText)) {
            reject(new Error(`Gagal baca sheet "${sheet}" (HTTP ${r.status}). Pastikan akun Google di browser ini punya akses.`));
          } else resolve(parseCSV(r.responseText));
        },
        onerror: (e) => reject(new Error(`Gagal koneksi ke sheet "${sheet}": ${(e && (e.error || e.statusText)) || 'diblokir/tidak ada respons'}. Jika Tampermonkey meminta izin domain, pilih "Always allow".`)),
        ontimeout: () => reject(new Error(`Timeout membaca sheet "${sheet}"`)),
        timeout: 60000,
      });
    });
  }

  function parseCSV(text) {
    const rows = [];
    let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    const header = rows.shift().map((h) => h.trim());
    return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] || '').trim()])));
  }

  // ====== DOM HELPERS ======
  // baris form (div.p-grid) berdasarkan teks label. Label "Tanggal" muncul juga di panel Cari Referensi,
  // maka diambil label pertama yang terlihat (form utama ada di atas).
  function rowOf(labelText) {
    const lab = [...document.querySelectorAll('label')].filter(visible).find((l) => l.textContent.trim() === labelText);
    if (!lab) throw new Error('Label tidak ditemukan: ' + labelText);
    const row = lab.closest('.p-grid');
    if (!row) throw new Error('Baris isian tidak ditemukan untuk: ' + labelText);
    return row;
  }

  function setValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  // Langkah 1: pilih tanggal hari ini lewat popup kalender (sel "today"). Tanggal Jurnal terisi otomatis.
  async function pickToday() {
    const input = rowOf('Tanggal').querySelector('input');
    if (input.disabled) throw new Error('Kolom Tanggal nonaktif (form belum dalam mode Rekam)');
    input.focus();
    input.click();
    const dp = await waitFor(() => [...document.querySelectorAll('.ui-datepicker')].find(visible));
    if (!dp) throw new Error('Popup kalender tidak muncul');
    const today = dp.querySelector('td.ui-datepicker-today a');
    if (!today) throw new Error('Sel tanggal hari ini tidak ada di kalender');
    today.click();
    await settle();
    await waitFor(() => rowOf('Tanggal Jurnal').querySelector('input').value, 3000);
    return input.value;
  }

  // Langkah 2: Jenis Aktivitas = Terima SP2D (radio value 1)
  async function pickTerimaSp2d() {
    const radio = document.querySelector('input[type=radio][value="1"]');
    if (!radio) throw new Error('Radio "Terima SP2D" tidak ditemukan');
    (radio.closest('p-radiobutton')?.querySelector('.ui-radiobutton-box') || radio).click();
    await settle();
    await sleep(300);
    if (!radio.checked) throw new Error('Radio "Terima SP2D" gagal dipilih');
  }

  // Langkah 3: Kategori Kas = LS BENDAHARA
  async function pickKategori() {
    const dd = rowOf('Kategori Kas').querySelector('p-dropdown');
    (dd.querySelector('.ui-dropdown-trigger, .ui-dropdown-label') || dd).click();
    const li = await waitFor(() => [...document.querySelectorAll('.ui-dropdown-panel li')].filter(visible).find((x) => x.textContent.trim() === CFG.KATEGORI));
    if (!li) throw new Error(`Pilihan Kategori Kas "${CFG.KATEGORI}" tidak ada`);
    li.click();
    await settle();
    await sleep(300);
  }

  // Langkah 4: Cari -> popup "Pencarian No SP2D" -> pilih baris paling atas -> OK
  const dialogOf = (title) => [...document.querySelectorAll('.ui-dialog')].filter(visible).find((d) => (d.querySelector('.ui-dialog-title')?.textContent || '').includes(title));

  function sp2dRows(dlg) {
    return [...dlg.querySelectorAll('tbody tr')]
      .map((tr) => ({ tr, sp2d: (/\d{10,}/.exec(tr.cells[1]?.textContent || '') || [])[0] }))
      .filter((x) => x.sp2d);
  }

  async function openSearch() {
    const cari = [...rowOf('No SP2D').querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cari');
    if (!cari || cari.disabled) throw new Error('Tombol Cari No SP2D nonaktif (cek Kategori Kas)');
    cari.click();
    const dlg = await waitFor(() => dialogOf('Pencarian No SP2D'), 8000);
    if (!dlg) throw new Error('Popup Pencarian No SP2D tidak muncul');
    await settle();
    await sleep(400);
    return dlg;
  }

  async function closeSearch(dlg) {
    const b = [...dlg.querySelectorAll('button')].filter(visible).find((x) => x.textContent.trim() === 'Batal');
    if (b) b.click();
    await sleep(400);
  }

  // return SP2D paling atas, atau null bila daftar kosong (popup ditutup)
  async function pickTopSp2d(keep) {
    const dlg = await openSearch();
    const rows = sp2dRows(dlg);
    if (!rows.length) { await closeSearch(dlg); return null; }
    const top = rows[0];
    top.tr.click();
    await sleep(400);
    [...dlg.querySelectorAll('button')].filter(visible).find((x) => x.textContent.trim() === 'OK').click();
    await settle();
    await waitFor(() => digits(rowOf('No SP2D').querySelector('input').value) === top.sp2d, 4000);
    await sleep(300);
    return top.sp2d;
  }

  // ====== LOG LOKAL (anti-ganda) ======
  const LOG_KEY = 'saktiKasBendaharaSaved';
  const readLog = () => { try { return JSON.parse(localStorage.getItem(LOG_KEY) || '{}'); } catch (e) { return {}; } };
  const addLog = (k) => { try { const l = readLog(); l[k] = Date.now(); localStorage.setItem(LOG_KEY, JSON.stringify(l)); } catch (e) { /* abaikan */ } };
  const resetLog = () => { try { localStorage.removeItem(LOG_KEY); } catch (e) { /* abaikan */ } };

  // Setelah Simpan, SAKTI butuh beberapa saat sebelum tombol Rekam/Tambah aktif lagi (sebelumnya nonaktif).
  // Tunggu tombol aktif, klik, lalu pastikan kolom Tanggal ikut aktif; ulangi klik bila belum.
  const rekamBtn = () => btn('Rekam') || btn('Tambah');
  const tanggalInput = () => rowOf('Tanggal').querySelector('input');
  async function enterRekam() {
    if (!tanggalInput().disabled) return; // form sudah dalam mode isian
    for (let attempt = 0; attempt < 4; attempt++) {
      const b = await waitFor(() => { const x = rekamBtn(); return x && !x.disabled ? x : null; }, 15000, 250);
      if (!b) throw new Error('Tombol Rekam/Tambah tetap nonaktif. Cek layar SAKTI (mungkin masih memproses), lalu jalankan lagi.');
      b.click();
      await settle();
      if (await waitFor(() => !tanggalInput().disabled, 4000, 200)) { await sleep(300); return; }
    }
    throw new Error('Kolom Tanggal tetap nonaktif setelah klik Rekam/Tambah.');
  }

  // ====== ISI SATU SP2D ======
  async function fillNext(spm) {
    await enterRekam();

    await pickToday();
    await pickTerimaSp2d();
    await pickKategori();
    const sp2d = await pickTopSp2d();
    if (!sp2d) return null;

    if (readLog()[sp2d]) throw new Error(`SP2D ${sp2d} sudah pernah disimpan skrip tetapi masih muncul di daftar. DIHENTIKAN agar tidak ganda: cek layar, lalu "Reset catatan lokal" bila memang perlu.`);
    const spmRow = spm.find((r) => digits(r['Nomor SP2D']) === sp2d);
    if (!spmRow) throw new Error(`SP2D ${sp2d} tidak ada di sheet ${CFG.SPM_SHEET} (kolom Nomor SP2D)`);
    const deskripsi = spmRow['Deskripsi'];
    if (!deskripsi) throw new Error(`Kolom Deskripsi kosong untuk SP2D ${sp2d} di sheet ${CFG.SPM_SHEET}`);

    const ket = rowOf('Keterangan').querySelector('textarea');
    ket.focus();
    setValue(ket, deskripsi);
    await settle();
    if (ket.value !== deskripsi) throw new Error('Keterangan gagal diisi');
    if (!/\d{5,}/.test((rowOf('Rekening Bank').querySelector('.ui-dropdown-label')?.textContent || ''))) throw new Error('Rekening Bank belum terisi');
    const jumlah = rowOf('Jumlah').querySelector('input').value;
    return { sp2d, jumlah, deskripsi };
  }

  // ====== SIMPAN ======
  const dialogsNow = () => [...document.querySelectorAll('.ui-dialog, .ui-confirmdialog, .swal2-popup, [role=dialog], [role=alertdialog]')].filter(visible);

  // Alur SAKTI: popup konfirmasi (Ya/Tidak) -> popup "Data berhasil disimpan" (Oke). Dialog bertombol Ya & Tidak
  // hanya dijawab Ya; dialog berhasil ditandai agar sukses terdeteksi walau form belum terlihat kosong.
  let sawSuccess = false;
  async function handleDialogs() {
    for (const d of dialogsNow()) {
      const txt = d.textContent.replace(/\s+/g, ' ').trim();
      if (/berhasil/i.test(txt)) sawSuccess = true;
      else
      if (/gagal|error|tidak (bisa|dapat)|salah|wajib|harus diisi|kosong|melebihi|sudah ada/i.test(txt)) {
        throw new Error('SAKTI menampilkan pesan: ' + txt.slice(0, 200));
      }
      const b = [...d.querySelectorAll('button, a')].filter(visible).find((x) => /^(ya|yes|ok|oke|lanjut|tutup)$/i.test(x.textContent.trim()));
      if (b) { b.click(); await settle(); }
    }
  }

  // Simpan dianggap berhasil bila form keluar dari mode isian (No SP2D kosong) tanpa pesan error.
  async function save(r) {
    const simpan = btn('Simpan');
    if (!simpan) throw new Error('Tombol Simpan tidak ditemukan');
    if (simpan.disabled) throw new Error('Tombol Simpan nonaktif (ada isian wajib yang belum terisi)');
    sawSuccess = false;
    simpan.click();
    await settle();
    for (let i = 0; i < 20; i++) {
      await handleDialogs();
      await sleep(400);
      const noSp2d = digits(rowOf('No SP2D').querySelector('input').value);
      if (sawSuccess && !dialogsNow().length && (!noSp2d || noSp2d !== r.sp2d)) { addLog(r.sp2d); await settle(); await sleep(800); return; }
      await sleep(1000);
      await settle();
    }
    throw new Error('Simpan tidak terdeteksi berhasil (No SP2D masih terisi). DIHENTIKAN agar tidak ada transaksi ganda: cek layar dulu, lalu jalankan lagi.');
  }

  // ====== ALUR UTAMA ======
  const state = { running: false, stop: false };

  async function run(mode, setStatus) {
    state.running = true;
    state.stop = false;
    try {
      setStatus('Membaca Google Sheet SPM...');
      const spm = await fetchSheet(CFG.SPM_ID, CFG.SPM_GID, CFG.SPM_SHEET);
      let saved = 0;
      for (let i = 0; i < (mode === 'all' ? CFG.MAX_PER_RUN : 1); i++) {
        if (state.stop) { setStatus(`Dihentikan. ${saved} SP2D disimpan.`); return; }
        setStatus(`${saved ? `${saved} tersimpan. ` : ''}Mengisi form...`);
        const r = await fillNext(spm);
        if (!r) {
          setStatus(saved ? `SELESAI: ${saved} SP2D disimpan. Tidak ada SP2D lagi.` : 'Tidak ada SP2D di daftar (kategori LS Bendahara).');
          return;
        }
        const label = `SP2D ${r.sp2d}, Rp${r.jumlah}`;
        if (mode === 'one') { setStatus(`${label}. Periksa Keterangan lalu klik Simpan.`); return; }
        setStatus(`Menyimpan ${label}...`);
        await save(r);
        saved++;
        setStatus(`Tersimpan (${saved}): ${label}`);
        await settle();
      }
      setStatus(`Berhenti di batas ${CFG.MAX_PER_RUN}. ${saved} tersimpan. Klik lagi untuk lanjut.`);
    } finally {
      state.running = false;
    }
  }

  // ====== TOMBOL ======
  const CONFIRM_ALL = 'Jalankan otomatis?\n\nSkrip akan MENYIMPAN Kas Bank Bendahara Pengeluaran (Terima SP2D, LS Bendahara) satu per satu sampai tidak ada SP2D lagi.\nTekan Stop untuk menghentikan.';

  function mountFallback() {
    if (document.getElementById('sakti-kas-fill')) return;
    const box = document.createElement('div');
    box.id = 'sakti-kas-fill';
    box.style.cssText = 'position:fixed;right:16px;bottom:48px;z-index:99999;font:12px sans-serif;text-align:right';
    const msg = document.createElement('div');
    msg.style.cssText = 'background:#fff;border:1px solid #ccc;padding:4px 8px;margin-bottom:4px;max-width:360px;display:none;text-align:left';
    const mk = (text, color) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.style.cssText = `background:${color};color:#fff;border:0;border-radius:4px;padding:8px 12px;cursor:pointer;margin-left:4px`;
      return b;
    };
    const setStatus = (t, err) => { msg.style.display = 'block'; msg.style.color = err ? '#c00' : '#222'; msg.textContent = t; };
    const one = mk('Isi 1 SP2D (tanpa Simpan)', '#6e7781');
    const all = mk('▶ Kas LS Bendahara: Simpan semua', '#1f6feb');
    const stop = mk('■ Stop', '#cf222e');
    const guard = async (mode) => {
      if (state.running) return;
      if (mode === 'all' && !confirm(CONFIRM_ALL)) return;
      one.disabled = all.disabled = true;
      try { await run(mode, setStatus); } catch (e) { console.error(e); setStatus('Error: ' + e.message, true); }
      one.disabled = all.disabled = false;
    };
    one.onclick = () => guard('one');
    all.onclick = () => guard('all');
    stop.onclick = () => { state.stop = true; setStatus('Menghentikan setelah SP2D berjalan selesai...'); };
    box.append(msg, one, all, stop);
    document.body.appendChild(box);
  }

  function buildPanelDef() {
    const start = (mode) => async (ctx) => {
      if (state.running) return;
      if (mode === 'all' && !confirm(CONFIRM_ALL)) return;
      ctx.setBusy(true);
      try { await run(mode, ctx.setStatus); } catch (e) { console.error(e); throw e; }
    };
    return {
      id: 'kas-bendahara',
      title: 'Kas Bendahara (LS)',
      icon: 'Kas',
      hint: 'Terima SP2D, LS Bendahara, Keterangan dari sheet SPM',
      help: [
        'Buka menu Kas Bank Bendahara Pengeluaran (Pencatatan Kas) di SAKTI.',
        'Skrip memilih tanggal hari ini, Terima SP2D, kategori LS BENDAHARA, SP2D paling atas, lalu mengisi Keterangan dari kolom Deskripsi sheet SPM.',
        '"Isi 1 SP2D" tidak menyimpan, untuk diperiksa dulu.',
        '"Simpan semua" mengulang sampai daftar SP2D kosong.',
        'Akun Google di browser ini harus punya akses ke sheet SPM.',
      ],
      actions: [
        { id: 'one', label: 'Isi 1 SP2D', hint: 'Tanpa Simpan, untuk diperiksa', onClick: start('one') },
        { id: 'all', label: 'Jalankan + Simpan semua', hint: 'Sampai tidak ada SP2D', variant: 'primary', onClick: start('all') },
        { id: 'stop', label: 'Stop', variant: 'danger', stop: true,
          onClick: (ctx) => { state.stop = true; ctx.setStatus('Menghentikan setelah SP2D berjalan selesai...'); } },
        { id: 'reset', label: 'Reset catatan lokal', hint: 'Hapus catatan anti-ganda di browser ini',
          onClick: (ctx) => { resetLog(); ctx.setStatus('Catatan lokal direset.'); } },
      ],
    };
  }

  function startUI() {
    let registered = false;
    const def = buildPanelDef();
    const useMain = () => {
      if (registered) return;
      if (state.running) { setTimeout(useMain, 1000); return; }
      registered = true;
      const old = document.getElementById('sakti-kas-fill');
      if (old) old.remove();
      UW.SaktiPanel.register(def);
    };
    if (UW.SaktiPanel) { useMain(); return; }
    UW.addEventListener('sakti-panel-ready', useMain, { once: true });
    setTimeout(() => { if (!registered) mountFallback(); }, CFG.PANEL_WAIT_MS);
  }

  if (document.body) startUI();
  else { const iv = setInterval(() => { if (document.body) { clearInterval(iv); startUI(); } }, 100); }
})();
