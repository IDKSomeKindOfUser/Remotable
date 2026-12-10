import { mkdir } from "node:fs/promises";
import { collectAll } from "@/collect";
import { openDatabase } from "@/db/client";
import { listJobs } from "@/jobs/store";
import { sources } from "@/sources";
import { fetchText } from "@/sources/http";

await mkdir(".data", { recursive: true });
const db = await openDatabase(".data/pglite");
const report = await collectAll(db, sources, fetchText, new Date());
console.table(report);
console.log(`Jobs in the database: ${(await listJobs(db)).length}`);
if (report.some((entry) => "error" in entry)) process.exitCode = 1;
await db.$client.close();
