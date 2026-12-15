import { createHash } from "node:crypto";

export interface StoredFile {
	path: string;
	size: number;
	hash: string;
}

export type Change =
	| { kind: "write"; path: string; content: Uint8Array }
	| { kind: "remove"; path: string };

export interface HistoryEntry {
	version: string;
	at: Date;
	author: string;
	source: string;
	summary: string;
	paths: string[];
}

export interface CommitMeta {
	source: string;
	author: string;
	summary: string;
}

export interface WorkspaceStore {
	lock<T>(workspaceIds: string[], fn: () => Promise<T>): Promise<T>;
	list(workspaceId: string): Promise<StoredFile[]>;
	read(workspaceId: string, path: string): Promise<Uint8Array | undefined>;
	commit(
		workspaceId: string,
		changes: Change[],
		meta: CommitMeta,
	): Promise<HistoryEntry | undefined>;
	history(
		workspaceId: string,
		options?: { path?: string; limit?: number },
	): Promise<HistoryEntry[]>;
	readAt(
		workspaceId: string,
		path: string,
		version: string,
	): Promise<Uint8Array | undefined>;
	lastChanged(workspaceId: string): Promise<Map<string, Date>>;
	forget(workspaceId: string, paths: string[]): Promise<void>;
	destroy(workspaceId: string): Promise<void>;
}

export class StorageFullError extends Error {
	constructor(limitBytes: number) {
		super(
			`This org has used its ${Math.round(limitBytes / 1_000_000)} MB of file storage. Delete files to make room.`,
		);
		this.name = "StorageFullError";
	}
}

export function hashOf(content: Uint8Array): string {
	return createHash("sha256").update(content).digest("hex");
}
