import { randomBytes } from "node:crypto";
import {
	type Database,
	fileRevisions,
	workspaceFiles,
	workspaces,
	workspaceVersions,
} from "@actv/db";
import {
	and,
	desc,
	eq,
	inArray,
	lte,
	max,
	notExists,
	or,
	sql,
} from "drizzle-orm";
import { normalizePath } from "./paths.ts";
import {
	type Change,
	type CommitMeta,
	type HistoryEntry,
	hashOf,
	StorageFullError,
	type StoredFile,
	type WorkspaceStore,
} from "./store.ts";

const bytes = (content: Uint8Array) => new Uint8Array(content);

function ancestors(path: string): string[] {
	const parts = path.split("/");
	return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join("/"));
}

export class PostgresStore implements WorkspaceStore {
	readonly #database: Database;
	readonly #orgLimitBytes: number;

	constructor(
		database: Database,
		{ orgLimitBytes = 100_000_000 }: { orgLimitBytes?: number } = {},
	) {
		this.#database = database;
		this.#orgLimitBytes = orgLimitBytes;
	}

	get #db() {
		return this.#database.db;
	}

	lock<T>(workspaceIds: string[], fn: () => Promise<T>): Promise<T> {
		return this.#database.lock(
			workspaceIds.map((id) => `workspace:${id}`),
			fn,
		);
	}

	async list(workspaceId: string): Promise<StoredFile[]> {
		const rows = await this.#db
			.select({
				path: workspaceFiles.path,
				size: workspaceFiles.size,
				hash: workspaceFiles.hash,
			})
			.from(workspaceFiles)
			.where(eq(workspaceFiles.workspaceId, workspaceId));
		return rows.sort((a, b) => a.path.localeCompare(b.path));
	}

	async read(
		workspaceId: string,
		path: string,
	): Promise<Uint8Array | undefined> {
		const [row] = await this.#db
			.select({ content: workspaceFiles.content })
			.from(workspaceFiles)
			.where(
				and(
					eq(workspaceFiles.workspaceId, workspaceId),
					eq(workspaceFiles.path, normalizePath(path)),
				),
			);
		return row ? bytes(row.content) : undefined;
	}

	async commit(
		workspaceId: string,
		changes: Change[],
		meta: CommitMeta,
	): Promise<HistoryEntry | undefined> {
		const ordered = changes
			.map((change) => ({ ...change, path: normalizePath(change.path) }))
			.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "remove" ? -1 : 1));
		return this.#db.transaction(async (tx) => {
			const here = (path: string) =>
				and(
					eq(workspaceFiles.workspaceId, workspaceId),
					eq(workspaceFiles.path, path),
				);
			const touched = new Map<string, Uint8Array | null>();
			let added = 0;
			for (const change of ordered) {
				const [current] = await tx
					.select({ hash: workspaceFiles.hash, size: workspaceFiles.size })
					.from(workspaceFiles)
					.where(here(change.path));
				if (change.kind === "remove") {
					if (!current) continue;
					await tx.delete(workspaceFiles).where(here(change.path));
					added -= current.size;
					touched.set(change.path, null);
					continue;
				}
				const hash = hashOf(change.content);
				if (current?.hash === hash) continue;
				const row = {
					content: change.content,
					size: change.content.byteLength,
					hash,
				};
				await tx
					.insert(workspaceFiles)
					.values({ workspaceId, path: change.path, ...row })
					.onConflictDoUpdate({
						target: [workspaceFiles.workspaceId, workspaceFiles.path],
						set: row,
					});
				added += change.content.byteLength - (current?.size ?? 0);
				touched.set(change.path, change.content);
			}
			if (touched.size === 0) return undefined;
			if (added > 0) {
				const org = tx
					.select({ orgId: workspaces.orgId })
					.from(workspaces)
					.where(eq(workspaces.id, workspaceId));
				const [usage] = await tx
					.select({
						bytes: sql<string>`coalesce(sum(${workspaceFiles.size}), 0)`,
					})
					.from(workspaceFiles)
					.innerJoin(workspaces, eq(workspaces.id, workspaceFiles.workspaceId))
					.where(inArray(workspaces.orgId, org));
				if (Number(usage?.bytes ?? 0) > this.#orgLimitBytes)
					throw new StorageFullError(this.#orgLimitBytes);
			}
			for (const [path, content] of touched) {
				if (!content) continue;
				const [clash] = await tx
					.select({ path: workspaceFiles.path })
					.from(workspaceFiles)
					.where(
						and(
							eq(workspaceFiles.workspaceId, workspaceId),
							or(
								sql`starts_with(${workspaceFiles.path}, ${`${path}/`})`,
								...ancestors(path).map((a) => eq(workspaceFiles.path, a)),
							),
						),
					)
					.limit(1);
				if (clash)
					throw new Error(
						`${path} clashes with ${clash.path}: a file and a folder cannot share a name`,
					);
			}
			const version = randomBytes(20).toString("hex");
			const [inserted] = await tx
				.insert(workspaceVersions)
				.values({ id: version, workspaceId, ...meta })
				.returning({ at: workspaceVersions.at });
			await tx.insert(fileRevisions).values(
				[...touched].map(([path, content]) => ({
					versionId: version,
					workspaceId,
					path,
					content,
				})),
			);
			return {
				version,
				at: inserted?.at ?? new Date(),
				...meta,
				paths: [...touched.keys()].sort(),
			};
		});
	}

	async history(
		workspaceId: string,
		options: { path?: string; limit?: number } = {},
	): Promise<HistoryEntry[]> {
		const path = options.path ? normalizePath(options.path) : undefined;
		const rows = await this.#db
			.select({
				version: workspaceVersions.id,
				at: workspaceVersions.at,
				author: workspaceVersions.author,
				source: workspaceVersions.source,
				summary: workspaceVersions.summary,
				paths: sql<
					string[]
				>`array_agg(${fileRevisions.path} order by ${fileRevisions.path})`,
			})
			.from(workspaceVersions)
			.innerJoin(
				fileRevisions,
				eq(fileRevisions.versionId, workspaceVersions.id),
			)
			.where(
				and(
					eq(workspaceVersions.workspaceId, workspaceId),
					path
						? sql`exists (select 1 from ${fileRevisions} r where r."versionId" = ${workspaceVersions.id} and r.path = ${path})`
						: undefined,
				),
			)
			.groupBy(workspaceVersions.id)
			.orderBy(desc(workspaceVersions.seq))
			.limit(options.limit ?? 50);
		return rows.map((row) => ({ ...row, at: new Date(row.at) }));
	}

	async readAt(
		workspaceId: string,
		path: string,
		version: string,
	): Promise<Uint8Array | undefined> {
		if (!/^[0-9a-f]{4,40}$/.test(version)) return undefined;
		const matches = await this.#db
			.select({ seq: workspaceVersions.seq })
			.from(workspaceVersions)
			.where(
				and(
					eq(workspaceVersions.workspaceId, workspaceId),
					sql`starts_with(${workspaceVersions.id}, ${version})`,
				),
			)
			.limit(2);
		const [target] = matches;
		if (!target || matches.length > 1) return undefined;
		const [row] = await this.#db
			.select({ content: fileRevisions.content })
			.from(fileRevisions)
			.innerJoin(
				workspaceVersions,
				eq(workspaceVersions.id, fileRevisions.versionId),
			)
			.where(
				and(
					eq(fileRevisions.workspaceId, workspaceId),
					eq(fileRevisions.path, normalizePath(path)),
					lte(workspaceVersions.seq, target.seq),
				),
			)
			.orderBy(desc(workspaceVersions.seq))
			.limit(1);
		return row?.content ? bytes(row.content) : undefined;
	}

	async lastChanged(workspaceId: string): Promise<Map<string, Date>> {
		const rows = await this.#db
			.select({ path: fileRevisions.path, at: max(workspaceVersions.at) })
			.from(fileRevisions)
			.innerJoin(
				workspaceVersions,
				eq(workspaceVersions.id, fileRevisions.versionId),
			)
			.where(eq(fileRevisions.workspaceId, workspaceId))
			.groupBy(fileRevisions.path);
		return new Map(
			rows.flatMap((row) => (row.at ? [[row.path, new Date(row.at)]] : [])),
		);
	}

	async forget(workspaceId: string, paths: string[]): Promise<void> {
		const remove = [...new Set(paths.map(normalizePath))];
		if (remove.length === 0) return;
		await this.#db.transaction(async (tx) => {
			await tx
				.delete(fileRevisions)
				.where(
					and(
						eq(fileRevisions.workspaceId, workspaceId),
						inArray(fileRevisions.path, remove),
					),
				);
			await tx
				.delete(workspaceFiles)
				.where(
					and(
						eq(workspaceFiles.workspaceId, workspaceId),
						inArray(workspaceFiles.path, remove),
					),
				);
			await tx
				.delete(workspaceVersions)
				.where(
					and(
						eq(workspaceVersions.workspaceId, workspaceId),
						notExists(
							tx
								.select({ one: sql`1` })
								.from(fileRevisions)
								.where(eq(fileRevisions.versionId, workspaceVersions.id)),
						),
					),
				);
		});
	}

	async destroy(workspaceId: string): Promise<void> {
		await this.#db.transaction(async (tx) => {
			await tx
				.delete(workspaceVersions)
				.where(eq(workspaceVersions.workspaceId, workspaceId));
			await tx
				.delete(workspaceFiles)
				.where(eq(workspaceFiles.workspaceId, workspaceId));
		});
	}
}
