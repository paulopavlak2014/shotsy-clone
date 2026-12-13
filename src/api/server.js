const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { randomBytes, scryptSync, timingSafeEqual } = require('crypto');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('better-sqlite3');

const app = express();
// Há exatamente um proxy à frente (nginx do container). Sem isso o
// express-rate-limit não identifica o IP real e registra ValidationError.
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const DB_PATH = process.env.DATABASE_URL?.replace('file:', '') || '/data/shotsy.db';

// Modo local-first: os dados de tratamento ficam no dispositivo do usuário.
// O servidor não tem como métricas de usuários, então ele informa isso em vez
// de devolver zeros que pareceriam dados reais.
const LOCAL_ONLY = process.env.MULTI_USER !== 'true';

if (!ADMIN_PASSWORD) {
  console.error('❌ Defina ADMIN_PASSWORD antes de iniciar o servidor.');
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 12) {
  console.warn('⚠️  ADMIN_PASSWORD curta (mínimo recomendado: 12 caracteres).');
}

// Middleware
app.use(
  helmet({
    contentSecurityPolicy: false, // o Expo define a CSP do app
    crossOriginEmbedderPolicy: false,
  })
);

// CORS restrito: sem ALLOWED_ORIGINS só aceita a própria origem.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true); // curl / app nativo
      if (!allowedOrigins.length) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Origem não permitida pelo CORS'));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: { error: 'Muitas requisições, tente novamente em um minuto' },
  standardHeaders: true,
  legacyHeaders: false,
});

const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: 'Muitas tentativas de acesso ao admin' },
});

app.use('/api/', apiLimiter);
app.use('/admin/api/', adminLimiter);

// Database connection
let db;
try {
  db = new sqlite3(DB_PATH);
  db.pragma('journal_mode = WAL');
  console.log(`✅ Connected to SQLite: ${DB_PATH}`);
} catch (e) {
  console.error('❌ Database connection failed:', e.message);
  process.exit(1);
}

// Initialize admin tables
function initAdminTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      permissions TEXT NOT NULL DEFAULT 'read',
      created_at INTEGER NOT NULL,
      last_used_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);
  `);
}
initAdminTables();

// ---------------------------------------------------------------------------
// Senha do administrador
// scrypt com salt aleatório (guardado só em memória, por processo) em vez de
// SHA-256 com segredo fixo — e comparação em tempo constante.
// ---------------------------------------------------------------------------
const ADMIN_SALT = randomBytes(16);
const ADMIN_HASH = scryptSync(ADMIN_PASSWORD, ADMIN_SALT, 64);

function verifyAdminPassword(candidate) {
  if (typeof candidate !== 'string' || !candidate) return false;
  const hash = scryptSync(candidate, ADMIN_SALT, 64);
  return hash.length === ADMIN_HASH.length && timingSafeEqual(hash, ADMIN_HASH);
}

function generateToken() {
  return randomBytes(32).toString('hex');
}

function verifyAdminToken(token) {
  if (!token) return false;
  const session = db
    .prepare('SELECT * FROM admin_sessions WHERE token = ? AND expires_at > ?')
    .get(token, Date.now());
  return !!session;
}

function adminAuth(req, res, next) {
  const token = req.cookies?.admin_token || req.headers['x-admin-token'];
  if (!verifyAdminToken(token)) {
    return res.status(401).json({ error: 'Não autorizado' });
  }
  next();
}

// Cookie parser (mínimo, sem dependência extra)
app.use((req, res, next) => {
  req.cookies = {};
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    cookieHeader.split(';').forEach((c) => {
      const [k, ...rest] = c.trim().split('=');
      req.cookies[k] = rest.join('=');
    });
  }
  next();
});

// ===== HEALTH CHECK =====
app.get('/api/health', (req, res) => {
  try {
    db.prepare('SELECT 1').get();
    res.json({
      status: 'healthy',
      timestamp: Date.now(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      version: '1.0.0',
      mode: LOCAL_ONLY ? 'local-first' : 'multi-user',
    });
  } catch (e) {
    res.status(503).json({ status: 'unhealthy', error: e.message });
  }
});

/** Dados reais de sistema, independentes de dados de usuário. */
function systemSnapshot() {
  return {
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    db_size: fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0,
    mode: LOCAL_ONLY ? 'local-first' : 'multi-user',
  };
}

// ===== METRICS =====
app.get('/api/metrics', (req, res) => {
  try {
    res.json({
      // Em modo local-first não há como ler os tratamentos dos usuários.
      users: { available: false, reason: LOCAL_ONLY ? 'Dados ficam no dispositivo (modo local)' : null },
      injections: { available: false, reason: LOCAL_ONLY ? 'Dados ficam no dispositivo (modo local)' : null },
      side_effects: { available: false, reason: LOCAL_ONLY ? 'Dados ficam no dispositivo (modo local)' : null },
      system: systemSnapshot(),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===== ADMIN LOGIN =====
app.post('/admin/api/login', (req, res) => {
  const { password } = req.body || {};
  if (!password) {
    return res.status(400).json({ error: 'Senha obrigatória' });
  }

  if (verifyAdminPassword(password)) {
    const token = generateToken();
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000; // 24h

    db.prepare('INSERT INTO admin_sessions (token, created_at, expires_at) VALUES (?, ?, ?)').run(
      token,
      Date.now(),
      expiresAt
    );

    res.cookie('admin_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
      path: '/',
    });

    return res.json({ success: true, token });
  }

  res.status(401).json({ error: 'Senha incorreta' });
});

app.post('/admin/api/logout', (req, res) => {
  const token = req.cookies?.admin_token;
  if (token) {
    db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
  }
  res.clearCookie('admin_token', { path: '/' });
  res.json({ success: true });
});

app.get('/admin/api/me', adminAuth, (req, res) => {
  res.json({ authenticated: true });
});

// ===== ADMIN DASHBOARD DATA =====
app.get('/admin/api/stats', adminAuth, (req, res) => {
  try {
    res.json({
      available: !LOCAL_ONLY,
      reason: LOCAL_ONLY
        ? 'O app salva os dados no próprio dispositivo (local-first). Sem sincronização na nuvem, o servidor não tem métricas de usuários.'
        : null,
      users: null,
      engagement: null,
      injections: null,
      revenue: null,
      system: systemSnapshot(),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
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

// ===== START SERVER =====
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 API server running on port ${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/api/health`);
  console.log(`   Admin API: http://localhost:${PORT}/admin/api/`);
  console.log(`   Modo: ${LOCAL_ONLY ? 'local-first (sem métricas de usuários)' : 'multi-user'}`);
});

process.on('SIGTERM', () => {
  console.log('🛑 Shutting down...');
  db.close();
  process.exit(0);
});