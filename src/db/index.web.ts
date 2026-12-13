/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Implementação web do banco de dados (SQLite via sql.js carregado do CDN).
 * O Metro resolve este arquivo (index.web.ts) quando a plataforma é "web",
 * substituindo o index.ts nativo (expo-sqlite não suporta navegador).
 */
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import { migrations } from './migrations';
import { seedDefaultMedications } from './seed';
import { defaultSettingsRows } from './defaults';

const SQLJS_VERSION = '1.13.0';
const SQLJS_BASE = `https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQLJS_VERSION}`;
const STORAGE_KEY = 'shotsy-web-db';

let realDb: any = null;
let sqliteDb: any = null;

// Proxy: os hooks importam `db` no topo do módulo, antes do initDatabase().
// As queries só rodam depois do layout ficar pronto, então o proxy repassa
// para a instância real já inicializada.
const dbProxy = new Proxy({} as any, {
  get(_target, prop) {
    if (!realDb) {
      throw new Error('[web] Banco de dados ainda não inicializado. Aguarde initDatabase().');
    }
    const value = realDb[prop as any];
    return typeof value === 'function' ? value.bind(realDb) : value;
  },
});

export const db = dbProxy;

export * from './schema';

// ---------------------------------------------------------------------------
// Adapter: expõe a interface better-sqlite3 sobre o sql.js (síncrono)
// ---------------------------------------------------------------------------
class SqlJsStatement {
  constructor(private readonly client: any, private readonly sqlText: string) {}

  private exec(params: any[]) {
    const stmt = this.client.prepare(this.sqlText);
    if (params.length) stmt.bind(params);
    return stmt;
  }

  all(...params: any[]): any[] {
    const stmt = this.exec(params);
    try {
      const rows: any[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  get(...params: any[]): any {
    const stmt = this.exec(params);
    try {
      if (stmt.step()) return stmt.getAsObject();
      return undefined;
    } finally {
      stmt.free();
    }
  }

  run(...params: any[]): { changes: number; lastInsertRowid: number } {
    const stmt = this.exec(params);
    try {
      stmt.step();
      let lastInsertRowid = 0;
      try {
        const res = this.client.exec('SELECT last_insert_rowid() AS id');
        lastInsertRowid = res?.[0]?.values?.[0]?.[0] ?? 0;
      } catch {
        // ignora
      }
      return { changes: this.client.getRowsModified(), lastInsertRowid };
    } finally {
      stmt.free();
    }
  }

  // Drizzle usa .raw() quando há campos mapeados (linhas como arrays)
  raw() {
    const client = this.client;
    const sqlText = this.sqlText;
    const toArray = (params: any[]): any[] => {
      const stmt = client.prepare(sqlText);
      if (params.length) stmt.bind(params);
      try {
        const names: string[] = stmt.getColumnNames();
        const rows: any[] = [];
        while (stmt.step()) {
          const obj = stmt.getAsObject();
          rows.push(names.map((n) => obj[n]));
        }
        return rows;
      } finally {
        stmt.free();
      }
    };
    const toArrayRow = (params: any[]): any => {
      const rows = toArray(params);
      return rows.length ? rows[0] : undefined;
    };
    return {
      all: (...params: any[]) => toArray(params),
      get: (...params: any[]) => toArrayRow(params),
      run: (...params: any[]) => {
        const stmt = client.prepare(sqlText);
        if (params.length) stmt.bind(params);
        try {
          stmt.step();
          return { changes: client.getRowsModified(), lastInsertRowid: 0 };
        } finally {
          stmt.free();
        }
      },
    };
  }
}

class SqlJsClient {
  constructor(public readonly sqlJs: any) {}

  prepare(sqlText: string) {
    return new SqlJsStatement(this.sqlJs, sqlText);
  }

  exec(sqlText: string) {
    return this.sqlJs.exec(sqlText);
  }

  getRowsModified() {
    return this.sqlJs.getRowsModified();
  }

  transaction(fn: any) {
    const client = this.sqlJs;
    const runTx = (...args: any[]) => {
      client.exec('BEGIN');
      try {
        const result = fn(...args);
        client.exec('COMMIT');
        return result;
      } catch (error) {
        try {
          client.exec('ROLLBACK');
        } catch {
          // ignora
        }
        throw error;
      }
    };
    return { deferred: runTx, immediate: runTx, exclusive: runTx };
  }
}

// ---------------------------------------------------------------------------
// Persistência (localStorage) para os dados não se perderem ao recarregar
// ---------------------------------------------------------------------------
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, Array.from(slice) as any);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function saveToLocalStorage() {
  if (!sqliteDb) return;
  try {
    const data = toBase64(sqliteDb.export());
    if (data.length < 4_500_000) {
      localStorage.setItem(STORAGE_KEY, data);
    }
  } catch (e) {
    console.warn('[web] Falha ao salvar banco:', e);
  }
}

function loadFromLocalStorage(SQL: any): any | null {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return null;
    const dbInstance = new SQL.Database(fromBase64(data));
    const check = dbInstance.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='medications'"
    );
    if (check.length && check[0].values.length) return dbInstance;
    dbInstance.close();
    return null;
  } catch {
    return null;
  }
}

function startPersistence() {
  if (typeof window === 'undefined') return;
  const persist = () => saveToLocalStorage();
  window.addEventListener('beforeunload', persist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
  });
  setInterval(persist, 15000);
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as any).initSqlJs) return resolve();
    const existing = document.querySelector(`script[data-sqljs]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Falha ao carregar sql.js')));
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.setAttribute('data-sqljs', 'true');
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Falha ao carregar ${src}`));
    document.head.appendChild(script);
  });
}

export async function initDatabase(): Promise<void> {
  if (realDb) return;

  await loadScript(`${SQLJS_BASE}/sql-wasm.js`);
  const initSqlJs = (window as any).initSqlJs;
  if (typeof initSqlJs !== 'function') {
    throw new Error('sql.js não carregou corretamente (window.initSqlJs ausente)');
  }

  const SQL = await initSqlJs({
    locateFile: (file: string) => `${SQLJS_BASE}/${file}`,
  });

  sqliteDb = loadFromLocalStorage(SQL) || new SQL.Database();

  try {
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
  } catch {
    // ignora
  }

  // Cria as tabelas se não existirem (idempotente)
  for (const migration of migrations) {
    sqliteDb.exec(migration);
  }

  const client = new SqlJsClient(sqliteDb);
  realDb = drizzle(client as any, { schema });

  seedDefaultMedications(realDb);
  saveToLocalStorage();
  startPersistence();

  console.log('✅ Web database initialized (sql.js)');
}

export function runMigrations() {
  if (!sqliteDb) {
    throw new Error('[web] runMigrations chamado antes do initDatabase()');
  }
  for (const migration of migrations) {
    sqliteDb.exec(migration);
  }
  seedDefaultMedications(realDb);
  saveToLocalStorage();
}

/** Apaga todos os dados do usuário e recria o catálogo/configurações padrão. */
export function resetDatabase(): Promise<void> {
  if (!sqliteDb) {
    return Promise.reject(new Error('[web] resetDatabase chamado antes do initDatabase()'));
  }
  sqliteDb.exec('PRAGMA foreign_keys = OFF;');
  sqliteDb.exec('BEGIN');
  try {
    for (const table of [
      'reminders',
      'side_effects',
      'injections',
      'user_medications',
      'weight_entries',
      'exports',
      'settings',
      'medications',
    ]) {
      sqliteDb.exec(`DELETE FROM ${table};`);
    }
    const stmt = sqliteDb.prepare('INSERT INTO settings (key, value, type, updated_at) VALUES (?, ?, ?, ?)');
    for (const row of defaultSettingsRows()) {
      stmt.run([row.key, row.value, row.type, Date.now()]);
    }
    stmt.free();
    sqliteDb.exec('COMMIT');
  } catch (error) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {
      // ignora
    }
    throw error;
  }
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  seedDefaultMedications(realDb);
  saveToLocalStorage();
  return Promise.resolve();
}
