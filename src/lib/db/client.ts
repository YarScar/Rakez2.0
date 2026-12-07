import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { MIGRATIONS } from "./migrations";
import { seedIfEmpty } from "./seed";

export type DB = Database.Database;

export function migrate(db: DB): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let i = current; i < MIGRATIONS.length; i += 1) {
    const sql = MIGRATIONS[i]!;
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}

/** Open a database, apply migrations and (optionally) seed first-run defaults. */
export function openDb(file: string, opts: { seed?: boolean } = {}): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  if (opts.seed) seedIfEmpty(db);
  return db;
}

const globalForDb = globalThis as unknown as { __nookDb?: DB };

/** Process-wide connection used by the Next.js app. Tests build their own with openDb(":memory:"). */
export function getDb(): DB {
  if (!globalForDb.__nookDb) {
    globalForDb.__nookDb = openDb(process.env.NOOK_DB_PATH ?? "./data/nook.db", { seed: true });
  }
  return globalForDb.__nookDb;
}

export function nowIso(): string {
  return new Date().toISOString();
}
