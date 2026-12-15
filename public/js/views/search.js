/* Xandflix TV - search with an on-screen keyboard (remote friendly) and a normal input for real keyboards. */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h, api = XF.api;
  var KEYS = 'abcdefghijklmnopqrstuvwxyz1234567890'.split('');
  var lastQuery = '';

  var Search = {
    enter: function (root, params, token) {
      var input = h('input.search-input.focusable', { type: 'search', placeholder: 'Títulos, gêneros, pessoas', autocomplete: 'off', spellcheck: false, value: lastQuery });
      var keyboard = h('div.keyboard', { dataset: { navGroup: 'kb' } });
      var results = h('div.grid.grid-search', { dataset: { navGroup: 'results' } });
      var status = h('p.search-status');
      var page = h('main.page.page-search',
        h('section.search-left', h('div.search-box', XF.icon('search'), input), keyboard),
        h('section.search-right', { dataset: { navScroll: '' } }, status, results));
      XF.clear(root).appendChild(h('div.shell', XF.rail('search'), page));

      function key(label, onclick, cls) {
        return h('button.key.focusable' + (cls ? '.' + cls : ''), { type: 'button', onclick: onclick }, label);
      }
      KEYS.forEach(function (c) {
        keyboard.appendChild(key(c.toUpperCase(), function () { input.value += c; changed(); }));
      });
      keyboard.appendChild(key(XF.icon('space'), function () { input.value += ' '; changed(); }, 'key-wide'));
      keyboard.appendChild(key(XF.icon('backspace'), function () { input.value = input.value.slice(0, -1); changed(); }, 'key-wide'));
      keyboard.appendChild(key('Limpar', function () { input.value = ''; changed(); }, 'key-wide'));

      var timer = null, seq = 0;
      function changed() { clearTimeout(timer); timer = setTimeout(run, 350); }
      input.addEventListener('input', changed);
      function run() {
        var q = input.value.trim();
        lastQuery = input.value;
        var my = ++seq;
        if (q.length < 2) {
          XF.clear(results);
          status.textContent = q ? 'Digite mais uma letra…' : 'O que você quer assistir?';
          if (!q) suggestions(my);
          return;
        }
        status.textContent = 'Buscando…';
        api.items({ SearchTerm: q, Recursive: true, IncludeItemTypes: 'Movie,Series,BoxSet', Limit: 60, SortBy: 'SortName' }).then(function (r) {
          if (!XF.alive(token) || my !== seq) return;
          XF.clear(results);
          var items = r.Items || [];
          status.textContent = items.length ? 'Resultados para “' + q + '”' : 'Nada encontrado para “' + q + '”.';
          items.forEach(function (it) { results.appendChild(XF.posterCard(it)); });
        }).catch(function () { status.textContent = 'Erro na busca.'; });
      }
      function suggestions(my) {
        api.items({ Recursive: true, IncludeItemTypes: 'Movie,Series', SortBy: 'Random', MinCommunityRating: 7, Limit: 18, ImageTypes: 'Primary' }).then(function (r) {
          if (!XF.alive(token) || my !== seq) return;
          status.textContent = 'Sugestões para você';
          XF.clear(results);
          (r.Items || []).forEach(function (it) { results.appendChild(XF.posterCard(it)); });
        }).catch(function () {});
      }
      // Typing on a real keyboard anywhere on the page goes to the input.
      var typeHandler = function (e) {
        if (!XF.alive(token)) { document.removeEventListener('keydown', typeHandler); return; }
        if (document.activeElement === input || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key && e.key.length === 1 && /[\wÀ-ÿ ]/.test(e.key)) {
          input.value += e.key; changed(); e.preventDefault();
        }
      };
      document.addEventListener('keydown', typeHandler);
      Search._off = function () { document.removeEventListener('keydown', typeHandler); };
      run();
      XF.nav.focus(keyboard.firstChild, { instant: true });
    },
    leave: function () { if (Search._off) Search._off(); }
  };

  XF.route('/search', Search);
})();
