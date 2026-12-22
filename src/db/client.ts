import { readFile } from "node:fs/promises";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

const LOCAL_FOLDER = ".data/pglite";

/** The server address from DATABASE_URL, otherwise the local PGlite folder. */
export function databaseTarget(env: Record<string, string | undefined> = process.env): string {
  return env.DATABASE_URL?.trim() || LOCAL_FOLDER;
}

export function isServerAddress(target: string): boolean {
  return /^postgres(ql)?:\/\//.test(target);
}

const MEMORY = "memory://";

/**
 * Opens a local database and brings its tables up to date. Without a folder it lives in memory.
 * Tests put a migrated empty database into MEMORY_DB_SNAPSHOT, so the migrations are not repeated.
 */
export async function openDatabase(folder = MEMORY) {
  const snapshot = process.env.MEMORY_DB_SNAPSHOT;
  if (folder === MEMORY && snapshot) {
    const loadDataDir = new Blob([await readFile(snapshot)]);
    return drizzlePglite({ connection: { dataDir: MEMORY, loadDataDir }, schema });
  }
  const db = drizzlePglite(folder, { schema });
  await migratePglite(db, { migrationsFolder: "drizzle" });
  return db;
}

/**
 * Opens a server database or a local folder, whichever the target names.
 * A server is migrated only when asked, so the site never changes tables: the collector does.
 */
export async function openTargetDatabase(
  target: string,
  options: { migrate?: boolean } = {},
): Promise<Database> {
  if (!isServerAddress(target)) return openDatabase(target);
  // prepare: false keeps the connection usable through a transaction pooler.
  const db = drizzlePostgres(postgres(target, { prepare: false, max: 1, onnotice: () => {} }), {
    schema,
  });
  if (options.migrate) await migratePostgres(db, { migrationsFolder: "drizzle" });
  return db as unknown as Database;
}

/** Closes either kind of connection. */
export async function closeDatabase(db: Database): Promise<void> {
  const client = (
    db as unknown as { $client: { end?: () => Promise<void>; close?: () => Promise<void> } }
  ).$client;
  await (client.end?.() ?? client.close?.());
}

let shared: Promise<Database> | undefined;

/** One database per server process for the site, instead of a new connection on every request. */
export function sharedDatabase(): Promise<Database> {
  if (!shared) {
    shared = openTargetDatabase(databaseTarget());
    shared.catch(() => {
      shared = undefined;
    });
  }
  return shared;
}
