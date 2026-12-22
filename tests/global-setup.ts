import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeDatabase, openDatabase } from "../src/db/client";

/** Runs the migrations once per test run and leaves the empty database for openDatabase to load. */
export default async function setup() {
  delete process.env.MEMORY_DB_SNAPSHOT;
  const db = await openDatabase();
  const snapshot = await db.$client.dumpDataDir("none");
  await closeDatabase(db);

  const folder = await mkdtemp(join(tmpdir(), "job-radar-tests-"));
  const file = join(folder, "database.tar");
  await writeFile(file, Buffer.from(await snapshot.arrayBuffer()));
  process.env.MEMORY_DB_SNAPSHOT = file;

  return () => rm(folder, { recursive: true, force: true });
}
