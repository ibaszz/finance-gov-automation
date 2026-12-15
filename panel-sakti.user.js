// ==UserScript==
// @name         SAKTI Tools - Panel
// @namespace    https://sakti.kemenkeu.go.id/
// @version      1.0
// @description  Panel bersama untuk skrip SAKTI: skrip lain mendaftarkan tombolnya lewat SaktiPanel.register()
// @match        https://sakti.kemenkeu.go.id/*
// @updateURL    https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/panel-sakti.user.js
// @downloadURL  https://raw.githubusercontent.com/ibaszz/finance-gov-automation/main/panel-sakti.user.js
// @homepageURL  https://github.com/ibaszz/finance-gov-automation
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  if (W.SaktiPanel) return; // salinan kedua tidak membuat panel kembar

  const defs = new Map(); // id -> definisi terdaftar (urut pendaftaran)
  let list = null;        // kontainer bagian di shadow root; null sampai host siap

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text; // selalu textContent: teks dari skrip lain tidak dijalankan sebagai HTML
    return e;
  };

  function renderSection(def) {
    const sec = el('section', 'script');
    sec.dataset.id = def.id;
    const head = el('h3', 'title');
    if (def.icon) head.append(el('span', 'icon', def.icon));
    head.append(el('span', null, def.title));
    sec.append(head);
    if (def.hint) sec.append(el('div', 'hint', def.hint));

    const status = el('div', 'status');
    const buttons = [];
    let busy = false;
    const syncButtons = () => buttons.forEach(({ b, a }) => { b.disabled = a.stop ? !busy : busy; });
    const ctx = {
      setStatus(text, isError) { status.textContent = text; status.classList.toggle('err', !!isError); },
      setBusy(v) { busy = !!v; syncButtons(); },
    };

    const actions = el('div', 'actions');
    for (const a of def.actions || []) {
      const b = el('button', 'act ' + (a.variant || 'default'));
      b.type = 'button';
      b.dataset.action = a.id;
      b.append(el('span', 'label', a.label));
      if (a.hint) b.append(el('span', 'ahint', a.hint));
      b.addEventListener('click', async () => {
        try { await a.onClick(ctx); }
        catch (e) { ctx.setStatus('Error: ' + ((e && e.message) || e), true); }
        finally { if (!a.stop) ctx.setBusy(false); } // tombol Stop tidak melepas busy milik proses yang sedang jalan
      });
      buttons.push({ b, a });
      actions.append(b);
    }
    sec.append(actions, status);
    syncButtons();
    return sec;
  }

  function paint(def) {
    const old = [...list.children].find((c) => c.dataset.id === def.id);
    const sec = renderSection(def);
    if (old) old.replaceWith(sec); else list.append(sec);
  }

  function register(def) {
    defs.set(def.id, def);
    if (list) paint(def);
  }

  function mount() {
    const host = document.createElement('div');
    host.id = 'sakti-panel-host';
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = ':host{all:initial} .script{margin:8px 0} .act{display:block;width:100%;text-align:left} .act:disabled{opacity:.6} .err{color:#c00}';
    list = el('div', 'panel');
    root.append(style, list);
    document.body.append(host);
    defs.forEach(paint);
    const q = W.__saktiPanelQueue;
    if (Array.isArray(q)) while (q.length) register(q.shift());
    W.dispatchEvent(new CustomEvent('sakti-panel-ready'));
  }

  W.SaktiPanel = { version: 1, register };
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
