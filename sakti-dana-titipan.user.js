// ==UserScript==
// @name         SAKTI - Isi Otomatis Pembayaran Dana Titipan
// @namespace    https://sakti.kemenkeu.go.id/
// @version      3.2
// @description  Satu baris Pencairan = satu transaksi Dana Titipan; isi + Simpan otomatis sampai tidak ada SP2D tertunda
// @match        https://sakti.kemenkeu.go.id/*
// @updateURL    https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/sakti-dana-titipan.user.js
// @downloadURL  https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/sakti-dana-titipan.user.js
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
    PENCAIRAN_ID: '1gKMGBWwVVnmxY9nItcojiK4hTEAjlkBobc9Z_xx4UDs',
    PENCAIRAN_SHEET: 'Pencairan',
    PENCAIRAN_GID: '1640333694',
    SPM_ID: '1jX9MRDTds80oPUbC1akMaS81l1QcPR51w5rE9uIF9jk',
    SPM_SHEET: 'SPM',
    SPM_GID: '0',
    JABATAN: 'PIC Penerima',
    JUMLAH_COLUMN: 'Transfer Amount', // kolom jumlah di sheet Pencairan (per baris)
    NET_QUIET_MS: 600,                // jaringan dianggap idle bila tidak ada XHR/fetch berjalan selama ini
    NET_TIMEOUT_MS: 20000,            // batas tunggu idle per langkah (lalu lanjut + peringatan di Console)
    PANEL_WAIT_MS: 1500,              // lama menunggu Panel SAKTI sebelum memakai tombol sendiri (cadangan)
    MAX_PER_RUN: 500,                 // batas pengaman jumlah transaksi per sekali jalan otomatis
  };

  // ====== UTIL ======
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

  async function waitFor(fn, timeout = 8000, step = 150) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  function visible(el) {
    return !!(el && (el.offsetParent !== null || el.getClientRects().length));
  }

  function button(text) {
    return [...document.querySelectorAll('button, a')].filter(visible).find((e) => e.textContent.trim() === text);
  }

  // ====== NETWORK IDLE ======
  // Hitung XHR/fetch milik halaman yang sedang berjalan (SAKTI/Angular memakai XHR). Request skrip sendiri
  // (GM_xmlhttpRequest ke Google) tidak lewat sini sehingga tidak ikut dihitung.
  const net = { inflight: 0, last: Date.now() };
  (function patchNetwork() {
    const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    if (W.__saktiNetPatched) return;
    W.__saktiNetPatched = true;
    const start = () => {
      net.inflight++;
      net.last = Date.now();
      let done = false;
      return () => { if (done) return; done = true; net.inflight = Math.max(0, net.inflight - 1); net.last = Date.now(); };
    };
    const send = W.XMLHttpRequest.prototype.send;
    W.XMLHttpRequest.prototype.send = function (...a) {
      const fin = start();
      this.addEventListener('loadend', fin);
      try { return send.apply(this, a); } catch (e) { fin(); throw e; }
    };
    const f = W.fetch;
    if (f) {
      W.fetch = function (...a) {
        const fin = start();
        const p = f.apply(this, a);
        p.then(fin, fin);
        return p;
      };
    }
  })();

  async function waitNetworkIdle(quiet = CFG.NET_QUIET_MS, timeout = CFG.NET_TIMEOUT_MS) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (net.inflight === 0 && Date.now() - net.last >= quiet) return true;
      await sleep(100);
    }
    console.warn('[SAKTI auto] network idle timeout; melanjutkan (inflight=' + net.inflight + ')');
    return false;
  }

  // jeda singkat agar request yang dipicu aksi sempat dimulai, lalu tunggu semua selesai
  async function settle() {
    await sleep(150);
    await waitNetworkIdle();
  }

  // ====== GOOGLE SHEET (CSV via gviz, pakai login Google di browser) ======
  // Pakai export CSV per gid (bukan gviz): gviz membuang sel yang tipenya beda dari mayoritas kolom
  // (mis. Transaction Ref campuran angka & teks "00034/PB/..."), sehingga banyak SP2D hilang.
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
        onerror: (e) => reject(new Error(`Gagal koneksi ke sheet "${sheet}": ${(e && (e.error || e.statusText)) || 'diblokir/tidak ada respons'}. Jika Tampermonkey menampilkan permintaan izin domain, pilih "Always allow"; jika tidak, cek Pengaturan skrip > tab Settings > XHR Security.`)),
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

  function parseRupiah(s) {
    // "Rp1.290.000,00" -> 1290000 ; "Rp923.500" -> 923500 ; "5.953.805" -> 5953805
    const n = String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
    return Math.round(parseFloat(n) || 0);
  }

  function formatDate(s) {
    let y, m, d, mt;
    if ((mt = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
    else if ((mt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) { d = +mt[1]; m = +mt[2]; y = +mt[3]; } // d/m/yyyy
    else throw new Error('Format tanggal tidak dikenali: ' + s);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d)}/${p(m)}/${y}`; // dd/mm/yyyy
  }

  // ====== DOM / ANGULAR HELPERS ======
  function rowOf(labelText) {
    const lab = [...document.querySelectorAll('label, span, div')]
      .filter(visible)
      .find((e) => e.children.length === 0 && e.textContent.trim().replace(/\s*:$/, '') === labelText);
    if (!lab) throw new Error('Label tidak ditemukan: ' + labelText);
    let anc = lab.parentElement;
    while (anc && !anc.querySelector('input:not([type=radio]), textarea, p-dropdown')) anc = anc.parentElement;
    if (!anc) throw new Error('Kolom isian tidak ditemukan untuk: ' + labelText);
    return anc;
  }

  function setValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function fillText(label, value) {
    const el = rowOf(label).querySelector('input:not([type=radio]), textarea');
    el.focus();
    setValue(el, value);
    return el;
  }

  // pilih tanggal dengan mengklik popup kalender (seperti pengguna); value = dd/mm/yyyy
  async function pickDate(label, value) {
    const [d, m, y] = value.split('/').map(Number);
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const input = rowOf(label).querySelector('input');
    input.focus();
    input.click();
    const dp = await waitFor(() => [...document.querySelectorAll('.ui-datepicker')].find(visible));
    if (!dp) throw new Error('Popup kalender tidak muncul untuk: ' + label);
    for (let i = 0; i < 48; i++) {
      const t = /([A-Za-z]+)\s*(\d{4})/.exec(dp.querySelector('.ui-datepicker-title').innerText);
      const cur = +t[2] * 12 + MONTHS.indexOf(t[1]);
      const want = y * 12 + (m - 1);
      if (cur === want) break;
      dp.querySelector(cur < want ? '.ui-datepicker-next' : '.ui-datepicker-prev').click();
      await sleep(150);
    }
    const day = [...dp.querySelectorAll('td a')].find((a) => a.textContent.trim() === String(d));
    if (!day) throw new Error(`Tanggal ${value} tidak ada di kalender`);
    day.click();
    await settle();
    return input;
  }

  function clickNonTunai() {
    const radio = document.querySelector('input[type=radio][value="2"]');
    if (!radio) throw new Error('Radio "Non Tunai" tidak ditemukan');
    const box = radio.closest('p-radiobutton')?.querySelector('.ui-radiobutton-box, .p-radiobutton-box');
    (box || radio).click();
  }

  // ====== REKENING BANK & JUMLAH ======
  const rekeningLabel = () => (rowOf('Rekening Bank').querySelector('.ui-dropdown-label, .p-dropdown-label')?.textContent || '').trim();

  // Setelah klik Non Tunai SAKTI mengisi Rekening Bank sendiri (~0,3 dtk). Tunggu; kalau tidak terisi, pilih opsi pertama.
  async function ensureRekening() {
    if (await waitFor(() => /\d{5,}/.test(rekeningLabel()), 5000)) return;
    const dd = rowOf('Rekening Bank').querySelector('p-dropdown');
    (dd.querySelector('.ui-dropdown-trigger, .p-dropdown-trigger, .ui-dropdown-label, .p-dropdown-label') || dd).click();
    const li = await waitFor(() => [...document.querySelectorAll('.ui-dropdown-panel li, .p-dropdown-panel li')].filter(visible).find((x) => /\d{5,}/.test(x.textContent)));
    if (!li) throw new Error('Rekening Bank tidak terisi dan tidak ada pilihan rekening');
    li.click();
    await settle();
  }

  // Setelah SP2D dipilih SAKTI mengisi Jumlah sendiri (~0,7 dtk). Tunggu sampai nilainya berubah dari
  // nilai sebelum pemilihan (maks 3 dtk; form lama bisa masih berisi nilai), lalu beri jeda sebelum ditimpa.
  async function waitJumlahAutofill(before) {
    const el = rowOf('Jumlah').querySelector('input');
    await waitFor(() => el.value !== before, 3000);
    await settle();
    await sleep(300);
  }

  // Kolom Jumlah memakai currencymask (bereaksi pada ketukan tombol); nilai lewat setValue tidak terbaca.
  // Maka dikosongkan lalu "diketik" digit demi digit.
  async function typeAmount(amount) {
    const el = rowOf('Jumlah').querySelector('input');
    el.focus();
    el.select();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', keyCode: 8, which: 8, bubbles: true }));
    await sleep(100);
    for (const ch of String(amount)) {
      const code = ch.charCodeAt(0);
      const o = { key: ch, keyCode: code, which: code, charCode: code, bubbles: true, cancelable: true };
      el.dispatchEvent(new KeyboardEvent('keydown', o));
      el.dispatchEvent(new KeyboardEvent('keypress', o));
      el.dispatchEvent(new KeyboardEvent('keyup', o));
      await sleep(30);
    }
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    await settle();
    if (parseRupiah(el.value) !== amount) throw new Error(`Jumlah gagal diisi: diharapkan ${amount}, terbaca "${el.value}"`);
  }

  // ====== DROPDOWN SP2D ======
  function sp2dDropdown() {
    const dd = rowOf('No. Dokumen').querySelector('p-dropdown');
    return { dd, trigger: dd.querySelector('.ui-dropdown-trigger, .p-dropdown-trigger, .ui-dropdown-label, .p-dropdown-label') || dd };
  }

  async function openSp2dItems() {
    sp2dDropdown().trigger.click();
    const ok = await waitFor(() => itemsNow().length);
    if (!ok) throw new Error('Daftar SP2D kosong / tidak muncul');
    return itemsNow();
  }
  function itemsNow() {
    return [...document.querySelectorAll('.ui-dropdown-panel li, .p-dropdown-panel li, .ui-dropdown-items li')]
      .filter(visible)
      .filter((li) => /\d{10,}/.test(li.textContent));
  }

  // daftar SP2D di dropdown, urut dari atas
  async function listSp2d() {
    const items = await openSp2dItems();
    const list = items.map((li) => /\d{10,}/.exec(li.textContent)[0]);
    sp2dDropdown().trigger.click(); // tutup
    await sleep(300);
    return list;
  }

  async function selectSp2d(sp2d) {
    const items = await openSp2dItems();
    const li = items.find((x) => x.textContent.includes(sp2d));
    if (!li) throw new Error('SP2D tidak ada di dropdown: ' + sp2d);
    li.click();
    await settle();
  }

  // ====== RIWAYAT DANA TITIPAN (tabel di bawah form) ======
  function historyTable() {
    return [...document.querySelectorAll('table')].find((t) => /Nama Penerima/.test(t.textContent) && /Dokumen Asal/.test(t.textContent));
  }

  function readHistoryPage() {
    const t = historyTable();
    if (!t) throw new Error('Tabel riwayat Dana Titipan tidak ditemukan');
    const heads = [...t.querySelectorAll('th')].map((h) => h.textContent.trim());
    const iN = heads.indexOf('Nama Penerima'), iJ = heads.indexOf('Jumlah'), iD = heads.indexOf('Dokumen Asal');
    return [...t.querySelectorAll('tbody tr')]
      .map((r) => ({ nama: norm(r.cells[iN]?.textContent), jumlah: parseRupiah(r.cells[iJ]?.textContent), sp2d: digits(r.cells[iD]?.textContent) }))
      .filter((x) => x.sp2d);
  }

  // baca semua halaman riwayat selama masih ada baris SP2D tsb (daftar urut terbaru di atas)
  async function readHistory(sp2d) {
    const t = historyTable();
    const root = t.closest('p-table') || t.parentElement.parentElement;
    const usable = (el) => el && !el.classList.contains('ui-state-disabled');
    const first = root.querySelector('.ui-paginator-first');
    if (usable(first)) { first.click(); await settle(); }
    const out = [];
    for (let p = 0; p < 40; p++) {
      const page = readHistoryPage();
      out.push(...page);
      const hit = page.some((x) => x.sp2d === sp2d);
      const next = root.querySelector('.ui-paginator-next');
      if (!usable(next) || (!hit && p >= 1)) break;
      next.click();
      await settle();
    }
    if (usable(first)) { first.click(); await settle(); }
    return out.filter((x) => x.sp2d === sp2d);
  }

  const keyOf = (sp2d, nama, jumlah) => `${sp2d}|${norm(nama)}|${jumlah}`;

  // catatan lokal transaksi yang sudah disimpan skrip (pengaman bila tabel riwayat telat/tidak memuat ulang)
  const LOG_KEY = 'saktiDanaTitipanSaved';
  const readLog = () => { try { return JSON.parse(localStorage.getItem(LOG_KEY) || '{}'); } catch (e) { return {}; } };
  const addLog = (k) => { try { const l = readLog(); l[k] = (l[k] || 0) + 1; localStorage.setItem(LOG_KEY, JSON.stringify(l)); } catch (e) { /* abaikan */ } };
  const resetLog = () => { try { localStorage.removeItem(LOG_KEY); } catch (e) { /* abaikan */ } };

  // baris Pencairan yang belum ada di riwayat/catatan (memperhitungkan nama+jumlah kembar)
  function pendingRows(rows, done) {
    const count = new Map();
    done.forEach((d) => { const k = keyOf(d.sp2d, d.nama, d.jumlah); count.set(k, (count.get(k) || 0) + 1); });
    const log = readLog();
    Object.keys(log).forEach((k) => count.set(k, Math.max(count.get(k) || 0, log[k])));
    return rows.filter((r) => {
      const k = keyOf(digits(r['Transaction Ref']), r['Nama'], parseRupiah(r[CFG.JUMLAH_COLUMN]));
      const c = count.get(k) || 0;
      if (c > 0) { count.set(k, c - 1); return false; }
      return true;
    });
  }

  // ====== ISI SATU TRANSAKSI ======
  async function fillNext(pencairan, spm) {
    const tambah = button('Tambah');
    if (tambah) { tambah.click(); await settle(); await sleep(200); }
    clickNonTunai();
    await settle();
    await ensureRekening();

    // SP2D paling atas yang masih punya baris belum dicatat
    let chosen = null;
    for (const sp2d of await listSp2d()) {
      const rows = pencairan.filter((r) => digits(r['Transaction Ref']) === sp2d);
      if (!rows.length) throw new Error(`SP2D ${sp2d} tidak ada di sheet ${CFG.PENCAIRAN_SHEET} (kolom Transaction Ref)`);
      const hist = await readHistory(sp2d);
      const pending = pendingRows(rows, hist);
      if (pending.length) { chosen = { sp2d, rows, pending, histBefore: hist.length }; break; }
    }
    if (!chosen) return null;

    const { sp2d, rows, pending, histBefore } = chosen;
    const row = pending[0];
    const spmRow = spm.find((r) => digits(r['Nomor SP2D']) === sp2d);
    if (!spmRow) throw new Error(`SP2D ${sp2d} tidak ada di sheet ${CFG.SPM_SHEET} (kolom Nomor SP2D)`);

    const jumlahBefore = rowOf('Jumlah').querySelector('input').value;
    await selectSp2d(sp2d);
    await waitJumlahAutofill(jumlahBefore); // biarkan SAKTI mengisi Jumlah dulu, baru ditimpa data sheet

    const tgl = formatDate(row['Tanggal']);
    await pickDate('Tgl Pembayaran', tgl);
    const jurnal = rowOf('Tanggal Jurnal').querySelector('input');
    if (!jurnal.value) await pickDate('Tanggal Jurnal', tgl); // otomatis; diisi manual hanya jika SAKTI belum mengisi

    const jumlah = parseRupiah(row[CFG.JUMLAH_COLUMN]);
    fillText('Nama Penerima Uang', row['Nama']);
    fillText('Jabatan Penerima Uang', CFG.JABATAN);
    await typeAmount(jumlah);
    fillText('Keterangan', spmRow['Deskripsi']);
    await settle(); // pastikan tidak ada proses yang masih berjalan sebelum Simpan

    if (!/\d{5,}/.test(rekeningLabel())) throw new Error('Rekening Bank belum terisi');

    return { sp2d, row, jumlah, histBefore, total: rows.length, doneBefore: rows.length - pending.length, remaining: pending.length - 1 };
  }

  // ====== SIMPAN ======
  function dialogsNow() {
    return [...document.querySelectorAll('.ui-dialog, .ui-confirmdialog, .swal2-popup, .swal-modal, .modal.show, [role=dialog], [role=alertdialog]')].filter(visible);
  }

  // Baca dialog SAKTI: pesan error -> hentikan; tombol Ya/OK/Simpan/Tutup -> klik. Dialog dengan Hapus/Batal tidak disentuh.
  async function handleDialogs() {
    for (const d of dialogsNow()) {
      const txt = d.textContent.replace(/\s+/g, ' ').trim();
      if (/gagal|error|tidak (bisa|dapat)|salah|wajib|harus diisi|kosong|melebihi|sudah ada/i.test(txt)) {
        throw new Error('SAKTI menampilkan pesan: ' + txt.slice(0, 200));
      }
      const b = [...d.querySelectorAll('button, a')].filter(visible).find((x) => /^(ya|yes|ok|oke|simpan|lanjut|tutup)$/i.test(x.textContent.trim()));
      if (b) { b.click(); await settle(); }
    }
  }

  async function save(r) {
    const simpan = button('Simpan');
    if (!simpan) throw new Error('Tombol Simpan tidak ditemukan');
    if (simpan.disabled) throw new Error('Tombol Simpan nonaktif (ada isian wajib yang belum terisi)');
    simpan.click();
    await settle();
    for (let i = 0; i < 12; i++) {
      await handleDialogs();
      if ((await readHistory(r.sp2d)).length > r.histBefore) {
        addLog(keyOf(r.sp2d, r.row['Nama'], r.jumlah));
        return;
      }
      await sleep(1000);
      await settle();
    }
    throw new Error('Simpan tidak terdeteksi berhasil di tabel riwayat. DIHENTIKAN agar tidak ada transaksi ganda: cek tabel riwayat & layar dulu, lalu jalankan lagi.');
  }

  // ====== ALUR UTAMA ======
  const state = { running: false, stop: false };

  async function run(mode, setStatus) {
    state.running = true;
    state.stop = false;
    try {
      setStatus('Membaca Google Sheet...');
      const [pencairan, spm] = await Promise.all([
        fetchSheet(CFG.PENCAIRAN_ID, CFG.PENCAIRAN_GID, CFG.PENCAIRAN_SHEET),
        fetchSheet(CFG.SPM_ID, CFG.SPM_GID, CFG.SPM_SHEET),
      ]);

      let saved = 0;
      for (let i = 0; i < (mode === 'all' ? CFG.MAX_PER_RUN : 1); i++) {
        if (state.stop) { setStatus(`Dihentikan. ${saved} transaksi disimpan.`); return; }
        setStatus(`${saved ? `${saved} tersimpan. ` : ''}Memeriksa riwayat & mengisi form...`);
        const r = await fillNext(pencairan, spm);
        if (!r) {
          setStatus(saved ? `SELESAI: ${saved} transaksi disimpan. Tidak ada SP2D tertunda.` : 'Tidak ada baris tertunda: semua SP2D di dropdown sudah tercatat.');
          return;
        }
        const label = `SP2D ${r.sp2d}, baris ${r.doneBefore + 1}/${r.total}: ${r.row['Nama']}, Rp${r.jumlah.toLocaleString('id-ID')}`;
        if (mode === 'one') {
          setStatus(`${label}. Periksa lalu klik Simpan.${r.remaining ? ` Sisa ${r.remaining} baris SP2D ini.` : ' Baris terakhir SP2D ini.'}`);
          return;
        }
        setStatus(`Menyimpan ${label}...`);
        await save(r);
        saved++;
        setStatus(`Tersimpan (${saved}): ${label}`);
        await settle();
      }
      setStatus(`Berhenti di batas ${CFG.MAX_PER_RUN} transaksi. ${saved} tersimpan. Klik lagi untuk lanjut.`);
    } finally {
      state.running = false;
    }
  }

  // ====== TOMBOL ======
  const UW = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  // Tombol cadangan: dipakai hanya bila skrip "SAKTI Tools - Panel" tidak terpasang.
  function mountFallback() {
    if (document.getElementById('sakti-auto-fill')) return;
    const box = document.createElement('div');
    box.id = 'sakti-auto-fill';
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
    const btnOne = mk('Isi 1 baris (tanpa Simpan)', '#6e7781');
    const btnAll = mk('▶ Jalankan Otomatis + Simpan semua', '#1f6feb');
    const btnStop = mk('■ Stop', '#cf222e');
    const reset = document.createElement('a');
    reset.textContent = 'reset catatan lokal';
    reset.href = '#';
    reset.style.cssText = 'display:block;margin-top:4px;color:#555';
    const guard = async (mode) => {
      if (state.running) return;
      if (mode === 'all' && !confirm(CONFIRM_ALL)) return;
      btnOne.disabled = btnAll.disabled = true;
      try { await run(mode, setStatus); } catch (e) { console.error(e); setStatus('Error: ' + e.message, true); }
      btnOne.disabled = btnAll.disabled = false;
    };
    btnOne.onclick = () => guard('one');
    btnAll.onclick = () => guard('all');
    btnStop.onclick = () => { state.stop = true; setStatus('Menghentikan setelah transaksi berjalan selesai...'); };
    reset.onclick = (e) => { e.preventDefault(); resetLog(); setStatus('Catatan lokal direset.'); };
    box.append(msg, btnOne, btnAll, btnStop, reset);
    document.body.appendChild(box);
  }

  const CONFIRM_ALL = 'Jalankan otomatis?\n\nSkrip akan MENYIMPAN transaksi Dana Titipan satu per satu untuk semua SP2D yang masih tertunda, sampai habis.\nTekan tombol Stop untuk menghentikan.';

  // Definisi untuk Panel SAKTI Tools (lihat panel-sakti.user.js).
  function buildPanelDef() {
    const start = (mode) => async (ctx) => {
      if (state.running) return;
      if (mode === 'all' && !confirm(CONFIRM_ALL)) return;
      ctx.setBusy(true);
      try { await run(mode, ctx.setStatus); } catch (e) { console.error(e); throw e; }
    };
    return {
      id: 'dana-titipan',
      title: 'Dana Titipan',
      icon: 'Rp',
      hint: 'Isi + Simpan otomatis dari Google Sheet (Pencairan, SPM)',
      help: [
        'Buka menu Mencatat Pembayaran Dana Titipan di SAKTI.',
        '"Isi 1 baris" mengisi form satu transaksi tanpa menyimpan, untuk diperiksa dulu.',
        '"Jalankan Otomatis + Simpan semua" menyimpan satu per satu sampai tidak ada SP2D tertunda.',
        '"Stop" menghentikan setelah transaksi yang sedang berjalan selesai.',
        'Akun Google di browser ini harus punya akses ke sheet Pencairan dan SPM.',
      ],
      actions: [
        { id: 'one', label: 'Isi 1 baris', hint: 'Tanpa Simpan, untuk diperiksa', onClick: start('one') },
        { id: 'all', label: 'Jalankan Otomatis + Simpan semua', hint: 'Sampai tidak ada SP2D tertunda', variant: 'primary', onClick: start('all') },
        { id: 'stop', label: 'Stop', variant: 'danger', stop: true,
          onClick: (ctx) => { state.stop = true; ctx.setStatus('Menghentikan setelah transaksi berjalan selesai...'); } },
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
      if (state.running) { setTimeout(useMain, 1000); return; } // jangan cabut tombol Stop saat proses berjalan
      registered = true;
      const old = document.getElementById('sakti-auto-fill');
      if (old) old.remove(); // panel datang terlambat: pakai panel, hapus tombol cadangan
      UW.SaktiPanel.register(def);
    };
    if (UW.SaktiPanel) { useMain(); return; }
    UW.addEventListener('sakti-panel-ready', useMain, { once: true });
    setTimeout(() => { if (!registered) mountFallback(); }, CFG.PANEL_WAIT_MS);
  }

  if (document.body) startUI();
  else { const iv = setInterval(() => { if (document.body) { clearInterval(iv); startUI(); } }, 100); }
})();
