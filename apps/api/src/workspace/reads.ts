import { type Db, fileReads } from "@actv/db";
import { and, eq, inArray, sql } from "drizzle-orm";

export interface ReadRow {
	workspaceId: string;
	path: string;
	readerKey: string;
	hash: string;
}

export async function recordReads(db: Db, rows: ReadRow[]): Promise<void> {
	if (rows.length === 0) return;
	await db
		.insert(fileReads)
		.values(rows)
		.onConflictDoUpdate({
			target: [fileReads.workspaceId, fileReads.path, fileReads.readerKey],
			set: { hash: sql`excluded.hash`, readAt: sql`now()` },
		});
}

export async function lastReads(
	db: Db,
	workspaceId: string,
	readerKey: string,
	paths: string[],
): Promise<Map<string, string>> {
	if (paths.length === 0) return new Map();
	const rows = await db
		.select({ path: fileReads.path, hash: fileReads.hash })
		.from(fileReads)
		.where(
			and(
				eq(fileReads.workspaceId, workspaceId),
				eq(fileReads.readerKey, readerKey),
				inArray(fileReads.path, paths),
			),
		);
	return new Map(rows.map((r) => [r.path, r.hash]));
}
