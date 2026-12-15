import { type Db, orgSettings, workspaces as workspacesTable } from "@actv/db";
import { eq, isNotNull } from "drizzle-orm";
import type { Caller } from "../caller.ts";
import type { Services } from "../context.ts";
import { withLocks } from "./lock.ts";
import { visibleWorkspaces } from "./workspaces.ts";

export const DEFAULT_SCRATCH_DAYS = 30;
export const EXPIRE_JOB = "workspace.expire";
const DAY = 86_400_000;
const NEVER_EXPIRE = new Set(["AGENTS.md", "index.md"]);

type Deps = Pick<Services, "database" | "store">;

export async function scratchDays(db: Db, orgId: string): Promise<number> {
	const [row] = await db
		.select({ days: orgSettings.scratchDays })
		.from(orgSettings)
		.where(eq(orgSettings.orgId, orgId));
	return row?.days ?? DEFAULT_SCRATCH_DAYS;
}

export async function setScratchDays(
	db: Db,
	orgId: string,
	days: number,
): Promise<void> {
	await db
		.insert(orgSettings)
		.values({ orgId, scratchDays: days })
		.onConflictDoUpdate({
			target: orgSettings.orgId,
			set: { scratchDays: days },
		});
}

async function expiries(deps: Deps, workspaceId: string, days: number) {
	const files = await deps.store.list(workspaceId);
	const changed = await deps.store.lastChanged(workspaceId);
	const live = new Set(files.map((f) => f.path));
	const expiresAt = (path: string) =>
		new Date((changed.get(path)?.getTime() ?? Date.now()) + days * DAY);
	return {
		live: files
			.filter((f) => !NEVER_EXPIRE.has(f.path))
			.map((f) => ({ path: f.path, expiresAt: expiresAt(f.path) })),
		gone: [...changed.keys()]
			.filter((path) => !live.has(path) && !NEVER_EXPIRE.has(path))
			.map((path) => ({ path, expiresAt: expiresAt(path) })),
	};
}

export async function lastScratchExpiry(
	deps: Deps,
	workspaceId: string,
	days: number,
): Promise<Date | null> {
	const { live } = await expiries(deps, workspaceId, days);
	if (live.length === 0) return null;
	return new Date(Math.max(...live.map((f) => f.expiresAt.getTime())));
}

export async function expireScratch(
	deps: Deps,
	now: Date = new Date(),
): Promise<{ workspaceId: string; removed: string[] }[]> {
	const { db } = deps.database;
	const privates = await db
		.select({ id: workspacesTable.id, orgId: workspacesTable.orgId })
		.from(workspacesTable)
		.where(isNotNull(workspacesTable.ownerUserId));
	const results: { workspaceId: string; removed: string[] }[] = [];
	for (const ws of privates) {
		const days = await scratchDays(db, ws.orgId);
		await withLocks([ws.id], async () => {
			const { live, gone } = await expiries(deps, ws.id, days);
			const removed = live.filter((f) => f.expiresAt <= now).map((f) => f.path);
			const purged = gone.filter((f) => f.expiresAt <= now).map((f) => f.path);
			if (removed.length === 0 && purged.length === 0) return;
			if (removed.length > 0)
				await deps.store.commit(
					ws.id,
					removed.map((path) => ({ kind: "remove" as const, path })),
					{ source: "actv", author: "actv", summary: "expire scratch files" },
				);
			await deps.store.forget(ws.id, [...removed, ...purged]);
			if (removed.length > 0) results.push({ workspaceId: ws.id, removed });
		});
	}
	return results;
}

export async function expiringSoon(
	deps: Deps,
	caller: Caller,
	withinDays = 7,
	now: Date = new Date(),
): Promise<{ path: string; expiresAt: Date }[]> {
	const { db } = deps.database;
	const horizon = now.getTime() + withinDays * DAY;
	const soon: { path: string; expiresAt: Date }[] = [];
	for (const ws of await visibleWorkspaces(db, caller.userId)) {
		if (!ws.private) continue;
		const days = await scratchDays(db, ws.orgId);
		for (const f of (await expiries(deps, ws.id, days)).live)
			if (f.expiresAt.getTime() <= horizon)
				soon.push({
					path: `/${ws.orgSlug}/${ws.name}/${f.path}`,
					expiresAt: f.expiresAt,
				});
	}
	return soon.sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
}
