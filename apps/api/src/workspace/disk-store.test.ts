import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { DiskStore } from "./disk-store.ts";
import { withLocks } from "./lock.ts";
import { hashOf } from "./store.ts";

const text = (s: string) => new TextEncoder().encode(s);
const meta = (summary: string) => ({
	source: "claude.ai",
	author: "Ann",
	summary,
});

let store: DiskStore;
beforeEach(async () => {
	store = new DiskStore({ root: mkdtempSync(join(tmpdir(), "store-")) });
	await store.init("w1");
});

test("commit then read returns the bytes", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "notes/a.md", content: text("hi") }],
		meta("add a"),
	);
	expect(new TextDecoder().decode(await store.read("w1", "notes/a.md"))).toBe(
		"hi",
	);
	expect(await store.read("w1", "missing.md")).toBeUndefined();
});

test("list returns path, size and hash and skips .git", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("abc") }],
		meta("add"),
	);
	expect(await store.list("w1")).toEqual([
		{ path: "a.md", size: 3, hash: hashOf(text("abc")) },
	]);
});

test("remove deletes the file", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("x") }],
		meta("add"),
	);
	await store.commit("w1", [{ kind: "remove", path: "a.md" }], meta("remove"));
	expect(await store.read("w1", "a.md")).toBeUndefined();
	expect(await store.list("w1")).toEqual([]);
});

test("history lists newest first with author, source and summary", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("1") }],
		meta("first"),
	);
	await store.commit(
		"w1",
		[{ kind: "write", path: "b.md", content: text("2") }],
		{ source: "claude-code", author: "Bob", summary: "second" },
	);
	const entries = await store.history("w1");
	expect(entries.map((e) => [e.author, e.source, e.summary, e.paths])).toEqual([
		["Bob", "claude-code", "second", ["b.md"]],
		["Ann", "claude.ai", "first", ["a.md"]],
	]);
});

test("history filtered by path", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("1") }],
		meta("a"),
	);
	await store.commit(
		"w1",
		[{ kind: "write", path: "b.md", content: text("2") }],
		meta("b"),
	);
	expect(
		(await store.history("w1", { path: "a.md" })).map((e) => e.summary),
	).toEqual(["a"]);
});

test("readAt returns an old version", async () => {
	const first = await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("old") }],
		meta("1"),
	);
	await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("new") }],
		meta("2"),
	);
	if (!first) throw new Error("no first commit");
	expect(
		new TextDecoder().decode(await store.readAt("w1", "a.md", first.version)),
	).toBe("old");
	expect(
		await store.readAt("w1", "a.md", first.version.slice(0, 7)),
	).toBeDefined();
});

test("commit with no effective change returns undefined and adds no history", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("x") }],
		meta("1"),
	);
	expect(
		await store.commit(
			"w1",
			[{ kind: "write", path: "a.md", content: text("x") }],
			meta("2"),
		),
	).toBeUndefined();
	expect(await store.history("w1")).toHaveLength(1);
});

test("withLocks runs overlapping calls one at a time", async () => {
	const order: string[] = [];
	const slow = (name: string) =>
		withLocks(["w1"], async () => {
			order.push(`${name}-start`);
			await new Promise((r) => setTimeout(r, 20));
			order.push(`${name}-end`);
		});
	await Promise.all([slow("a"), slow("b")]);
	expect(order).toEqual(["a-start", "a-end", "b-start", "b-end"]);
});

test("a commit with an over-long name changes nothing", async () => {
	await expect(
		store.commit(
			"w1",
			[
				{ kind: "write", path: "a.md", content: text("a") },
				{ kind: "write", path: `${"x".repeat(300)}.md`, content: text("x") },
			],
			meta("bad"),
		),
	).rejects.toThrow("invalid path");
	expect(await store.read("w1", "a.md")).toBeUndefined();
	await store.commit(
		"w1",
		[{ kind: "write", path: "b.md", content: text("b") }],
		meta("b"),
	);
	const [entry] = await store.history("w1", { limit: 1 });
	expect(entry?.paths).toEqual(["b.md"]);
});

test("a commit that fails part-way leaves earlier changes unapplied", async () => {
	await store.commit(
		"w1",
		[
			{ kind: "write", path: "b.md", content: text("B1") },
			{ kind: "write", path: "docs/x.md", content: text("x") },
		],
		meta("init"),
	);
	await expect(
		store.commit(
			"w1",
			[
				{ kind: "write", path: "b.md", content: text("B2") },
				{ kind: "write", path: "docs", content: text("file") },
			],
			meta("clash"),
		),
	).rejects.toThrow();
	expect(new TextDecoder().decode(await store.read("w1", "b.md"))).toBe("B1");
	await store.commit(
		"w1",
		[{ kind: "write", path: "c.md", content: text("c") }],
		meta("c"),
	);
	const [entry] = await store.history("w1", { limit: 1 });
	expect(entry?.paths).toEqual(["c.md"]);
});

test("a folder can be replaced by a file of the same name in one commit", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "docs/x.md", content: text("x") }],
		meta("init"),
	);
	await store.commit(
		"w1",
		[
			{ kind: "write", path: "docs", content: text("file") },
			{ kind: "remove", path: "docs/x.md" },
		],
		meta("replace"),
	);
	expect(new TextDecoder().decode(await store.read("w1", "docs"))).toBe("file");
	expect(await store.read("w1", "docs/x.md")).toBeUndefined();
});

test("lastChanged reuses its work until the workspace changes", async () => {
	await store.commit(
		"w1",
		[{ kind: "write", path: "a.md", content: text("a") }],
		meta("a"),
	);
	const first = await store.lastChanged("w1");
	const spy = vi.spyOn(store, "history");
	expect(await store.lastChanged("w1")).toEqual(first);
	expect(spy).not.toHaveBeenCalled();
	await store.commit(
		"w1",
		[{ kind: "write", path: "b.md", content: text("b") }],
		meta("b"),
	);
	const second = await store.lastChanged("w1");
	expect([...second.keys()].sort()).toEqual(["a.md", "b.md"]);
	expect(second.get("a.md")).toEqual(first.get("a.md"));
});
