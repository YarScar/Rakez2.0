import { AsyncLocalStorage } from "node:async_hooks";
import { MIGRATIONS } from "./migrations";
import { seedIfEmpty } from "./seed";

/**
 * Thin async wrapper over Postgres that keeps the call shape the services were written
 * against: db.prepare(sql).get/all/run(...params) and db.transaction(fn)().
 *
 * - Production: a `pg` Pool pointed at DATABASE_URL (Neon, Supabase, any Postgres).
 * - Local dev with no DATABASE_URL: an embedded Postgres (PGlite) stored in ./data/pglite.
 * - Tests: an in-memory PGlite per test.
 *
 * SQL is written with `?` placeholders; they are rewritten to $1, $2 ... here. Aliases written
 * in camelCase are quoted so Postgres does not fold them to lower case, and LIKE is ILIKE so
 * search stays case-insensitive like it was.
 */

export interface QueryResult {
  rows: Record<string, unknown>[];
  rowCount: number;
}

export interface Driver {
  query(sql: string, params: unknown[]): Promise<QueryResult>;
  exec(sql: string): Promise<void>;
  /** Run fn on one dedicated connection inside BEGIN/COMMIT. */
  withConnection<T>(fn: (conn: Driver) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface RunInfo {
  changes: number;
  lastInsertRowid: number;
}

export function translate(sql: string): { text: string; isInsert: boolean; hasReturning: boolean } {
  let out = "";
  let n = 0;
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    if (ch === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j += 1;
      }
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (ch === "?") {
      n += 1;
      out += `$${n}`;
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  out = out
    .replace(/\b(\w+)\s+COLLATE\s+NOCASE\b/gi, "lower($1)")
    .replace(/\bNOT\s+LIKE\b/gi, "NOT ILIKE")
    .replace(/\bLIKE\b/g, "ILIKE")
    .replace(/\bAS\s+([A-Za-z_][A-Za-z0-9_]*)/g, (m, id: string) => (/[a-z]/.test(id) && /[A-Z]/.test(id) ? `AS "${id}"` : m));
  const isInsert = /^\s*INSERT\b/i.test(out);
  const hasReturning = /\bRETURNING\b/i.test(out);
  if (isInsert && !hasReturning) out = `${out.trimEnd().replace(/;$/, "")} RETURNING *`;
  return { text: out, isInsert, hasReturning };
}

export class Statement {
  constructor(
    private readonly db: Db,
    private readonly sql: string,
  ) {}

  async get(...params: unknown[]): Promise<unknown> {
    const { rows } = await this.db.raw(this.sql, params);
    return rows[0];
  }

  async all(...params: unknown[]): Promise<unknown[]> {
    const { rows } = await this.db.raw(this.sql, params);
    return rows;
  }

  async run(...params: unknown[]): Promise<RunInfo> {
    const { text, isInsert } = translate(this.sql);
    const res = await this.db.driver_query(text, params);
    const first = res.rows[0];
    const id = isInsert && first && typeof first.id === "number" ? first.id : 0;
    return { changes: res.rowCount, lastInsertRowid: id };
  }
}

export class Db {
  private readonly tx = new AsyncLocalStorage<Driver>();

  constructor(private readonly driver: Driver) {}

  private current(): Driver {
    return this.tx.getStore() ?? this.driver;
  }

  /** @internal */
  async driver_query(text: string, params: unknown[]): Promise<QueryResult> {
    return this.current().query(text, params);
  }

  /** @internal Reads (SELECT or INSERT ... RETURNING) with translation. */
  async raw(sql: string, params: unknown[]): Promise<QueryResult> {
    const { text } = translate(sql);
    return this.current().query(text, params);
  }

  prepare(sql: string): Statement {
    return new Statement(this, sql);
  }

  async exec(sql: string): Promise<void> {
    await this.current().exec(sql);
  }

  /** Same shape as better-sqlite3: db.transaction(fn) returns a function that runs fn atomically. */
  transaction<T>(fn: () => Promise<T>): () => Promise<T> {
    return async () => {
      const outer = this.tx.getStore();
      if (outer) {
        const name = `sp_${Math.random().toString(36).slice(2, 10)}`;
        await outer.exec(`SAVEPOINT ${name}`);
        try {
          const r = await fn();
          await outer.exec(`RELEASE SAVEPOINT ${name}`);
          return r;
        } catch (e) {
          await outer.exec(`ROLLBACK TO SAVEPOINT ${name}`);
          throw e;
        }
      }
      return this.driver.withConnection((conn) => this.tx.run(conn, async () => {
        await conn.exec("BEGIN");
        try {
          const r = await fn();
          await conn.exec("COMMIT");
          return r;
        } catch (e) {
          await conn.exec("ROLLBACK");
          throw e;
        }
      }));
    };
  }

  async close(): Promise<void> {
    await this.driver.close();
  }
}

export type DB = Db;

// ---------------------------------------------------------------- drivers

async function pgDriver(url: string): Promise<Driver> {
  const pg = await import("pg");
  const { Pool, types } = pg.default ?? pg;
  types.setTypeParser(20, (v: string) => Number(v)); // int8 (COUNT, SUM)
  types.setTypeParser(1700, (v: string) => Number(v)); // numeric (SUM of bigint, ROUND)
  const pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 3), idleTimeoutMillis: 10_000 });
  const wrap = (c: { query: (t: string, p?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }> }): Driver => ({
    async query(sql, params) {
      const r = await c.query(sql, params);
      return { rows: r.rows, rowCount: r.rowCount ?? 0 };
    },
    async exec(sql) {
      await c.query(sql);
    },
    async withConnection(fn) {
      return fn(this);
    },
    async close() {},
  });
  return {
    ...wrap(pool),
    async withConnection(fn) {
      const client = await pool.connect();
      try {
        return await fn(wrap(client));
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

async function pgliteDriver(dataDir?: string): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = dataDir
    ? new PGlite(dataDir, { parsers: { 20: (v: string) => Number(v), 1700: (v: string) => Number(v) } })
    : new PGlite({ parsers: { 20: (v: string) => Number(v), 1700: (v: string) => Number(v) } });
  await lite.waitReady;
  const d: Driver = {
    async query(sql, params) {
      const r = await lite.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
    },
    async exec(sql) {
      await lite.exec(sql);
    },
    async withConnection(fn) {
      return fn(d);
    },
    async close() {
      await lite.close();
    },
  };
  return d;
}

// ---------------------------------------------------------------- migrations

export async function migrate(db: Db): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const rows = (await db.prepare("SELECT COALESCE(MAX(version), 0) AS v FROM _migrations").all()) as { v: number }[];
  const current = Number(rows[0]?.v ?? 0);
  for (let i = current; i < MIGRATIONS.length; i += 1) {
    const sql = MIGRATIONS[i]!;
    await db.transaction(async () => {
      // Serialise concurrent cold starts: only one instance applies a given migration.
      await db.exec("SELECT pg_advisory_xact_lock(7266301)");
      const again = (await db.prepare("SELECT COUNT(*) AS n FROM _migrations WHERE version = ?").get(i + 1)) as { n: number };
      if (again.n > 0) return;
      await db.exec(sql);
      await db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)").run(i + 1, new Date().toISOString());
    })();
  }
}

/** In-memory database for tests: migrated, optionally seeded. */
export async function openDb(opts: { seed?: boolean; url?: string; dataDir?: string } = {}): Promise<Db> {
  const driver = opts.url ? await pgDriver(opts.url) : await pgliteDriver(opts.dataDir);
  const db = new Db(driver);
  await migrate(db);
  if (opts.seed) await seedIfEmpty(db);
  return db;
}

const globalForDb = globalThis as unknown as { __nookDb?: Promise<Db> };

/** Process-wide connection used by the Next.js app. */
export function getDb(): Promise<Db> {
  if (!globalForDb.__nookDb) {
    const url = process.env.DATABASE_URL;
    if (!url && process.env.VERCEL) {
      throw new Error("DATABASE_URL is not set. Add your Neon or Supabase connection string in the Vercel project settings.");
    }
    const p = openDb({ seed: true, url, dataDir: url ? undefined : process.env.NOOK_DB_DIR ?? "./data/pglite" });
    p.catch(() => {
      globalForDb.__nookDb = undefined;
    });
    globalForDb.__nookDb = p;
  }
  return globalForDb.__nookDb;
}

export function nowIso(): string {
  return new Date().toISOString();
}
