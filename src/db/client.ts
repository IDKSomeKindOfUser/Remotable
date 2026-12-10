import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Opens a local database and brings its tables up to date. Without a folder it lives in memory. */
export async function openDatabase(folder = "memory://"): Promise<Database> {
  const db = drizzle(folder, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db;
}
