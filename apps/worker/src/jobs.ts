import type { Database } from "@actv/db";

export async function registerJobs(
	_database: Pick<Database, "db" | "boss">,
): Promise<void> {}
