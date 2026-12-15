/* Xandflix TV - home: a billboard that follows focus (TV style) above rows of titles. Also "Minha lista". */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h, api = XF.api;

  /* meta line shared with the detail page */
  XF.meta = function (item) {
    var bits = [];
    var y = XF.fmt.year(item);
    if (item.CommunityRating) bits.push(h('span.meta-rating', XF.icon('star'), item.CommunityRating.toFixed(1)));
    if (y) bits.push(h('span', String(y)));
    if (item.OfficialRating) bits.push(h('span.meta-cert', item.OfficialRating));
    if (item.Type === 'Series' && item.ChildCount) bits.push(h('span', item.ChildCount + (item.ChildCount === 1 ? ' temporada' : ' temporadas')));
    else if (item.RunTimeTicks && item.Type !== 'Series') bits.push(h('span', XF.fmt.runtime(item.RunTimeTicks)));
    if (item.Type === 'BoxSet' && item.ChildCount) bits.push(h('span', item.ChildCount + ' títulos'));
    return h('div.meta', bits);
  };
  XF.titleArt = function (item, cls) {
    var logo = api.logo(item, 900);
    var name = item.Type === 'Episode' ? (item.SeriesName || item.Name) : item.Name;
    var text = h('h1.title-text' + (cls ? '.' + cls : ''), name);
    if (!logo) return text;
    var im = h('img.title-logo' + (cls ? '.' + cls : ''), { src: logo, alt: name });
    im.addEventListener('error', function () { im.replaceWith(text); });
    return im;
  };

  // Playing straight from a card: resume where the user stopped.
  XF.playItem = function (item) { XF.go('/play/' + item.Id); };

  function billboardInfo(item, withButtons) {
    var box = h('div.bb-info');
    box.appendChild(XF.titleArt(item));
    if (item.Type === 'Episode') {
      box.appendChild(h('div.bb-episode', XF.fmt.episodeCode(item) + ' · ' + item.Name));
    }
    box.appendChild(XF.meta(item));
    if (item.Genres && item.Genres.length && item.Type !== 'Episode') box.appendChild(h('div.genres', item.Genres.slice(0, 4).join(' · ')));
    if (item.Overview) box.appendChild(h('p.overview', item.Overview));
    if (withButtons) {
      var ud = item.UserData || {};
      var resume = ud.PlaybackPositionTicks > 0 && !ud.Played;
      box.appendChild(h('div.bb-actions', { dataset: { navGroup: 'bb' } },
        XF.button(resume ? 'Continuar' : 'Assistir', 'play', function () {
          if (item.Type === 'Series') XF.go('/play/' + item.Id); else XF.playItem(item);
        }, { primary: true, dataset: { autofocus: '' } }),
        XF.button('Mais informações', 'info', function () { XF.go('/item/' + item.Id); })));
    }
    return box;
  }

  /* Backdrop with crossfade between two layers. */
  function Backdrop(el) {
    var layers = [h('div.bd-layer'), h('div.bd-layer')];
    layers.forEach(function (l) { el.appendChild(l); });
    var cur = 0, lastSrc = null;
    return function set(src) {
      if (src === lastSrc) return;
      lastSrc = src;
      var next = layers[1 - cur];
      if (!src) { layers[cur].classList.remove('on'); return; }
      var img = new Image();
      img.onload = function () {
        if (lastSrc !== src) return;
        next.style.backgroundImage = 'url("' + src + '")';
        next.classList.add('on');
        layers[cur].classList.remove('on');
        cur = 1 - cur;
      };
      img.src = src;
    };
  }

  // Highly rated titles of one library, shuffled so the row changes between visits.
  function topIn(view) {
    var types = view.CollectionType === 'movies' ? 'Movie' : view.CollectionType === 'tvshows' ? 'Series' : 'Movie,Series';
    return api.items({ ParentId: view.Id, Recursive: true, IncludeItemTypes: types, SortBy: 'CommunityRating,Random', SortOrder: 'Descending', MinCommunityRating: 7, Limit: 60, ImageTypes: 'Primary' })
      .then(function (r) {
        var list = r.Items || [];
        for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = list[i]; list[i] = list[j]; list[j] = t; }
        return list.slice(0, 24);
      });
  }
  // Last things the user watched (series instead of single episodes), each with its similar titles.
  function becauseYouWatched(n) {
    return api.items({ Recursive: true, IncludeItemTypes: 'Movie,Episode', Filters: 'IsPlayed', SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: 40, Fields: 'SeriesInfo' })
      .then(function (r) {
        var seen = {}, picks = [];
        (r.Items || []).forEach(function (it) {
          var id = it.Type === 'Episode' ? it.SeriesId : it.Id;
          var name = it.Type === 'Episode' ? it.SeriesName : it.Name;
          if (!id || seen[id] || picks.length >= n) return;
          seen[id] = 1;
          picks.push({ id: id, name: name });
        });
        return Promise.all(picks.map(function (p) {
          return api.similar(p.id).then(function (items) {
            return { name: p.name, items: items.filter(function (x) { return !(x.UserData && x.UserData.Played); }) };
          }).catch(function () { return null; });
        }));
      }).then(function (list) { return list.filter(function (b) { return b && b.items.length >= 4; }); });
  }

  var offs = [];
  var Home = {
    enter: function (root, params, token) {
      var backdropEl = h('div.backdrop');
      var setBackdrop = Backdrop(backdropEl);
      var billboard = h('section.billboard', { dataset: { navGroup: 'billboard' } });
      var rows = h('div.rows', { dataset: { navScroll: 'top', navOffset: '0' } });
      var page = h('main.page.page-home', backdropEl, h('div.backdrop-shade'), billboard, rows);
      XF.clear(root).appendChild(h('div.shell', XF.rail('home'), page));
      var featured = null;

      function showFeatured() {
        if (!featured) return;
        page.classList.remove('previewing');
        XF.clear(billboard).appendChild(billboardInfo(featured, true));
        setBackdrop(api.backdrop(featured));
      }
      var previewTimer = null;
      function preview(item) {
        clearTimeout(previewTimer);
        previewTimer = setTimeout(function () {
          if (!XF.alive(token)) return;
          page.classList.add('previewing');
          XF.clear(billboard).appendChild(billboardInfo(item, false));
          setBackdrop(api.backdrop(item));
        }, 180);
      }
      offs.push(XF.on('focus', function (el) {
        if (!XF.alive(token)) return;
        if (el._xfItem && rows.contains(el)) preview(el._xfItem);
        else if (billboard.contains(el) && page.classList.contains('previewing')) {
          clearTimeout(previewTimer);
          showFeatured();
          var b = billboard.querySelector('.btn-primary');
          if (b) XF.nav.focus(b, { noScroll: true });
        }
      }));
      // When the focus goes up out of the first row, return to the billboard buttons.
      XF.nav.onKey(function (k) {
        var cur = XF.nav.current();
        if (k === 'up' && cur && rows.contains(cur) && cur.closest('.row') === rows.querySelector('.row')) {
          rows.scrollTop = 0;
          showFeatured();
          XF.nav.first(billboard);
          return true;
        }
        return false;
      });

      // Featured title: something with a backdrop, picked at random.
      var featuredP = api.items({
        IncludeItemTypes: 'Movie,Series', Recursive: true, SortBy: 'Random', Limit: 12,
        ImageTypes: 'Backdrop', HasOverview: true, MinCommunityRating: 6.5
      }).then(function (r) {
        var list = (r.Items || []).filter(function (i) { return i.Overview; });
        var withLogo = list.filter(function (i) { return i.ImageTags && i.ImageTags.Logo; });
        return withLogo[0] || list[0] || null;
      });
      featuredP.then(function (item) {
        if (!XF.alive(token)) return;
        featured = item;
        if (item) {
          showFeatured();
          var cur = XF.nav.current();
          if (!cur || !rows.contains(cur)) XF.nav.first(billboard);
        }
      }).catch(function () {});

      function add(row) { rows.appendChild(row); return row; }
      var firstRowFocus = false;
      function onFill(row) {
        // no billboard (nothing featured yet): start in the first filled row
        if (!firstRowFocus && !featured && !XF.nav.current()) { firstRowFocus = true; XF.nav.first(row); }
      }
      add(XF.row('Continuar assistindo', api.resume(24), { onOpen: XF.playItem, onFill: onFill }));
      add(XF.row('Próximos episódios', api.nextUp(), { onOpen: XF.playItem, onFill: onFill }));
      add(XF.row('Minha lista', api.items({ Filters: 'IsFavorite', Recursive: true, IncludeItemTypes: 'Movie,Series,BoxSet', SortBy: 'DateCreated', SortOrder: 'Descending', Limit: 24 }).then(function (r) { return r.Items; }), { onFill: onFill }));
      add(XF.row('Em alta no Xandflix', api.items({ Recursive: true, IncludeItemTypes: 'Movie,Series', SortBy: 'Random', MinCommunityRating: 7.2, ImageTypes: 'Backdrop', Limit: 24 }).then(function (r) { return r.Items; }), { onFill: onFill }));
      XF.loadViews().then(function (views) {
        if (!XF.alive(token)) return;
        views.forEach(function (v) {
          if (v.CollectionType === 'boxsets') return;
          add(XF.row('Novidades em ' + v.Name, api.latest(v.Id, 24), { onFill: onFill }));
        });
        var col = views.filter(function (v) { return v.CollectionType === 'boxsets'; })[0];
        var libs = views.filter(function (v) { return v.CollectionType !== 'boxsets'; });

        // "Porque você assistiu X": titles similar to what this user watched last
        var because = becauseYouWatched(3);
        var slots = [h('div'), h('div'), h('div')];
        // order below the Novidades rows: because #1, Em alta per library, because #2, launches, because #3
        add(slots[0]);
        add(XF.row('Lançamentos', api.items({ Recursive: true, IncludeItemTypes: 'Movie,Series', SortBy: 'PremiereDate', SortOrder: 'Descending', MaxPremiereDate: new Date().toISOString(), ImageTypes: 'Primary', Limit: 24 }).then(function (r) { return r.Items; }), { onFill: onFill }));
        libs.slice(0, 3).forEach(function (v) {
          add(XF.row('Em alta em ' + v.Name, topIn(v), { onFill: onFill }));
        });
        add(slots[1]);
        libs.slice(3).forEach(function (v) {
          add(XF.row('Em alta em ' + v.Name, topIn(v), { onFill: onFill }));
        });
        add(slots[2]);
        because.then(function (list) {
          if (!XF.alive(token)) return;
          slots.forEach(function (slot, i) {
            var b = list[i];
            if (!b) { slot.remove(); return; }
            slot.replaceWith(XF.row('Porque você assistiu ' + b.name, b.items, { onFill: onFill }));
          });
        }).catch(function () { slots.forEach(function (x) { x.remove(); }); });

        // Genre rows: only real genres with enough titles (the library also has tag-like genres with 1-2 items)
        return api.get('/Genres', { UserId: api.uid(), IncludeItemTypes: 'Movie,Series', Recursive: true, Fields: 'ItemCounts', SortBy: 'Random', Limit: 60 }).then(function (g) {
          if (!XF.alive(token)) return;
          var big = (g.Items || []).filter(function (x) { return (x.MovieCount || 0) + (x.SeriesCount || 0) >= 15; }).slice(0, 4);
          big.forEach(function (genre) {
            add(XF.row(genre.Name, api.items({ Recursive: true, IncludeItemTypes: 'Movie,Series', Genres: genre.Name, SortBy: 'Random', Limit: 24 }).then(function (r) { return r.Items; }), { onFill: onFill, minItems: 8 }));
          });
          if (col) add(XF.row('Coleções', api.items({ ParentId: col.Id, SortBy: 'Random', Limit: 24 }).then(function (r) { return r.Items; }), { poster: true, onFill: onFill }));
        });
      }).catch(function (e) { console.warn(e); });
    },
    leave: function () { offs.forEach(function (f) { f(); }); offs = []; }
  };

  /* Minha lista: favorites grid */
  var Favorites = {
    enter: function (root, params, token) {
      var grid = h('div.grid', { dataset: { navGroup: '' } });
      var page = h('main.page.page-grid', { dataset: { navScroll: '' } },
        h('header.page-head', h('h1', 'Minha lista')), grid);
      XF.clear(root).appendChild(h('div.shell', XF.rail('favorites'), page));
      grid.appendChild(XF.spinner());
      return api.items({ Filters: 'IsFavorite', Recursive: true, IncludeItemTypes: 'Movie,Series,BoxSet,Episode', SortBy: 'SortName' }).then(function (r) {
        if (!XF.alive(token)) return;
        XF.clear(grid);
        if (!r.Items.length) {
          grid.appendChild(h('p.empty', 'Sua lista está vazia. Abra um título e escolha “Minha lista” para guardá-lo aqui.'));
          XF.nav.first(document.querySelector('.rail'));
          return;
        }
        r.Items.forEach(function (it) { grid.appendChild(XF.posterCard(it)); });
        XF.nav.first(grid);
      });
    }
  };

  XF.route('/home', Home);
  XF.route('/favorites', Favorites);
})();
