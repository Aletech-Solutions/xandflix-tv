/* Xandflix TV - core helpers: namespace, DOM builder, storage, formatting, router. Plain ES2017, no modules (old TV browsers). */
(function () {
  'use strict';
  var XF = window.XF = window.XF || {};

  /* ---------- DOM ---------- */
  // h('div.card.focusable', {onclick: fn, style: {...}, dataset: {...}}, child, [children], 'text')
  function h(tag, props) {
    var parts = tag.split('.');
    var el = document.createElement(parts[0] || 'div');
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    var start = 1;
    if (props && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
      start = 2;
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
        else if (k === 'html') el.innerHTML = v;
        else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k in el && k !== 'list' && k !== 'type') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    } else start = 1;
    for (var i = start; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  XF.h = h;
  XF.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /* ---------- storage ---------- */
  XF.store = {
    get: function (k, d) { try { var v = localStorage.getItem('xf.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('xf.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del: function (k) { try { localStorage.removeItem('xf.' + k); } catch (e) { /* ignore */ } }
  };

  /* ---------- formatting ---------- */
  XF.fmt = {
    ticksToSec: function (t) { return (t || 0) / 1e7; },
    clock: function (sec) {
      sec = Math.max(0, Math.floor(sec || 0));
      var hh = Math.floor(sec / 3600), mm = Math.floor(sec % 3600 / 60), ss = sec % 60;
      return (hh ? hh + ':' + (mm < 10 ? '0' : '') : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
    },
    runtime: function (ticks) {
      var m = Math.round((ticks || 0) / 6e8);
      if (!m) return '';
      return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60 ? (m % 60) + 'min' : '') : m + 'min';
    },
    remaining: function (item) {
      var ud = item.UserData || {};
      var left = (item.RunTimeTicks || 0) - (ud.PlaybackPositionTicks || 0);
      var m = Math.round(left / 6e8);
      if (m <= 0) return '';
      return (m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'min' : m + 'min') + ' restantes';
    },
    year: function (item) {
      if (item.Type === 'Series' && item.ProductionYear) {
        var end = item.EndDate ? new Date(item.EndDate).getFullYear() : null;
        if (item.Status === 'Continuing') return item.ProductionYear + '–';
        if (end && end !== item.ProductionYear) return item.ProductionYear + '–' + end;
      }
      return item.ProductionYear || '';
    },
    episodeCode: function (ep) {
      if (ep.IndexNumber == null) return '';
      return (ep.ParentIndexNumber != null ? 'T' + ep.ParentIndexNumber + ':' : '') + 'E' + ep.IndexNumber;
    }
  };

  /* ---------- tiny event bus ---------- */
  var listeners = {};
  XF.on = function (ev, fn) {
    (listeners[ev] = listeners[ev] || []).push(fn);
    return function off() { listeners[ev] = (listeners[ev] || []).filter(function (f) { return f !== fn; }); };
  };
  XF.emit = function (ev, data) { (listeners[ev] || []).forEach(function (fn) { fn(data); }); };

  /* ---------- lazy vendor script: hls.js is only needed once the player starts ---------- */
  var hlsP = null;
  XF.loadHls = function () {
    if (window.Hls) return Promise.resolve();
    if (!hlsP) {
      hlsP = new Promise(function (resolve) {
        var sc = document.createElement('script');
        sc.src = 'vendor/hls.min.js';
        sc.onload = resolve;
        sc.onerror = function () { hlsP = null; resolve(); }; // player falls back to native playback
        document.head.appendChild(sc);
      });
    }
    return hlsP;
  };

  /* ---------- toast ---------- */
  var toastTimer;
  XF.toast = function (msg, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 3200);
  };

  /* ---------- router (hash based so the TV/browser Back button works) ---------- */
  var routes = [];
  XF.route = function (pattern, view) { routes.push({ re: new RegExp('^' + pattern + '$'), view: view }); };
  XF.go = function (path, replace) {
    var hash = '#' + path;
    if (location.hash === hash) { XF.render(); return; }
    if (replace) location.replace(hash); else { XF.historyDepth++; location.hash = hash; }
  };
  XF.back = function () {
    if (XF.historyDepth > 0) { XF.historyDepth--; history.back(); }
    else if (XF.current && XF.current.path !== '/home') XF.go('/home', true);
  };
  XF.historyDepth = 0;
  var current = null;
  XF.render = function () {
    var path = (location.hash || '#/home').slice(1) || '/home';
    if (current && current.view.leave) { try { current.view.leave(); } catch (e) { console.error(e); } }
    for (var i = 0; i < routes.length; i++) {
      var m = path.match(routes[i].re);
      if (m) {
        var token = {};
        current = XF.current = { path: path, view: routes[i].view, token: token };
        var root = document.getElementById('app');
        XF.nav.reset();
        Promise.resolve(routes[i].view.enter(root, m.slice(1).map(function (x) { return x == null ? x : decodeURIComponent(x); }), token)).catch(function (err) {
          console.error(err);
          if (err && err.status === 401) return;
          XF.toast('Não foi possível carregar: ' + (err && err.message || err));
        });
        return;
      }
    }
    XF.go('/home', true);
  };
  XF.alive = function (token) { return XF.current && XF.current.token === token; };
})();
