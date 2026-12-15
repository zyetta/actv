import postgres from "postgres";
import { expect, test } from "vitest";
import { openDatabase, user } from "./index.ts";
import {
	addTestUser,
	openTestDatabase,
	postgresTestServer,
	withThrowawayDatabase,
} from "./testing.ts";

test.skipIf(!postgresTestServer)(
	"stores rows and runs a job on Postgres",
	async () => {
		await withThrowawayDatabase(async (url) => {
			const database = await openDatabase({ url });
			try {
				expect(database.mode).toBe("postgres");
				expect(new URL(url).pathname).toMatch(/^\/actv_test_/);
				await addTestUser(database.db);
				expect(await database.db.$count(user)).toBe(1);
				await database.boss.createQueue("pg-test");
				const received = new Promise((resolve) => {
					database.boss.work("pg-test", async ([job]) => resolve(job?.data));
				});
				await database.boss.send("pg-test", { y: 2 });
				await expect(received).resolves.toEqual({ y: 2 });
			} finally {
				await database.close();
			}
		});
	},
	30_000,
);

test.skipIf(!postgresTestServer)(
	"web and worker can migrate the same database at once",
	async () => {
		await withThrowawayDatabase(async (url) => {
			const both = await Promise.all([
				openDatabase({ url }),
				openDatabase({ url }),
			]);
			try {
				expect(both.map((d) => d.mode)).toEqual(["postgres", "postgres"]);
			} finally {
				await Promise.all(both.map((d) => d.close()));
			}
		});
	},
	30_000,
);

test.skipIf(!postgresTestServer)(
	"openTestDatabase drops its database on close",
	async () => {
		const database = await openTestDatabase();
		expect(database.mode).toBe("postgres");
		await database.close();
		const admin = postgres(postgresTestServer as string, { max: 1 });
		try {
			const left =
				await admin`select datname from pg_database where datname like ${`actv_test_${process.pid}_%`}`;
			expect(left).toHaveLength(0);
		} finally {
			await admin.end();
		}
	},
);
