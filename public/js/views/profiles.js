/* Xandflix TV - "Quem está assistindo?" (accounts saved on this device) and sign-in (Quick Connect or password). */
(function () {
  'use strict';
  var XF = window.XF, h = XF.h;

  function avatar(acc) {
    var src = XF.api.userImg(acc.userId, acc.imageTag);
    var hue = 0;
    for (var i = 0; i < acc.name.length; i++) hue = (hue * 31 + acc.name.charCodeAt(i)) % 360;
    return h('div.avatar', { style: { background: 'linear-gradient(135deg, hsl(' + hue + ',62%,46%), hsl(' + ((hue + 40) % 360) + ',70%,30%))' } },
      src ? XF.img(src, '') : h('span', acc.name.charAt(0).toUpperCase()));
  }

  var Profiles = {
    enter: function (root) {
      var accounts = XF.accounts.list();
      if (!accounts.length) { XF.go('/login', true); return; }
      var grid = h('div.profile-grid', { dataset: { navGroup: '' } });
      var managing = false;
      var title = h('h1.profile-title', 'Quem está assistindo?');
      var manageBtn = XF.button('Gerenciar perfis', null, function () {
        managing = !managing;
        page.classList.toggle('managing', managing);
        manageBtn.querySelector('span').textContent = managing ? 'Concluído' : 'Gerenciar perfis';
        title.textContent = managing ? 'Escolha um perfil para remover' : 'Quem está assistindo?';
      }, { cls: 'btn-ghost' });
      accounts.forEach(function (acc) {
        grid.appendChild(h('button.profile.focusable', {
          type: 'button',
          onclick: function () {
            if (managing) {
              XF.menu('Remover ' + acc.name + ' deste aparelho?', [
                { label: 'Remover perfil', value: 'remove' }, { label: 'Cancelar', value: 'cancel' }
              ], function (v) {
                if (v !== 'remove') return;
                XF.accounts.use(acc.userId);
                XF.api.logout().then(function () { XF.accounts.remove(acc.userId); XF.emit('account'); XF.render(); });
              });
              return;
            }
            XF.accounts.use(acc.userId);
            XF.emit('account');
            XF.go('/home', true);
          }
        }, avatar(acc), h('span.profile-name', acc.name), h('span.profile-remove', XF.icon('close'))));
      });
      grid.appendChild(h('button.profile.profile-add.focusable', { type: 'button', onclick: function () { XF.go('/login'); } },
        h('div.avatar.avatar-add', XF.icon('plus')), h('span.profile-name', 'Adicionar perfil')));
      var page = h('main.page.page-profiles',
        h('div.profiles-brand', h('img.brand-mark', { src: 'img/xandflix-mark.svg', alt: '' }), h('img.brand-word', { src: 'img/xandflix-wordmark.svg', alt: 'Xandflix' })),
        title, grid, h('div.profiles-actions', manageBtn));
      XF.clear(root).appendChild(page);
      var cur = XF.accounts.current();
      var idx = cur ? accounts.indexOf(accounts.filter(function (a) { return a.userId === cur.userId; })[0]) : 0;
      XF.nav.focus(grid.children[Math.max(0, idx)], { instant: true });
    },
    back: function () { if (XF.accounts.current()) XF.go('/home', true); return true; }
  };

  /* ---------- sign in ---------- */
  var qcTimer = null;
  var Login = {
    enter: function (root, params, token) {
      var hasAccounts = XF.accounts.list().length > 0;
      var codeBox = h('div.qc-code', XF.spinner());
      var qcHint = h('p.qc-hint', 'Gerando código…');
      var qcPanel = h('section.login-panel.qc',
        h('h2', 'Entrar com Quick Connect'),
        h('p.muted', 'No celular ou computador, abra o Jellyfin (Xandflix), vá em Perfil → Quick Connect e digite este código:'),
        codeBox, qcHint);

      var user = h('input.field.focusable', { type: 'text', name: 'username', autocomplete: 'username', autocapitalize: 'off', spellcheck: false, placeholder: 'Usuário' });
      var pass = h('input.field.focusable', { type: 'password', name: 'password', autocomplete: 'current-password', placeholder: 'Senha' });
      var err = h('p.form-error');
      var submit = h('button.btn.btn-primary.focusable', { type: 'submit' }, h('span', 'Entrar'));
      var form = h('form.login-form', {
        onsubmit: function (e) {
          e.preventDefault();
          if (!user.value.trim()) { err.textContent = 'Digite o usuário.'; XF.nav.focus(user); return; }
          submit.disabled = true; err.textContent = '';
          XF.api.login(user.value.trim(), pass.value).then(function () {
            XF.emit('account');
            XF.go('/home', true);
          }).catch(function (e2) {
            submit.disabled = false;
            err.textContent = e2.status === 401 ? 'Usuário ou senha incorretos.' : 'Não foi possível entrar (' + e2.message + ').';
          });
        }
      }, user, pass, err, submit);
      var pwPanel = h('section.login-panel', h('h2', 'Entrar com usuário e senha'), form);

      var page = h('main.page.page-login',
        h('div.profiles-brand', h('img.brand-mark', { src: 'img/xandflix-mark.svg', alt: '' }), h('img.brand-word', { src: 'img/xandflix-wordmark.svg', alt: 'Xandflix' })),
        h('div.login-panels', { dataset: { navGroup: '' } }, qcPanel, h('div.login-or', 'ou'), pwPanel),
        hasAccounts ? h('div.profiles-actions', XF.button('Voltar aos perfis', 'chevronLeft', function () { XF.go('/profiles', true); }, { cls: 'btn-ghost' })) : null);
      XF.clear(root).appendChild(page);
      XF.nav.focus(user, { instant: true });

      // Quick Connect: show a code, poll until approved from another signed-in device.
      XF.api.quickConnectEnabled().then(function (on) {
        if (!on) throw new Error('off');
        return XF.api.quickConnectStart();
      }).then(function (qc) {
        if (!XF.alive(token)) return;
        XF.clear(codeBox).appendChild(h('span', qc.Code.replace(/(\d{3})(\d{3})/, '$1 $2')));
        qcHint.textContent = 'Aguardando aprovação…';
        clearInterval(qcTimer);
        qcTimer = setInterval(function () {
          if (!XF.alive(token)) { clearInterval(qcTimer); return; }
          XF.api.quickConnectState(qc.Secret).then(function (st) {
            if (!st.Authenticated) return;
            clearInterval(qcTimer);
            qcHint.textContent = 'Aprovado! Entrando…';
            return XF.api.quickConnectFinish(qc.Secret).then(function () { XF.emit('account'); XF.go('/home', true); });
          }).catch(function (e) {
            if (e.status === 404 || e.status === 401) { clearInterval(qcTimer); qcHint.textContent = 'O código expirou. Volte a esta tela para gerar outro.'; }
          });
        }, 3000);
      }).catch(function () {
        qcPanel.classList.add('disabled');
        XF.clear(codeBox).appendChild(h('span.qc-off', '—'));
        qcHint.textContent = 'Quick Connect está desligado no servidor.';
      });
    },
    leave: function () { clearInterval(qcTimer); }
  };

  XF.route('/profiles', Profiles);
  XF.route('/login', Login);
})();
