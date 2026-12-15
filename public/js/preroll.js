/* Xandflix TV - pre-roll ident played before every title (about 3 s, any key skips).
 * Default: a cinematic MiniMax H3 clip (media/preroll.mp4); falls back to the CSS/WebAudio ident.
 * The stream loads underneath while it runs.
 */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h;

  function sound() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = XF._ac || (XF._ac = new AC());
      if (ctx.state === 'suspended') ctx.resume();
      var t0 = ctx.currentTime + 0.05;
      var out = ctx.createGain();
      out.gain.value = 0.55;
      out.connect(ctx.destination);

      // two soft "slashes" (filtered noise sweeps) as the bars of the X cross
      function swish(at, from, to) {
        var len = 0.35, buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
        var src = ctx.createBufferSource(); src.buffer = buf;
        var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
        bp.frequency.setValueAtTime(from, at); bp.frequency.exponentialRampToValueAtTime(to, at + len);
        var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.5, at + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        src.connect(bp); bp.connect(g); g.connect(out); src.start(at); src.stop(at + len);
      }
      swish(t0 + 0.15, 900, 4200);
      swish(t0 + 0.42, 1200, 5200);

      // the hit: a warm low chord with a sub thump
      var hit = t0 + 0.78;
      [55, 110, 164.8, 220, 329.6].forEach(function (f, i) {
        var o = ctx.createOscillator(); o.type = i === 0 ? 'sine' : 'triangle';
        o.frequency.setValueAtTime(f * (i === 0 ? 1.6 : 1), hit);
        o.frequency.exponentialRampToValueAtTime(f, hit + (i === 0 ? 0.12 : 0.02));
        var g = ctx.createGain(); var peak = i === 0 ? 0.9 : 0.16 / i;
        g.gain.setValueAtTime(0.0001, hit); g.gain.exponentialRampToValueAtTime(peak, hit + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, hit + 2.2);
        o.connect(g); g.connect(out); o.start(hit); o.stop(hit + 2.3);
      });
      // shimmer rising under the wordmark
      var sh = ctx.createOscillator(); sh.type = 'sine';
      sh.frequency.setValueAtTime(880, hit + 0.3); sh.frequency.exponentialRampToValueAtTime(1760, hit + 1.8);
      var shg = ctx.createGain(); shg.gain.setValueAtTime(0.0001, hit + 0.3); shg.gain.exponentialRampToValueAtTime(0.05, hit + 0.9); shg.gain.exponentialRampToValueAtTime(0.0001, hit + 2);
      sh.connect(shg); shg.connect(out); sh.start(hit + 0.3); sh.stop(hit + 2.1);
    } catch (e) { /* no sound is fine */ }
  }

  // The classic CSS ident (also the fallback when the video can't play).
  function cssIdent(parent, finish) {
    var letters = 'XANDFLIX'.split('').map(function (c, i) { return h('span', { style: { animationDelay: (1.05 + i * 0.045) + 's' } }, c); });
    var el = h('div.preroll', { 'aria-hidden': 'true' },
      h('div.pr-streaks', h('i'), h('i'), h('i'), h('i'), h('i')),
      h('div.pr-stage',
        h('div.pr-mark', h('div.pr-bar.pr-a'), h('div.pr-bar.pr-b'), h('div.pr-flash')),
        h('div.pr-word', letters)));
    parent.appendChild(el);
    sound();
    el.addEventListener('click', finish);
    return { el: el, timer: setTimeout(finish, 3100) };
  }

  // The cinematic ident: a MiniMax H3 clip with its own score, wordmark laid over the last seconds.
  var VIDEO = 'media/preroll.mp4';
  function videoIdent(parent, finish, fallback) {
    var letters = 'XANDFLIX'.split('').map(function (c, i) { return h('span', { style: { animationDelay: (i * 0.06) + 's' } }, c); });
    var word = h('div.prv-word', letters);
    var v = h('video.prv-video', { src: VIDEO, playsinline: '', preload: 'auto' });
    var el = h('div.preroll.prv', { 'aria-hidden': 'true' }, v, h('div.prv-vignette'), word);
    parent.appendChild(el);
    var started = false, failed = false;
    function fail() { if (started || failed) return; failed = true; el.remove(); fallback(); }
    var guard = setTimeout(fail, 3000);           // slow network or no decoder: don't keep a black screen
    v.addEventListener('error', fail);
    v.addEventListener('playing', function () { started = true; clearTimeout(guard); });
    v.addEventListener('timeupdate', function () {
      if (v.duration && v.currentTime > v.duration - 2.6) word.classList.add('on');
    });
    v.addEventListener('ended', finish);
    el.addEventListener('click', finish);
    var p = v.play();
    if (p && p.catch) p.catch(function () { v.muted = true; v.play().catch(fail); });  // autoplay policy: play muted
    return { el: el, video: v, timer: setTimeout(finish, 12000) };
  }

  // Returns a promise that resolves when the ident ends (or is skipped).
  // Setting 'preroll': false = off, 'classic' = CSS ident, anything else = cinematic video.
  XF.preroll = function (parent) {
    var mode = XF.store.get('preroll', true);
    if (mode === false) return Promise.resolve();
    return new Promise(function (resolve) {
      var done = false, cur = null;
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(cur && cur.timer);
        XF.nav.handlers = XF.nav.handlers.filter(function (f) { return f !== skip; });
        if (cur) {
          var el = cur.el, v = cur.video;
          el.classList.add('pr-out');
          if (v) { var g = setInterval(function () { v.volume = Math.max(0, v.volume - 0.15); }, 60); setTimeout(function () { clearInterval(g); v.pause(); v.removeAttribute('src'); v.load(); }, 450); }
          setTimeout(function () { el.remove(); }, 450);
        }
        resolve();
      }
      function skip(k) { if (k === 'back') return false; finish(); return true; }
      XF.nav.onKey(skip);
      cur = mode === 'classic' ? cssIdent(parent, finish)
        : videoIdent(parent, finish, function () { if (!done) cur = cssIdent(parent, finish); });
    });
  };
})();
