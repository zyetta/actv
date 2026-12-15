import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { openDatabase, user } from "./index.ts";
import { addTestUser } from "./testing.ts";

const opened: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
	while (opened.length) await opened.pop()?.close();
});

test("stores and reads rows in memory", async () => {
	const database = await openDatabase({ memory: true });
	opened.push(database);
	expect(database.mode).toBe("pglite");
	await addTestUser(database.db, "a@example.com");
	await addTestUser(database.db, "b@example.com");
	const rows = await database.db.select().from(user).orderBy(user.email);
	expect(rows.map((r) => r.email)).toEqual(["a@example.com", "b@example.com"]);
	expect(rows[0]?.createdAt).toBeInstanceOf(Date);
});

test("runs a pg-boss job", async () => {
	const database = await openDatabase({ memory: true });
	opened.push(database);
	await database.boss.createQueue("t");
	const received = new Promise((resolve) => {
		database.boss.work("t", async ([job]) => resolve(job?.data));
	});
	await database.boss.send("t", { x: 1 });
	await expect(received).resolves.toEqual({ x: 1 });
}, 10_000);

test("persists across reopen and creates the folder", async () => {
	const dataDir = join(mkdtempSync(join(tmpdir(), "db-")), "nested", "db");
	const first = await openDatabase({ dataDir });
	await addTestUser(first.db);
	await first.close();
	const second = await openDatabase({ dataDir });
	opened.push(second);
	expect(await second.db.$count(user)).toBe(1);
});

test("does not fall back when DATABASE_URL fails", async () => {
	const failure = openDatabase({ url: "postgres://u:secret@127.0.0.1:1/x" });
	await expect(failure).rejects.toThrow(/127\.0\.0\.1/);
	await expect(failure).rejects.not.toThrow(/secret/);
});

describe("the database choice is never silent", () => {
	afterEach(() => {
		delete process.env.DATABASE_URL;
		delete process.env.ALLOW_PGLITE;
		process.env.NODE_ENV = "test";
	});

	test("an empty DATABASE_URL is an error, not PGlite", async () => {
		process.env.DATABASE_URL = "";
		await expect(
			openDatabase({ dataDir: join(mkdtempSync(join(tmpdir(), "db-")), "db") }),
		).rejects.toThrow(/DATABASE_URL is set but empty/);
	});

	test("production refuses PGlite unless ALLOW_PGLITE=1", async () => {
		process.env.NODE_ENV = "production";
		const dataDir = join(mkdtempSync(join(tmpdir(), "db-")), "db");
		await expect(openDatabase({ dataDir })).rejects.toThrow(/DATABASE_URL/);
		process.env.ALLOW_PGLITE = "1";
		const database = await openDatabase({ dataDir });
		opened.push(database);
		expect(database.mode).toBe("pglite");
	});
});

test("a pg-boss error is logged, not thrown", async () => {
	const database = await openDatabase({ memory: true });
	opened.push(database);
	const logged = vi.spyOn(console, "error").mockImplementation(() => {});
	expect(() =>
		database.boss.emit("error", new Error("connection lost")),
	).not.toThrow();
	expect(logged).toHaveBeenCalled();
	logged.mockRestore();
});
