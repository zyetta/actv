import { InMemoryFs } from "just-bash";
import { hashOf, type WorkspaceStore } from "../workspace/store.ts";
import {
	isSafeOrgSlug,
	WORKSPACE_NAME,
	type Workspace,
} from "../workspace/workspaces.ts";

export interface StagedFile {
	workspaceId: string;
	path: string;
	hash: string;
}

type WriteArgs = Parameters<InMemoryFs["writeFile"]>;
type AppendArgs = Parameters<InMemoryFs["appendFile"]>;
type RmArgs = Parameters<InMemoryFs["rm"]>;
type CpArgs = Parameters<InMemoryFs["cp"]>;
type MkdirArgs = Parameters<InMemoryFs["mkdir"]>;

export const workspaceRoot = (ws: Workspace) => `/${ws.orgSlug}/${ws.name}`;

export function locate(
	virtual: string,
	workspaces: Workspace[],
): { ws: Workspace; path: string } | undefined {
	for (const ws of workspaces) {
		const root = workspaceRoot(ws);
		if (virtual === root) return { ws, path: "" };
		if (virtual.startsWith(`${root}/`))
			return { ws, path: virtual.slice(root.length + 1) };
	}
	return undefined;
}

export class StagingFs extends InMemoryFs {
	readonly #materialized = new Map<string, StagedFile>();
	readonly #read = new Set<string>();
	readonly original = new Map<string, StagedFile>();
	readonly #touched = new Set<string>();
	#tracking = false;
	#applying = false;

	static async open(
		store: WorkspaceStore,
		workspaces: Workspace[],
	): Promise<StagingFs> {
		const fs = new StagingFs();
		for (const ws of workspaces) {
			if (!isSafeOrgSlug(ws.orgSlug) || !WORKSPACE_NAME.test(ws.name)) continue;
			const root = workspaceRoot(ws);
			fs.mkdirSync(root, { recursive: true });
			for (const file of await store.list(ws.id)) {
				const virtual = `${root}/${file.path}`;
				fs.original.set(virtual, {
					workspaceId: ws.id,
					path: file.path,
					hash: file.hash,
				});
				fs.writeFileLazy(virtual, async () => {
					const content =
						(await store.read(ws.id, file.path)) ?? new Uint8Array();
					fs.#materialized.set(virtual, {
						workspaceId: ws.id,
						path: file.path,
						hash: hashOf(content),
					});
					return content;
				});
			}
		}
		return fs;
	}

	get loaded(): Map<string, StagedFile> {
		const read = new Map<string, StagedFile>();
		for (const virtual of this.#read) {
			const file = this.#materialized.get(virtual);
			if (file) read.set(virtual, file);
		}
		return read;
	}

	#markRead(path: string): void {
		if (!this.#applying) this.#read.add(this.resolvePath("/", path));
	}

	override async readFile(...args: Parameters<InMemoryFs["readFile"]>) {
		this.#markRead(args[0]);
		return super.readFile(...args);
	}

	override async readFileBuffer(path: string) {
		this.#markRead(path);
		return super.readFileBuffer(path);
	}

	override async readFileBytes(path: string) {
		this.#markRead(path);
		return super.readFileBytes(path);
	}

	startTracking(): void {
		this.#touched.clear();
		this.#tracking = true;
	}

	touched(): Set<string> {
		return new Set(this.#touched);
	}

	async finalContent(virtual: string): Promise<Uint8Array | undefined> {
		this.#applying = true;
		try {
			if (!(await this.exists(virtual))) return undefined;
			const stat = await this.lstat(virtual);
			if (!stat.isFile) return undefined;
			return await this.readFileBuffer(virtual);
		} finally {
			this.#applying = false;
		}
	}

	#touch(path: string): void {
		if (this.#tracking) this.#touched.add(this.resolvePath("/", path));
	}

	override async writeFile(...args: WriteArgs): Promise<void> {
		this.#touch(args[0]);
		return super.writeFile(...args);
	}

	override async appendFile(...args: AppendArgs): Promise<void> {
		this.#touch(args[0]);
		return super.appendFile(...args);
	}

	override async rm(...args: RmArgs): Promise<void> {
		this.#touch(args[0]);
		return super.rm(...args);
	}

	override async mv(src: string, dest: string): Promise<void> {
		this.#touch(src);
		this.#touch(dest);
		return super.mv(src, dest);
	}

	override async mkdir(...args: MkdirArgs): Promise<void> {
		this.#touch(args[0]);
		return super.mkdir(...args);
	}

	override async cp(...args: CpArgs): Promise<void> {
		this.#touch(args[1]);
		return super.cp(...args);
	}

	override async symlink(): Promise<void> {
		throw new Error("links are not supported");
	}

	override async link(): Promise<void> {
		throw new Error("links are not supported");
	}
}
