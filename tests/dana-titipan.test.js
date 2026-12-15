'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPanel, shadow, tick } = require('./helpers');

const DANA = 'sakti-dana-titipan.user.js';
const stub = (w) => { w.GM_xmlhttpRequest = () => {}; w.confirm = () => false; };
const emptyDom = () => loadPanel({ files: [] });
const addPanel = (dom) => loadPanel({ dom, files: ['panel-sakti.user.js'] });
const addDana = (dom) => loadPanel({ dom, files: [DANA], beforeEval: stub });
const fallback = (dom) => dom.window.document.getElementById('sakti-auto-fill');
const ACTIONS = ['one', 'all', 'stop', 'reset'];

test('dengan panel: terdaftar dan tanpa tombol lama', async () => {
  const dom = emptyDom();
  addPanel(dom);
  addDana(dom);
  const sec = shadow(dom).querySelector('section[data-id="dana-titipan"]');
  assert.ok(sec);
  assert.deepEqual([...sec.querySelectorAll('button.act')].map((b) => b.dataset.action), ACTIONS);
  await tick(1700);
  assert.equal(fallback(dom), null);
  dom.window.close();
});

test('skrip lebih dulu dari panel: terdaftar, tanpa tombol lama', async () => {
  const dom = emptyDom();
  addDana(dom);
  await tick(300);
  addPanel(dom);
  await tick(1700);
  assert.ok(shadow(dom).querySelector('section[data-id="dana-titipan"]'));
  assert.equal(fallback(dom), null);
  dom.window.close();
});

test('tanpa panel: cadangan muncul setelah 1,5 detik', async () => {
  const dom = emptyDom();
  addDana(dom);
  await tick(1000);
  assert.equal(fallback(dom), null);
  await tick(700);
  assert.ok(fallback(dom));
  assert.match(fallback(dom).textContent, /Jalankan Otomatis/);
  dom.window.close();
});

test('panel terlambat menghapus cadangan, tanpa tombol ganda', async () => {
  const dom = emptyDom();
  addDana(dom);
  await tick(1700);
  assert.ok(fallback(dom));
  addPanel(dom);
  assert.equal(fallback(dom), null);
  assert.equal(shadow(dom).querySelectorAll('section[data-id="dana-titipan"]').length, 1);
  dom.window.close();
});

test('aksi stop nonaktif saat diam; reset menghapus catatan lokal', () => {
  const dom = emptyDom();
  addPanel(dom);
  addDana(dom);
  const s = shadow(dom);
  assert.equal(s.querySelector('[data-action="stop"]').disabled, true);
  dom.window.localStorage.setItem('saktiDanaTitipanSaved', '{"a":1}');
  s.querySelector('[data-action="reset"]').click();
  assert.equal(dom.window.localStorage.getItem('saktiDanaTitipanSaved'), null);
  dom.window.close();
});

// ===== Perbaikan hasil tinjauan akhir (I1) =====
test('panel terlambat saat proses berjalan: tombol cadangan (Stop) dipertahankan sampai selesai', async () => {
  const dom = emptyDom();
  const calls = [];
  loadPanel({ dom, files: [DANA], beforeEval: (w) => { w.GM_xmlhttpRequest = (o) => calls.push(o); w.confirm = () => true; } });
  await tick(1700);
  const fb = fallback(dom);
  assert.ok(fb);
  [...fb.querySelectorAll('button')].find((b) => /Jalankan Otomatis/.test(b.textContent)).click();
  await tick(20);
  assert.ok(calls.length >= 1); // proses berjalan: menunggu Google Sheet
  addPanel(dom);
  assert.ok(fallback(dom), 'tombol cadangan harus tetap ada selama proses berjalan');
  assert.equal(shadow(dom).querySelector('section[data-id="dana-titipan"]'), null);
  calls.forEach((c) => c.onerror({ error: 'x' })); // proses berakhir dengan error
  await tick(1300);
  assert.equal(fallback(dom), null);
  assert.ok(shadow(dom).querySelector('section[data-id="dana-titipan"]'));
  dom.window.close();
});
