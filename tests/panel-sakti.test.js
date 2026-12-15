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
