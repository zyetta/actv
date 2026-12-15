import postgres from "postgres";
import { type Database, type Db, openDatabase } from "./open.ts";
import { user } from "./schema.ts";

export const postgresTestServer = process.env.ACTV_PG_TEST_SERVER;

// Each run gets its own database, so pointing the variable at a shared server can never touch existing data.
export async function withThrowawayDatabase<T>(
	run: (url: string) => Promise<T>,
): Promise<T> {
	if (!postgresTestServer) throw new Error("ACTV_PG_TEST_SERVER is not set");
	const name = `actv_test_${process.pid}_${Date.now()}`;
	const admin = postgres(postgresTestServer, { max: 1, onnotice: () => {} });
	await admin.unsafe(`create database "${name}"`);
	const url = new URL(postgresTestServer);
	url.pathname = `/${name}`;
	try {
		return await run(url.toString());
	} finally {
		await admin.unsafe(`drop database "${name}" with (force)`);
		await admin.end();
	}
}

export async function openTestDatabase(): Promise<Database> {
	if (!postgresTestServer) return openDatabase({ memory: true });
	const name = `actv_test_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
	const admin = postgres(postgresTestServer, { max: 1, onnotice: () => {} });
	await admin.unsafe(`create database "${name}"`);
	const url = new URL(postgresTestServer);
	url.pathname = `/${name}`;
	const database = await openDatabase({ url: url.toString() });
	return {
		...database,
		async close() {
			await database.close();
			await admin.unsafe(`drop database "${name}" with (force)`);
			await admin.end();
		},
	};
}

export async function addTestUser(
	db: Db,
	email = "test@example.com",
): Promise<string> {
	const id = crypto.randomUUID();
	await db.insert(user).values({ id, email, name: email });
	return id;
}
