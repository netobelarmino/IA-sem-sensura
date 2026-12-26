'use strict';
const view = document.getElementById('view');
const nav = document.getElementById('nav');
let cfg = null, me = null, csrf = '';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const money = c => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Algo deu errado. Tente de novo.');
  return data;
}
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
function showError(box, e) { box.textContent = ''; box.append(el('div', 'error', e.message)); }
function renderNav() {
  nav.textContent = '';
  const link = (label, fn) => { const a = el('a', '', label); a.href = '#'; a.onclick = ev => { ev.preventDefault(); fn(); }; nav.append(a); };
  if (!me) { link('Entrar', () => authView('login')); link('Testar grátis', () => authView('register')); return; }
  link('Chat', chatView); link('Assinar', subscribeView); link('Conta', accountView);
  if (me.isAdmin) link('Admin', adminView);
  const out = el('button', '', 'Sair');
  out.onclick = async () => { await post('/api/logout'); me = null; renderNav(); salesView(); };
  nav.append(out);
}
function salesView() {
  view.textContent = '';
  view.append(el('h1', '', 'Uma IA direta, sem sermão.'));
  view.append(el('p', 'muted', 'Conversa, copy, roteiros, humor ácido e ficção adulta — para maiores de 18 anos. Sem rodeio e sem lição de moral a cada resposta.'));
  const grid = el('div', 'grid');
  for (const [t, d] of [
    ['Direta ao ponto', 'Responde o que você perguntou, com opinião e argumento.'],
    ['Mesma conversa em tudo', 'Sua conta e suas conversas ficam no servidor: comece no computador, continue no celular.'],
    ['Preço fechado no PIX', `${cfg.planMessages} mensagens por ${cfg.planDays} dias, sem cobrança automática.`],
  ]) { const c = el('div', 'card'); c.append(el('h2', '', t), el('p', 'muted', d)); grid.append(c); }
  view.append(grid);
  const card = el('div', 'card');
  card.append(el('div', 'price', money(cfg.priceCents)), el('p', 'muted', `por ${cfg.planDays} dias · ou teste ${cfg.freeMessages} mensagens grátis`));
  const notice = el('p', 'notice', cfg.pushinpayNotice); card.append(notice);
  const btn = el('button', 'btn', 'Testar grátis');
  btn.onclick = () => (me ? chatView() : authView('register'));
  card.append(btn); view.append(card);
  view.append(el('h2', '', 'Perguntas frequentes'));
  for (const [q, a] of [
    ['É 100% sem censura?', 'Não prometemos isso. É uma IA direta, com moderação de segurança para o que é crime ou risco real.'],
    ['Funciona no celular?', 'Sim. A mesma conta e as mesmas conversas no celular e no computador.'],
    ['Como pago?', 'PIX, uma vez por período. Não há cobrança automática: para renovar, você gera outro PIX.'],
    ['Gera imagem?', 'Não. Esta versão é somente texto.'],
  ]) { const c = el('div', 'card'); c.append(el('strong', '', q), el('p', 'muted', a)); view.append(c); }
}
function authView(mode) {
  view.textContent = '';
  const card = el('div', 'card');
  card.append(el('h1', '', mode === 'register' ? 'Criar conta' : 'Entrar'));
  const box = el('div'); card.append(box);
  const email = el('input'); email.type = 'email'; email.placeholder = 'Seu e-mail'; email.autocomplete = 'email';
  const pw = el('input'); pw.type = 'password'; pw.placeholder = 'Senha (mín. 8 caracteres)';
  pw.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  card.append(el('label', '', 'E-mail'), email, el('label', '', 'Senha'), pw);
  let age, accept;
  if (mode === 'register') {
    age = el('input'); age.type = 'checkbox';
    const l1 = el('label', 'check'); l1.append(age, el('span', '', 'Tenho 18 anos ou mais'));
    accept = el('input'); accept.type = 'checkbox';
    const l2 = el('label', 'check');
    const span = el('span'); span.append(document.createTextNode('Aceito os '));
    const t = el('a', '', 'Termos'); t.href = '/termos'; t.target = '_blank';
    const p = el('a', '', 'Privacidade'); p.href = '/privacidade'; p.target = '_blank';
    span.append(t, document.createTextNode(' e a '), p);
    l2.append(accept, span); card.append(l1, l2);
  }
  const btn = el('button', 'btn', mode === 'register' ? 'Criar conta e testar' : 'Entrar');
  btn.onclick = async () => {
    try {
      const body = { email: email.value, password: pw.value };
      if (mode === 'register') { body.age18 = age.checked; body.accept = accept.checked; }
      const data = await post(mode === 'register' ? '/api/register' : '/api/login', body);
      me = data.user; renderNav(); chatView();
    } catch (e) { showError(box, e); }
  };
  card.append(btn);
  const alt = el('p', 'muted');
  const a = el('a', '', mode === 'register' ? 'Já tenho conta' : 'Ainda não tenho conta');
  a.href = '#'; a.onclick = ev => { ev.preventDefault(); authView(mode === 'register' ? 'login' : 'register'); };
  alt.append(a); card.append(alt);
  view.append(card);
}
let currentConv = null;
async function chatView() {
  view.textContent = '';
  const layout = el('div', 'chat-layout');
  const side = el('div', 'sidebar');
  const main = el('div');
  const status = el('p', 'muted');
  const msgs = el('div', 'messages');
  const box = el('div');
  const composer = el('div', 'composer');
  const input = el('textarea'); input.placeholder = 'Escreva sua mensagem…'; input.maxLength = 4000;
  const send = el('button', 'btn', 'Enviar');
  composer.append(input, send);
  main.append(status, box, msgs, composer);
  layout.append(side, main); view.append(layout);
  const updateStatus = () => { status.textContent = `Mensagens restantes (${me.remainingKind}): ${me.remaining}`; };
  updateStatus();
  async function loadMessages() {
    msgs.textContent = '';
    if (!currentConv) return;
    const data = await api(`/api/conversations/${currentConv}/messages`);
    for (const m of data.messages) appendMsg(m.role, m.content);
  }
  function appendMsg(role, content) {
    const d = el('div', 'msg ' + role);
    if (role === 'assistant') {
      const copy = el('button', 'copy', 'copiar');
      copy.onclick = () => navigator.clipboard.writeText(content);
      d.append(copy);
    }
    d.append(el('span', '', content));
    msgs.append(d); window.scrollTo(0, document.body.scrollHeight);
    return d;
  }
  async function loadList() {
    side.textContent = '';
    const nb = el('button', 'btn small', '+ Nova conversa');
    nb.onclick = async () => { const c = await post('/api/conversations'); currentConv = c.id; await loadList(); await loadMessages(); };
    side.append(nb);
    const data = await api('/api/conversations');
    if (!currentConv && data.conversations.length) currentConv = data.conversations[0].id;
    for (const c of data.conversations) {
      const row = el('div', 'conv' + (c.id === currentConv ? ' active' : ''));
      row.append(el('span', '', c.title));
      const ren = el('button', '', '✎'); ren.title = 'Renomear';
      ren.onclick = async ev => { ev.stopPropagation(); const t = prompt('Novo nome:', c.title);
        if (t) { await post(`/api/conversations/${c.id}/rename`, { title: t }); loadList(); } };
      const del = el('button', '', '🗑'); del.title = 'Apagar';
      del.onclick = async ev => { ev.stopPropagation(); if (confirm('Apagar esta conversa?')) {
        await post(`/api/conversations/${c.id}/delete`); if (currentConv === c.id) currentConv = null; await loadList(); await loadMessages(); } };
      row.append(ren, del);
      row.onclick = async () => { currentConv = c.id; await loadList(); await loadMessages(); };
      side.append(row);
    }
  }
  send.onclick = async () => {
    const text = input.value.trim(); if (!text) return;
    if (!currentConv) { const c = await post('/api/conversations'); currentConv = c.id; }
    input.value = ''; box.textContent = '';
    appendMsg('user', text);
    const typing = appendMsg('assistant', 'digitando…');
    send.disabled = true;
    try {
      const data = await post(`/api/conversations/${currentConv}/messages`, { content: text });
      typing.remove(); appendMsg('assistant', data.reply);
      me.remaining = data.remaining; me.remainingKind = data.remainingKind; updateStatus();
      loadList();
    } catch (e) {
      typing.remove(); showError(box, e);
      if (/acabaram|usou todas/.test(e.message)) {
        const b = el('button', 'btn', 'Assinar agora'); b.onclick = subscribeView; box.append(b);
      }
    } finally { send.disabled = false; }
  };
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send.onclick(); } };
  await loadList(); await loadMessages();
}
async function subscribeView() {
  view.textContent = '';
  view.append(el('h1', '', 'Assinar'));
  view.append(el('p', 'notice', cfg.pushinpayNotice));
  const card = el('div', 'card');
  card.append(el('div', 'price', money(cfg.priceCents)),
    el('p', 'muted', `${cfg.planMessages} mensagens por ${cfg.planDays} dias. Sem cobrança automática.`));
  const box = el('div'); card.append(box);
  const btn = el('button', 'btn', 'Gerar PIX');
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      const p = await post('/api/subscribe');
      card.textContent = '';
      card.append(el('h2', '', 'Pague com PIX'), el('p', 'notice', p.pushinpayNotice));
      if (p.qrCodeBase64) { const img = el('img', 'qr'); img.src = p.qrCodeBase64; img.alt = 'QR Code PIX'; card.append(img); }
      const code = el('input'); code.type = 'text'; code.value = p.qrCode; code.readOnly = true;
      const copy = el('button', 'btn ghost', 'Copiar código PIX');
      copy.onclick = () => navigator.clipboard.writeText(p.qrCode);
      const status = el('p', 'muted', 'Aguardando pagamento… esta tela confirma sozinha.');
      card.append(el('label', '', 'PIX copia e cola'), code, copy, status);
      if (p.testMode) {
        const sim = el('button', 'btn', 'Simular pagamento (teste)');
        sim.onclick = async () => { await post(`/api/payments/${p.paymentId}/simulate-paid`); check(); };
        card.append(el('p'), sim);
      }
      async function check() {
        const s = await api(`/api/payments/${p.paymentId}/status`);
        if (s.status === 'paid') {
          status.className = 'ok';
          status.textContent = 'Pagamento confirmado! Acesso liberado até ' + new Date(s.planExpiresAt).toLocaleDateString('pt-BR');
          const go = el('button', 'btn', 'Ir para o chat'); go.onclick = chatView; card.append(go);
          me = (await api('/api/me')).user; renderNav();
          return true;
        }
        return false;
      }
      const timer = setInterval(async () => { if (await check().catch(() => false)) clearInterval(timer); }, 5000);
    } catch (e) { showError(box, e); btn.disabled = false; }
  };
  card.append(btn); view.append(card);
}
function accountView() {
  view.textContent = '';
  view.append(el('h1', '', 'Conta'));
  const card = el('div', 'card');
  card.append(el('p', '', 'E-mail: ' + me.email));
  card.append(el('p', 'muted', me.planActive
    ? 'Assinatura ativa até ' + new Date(me.planExpiresAt).toLocaleDateString('pt-BR')
    : 'Sem assinatura ativa.'));
  const renew = el('button', 'btn', me.planActive ? 'Renovar' : 'Assinar');
  renew.onclick = subscribeView; card.append(renew); view.append(card);
  const pwCard = el('div', 'card'); pwCard.append(el('h2', '', 'Trocar senha'));
  const box = el('div'); pwCard.append(box);
  const cur = el('input'); cur.type = 'password'; cur.placeholder = 'Senha atual';
  const nxt = el('input'); nxt.type = 'password'; nxt.placeholder = 'Nova senha (mín. 8)';
  const btn = el('button', 'btn ghost', 'Trocar senha');
  btn.onclick = async () => { try { await post('/api/account/password', { current: cur.value, next: nxt.value });
    box.textContent = ''; box.append(el('div', 'ok', 'Senha trocada.')); } catch (e) { showError(box, e); } };
  pwCard.append(cur, nxt, btn); view.append(pwCard);
  const delCard = el('div', 'card'); delCard.append(el('h2', '', 'Apagar conta'));
  delCard.append(el('p', 'muted', 'Apaga sua conta e todas as conversas. Não tem volta.'));
  const dbox = el('div'); delCard.append(dbox);
  const dpw = el('input'); dpw.type = 'password'; dpw.placeholder = 'Sua senha';
  const dbtn = el('button', 'btn danger', 'Apagar conta e conversas');
  dbtn.onclick = async () => { if (!confirm('Tem certeza?')) return;
    try { await post('/api/account/delete', { password: dpw.value }); me = null; renderNav(); salesView(); }
    catch (e) { showError(dbox, e); } };
  delCard.append(dpw, dbtn); view.append(delCard);
}
async function adminView() {
  view.textContent = '';
  view.append(el('h1', '', 'Admin'));
  const d = await api('/api/admin/overview');
  const card = el('div', 'card');
  card.append(el('p', '', `Usuários: ${d.totalUsers} · Assinantes ativos: ${d.activeSubs}`));
  card.append(el('p', '', `Faturamento confirmado: ${money(d.revenueCents)}`));
  card.append(el('p', '', `Gasto de IA hoje: US$ ${d.aiSpendTodayUsd.toFixed(4)} de US$ ${d.dailyBudgetUsd}`));
  if (d.budgetPaused) card.append(el('div', 'error', 'Orçamento diário atingido: gerações pausadas.'));
  if (!d.privacyMentionsProvider) card.append(el('div', 'error', 'ATENÇÃO: content/privacidade.md não cita o envio das mensagens ao provedor de IA.'));
  if (d.testMode) card.append(el('div', 'error', 'Modo de teste local ativo (IA e PIX simulados).'));
  view.append(card);
  const table = el('table');
  const head = el('tr');
  for (const h of ['E-mail', 'Grátis usados', 'Plano usados', 'Validade', 'Ações']) head.append(el('th', '', h));
  table.append(head);
  for (const u of d.users) {
    const tr = el('tr');
    tr.append(el('td', '', u.email + (u.blocked ? ' (bloqueado)' : '')),
      el('td', '', String(u.free_used)), el('td', '', String(u.plan_used)),
      el('td', '', u.plan_expires_at ? new Date(u.plan_expires_at).toLocaleDateString('pt-BR') : '—'));
    const actions = el('td');
    const mk = (label, fn) => { const b = el('button', 'btn small ghost', label); b.onclick = fn; actions.append(b, document.createTextNode(' ')); };
    mk(u.blocked ? 'Desbloquear' : 'Bloquear', async () => { await post(`/api/admin/users/${u.id}/block`, { blocked: !u.blocked }); adminView(); });
    mk('Liberar acesso', async () => { await post(`/api/admin/users/${u.id}/grant`); adminView(); });
    mk('Senha temporária', async () => { const r = await post(`/api/admin/users/${u.id}/temp-password`);
      alert('Senha temporária (mostre uma vez): ' + r.tempPassword); });
    tr.append(actions); table.append(tr);
  }
  view.append(table);
}
(async () => {
  csrf = (await (await fetch('/api/csrf')).json()).csrf;
  cfg = await api('/api/config');
  document.title = cfg.appName;
  document.getElementById('logo').textContent = cfg.appName;
  if (cfg.testMode) document.getElementById('test-banner').classList.remove('hidden');
  me = (await api('/api/me')).user;
  renderNav();
  if (me) chatView(); else salesView();
})();
