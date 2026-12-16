import { mkdir } from "node:fs/promises";
import { collectAll } from "@/collect";
import { closeDatabase, databaseTarget, isServerAddress, openTargetDatabase } from "@/db/client";
import { listJobs } from "@/jobs/store";
import { sources } from "@/sources";
import { fetchText } from "@/sources/http";

const target = databaseTarget();
if (!isServerAddress(target)) await mkdir(".data", { recursive: true });
const db = await openTargetDatabase(target, { migrate: true });
const report = await collectAll(db, sources, fetchText, new Date(), console.log, { fetch });
console.table(report);
console.log(`Jobs in the database: ${(await listJobs(db)).length}`);
if (report.some((entry) => "error" in entry)) process.exitCode = 1;
await closeDatabase(db);
