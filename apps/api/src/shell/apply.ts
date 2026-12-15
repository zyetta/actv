import type { Caller } from "../caller.ts";
import type { Services } from "../context.ts";
import { lastReads, type ReadRow, recordReads } from "../workspace/reads.ts";
import { type Change, hashOf } from "../workspace/store.ts";
import {
	createWorkspace,
	type Workspace,
	WorkspaceNameError,
} from "../workspace/workspaces.ts";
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
	created: string[];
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

export interface Label {
	verb: string;
	suffix?: string;
}

const LISTED = 3;

function listed(items: string[]): string {
	const shown = items.slice(0, LISTED).join(", ");
	return items.length > LISTED
		? `${shown} and ${items.length - LISTED} more`
		: shown;
}

// Readers of history want what changed in this workspace, not the command that ran.
function describeChanges(
	pending: Pending[],
	fs: StagingFs,
	labels: Map<string, Label>,
): Map<string, string> {
	const hashOfPending = (p: Pending) => (p.content ? hashOf(p.content) : null);
	const groups = new Map<string, Map<string, string[]>>();
	const add = (wsId: string, verb: string, item: string) => {
		const verbs = groups.get(wsId) ?? new Map<string, string[]>();
		groups.set(wsId, verbs);
		verbs.set(verb, [...(verbs.get(verb) ?? []), item]);
	};
	for (const change of pending) {
		const label = labels.get(change.virtual);
		if (label) {
			add(change.ws.id, label.verb, `${change.path}${label.suffix ?? ""}`);
			continue;
		}
		const before = fs.original.get(change.virtual);
		if (!change.content) {
			const to = pending.find(
				(p) =>
					p.virtual !== change.virtual &&
					before &&
					hashOfPending(p) === before.hash,
			);
			if (!to) add(change.ws.id, "removed", change.path);
			else if (to.ws.id === change.ws.id)
				add(change.ws.id, "moved", `${change.path} to ${to.path}`);
			else add(change.ws.id, "moved", `${change.path} to ${to.virtual}`);
			continue;
		}
		const hash = hashOfPending(change);
		const from = before
			? undefined
			: pending.find(
					(p) => !p.content && fs.original.get(p.virtual)?.hash === hash,
				);
		if (from?.ws.id === change.ws.id) continue;
		if (from)
			add(
				change.ws.id,
				"moved in",
				`${change.path} from /${from.ws.orgSlug}/${from.ws.name}`,
			);
		else add(change.ws.id, before ? "edited" : "saved", change.path);
	}
	return new Map(
		[...groups].map(([wsId, verbs]) => [
			wsId,
			[...verbs].map(([verb, items]) => `${verb} ${listed(items)}`).join("; "),
		]),
	);
}

// A folder made directly under an org the caller belongs to becomes a shared workspace, like the New workspace button.
async function createNewWorkspaces(
	services: Pick<Services, "database" | "store">,
	fs: StagingFs,
	workspaces: Workspace[],
): Promise<{ created: string[]; refused: ApplyResult["rejected"] }> {
	const orgs = new Map(workspaces.map((w) => [w.orgSlug, w.orgId]));
	const all = fs.getAllPaths();
	const wanted = new Map<string, { orgId: string; name: string }>();
	for (const touched of fs.touched())
		for (const path of [
			touched,
			...all.filter((p) => p.startsWith(`${touched}/`)),
		]) {
			if (locate(path, workspaces) || !(await fs.exists(path))) continue;
			const [, orgSlug = "", name = "", ...rest] = path.split("/");
			const orgId = orgs.get(orgSlug);
			if (!orgId || !name) continue;
			if (rest.length === 0 && !(await fs.stat(path)).isDirectory) continue;
			wanted.set(`/${orgSlug}/${name}`, { orgId, name });
		}
	const created: string[] = [];
	const refused: ApplyResult["rejected"] = [];
	for (const [root, { orgId, name }] of wanted) {
		try {
			workspaces.push(
				await createWorkspace(services.database.db, services.store, orgId, {
					name,
					description: "",
				}),
			);
			created.push(root);
		} catch (error) {
			if (!(error instanceof WorkspaceNameError)) throw error;
			refused.push({ virtual: root, reason: error.message });
		}
	}
	return { created, refused };
}

export async function applyStaged(
	services: Pick<Services, "database" | "store">,
	caller: Caller,
	fs: StagingFs,
	workspaces: Workspace[],
	labels: Map<string, Label> = new Map(),
): Promise<ApplyResult> {
	const { db } = services.database;
	const { store } = services;
	const { created, refused } = await createNewWorkspaces(
		services,
		fs,
		workspaces,
	);
	const { pending, discarded } = await pendingChanges(fs, workspaces);
	const result: ApplyResult = {
		applied: [],
		rejected: [...refused],
		discarded: discarded.filter(
			(path) => !refused.some((r) => path.startsWith(`${r.virtual}/`)),
		),
		created,
	};
	const loadedReads: ReadRow[] = [...fs.loaded.values()].map((f) => ({
		workspaceId: f.workspaceId,
		path: f.path,
		readerKey: caller.readerKey,
		hash: f.hash,
	}));
	const ids = [...new Set(pending.map((p) => p.ws.id))];

	await store.lock(ids, async () => {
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
		const summaries = describeChanges(pending, fs, labels);
		for (const [workspaceId, changes] of byWorkspace)
			await store.commit(workspaceId, changes, {
				source: caller.source,
				author: caller.userName,
				summary: summaries.get(workspaceId) ?? "changed files",
			});
	});
	await recordReads(db, loadedReads);
	return result;
}
