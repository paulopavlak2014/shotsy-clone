'use strict';

/**
 * Testes de contrato e de segurança da API.
 * Rode com: node --test src/api/tests
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const sqlite3 = require('better-sqlite3');
const { createApp, hashToken } = require('../server');

const ADMIN_PASSWORD = 'senha-de-teste-super-secreta';

function startServer() {
  const db = new sqlite3(':memory:');
  const { app } = createApp({
    db,
    adminPassword: ADMIN_PASSWORD,
    databasePath: ':memory:',
    apiMax: 1000,
    loginMax: 1000,
    isProduction: false,
    version: 'test',
    logger: { log() {}, warn() {}, error() {} },
  });

  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        db,
        server,
        base: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function makeClient(base) {
  let cookie = '';
  return {
    get cookie() {
      return cookie;
    },
    async request(path, { method = 'GET', body, headers = {}, origin } = {}) {
      const finalHeaders = { ...headers };
      if (body !== undefined) finalHeaders['content-type'] = 'application/json';
      if (cookie) finalHeaders.cookie = cookie;
      if (origin) finalHeaders.origin = origin;

      const res = await fetch(`${base}${path}`, {
        method,
        headers: finalHeaders,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        redirect: 'manual',
      });

      const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
      for (const raw of setCookies) {
        const pair = raw.split(';')[0];
        if (pair.startsWith('shotsy_admin=')) cookie = pair;
      }
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      return { status: res.status, json, text, headers: res.headers };
    },
  };
}

async function loginAsAdmin(ctx, options = {}) {
  const client = makeClient(ctx.base);
  const res = await client.request('/admin/api/login', {
    method: 'POST',
    body: { password: ADMIN_PASSWORD },
    ...options,
  });
  assert.equal(res.status, 200, 'login deveria funcionar');
  return { client, res };
}

test('health é público e minimalista', async () => {
  const ctx = await startServer();
  try {
    const client = makeClient(ctx.base);
    const res = await client.request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'healthy');
    assert.equal(res.json.mode, 'local-first');
    assert.equal(res.json.memory, undefined, 'não deve expor memória');
    assert.equal(res.json.uptime, undefined, 'não deve expor uptime');
  } finally {
    await ctx.close();
  }
});

test('métricas exigem autenticação', async () => {
  const ctx = await startServer();
  try {
    const client = makeClient(ctx.base);
    const res = await client.request('/api/metrics');
    assert.equal(res.status, 401);
  } finally {
    await ctx.close();
  }
});

test('login com senha errada falha e fica na auditoria', async () => {
  const ctx = await startServer();
  try {
    const client = makeClient(ctx.base);
    const res = await client.request('/admin/api/login', {
      method: 'POST',
      body: { password: 'errada' },
    });
    assert.equal(res.status, 401);
    assert.equal(client.cookie, '', 'não deve definir cookie');

    await loginAsAdmin(ctx);
    const admin = (await loginAsAdmin(ctx)).client;
    const audit = await admin.request('/admin/api/audit');
    assert.equal(audit.status, 200);
    assert.ok(audit.json.entries.some((e) => e.action === 'login_failed'));
  } finally {
    await ctx.close();
  }
});

test('sessão guarda hash, nunca o token em claro', async () => {
  const ctx = await startServer();
  try {
    const { res } = await loginAsAdmin(ctx);
    const rawCookie = res.headers.getSetCookie().find((c) => c.startsWith('shotsy_admin='));
    const token = rawCookie.split(';')[0].split('=')[1];

    const rows = ctx.db.prepare('SELECT token_hash FROM admin_sessions').all();
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].token_hash, token);
    assert.equal(rows[0].token_hash, hashToken(token));
  } finally {
    await ctx.close();
  }
});

test('cookie de sessão autentica /me', async () => {
  const ctx = await startServer();
  try {
    const { client } = await loginAsAdmin(ctx);
    const me = await client.request('/admin/api/me');
    assert.equal(me.status, 200);
    assert.equal(me.json.authenticated, true);
  } finally {
    await ctx.close();
  }
});

test('sessão expirada é recusada', async () => {
  const ctx = await startServer();
  try {
    const token = 'a'.repeat(64);
    ctx.db
      .prepare(
        'INSERT INTO admin_sessions (token_hash, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?)'
      )
      .run(hashToken(token), Date.now() - 2000, Date.now() - 1000, Date.now() - 2000);

    const client = makeClient(ctx.base);
    const res = await client.request('/admin/api/me', {
      headers: { 'x-admin-token': token },
    });
    assert.equal(res.status, 401);
  } finally {
    await ctx.close();
  }
});

test('logout exige cabeçalho anti-CSRF e revoga a sessão', async () => {
  const ctx = await startServer();
  try {
    const { client } = await loginAsAdmin(ctx);

    const withoutCsrf = await client.request('/admin/api/logout', { method: 'POST' });
    assert.equal(withoutCsrf.status, 403);

    const withCsrf = await client.request('/admin/api/logout', {
      method: 'POST',
      headers: { 'x-requested-with': 'shotsy-admin' },
    });
    assert.equal(withCsrf.status, 200);

    const after = await client.request('/admin/api/me');
    assert.equal(after.status, 401);
  } finally {
    await ctx.close();
  }
});

test('CORS bloqueia origem estrangeira e aceita a própria', async () => {
  const ctx = await startServer();
  try {
    const client = makeClient(ctx.base);
    const foreign = await client.request('/api/health', { origin: 'https://evil.example' });
    assert.equal(foreign.status, 403);

    const own = await client.request('/api/health', { origin: ctx.base });
    assert.equal(own.status, 200);
    assert.equal(own.headers.get('access-control-allow-origin'), ctx.base);
  } finally {
    await ctx.close();
  }
});

test('login por token de uso único funciona uma vez só', async () => {
  const ctx = await startServer();
  try {
    const rawToken = 'b'.repeat(64);
    ctx.db
      .prepare('INSERT INTO admin_login_tokens (token_hash, created_at, expires_at) VALUES (?, ?, ?)')
      .run(hashToken(rawToken), Date.now(), Date.now() + 60000);

    const client = makeClient(ctx.base);
    const first = await client.request('/admin/api/login', {
      method: 'POST',
      body: { token: rawToken },
    });
    assert.equal(first.status, 200);

    const second = await makeClient(ctx.base).request('/admin/api/login', {
      method: 'POST',
      body: { token: rawToken },
    });
    assert.equal(second.status, 401, 'token não pode ser reutilizado');
  } finally {
    await ctx.close();
  }
});

test('login web não devolve o token no corpo', async () => {
  const ctx = await startServer();
  try {
    const web = await loginAsAdmin(ctx);
    assert.equal(web.res.json.token, undefined);

    const native = await loginAsAdmin(ctx, {
      headers: { 'x-client': 'native' },
    });
    assert.equal(typeof native.res.json.token, 'string');
    assert.equal(native.res.json.token.length, 64);
  } finally {
    await ctx.close();
  }
});

test('revogar outras sessões mantém a atual', async () => {
  const ctx = await startServer();
  try {
    const a = await loginAsAdmin(ctx);
    const b = await loginAsAdmin(ctx);

    const revoke = await a.client.request('/admin/api/sessions/revoke-others', {
      method: 'POST',
      headers: { 'x-requested-with': 'shotsy-admin' },
    });
    assert.equal(revoke.status, 200);
    assert.equal(revoke.json.revoked, 1);

    assert.equal((await a.client.request('/admin/api/me')).status, 200);
    assert.equal((await b.client.request('/admin/api/me')).status, 401);
  } finally {
    await ctx.close();
  }
});

test('configurações validam intervalo e persistem', async () => {
  const ctx = await startServer();
  try {
    const { client } = await loginAsAdmin(ctx);

    const invalid = await client.request('/admin/api/settings', {
      method: 'PUT',
      body: { sessionTtlHours: 999 },
      headers: { 'x-requested-with': 'shotsy-admin' },
    });
    assert.equal(invalid.status, 400);

    const valid = await client.request('/admin/api/settings', {
      method: 'PUT',
      body: { sessionTtlHours: 24 },
      headers: { 'x-requested-with': 'shotsy-admin' },
    });
    assert.equal(valid.status, 200);
    assert.equal(valid.json.sessionTtlHours, 24);

    const read = await client.request('/admin/api/settings');
    assert.equal(read.json.sessionTtlHours, 24);
  } finally {
    await ctx.close();
  }
});

test('JSON inválido e rota inexistente respondem JSON, sem vazar interno', async () => {
  const ctx = await startServer();
  try {
    const client = makeClient(ctx.base);
    const bad = await client.request('/admin/api/login', {
      method: 'POST',
      body: '{quebrado',
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error, 'JSON inválido');

    const missing = await client.request('/nao-existe');
    assert.equal(missing.status, 404);
    assert.equal(missing.json.error, 'Rota não encontrada');
  } finally {
    await ctx.close();
  }
});

test('painel de usuários declara indisponibilidade no modo local-first', async () => {
  const ctx = await startServer();
  try {
    const { client } = await loginAsAdmin(ctx);
    const users = await client.request('/admin/api/users');
    assert.equal(users.status, 200);
    assert.equal(users.json.available, false);
    assert.deepEqual(users.json.users, []);
  } finally {
    await ctx.close();
  }
});
