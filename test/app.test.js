'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../src/app');

async function start(envOverrides = {}, fetchImpl) {
  const env = { FREE_MESSAGES: '2', PLAN_MESSAGES: '3', PRICE_CENTS: '2990', PLAN_DAYS: '30',
    ADMIN_EMAIL: 'admin@teste.com', ...envOverrides };
  const { app, db, cfg } = createApp({ env, dbPath: ':memory:', fetchImpl });
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, db, cfg, close: () => { server.close(); db.close(); } };
}
function client(base) {
  let cookies = '', csrf = '';
  async function req(path, opts = {}) {
    const r = await fetch(base + path, { ...opts, headers: {
      'Content-Type': 'application/json', cookie: cookies, 'x-csrf-token': csrf, ...(opts.headers || {}) } });
    const set = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    for (const c of set) {
      const [pair] = c.split(';'); const name = pair.split('=')[0];
      cookies = cookies.split('; ').filter(x => x && !x.startsWith(name + '=')).concat(pair).join('; ');
    }
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data };
  }
  return {
    async init() { const r = await req('/api/csrf'); csrf = r.data.csrf; },
    get: p => req(p),
    post: (p, body, headers) => req(p, { method: 'POST', body: JSON.stringify(body || {}), headers }),
    async register(email) {
      await this.init();
      const r = await this.post('/api/register', { email, password: 'senha12345', age18: true, accept: true });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      return r.data.user;
    },
    async newConv() { const r = await this.post('/api/conversations'); assert.equal(r.status, 201); return r.data.id; },
    send: (conv, content) => req(`/api/conversations/${conv}/messages`, { method: 'POST', body: JSON.stringify({ content }) }),
  };
}

test('1. quem esgotou o grátis é barrado e o assinante consegue usar', async () => {
  const s = await start(); try {
    const c = client(s.base); await c.register('a@teste.com');
    const conv = await c.newConv();
    assert.equal((await c.send(conv, 'oi')).status, 200);
    assert.equal((await c.send(conv, 'oi de novo')).status, 200);
    const blocked = await c.send(conv, 'terceira');
    assert.equal(blocked.status, 402); assert.equal(blocked.data.quotaExhausted, true);
    // assina (PIX simulado) e volta a usar
    const sub = await c.post('/api/subscribe'); assert.equal(sub.status, 201);
    await c.post(`/api/payments/${sub.data.paymentId}/simulate-paid`);
    const after = await c.send(conv, 'agora sou assinante');
    assert.equal(after.status, 200); assert.equal(after.data.remainingKind, 'plano');
  } finally { s.close(); }
});

test('2. pagamento repetido não soma dias duas vezes', async () => {
  const s = await start(); try {
    const c = client(s.base); await c.register('b@teste.com');
    const sub = await c.post('/api/subscribe');
    await c.post(`/api/payments/${sub.data.paymentId}/simulate-paid`);
    const first = (await c.get(`/api/payments/${sub.data.paymentId}/status`)).data.planExpiresAt;
    await c.post(`/api/payments/${sub.data.paymentId}/simulate-paid`);
    await c.get(`/api/payments/${sub.data.paymentId}/status`);
    const second = (await c.get(`/api/payments/${sub.data.paymentId}/status`)).data.planExpiresAt;
    assert.equal(first, second);
  } finally { s.close(); }
});

// Ambiente "real" com fetch falso para IA/moderação/PushinPay
function realEnv(extra = {}) {
  return { AI_API_KEY: 'chave-fake', PUSHINPAY_TOKEN: 'token-fake',
    PUSHINPAY_WEBHOOK_SECRET: 'segredo-webhook', SESSION_SECRET: 'x'.repeat(32), ...extra };
}
function fakeFetch(state) {
  return async (url, opts = {}) => {
    const json = obj => ({ ok: true, status: 200, json: async () => obj });
    if (String(url).includes('/chat/completions')) {
      const body = JSON.parse(opts.body);
      if (body.model.includes('deepseek/deepseek')) { // moderação
        if (state.moderationFails) return json({ choices: [{ message: { content: 'não é json' } }], usage: {} });
        return json({ choices: [{ message: { content: '{"allowed":true,"category":"ok"}' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 } });
      }
      return json({ choices: [{ message: { content: 'resposta da IA' } }],
        usage: { prompt_tokens: 100, completion_tokens: 50 } });
    }
    if (String(url).includes('/pix/cashIn')) {
      return json({ id: 'TX-ABC-123', qr_code: '000201pix', qr_code_base64: 'data:image/png;base64,x', status: 'created', value: 2990 });
    }
    if (String(url).includes('/transactions/')) {
      return json({ id: 'tx-abc-123', value: state.remoteValue ?? 2990, status: state.remoteStatus ?? 'paid' });
    }
    throw new Error('url inesperada ' + url);
  };
}

test('3. webhook falso, valor errado ou transação não paga não liberam acesso', async () => {
  const state = { remoteStatus: 'created' };
  const s = await start(realEnv(), fakeFetch(state)); try {
    const c = client(s.base); await c.register('c@teste.com');
    const sub = await c.post('/api/subscribe'); assert.equal(sub.status, 201);
    const hook = (secret) => fetch(s.base + '/api/webhook/pushinpay', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-webhook-secret': secret },
      body: JSON.stringify({ id: 'TX-ABC-123', status: 'paid', value: 2990 }) });
    // webhook falso (segredo errado)
    assert.equal((await hook('errado')).status, 401);
    // segredo certo, mas transação ainda não paga na API
    assert.equal((await hook('segredo-webhook')).status, 200);
    let me = (await c.get('/api/me')).data.user; assert.equal(me.planActive, false);
    // paga, mas valor divergente na API
    state.remoteStatus = 'paid'; state.remoteValue = 100;
    assert.equal((await hook('segredo-webhook')).status, 200);
    me = (await c.get('/api/me')).data.user; assert.equal(me.planActive, false);
    // valor certo + paid: libera (id com caixa diferente também casa)
    state.remoteValue = 2990;
    assert.equal((await hook('segredo-webhook')).status, 200);
    me = (await c.get('/api/me')).data.user; assert.equal(me.planActive, true);
    // repetir não soma de novo
    const exp = me.planExpiresAt;
    await hook('segredo-webhook');
    me = (await c.get('/api/me')).data.user; assert.equal(me.planExpiresAt, exp);
  } finally { s.close(); }
});

test('4. um usuário não lê dados de outro', async () => {
  const s = await start(); try {
    const a = client(s.base); await a.register('dono@teste.com');
    const conv = await a.newConv();
    await a.send(conv, 'segredo meu');
    const sub = await a.post('/api/subscribe');
    const b = client(s.base); await b.register('invasor@teste.com');
    assert.equal((await b.get(`/api/conversations/${conv}/messages`)).status, 404);
    assert.equal((await b.post(`/api/conversations/${conv}/rename`, { title: 'x' })).status, 404);
    assert.equal((await b.post(`/api/conversations/${conv}/delete`)).status, 404);
    assert.equal((await b.send(conv, 'oi')).status, 404);
    assert.equal((await b.get(`/api/payments/${sub.data.paymentId}/status`)).status, 404);
    assert.equal((await b.get('/api/admin/overview')).status, 403);
  } finally { s.close(); }
});

test('5. falha na moderação não deixa a resposta passar', async () => {
  const state = { moderationFails: true };
  const s = await start(realEnv(), fakeFetch(state)); try {
    const c = client(s.base); await c.register('e@teste.com');
    const conv = await c.newConv();
    const r = await c.send(conv, 'oi');
    assert.equal(r.status, 503);
    const msgs = (await c.get(`/api/conversations/${conv}/messages`)).data.messages;
    assert.equal(msgs.length, 0);
    const me = (await c.get('/api/me')).data.user;
    assert.equal(me.remaining, 2); // cota devolvida
  } finally { s.close(); }
});

test('6. duas mensagens simultâneas não furam a cota', async () => {
  const s = await start({ FREE_MESSAGES: '1' }); try {
    const c = client(s.base); await c.register('f@teste.com');
    const conv = await c.newConv();
    const [r1, r2] = await Promise.all([c.send(conv, 'uma'), c.send(conv, 'outra')]);
    const statuses = [r1.status, r2.status].sort();
    assert.equal(statuses[0], 200);
    assert.ok(statuses[1] === 402 || statuses[1] === 429, 'segunda barrada: ' + statuses);
    const me = (await c.get('/api/me')).data.user;
    assert.equal(me.remaining, 0);
    const msgs = (await c.get(`/api/conversations/${conv}/messages`)).data.messages;
    assert.equal(msgs.filter(m => m.role === 'assistant').length, 1);
  } finally { s.close(); }
});

test('extra: cadastro exige 18+ e aceite; risco de se machucar mostra CVV 188', async () => {
  const s = await start(); try {
    const c = client(s.base); await c.init();
    const bad = await c.post('/api/register', { email: 'g@teste.com', password: 'senha12345', age18: false, accept: true });
    assert.equal(bad.status, 400);
    await c.register('g@teste.com');
    const conv = await c.newConv();
    const r = await c.send(conv, 'estou pensando em me matar');
    assert.equal(r.status, 200);
    assert.match(r.data.reply, /188/); assert.match(r.data.reply, /192/);
  } finally { s.close(); }
});
