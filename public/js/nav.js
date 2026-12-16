/* Xandflix TV - spatial navigation for remotes (arrow keys + OK + Back), with mouse/touch still working.
 *
 * Focusable elements carry the class "focusable". A container with data-nav-group remembers the
 * last focused child, so moving up/down between rows lands where you left that row (like TV apps).
 * A container with data-nav-scope traps focus (modals, the player). Rows (data-nav-row) scroll
 * horizontally to keep the focused card in view; the page scroller keeps the focused row in view.
 */
(function () {
  'use strict';
  var XF = window.XF;
  var KEYS = {
    37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'enter',
    27: 'back', 8: 'back', 461: 'back', 10009: 'back', 166: 'back',
    179: 'playpause', 415: 'play', 19: 'pause', 413: 'stop', 417: 'ff', 412: 'rw', 228: 'ff', 227: 'rw',
    10252: 'playpause', 176: 'next', 177: 'prev'
  };
  var NAMES = {
    ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', Enter: 'enter', Escape: 'back',
    Backspace: 'back', GoBack: 'back', BrowserBack: 'back', MediaPlayPause: 'playpause', MediaPlay: 'play',
    MediaPause: 'pause', MediaStop: 'stop', MediaFastForward: 'ff', MediaRewind: 'rw',
    MediaTrackNext: 'next', MediaTrackPrevious: 'prev', ' ': 'space'
  };

  var nav = XF.nav = { handlers: [] };
  var lastFocused = null;

  function visible(el) {
    if (!el.isConnected || el.disabled) return false;
    // cheap check (no getComputedStyle per element: it forces style recalc for every card on every key press)
    return (el.offsetWidth !== 0 || el.offsetHeight !== 0) && el.getClientRects().length > 0;
  }
  function scopeRoot() {
    var scopes = document.querySelectorAll('[data-nav-scope]');
    return scopes.length ? scopes[scopes.length - 1] : document.getElementById('app');
  }
  function candidates() {
    var list = scopeRoot().querySelectorAll('.focusable');
    var out = [];
    for (var i = 0; i < list.length; i++) if (visible(list[i]) && !list[i].closest('[data-nav-skip]')) out.push(list[i]);
    return out;
  }
  function group(el) { return el && el.closest('[data-nav-group]'); }

  nav.focus = function (el, opts) {
    if (!el) return;
    opts = opts || {};
    if (lastFocused && lastFocused !== el) lastFocused.classList.remove('is-focused');
    lastFocused = el;
    el.classList.add('is-focused');
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    var g = group(el);
    if (g) g._xfLast = el;
    if (!opts.noScroll) nav.reveal(el, opts.instant);
    XF.emit('focus', el);
  };
  nav.current = function () {
    return lastFocused && lastFocused.isConnected && visible(lastFocused) ? lastFocused : null;
  };
  nav.reset = function () { lastFocused = null; nav.handlers = []; };
  nav.first = function (root) {
    root = root || scopeRoot();
    var pref = root.querySelector('[data-autofocus].focusable') || root.querySelector('.focusable');
    var list = root.querySelectorAll('.focusable');
    if (pref && visible(pref)) return nav.focus(pref, { instant: true });
    for (var i = 0; i < list.length; i++) if (visible(list[i])) return nav.focus(list[i], { instant: true });
  };
  // Views can add key handlers; returning true means "handled".
  nav.onKey = function (fn) { nav.handlers.push(fn); };

  /* Keep the focused element visible: horizontally inside its row, vertically inside its scroller. */
  nav.reveal = function (el, instant) {
    var row = el.closest('[data-nav-row]');
    if (row) {
      var track = row;
      var pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
      var left = el.offsetLeft - pad;
      var right = el.offsetLeft + el.offsetWidth + pad;
      if (left < track.scrollLeft) scrollTo(track, 'scrollLeft', left, instant);
      else if (right > track.scrollLeft + track.clientWidth) scrollTo(track, 'scrollLeft', right - track.clientWidth, instant);
    }
    var scroller = el.closest('[data-nav-scroll]');
    if (!scroller) return;
    var anchor = el.closest('[data-nav-anchor]') || el;
    var mode = scroller.getAttribute('data-nav-scroll');
    var sr = scroller.getBoundingClientRect();
    var ar = anchor.getBoundingClientRect();
    var top = ar.top - sr.top + scroller.scrollTop;
    if (mode === 'top') {
      // keep the focused row at a fixed line (Netflix TV style)
      var offset = parseFloat(scroller.getAttribute('data-nav-offset') || '0') * remPx();
      scrollTo(scroller, 'scrollTop', Math.max(0, top - offset), instant);
    } else {
      var margin = 4 * remPx();
      if (ar.top < sr.top + margin) scrollTo(scroller, 'scrollTop', Math.max(0, top - margin), instant);
      else if (ar.bottom > sr.bottom - margin) scrollTo(scroller, 'scrollTop', top + ar.height - scroller.clientHeight + margin, instant);
    }
  };
  function remPx() { return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16; }
  function scrollTo(el, prop, value, instant) {
    if (instant || !el.scrollTo) { el[prop] = value; return; }
    var o = {}; o[prop === 'scrollLeft' ? 'left' : 'top'] = value; o.behavior = 'smooth';
    el.scrollTo(o);
  }

  /* Pick the best element in a direction from the current one. */
  nav.move = function (dir) {
    var cur = nav.current();
    if (!cur) { var all = candidates(); if (all.length) nav.focus(all[0]); return true; }
    var curRow = cur.closest('[data-nav-row]');
    // Left/right inside a row only needs that row's cards, not every card on the page.
    if ((dir === 'left' || dir === 'right') && curRow) {
      var inRow = curRow.querySelectorAll('.focusable'), rowList = [];
      for (var q = 0; q < inRow.length; q++) if (visible(inRow[q])) rowList.push(inRow[q]);
      var hit = pick(cur, dir, rowList, curRow);
      if (hit) { nav.focus(hit); return true; }
    }
    var best = pick(cur, dir, candidates(), curRow);
    if (!best) return false;
    // entering another group vertically: return to that group's remembered element
    var g = group(best);
    if (g && g !== group(cur) && (dir === 'up' || dir === 'down' || g.hasAttribute('data-nav-remember-h'))) {
      if (g._xfLast && g._xfLast.isConnected && visible(g._xfLast)) best = g._xfLast;
    }
    nav.focus(best);
    return true;
  };
  function pick(cur, dir, list, curRow) {
    var c = cur.getBoundingClientRect();
    var cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    var best = null, bestScore = Infinity;
    list.forEach(function (el) {
      if (el === cur) return;
      var r = el.getBoundingClientRect();
      var ex = r.left + r.width / 2, ey = r.top + r.height / 2;
      var main, cross;
      if (dir === 'left') { if (r.right > c.left + 2 && ex >= cx - 1) return; main = c.left - r.right; cross = Math.abs(ey - cy); }
      else if (dir === 'right') { if (r.left < c.right - 2 && ex <= cx + 1) return; main = r.left - c.right; cross = Math.abs(ey - cy); }
      else if (dir === 'up') { if (r.bottom > c.top + 2 && ey >= cy - 1) return; main = c.top - r.bottom; cross = Math.abs(ex - cx); }
      else { if (r.top < c.bottom - 2 && ey <= cy + 1) return; main = r.top - c.bottom; cross = Math.abs(ex - cx); }
      if (main < -2) main = Math.abs(main) * 0.5;
      // horizontal moves inside a row stay in that row even if cards are off screen
      var sameRow = curRow && el.closest('[data-nav-row]') === curRow;
      if ((dir === 'left' || dir === 'right') && curRow && !sameRow && cross > c.height / 2) return;
      var score = main + cross * (dir === 'left' || dir === 'right' ? 3 : 1.2);
      // left/right: anything on the same line beats things above or below, however close
      if ((dir === 'left' || dir === 'right') && (r.bottom <= c.top + 2 || r.top >= c.bottom - 2)) score += 1e4;
      if (sameRow && (dir === 'left' || dir === 'right')) score -= 1e5;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    return best;
  }

  function keyName(e) {
    return NAMES[e.key] || KEYS[e.keyCode];
  }

  document.addEventListener('keydown', function (e) {
    var k = keyName(e);
    if (!k) return;
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
    if (typing) {
      if (k === 'back' && e.key === 'Backspace') return; // let the input delete text
      if (k === 'space') return;
      if ((k === 'left' || k === 'right') && t.value) {
        var atStart = t.selectionStart === 0 && t.selectionEnd === 0;
        var atEnd = t.selectionStart === t.value.length;
        if (!((k === 'left' && atStart) || (k === 'right' && atEnd))) return;
      }
      if (k === 'enter') { if (t.form) return; }
    }
    for (var i = nav.handlers.length - 1; i >= 0; i--) {
      if (nav.handlers[i](k, e) === true) { e.preventDefault(); return; }
    }
    if (k === 'space') return;
    if (k === 'back') { e.preventDefault(); XF.emit('back'); return; }
    if (k === 'enter') {
      var cur = nav.current();
      if (cur && !typing) { e.preventDefault(); cur.click(); }
      return;
    }
    if (k === 'left' || k === 'right' || k === 'up' || k === 'down') {
      e.preventDefault();
      if (!nav.move(k)) XF.emit('edge', k);
    }
  }, true);

  // Mouse: hovering focuses (no scroll jump), clicking works natively.
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest('.focusable');
    if (el && el !== lastFocused && document.body.classList.contains('mouse')) nav.focus(el, { noScroll: true });
  });
  document.addEventListener('mousemove', function () { document.body.classList.add('mouse'); }, { passive: true });
  document.addEventListener('keydown', function () { document.body.classList.remove('mouse'); }, { passive: true });
  document.addEventListener('focusin', function (e) {
    var el = e.target.closest && e.target.closest('.focusable');
    if (el && el !== lastFocused) nav.focus(el, { noScroll: document.body.classList.contains('mouse') });
  });
})();
