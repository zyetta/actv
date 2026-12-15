import type { Database } from "@actv/db";
import { openTestDatabase, postgresTestServer } from "@actv/db/testing";
import { afterEach, beforeEach, expect, test } from "vitest";
import { registerJobs } from "./jobs.ts";

let database: Database;
beforeEach(async () => {
	database = await openTestDatabase();
});
afterEach(async () => {
	await database.close();
});

test("registerJobs starts without error", async () => {
	await expect(registerJobs(database)).resolves.toBeUndefined();
});

test("runs on Postgres when ACTV_PG_TEST_SERVER is set", () => {
	expect(database.mode).toBe(postgresTestServer ? "postgres" : "pglite");
});
