/* Xandflix TV - Jellyfin API client. The page talks to Jellyfin through the same-origin /jf proxy. */
(function () {
  'use strict';
  var XF = window.XF;
  var BASE = (window.XF_CONFIG && window.XF_CONFIG.base) || '/jf';
  var VERSION = '1.0.0';
  var CLIENT = 'Xandflix TV';

  /* ---------- device identity (one per browser) ---------- */
  var deviceId = XF.store.get('device');
  if (!deviceId) {
    deviceId = 'xf-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    XF.store.set('device', deviceId);
  }
  function deviceName() {
    var ua = navigator.userAgent;
    if (/Tizen/i.test(ua)) return 'Samsung TV';
    if (/Web0S|webOS/i.test(ua)) return 'LG TV';
    if (/Android/i.test(ua) && /TV|AFT|BRAVIA|SMART/i.test(ua)) return 'Android TV';
    if (/Android/i.test(ua)) return 'Android';
    if (/iPhone|iPad/i.test(ua)) return 'iOS';
    if (/Firefox/i.test(ua)) return 'Firefox';
    if (/Edg\//i.test(ua)) return 'Edge';
    if (/Chrome/i.test(ua)) return 'Chrome';
    if (/Safari/i.test(ua)) return 'Safari';
    return 'Navegador';
  }

  /* ---------- accounts saved on this device ---------- */
  // accounts: [{userId, name, token, imageTag}]
  var Accounts = {
    list: function () { return XF.store.get('accounts', []); },
    current: function () {
      var id = XF.store.get('current');
      var list = Accounts.list();
      for (var i = 0; i < list.length; i++) if (list[i].userId === id) return list[i];
      return null;
    },
    save: function (auth) {
      var acc = { userId: auth.User.Id, name: auth.User.Name, token: auth.AccessToken, imageTag: auth.User.PrimaryImageTag || null };
      var list = Accounts.list().filter(function (a) { return a.userId !== acc.userId; });
      list.push(acc);
      XF.store.set('accounts', list);
      XF.store.set('current', acc.userId);
      return acc;
    },
    use: function (userId) { XF.store.set('current', userId); },
    signOutCurrent: function () { XF.store.del('current'); },
    remove: function (userId) {
      XF.store.set('accounts', Accounts.list().filter(function (a) { return a.userId !== userId; }));
      if (XF.store.get('current') === userId) XF.store.del('current');
    }
  };
  XF.accounts = Accounts;

  function authHeader(token) {
    var s = 'MediaBrowser Client="' + CLIENT + '", Device="' + deviceName() + '", DeviceId="' + deviceId + '", Version="' + VERSION + '"';
    if (token) s += ', Token="' + token + '"';
    return s;
  }

  function qs(params) {
    if (!params) return '';
    var out = [];
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v == null || v === '') return;
      out.push(encodeURIComponent(k) + '=' + encodeURIComponent(Array.isArray(v) ? v.join(',') : v));
    });
    return out.length ? '?' + out.join('&') : '';
  }

  function request(method, path, params, body, opts) {
    opts = opts || {};
    var acc = Accounts.current();
    var headers = { 'Authorization': authHeader(opts.noAuth ? null : acc && acc.token), 'Accept': 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(BASE + path + qs(params), {
      method: method, headers: headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: opts.signal
    }).then(function (res) {
      if (res.status === 401 && !opts.noAuth && !opts.allow401) {
        if (acc) { Accounts.remove(acc.userId); XF.toast('Sessão expirada. Entre novamente.'); }
        XF.go('/profiles', true);
        var e401 = new Error('401'); e401.status = 401; throw e401;
      }
      if (!res.ok) {
        var err = new Error('HTTP ' + res.status); err.status = res.status; throw err;
      }
      if (res.status === 204) return null;
      var ct = res.headers.get('content-type') || '';
      return ct.indexOf('json') >= 0 ? res.json() : res.text();
    });
  }

  var api = XF.api = {
    base: BASE,
    deviceId: deviceId,
    get: function (p, q, o) { return request('GET', p, q, undefined, o); },
    post: function (p, body, q, o) { return request('POST', p, q, body === undefined ? {} : body, o); },
    del: function (p, q, o) { return request('DELETE', p, q, undefined, o); },
    uid: function () { var a = Accounts.current(); return a && a.userId; },
    token: function () { var a = Accounts.current(); return a && a.token; }
  };

  /* ---------- auth ---------- */
  api.publicInfo = function () { return api.get('/System/Info/Public', null, { noAuth: true }); };
  api.login = function (username, password) {
    return api.post('/Users/AuthenticateByName', { Username: username, Pw: password }, null, { noAuth: true }).then(Accounts.save);
  };
  api.quickConnectEnabled = function () { return api.get('/QuickConnect/Enabled', null, { noAuth: true }); };
  api.quickConnectStart = function () { return api.post('/QuickConnect/Initiate', undefined, null, { noAuth: true }); };
  api.quickConnectState = function (secret) { return api.get('/QuickConnect/Connect', { Secret: secret }, { noAuth: true }); };
  api.quickConnectFinish = function (secret) {
    return api.post('/Users/AuthenticateWithQuickConnect', { Secret: secret }, null, { noAuth: true }).then(Accounts.save);
  };
  api.logout = function () {
    return api.post('/Sessions/Logout', undefined, null, { allow401: true }).catch(function () { /* token may be gone */ });
  };

  /* ---------- library ---------- */
  var FIELDS = 'Overview,Genres,PrimaryImageAspectRatio,ProductionYear,OfficialRating,CommunityRating,RunTimeTicks,ChildCount,RecursiveItemCount,Status,EndDate';
  var IMG_TYPES = 'Primary,Backdrop,Thumb,Logo';
  api.FIELDS = FIELDS;

  api.views = function () { return api.get('/Users/' + api.uid() + '/Views').then(function (r) { return r.Items || []; }); };
  api.me = function () { return api.get('/Users/' + api.uid()); };
  var cfgCache = {};
  XF.userConfig = function () {
    var id = api.uid();
    if (!cfgCache[id]) cfgCache[id] = api.me().then(function (u) { return u.Configuration || {}; }).catch(function (e) { delete cfgCache[id]; throw e; });
    return cfgCache[id];
  };
  api.item = function (id) { return api.get('/Users/' + api.uid() + '/Items/' + id); };
  api.items = function (params) {
    var p = Object.assign({ Fields: FIELDS, EnableImageTypes: IMG_TYPES, ImageTypeLimit: 1, EnableTotalRecordCount: false }, params);
    return api.get('/Users/' + api.uid() + '/Items', p);
  };
  api.resume = function (limit) {
    return api.get('/Users/' + api.uid() + '/Items/Resume', {
      Limit: limit || 24, MediaTypes: 'Video', Fields: FIELDS, EnableImageTypes: IMG_TYPES, ImageTypeLimit: 1
    }).then(function (r) { return r.Items || []; });
  };
  api.nextUp = function (params) {
    return api.get('/Shows/NextUp', Object.assign({
      UserId: api.uid(), Limit: 24, Fields: FIELDS, EnableImageTypes: IMG_TYPES, ImageTypeLimit: 1,
      EnableResumable: false, EnableRewatching: false
    }, params)).then(function (r) { return r.Items || []; });
  };
  api.latest = function (parentId, limit) {
    return api.get('/Users/' + api.uid() + '/Items/Latest', {
      ParentId: parentId, Limit: limit || 24, Fields: FIELDS, EnableImageTypes: IMG_TYPES, ImageTypeLimit: 1, GroupItems: true
    });
  };
  api.similar = function (id) {
    return api.get('/Items/' + id + '/Similar', { UserId: api.uid(), Limit: 18, Fields: FIELDS, EnableImageTypes: IMG_TYPES, ImageTypeLimit: 1 })
      .then(function (r) { return r.Items || []; });
  };
  api.seasons = function (seriesId) {
    return api.get('/Shows/' + seriesId + '/Seasons', { UserId: api.uid(), Fields: 'PrimaryImageAspectRatio,ChildCount', EnableImageTypes: 'Primary' })
      .then(function (r) { return r.Items || []; });
  };
  api.episodes = function (seriesId, seasonId) {
    return api.get('/Shows/' + seriesId + '/Episodes', {
      UserId: api.uid(), SeasonId: seasonId, Fields: 'Overview,PrimaryImageAspectRatio,RunTimeTicks', EnableImageTypes: 'Primary,Thumb'
    }).then(function (r) { return r.Items || []; });
  };
  api.nextEpisode = function (ep) {
    return api.get('/Shows/' + ep.SeriesId + '/Episodes', { UserId: api.uid(), StartItemId: ep.Id, Limit: 2, Fields: 'Overview' })
      .then(function (r) { var list = r.Items || []; return list.length > 1 && list[0].Id === ep.Id ? list[1] : null; });
  };
  api.setPlayed = function (id, played) {
    return (played ? api.post : api.del)('/Users/' + api.uid() + '/PlayedItems/' + id);
  };
  api.setFavorite = function (id, fav) {
    return (fav ? api.post : api.del)('/Users/' + api.uid() + '/FavoriteItems/' + id);
  };

  /* ---------- images ---------- */
  // Jellyfin serves images without auth; width keeps TV bandwidth sane.
  api.img = function (id, type, tag, width, extra) {
    if (!id || !tag) return null;
    return BASE + '/Items/' + id + '/Images/' + type + qs(Object.assign({ tag: tag, maxWidth: width || 400, quality: 85 }, extra));
  };
  api.userImg = function (userId, tag) {
    return tag ? BASE + '/Users/' + userId + '/Images/Primary' + qs({ tag: tag, maxWidth: 300, quality: 90 }) : null;
  };
  // Landscape art for a card: Thumb > Backdrop > (episode) Primary > parent art.
  api.landscape = function (item, width) {
    var t = item.ImageTags || {};
    if (item.Type === 'Episode' && t.Primary) return api.img(item.Id, 'Primary', t.Primary, width);
    if (t.Thumb) return api.img(item.Id, 'Thumb', t.Thumb, width);
    if (item.BackdropImageTags && item.BackdropImageTags.length) return api.img(item.Id, 'Backdrop/0', item.BackdropImageTags[0], width);
    if (item.ParentThumbItemId && item.ParentThumbImageTag) return api.img(item.ParentThumbItemId, 'Thumb', item.ParentThumbImageTag, width);
    if (item.ParentBackdropItemId && item.ParentBackdropImageTags && item.ParentBackdropImageTags.length) {
      return api.img(item.ParentBackdropItemId, 'Backdrop/0', item.ParentBackdropImageTags[0], width);
    }
    return null;
  };
  api.backdrop = function (item, width) {
    if (item.BackdropImageTags && item.BackdropImageTags.length) return api.img(item.Id, 'Backdrop/0', item.BackdropImageTags[0], width || 1920);
    if (item.ParentBackdropItemId && item.ParentBackdropImageTags && item.ParentBackdropImageTags.length) {
      return api.img(item.ParentBackdropItemId, 'Backdrop/0', item.ParentBackdropImageTags[0], width || 1920);
    }
    var t = item.ImageTags || {};
    if (t.Thumb) return api.img(item.Id, 'Thumb', t.Thumb, width || 1920);
    return null;
  };
  api.poster = function (item, width) {
    var t = item.ImageTags || {};
    if (item.Type === 'Episode' && item.SeriesId && item.SeriesPrimaryImageTag) return api.img(item.SeriesId, 'Primary', item.SeriesPrimaryImageTag, width);
    if (t.Primary) return api.img(item.Id, 'Primary', t.Primary, width);
    if (item.AlbumId && item.AlbumPrimaryImageTag) return api.img(item.AlbumId, 'Primary', item.AlbumPrimaryImageTag, width);
    return null;
  };
  api.logo = function (item, width) {
    var t = item.ImageTags || {};
    if (t.Logo) return api.img(item.Id, 'Logo', t.Logo, width || 800);
    if (item.ParentLogoItemId && item.ParentLogoImageTag) return api.img(item.ParentLogoItemId, 'Logo', item.ParentLogoImageTag, width || 800);
    return null;
  };

  /* ---------- playback ---------- */
  function canPlay(type) {
    var v = document.createElement('video');
    return !!(v.canPlayType && v.canPlayType(type).replace(/no/, ''));
  }
  function mse(type) {
    return !!(window.MediaSource && MediaSource.isTypeSupported && MediaSource.isTypeSupported(type));
  }
  // HLS output: always H.264 in MPEG-TS. hls.js cannot demux HEVC from MPEG-TS, and HEVC copied into
  // fMP4 failed to decode in testing, so HEVC files that can't be played directly get converted to H.264.
  function hlsProfile() {
    var ac3Mse = mse('audio/mp4; codecs="ac-3"');
    return { Type: 'Video', Protocol: 'hls', Context: 'Streaming', Container: 'ts', VideoCodec: 'h264', AudioCodec: 'aac' + (ac3Mse ? ',ac3' : ''),
      MaxAudioChannels: '6', MinSegments: '1', BreakOnNonKeyFrames: true, CopyTimestamps: false };
  }
  api.hlsProfile = hlsProfile;

  api.deviceProfile = function () {
    var h264 = canPlay('video/mp4; codecs="avc1.640029"');
    var hevc = canPlay('video/mp4; codecs="hvc1.1.L120.90"') || canPlay('video/mp4; codecs="hev1.1.6.L93.B0"');
    var av1 = canPlay('video/mp4; codecs="av01.0.08M.08"');
    var vp9 = canPlay('video/webm; codecs="vp9"');
    var ac3 = canPlay('audio/mp4; codecs="ac-3"');
    var eac3 = canPlay('audio/mp4; codecs="ec-3"');
    var mp4Video = ['h264'].concat(hevc ? ['hevc'] : [], av1 ? ['av1'] : [], vp9 ? ['vp9'] : []);
    var mp4Audio = ['aac', 'mp3', 'opus', 'flac', 'alac'].concat(ac3 ? ['ac3'] : [], eac3 ? ['eac3'] : []);
    // Smart TVs (Tizen/webOS) can play MKV natively.
    var tvMkv = /Tizen|Web0S|webOS/i.test(navigator.userAgent);
    var direct = [
      { Container: 'mp4,m4v,mov', Type: 'Video', VideoCodec: mp4Video.join(','), AudioCodec: mp4Audio.join(',') },
      { Container: 'webm', Type: 'Video', VideoCodec: 'vp8,vp9,av1', AudioCodec: 'vorbis,opus' }
    ];
    if (tvMkv) direct.push({ Container: 'mkv', Type: 'Video', VideoCodec: mp4Video.join(','), AudioCodec: mp4Audio.concat(['dts']).join(',') });
    return {
      Name: 'Xandflix TV',
      MaxStreamingBitrate: 120000000,
      MaxStaticBitrate: 100000000,
      MusicStreamingTranscodingBitrate: 384000,
      DirectPlayProfiles: direct,
      TranscodingProfiles: [hlsProfile()],
      ContainerProfiles: [],
      CodecProfiles: [
        { Type: 'Video', Codec: 'h264', Conditions: [
          { Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'high|main|baseline|constrained baseline', IsRequired: false },
          { Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '52', IsRequired: false },
          { Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: false }
        ] },
        { Type: 'VideoAudio', Conditions: [
          { Condition: 'LessThanEqual', Property: 'AudioChannels', Value: '6', IsRequired: false }
        ] }
      ],
      SubtitleProfiles: [
        { Format: 'vtt', Method: 'External' },
        { Format: 'srt', Method: 'External' },
        { Format: 'subrip', Method: 'External' },
        { Format: 'ass', Method: 'External' },
        { Format: 'ssa', Method: 'External' },
        { Format: 'pgssub', Method: 'Encode' },
        { Format: 'dvdsub', Method: 'Encode' },
        { Format: 'dvbsub', Method: 'Encode' }
      ],
      ResponseProfiles: []
    };
  };
  api.playbackInfo = function (id, opts) {
    opts = opts || {};
    return api.post('/Items/' + id + '/PlaybackInfo', {
      UserId: api.uid(),
      DeviceProfile: api.deviceProfile(),
      MaxStreamingBitrate: 120000000,
      StartTimeTicks: opts.startTicks || 0,
      AudioStreamIndex: opts.audioIndex,
      SubtitleStreamIndex: opts.subtitleIndex,
      MediaSourceId: opts.mediaSourceId,
      EnableDirectPlay: opts.forceTranscode ? false : true,
      EnableDirectStream: opts.forceTranscode ? false : true,
      EnableTranscoding: true,
      AllowVideoStreamCopy: true,
      AllowAudioStreamCopy: !opts.noAudioCopy,
      AutoOpenLiveStream: true,
      IsPlayback: true
    });
  };
  api.directUrl = function (id, source, playSessionId) {
    return BASE + '/Videos/' + id + '/stream.' + (source.Container || 'mp4').split(',')[0] + qs({
      Static: 'true', mediaSourceId: source.Id, deviceId: deviceId, api_key: api.token(), PlaySessionId: playSessionId, Tag: source.ETag
    });
  };
  api.abs = function (path) {
    if (!path) return path;
    if (/^https?:/.test(path)) return path;
    return BASE + (path.charAt(0) === '/' ? '' : '/') + path;
  };
  api.reportStart = function (info) { return api.post('/Sessions/Playing', info).catch(function () {}); };
  api.reportProgress = function (info) { return api.post('/Sessions/Playing/Progress', info).catch(function () {}); };
  api.reportStop = function (info) { return api.post('/Sessions/Playing/Stopped', info).catch(function () {}); };
  api.stopEncoding = function (playSessionId) {
    return api.del('/Videos/ActiveEncodings', { DeviceId: deviceId, PlaySessionId: playSessionId }).catch(function () {});
  };
})();
