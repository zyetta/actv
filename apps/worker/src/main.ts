import { openDatabase } from "@actv/db";
import { registerJobs } from "./jobs.ts";

const database = await openDatabase();
await registerJobs(database);
console.info(`worker started (${database.mode})`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.once(signal, async () => {
		await database.close();
		process.exit(0);
	});
}
