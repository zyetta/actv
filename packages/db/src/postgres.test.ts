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

test.skipIf(!postgresTestServer)(
	"lock serialises callers across separate connections to one database",
	async () => {
		await withThrowawayDatabase(async (url) => {
			const a = await openDatabase({ url });
			const b = await openDatabase({ url });
			try {
				const order: string[] = [];
				const hold = (database: typeof a, name: string) =>
					database.lock(["workspace:w1"], async () => {
						order.push(`${name}-start`);
						await new Promise((r) => setTimeout(r, 50));
						order.push(`${name}-end`);
					});
				await Promise.all([hold(a, "a"), hold(b, "b")]);
				expect(order.join(",")).toMatch(
					/^(a-start,a-end,b-start,b-end|b-start,b-end,a-start,a-end)$/,
				);
			} finally {
				await a.close();
				await b.close();
			}
		});
	},
);
