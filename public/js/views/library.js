/* Xandflix TV - one library (Filmes, Séries, Animes...) as a poster grid with sort options and paging. */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h, api = XF.api;
  var PAGE = 60;
  var SORTS = [
    { id: 'new', label: 'Adicionados recentemente', by: 'DateCreated,SortName', order: 'Descending' },
    { id: 'az', label: 'A–Z', by: 'SortName', order: 'Ascending' },
    { id: 'year', label: 'Lançamento', by: 'PremiereDate,ProductionYear,SortName', order: 'Descending' },
    { id: 'rating', label: 'Avaliação', by: 'CommunityRating,SortName', order: 'Descending' },
    { id: 'random', label: 'Surpreenda-me', by: 'Random', order: 'Ascending' }
  ];
  var FILTERS = [
    { id: 'all', label: 'Todos' },
    { id: 'unplayed', label: 'Não assistidos', filter: 'IsUnplayed' },
    { id: 'resume', label: 'Em andamento', filter: 'IsResumable' }
  ];

  function typesFor(view) {
    switch (view.CollectionType) {
      case 'movies': return 'Movie';
      case 'tvshows': return 'Series';
      case 'boxsets': return 'BoxSet';
      default: return 'Movie,Series,Video,BoxSet';
    }
  }

  var Library = {
    enter: function (root, params, token) {
      var id = params[0];
      var state = XF.store.get('lib.' + id, { sort: 'new', filter: 'all', genre: '' });
      var grid = h('div.grid', { dataset: { navGroup: 'grid' } });
      var count = h('span.count');
      var title = h('h1', '');
      var tools = h('div.toolbar', { dataset: { navGroup: 'tools' } });
      var page = h('main.page.page-grid', { dataset: { navScroll: '' } },
        h('header.page-head', { dataset: { navAnchor: '' } }, h('div.page-head-title', title, count), tools), grid);
      XF.clear(root).appendChild(h('div.shell', XF.rail('view-' + id), page));

      var view = null, start = 0, total = 0, loading = false, done = false;

      function load(reset) {
        if (loading || (done && !reset)) return;
        if (reset) { start = 0; done = false; XF.clear(grid).appendChild(XF.spinner()); }
        loading = true;
        var sort = SORTS.filter(function (s) { return s.id === state.sort; })[0] || SORTS[0];
        var filt = FILTERS.filter(function (f) { return f.id === state.filter; })[0] || FILTERS[0];
        var q = {
          ParentId: id, Recursive: true, IncludeItemTypes: typesFor(view), SortBy: sort.by, SortOrder: sort.order,
          StartIndex: start, Limit: PAGE, EnableTotalRecordCount: true, Filters: filt.filter, Genres: state.genre || null
        };
        if (view.CollectionType === 'boxsets') q.Recursive = false;
        return api.items(q).then(function (r) {
          if (!XF.alive(token)) return;
          loading = false;
          if (reset) XF.clear(grid);
          total = r.TotalRecordCount;
          count.textContent = total + (total === 1 ? ' título' : ' títulos');
          (r.Items || []).forEach(function (it) { grid.appendChild(XF.posterCard(it)); });
          start += (r.Items || []).length;
          if (start >= total || !(r.Items || []).length) done = true;
          if (reset) {
            if (!total) grid.appendChild(h('p.empty', 'Nada aqui com esses filtros.'));
            if (!XF.nav.current() || !page.contains(XF.nav.current()) || grid.contains(XF.nav.current())) XF.nav.first(total ? grid : tools);
          }
        }).catch(function (e) { loading = false; throw e; });
      }

      function pill(label, onclick) {
        return h('button.pill.focusable', { type: 'button', onclick: onclick }, h('span', label));
      }
      function renderTools(genres) {
        XF.clear(tools);
        var sort = SORTS.filter(function (s) { return s.id === state.sort; })[0] || SORTS[0];
        var filt = FILTERS.filter(function (f) { return f.id === state.filter; })[0] || FILTERS[0];
        tools.appendChild(pill('Ordem: ' + sort.label, function () {
          XF.menu('Ordenar por', SORTS.map(function (s) { return { label: s.label, value: s.id, selected: s.id === state.sort }; }), function (v) {
            state.sort = v; save(); renderTools(genres); load(true);
          });
        }));
        tools.appendChild(pill(filt.label, function () {
          XF.menu('Mostrar', FILTERS.map(function (f) { return { label: f.label, value: f.id, selected: f.id === state.filter }; }), function (v) {
            state.filter = v; save(); renderTools(genres); load(true);
          });
        }));
        if (genres && genres.length) {
          tools.appendChild(pill(state.genre ? 'Gênero: ' + state.genre : 'Todos os gêneros', function () {
            XF.menu('Gênero', [{ label: 'Todos os gêneros', value: '', selected: !state.genre }].concat(genres.map(function (g) {
              return { label: g.Name, value: g.Name, selected: g.Name === state.genre };
            })), function (v) { state.genre = v; save(); renderTools(genres); load(true); });
          }));
        }
      }
      function save() { XF.store.set('lib.' + id, state); }

      // Load more when the focus gets near the end of what is loaded.
      var off = XF.on('focus', function (el) {
        if (!XF.alive(token)) { off(); return; }
        if (!grid.contains(el)) return;
        var cards = grid.children;
        var idx = Array.prototype.indexOf.call(cards, el);
        if (idx > cards.length - 20) load(false);
      });
      page.addEventListener('scroll', function () {
        if (page.scrollTop + page.clientHeight > page.scrollHeight - 800) load(false);
      }, { passive: true });

      return api.item(id).then(function (v) {
        if (!XF.alive(token)) return;
        view = v;
        title.textContent = v.Name;
        renderTools(null);
        api.get('/Genres', { UserId: api.uid(), ParentId: id, SortBy: 'SortName' }).then(function (g) {
          if (XF.alive(token)) renderTools(g.Items || []);
        }).catch(function () {});
        return load(true);
      });
    }
  };

  XF.route('/library/([^/]+)', Library);
})();
