import * as fs from "node:fs";
import {
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import git from "isomorphic-git";
import { normalizePath } from "./paths.ts";
import {
	type Change,
	type CommitMeta,
	type HistoryEntry,
	hashOf,
	type StoredFile,
	type WorkspaceStore,
} from "./store.ts";

function isMissing(error: unknown): boolean {
	const e = error as { code?: string; name?: string };
	return (
		e.code === "ENOENT" ||
		e.code === "ENOTDIR" ||
		e.code === "NotFoundError" ||
		e.name === "NotFoundError"
	);
}

function parseMessage(message: string): { source: string; summary: string } {
	const line = message.trim();
	const at = line.indexOf(": ");
	return at < 0
		? { source: "", summary: line }
		: { source: line.slice(0, at), summary: line.slice(at + 2) };
}

export class DiskStore implements WorkspaceStore {
	readonly #root: string;
	readonly #lastChanged = new Map<
		string,
		{ head: string; changed: Map<string, Date> }
	>();

	constructor({ root }: { root: string }) {
		this.#root = root;
	}

	#dir(workspaceId: string): string {
		if (!/^[A-Za-z0-9-]+$/.test(workspaceId))
			throw new Error(`invalid workspace id: ${workspaceId}`);
		return join(this.#root, workspaceId);
	}

	async init(workspaceId: string): Promise<void> {
		const dir = this.#dir(workspaceId);
		await mkdir(dir, { recursive: true });
		await git.init({ fs, dir, defaultBranch: "main" });
	}

	async list(workspaceId: string): Promise<StoredFile[]> {
		const dir = this.#dir(workspaceId);
		const files: StoredFile[] = [];
		const walk = async (relative: string) => {
			for (const entry of await readdir(join(dir, relative), {
				withFileTypes: true,
			})) {
				const path = relative ? `${relative}/${entry.name}` : entry.name;
				if (entry.name === ".git" && !relative) continue;
				if (entry.isDirectory()) await walk(path);
				else if (entry.isFile()) {
					const content = await readFile(join(dir, path));
					files.push({ path, size: content.byteLength, hash: hashOf(content) });
				}
			}
		};
		await walk("");
		return files.sort((a, b) => a.path.localeCompare(b.path));
	}

	async read(
		workspaceId: string,
		path: string,
	): Promise<Uint8Array | undefined> {
		try {
			return new Uint8Array(
				await readFile(join(this.#dir(workspaceId), normalizePath(path))),
			);
		} catch (error) {
			if (isMissing(error) || (error as { code?: string }).code === "EISDIR")
				return undefined;
			throw error;
		}
	}

	async commit(
		workspaceId: string,
		changes: Change[],
		meta: CommitMeta,
	): Promise<HistoryEntry | undefined> {
		const dir = this.#dir(workspaceId);
		const ordered = changes
			.map((change) => ({ ...change, path: normalizePath(change.path) }))
			.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "remove" ? -1 : 1));
		const touched: string[] = [];
		const before = new Map<string, Uint8Array | undefined>();
		try {
			for (const change of ordered) {
				const { path } = change;
				const current = await this.read(workspaceId, path);
				if (change.kind === "write") {
					if (current && hashOf(current) === hashOf(change.content)) continue;
					before.set(path, current);
					await mkdir(dirname(join(dir, path)), { recursive: true });
					await writeFile(join(dir, path), change.content);
					await git.add({ fs, dir, filepath: path });
				} else {
					if (!current) continue;
					before.set(path, current);
					await rm(join(dir, path));
					await git.remove({ fs, dir, filepath: path });
					await this.#pruneEmptyParents(dir, path);
				}
				touched.push(path);
			}
		} catch (error) {
			await this.#undo(dir, before);
			throw error;
		}
		if (touched.length === 0) return undefined;
		const version = await git.commit({
			fs,
			dir,
			message: `${meta.source}: ${meta.summary}`,
			author: { name: meta.author, email: `${meta.source}@actv.local` },
		});
		const [entry] = await this.history(workspaceId, { limit: 1 });
		if (!entry || entry.version !== version)
			throw new Error("commit did not land");
		return entry;
	}

	async #changedPaths(
		dir: string,
		oid: string,
		parent?: string,
	): Promise<string[]> {
		const trees = parent
			? [git.TREE({ ref: parent }), git.TREE({ ref: oid })]
			: [git.TREE({ ref: oid })];
		const paths: string[] = [];
		await git.walk({
			fs,
			dir,
			trees,
			map: async (filepath, entries) => {
				if (filepath === ".") return true;
				const [a, b] = parent ? entries : [null, entries[0]];
				const typeA = await a?.type();
				const typeB = await b?.type();
				if (typeA === "tree" || typeB === "tree") return true;
				const oidA = await a?.oid();
				const oidB = await b?.oid();
				if (oidA !== oidB) paths.push(filepath);
				return true;
			},
		});
		return paths.sort();
	}

	async history(
		workspaceId: string,
		options: { path?: string; limit?: number } = {},
	): Promise<HistoryEntry[]> {
		const dir = this.#dir(workspaceId);
		let commits: Awaited<ReturnType<typeof git.log>>;
		try {
			commits = await git.log({
				fs,
				dir,
				depth: options.limit ?? 50,
				...(options.path ? { filepath: normalizePath(options.path) } : {}),
			});
		} catch (error) {
			if (isMissing(error)) return [];
			throw error;
		}
		return Promise.all(
			commits.map(async ({ oid, commit }) => {
				const { source, summary } = parseMessage(commit.message);
				return {
					version: oid,
					at: new Date(commit.author.timestamp * 1000),
					author: commit.author.name,
					source,
					summary,
					paths: await this.#changedPaths(dir, oid, commit.parent[0]),
				};
			}),
		);
	}

	async readAt(
		workspaceId: string,
		path: string,
		version: string,
	): Promise<Uint8Array | undefined> {
		const dir = this.#dir(workspaceId);
		try {
			const oid = await git.expandOid({ fs, dir, oid: version });
			const { blob } = await git.readBlob({
				fs,
				dir,
				oid,
				filepath: normalizePath(path),
			});
			return blob;
		} catch (error) {
			if (isMissing(error)) return undefined;
			throw error;
		}
	}

	async #pruneEmptyParents(dir: string, path: string): Promise<void> {
		for (let parent = dirname(path); parent !== "."; parent = dirname(parent)) {
			const full = join(dir, parent);
			if ((await readdir(full)).length > 0) return;
			await rm(full, { recursive: true });
		}
	}

	async #undo(
		dir: string,
		before: Map<string, Uint8Array | undefined>,
	): Promise<void> {
		for (const [path, content] of [...before].reverse()) {
			await this.#restore(dir, path, content).catch(() => undefined);
		}
	}

	async #restore(
		dir: string,
		path: string,
		content: Uint8Array | undefined,
	): Promise<void> {
		if (content) {
			await rm(join(dir, path), { recursive: true, force: true });
			await mkdir(dirname(join(dir, path)), { recursive: true });
			await writeFile(join(dir, path), content);
			await git.add({ fs, dir, filepath: path });
		} else if ((await stat(join(dir, path)).catch(() => undefined))?.isFile()) {
			await rm(join(dir, path));
			await git.remove({ fs, dir, filepath: path });
		}
	}

	async lastChanged(workspaceId: string): Promise<Map<string, Date>> {
		const dir = this.#dir(workspaceId);
		let commits: Awaited<ReturnType<typeof git.log>>;
		try {
			commits = await git.log({ fs, dir });
		} catch (error) {
			if (isMissing(error)) return new Map();
			throw error;
		}
		const cached = this.#lastChanged.get(workspaceId);
		const head = commits[0]?.oid;
		if (cached && cached.head === head) return new Map(cached.changed);
		const changed = new Map(cached?.changed);
		const fresh = [];
		for (const entry of commits) {
			if (entry.oid === cached?.head) break;
			fresh.push(entry);
		}
		for (const { oid, commit } of fresh.reverse())
			for (const path of await this.#changedPaths(dir, oid, commit.parent[0]))
				changed.set(path, new Date(commit.author.timestamp * 1000));
		if (head) this.#lastChanged.set(workspaceId, { head, changed });
		return new Map(changed);
	}

	async #filterTree(
		dir: string,
		treeOid: string,
		prefix: string,
		remove: Set<string>,
	): Promise<string | undefined> {
		const { tree } = await git.readTree({ fs, dir, oid: treeOid });
		const kept: typeof tree = [];
		for (const entry of tree) {
			const full = `${prefix}${entry.path}`;
			if (entry.type === "tree") {
				const sub = await this.#filterTree(dir, entry.oid, `${full}/`, remove);
				if (sub) kept.push({ ...entry, oid: sub });
			} else if (!remove.has(full)) kept.push(entry);
		}
		return kept.length ? git.writeTree({ fs, dir, tree: kept }) : undefined;
	}

	async #reachable(dir: string): Promise<Set<string>> {
		const seen = new Set<string>();
		const visitTree = async (oid: string) => {
			if (seen.has(oid)) return;
			seen.add(oid);
			const { tree } = await git.readTree({ fs, dir, oid });
			for (const entry of tree)
				if (entry.type === "tree") await visitTree(entry.oid);
				else seen.add(entry.oid);
		};
		for (const { oid, commit } of await git.log({ fs, dir })) {
			seen.add(oid);
			await visitTree(commit.tree);
		}
		return seen;
	}

	async forget(workspaceId: string, paths: string[]): Promise<void> {
		const dir = this.#dir(workspaceId);
		const remove = new Set(paths.map(normalizePath));
		if (remove.size === 0) return;
		this.#lastChanged.delete(workspaceId);
		const commits = (await git.log({ fs, dir })).reverse();
		const emptyTree = await git.writeTree({ fs, dir, tree: [] });
		let parent: string | undefined;
		let parentTree: string | undefined;
		for (const { commit } of commits) {
			const tree =
				(await this.#filterTree(dir, commit.tree, "", remove)) ?? emptyTree;
			if (parent && tree === parentTree) continue;
			parent = await git.writeCommit({
				fs,
				dir,
				commit: { ...commit, tree, parent: parent ? [parent] : [] },
			});
			parentTree = tree;
		}
		if (!parent) return;
		await git.writeRef({
			fs,
			dir,
			ref: "refs/heads/main",
			value: parent,
			force: true,
		});
		const keep = await this.#reachable(dir);
		const objects = join(dir, ".git", "objects");
		for (const prefix of await readdir(objects)) {
			if (!/^[0-9a-f]{2}$/.test(prefix)) continue;
			for (const rest of await readdir(join(objects, prefix)))
				if (!keep.has(`${prefix}${rest}`))
					await rm(join(objects, prefix, rest));
		}
	}

	async destroy(workspaceId: string): Promise<void> {
		await rm(this.#dir(workspaceId), { recursive: true, force: true });
		this.#lastChanged.delete(workspaceId);
	}
}
