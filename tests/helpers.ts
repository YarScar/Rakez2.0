import { openDb, type DB } from "@/lib/db/client";
import { getWorkspaceBySlug, listProjects } from "@/lib/services/workspaces";

export function testDb(): DB {
  return openDb(":memory:", { seed: true });
}

export function ws(db: DB, slug: string) {
  const w = getWorkspaceBySlug(db, slug);
  if (!w) throw new Error(`no workspace ${slug}`);
  return w;
}

export function project(db: DB, name: string) {
  const p = listProjects(db, { includeDone: true }).find((x) => x.name === name);
  if (!p) throw new Error(`no project ${name}`);
  return p;
}
