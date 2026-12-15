import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { fromPglite, PgBoss } from "pg-boss";
import postgres from "postgres";
import { inProcessLock } from "./keyed-lock.ts";
import { acquireLock } from "./lock.ts";
import * as schema from "./schema.ts";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface Database {
	db: Db;
	boss: PgBoss;
	mode: "pglite" | "postgres";
	lock<T>(keys: string[], fn: () => Promise<T>): Promise<T>;
	close(): Promise<void>;
}

export interface OpenOptions {
	url?: string | undefined;
	dataDir?: string;
	memory?: boolean;
}

const migrationsFolder = join(import.meta.dirname, "..", "drizzle");

// Anchored to the repo root so web and worker, started from different folders, share one folder and one lock.
export function defaultDataDir(): string {
	return (
		process.env.PGLITE_DIR ??
		join(import.meta.dirname, "..", "..", "..", ".data", "db")
	);
}

export async function openDatabase(
	options: OpenOptions = {},
): Promise<Database> {
	if (options.memory) return openPglite(options);
	const url = options.url ?? process.env.DATABASE_URL;
	if (url === "") {
		throw new Error(
			"DATABASE_URL is set but empty. Set it to a Postgres URL, or unset it to use PGlite.",
		);
	}
	if (url) return openPostgres(url);
	if (
		process.env.NODE_ENV === "production" &&
		process.env.ALLOW_PGLITE !== "1"
	) {
		throw new Error(
			"DATABASE_URL is not set. Production needs Postgres; set ALLOW_PGLITE=1 to use PGlite anyway.",
		);
	}
	return openPglite(options);
}

// PgBoss is an EventEmitter: without a listener, an "error" event (e.g. Postgres restarting) kills the process.
function logErrors(boss: PgBoss): PgBoss {
	boss.on("error", (error) => console.error("pg-boss:", error));
	return boss;
}

// Web and worker start together and both migrate; drizzle's migrator takes no lock of its own.
const MIGRATION_LOCK = 4_242_001;

async function openPglite(options: OpenOptions): Promise<Database> {
	let release = () => {};
	let pg: PGlite;
	if (options.memory) {
		pg = new PGlite();
	} else {
		const dataDir = options.dataDir ?? defaultDataDir();
		mkdirSync(dirname(dataDir), { recursive: true });
		release = acquireLock(`${dataDir}.lock`);
		pg = new PGlite(dataDir);
	}
	try {
		const db = drizzlePglite(pg, { schema });
		await migratePglite(db, { migrationsFolder });
		const boss = logErrors(
			new PgBoss({ db: fromPglite(pg), backend: "pglite" }),
		);
		await boss.start();
		return {
			db,
			boss,
			mode: "pglite",
			lock: inProcessLock,
			async close() {
				await boss.stop({ graceful: true });
				await pg.close();
				release();
			},
		};
	} catch (error) {
		await pg.close().catch(() => {});
		release();
		throw error;
	}
}

async function openPostgres(url: string): Promise<Database> {
	const host = new URL(url).host;
	const client = postgres(url, { onnotice: () => {} });
	try {
		await client`select 1`;
	} catch (error) {
		await client.end({ timeout: 1 }).catch(() => {});
		throw new Error(
			`Could not reach Postgres at ${host}: ${(error as Error).message}`,
		);
	}
	const db = drizzlePostgres(client, { schema });
	const lock = await client.reserve();
	try {
		await lock`select pg_advisory_lock(${MIGRATION_LOCK})`;
		await migratePostgres(db, { migrationsFolder });
	} finally {
		await lock`select pg_advisory_unlock(${MIGRATION_LOCK})`;
		lock.release();
	}
	const boss = logErrors(new PgBoss({ connectionString: url }));
	await boss.start();
	// Lock holders get their own small pool, so waiting lockers can never starve the queries a holder needs.
	const locks = postgres(url, { max: 4, onnotice: () => {} });
	return {
		db,
		boss,
		mode: "postgres",
		lock: (keys, fn) =>
			inProcessLock(keys, async () => {
				const connection = await locks.reserve();
				try {
					for (const key of [...new Set(keys)].sort())
						await connection`select pg_advisory_lock(hashtextextended(${key}, 0))`;
					return await fn();
				} finally {
					await connection`select pg_advisory_unlock_all()`.catch(() => {});
					connection.release();
				}
			}),
		async close() {
			await boss.stop({ graceful: true });
			await locks.end();
			await client.end();
		},
	};
}
