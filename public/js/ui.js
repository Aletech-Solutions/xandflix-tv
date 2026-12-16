/* Xandflix TV - shared UI pieces: icons, side rail, cards, rows, buttons, option menus. */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h;

  /* ---------- icons (inline SVG, 24x24, stroke) ---------- */
  var ICONS = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z"/>',
    heartFill: '<path fill="currentColor" d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z"/>',
    film: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M7.5 4.5v15M16.5 4.5v15M3.5 9h4M3.5 15h4M16.5 9h4M16.5 15h4"/>',
    tv: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m9 2.5 3 3.5 3-3.5"/>',
    star: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.3l-4.8 2.6.9-5.4-3.9-3.8 5.4-.8Z"/>',
    folder: '<path d="M3.5 7.5v11h17V9.5h-8l-2-2.5h-7Z"/>',
    book: '<path d="M5 4.5h10.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3Z"/><path d="M5 17a3 3 0 0 1 3-3h10.5"/>',
    sparkle: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.9L12 18.2l-1.8-5.5L4.5 10.8 10.2 9Z"/>',
    stack: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M6.5 5h11M9 2.5h6"/>',
    play: '<path fill="currentColor" stroke="none" d="M7 4.5v15l12.5-7.5Z"/>',
    pause: '<path fill="currentColor" stroke="none" d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.1"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back10: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/><text x="12" y="15.2" font-size="6.5" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif" font-weight="700">10</text>',
    fwd10: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9"/><path d="M19.5 4.5V9H15"/><text x="12" y="15.2" font-size="6.5" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif" font-weight="700">10</text>',
    next: '<path fill="currentColor" stroke="none" d="M5 4.5v15l10-7.5Z"/><path d="M18.5 4.5v15"/>',
    subs: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M6.5 14.5h4M12.5 14.5h5M6.5 11h7M15.5 11h2"/>',
    restart: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/>',
    user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    logout: '<path d="M14 4.5H6v15h8"/><path d="M10.5 12H20m-3.5-3.5L20 12l-3.5 3.5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    backspace: '<path d="M8.5 5.5H20v13H8.5L3.5 12Z"/><path d="m11.5 9.5 5 5m0-5-5 5"/>',
    space: '<path d="M4.5 10v4h15v-4"/>',
    chevronLeft: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>'
  };
  XF.icon = function (name, cls) {
    var span = h('span.icon' + (cls ? '.' + cls : ''), { 'aria-hidden': 'true' });
    span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
    return span;
  };

  function viewIcon(view) {
    switch (view.CollectionType) {
      case 'movies': return 'film';
      case 'tvshows': return 'tv';
      case 'boxsets': return 'stack';
      default: return 'folder';
    }
  }

  /* ---------- side rail (expands when focused) ---------- */
  var viewsCache = null;
  XF.loadViews = function () {
    if (viewsCache) return Promise.resolve(viewsCache);
    return XF.api.views().then(function (v) { viewsCache = v; return v; });
  };
  XF.on('account', function () { viewsCache = null; });

  XF.rail = function (active) {
    var acc = XF.accounts.current();
    var list = h('nav.rail-list');
    var rail = h('aside.rail', { dataset: { navGroup: 'rail' }, 'data-nav-remember-h': '' },
      h('div.rail-brand', h('img.brand-mark', { src: 'img/xandflix-mark.svg', alt: '' }), h('img.brand-word', { src: 'img/xandflix-wordmark.svg', alt: 'Xandflix' })),
      list);
    function item(id, label, icon, path) {
      var el = h('a.rail-item.focusable' + (active === id ? '.active' : ''), {
        href: '#' + path, tabIndex: 0, title: label,
        onclick: function (e) { e.preventDefault(); if (active !== id) XF.go(path); else XF.nav.first(document.querySelector('.page')); }
      }, XF.icon(icon), h('span.rail-label', label));
      list.appendChild(el);
      if (active === id) rail._xfLast = el;
      return el;
    }
    item('profile', acc ? acc.name : 'Perfil', 'user', '/profiles');
    item('search', 'Pesquisar', 'search', '/search');
    item('home', 'Início', 'home', '/home');
    item('favorites', 'Minha lista', 'heart', '/favorites');
    var dyn = h('div.rail-views');
    list.appendChild(dyn);
    XF.loadViews().then(function (views) {
      views.forEach(function (v) {
        var el = item('view-' + v.Id, v.Name, viewIcon(v), '/library/' + v.Id);
        dyn.appendChild(el);
      });
    }).catch(function () {});
    return rail;
  };

  /* ---------- buttons ---------- */
  XF.button = function (label, icon, onclick, opts) {
    opts = opts || {};
    return h('button.btn.focusable' + (opts.primary ? '.btn-primary' : '') + (opts.round ? '.btn-round' : '') + (opts.cls ? '.' + opts.cls : ''), {
      type: 'button', onclick: onclick, title: opts.title || label, dataset: opts.dataset, 'aria-label': opts.title || label
    }, icon ? XF.icon(icon) : null, label && !opts.round ? h('span', label) : null);
  };

  /* ---------- image with graceful fallback ---------- */
  XF.img = function (src, alt, cls) {
    if (!src) return null;
    var im = h('img' + (cls ? '.' + cls : ''), { src: src, alt: alt || '', decoding: 'async', loading: 'lazy', draggable: false });
    var tries = 0;
    im.addEventListener('error', function () {
      // A failed load is usually transient (server busy, connection cut by a restart): retry with a
      // cache-busting parameter before giving up on the picture.
      if (tries < 3) {
        tries++;
        setTimeout(function () { if (im.isConnected) im.src = src + (src.indexOf('?') >= 0 ? '&' : '?') + 'retry=' + tries + '-' + Date.now(); }, 1200 * tries);
        return;
      }
      var card = im.closest('.card');
      if (card && card._xfItem && !im.classList.contains('blur')) {
        im.replaceWith(h('div.card-fallback', h('span', XF.cardTitle(card._xfItem))));
      } else im.remove();
    });
    return im;
  };

  /* ---------- cards ---------- */
  function progressBar(item) {
    var ud = item.UserData || {};
    var pct = ud.PlayedPercentage;
    if (!pct && ud.PlaybackPositionTicks && item.RunTimeTicks) pct = ud.PlaybackPositionTicks / item.RunTimeTicks * 100;
    if (!pct || pct < 1 || ud.Played) return null;
    return h('div.card-progress', h('div', { style: { width: Math.min(100, pct) + '%' } }));
  }
  function badges(item) {
    var ud = item.UserData || {};
    if (ud.Played) return h('div.card-badge.played', XF.icon('check'));
    if ((item.Type === 'Series' || item.Type === 'Season') && ud.UnplayedItemCount) return h('div.card-badge', String(ud.UnplayedItemCount));
    return null;
  }
  XF.cardTitle = function (item) {
    if (item.Type === 'Episode') return item.SeriesName || item.Name;
    return item.Name;
  };
  XF.cardSub = function (item) {
    if (item.Type === 'Episode') return XF.fmt.episodeCode(item) + ' · ' + item.Name;
    var y = XF.fmt.year(item);
    return y ? String(y) : '';
  };
  XF.openItem = function (item) {
    if (item.Type === 'Episode') XF.go('/play/' + item.Id);
    else if (item.Type === 'CollectionFolder' || item.Type === 'UserView') XF.go('/library/' + item.Id);
    else if (item.Type === 'Folder') XF.go('/library/' + item.Id);
    else XF.go('/item/' + item.Id);
  };

  // landscape card for rows
  XF.wideCard = function (item, opts) {
    opts = opts || {};
    var src = XF.api.landscape(item, 560);
    var card = h('button.card.card-wide.focusable', {
      type: 'button', 'aria-label': XF.cardTitle(item),
      onclick: function () { (opts.onOpen || XF.openItem)(item); }
    },
    h('div.card-art',
      src ? XF.img(src, '') : h('div.card-fallback', XF.img(XF.api.poster(item, 300), '', 'blur'), h('span', XF.cardTitle(item))),
      badges(item), progressBar(item)),
    opts.caption !== false ? h('div.card-caption', h('div.card-title', XF.cardTitle(item)), h('div.card-sub', XF.cardSub(item))) : null);
    card._xfItem = item;
    return card;
  };
  // portrait poster card for grids
  XF.posterCard = function (item, opts) {
    opts = opts || {};
    var src = XF.api.poster(item, 360);
    var card = h('button.card.card-poster.focusable', {
      type: 'button', 'aria-label': item.Name,
      onclick: function () { (opts.onOpen || XF.openItem)(item); }
    },
    h('div.card-art',
      src ? XF.img(src, '') : h('div.card-fallback', h('span', item.Name)),
      badges(item), progressBar(item)),
    h('div.card-caption', h('div.card-title', item.Name), h('div.card-sub', XF.cardSub(item))));
    card._xfItem = item;
    return card;
  };

  // A titled horizontal row. items may be an array, a promise of one, or (lazy rows) a function returning
  // either: the function runs only when row.xfLoad() is called, so rows below the fold cost nothing.
  // A loader may resolve to {title, items} to rename the row.
  XF.row = function (title, items, opts) {
    opts = opts || {};
    var track = h('div.row-track', { dataset: { navRow: '' } });
    var titleEl = h('h2.row-title', title);
    var row = h('section.row' + (opts.poster ? '.row-poster' : ''), { dataset: { navGroup: '', navAnchor: '' } }, titleEl, track);
    for (var i = 0; i < 6; i++) track.appendChild(h('div.card.card-skeleton' + (opts.poster ? '.card-poster' : '.card-wide')));
    var started = false;
    row.xfLoad = function () {
      if (started) return;
      started = true;
      row.classList.add('loading');
      Promise.resolve(typeof items === 'function' ? items() : items).then(function (list) {
        if (list && !Array.isArray(list) && list.items) { if (list.title) titleEl.textContent = list.title; list = list.items; }
        list = (list || []).filter(Boolean);
        row.classList.remove('loading');
        XF.clear(track);
        if (list.length < (opts.minItems || 1)) { row.remove(); XF.emit('row-removed', row); return; }
        var frag = document.createDocumentFragment();
        list.forEach(function (it) { frag.appendChild((opts.poster ? XF.posterCard : XF.wideCard)(it, opts)); });
        track.appendChild(frag);
        if (opts.onFill) opts.onFill(row);
      }).catch(function (e) { console.warn(title, e); row.remove(); });
    };
    if (!opts.lazy) row.xfLoad();
    return row;
  };

  /* ---------- option menu (audio/subtitle pickers, profile actions) ---------- */
  XF.menu = function (title, options, onPick) {
    var prevFocus = XF.nav.current();
    var list = h('div.menu-list', { dataset: { navGroup: '' } });
    var layer = h('div.menu-layer', { dataset: { navScope: '' } },
      h('div.menu', h('h3.menu-title', title), list));
    function close() {
      layer.remove();
      XF.nav.handlers = XF.nav.handlers.filter(function (f) { return f !== keyFn; });
      if (prevFocus && prevFocus.isConnected) XF.nav.focus(prevFocus, { noScroll: true });
    }
    var selected = null;
    options.forEach(function (o) {
      // {section: 'Título'} draws a divider line with a heading (not focusable)
      if (o.section) {
        list.appendChild(h('div.menu-section' + (list.children.length ? '.menu-divider' : ''), o.section));
        return;
      }
      var b = h('button.menu-item.focusable' + (o.selected ? '.selected' : ''), {
        type: 'button', onclick: function () { close(); onPick(o.value, o); }
      }, h('span.menu-check', o.selected ? XF.icon('check') : null), h('span', o.label), o.hint ? h('span.menu-hint', o.hint) : null);
      if (o.selected && !selected) selected = b;
      list.appendChild(b);
    });
    function keyFn(k) { if (k === 'back') { close(); return true; } return false; }
    XF.nav.onKey(keyFn);
    layer.addEventListener('click', function (e) { if (e.target === layer) close(); });
    document.body.appendChild(layer);
    XF.nav.focus(selected || list.querySelector('.focusable'), { instant: true });
    return close;
  };

  XF.spinner = function () { return h('div.spinner', h('div')); };
})();
