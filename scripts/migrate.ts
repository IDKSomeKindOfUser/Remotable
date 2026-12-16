import { mkdir } from "node:fs/promises";
import { closeDatabase, databaseTarget, isServerAddress, openTargetDatabase } from "@/db/client";

const target = databaseTarget();
if (!isServerAddress(target)) await mkdir(".data", { recursive: true });
await closeDatabase(await openTargetDatabase(target, { migrate: true }));
console.log("Database is up to date");
