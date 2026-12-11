const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createHash, randomBytes } = require('crypto');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-me-in-production';
const JWT_SECRET = process.env.JWT_SECRET || 'generate-strong-secret';
const DB_PATH = process.env.DATABASE_URL?.replace('file:', '') || '/data/shotsy.db';

// Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Expo handles CSP
  crossOriginEmbedderPolicy: false,
}));
app.use(cors());
app.use(express.json({ limit: '10mb' }));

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

// Auth helpers
function hashPassword(password) {
  return createHash('sha256').update(password + JWT_SECRET).digest('hex');
}

function generateToken() {
  return randomBytes(32).toString('hex');
}

function verifyAdminToken(token) {
  if (!token) return false;
  const session = db.prepare('SELECT * FROM admin_sessions WHERE token = ? AND expires_at > ?')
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

// Cookie parser
app.use((req, res, next) => {
  req.cookies = {};
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    cookieHeader.split(';').forEach(c => {
      const [k, v] = c.trim().split('=');
      req.cookies[k] = v;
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
    });
  } catch (e) {
    res.status(503).json({ status: 'unhealthy', error: e.message });
  }
});

// ===== METRICS =====
app.get('/api/metrics', (req, res) => {
  try {
    // These would come from your actual user data in multi-user mode
    // For now, return mock structure
    const metrics = {
      users: {
        total: 0,
        active_24h: 0,
        active_7d: 0,
        active_30d: 0,
      },
      injections: {
        total: 0,
        last_24h: 0,
        last_7d: 0,
        adherence_rate: 0,
      },
      side_effects: {
        total_reports: 0,
        most_common: [],
      },
      system: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        db_size: fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0,
      },
    };
    res.json(metrics);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===== ADMIN LOGIN =====
app.post('/admin/api/login', (req, res) => {
  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ error: 'Senha obrigatória' });
  }

  if (hashPassword(password) === hashPassword(ADMIN_PASSWORD)) {
    const token = generateToken();
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000; // 24h

    db.prepare('INSERT INTO admin_sessions (token, created_at, expires_at) VALUES (?, ?, ?)')
      .run(token, Date.now(), expiresAt);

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
    // In multi-user mode, query PostgreSQL
    // For now, return structure
    res.json({
      users: { total: 0, new_this_week: 0 },
      engagement: { dau: 0, mau: 0, retention_d1: 0, retention_d7: 0 },
      injections: { total: 0, avg_per_user: 0, adherence: 0 },
      revenue: { mrr: 0, arr: 0, churn: 0 },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/admin/api/users', adminAuth, (req, res) => {
  // Pagination, search, filters
  res.json({ users: [], total: 0, page: 1, pageSize: 20 });
});

app.get('/admin/api/exports', adminAuth, (req, res) => {
  // Generate CSV/JSON exports
  res.json({ exports: [] });
});

// ===== START SERVER =====
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 API server running on port ${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/api/health`);
  console.log(`   Admin API: http://localhost:${PORT}/admin/api/`);
});

process.on('SIGTERM', () => {
  console.log('🛑 Shutting down...');
  db.close();
  process.exit(0);
});