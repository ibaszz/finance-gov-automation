'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPanel, shadow, tick } = require('./helpers');

const def = (over = {}) => ({
  id: 'a', title: 'Judul A',
  actions: [{ id: 'x', label: 'Tombol X', onClick() {} }],
  ...over,
});

test('register menampilkan bagian dengan judul dan tombol', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def());
  const s = shadow(dom);
  const sec = s.querySelector('section[data-id="a"]');
  assert.ok(sec);
  assert.match(sec.textContent, /Judul A/);
  assert.equal(s.querySelector('button[data-action="x"]').textContent.includes('Tombol X'), true);
});

test('antrean sebelum panel siap diproses', () => {
  const dom = loadPanel({ queue: [def()] });
  assert.ok(shadow(dom).querySelector('section[data-id="a"]'));
  assert.equal(dom.window.__saktiPanelQueue.length, 0);
});

test('event sakti-panel-ready terpicu sekali', () => {
  let n = 0;
  loadPanel({ beforeEval: (w) => w.addEventListener('sakti-panel-ready', () => n++) });
  assert.equal(n, 1);
});

test('id sama mengganti bagian', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def({ title: 'Lama' }));
  dom.window.SaktiPanel.register(def({ title: 'Baru' }));
  const secs = shadow(dom).querySelectorAll('section[data-id="a"]');
  assert.equal(secs.length, 1);
  assert.match(secs[0].textContent, /Baru/);
  assert.doesNotMatch(secs[0].textContent, /Lama/);
});

test('salinan kedua panel tidak membuat host kembar', () => {
  const dom = loadPanel();
  const first = dom.window.SaktiPanel;
  loadPanel({ dom });
  assert.equal(dom.window.document.querySelectorAll('#sakti-panel-host').length, 1);
  assert.equal(dom.window.SaktiPanel, first);
});

test('klik tombol memanggil onClick dengan ctx dan status', async () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def({
    actions: [
      { id: 'ok', label: 'Ok', onClick: (ctx) => ctx.setStatus('halo') },
      { id: 'bad', label: 'Bad', onClick: (ctx) => ctx.setStatus('buruk', true) },
    ],
  }));
  const s = shadow(dom);
  s.querySelector('[data-action="ok"]').click();
  await tick();
  const st = s.querySelector('section[data-id="a"] .status');
  assert.equal(st.textContent, 'halo');
  assert.equal(st.classList.contains('err'), false);
  s.querySelector('[data-action="bad"]').click();
  await tick();
  assert.equal(st.textContent, 'buruk');
  assert.equal(st.classList.contains('err'), true);
});

test('setBusy menonaktifkan tombol biasa dan mengaktifkan tombol stop', async () => {
  const dom = loadPanel();
  let ctxRef;
  dom.window.SaktiPanel.register(def({
    actions: [
      { id: 'run', label: 'Run', onClick: (ctx) => { ctxRef = ctx; ctx.setBusy(true); return new Promise(() => {}); } },
      { id: 'stop', label: 'Stop', stop: true, onClick() {} },
    ],
  }));
  const s = shadow(dom);
  const run = s.querySelector('[data-action="run"]'), stop = s.querySelector('[data-action="stop"]');
  assert.equal(stop.disabled, true);
  assert.equal(run.disabled, false);
  run.click();
  await tick();
  assert.equal(run.disabled, true);
  assert.equal(stop.disabled, false);
});

for (const [name, fn] of [
  ['sinkron', () => { throw new Error('boom'); }],
  ['async', async () => { throw new Error('boom'); }],
]) {
  test(`onClick yang melempar error (${name})`, async () => {
    const dom = loadPanel();
    dom.window.SaktiPanel.register(def({
      actions: [{ id: 'run', label: 'Run', onClick: (ctx) => { ctx.setBusy(true); return fn(); } }],
    }));
    const s = shadow(dom);
    s.querySelector('[data-action="run"]').click();
    await tick(10);
    const st = s.querySelector('.status');
    assert.match(st.textContent, /boom/);
    assert.equal(st.classList.contains('err'), true);
    assert.equal(s.querySelector('[data-action="run"]').disabled, false);
  });
}

test('teks skrip tidak dijalankan sebagai HTML', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def({ title: '<img src=x onerror=1>' }));
  const s = shadow(dom);
  assert.equal(s.querySelector('img'), null);
  assert.match(s.textContent, /<img src=x onerror=1>/);
});

// ===== Task 2: tampilan =====
const host = (dom) => dom.window.document.querySelector('#sakti-panel-host');

test('panel tersembunyi bila belum ada skrip', () => {
  const dom = loadPanel();
  assert.equal(host(dom).hidden, true);
  dom.window.SaktiPanel.register(def());
  assert.equal(host(dom).hidden, false);
});

test('lipat dan buka lewat .head', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def());
  const s = shadow(dom);
  s.querySelector('.head').click();
  assert.equal(s.querySelector('.panel').classList.contains('collapsed'), true);
  s.querySelector('.head').click();
  assert.equal(s.querySelector('.panel').classList.contains('collapsed'), false);
});

test('status lipat disimpan di sessionStorage dan dibaca ulang', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def());
  shadow(dom).querySelector('.head').click();
  assert.equal(dom.window.sessionStorage.getItem('sakti-panel-collapsed'), '1');
  const dom2 = loadPanel({ storage: { collapsed: '1' } });
  assert.equal(shadow(dom2).querySelector('.panel').classList.contains('collapsed'), true);
});

test('sessionStorage melempar error: panel tetap tampil terbuka', () => {
  const dom = loadPanel({ storage: { throws: true } });
  dom.window.SaktiPanel.register(def());
  const s = shadow(dom);
  assert.equal(s.querySelector('.panel').classList.contains('collapsed'), false);
  s.querySelector('.head').click(); // tidak melempar
  assert.equal(s.querySelector('.panel').classList.contains('collapsed'), true);
});

test('bantuan: tombol hanya bila help ada, dialog tampil dan bisa ditutup', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def({ id: 'tanpa' }));
  dom.window.SaktiPanel.register(def({ id: 'dengan', help: ['Langkah satu', 'Langkah dua'] }));
  const s = shadow(dom);
  assert.equal(s.querySelector('section[data-id="tanpa"] button.help'), null);
  const sec = s.querySelector('section[data-id="dengan"]');
  assert.equal(sec.querySelector('.help-dialog'), null);
  sec.querySelector('button.help').click();
  const dlg = sec.querySelector('.help-dialog');
  assert.match(dlg.textContent, /Langkah satu/);
  assert.match(dlg.textContent, /Langkah dua/);
  dlg.querySelector('.help-close').click();
  assert.equal(sec.querySelector('.help-dialog'), null);
});

test('tema bawaan esdm', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register(def());
  assert.equal(shadow(dom).querySelector('.panel').classList.contains('t-esdm'), true);
});

test('register tanpa actions tetap tampil', () => {
  const dom = loadPanel();
  dom.window.SaktiPanel.register({ id: 'k', title: 'Kosong', hint: 'Hanya info' });
  const sec = shadow(dom).querySelector('section[data-id="k"]');
  assert.match(sec.textContent, /Kosong/);
  assert.match(sec.textContent, /Hanya info/);
});

// ===== Perbaikan hasil tinjauan akhir (I2) =====
test('definisi rusak tidak menghentikan panel untuk skrip lain', () => {
  let ready = 0;
  const dom = loadPanel({
    queue: [{ id: 'bad', title: 'Rusak', actions: 5 }, null, def({ id: 'good' })],
    beforeEval: (w) => w.addEventListener('sakti-panel-ready', () => ready++),
  });
  assert.equal(ready, 1);
  assert.ok(shadow(dom).querySelector('section[data-id="good"]'));
  assert.equal(shadow(dom).querySelector('section[data-id="bad"]'), null);
  assert.doesNotThrow(() => dom.window.SaktiPanel.register({ id: 'b2', title: 'x', actions: 5 }));
  assert.doesNotThrow(() => dom.window.SaktiPanel.register(undefined));
  assert.ok(shadow(dom).querySelector('section[data-id="good"]'));
});
