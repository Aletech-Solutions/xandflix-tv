/* Xandflix TV - boot: sign-in guard, routing, Back key. */
(function () {
  'use strict';
  var XF = window.XF;
  var OPEN = { '/login': 1, '/profiles': 1 };

  function guard() {
    var path = (location.hash || '#/home').slice(1) || '/home';
    if (!OPEN[path] && !XF.accounts.current()) {
      XF.go(XF.accounts.list().length ? '/profiles' : '/login', true);
      return false;
    }
    return true;
  }
  window.addEventListener('hashchange', function () { if (guard()) XF.render(); });
  XF.on('back', function () {
    var v = XF.current && XF.current.view;
    if (v && v.back && v.back() === true) return;
    XF.back();
  });
  // Keep the screen awake-ish on TVs that dim during idle playback is out of our hands; just log errors.
  window.addEventListener('unhandledrejection', function (e) { console.warn('unhandled', e.reason); });
  if (guard()) XF.render();
})();
