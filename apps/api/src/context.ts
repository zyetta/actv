import { join } from "node:path";
import { type Database, openDatabase, user } from "@actv/db";
import { registerJobs } from "@actv/worker";
import { type Auth, createAuth } from "./auth.ts";
import { newSetupCode, SetupGate } from "./setup.ts";
import { urls as readUrls, type Urls } from "./urls.ts";
import { DiskStore } from "./workspace/disk-store.ts";
import { EXPIRE_JOB, expireScratch } from "./workspace/expiry.ts";
import type { WorkspaceStore } from "./workspace/store.ts";
import {
	deletePrivateWorkspaces,
	ensurePrivateWorkspace,
} from "./workspace/workspaces.ts";

export interface Services {
	database: Database;
	auth: Auth;
	urls: Urls;
	setup: SetupGate;
	store: WorkspaceStore;
}

export function defaultStore(
	env: NodeJS.ProcessEnv = process.env,
): WorkspaceStore {
	return new DiskStore({
		root: join(env.ACTV_DATA_DIR ?? ".data", "workspaces"),
	});
}

export async function startServices(
	database?: Database | Promise<Database>,
	urls: Urls = readUrls(),
	store: WorkspaceStore = defaultStore(),
): Promise<Services> {
	const opened = database ? await database : await openDatabase();
	if (!database) {
		console.info(`api: database ${opened.mode}`);
		// Two processes must not share one PGlite folder, so locally the worker runs inside api.
		if (opened.mode === "pglite") {
			await registerJobs(opened).catch(async (error) => {
				await opened.close();
				throw error;
			});
		}
	}
	if (!database) {
		await opened.boss.createQueue(EXPIRE_JOB);
		await opened.boss.schedule(EXPIRE_JOB, "0 3 * * *", null, {
			tz: process.env.TZ ?? "UTC",
		});
		await opened.boss.work(EXPIRE_JOB, async () => {
			const expired = await expireScratch({ database: opened, store });
			const count = expired.reduce((n, e) => n + e.removed.length, 0);
			if (count) console.info(`${EXPIRE_JOB}: removed ${count} scratch files`);
		});
	}
	const setup = new SetupGate(
		(await opened.db.$count(user)) === 0 ? newSetupCode() : undefined,
	);
	if (setup.code)
		console.info(
			`actv: first-run setup code ${setup.code}; open ${urls.platform}/setup`,
		);
	return {
		database: opened,
		auth: createAuth(
			opened,
			urls,
			process.env,
			async ({ orgId, user }) => {
				await ensurePrivateWorkspace(opened.db, store, orgId, user);
			},
			async ({ orgId, userId }) => {
				await deletePrivateWorkspaces(opened.db, store, orgId, userId);
			},
		),
		urls,
		setup,
		store,
	};
}

export function lazyServices(
	start: () => Promise<Services> = () => startServices(),
): () => Promise<Services> {
	let pending: Promise<Services> | undefined;
	return () => {
		pending ??= start().catch((error) => {
			pending = undefined;
			throw error;
		});
		return pending;
	};
}
