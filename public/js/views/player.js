/* Xandflix TV - video player: direct play when the browser can, Jellyfin HLS transcode otherwise.
 * Remote: OK = pause/play, ←/→ = seek 10 s (hold to go faster), ↑/↓ = show controls, Back = leave.
 * Reports start/progress/stop to Jellyfin so "Continuar assistindo" stays in sync with other apps.
 */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h, api = XF.api;
  var session = null;

  function streamLabel(s) {
    var lang = s.DisplayTitle || s.Title || s.Language || ('Faixa ' + s.Index);
    return lang;
  }

  // Resolve what to actually play for an item id (series/season/collection -> an episode/movie).
  function resolve(id) {
    return api.item(id).then(function (item) {
      if (item.Type === 'Series') {
        return api.nextUp({ SeriesId: item.Id, Limit: 1, EnableResumable: true }).then(function (list) {
          if (list[0]) return api.item(list[0].Id);
          return api.items({ ParentId: item.Id, Recursive: true, IncludeItemTypes: 'Episode', SortBy: 'ParentIndexNumber,IndexNumber', Limit: 1 })
            .then(function (r) { if (!r.Items.length) throw new Error('Nenhum episódio'); return api.item(r.Items[0].Id); });
        });
      }
      if (item.Type === 'Season') {
        return api.items({ ParentId: item.Id, IncludeItemTypes: 'Episode', SortBy: 'IndexNumber', Filters: 'IsUnplayed', Limit: 1 }).then(function (r) {
          if (r.Items.length) return api.item(r.Items[0].Id);
          return api.items({ ParentId: item.Id, IncludeItemTypes: 'Episode', SortBy: 'IndexNumber', Limit: 1 }).then(function (r2) { return api.item(r2.Items[0].Id); });
        });
      }
      if (item.Type === 'BoxSet') {
        return api.items({ ParentId: item.Id, SortBy: 'PremiereDate,ProductionYear,SortName', Limit: 1 }).then(function (r) { return resolve(r.Items[0].Id); });
      }
      return item;
    });
  }

  var Player = {
    enter: function (root, params, token) {
      var fromStart = params[1] === 'start';
      var video = h('video.video', { playsInline: true, autoplay: false, preload: 'auto', crossOrigin: 'anonymous' });
      var titleEl = h('div.osd-title');
      var subEl = h('div.osd-sub');
      var timeCur = h('span.osd-time');
      var timeLeft = h('span.osd-time.right');
      var fill = h('div.seek-fill'), buffer = h('div.seek-buffer'), knob = h('div.seek-knob'), seekTip = h('div.seek-tip');
      var seekbar = h('div.seekbar.focusable', { tabIndex: 0, role: 'slider', 'aria-label': 'Posição' }, h('div.seek-rail', buffer, fill, knob), seekTip);
      var playBtn = XF.button('', 'pause', function () { togglePlay(); }, { round: true, title: 'Pausar' });
      var btnBack10 = XF.button('', 'back10', function () { seekBy(-10); }, { round: true, title: 'Voltar 10 segundos' });
      var btnFwd10 = XF.button('', 'fwd10', function () { seekBy(10); }, { round: true, title: 'Avançar 10 segundos' });
      var btnTracks = XF.button('Áudio e legendas', 'subs', function () { tracksMenu(); });
      var btnNext = XF.button('Próximo episódio', 'next', function () { playNext(); });
      btnNext.style.display = 'none';
      var btnExit = XF.button('', 'chevronLeft', function () { XF.back(); }, { round: true, title: 'Sair', cls: 'osd-exit' });
      var controls = h('div.osd-controls', { dataset: { navGroup: 'controls' } }, playBtn, btnBack10, btnFwd10, h('div.osd-spacer'), btnTracks, btnNext);
      var osd = h('div.osd',
        h('div.osd-top', btnExit, h('div', titleEl, subEl)),
        h('div.osd-bottom', h('div.osd-seek', { dataset: { navGroup: 'seek' } }, timeCur, seekbar, timeLeft), controls));
      var bigIcon = h('div.big-icon');
      var loadingMsg = h('div.player-loading-msg');
      var loading = h('div.player-loading', h('div.player-loading-box', XF.spinner(), loadingMsg));
      var upNext = h('div.upnext', { dataset: { navGroup: 'upnext' } });
      var layer = h('div.player', { dataset: { navScope: '' } }, video, bigIcon, loading, upNext, osd);
      XF.clear(root).appendChild(layer);
      document.body.classList.add('playing');
      // Pre-roll ident: the stream loads underneath, playback starts when it ends.
      // The title bar (series, episode) stays visible over the ident, like during playback.
      var prerollDone = false;
      layer.classList.add('prerolling');
      var prerollP = XF.preroll(layer).then(function () {
        prerollDone = true;
        layer.classList.remove('prerolling');
        if (XF.alive(token) && session && session.token === token && session.method) {
          var pp = video.play();
          if (pp && pp.catch) pp.catch(function () { layer.classList.add('paused'); showOsd(playBtn); });
        }
      });

      var s = session = {
        token: token, video: video, item: null, source: null, playSessionId: null, method: null,
        audioIndex: null, subtitleIndex: null, hls: null, started: false, progressTimer: null, hideTimer: null,
        next: null, upNextShown: false, retried: false, offsetSec: 0, gen: 0, fallback: null
      };

      /* ---------- OSD visibility ---------- */
      function showOsd(focusEl) {
        layer.classList.add('osd-on');
        clearTimeout(s.hideTimer);
        if (!video.paused) s.hideTimer = setTimeout(hideOsd, 4500);
        if (focusEl) XF.nav.focus(focusEl, { noScroll: true });
        else if (!XF.nav.current() || !osd.contains(XF.nav.current())) XF.nav.focus(seekbar, { noScroll: true });
      }
      function hideOsd() {
        if (video.paused || layer.classList.contains('menu-open')) return;
        layer.classList.remove('osd-on');
      }
      layer.addEventListener('mousemove', function () { showOsd(XF.nav.current()); });
      video.addEventListener('click', function () { togglePlay(); });

      /* ---------- time helpers ---------- */
      function duration() {
        var d = video.duration;
        if (isFinite(d) && d > 0) return d + s.offsetSec;
        return s.item ? XF.fmt.ticksToSec(s.item.RunTimeTicks) : 0;
      }
      function position() { return (video.currentTime || 0) + s.offsetSec; }
      function ticks() { return Math.round(position() * 1e7); }
      var pendingSeek = null, seekTimer = null, seekSteps = 0;
      function paintTime(pos) {
        var d = duration();
        pos = pos == null ? position() : pos;
        var pct = d ? Math.min(100, pos / d * 100) : 0;
        fill.style.width = pct + '%';
        knob.style.left = pct + '%';
        timeCur.textContent = XF.fmt.clock(pos);
        timeLeft.textContent = d ? '-' + XF.fmt.clock(d - pos) : '';
        try {
          if (video.buffered.length) buffer.style.width = Math.min(100, (video.buffered.end(video.buffered.length - 1) + s.offsetSec) / d * 100) + '%';
        } catch (e) { /* ignore */ }
      }
      video.addEventListener('timeupdate', function () {
        if (pendingSeek == null) paintTime();
        maybeUpNext();
      });

      /* ---------- seeking (accumulates while the key is pressed) ---------- */
      function seekBy(delta) {
        var base = pendingSeek != null ? pendingSeek : position();
        seekSteps++;
        var step = seekSteps > 12 ? 60 : seekSteps > 5 ? 30 : 10;
        pendingSeek = Math.max(0, Math.min(duration() - 2, base + (delta > 0 ? step : -step)));
        paintTime(pendingSeek);
        seekTip.textContent = XF.fmt.clock(pendingSeek);
        layer.classList.add('seeking');
        flash(delta > 0 ? 'fwd10' : 'back10');
        clearTimeout(seekTimer);
        seekTimer = setTimeout(applySeek, 650);
        showOsd(XF.nav.current() && osd.contains(XF.nav.current()) ? XF.nav.current() : seekbar);
      }
      function applySeek() {
        if (pendingSeek == null) return;
        var target = pendingSeek;
        pendingSeek = null; seekSteps = 0;
        layer.classList.remove('seeking');
        seekTo(target);
      }
      function seekTo(sec) {
        video.currentTime = Math.max(0, sec - s.offsetSec);
        report('progress');
      }
      seekbar.addEventListener('click', function (e) {
        var r = seekbar.getBoundingClientRect();
        if (e.clientX) seekTo((e.clientX - r.left) / r.width * duration());
      });

      function flash(icon) {
        XF.clear(bigIcon).appendChild(XF.icon(icon));
        bigIcon.classList.remove('show'); void bigIcon.offsetWidth; bigIcon.classList.add('show');
      }
      function togglePlay() {
        if (video.paused) { video.play().catch(function () {}); flash('play'); }
        else { video.pause(); flash('pause'); }
      }
      video.addEventListener('play', function () {
        playBtn.replaceChild(XF.icon('pause'), playBtn.querySelector('.icon'));
        playBtn.title = 'Pausar';
        layer.classList.remove('paused');
        showOsd(XF.nav.current());
        report('progress');
      });
      video.addEventListener('pause', function () {
        playBtn.replaceChild(XF.icon('play'), playBtn.querySelector('.icon'));
        playBtn.title = 'Continuar';
        layer.classList.add('paused');
        showOsd(XF.nav.current());
        report('progress');
      });
      video.addEventListener('waiting', function () { layer.classList.add('buffering'); loading.style.display = ''; });
      video.addEventListener('playing', function () {
        layer.classList.remove('buffering');
        loading.style.display = 'none';
        if (!s.started) { s.started = true; report('start'); }
      });
      video.addEventListener('canplay', function () { layer.classList.remove('buffering'); if (!video.paused) loading.style.display = 'none'; });
      video.addEventListener('ended', function () { if (s.next) playNext(); else XF.back(); });
      video.addEventListener('error', function () {
        var err = video.error;
        console.warn('video error', err);
        if (s.hls) return; // hls.js errors are handled in its ERROR handler
        if (!s.retried) {
          s.retried = true;
          XF.toast('Formato não suportado aqui, convertendo…');
          load({ forceTranscode: true, startSec: position() });
        } else {
          failPlayback('Não foi possível reproduzir este vídeo.');
        }
      });
      // A stream that gave up: go back to the previous audio/subtitle choice when a switch is under way.
      function failPlayback(msg) {
        var fb = s.fallback;
        s.fallback = null;
        if (fb) fb(); else XF.toast(msg);
      }

      /* ---------- remote keys ---------- */
      XF.nav.onKey(function (k) {
        if (!XF.alive(token)) return false;
        if (!prerollDone) return false; // the ident's own handler skips it
        if (layer.classList.contains('menu-open')) return false;
        var osdOn = layer.classList.contains('osd-on');
        var cur = XF.nav.current();
        var onSeek = cur === seekbar;
        var inUpNext = cur && upNext.contains(cur);
        switch (k) {
          case 'playpause': case 'space': togglePlay(); showOsd(); return true;
          case 'play': video.play(); return true;
          case 'pause': video.pause(); showOsd(); return true;
          case 'ff': case 'next': if (k === 'next' && s.next) { playNext(); return true; } seekBy(10); return true;
          case 'rw': case 'prev': seekBy(-10); return true;
          case 'stop': XF.back(); return true;
          case 'back':
            if (osdOn && !video.paused) { layer.classList.remove('osd-on'); return true; }
            XF.back(); return true;
          case 'enter':
            if (inUpNext) return false;
            if (!osdOn) { togglePlay(); showOsd(seekbar); return true; }
            if (onSeek) { if (pendingSeek != null) applySeek(); else togglePlay(); showOsd(seekbar); return true; }
            showOsd(cur); return false; // let the focused button click
          case 'left': case 'right':
            if (inUpNext) return false;
            if (!osdOn || onSeek) { seekBy(k === 'right' ? 10 : -10); return true; }
            showOsd(cur); return false;
          case 'up': case 'down':
            if (inUpNext) return false;
            if (!osdOn) { showOsd(k === 'down' ? playBtn : seekbar); return true; }
            showOsd(cur); return false;
        }
        return false;
      });

      /* ---------- Jellyfin reporting ---------- */
      function info(extra) {
        return Object.assign({
          ItemId: s.item.Id, MediaSourceId: s.source.Id, PlaySessionId: s.playSessionId,
          PositionTicks: ticks(), IsPaused: video.paused, IsMuted: video.muted, CanSeek: true,
          PlayMethod: s.method, AudioStreamIndex: s.audioIndex, SubtitleStreamIndex: s.subtitleIndex,
          VolumeLevel: Math.round(video.volume * 100), RepeatMode: 'RepeatNone'
        }, extra);
      }
      function report(kind) {
        if (!s.item || !s.source || !s.started) return;
        if (kind === 'start') api.reportStart(info());
        else if (kind === 'progress') api.reportProgress(info({ EventName: 'timeupdate' }));
      }
      s.progressTimer = setInterval(function () { if (!video.paused) report('progress'); }, 10000);
      s.stop = function () {
        if (!s.item || !s.source) return;
        if (s.started) api.reportStop(info());
        if (s.method !== 'DirectPlay' && s.playSessionId) api.stopEncoding(s.playSessionId);
      };

      /* ---------- loading a stream ---------- */
      function teardown() {
        if (s.hls) { try { s.hls.destroy(); } catch (e) { /* ignore */ } s.hls = null; }
        clearTextTracks();
        video.removeAttribute('src');
        try { video.load(); } catch (e) { /* ignore */ }
      }
      function load(opts) {
        opts = opts || {};
        var startSec = opts.startSec || 0;
        var myGen = ++s.gen;
        loading.style.display = '';
        if (!opts.keepMsg && !s.fallback) loadingMsg.textContent = '';
        if (s.source && s.started) { s.stop(); s.started = false; }
        return Promise.all([api.playbackInfo(s.item.Id, {
          startTicks: Math.round(startSec * 1e7), audioIndex: s.audioIndex, subtitleIndex: s.subtitleIndex,
          // Jellyfin ignores AudioStreamIndex unless MediaSourceId is given too
          mediaSourceId: s.source ? s.source.Id : ((s.item.MediaSources || [])[0] || {}).Id || s.item.Id, forceTranscode: opts.forceTranscode, noAudioCopy: startSec > 0
        }), XF.loadHls()]).then(function (res) {
          var pb = res[0];
          if (!XF.alive(token) || myGen !== s.gen) return;
          if (pb.ErrorCode) throw new Error(pb.ErrorCode);
          var src = pb.MediaSources[0];
          s.source = src;
          s.playSessionId = pb.PlaySessionId;
          if (s.audioIndex == null) s.audioIndex = src.DefaultAudioStreamIndex;
          if (s.subtitleIndex == null) s.subtitleIndex = src.DefaultSubtitleStreamIndex != null ? src.DefaultSubtitleStreamIndex : -1;
          teardown();
          var url;
          s.offsetSec = 0;
          if (src.SupportsDirectPlay && !opts.forceTranscode) {
            s.method = 'DirectPlay';
            url = api.directUrl(s.item.Id, src, s.playSessionId);
          } else if (src.TranscodingUrl) {
            s.method = src.SupportsDirectStream && !opts.forceTranscode ? 'DirectStream' : 'Transcode';
            url = api.abs(src.TranscodingUrl);
          } else {
            throw new Error('Sem forma de reproduzir este arquivo');
          }
          addTextTracks(src);
          var isHls = /\.m3u8/i.test(url);
          // Prefer hls.js (MSE) everywhere it works; Safari/iOS keep their native HLS.
          var appleNative = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && !/Chrome|Firefox|Edg/.test(navigator.userAgent) && video.canPlayType('application/vnd.apple.mpegurl');
          if (isHls && window.Hls && window.Hls.isSupported() && !appleNative) {
            var hls = s.hls = new window.Hls({ startPosition: startSec, maxBufferLength: 40, maxMaxBufferLength: 120, backBufferLength: 60, manifestLoadingTimeOut: 30000, fragLoadingTimeOut: 60000 });
            hls.on(window.Hls.Events.ERROR, function (ev, data) {
              if (!data.fatal) return;
              if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) { hls.startLoad(); return; }
              if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && !s.recovered) { s.recovered = true; hls.recoverMediaError(); return; }
              if (!s.retried) { s.retried = true; XF.toast('Convertendo o vídeo para este aparelho…'); load({ forceTranscode: true, startSec: position() }); return; }
              failPlayback('Erro de reprodução: ' + data.details);
            });
            hls.loadSource(url);
            hls.attachMedia(video);
          } else {
            video.src = url;
            if (startSec > 0) {
              video.addEventListener('loadedmetadata', function once() {
                video.removeEventListener('loadedmetadata', once);
                try { video.currentTime = startSec; } catch (e) { /* ignore */ }
              });
            }
          }
          if (prerollDone) {
            var p = video.play();
            if (p && p.catch) p.catch(function () { layer.classList.add('paused'); showOsd(playBtn); });
          } else {
            video.autoplay = false;
          }
          applyTextTrack();
          watchStart(myGen, startSec);
        });
      }
      // After a (re)load: wait for real playback. A stream that never starts must not leave a black
      // screen, so skip a hole at the start of the buffer, and past a timeout fall back (s.fallback).
      function watchStart(myGen, startSec) {
        var t0 = Date.now(), base = null, lastJump = 0;
        var timer = setInterval(function () {
          if (!XF.alive(token) || session !== s || myGen !== s.gen) { clearInterval(timer); return; }
          var ct = video.currentTime || 0, ready = video.readyState >= 3 && !video.seeking;
          if (ready) {
            if (base == null) base = ct;
            if (video.paused || ct - base >= 0.5) {
              clearInterval(timer);
              s.fallback = null;
              loading.style.display = 'none';
              loadingMsg.textContent = '';
              return;
            }
          } else {
            base = null;
            loading.style.display = '';
          }
          var waited = Date.now() - t0;
          if (!ready && waited > 4000 && Date.now() - lastJump > 3000) {
            // the transcoder can start the picture a few seconds after the requested position;
            // MSE then waits forever in the hole before the first buffered frame
            for (var i = 0; i < video.buffered.length; i++) {
              var bs = video.buffered.start(i);
              if (bs > ct + 0.3 && bs - ct < 20) { lastJump = Date.now(); video.currentTime = bs + 0.1; break; }
            }
          }
          if (waited > 60000) {
            clearInterval(timer);
            var fb = s.fallback;
            s.fallback = null;
            if (fb) fb(); else { loading.style.display = 'none'; loadingMsg.textContent = ''; XF.toast('O vídeo não iniciou. Tente de novo.'); }
          }
        }, 500);
      }
      // Reload the stream for an audio/subtitle change, then go back to the previous choice if it fails.
      function switchStream(change, pos, forceTranscode, msg) {
        var prev = { audio: s.audioIndex, sub: s.subtitleIndex };
        if (change.audio != null) s.audioIndex = change.audio;
        if (change.sub != null) s.subtitleIndex = change.sub;
        loadingMsg.textContent = msg;
        var reverted = false;
        function revert() {
          if (reverted || !XF.alive(token) || session !== s) return;
          reverted = true;
          s.fallback = null;
          s.audioIndex = prev.audio; s.subtitleIndex = prev.sub;
          XF.toast('Não foi possível trocar. Voltando ao anterior…');
          loadingMsg.textContent = 'Voltando ao anterior…';
          var def = s.source && s.source.DefaultAudioStreamIndex;
          load({ startSec: pos, keepMsg: true, forceTranscode: change.audio != null && prev.audio !== def }).catch(function (e) {
            loading.style.display = 'none';
            XF.toast('Erro de reprodução: ' + e.message);
          });
        }
        s.fallback = revert;
        return load({ startSec: pos, forceTranscode: forceTranscode }).catch(revert);
      }
      // Subtitles are fetched and added as cues from script: a <track> element that is still loading
      // holds the video at "not ready", and Jellyfin may need minutes to extract embedded subtitles.
      var subTracks = {};
      function addTextTracks(src) {
        subTracks = {};
        (src.MediaStreams || []).forEach(function (st) {
          if (st.Type !== 'Subtitle' || st.DeliveryMethod !== 'External' || !st.DeliveryUrl) return;
          subTracks[st.Index] = { url: api.abs(st.DeliveryUrl), label: streamLabel(st), lang: st.Language || 'und', track: null, state: 'idle' };
        });
      }
      function parseVtt(text) {
        var cues = [];
        var blocks = text.replace(/\r/g, '').split(/\n\n+/);
        var re = /((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})/;
        function sec(t) {
          var p = t.replace(',', '.').split(':').map(Number);
          return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
        }
        blocks.forEach(function (b) {
          var lines = b.split('\n');
          for (var i = 0; i < lines.length; i++) {
            var m = lines[i].match(re);
            if (m) {
              var body = lines.slice(i + 1).join('\n').trim();
              if (body) cues.push([sec(m[1]), sec(m[2]), body]);
              return;
            }
          }
        });
        return cues;
      }
      function applyTextTrack() {
        var want = s.subtitleIndex;
        Object.keys(subTracks).forEach(function (k) {
          var t = subTracks[k];
          if (t.track) t.track.mode = Number(k) === want ? 'showing' : 'disabled';
        });
        var sel = subTracks[want];
        if (!sel || sel.state !== 'idle') return;
        sel.state = 'loading';
        var forItem = s.item && s.item.Id;
        fetch(sel.url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (text) {
          if (!XF.alive(token) || !s.item || s.item.Id !== forItem || subTracks[want] !== sel) return;
          var track = video.addTextTrack('subtitles', sel.label, sel.lang);
          var Cue = window.VTTCue || window.TextTrackCue;
          parseVtt(text).forEach(function (c) {
            try { var cue = new Cue(c[0], c[1], c[2]); cue.line = -3; track.addCue(cue); } catch (e) { /* skip bad cue */ }
          });
          sel.track = track;
          sel.state = 'ready';
          track.mode = s.subtitleIndex === want ? 'showing' : 'disabled';
        }).catch(function (e) {
          sel.state = 'idle';
          console.warn('subtitle', e);
          if (s.subtitleIndex === want) XF.toast('Não foi possível carregar a legenda.');
        });
      }
      function clearTextTracks() {
        Array.prototype.forEach.call(video.textTracks || [], function (t) { t.mode = 'disabled'; });
      }

      /* ---------- audio & subtitles ---------- */
      function tracksMenu() {
        var streams = (s.source && s.source.MediaStreams) || [];
        var audios = streams.filter(function (x) { return x.Type === 'Audio'; });
        var subs = streams.filter(function (x) { return x.Type === 'Subtitle'; });
        var opts = [];
        opts.push({ section: 'Áudio' });
        audios.forEach(function (a) { opts.push({ label: streamLabel(a), value: { audio: a.Index }, selected: a.Index === s.audioIndex }); });
        opts.push({ section: 'Legendas' });
        opts.push({ label: 'Desligadas', value: { sub: -1 }, selected: s.subtitleIndex === -1 || s.subtitleIndex == null });
        subs.forEach(function (x) {
          opts.push({ label: streamLabel(x), value: { sub: x.Index }, selected: x.Index === s.subtitleIndex, hint: x.IsTextSubtitleStream ? '' : 'imagem' });
        });
        layer.classList.add('menu-open');
        clearTimeout(s.hideTimer);
        XF.menu('Áudio e legendas', opts, function (v) {
          layer.classList.remove('menu-open');
          var pos = position();
          if (v.audio != null && v.audio !== s.audioIndex) {
            switchStream({ audio: v.audio }, pos, v.audio !== s.source.DefaultAudioStreamIndex, 'Trocando o áudio…');
            return;
          }
          if (v.sub != null && v.sub !== s.subtitleIndex) {
            var prev = streams.filter(function (x) { return x.Index === s.subtitleIndex; })[0];
            var next = streams.filter(function (x) { return x.Index === v.sub; })[0];
            var prevBurned = prev && prev.DeliveryMethod === 'Encode';
            var nextBurned = next && next.DeliveryMethod !== 'External';
            if (prevBurned || nextBurned) { switchStream({ sub: v.sub }, pos, false, 'Aplicando a legenda…'); return; }
            s.subtitleIndex = v.sub;
            applyTextTrack(); report('progress');
          }
          showOsd(btnTracks);
        });
        // when the menu closes without a pick
        var obs = setInterval(function () {
          if (!document.querySelector('.menu-layer')) { layer.classList.remove('menu-open'); clearInterval(obs); showOsd(btnTracks); }
        }, 300);
      }

      /* ---------- next episode ---------- */
      function maybeUpNext() {
        if (!s.next || s.upNextShown) return;
        var left = duration() - position();
        if (left > 0 && left < 25 && duration() > 120) {
          s.upNextShown = true;
          var n = s.next;
          var count = 10;
          var label = h('span', 'Próximo episódio em ' + count);
          var go = XF.button('', 'play', function () { playNext(); }, { primary: true, title: 'Assistir agora' });
          go.appendChild(label);
          var dismiss = XF.button('Continuar assistindo os créditos', null, function () { clearInterval(timer); XF.clear(upNext); upNext.classList.remove('show'); XF.nav.focus(seekbar, { noScroll: true }); });
          var art = api.landscape(n, 400);
          XF.clear(upNext).appendChild(h('div.upnext-card',
            art ? XF.img(art, '') : null,
            h('div.upnext-body', h('div.upnext-kicker', 'A seguir'), h('div.upnext-title', XF.fmt.episodeCode(n) + ' · ' + n.Name),
              h('div.upnext-actions', go, dismiss))));
          upNext.classList.add('show');
          XF.nav.focus(go, { noScroll: true });
          var timer = setInterval(function () {
            if (!XF.alive(token) || !upNext.classList.contains('show')) { clearInterval(timer); return; }
            count--;
            label.textContent = 'Próximo episódio em ' + count;
            if (count <= 0) { clearInterval(timer); playNext(); }
          }, 1000);
        }
      }
      function playNext() {
        if (!s.next) return;
        var id = s.next.Id;
        XF.go('/play/' + id, true);
      }

      // Jellyfin follows the user's audio language setting; when there is none it may pick a
      // foreign track just because it can be copied. Then prefer Portuguese, else the default track.
      function pickAudio(item) {
        return XF.userConfig().then(function (cfg) {
          if (cfg && cfg.AudioLanguagePreference) return null;
          var src = (item.MediaSources || [])[0];
          var audios = ((src && src.MediaStreams) || []).filter(function (x) { return x.Type === 'Audio'; });
          if (audios.length < 2) return null;
          var pt = audios.filter(function (a) { return /^(por|pob|pt|pt-br)$/i.test(a.Language || ''); })[0];
          if (pt) return pt.Index;
          var def = audios.filter(function (a) { return a.IsDefault; })[0];
          return def ? def.Index : audios[0].Index;
        }).catch(function () { return null; });
      }

      /* ---------- start ---------- */
      return resolve(params[0]).then(function (item) {
        if (!XF.alive(token)) return;
        s.item = item;
        var isEp = item.Type === 'Episode';
        titleEl.textContent = isEp ? item.SeriesName : item.Name;
        subEl.textContent = isEp ? XF.fmt.episodeCode(item) + ' · ' + item.Name : [XF.fmt.year(item), XF.fmt.runtime(item.RunTimeTicks)].filter(Boolean).join(' · ');
        var ud = item.UserData || {};
        var startSec = !fromStart && ud.PlaybackPositionTicks && !ud.Played ? XF.fmt.ticksToSec(ud.PlaybackPositionTicks) : 0;
        if (isEp) {
          api.nextEpisode(item).then(function (n) {
            if (!XF.alive(token) || !n) return;
            s.next = n;
            btnNext.style.display = '';
          }).catch(function () {});
        }
        if (prerollDone) showOsd(seekbar);
        return pickAudio(item).then(function (idx) {
          if (idx != null) s.audioIndex = idx;
          return load({ startSec: startSec });
        });
      }).catch(function (e) {
        if (!XF.alive(token)) return;
        XF.toast('Não foi possível reproduzir: ' + e.message);
        setTimeout(function () { if (XF.alive(token)) XF.back(); }, 1500);
      });
    },
    leave: function () {
      document.body.classList.remove('playing');
      var s = session;
      session = null;
      if (!s) return;
      clearInterval(s.progressTimer);
      clearTimeout(s.hideTimer);
      try { s.stop && s.stop(); } catch (e) { /* ignore */ }
      if (s.hls) { try { s.hls.destroy(); } catch (e) { /* ignore */ } }
      try { s.video.pause(); s.video.removeAttribute('src'); s.video.load(); } catch (e) { /* ignore */ }
    }
  };

  XF.route('/play/([^/]+)(?:/(start))?', Player);
})();
