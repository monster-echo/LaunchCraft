import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export type SqlParam = string | number | bigint | boolean | null | Uint8Array | undefined;

export interface SqlStatement {
  sql: string;
  params?: SqlParam[];
}

export interface SqlRunResult<T = Record<string, unknown>> {
  results: T[];
  success?: boolean;
  meta: {
    changes?: number;
    last_row_id?: number;
  };
}

export interface DatabaseClient {
  readonly mode: 'worker' | 'sqlite';
  queryFirst<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  queryAll<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  run<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<SqlRunResult<T>>;
  batch<T = Record<string, unknown>>(statements: SqlStatement[]): Promise<SqlRunResult<T>[]>;
  close(): void;
}

function normalizeSqlParams(params?: SqlParam[]): Array<null | number | bigint | string | NodeJS.ArrayBufferView> {
  if (!Array.isArray(params)) return [];
  return params.map((p): SQLInputValue => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

function defaultMigrationDir(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(__dirname, '..', '..', 'migrations');
}

function listDefaultMigrationPaths(): string[] {
  const dir = defaultMigrationDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => path.join(dir, f));
}

export class WorkerD1Client implements DatabaseClient {
  readonly mode = 'worker' as const;
  private readonly rpcUrl: string;
  private readonly secret: string;
  private readonly fetcher: typeof fetch;

  constructor(proxyUrl: string, proxySecret: string, fetcher: typeof fetch = fetch) {
    this.rpcUrl = `${proxyUrl.replace(/\/+$/, '')}/rpc`;
    this.secret = proxySecret;
    this.fetcher = fetcher;
  }

  private async postRpc<T>(payload: Record<string, unknown>): Promise<T> {
    const resp = await this.fetcher(this.rpcUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    } & T;
    if (!resp.ok || json.ok === false) {
      throw new Error(json.error || `D1 proxy RPC failed with HTTP ${resp.status}`);
    }
    return json;
  }

  async queryFirst<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null> {
    const data = await this.postRpc<{ row?: T | null }>({
      action: 'first',
      sql,
      params: normalizeSqlParams(params),
    });
    return data.row ?? null;
  }

  async queryAll<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]> {
    const data = await this.postRpc<{ results?: T[] }>({
      action: 'all',
      sql,
      params: normalizeSqlParams(params),
    });
    return Array.isArray(data.results) ? data.results : [];
  }

  async run<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<SqlRunResult<T>> {
    const data = await this.postRpc<{ results?: T[]; meta?: SqlRunResult<T>['meta'] }>({
      action: 'run',
      sql,
      params: normalizeSqlParams(params),
    });
    return {
      results: Array.isArray(data.results) ? data.results : [],
      success: true,
      meta: data.meta || {},
    };
  }

  async batch<T = Record<string, unknown>>(statements: SqlStatement[]): Promise<SqlRunResult<T>[]> {
    if (statements.length === 0) return [];
    const data = await this.postRpc<{ results?: SqlRunResult<T>[] }>({
      action: 'batch',
      statements: statements.map((s) => ({
        sql: s.sql,
        params: normalizeSqlParams(s.params),
      })),
    });
    return Array.isArray(data.results) ? data.results : [];
  }

  close(): void {
    // Stateless HTTP client
  }
}

export class LocalSqliteD1Client implements DatabaseClient {
  readonly mode = 'sqlite' as const;
  private readonly db: DatabaseSync;

  constructor(sqlitePath = ':memory:', migrationSqlPath?: string) {
    if (sqlitePath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(sqlitePath)), { recursive: true });
    }
    this.db = new DatabaseSync(sqlitePath, { timeout: 5000 });
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (sqlitePath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    const migrationFiles = migrationSqlPath ? [migrationSqlPath] : listDefaultMigrationPaths();
    for (const file of migrationFiles) {
      const migrationSql = fs.readFileSync(file, 'utf-8');
      try {
        this.db.exec(migrationSql);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/duplicate column name/i.test(msg)) {
          throw err;
        }
      }
    }
    // Re-assert foreign keys after executing migrations
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  async queryFirst<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...normalizeSqlParams(params)) as T | undefined;
    return row ? ({ ...row } as T) : null;
  }

  async queryAll<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...normalizeSqlParams(params)) as T[];
    return rows.map((r) => ({ ...r } as T));
  }

  async run<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<SqlRunResult<T>> {
    const bound = normalizeSqlParams(params);
    const stmt = this.db.prepare(sql);
    if (/\bRETURNING\b/i.test(sql)) {
      const rows = (stmt.all(...bound) as T[]).map((r) => ({ ...r } as T));
      return {
        results: rows,
        success: true,
        meta: { changes: rows.length },
      };
    }
    const info = stmt.run(...bound);
    return {
      results: [],
      success: true,
      meta: {
        changes: Number(info.changes ?? 0),
        last_row_id: Number(info.lastInsertRowid ?? 0),
      },
    };
  }

  async batch<T = Record<string, unknown>>(statements: SqlStatement[]): Promise<SqlRunResult<T>[]> {
    if (statements.length === 0) return [];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const results: SqlRunResult<T>[] = [];
      for (const item of statements) {
        const bound = normalizeSqlParams(item.params);
        const stmt = this.db.prepare(item.sql);
        if (/\bRETURNING\b/i.test(item.sql) || /^\s*(SELECT|PRAGMA)\b/i.test(item.sql)) {
          const rows = (stmt.all(...bound) as T[]).map((r) => ({ ...r } as T));
          results.push({
            results: rows,
            success: true,
            meta: { changes: rows.length },
          });
        } else {
          const info = stmt.run(...bound);
          results.push({
            results: [],
            success: true,
            meta: {
              changes: Number(info.changes ?? 0),
              last_row_id: Number(info.lastInsertRowid ?? 0),
            },
          });
        }
      }
      this.db.exec('COMMIT');
      return results;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure if transaction was already rolled back by SQLite
      }
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }
}

export function createDatabaseClient(options?: {
  proxyUrl?: string;
  proxySecret?: string;
  sqlitePath?: string;
  migrationSqlPath?: string;
}): DatabaseClient {
  const proxyUrl = (options?.proxyUrl ?? process.env.D1_PROXY_URL ?? '').trim();
  const proxySecret = (options?.proxySecret ?? process.env.D1_PROXY_SECRET ?? '').trim();
  if (proxyUrl && proxySecret) {
    return new WorkerD1Client(proxyUrl, proxySecret);
  }
  const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(process.cwd(), 'data');
  const sqlitePath = options?.sqlitePath ?? path.resolve(dataDir, 'launchcraft.sqlite');
  return new LocalSqliteD1Client(sqlitePath, options?.migrationSqlPath);
}
