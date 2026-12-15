import type { Caller } from "../caller.ts";
import type { Services } from "../context.ts";
import { withLocks } from "../workspace/lock.ts";
import { lastReads, type ReadRow, recordReads } from "../workspace/reads.ts";
import { type Change, hashOf } from "../workspace/store.ts";
import type { Workspace } from "../workspace/workspaces.ts";
import { locate, type StagingFs } from "./staging-fs.ts";

export interface ApplyResult {
	applied: {
		virtual: string;
		kind: "write" | "remove";
		private: boolean;
		orgId: string;
	}[];
	rejected: { virtual: string; reason: string; current?: string }[];
	discarded: string[];
}

interface Pending {
	virtual: string;
	ws: Workspace;
	path: string;
	content: Uint8Array | undefined;
}

const decoder = new TextDecoder();

async function pendingChanges(
	fs: StagingFs,
	workspaces: Workspace[],
): Promise<{ pending: Pending[]; discarded: string[] }> {
	const all = fs.getAllPaths();
	const candidates = new Set<string>();
	for (const touched of fs.touched()) {
		const under = (p: string) => p === touched || p.startsWith(`${touched}/`);
		for (const p of fs.original.keys()) if (under(p)) candidates.add(p);
		for (const p of all) if (under(p)) candidates.add(p);
	}
	const pending: Pending[] = [];
	const discarded: string[] = [];
	for (const virtual of [...candidates].sort()) {
		const content = await fs.finalContent(virtual);
		const before = fs.original.get(virtual);
		if (!content && !before) continue;
		if (content && before && hashOf(content) === before.hash) continue;
		const where = locate(virtual, workspaces);
		if (!where?.path) {
			if (content) discarded.push(virtual);
			continue;
		}
		pending.push({ virtual, ws: where.ws, path: where.path, content });
	}
	return { pending, discarded };
}

export async function applyStaged(
	services: Pick<Services, "database" | "store">,
	caller: Caller,
	fs: StagingFs,
	workspaces: Workspace[],
	summary: string,
): Promise<ApplyResult> {
	const { db } = services.database;
	const { store } = services;
	const { pending, discarded } = await pendingChanges(fs, workspaces);
	const result: ApplyResult = { applied: [], rejected: [], discarded };
	const loadedReads: ReadRow[] = [...fs.loaded.values()].map((f) => ({
		workspaceId: f.workspaceId,
		path: f.path,
		readerKey: caller.readerKey,
		hash: f.hash,
	}));
	const ids = [...new Set(pending.map((p) => p.ws.id))];

	await withLocks(ids, async () => {
		for (const change of pending) {
			if (change.path === "AGENTS.md") {
				result.rejected.push({
					virtual: change.virtual,
					reason:
						"AGENTS.md is read-only for agents; the owner edits it in actv settings",
				});
				continue;
			}
			const current = await store.read(change.ws.id, change.path);
			if (!current) continue;
			const currentHash = hashOf(current);
			const known =
				fs.loaded.get(change.virtual)?.hash ??
				(
					await lastReads(db, change.ws.id, caller.readerKey, [change.path])
				).get(change.path);
			if (known === currentHash) continue;
			result.rejected.push({
				virtual: change.virtual,
				reason: known
					? "changed since you last read it"
					: "read it before changing it",
				current: decoder.decode(current),
			});
		}
		if (result.rejected.length > 0) return;

		const written = new Set(
			pending.flatMap((p) => (p.content ? [hashOf(p.content)] : [])),
		);
		const byWorkspace = new Map<string, Change[]>();
		for (const change of pending) {
			const changes = byWorkspace.get(change.ws.id) ?? [];
			byWorkspace.set(change.ws.id, changes);
			if (change.content) {
				changes.push({
					kind: "write",
					path: change.path,
					content: change.content,
				});
			} else {
				const before = fs.original.get(change.virtual);
				const movedElsewhere = before && written.has(before.hash);
				if (!change.path.startsWith(".trash/") && !movedElsewhere) {
					const old = await store.read(change.ws.id, change.path);
					if (old)
						changes.push({
							kind: "write",
							path: `.trash/${change.path}`,
							content: old,
						});
				}
				changes.push({ kind: "remove", path: change.path });
			}
			result.applied.push({
				virtual: change.virtual,
				kind: change.content ? "write" : "remove",
				private: change.ws.private,
				orgId: change.ws.orgId,
			});
		}
		for (const [workspaceId, changes] of byWorkspace)
			await store.commit(workspaceId, changes, {
				source: caller.source,
				author: caller.userName,
				summary,
			});
	});
	await recordReads(db, loadedReads);
	return result;
}
