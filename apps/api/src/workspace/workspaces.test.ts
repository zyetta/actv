import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../../test/harness.ts";
import { lastReads, recordReads } from "./reads.ts";
import {
	createWorkspace,
	ensurePrivateWorkspace,
	visibleWorkspaces,
} from "./workspaces.ts";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => {
	h = await harness();
});
afterEach(async () => {
	await h.close();
});

const deps = () => [h.services.database.db, h.services.store] as const;

test("createWorkspace writes AGENTS.md and index.md in one history entry", async () => {
	const owner = await h.setupOwner();
	const ws = await createWorkspace(...deps(), owner.orgId, {
		name: "research",
		description: "Research notes",
	});
	const history = await h.services.store.history(ws.id);
	expect(history).toHaveLength(1);
	expect(history[0]?.paths).toEqual(["AGENTS.md", "index.md"]);
	expect(history[0]?.source).toBe("actv");
});

test.each(["Research", "-x", "", "a".repeat(41)])(
	"createWorkspace rejects %j",
	async (name) => {
		const owner = await h.setupOwner();
		await expect(
			createWorkspace(...deps(), owner.orgId, { name, description: "" }),
		).rejects.toThrow(/name/i);
	},
);

test("names are unique per org", async () => {
	const owner = await h.setupOwner();
	await createWorkspace(...deps(), owner.orgId, { name: "x", description: "" });
	await expect(
		createWorkspace(...deps(), owner.orgId, { name: "x", description: "" }),
	).rejects.toThrow("That name is taken in this org.");
});

test("setup creates the owner's private workspace", async () => {
	const owner = await h.setupOwner();
	const visible = await visibleWorkspaces(h.services.database.db, owner.id);
	expect(visible.map((w) => [w.orgSlug, w.name, w.private])).toEqual([
		["acme", "owner", true],
	]);
});

test("visibleWorkspaces hides another member's private workspace", async () => {
	const owner = await h.setupOwner();
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	await createWorkspace(...deps(), owner.orgId, {
		name: "shared",
		description: "",
	});
	const seen = await visibleWorkspaces(h.services.database.db, ann.id);
	expect(seen.map((w) => w.name).sort()).toEqual(["ann", "shared"]);
});

test("accepting an invite creates the member's private workspace", async () => {
	const owner = await h.setupOwner();
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	const seen = await visibleWorkspaces(h.services.database.db, ann.id);
	expect(seen.find((w) => w.private)?.name).toBe("ann");
});

test("ensurePrivateWorkspace is idempotent and avoids name clashes", async () => {
	const owner = await h.setupOwner();
	await createWorkspace(...deps(), owner.orgId, {
		name: "bob",
		description: "",
	});
	const user = { id: owner.id, name: "Bob" };
	const first = await ensurePrivateWorkspace(...deps(), owner.orgId, user);
	const again = await ensurePrivateWorkspace(...deps(), owner.orgId, user);
	expect(first.id).toBe(again.id);
});

test("recordReads upserts and lastReads returns the latest hash", async () => {
	const owner = await h.setupOwner();
	const [ws] = await visibleWorkspaces(h.services.database.db, owner.id);
	if (!ws) throw new Error("no workspace");
	const db = h.services.database.db;
	const row = { workspaceId: ws.id, path: "a.md", readerKey: "r1" };
	await recordReads(db, [{ ...row, hash: "one" }]);
	await recordReads(db, [{ ...row, hash: "two" }]);
	expect(await lastReads(db, ws.id, "r1", ["a.md", "b.md"])).toEqual(
		new Map([["a.md", "two"]]),
	);
});
