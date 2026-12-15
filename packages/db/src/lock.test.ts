import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
	acquireLock,
	DatabaseLockedError,
	defaultDataDir,
	openDatabase,
} from "./index.ts";

const opened: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
	while (opened.length) await opened.pop()?.close();
});

const freshDir = () => join(mkdtempSync(join(tmpdir(), "lock-")), "db");

test("refuses a second open", async () => {
	const dataDir = freshDir();
	opened.push(await openDatabase({ dataDir }));
	const second = openDatabase({ dataDir });
	await expect(second).rejects.toBeInstanceOf(DatabaseLockedError);
	await expect(second).rejects.toThrow(`process ${process.pid}`);
});

test("replaces a stale lock", async () => {
	const dataDir = freshDir();
	writeFileSync(`${dataDir}.lock`, "999999");
	opened.push(await openDatabase({ dataDir }));
});

test("releases the lock on close", async () => {
	const dataDir = freshDir();
	await (await openDatabase({ dataDir })).close();
	opened.push(await openDatabase({ dataDir }));
});

test("the default folder is the repo root's .data, whatever the working directory", () => {
	expect(defaultDataDir()).toBe(
		join(import.meta.dirname, "..", "..", "..", ".data", "db"),
	);
});

describe("stale locks", () => {
	test.each(["", "garbage", "0", "-5"])(
		"a lock file containing %j is stale",
		(content) => {
			const lockFile = `${freshDir()}.lock`;
			writeFileSync(lockFile, content);
			acquireLock(lockFile)();
		},
	);

	test("a lock from before the last reboot is stale even if its PID is running again", () => {
		const lockFile = `${freshDir()}.lock`;
		writeFileSync(lockFile, `${process.ppid} 1`);
		acquireLock(lockFile)();
	});

	test("a lock from this boot with a running PID is held", () => {
		const lockFile = `${freshDir()}.lock`;
		const release = acquireLock(lockFile);
		try {
			expect(() => acquireLock(lockFile)).toThrow(DatabaseLockedError);
		} finally {
			release();
		}
	});

	test("the message says what to do if that process is not this app", () => {
		const lockFile = `${freshDir()}.lock`;
		const release = acquireLock(lockFile);
		try {
			expect(() => acquireLock(lockFile)).toThrow(/delete .*\.lock/);
		} finally {
			release();
		}
	});
});

test("a process that exits without closing removes its lock", () => {
	const lockFile = `${freshDir()}.lock`;
	const lockModule = join(import.meta.dirname, "lock.ts");
	const result = spawnSync(
		process.execPath,
		[
			"-e",
			`const { acquireLock } = await import(${JSON.stringify(lockModule)}); acquireLock(${JSON.stringify(lockFile)});`,
		],
		{ encoding: "utf8" },
	);
	expect(result.status).toBe(0);
	expect(existsSync(lockFile)).toBe(false);
});

test.each(["SIGINT", "SIGTERM"] as const)(
	"a process stopped with %s removes its lock",
	async (signal) => {
		const lockFile = `${freshDir()}.lock`;
		const lockModule = join(import.meta.dirname, "lock.ts");
		const child = spawn(process.execPath, [
			"-e",
			`const { acquireLock } = await import(${JSON.stringify(lockModule)}); acquireLock(${JSON.stringify(lockFile)}); console.log("held"); setInterval(() => {}, 1000);`,
		]);
		await new Promise<void>((resolve) =>
			child.stdout.once("data", () => resolve()),
		);
		expect(existsSync(lockFile)).toBe(true);
		const exited = new Promise((resolve) => child.once("exit", resolve));
		child.kill(signal);
		await exited;
		expect(existsSync(lockFile)).toBe(false);
	},
);
