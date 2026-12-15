'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// Membuat JSDOM seperti halaman SAKTI, lalu menjalankan skrip userscript di dalamnya.
// opts: { html, queue, files, beforeEval(window), storage: { collapsed?: string, throws?: boolean }, dom }
function loadPanel(opts = {}) {
  const dom = opts.dom || new JSDOM(opts.html || '<!doctype html><body></body>', {
    runScripts: 'outside-only',
    url: 'https://sakti.kemenkeu.go.id/',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.unsafeWindow = w;
  if (opts.queue) w.__saktiPanelQueue = opts.queue;
  if (opts.storage && opts.storage.collapsed !== undefined) w.sessionStorage.setItem('sakti-panel-collapsed', opts.storage.collapsed);
  if (opts.storage && opts.storage.throws) {
    Object.defineProperty(w, 'sessionStorage', { get() { throw new Error('storage blocked'); } });
  }
  if (opts.beforeEval) opts.beforeEval(w);
  for (const f of opts.files || ['panel-sakti.user.js']) w.eval(read(f));
  return dom;
}

const shadow = (dom) => dom.window.document.querySelector('#sakti-panel-host').shadowRoot;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

module.exports = { loadPanel, shadow, tick, read, ROOT };
