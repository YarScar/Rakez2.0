import { openDb, type DB } from "@/lib/db/client";
import { seedIfEmpty } from "@/lib/db/seed";
import { getWorkspaceBySlug, listProjects } from "@/lib/services/workspaces";

let shared: Promise<DB> | undefined;

/**
 * A freshly seeded database. Booting embedded Postgres is slow, so each test file boots one and
 * every call wipes it back to the first-run state instead of starting another.
 */
export async function testDb(): Promise<DB> {
  shared ??= openDb();
  const db = await shared;
  const tables = (await db
    .prepare("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_migrations'")
    .all()) as { tablename: string }[];
  await db.exec(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  await seedIfEmpty(db);
  return db;
}

export async function ws(db: DB, slug: string) {
  const w = await getWorkspaceBySlug(db, slug);
  if (!w) throw new Error(`no workspace ${slug}`);
  return w;
}

export async function project(db: DB, name: string) {
  const p = (await listProjects(db, { includeDone: true })).find((x) => x.name === name);
  if (!p) throw new Error(`no project ${name}`);
  return p;
}
