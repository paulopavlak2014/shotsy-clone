/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Implementação web do banco de dados (SQLite via sql.js servido pelo próprio app,
 * em `public/sqljs` — sem CDN externo).
 * O Metro resolve este arquivo (index.web.ts) quando a plataforma é "web",
 * substituindo o index.ts nativo (expo-sqlite não suporta navegador).
 */
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import { migrations } from './migrations';
import { seedDefaultMedications } from './seed';
import { defaultSettingsRows } from './defaults';

const SQLJS_VERSION = '1.13.0';
// Arquivos servidos pelo próprio app (public/sqljs). Antes vinham de um CDN
// externo: sem internet ou com CSP restritiva o banco não abria, e cada
// abertura fazia uma requisição a terceiros.
const SQLJS_BASE = '/sqljs';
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

  /**
   * Linhas como arrays posicionais.
   *
   * Importante: `getAsObject()` devolve um objeto keyed por nome de coluna e,
   * em qualquer JOIN, `user_medications.id` e `medications.id` colidem — o
   * segundo sobrescreve o primeiro e o app passava o id do catálogo no lugar do
   * id do tratamento (delete/update não achavam a linha). `step()` + `get()`
   * devolve os valores por índice, preservando nomes repetidos.
   */
  private rows(params: any[]): any[][] {
    const stmt = this.client.prepare(this.sqlText);
    try {
      if (params.length) stmt.bind(params);
      const out: any[][] = [];
      while (stmt.step()) out.push(stmt.get());
      return out;
    } finally {
      stmt.free();
    }
  }

  private row(params: any[]): any[] | undefined {
    const all = this.rows(params);
    return all.length ? all[0] : undefined;
  }

  all(...params: any[]): any[] {
    const stmt = this.exec(params);
    let names: string[];
    try {
      names = stmt.getColumnNames();
    } finally {
      stmt.free();
    }
    return this.rows(params).map((values) => {
      const obj: Record<string, any> = {};
      names.forEach((n, i) => {
        obj[n] = values[i];
      });
      return obj;
    });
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
      const changes = this.client.getRowsModified();
      return { changes, lastInsertRowid };
    } finally {
      stmt.free();
    }
  }

  // Drizzle usa .raw() quando há campos mapeados (linhas como arrays)
  raw() {
    const self = this;
    return {
      all: (...params: any[]) => self.rows(params),
      get: (...params: any[]) => self.row(params),
      run: (...params: any[]) => {
        const stmt = self.exec(params);
        try {
          stmt.step();
          return { changes: self.client.getRowsModified(), lastInsertRowid: 0 };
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

  // Cada aba mantém uma cópia em memória do banco. Sem isso, a aba A salvaria
  // por cima do que a aba B gravou e dados se perderiam silenciosamente.
  // Avisa UMA vez por sessão: reavisar a cada gravação da outra aba seria
  // insuportável (os dois lados salvam a cada 15 s).
  let warnedAboutOtherTab = false;
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue || warnedAboutOtherTab) return;
    warnedAboutOtherTab = true;
    const reload = window.confirm(
      'Outra aba do VITRACK alterou os dados.\n\n' +
        'Para evitar conflito, use uma aba por vez. Recarregar agora para ver a versão mais recente?\n\n' +
        '(Este aviso aparece uma única vez.)'
    );
    if (reload) window.location.reload();
  });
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

  await loadScript(`${SQLJS_BASE}/sql-wasm.js?v=${SQLJS_VERSION}`);
  const initSqlJs = (window as any).initSqlJs;
  if (typeof initSqlJs !== 'function') {
    throw new Error('sql.js não carregou corretamente (window.initSqlJs ausente)');
  }

  const SQL = await initSqlJs({
    locateFile: (file: string) => `${SQLJS_BASE}/${file}?v=${SQLJS_VERSION}`,
  });

  sqliteDb = loadFromLocalStorage(SQL) || new SQL.Database();

  try {
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
  } catch {
    // ignora
  }

  // Cria as tabelas se não existirem (idempotente)
  for (const migration of migrations) {
    try {
      sqliteDb.exec(migration);
    } catch (error) {
      // ALTER TABLE repetida em banco já migrado: ignora apenas esse caso
      if (!/duplicate column name/i.test(String((error as any)?.message ?? error))) throw error;
    }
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
    try {
      sqliteDb.exec(migration);
    } catch (error) {
      if (!/duplicate column name/i.test(String((error as any)?.message ?? error))) throw error;
    }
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
      'food_entries',
      'custom_foods',
      'saved_meals',
      'food_favorites',
      'food_portions',
      'vital_medications',
      'achievements',
      'reminders',
      'side_effects',
      'injections',
      'vital_signs',
      'body_measurements',
      'progress_photos',
      'daily_logs',
      'inventory_items',
      'treatment_phase_history',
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
