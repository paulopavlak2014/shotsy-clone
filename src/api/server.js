/**
 * API do Shotsy.
 *
 * Arquitetura real (não a do README antigo):
 * - O app é **local-first**: medicamentos, injeções, efeitos e pesos ficam no
 *   SQLite do dispositivo. O servidor NÃO tem cadastro de usuários nem dados
 *   pessoais.
 * - O servidor existe para: health check, login do painel admin (web) e
 *   auditoria/sessões do admin.
 *
 * Segurança aplicada aqui:
 * - senha do admin com scrypt (salt por processo) e comparação em tempo constante;
 * - token de sessão aleatório, guardado apenas como SHA-256 no banco;
 * - sessão com expiração, revogação e registro de IP/User-Agent;
 * - CSRF: cookie só é aceito em métodos de escrita com cabeçalho customizado;
 * - CORS: sem ALLOWED_ORIGINS, só a própria origem (nunca "qualquer origem");
 * - rate limit global + limite específico no login;
 * - log de auditoria das ações administrativas;
 * - erros nunca vazam detalhes internos.
 */
'use strict';

const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
  createHash,
} = require('crypto');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('better-sqlite3');

const COOKIE_NAME = 'shotsy_admin';
const CSRF_HEADER = 'x-requested-with';
const CSRF_VALUE = 'shotsy-admin';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function nowMs() {
  return Date.now();
}

function parseTrustProxy(value) {
  if (value === undefined) return 1;
  if (value === 'false') return false;
  const n = Number(value);
  return Number.isFinite(n) ? n : value;
}

function normalizeOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

function sameOrigin(origin, req) {
  try {
    const url = new URL(origin);
    // Proxies podem remover a porta do Host (nginx $host); comparar o hostname
    // evita bloquear a própria origem quando o app roda em :8081, por exemplo.
    const forwarded = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    if (!forwarded) return false;
    if (url.host === forwarded) return true;
    return url.hostname === forwarded.split(':')[0];
  } catch {
    return false;
  }
}

function resolveConfig(overrides = {}) {
  const adminPassword = overrides.adminPassword ?? process.env.ADMIN_PASSWORD;
  const env = overrides.env ?? process.env;
  const ttlHours = Number(
    overrides.sessionTtlHours ?? env.SESSION_TTL_HOURS ?? 12
  );

  return {
    adminPassword,
    databasePath:
      overrides.databasePath ??
      (env.DATABASE_URL || 'file:/data/shotsy.db').replace('file:', ''),
    allowedOrigins: overrides.allowedOrigins ?? normalizeOrigins(env.ALLOWED_ORIGINS),
    localOnly: overrides.localOnly ?? env.MULTI_USER !== 'true',
    sessionTtlMs:
      overrides.sessionTtlMs ??
      Math.min(Math.max(Number.isFinite(ttlHours) ? ttlHours : 12, 1), 168) * 60 * 60 * 1000,
    trustProxy: overrides.trustProxy ?? parseTrustProxy(env.TRUST_PROXY),
    login: {
      windowMs: 15 * 60 * 1000,
      max: overrides.loginMax ?? 10,
    },
    api: {
      windowMs: 60 * 1000,
      max: overrides.apiMax ?? 120,
    },
    version: overrides.version ?? env.APP_VERSION ?? '1.11.3',
    isProduction: overrides.isProduction ?? env.NODE_ENV === 'production',
    logger: overrides.logger ?? console,
  };
}

function openDatabase(databasePath, logger) {
  if (databasePath === ':memory:') return new sqlite3(':memory:');
  const dir = path.dirname(databasePath);
  if (dir && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const db = new sqlite3(databasePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  logger.log(`✅ SQLite conectado: ${databasePath}`);
  return db;
}

function migrateAdminSchema(db) {
  // Sessões de versões antigas guardavam o token em texto puro. Como sessões
  // são descartáveis, o upgrade invalida todas e recria com hash.
  const sessionColumns = db.prepare('PRAGMA table_info(admin_sessions)').all();
  const hasTokenHash = sessionColumns.some((c) => c.name === 'token_hash');
  const hasLegacyToken = sessionColumns.some((c) => c.name === 'token');
  if (hasLegacyToken && !hasTokenHash) {
    db.exec('DROP TABLE admin_sessions');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      last_seen_at INTEGER,
      ip TEXT,
      user_agent TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS admin_login_tokens (
      token_hash TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at INTEGER NOT NULL,
      action TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      detail TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_admin_audit_at ON admin_audit_log(at);

    CREATE TABLE IF NOT EXISTS admin_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

function createApp(options = {}) {
  const config = resolveConfig(options);
  const logger = config.logger;

  if (!config.adminPassword) {
    throw new Error('ADMIN_PASSWORD não definida.');
  }
  if (config.adminPassword.length < 12) {
    logger.warn('⚠️  ADMIN_PASSWORD curta (mínimo recomendado: 12 caracteres).');
  }

  const db = options.db ?? openDatabase(config.databasePath, logger);
  migrateAdminSchema(db);

  const adminSalt = randomBytes(16);
  const adminHash = scryptSync(config.adminPassword, adminSalt, 64);

  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  // ---------------------------------------------------------------- logger
  app.use((req, res, next) => {
    req.id = randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  });

  // ---------------------------------------------------------------- helmet
  app.use(
    helmet({
      contentSecurityPolicy: false, // o app web é servido pelo nginx
      crossOriginEmbedderPolicy: false,
    })
  );

  // ------------------------------------------------------------------ CORS
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) return next(); // curl / app nativo

    const allowed = config.allowedOrigins.length
      ? config.allowedOrigins.includes(origin)
      : sameOrigin(origin, req);

    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    if (req.method === 'OPTIONS') {
      if (!allowed) return res.status(403).json({ error: 'Origem não permitida' });
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, x-admin-token, x-requested-with, x-client'
      );
      res.setHeader('Access-Control-Max-Age', '600');
      return res.status(204).end();
    }

    if (!allowed) return res.status(403).json({ error: 'Origem não permitida' });
    next();
  });

  app.use(express.json({ limit: '32kb' }));

  // ---------------------------------------------------------- cookie parser
  app.use((req, res, next) => {
    req.cookies = {};
    const header = req.headers.cookie;
    if (header) {
      for (const part of header.split(';')) {
        const [key, ...rest] = part.trim().split('=');
        if (key) req.cookies[key] = decodeURIComponent(rest.join('='));
      }
    }
    next();
  });

  // ------------------------------------------------------------- rate limit
  const apiLimiter = rateLimit({
    windowMs: config.api.windowMs,
    max: config.api.max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Muitas requisições, tente novamente em um minuto' },
  });
  const loginLimiter = rateLimit({
    windowMs: config.login.windowMs,
    max: config.login.max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Muitas tentativas de login. Aguarde alguns minutos.' },
  });

  app.use('/api/', apiLimiter);
  app.use('/admin/api/', apiLimiter);
  app.use('/admin/api/login', loginLimiter);

  // -------------------------------------------------------------- auditoria
  const auditStatement = db.prepare(
    'INSERT INTO admin_audit_log (at, action, ip, user_agent, detail) VALUES (?, ?, ?, ?, ?)'
  );
  function audit(req, action, detail) {
    try {
      auditStatement.run(
        nowMs(),
        action,
        req.ip || null,
        String(req.headers['user-agent'] || '').slice(0, 300) || null,
        detail ? String(detail).slice(0, 500) : null
      );
    } catch (error) {
      logger.warn('Falha ao gravar auditoria:', error.message);
    }
  }

  // ---------------------------------------------------------------- sessões
  const insertSession = db.prepare(
    `INSERT INTO admin_sessions (token_hash, created_at, expires_at, last_seen_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const findSession = db.prepare(
    'SELECT * FROM admin_sessions WHERE token_hash = ? AND expires_at > ?'
  );
  const touchSession = db.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE token_hash = ?');
  const deleteSession = db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?');
  const deleteExpiredSessions = db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?');
  const deleteOtherSessions = db.prepare(
    'DELETE FROM admin_sessions WHERE token_hash <> ?'
  );

  const readSetting = db.prepare('SELECT value FROM admin_settings WHERE key = ?');
  const upsertSetting = db.prepare(
    `INSERT INTO admin_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );

  function currentSessionTtlMs() {
    const stored = Number(readSetting.get('sessionTtlHours')?.value);
    const hours = Number.isFinite(stored) && stored >= 1 && stored <= 168 ? stored : config.sessionTtlMs / 3600000;
    return hours * 60 * 60 * 1000;
  }

  function createSession(req) {
    const token = randomBytes(32).toString('hex');
    const createdAt = nowMs();
    const expiresAt = createdAt + currentSessionTtlMs();
    insertSession.run(
      hashToken(token),
      createdAt,
      expiresAt,
      createdAt,
      req.ip || null,
      String(req.headers['user-agent'] || '').slice(0, 300) || null
    );
    return { token, expiresAt };
  }

  function verifyAdminPassword(candidate) {
    if (typeof candidate !== 'string' || !candidate || candidate.length > 200) return false;
    const hash = scryptSync(candidate, adminSalt, 64);
    return hash.length === adminHash.length && timingSafeEqual(hash, adminHash);
  }

  function readSession(req) {
    const headerToken = req.get('x-admin-token');
    const cookieToken = req.cookies?.[COOKIE_NAME];
    const token = headerToken || cookieToken;
    if (!token || typeof token !== 'string' || token.length !== 64) return null;

    const session = findSession.get(hashToken(token), nowMs());
    if (!session) return null;

    // CSRF: cookie é enviado automaticamente pelo navegador; exigimos um
    // cabeçalho que um site de terceiros não consegue enviar sem CORS.
    if (!headerToken && !SAFE_METHODS.has(req.method)) {
      if (req.get(CSRF_HEADER) !== CSRF_VALUE) return null;
    }

    touchSession.run(nowMs(), session.token_hash);
    return { ...session, viaHeader: !!headerToken };
  }

  function adminAuth(req, res, next) {
    const session = readSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Não autorizado' });
    }
    req.adminSession = session;
    next();
  }

  function setSessionCookie(res, req, token, expiresAt) {
    // `secure` só quando a conexão é HTTPS. Fixar `secure: true` em produção
    // fazia o navegador descartar o cookie em acessos HTTP (o login não colava).
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: !!isHttps,
      sameSite: 'lax',
      expires: new Date(expiresAt),
      path: '/',
    });
  }

  // ------------------------------------------------------------- health
  app.get('/api/health', (req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({
        status: 'healthy',
        timestamp: nowMs(),
        version: config.version,
        mode: config.localOnly ? 'local-first' : 'multi-user',
      });
    } catch (error) {
      logger.error('Health check falhou:', error.message);
      res.status(503).json({ status: 'unhealthy' });
    }
  });

  // Dados de sistema só para o admin autenticado.
  app.get('/api/metrics', adminAuth, (req, res) => {
    res.json({
      users: { available: false, reason: 'Dados ficam no dispositivo (modo local-first)' },
      injections: { available: false, reason: 'Dados ficam no dispositivo (modo local-first)' },
      side_effects: { available: false, reason: 'Dados ficam no dispositivo (modo local-first)' },
      system: systemSnapshot(),
    });
  });

  function systemSnapshot() {
    return {
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      db_size: config.databasePath === ':memory:' ? 0 : safeStat(config.databasePath),
      mode: config.localOnly ? 'local-first' : 'multi-user',
      sessions: db.prepare('SELECT COUNT(*) AS n FROM admin_sessions WHERE expires_at > ?').get(nowMs()).n,
    };
  }

  function safeStat(file) {
    try {
      return fs.statSync(file).size;
    } catch {
      return 0;
    }
  }

  // ---------------------------------------------------------------- login
  const consumeLoginToken = db.prepare(
    'SELECT * FROM admin_login_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?'
  );
  const markLoginTokenUsed = db.prepare('UPDATE admin_login_tokens SET used_at = ? WHERE token_hash = ?');

  app.post('/admin/api/login', (req, res) => {
    const body = req.body || {};
    const password = body.password;
    const oneTimeToken = body.token;

    if (password !== undefined) {
      if (typeof password !== 'string' || !password) {
        return res.status(400).json({ error: 'Senha obrigatória' });
      }
      if (!verifyAdminPassword(password)) {
        audit(req, 'login_failed', 'senha incorreta');
        return res.status(401).json({ error: 'Senha incorreta' });
      }
    } else if (oneTimeToken !== undefined) {
      if (typeof oneTimeToken !== 'string' || oneTimeToken.length < 16) {
        return res.status(400).json({ error: 'Token inválido' });
      }
      const row = consumeLoginToken.get(hashToken(oneTimeToken), nowMs());
      if (!row) {
        audit(req, 'login_token_failed', 'token inválido ou expirado');
        return res.status(401).json({ error: 'Link inválido ou expirado' });
      }
      markLoginTokenUsed.run(nowMs(), row.token_hash);
    } else {
      return res.status(400).json({ error: 'Informe a senha' });
    }

    deleteExpiredSessions.run(nowMs());
    const { token, expiresAt } = createSession(req);
    setSessionCookie(res, req, token, expiresAt);
    audit(req, 'login_success', null);

    // O token só vai no corpo para clientes nativos (que não usam cookie).
    const wantsToken = req.get('x-client') === 'native';
    return res.json(wantsToken ? { success: true, token, expiresAt } : { success: true, expiresAt });
  });

  app.post('/admin/api/logout', (req, res) => {
    const token = req.cookies?.[COOKIE_NAME] || req.get('x-admin-token');
    if (token) {
      if (token === req.cookies?.[COOKIE_NAME] && req.get(CSRF_HEADER) !== CSRF_VALUE) {
        return res.status(403).json({ error: 'Requisição bloqueada (CSRF)' });
      }
      deleteSession.run(hashToken(token));
    }
    res.clearCookie(COOKIE_NAME, { path: '/' });
    audit(req, 'logout', null);
    res.json({ success: true });
  });

  app.get('/admin/api/me', adminAuth, (req, res) => {
    res.json({
      authenticated: true,
      expiresAt: req.adminSession.expires_at,
      lastSeenAt: req.adminSession.last_seen_at,
    });
  });

  // ------------------------------------------------------------- dashboard
  app.get('/admin/api/stats', adminAuth, (req, res) => {
    res.json({
      available: !config.localOnly,
      reason: config.localOnly
        ? 'O app salva os dados no próprio dispositivo (local-first). Sem sincronização, o servidor não tem métricas de usuários.'
        : null,
      users: null,
      engagement: null,
      injections: null,
      revenue: null,
      system: systemSnapshot(),
    });
  });

  app.get('/admin/api/users', adminAuth, (req, res) => {
    res.json({
      available: false,
      reason: 'Modo local-first: não há cadastro de usuários no servidor.',
      users: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });

  app.get('/admin/api/exports', adminAuth, (req, res) => {
    res.json({
      available: false,
      reason: 'Modo local-first: o backup é exportado pelo próprio app (Ajustes → Backup).',
      exports: [],
    });
  });

  // ------------------------------------------------------- sessões do admin
  app.get('/admin/api/sessions', adminAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT token_hash, created_at, expires_at, last_seen_at, ip, user_agent
         FROM admin_sessions WHERE expires_at > ? ORDER BY created_at DESC LIMIT 100`
      )
      .all(nowMs());
    res.json({
      sessions: rows.map((row) => ({
        id: row.token_hash.slice(0, 12),
        current: row.token_hash === req.adminSession.token_hash,
        created_at: row.created_at,
        expires_at: row.expires_at,
        last_seen_at: row.last_seen_at,
        ip: row.ip,
        user_agent: row.user_agent,
      })),
    });
  });

  app.post('/admin/api/sessions/revoke-others', adminAuth, (req, res) => {
    const result = deleteOtherSessions.run(req.adminSession.token_hash);
    audit(req, 'sessions_revoked', `outras sessões: ${result.changes}`);
    res.json({ success: true, revoked: result.changes });
  });

  app.post('/admin/api/sessions/prune', adminAuth, (req, res) => {
    const result = deleteExpiredSessions.run(nowMs());
    db.prepare('DELETE FROM admin_audit_log WHERE at < ?').run(nowMs() - 180 * 24 * 60 * 60 * 1000);
    audit(req, 'sessions_pruned', `expiradas: ${result.changes}`);
    res.json({ success: true, pruned: result.changes });
  });

  // ------------------------------------------------------------- auditoria
  app.get('/admin/api/audit', adminAuth, (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const rows = db
      .prepare(
        'SELECT id, at, action, ip, user_agent, detail FROM admin_audit_log ORDER BY at DESC LIMIT ?'
      )
      .all(limit);
    res.json({ entries: rows });
  });

  // ----------------------------------------------------------- configurações
  app.get('/admin/api/settings', adminAuth, (req, res) => {
    const ttl = currentSessionTtlMs() / 3600000;
    res.json({
      sessionTtlHours: ttl,
      server: {
        version: config.version,
        mode: config.localOnly ? 'local-first' : 'multi-user',
        allowedOrigins: config.allowedOrigins,
        sessionTtlHoursEnv: config.sessionTtlMs / 3600000,
      },
    });
  });

  app.put('/admin/api/settings', adminAuth, (req, res) => {
    const ttl = Number(req.body?.sessionTtlHours);
    if (!Number.isFinite(ttl) || ttl < 1 || ttl > 168) {
      return res.status(400).json({ error: 'sessionTtlHours deve estar entre 1 e 168' });
    }
    upsertSetting.run('sessionTtlHours', String(Math.round(ttl)), nowMs());
    audit(req, 'settings_updated', `sessionTtlHours=${Math.round(ttl)}`);
    res.json({ success: true, sessionTtlHours: Math.round(ttl) });
  });

  // ------------------------------------------------------------------ erros
  app.use((req, res) => {
    res.status(404).json({ error: 'Rota não encontrada' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'JSON inválido' });
    }
    if (error?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Corpo da requisição muito grande' });
    }
    logger.error(`[${req.id}] erro não tratado:`, error?.message || error);
    res.status(500).json({ error: 'Erro interno' });
  });

  return { app, db, config };
}

function start() {
  const { app, db, config } = createApp();
  const port = Number(process.env.PORT) || 3000;

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`🚀 API rodando na porta ${port}`);
    console.log(`   Health: http://localhost:${port}/api/health`);
    console.log(`   Admin:  http://localhost:${port}/admin/api/`);
    console.log(`   Modo:   ${config.localOnly ? 'local-first (dados no dispositivo)' : 'multi-user'}`);
  });

  const shutdown = (signal) => {
    console.log(`🛑 ${signal}: encerrando...`);
    server.close(() => {
      try {
        db.close();
      } catch {
        // já fechado
      }
      process.exit(0);
    });
    // Não deixa o container pendurado para sempre.
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  try {
    start();
  } catch (error) {
    console.error('❌ Falha ao iniciar a API:', error.message);
    process.exit(1);
  }
}

module.exports = { createApp, hashToken };
