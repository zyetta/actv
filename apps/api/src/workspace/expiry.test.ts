import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../../test/harness.ts";
import type { Caller } from "../caller.ts";
import { runBash } from "../shell/run.ts";
import { buildContext } from "../tools/context.ts";
import {
	expireScratch,
	expiringSoon,
	lastScratchExpiry,
	setScratchDays,
} from "./expiry.ts";
import { createWorkspace, visibleWorkspaces } from "./workspaces.ts";

const DAY = 86_400_000;
let h: Awaited<ReturnType<typeof harness>>;
let owner: Awaited<ReturnType<typeof h.setupOwner>>;
let caller: Caller;

beforeEach(async () => {
	h = await harness();
	owner = await h.setupOwner();
	await createWorkspace(h.services.database.db, h.services.store, owner.orgId, {
		name: "shared",
		description: "",
	});
	caller = {
		userId: owner.id,
		userName: "Owner",
		clientId: "c",
		source: "claude-code",
		readerKey: `${owner.id}#c#-`,
	};
});
afterEach(async () => {
	await h.close();
});

async function ws(name: string) {
	const found = (
		await visibleWorkspaces(h.services.database.db, owner.id)
	).find((w) => w.name === name);
	if (!found) throw new Error(`no ${name}`);
	return found;
}

test("expireScratch removes private files older than scratch_days and leaves newer ones", async () => {
	await runBash(h.services, caller, "echo s > /acme/owner/a.md");
	const mine = await ws("owner");
	await expireScratch(h.services, new Date(Date.now() + 10 * DAY));
	expect(await h.services.store.read(mine.id, "a.md")).toBeDefined();
	const expired = await expireScratch(
		h.services,
		new Date(Date.now() + 31 * DAY),
	);
	expect(expired).toEqual([{ workspaceId: mine.id, removed: ["a.md"] }]);
	expect(await h.services.store.read(mine.id, "a.md")).toBeUndefined();
	expect(await h.services.store.read(mine.id, "AGENTS.md")).toBeDefined();
});

test("expired content can't be restored", async () => {
	await runBash(h.services, caller, "echo secret > /acme/owner/a.md");
	const mine = await ws("owner");
	const [entry] = await h.services.store.history(mine.id, { path: "a.md" });
	if (!entry) throw new Error("no history");
	await expireScratch(h.services, new Date(Date.now() + 31 * DAY));
	expect(await h.services.store.history(mine.id, { path: "a.md" })).toEqual([]);
	expect(
		await h.services.store.readAt(mine.id, "a.md", entry.version),
	).toBeUndefined();
});

test("history of a private file that was deleted or moved away expires too", async () => {
	await runBash(h.services, caller, "echo s > /acme/owner/draft.md");
	await runBash(
		h.services,
		caller,
		"cat /acme/owner/draft.md && mv /acme/owner/draft.md /acme/shared/",
	);
	const mine = await ws("owner");
	const touching = async () =>
		(await h.services.store.history(mine.id, { limit: 1000 })).filter((e) =>
			e.paths.includes("draft.md"),
		);
	const [entry] = await touching();
	if (!entry) throw new Error("no history");
	await expireScratch(h.services, new Date(Date.now() + 31 * DAY));
	expect(await touching()).toEqual([]);
	expect(
		await h.services.store.readAt(mine.id, "draft.md", entry.version),
	).toBeUndefined();
	expect(
		await h.services.store.read((await ws("shared")).id, "draft.md"),
	).toBeDefined();
});

test("shared workspaces never expire", async () => {
	await runBash(h.services, caller, "echo s > /acme/shared/a.md");
	await expireScratch(h.services, new Date(Date.now() + 365 * DAY));
	expect(
		await h.services.store.read((await ws("shared")).id, "a.md"),
	).toBeDefined();
});

test("context lists private files expiring within 7 days", async () => {
	await setScratchDays(h.services.database.db, owner.orgId, 3);
	await runBash(h.services, caller, "echo s > /acme/owner/a.md");
	const soon = await expiringSoon(h.services, caller);
	expect(soon.map((f) => f.path)).toEqual(["/acme/owner/a.md"]);
	const text = await buildContext(h.services, caller, {});
	expect(text).toMatch(
		/## Expiring soon\n\/acme\/owner\/a\.md - \d{4}-\d{2}-\d{2}/,
	);
});

test("bash writing to a private workspace ends with the warning line, and to a shared one does not", async () => {
	const priv = await runBash(h.services, caller, "echo s > /acme/owner/a.md");
	expect(priv.text.trimEnd().split("\n").at(-1)).toBe(
		"[note] Private files are deleted after 30 days without changes. Move anything worth keeping into a shared workspace.",
	);
	const shared = await runBash(
		h.services,
		caller,
		"echo s > /acme/shared/a.md",
	);
	expect(shared.text).not.toContain("Private files are deleted");
});

test("lastScratchExpiry follows the most recent change to an expiring file", async () => {
	const mine = await ws("owner");
	expect(await lastScratchExpiry(h.services, mine.id, 30)).toBeNull();
	await runBash(h.services, caller, "echo s > /acme/owner/a.md");
	const expiry = await lastScratchExpiry(h.services, mine.id, 30);
	expect(expiry?.getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
	expect(expiry?.getTime()).toBeLessThanOrEqual(Date.now() + 30 * DAY);
});
