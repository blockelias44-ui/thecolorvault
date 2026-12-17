/* THE VAULT SHOP v2. Rendering only. Balance, ownership, purchase and equip all come from the game's own API
   (window.__VAULT_SHOP_API__), which calls the server. Nothing here decides a balance or a purchase result. */
(function () {
  'use strict';
  const RAR = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  /* Rarity: uses it.rarity if the server ever provides it. Until then it is derived from price (presentation only). */
  const rarityOf = it => RAR.includes(it.rarity) ? it.rarity : it.price >= 100 ? 'mythic' : it.price >= 80 ? 'legendary' : it.price >= 60 ? 'epic' : it.price >= 40 ? 'rare' : 'common';
  /* Collections are presentation groups of existing catalog items. They have NO bundle price: nothing is sold as a bundle yet. */
  const COLLECTIONS = [
    { id: 'midnight', name: 'Midnight Collection', blurb: 'Deep-night palette with technical detail.', ids: ['theme-midnight', 'board-blueprint', 'symbols-technical', 'bg-dusk'] },
    { id: 'imperial', name: 'Imperial Collection', blurb: 'Brass, ivory and engraved finishes.', ids: ['theme-ivory', 'board-engraved', 'frame-brass', 'ach-plaque'] },
    { id: 'precision', name: 'Precision Collection', blurb: 'Clean lines for exact players.', ids: ['theme-meridian', 'board-precision', 'symbols-outline', 'avatar-lattice'] }
  ];
  const ROWS = [
    ['Icon Packs', i => i.slot === 'symbols'], ['Themes', i => i.slot === 'theme'], ['Board Designs', i => i.slot === 'board'],
    ['Banners', i => i.slot === 'pbg'], ['Avatars & Frames', i => i.slot === 'avatar' || i.slot === 'frame'], ['Achievement Styles', i => i.slot === 'ach']
  ];
  const TABS = [['all', 'All', () => true], ['icons', 'Icons', i => i.slot === 'symbols'], ['themes', 'Themes', i => i.slot === 'theme'], ['boards', 'Boards', i => i.slot === 'board'],
    ['banners', 'Banners', i => i.slot === 'pbg'], ['avatars', 'Avatars', i => i.slot === 'avatar' || i.slot === 'frame']];
  const ui = { view: 'shop', cur: null, col: null, tab: 'all', rar: 'all', sort: 'default', q: '', slide: 0, timer: null };

  function h(tag, cls, txt, attrs) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function btn(txt, cls, fn) { const b = h('button', cls, txt, { type: 'button' }); b.addEventListener('click', fn); return b; }
  function badge(it) { return h('span', 'rb', rarityOf(it)); }
  function left(ms) { const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + hh + 'h ' + m + 'm ' + (s % 60) + 's'; }
  const live = it => !it.available_until || Date.parse(it.available_until) > Date.now();

  function paint(root, api) {
    const S = api.shop, prevScroll = root.scrollTop; clearInterval(ui.timer); root.textContent = '';
    const wrap = h('div', 'vs2'); root.appendChild(wrap);
    const u = api.sUser();
    const items = S.items.filter(live);
    const go = (view, id) => { ui.view = view; if (view === 'item') ui.cur = id; if (view === 'col') ui.col = id; paint(root, api); root.scrollTop = 0; };
    const open = it => go('item', it.id);

    function status(it) { return api.isOwned(it) ? (api.isEquipped(it) ? 'Equipped' : 'Owned') : null; }
    function card(it) {
      const c = h('div', 'card', null, { role: 'button', tabindex: '0', 'data-r': rarityOf(it), 'aria-label': it.name + ', ' + rarityOf(it) + ', open preview' });
      const t = h('div', 'thumb'); t.appendChild(api.preview(it, false)); c.appendChild(t);
      const b = h('div', 'cb'); b.appendChild(h('h4', null, it.name));
      const m = h('div', 'm'); m.appendChild(badge(it));
      const st = status(it);
      if (st) m.appendChild(h('span', 'own', st.toUpperCase()));
      else { const p = h('span', 'pr', it.price === 0 ? 'FREE' : it.price + ' VC'); if (it.original_price > it.price) p.appendChild(h('span', 'was', it.original_price + ' VC')); m.appendChild(p); }
      b.appendChild(m);
      if (it.available_until) { const cd = h('div', 'cd', 'Ends in ' + left(Date.parse(it.available_until) - Date.now())); cd.dataset.until = it.available_until; b.appendChild(cd); }
      c.appendChild(b); c.addEventListener('click', () => open(it)); c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(it); } });
      return c;
    }
    function section(title, sub) { const s = h('section'), hd = h('div', 'sh'); hd.appendChild(h('h2', null, title)); if (sub) hd.appendChild(h('span', null, sub)); s.appendChild(hd); wrap.appendChild(s); return s; }

    /* ---------- DETAIL SCREEN ---------- */
    if (ui.view === 'item' && api.itemOf(ui.cur)) {
      const it = api.itemOf(ui.cur), own = api.isOwned(it), eq = api.isEquipped(it);
      const back = btn('← Back to Shop', 'back', () => go('shop')); wrap.appendChild(back);
      const d = h('div', 'det'); d.dataset.r = rarityOf(it);
      const stage = h('div', 'stage'); stage.appendChild(api.preview(it, true)); d.appendChild(stage);
      const side = h('div', 'side'); const r = h('div'); r.appendChild(badge(it)); side.appendChild(r);
      const t = h('h1', null, it.name); t.tabIndex = -1; side.appendChild(t);
      side.appendChild(h('p', 'sub', api.catOf(it) + ' · ' + api.SLOT_NAME[it.slot]));
      side.appendChild(h('p', null, it.description));
      side.appendChild(h('p', 'sub', 'The preview shows this item applied. Nothing changes until you equip it.'));
      const kv = (a, b) => { const k = h('div', 'kv'); k.appendChild(h('span', null, a)); k.appendChild(h('b', null, b)); return k; };
      side.appendChild(kv('Ownership', own ? (eq ? 'Equipped' : 'Owned') : 'Not owned'));
      side.appendChild(kv('Price', own ? (it.is_default ? 'Free' : 'Owned') : it.price + ' VC'));
      if (it.available_until) side.appendChild(kv('Available until', new Date(it.available_until).toLocaleString()));
      const say = h('p', 'msg' + (S.warn ? ' w' : ''), S.msg || '', { role: 'status' }), a = h('div', 'acts');
      if (own) { const b = btn(eq ? (it.is_default ? 'Equipped' : 'Unequip') : 'Equip', eq && !it.is_default ? '' : 'pri', () => api.doEquip(it, !eq)); if (eq && it.is_default) b.disabled = true; a.appendChild(b); }
      else if (!u) { if (!S.msg) say.textContent = 'Sign in to earn Vault Credits and unlock cosmetics.'; a.appendChild(btn('Sign in', 'pri', api.signIn)); }
      else if (S.balance == null) { if (!S.msg) say.textContent = S.error || 'Loading your balance…'; }
      else { side.appendChild(kv('Your balance', S.balance + ' VC'));
        if (S.balance < it.price) { if (!S.msg) say.textContent = 'You need ' + (it.price - S.balance) + ' more credits.'; const x = btn('Not enough credits', '', () => {}); x.disabled = true; a.appendChild(x); }
        else { const x = btn(S.buying ? 'Please wait…' : 'Buy for ' + it.price + ' VC', 'pri', () => api.doBuy(it)); x.disabled = S.buying; a.appendChild(x); } }
      side.appendChild(a); side.appendChild(say); d.appendChild(side); wrap.appendChild(d);
      return finish();
    }
    /* ---------- COLLECTION DETAIL ---------- */
    if (ui.view === 'col') {
      const col = COLLECTIONS.find(c => c.id === ui.col), parts = col ? col.ids.map(api.itemOf).filter(Boolean) : [];
      wrap.appendChild(btn('← Back to Shop', 'back', () => go('shop')));
      const hd = h('div', 'sh'); hd.appendChild(h('h1', null, col ? col.name : 'Collection')); wrap.appendChild(hd);
      if (col) { wrap.appendChild(h('p', 'sub', col.blurb));
        const tot = parts.reduce((s, i) => s + i.price, 0);
        wrap.appendChild(h('p', null, 'Total if bought individually: ' + tot + ' VC. Preview only: bundle pricing and savings are not available yet, so each item is bought on its own.'));
        const g = h('div', 'parts'); parts.forEach(i => g.appendChild(card(i))); wrap.appendChild(g); }
      return finish();
    }

    /* ---------- SHOP ---------- */
    const hd = h('div', 'hd'), tt = h('h1', null, 'THE VAULT SHOP'); tt.appendChild(h('span', 'live')); tt.lastChild.appendChild(h('i')); tt.lastChild.appendChild(document.createTextNode('LIVE')); hd.appendChild(tt);
    const bal = h('div', 'bal'); bal.appendChild(h('small', null, 'YOUR VAULT CREDITS')); bal.appendChild(h('b', null, u && S.balance != null ? S.balance.toLocaleString() + ' VC' : '–')); hd.appendChild(bal); wrap.appendChild(hd);
    if (!u) { const n = h('div', 'note'); n.appendChild(h('span', null, 'Browsing as a guest. Sign in to earn Vault Credits and keep your collection.')); n.appendChild(btn('Sign in', 'pri', api.signIn)); wrap.appendChild(n); }
    if (u && !S.loaded) wrap.appendChild(h('div', 'note', 'Loading the shop…'));
    if (u && S.error) { const n = h('div', 'note err'); n.appendChild(h('span', null, S.error, { role: 'alert' })); n.appendChild(btn('Try again', '', api.retry)); wrap.appendChild(n); }

    /* Featured Drops */
    const feat = items.filter(i => i.preview_configuration && i.preview_configuration.featured).concat(items.filter(i => !api.isOwned(i)).sort((a, b) => b.price - a.price)).filter((i, k, a) => a.indexOf(i) === k).slice(0, 5);
    if (feat.length) {
      const s = section('Featured Drops'), car = h('div', 'car'), trk = h('div', 'trk', null, { tabindex: '0', 'aria-label': 'Featured drops' });
      feat.forEach((it, k) => {
        const sl = h('article', 'slide', null, { 'data-r': rarityOf(it), 'aria-label': (k + 1) + ' of ' + feat.length + ': ' + it.name });
        const art = h('div', 'art'); art.appendChild(api.preview(it, true)); sl.appendChild(art);
        const inf = h('div', 'info'); inf.appendChild(h('span', 'tag', 'FEATURED')); inf.appendChild(h('h3', null, it.name));
        const m = h('div'); m.appendChild(badge(it)); inf.appendChild(m); inf.appendChild(h('p', 'sub', api.catOf(it) + ' · ' + api.SLOT_NAME[it.slot]));
        const st = status(it); inf.appendChild(h('div', 'price', st ? st : it.price === 0 ? 'FREE' : it.price + ' VC'));
        const a = h('div', 'acts'); a.appendChild(btn('Preview', '', () => open(it)));
        if (!st && it.price > 0) { const bb = btn('Buy', 'pri', () => open(it)); a.appendChild(bb); }
        inf.appendChild(a); sl.appendChild(inf); trk.appendChild(sl);
      });
      car.appendChild(trk);
      const dots = h('div', 'dots'), sync = () => { const i = Math.round(trk.scrollLeft / Math.max(1, trk.clientWidth)); ui.slide = i; [...dots.children].forEach((d, k) => d.setAttribute('aria-current', String(k === i))); };
      feat.forEach((_, k) => { const d = btn('', '', () => trk.scrollTo({ left: k * trk.clientWidth, behavior: 'smooth' })); d.setAttribute('aria-label', 'Show slide ' + (k + 1)); dots.appendChild(d); });
      const step = dir => trk.scrollBy({ left: dir * trk.clientWidth, behavior: 'smooth' });
      const l = btn('‹', 'arw l', () => step(-1)), r = btn('›', 'arw r', () => step(1)); l.setAttribute('aria-label', 'Previous slide'); r.setAttribute('aria-label', 'Next slide');
      car.appendChild(l); car.appendChild(r); trk.addEventListener('scroll', sync); s.appendChild(car); s.appendChild(dots);
      requestAnimationFrame(() => { trk.scrollLeft = ui.slide * trk.clientWidth; sync(); });
    }
    /* Weekly Offers: only items carrying a real original_price above price. */
    const offers = items.filter(i => i.original_price > i.price);
    const wk = section('Weekly Offers', offers.length ? 'Refreshes weekly' : '');
    if (offers.length) { const row = h('div', 'row'); offers.forEach(i => row.appendChild(card(i))); wk.appendChild(row); } else wk.appendChild(h('div', 'empty', 'No offers are live right now. Discounts appear here only when the shop sets a real sale price.'));
    /* Limited Drops: only items with a real future available_until. */
    const lim = items.filter(i => i.available_until);
    const ld = section('Limited Drops', lim.length ? 'Real end times' : '');
    if (lim.length) { const row = h('div', 'row'); lim.forEach(i => row.appendChild(card(i))); ld.appendChild(row); } else ld.appendChild(h('div', 'empty', 'No limited drops are live right now.'));
    /* Collections (preview only) */
    const bs = section('Bundles', 'Collection previews'), brow = h('div', 'row');
    COLLECTIONS.forEach(col => { const parts = col.ids.map(api.itemOf).filter(Boolean); if (parts.length < 2) return;
      const b = h('div', 'bun', null, { role: 'button', tabindex: '0', 'aria-label': col.name + ' collection preview' }), st = h('div', 'strip'); parts.slice(0, 3).forEach(p => st.appendChild(api.preview(p, false))); b.appendChild(st);
      b.appendChild(h('h4', null, col.name)); b.appendChild(h('small', null, parts.length + ' items · ' + parts.reduce((s, i) => s + i.price, 0) + ' VC if bought individually')); b.appendChild(h('span', 'pill', 'PREVIEW ONLY · NO BUNDLE PRICE'));
      const f = () => go('col', col.id); b.addEventListener('click', f); b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }); brow.appendChild(b); });
    bs.appendChild(brow);
    /* Category rows */
    ROWS.forEach(([name, fn]) => { const list = items.filter(fn).sort((a, b) => a.sort_order - b.sort_order); if (!list.length) return; const s = section(name), row = h('div', 'row'); list.forEach(i => row.appendChild(card(i))); s.appendChild(row); });
    /* Explore the Collection */
    const ex = section('Explore the Collection'), tabs = h('div', 'tabs', null, { role: 'tablist', 'aria-label': 'Collection categories' }), grid = h('div', 'grid', null, { 'aria-live': 'polite' });
    const draw = () => {
      const tab = TABS.find(t => t[0] === ui.tab) || TABS[0], q = ui.q.trim().toLowerCase();
      let list = items.filter(tab[2]).filter(i => ui.rar === 'all' || rarityOf(i) === ui.rar).filter(i => !q || (i.name + ' ' + i.description).toLowerCase().includes(q));
      if (ui.sort === 'low') list.sort((a, b) => a.price - b.price); else if (ui.sort === 'high') list.sort((a, b) => b.price - a.price); else if (ui.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name)); else list.sort((a, b) => a.sort_order - b.sort_order);
      grid.textContent = ''; if (!list.length) grid.appendChild(h('div', 'empty', 'Nothing matches. Try another category or clear the search.')); list.forEach(i => grid.appendChild(card(i)));
    };
    TABS.forEach(t => { const b = btn(t[1], '', () => { ui.tab = t[0]; [...tabs.children].forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(ui.tab === t[0])); tabs.appendChild(b); });
    const tools = h('div', 'tools'), q = h('input', null, null, { type: 'search', placeholder: 'Search cosmetics', 'aria-label': 'Search cosmetics' }); q.value = ui.q; q.addEventListener('input', () => { ui.q = q.value; draw(); });
    const sel = (label, opts, key) => { const s = h('select', null, null, { 'aria-label': label }); opts.forEach(o => { const e = h('option', null, o[1]); e.value = o[0]; s.appendChild(e); }); s.value = ui[key]; s.addEventListener('change', () => { ui[key] = s.value; draw(); }); return s; };
    tools.appendChild(q); tools.appendChild(sel('Filter by rarity', [['all', 'All rarities']].concat(RAR.map(r => [r, r[0].toUpperCase() + r.slice(1)])), 'rar'));
    tools.appendChild(sel('Sort', [['default', 'Featured order'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['name', 'Name']], 'sort'));
    ex.appendChild(tabs); ex.appendChild(tools); ex.appendChild(grid); draw();
    finish();

    function finish() {
      const cds = [...wrap.querySelectorAll('.cd')];
      if (cds.length) ui.timer = setInterval(() => { if (!wrap.isConnected) return clearInterval(ui.timer); let expired = false; cds.forEach(c => { const ms = Date.parse(c.dataset.until) - Date.now(); if (ms <= 0) expired = true; else c.textContent = 'Ends in ' + left(ms); }); if (expired) { clearInterval(ui.timer); api.retry(); } }, 1000);
      root.scrollTop = prevScroll;
      if (ui.view !== 'shop') { const f = wrap.querySelector('h1[tabindex]') || wrap.querySelector('button'); if (f && ui.justOpened !== ui.view + ui.cur + ui.col) { ui.justOpened = ui.view + ui.cur + ui.col; f.focus({ preventScroll: true }); } }
      else ui.justOpened = null;
    }
  }
  window.VaultShopV2 = { paint, reset() { ui.view = 'shop'; ui.cur = null; ui.col = null; }, _rarityOf: rarityOf };
})();
