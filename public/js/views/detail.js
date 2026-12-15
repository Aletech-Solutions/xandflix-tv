/* Xandflix TV - title page: backdrop, info, actions; seasons + episodes for series; collection items; similar titles. */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h, api = XF.api;

  function streamsInfo(item) {
    var src = (item.MediaSources || [])[0];
    if (!src) return null;
    var v = (src.MediaStreams || []).filter(function (s) { return s.Type === 'Video'; })[0];
    var bits = [];
    if (v && v.Width) bits.push(v.Width >= 3800 ? '4K' : v.Width >= 1900 ? 'Full HD' : v.Width >= 1260 ? 'HD' : 'SD');
    if (v && v.VideoRangeType && v.VideoRangeType !== 'SDR') bits.push(v.VideoRangeType);
    var audios = (src.MediaStreams || []).filter(function (s) { return s.Type === 'Audio'; });
    var subs = (src.MediaStreams || []).filter(function (s) { return s.Type === 'Subtitle'; });
    var langs = function (list) {
      var seen = {};
      return list.map(function (s) { return (s.Language || '?').replace(/^pob$/, 'por'); })
        .filter(function (l) { if (seen[l]) return false; seen[l] = 1; return true; }).slice(0, 5).join(', ');
    };
    if (audios.length) bits.push('Áudio: ' + langs(audios));
    if (subs.length) bits.push('Legendas: ' + langs(subs));
    return bits.length ? h('div.tech', bits.join('  ·  ')) : null;
  }

  function episodeCard(ep) {
    var ud = ep.UserData || {};
    var pct = ud.PlayedPercentage || (ud.PlaybackPositionTicks && ep.RunTimeTicks ? ud.PlaybackPositionTicks / ep.RunTimeTicks * 100 : 0);
    var src = api.landscape(ep, 480);
    var card = h('button.episode.focusable', { type: 'button', onclick: function () { XF.go('/play/' + ep.Id); } },
      h('div.episode-art', src ? XF.img(src, '') : h('div.card-fallback', h('span', 'E' + (ep.IndexNumber || ''))),
        h('div.episode-play', XF.icon('play')),
        ud.Played ? h('div.card-badge.played', XF.icon('check')) : null,
        pct > 1 && !ud.Played ? h('div.card-progress', h('div', { style: { width: Math.min(100, pct) + '%' } })) : null),
      h('div.episode-body',
        h('div.episode-head', h('span.episode-num', ep.IndexNumber != null ? String(ep.IndexNumber) : ''), h('span.episode-name', ep.Name),
          h('span.episode-time', XF.fmt.runtime(ep.RunTimeTicks))),
        ep.Overview ? h('p.episode-overview', ep.Overview) : null));
    card._xfItem = ep;
    return card;
  }

  var Detail = {
    enter: function (root, params, token) {
      var id = params[0];
      var page = h('main.page.page-detail', { dataset: { navScroll: '' } });
      XF.clear(root).appendChild(h('div.shell', XF.rail(''), page));
      page.appendChild(XF.spinner());

      return api.item(id).then(function (item) {
        if (!XF.alive(token)) return;
        if (item.Type === 'Episode') { XF.go('/play/' + item.Id, true); return; }
        if (item.Type === 'Season' && item.SeriesId) { XF.go('/item/' + item.SeriesId, true); return; }
        if (item.IsFolder && item.Type !== 'Series' && item.Type !== 'BoxSet') { XF.go('/library/' + item.Id, true); return; }
        XF.clear(page);
        var bd = api.backdrop(item, 1920);
        page.appendChild(h('div.detail-backdrop', bd ? { style: { backgroundImage: 'url("' + bd + '")' } } : null));
        page.appendChild(h('div.detail-shade'));

        var ud = item.UserData || {};
        var resume = ud.PlaybackPositionTicks > 0 && !ud.Played;
        var actions = h('div.detail-actions', { dataset: { navGroup: 'actions' } });
        var hero = h('section.detail-hero', { dataset: { navAnchor: '' } },
          XF.titleArt(item, 'detail'),
          XF.meta(item),
          item.Genres && item.Genres.length ? h('div.genres', item.Genres.slice(0, 5).join(' · ')) : null,
          item.Taglines && item.Taglines[0] ? h('p.tagline', item.Taglines[0]) : null,
          item.Overview ? h('p.overview.overview-long', item.Overview) : null,
          streamsInfo(item),
          actions);
        page.appendChild(hero);

        // Series: play next up episode (or first)
        var playBtn;
        if (item.Type === 'Series') {
          playBtn = XF.button('Assistir', 'play', function () { XF.go('/play/' + item.Id); }, { primary: true, dataset: { autofocus: '' } });
          api.nextUp({ SeriesId: item.Id, Limit: 1, EnableResumable: true }).then(function (list) {
            var ep = list[0];
            if (!ep || !XF.alive(token)) return;
            var epud = ep.UserData || {};
            playBtn.querySelector('span:last-child').textContent = (epud.PlaybackPositionTicks > 0 ? 'Continuar ' : 'Assistir ') + XF.fmt.episodeCode(ep);
          }).catch(function () {});
        } else if (item.Type === 'BoxSet') {
          playBtn = XF.button('Assistir', 'play', function () { XF.go('/play/' + item.Id); }, { primary: true, dataset: { autofocus: '' } });
        } else {
          playBtn = XF.button(resume ? 'Continuar' : 'Assistir', 'play', function () { XF.go('/play/' + item.Id); }, { primary: true, dataset: { autofocus: '' } });
        }
        actions.appendChild(playBtn);
        if (resume) {
          actions.appendChild(h('div.resume-note', XF.fmt.remaining(item)));
          actions.appendChild(XF.button('Do início', 'restart', function () { XF.go('/play/' + item.Id + '/start'); }));
        }
        var played = !!ud.Played;
        var playedBtn = XF.button(played ? 'Assistido' : 'Marcar como visto', 'check', function () {
          played = !played;
          api.setPlayed(item.Id, played).then(function () {
            playedBtn.classList.toggle('on', played);
            playedBtn.querySelector('span:last-child').textContent = played ? 'Assistido' : 'Marcar como visto';
            XF.toast(played ? 'Marcado como assistido' : 'Marcado como não assistido');
          }).catch(function () { played = !played; XF.toast('Não foi possível atualizar.'); });
        }, { cls: played ? 'on' : '' });
        var fav = !!ud.IsFavorite;
        var favBtn = XF.button('Minha lista', fav ? 'heartFill' : 'heart', function () {
          fav = !fav;
          api.setFavorite(item.Id, fav).then(function () {
            favBtn.classList.toggle('on', fav);
            favBtn.replaceChild(XF.icon(fav ? 'heartFill' : 'heart'), favBtn.querySelector('.icon'));
            XF.toast(fav ? 'Adicionado à Minha lista' : 'Removido da Minha lista');
          }).catch(function () { fav = !fav; XF.toast('Não foi possível atualizar.'); });
        }, { cls: fav ? 'on' : '' });
        actions.appendChild(playedBtn);
        actions.appendChild(favBtn);
        XF.nav.focus(playBtn, { instant: true });

        var below = h('div.detail-below');
        page.appendChild(below);

        if (item.Type === 'Series') renderSeasons(item, below, token);
        if (item.Type === 'BoxSet') {
          below.appendChild(XF.row('Nesta coleção', api.items({ ParentId: item.Id, SortBy: 'PremiereDate,ProductionYear,SortName' }).then(function (r) { return r.Items; }), { poster: true }));
        }
        if (item.Type !== 'BoxSet') below.appendChild(XF.row('Títulos semelhantes', api.similar(item.Id), { poster: true }));
        var people = (item.People || []).filter(function (p) { return p.Type === 'Actor'; }).slice(0, 8).map(function (p) { return p.Name; });
        var directors = (item.People || []).filter(function (p) { return p.Type === 'Director'; }).map(function (p) { return p.Name; });
        if (people.length || directors.length || item.Studios && item.Studios.length) {
          below.appendChild(h('section.credits',
            people.length ? h('p', h('b', 'Elenco: '), people.join(', ')) : null,
            directors.length ? h('p', h('b', 'Direção: '), directors.join(', ')) : null,
            item.Studios && item.Studios.length ? h('p', h('b', 'Estúdio: '), item.Studios.map(function (s) { return s.Name; }).join(', ')) : null));
        }
      });
    }
  };

  function renderSeasons(series, below, token) {
    var tabs = h('div.season-tabs', { dataset: { navGroup: 'seasons', navRow: '' } });
    var list = h('div.episodes', { dataset: { navRow: '' } });
    var section = h('section.seasons', h('div', { dataset: { navAnchor: '' } }, tabs), h('div.row', { dataset: { navGroup: 'episodes', navAnchor: '' } }, list));
    below.appendChild(section);
    var seasonsP = api.seasons(series.Id);
    var nextP = api.nextUp({ SeriesId: series.Id, Limit: 1, EnableResumable: true }).catch(function () { return []; });
    Promise.all([seasonsP, nextP]).then(function (res) {
      if (!XF.alive(token)) return;
      var seasons = res[0], next = res[1][0];
      if (!seasons.length) { section.remove(); return; }
      var active = 0;
      if (next) seasons.forEach(function (s, i) { if (s.Id === next.SeasonId) active = i; });
      function pick(i, focusEpisodes) {
        active = i;
        Array.prototype.forEach.call(tabs.children, function (t, j) { t.classList.toggle('active', j === i); });
        XF.clear(list).appendChild(XF.spinner());
        api.episodes(series.Id, seasons[i].Id).then(function (eps) {
          if (!XF.alive(token) || active !== i) return;
          XF.clear(list);
          var target = null;
          eps.forEach(function (ep) {
            var c = episodeCard(ep);
            list.appendChild(c);
            if (next && ep.Id === next.Id) target = c;
          });
          var g = list.closest('[data-nav-group]');
          g._xfLast = target || list.firstChild;
          if (target) list.scrollLeft = Math.max(0, target.offsetLeft - list.clientWidth * 0.1);
          if (focusEpisodes) XF.nav.focus(g._xfLast);
        });
      }
      seasons.forEach(function (s, i) {
        var t = h('button.pill.focusable', { type: 'button', onclick: function () { pick(i, true); } }, h('span', s.Name));
        tabs.appendChild(t);
      });
      pick(active, false);
    });
  }

  XF.route('/item/([^/]+)', Detail);
})();
