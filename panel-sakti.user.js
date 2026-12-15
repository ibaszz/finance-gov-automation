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

  const TEMA = 'esdm'; // 'esdm' (kuning-hitam) | 'terang' | 'gelap'
  const KEY = 'sakti-panel-collapsed';

  const defs = new Map(); // id -> definisi terdaftar (urut pendaftaran)
  let host = null, panel = null, list = null; // null sampai host siap

  const store = {
    get() { try { return W.sessionStorage.getItem(KEY); } catch (e) { return null; } },
    set(v) { try { W.sessionStorage.setItem(KEY, v); } catch (e) { /* abaikan */ } },
  };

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
    if (def.help && def.help.length) {
      const hb = el('button', 'help', '?');
      hb.type = 'button';
      hb.title = 'Petunjuk';
      hb.addEventListener('click', () => {
        if (sec.querySelector('.help-dialog')) return;
        const dlg = el('div', 'help-dialog');
        const ul = el('ul');
        def.help.forEach((t) => ul.append(el('li', null, t)));
        const close = el('button', 'help-close', 'Tutup');
        close.type = 'button';
        close.addEventListener('click', () => dlg.remove());
        dlg.append(ul, close);
        sec.append(dlg);
      });
      head.append(hb);
    }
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
    host.hidden = false;
  }

  function register(def) {
    try {
      if (!def || !def.id) throw new Error('definisi tanpa id');
      defs.set(def.id, def);
      if (list) paint(def);
    } catch (e) {
      // satu definisi rusak tidak boleh merusak panel untuk skrip lain
      if (def && def.id) defs.delete(def.id);
      console.error('[SAKTI Tools] register gagal:', e);
    }
  }

  const CSS_TEXT = `
:host{all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483000;font:14px/1.4 "Segoe UI",Arial,sans-serif}
:host([hidden]){display:none}
*{box-sizing:border-box;font-family:inherit}
.panel{--bg:#fff;--line:#e4e7ec;--head:#fff;--headText:#101828;--card:#fff;--cardLine:#eaecf0;--hint:#667085;--accent:#1f6f43;--accentText:#fff;--soft:#f2f4f7;--text:#1d2939;
 width:304px;max-width:calc(100vw - 40px);background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 36px rgba(16,24,40,.22);overflow:hidden}
.head{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;padding:12px 14px;cursor:pointer;background:var(--head);color:var(--headText);font-weight:800;font-size:15px;border-bottom:1px solid var(--line)}
.head:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.chev{margin-left:auto;font-size:12px;transition:transform .25s}
.body{max-height:calc(100vh - 190px);overflow:auto;padding:6px 12px 12px}
.panel.collapsed{width:auto;border-radius:999px}
.panel.collapsed .head{border-bottom:0;padding:9px 16px}
.panel.collapsed .body{display:none}
.panel.collapsed .chev{transform:rotate(180deg)}
.script{margin:10px 0}
.title{display:flex;align-items:center;gap:8px;margin:0 0 2px;font-size:14px;font-weight:700}
.icon{display:grid;place-items:center;width:24px;height:24px;border-radius:7px;background:var(--soft);font-size:10px;font-weight:800}
.hint{font-size:11.5px;color:var(--hint);margin-bottom:6px}
.help{all:unset;margin-left:auto;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--accent);color:var(--accentText);font-weight:800;font-size:12px;cursor:pointer}
.help:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.help-dialog{margin-top:6px;padding:8px 10px;border:1px solid var(--cardLine);border-radius:10px;background:var(--soft);font-size:12px}
.help-dialog ul{margin:0 0 6px;padding-left:18px}
.help-close{all:unset;cursor:pointer;font-weight:700;color:var(--accent)}
.actions{display:flex;flex-direction:column;gap:6px}
.act{all:unset;box-sizing:border-box;display:flex;flex-direction:column;width:100%;padding:8px 10px;border:1px solid var(--cardLine);border-radius:10px;background:var(--card);cursor:pointer;transition:background .18s,transform .12s}
.act:hover{background:var(--soft)}
.act:active{transform:scale(.98)}
.act:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.act:disabled{opacity:.55;cursor:not-allowed}
.act .label{font-weight:700;font-size:13px}
.act .ahint{font-size:11.5px;color:var(--hint)}
.act.primary{background:var(--accent);border-color:var(--accent);color:var(--accentText)}
.act.primary .ahint{color:var(--accentText);opacity:.8}
.act.danger{border-color:#fecdca;color:#b42318}
.status{margin-top:6px;font-size:12px;word-break:break-word}
.status:empty{display:none}
.status.err{color:#b42318}
.t-esdm{--head:#f5e62a;--headText:#111;--line:#eee7a0;--accent:#111;--accentText:#f5e62a;--soft:#fffbd1}
.t-gelap{--bg:#111827;--line:#1f2937;--head:#0b1220;--headText:#f9fafb;--card:#1f2937;--cardLine:#273244;--hint:#9ca3af;--accent:#f5e62a;--accentText:#111;--soft:#273244;--text:#f3f4f6}
.t-gelap .act.danger{color:#fca5a5;border-color:#7f1d1d}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

  function mount() {
    host = document.createElement('div');
    host.id = 'sakti-panel-host';
    host.hidden = true; // tampil setelah ada skrip yang mendaftar
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    panel = el('div', 'panel t-' + TEMA);
    const head = el('button', 'head');
    head.type = 'button';
    head.append(el('span', null, 'SAKTI Tools'), el('span', 'chev', '▼'));
    list = el('div', 'body');
    panel.append(head, list);
    const setCollapsed = (c) => { panel.classList.toggle('collapsed', c); head.setAttribute('aria-expanded', String(!c)); };
    setCollapsed(store.get() === '1');
    head.addEventListener('click', () => {
      const c = !panel.classList.contains('collapsed');
      setCollapsed(c);
      store.set(c ? '1' : '0');
    });
    root.append(style, panel);
    document.body.append(host);
    try {
      [...defs.values()].forEach(register);
      const q = W.__saktiPanelQueue;
      if (Array.isArray(q)) while (q.length) register(q.shift());
    } finally {
      W.dispatchEvent(new CustomEvent('sakti-panel-ready'));
    }
  }

  W.SaktiPanel = { version: 1, register };
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
