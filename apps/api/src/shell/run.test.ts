import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../../test/harness.ts";
import type { Caller } from "../caller.ts";
import { createWorkspace, visibleWorkspaces } from "../workspace/workspaces.ts";
import { runBash } from "./run.ts";

let h: Awaited<ReturnType<typeof harness>>;
let owner: Awaited<ReturnType<typeof h.setupOwner>>;
let a: Caller;
let b: Caller;

const callerFor = (userId: string, userName: string): Caller => ({
	userId,
	userName,
	clientId: "client-1",
	source: "test-client",
	readerKey: `${userId}#client-1`,
});

beforeEach(async () => {
	h = await harness();
	owner = await h.setupOwner();
	await createWorkspace(h.services.database.db, h.services.store, owner.orgId, {
		name: "shared",
		description: "",
	});
	a = callerFor(owner.id, "Owner");
	b = callerFor(owner.id, "Owner");
});
afterEach(async () => {
	await h.close();
});

const run = (caller: Caller, command: string, limits?: { timeMs?: number }) =>
	runBash(h.services, caller, command, limits);

async function stored(name: string, path: string) {
	const ws = (await visibleWorkspaces(h.services.database.db, owner.id)).find(
		(w) => w.name === name,
	);
	if (!ws) throw new Error(`no workspace ${name}`);
	const bytes = await h.services.store.read(ws.id, path);
	return bytes ? new TextDecoder().decode(bytes) : undefined;
}

test("ls / lists the caller's orgs and ls /<org> their workspaces", async () => {
	expect((await run(a, "ls /")).text).toContain("acme");
	const listing = (await run(a, "ls /acme")).text;
	expect(listing).toContain("owner");
	expect(listing).toContain("shared");
});

test("writes a new file and it shows in history with the caller's source", async () => {
	const result = await run(a, "echo hello > /acme/shared/notes.md");
	expect(result.isError).toBe(false);
	expect(result.text).toContain("[saved] /acme/shared/notes.md");
	expect(await stored("shared", "notes.md")).toBe("hello\n");
	const ws = (await visibleWorkspaces(h.services.database.db, owner.id)).find(
		(w) => w.name === "shared",
	);
	const [latest] = await h.services.store.history(ws?.id ?? "");
	expect(latest?.source).toBe("test-client");
	expect(latest?.author).toBe("Owner");
});

test("two sessions of one client: a stale write is rejected", async () => {
	await run(a, "echo one > /acme/shared/n.md");
	await run(a, "cat /acme/shared/n.md");
	await run(b, "cat /acme/shared/n.md && echo two > /acme/shared/n.md");
	const result = await run(a, "echo three > /acme/shared/n.md");
	expect(result.isError).toBe(true);
	expect(result.text).toContain(
		"[rejected] /acme/shared/n.md: changed since you last read it",
	);
	expect(result.text).toContain("two");
	expect(await stored("shared", "n.md")).toBe("two\n");
});

test("rejects overwriting a file never read", async () => {
	await run(a, "echo one > /acme/shared/n.md");
	const result = await run(b, "echo two > /acme/shared/n.md");
	expect(result.text).toContain("read it before changing it");
	expect(await stored("shared", "n.md")).toBe("one\n");
});

test("one rejected change rejects the whole call", async () => {
	await run(a, "echo one > /acme/shared/existing.md");
	const result = await run(
		b,
		"echo x > /acme/shared/new.md; echo y > /acme/shared/existing.md",
	);
	expect(result.isError).toBe(true);
	expect(await stored("shared", "new.md")).toBeUndefined();
});

test("rm moves the file to .trash", async () => {
	await run(a, "echo bye > /acme/shared/old.md");
	const result = await run(
		a,
		"cat /acme/shared/old.md > /dev/null; rm /acme/shared/old.md",
	);
	expect(result.isError).toBe(false);
	expect(await stored("shared", "old.md")).toBeUndefined();
	expect(await stored("shared", ".trash/old.md")).toBe("bye\n");
});

test("AGENTS.md is read-only", async () => {
	const result = await run(
		a,
		"cat /acme/shared/AGENTS.md > /dev/null; echo x > /acme/shared/AGENTS.md",
	);
	expect(result.text).toContain("AGENTS.md is read-only for agents");
	expect(await stored("shared", "AGENTS.md")).toContain("# shared");
});

test("refuses links", async () => {
	const result = await run(a, "ln -s / /acme/shared/root");
	expect(result.text).toMatch(/\[exit [1-9]/);
	expect(await stored("shared", "root")).toBeUndefined();
});

test("cannot see outside the virtual tree", async () => {
	const result = await run(a, "cat /etc/passwd");
	expect(result.text).toMatch(/\[exit [1-9]/);
	expect(result.text).not.toContain("root:");
});

test("discards writes when the call times out", async () => {
	const result = await run(
		a,
		"echo x > /acme/shared/t.md; while true; do :; done",
		{
			timeMs: 200,
		},
	);
	expect(result.isError).toBe(true);
	expect(await stored("shared", "t.md")).toBeUndefined();
});

test("output is capped near 40 KB", async () => {
	const result = await run(a, "yes 0123456789 | head -c 200000");
	expect(result.text.length).toBeLessThan(42 * 1024);
});

test("another member's private workspace is invisible", async () => {
	await run(a, "echo secret > /acme/owner/s.md");
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	const result = await run(
		callerFor(ann.id, "Ann"),
		"ls /acme; cat /acme/owner/s.md",
	);
	expect(result.text).toContain("ann");
	expect(result.text).not.toContain("secret");
	expect(result.text).toMatch(/\[exit [1-9]/);
});

test("orgs you are not in are invisible", async () => {
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	await h.services.auth.api.createOrganization({
		body: { name: "Beta", slug: "beta", userId: ann.id },
	});
	const result = await run(a, "ls /beta");
	expect(result.text).toMatch(/\[exit [1-9]/);
});

test("mv from a private workspace into a shared one moves the file", async () => {
	await run(a, "echo draft > /acme/owner/d.md");
	const result = await run(
		a,
		"cat /acme/owner/d.md > /dev/null; mv /acme/owner/d.md /acme/shared/d.md",
	);
	expect(result.isError).toBe(false);
	expect(await stored("shared", "d.md")).toBe("draft\n");
	expect(await stored("owner", "d.md")).toBeUndefined();
});

test("mkdir at the org level creates a shared workspace", async () => {
	const result = await run(a, "mkdir /acme/projects");
	expect(result.isError).toBe(false);
	expect(result.text).toContain("[created] /acme/projects");
	const ws = (await visibleWorkspaces(h.services.database.db, owner.id)).find(
		(w) => w.name === "projects",
	);
	expect(ws?.private).toBe(false);
	expect(await stored("projects", "AGENTS.md")).toBeTruthy();
});

test("moving a private file into a new org folder creates the workspace and shares it", async () => {
	await run(a, "echo plan > /acme/owner/plan.md");
	const result = await run(
		a,
		"cat /acme/owner/plan.md > /dev/null; mkdir -p /acme/actv/handovers && mv /acme/owner/plan.md /acme/actv/handovers/",
	);
	expect(result.isError).toBe(false);
	expect(result.text).toContain("[created] /acme/actv");
	expect(await stored("actv", "handovers/plan.md")).toBe("plan\n");
	expect(await stored("owner", "plan.md")).toBeUndefined();
});

test("a folder name that can't be a workspace is refused", async () => {
	const result = await run(
		a,
		"mkdir -p /acme/Bad_Name && echo x > /acme/Bad_Name/a.md",
	);
	expect(result.text).toContain("[rejected] /acme/Bad_Name");
	expect(
		(await visibleWorkspaces(h.services.database.db, owner.id)).map(
			(w) => w.name,
		),
	).not.toContain("Bad_Name");
});

test("a file straight under the org root is still discarded", async () => {
	const result = await run(a, "echo x > /acme/loose.md");
	expect(result.text).toContain("[discarded] /acme/loose.md");
});

async function summaries(name: string) {
	const ws = (await visibleWorkspaces(h.services.database.db, owner.id)).find(
		(w) => w.name === name,
	);
	if (!ws) throw new Error(`no workspace ${name}`);
	return (await h.services.store.history(ws.id)).map((e) => e.summary);
}

test("history describes what changed, not the command that ran", async () => {
	await run(a, 'L=$(echo hi) && echo "$L" > /acme/shared/a.md');
	await run(
		a,
		"cat /acme/shared/a.md > /dev/null; echo more >> /acme/shared/a.md",
	);
	await run(a, "cat /acme/shared/a.md > /dev/null; rm /acme/shared/a.md");
	expect((await summaries("shared")).slice(0, 3)).toEqual([
		"removed a.md",
		"edited a.md",
		"saved a.md",
	]);
});

test("a move between workspaces is described on both sides", async () => {
	await run(a, "echo plan > /acme/owner/plan.md");
	await run(
		a,
		"cat /acme/owner/plan.md > /dev/null; mv /acme/owner/plan.md /acme/shared/plan.md",
	);
	expect((await summaries("owner"))[0]).toBe(
		"moved plan.md to /acme/shared/plan.md",
	);
	expect((await summaries("shared"))[0]).toBe(
		"moved in plan.md from /acme/owner",
	);
});

test("a move inside one workspace is one entry", async () => {
	await run(a, "echo x > /acme/shared/a.md");
	await run(
		a,
		"cat /acme/shared/a.md > /dev/null; mkdir -p /acme/shared/notes && mv /acme/shared/a.md /acme/shared/notes/a.md",
	);
	expect((await summaries("shared"))[0]).toBe("moved a.md to notes/a.md");
});

test("many changes are summarised", async () => {
	await run(a, "for n in 1 2 3 4 5; do echo $n > /acme/shared/f$n.md; done");
	expect((await summaries("shared"))[0]).toBe(
		"saved f1.md, f2.md, f3.md and 2 more",
	);
});

test("handover pickup is labelled as such", async () => {
	await h.services.store.commit(
		(await visibleWorkspaces(h.services.database.db, owner.id)).find(
			(w) => w.name === "shared",
		)?.id ?? "",
		[
			{
				kind: "write",
				path: "handovers/h.md",
				content: new TextEncoder().encode(
					"---\ntype: handover\nstatus: open\n---\nbody\n",
				),
			},
		],
		{ source: "test", author: "T", summary: "seed" },
	);
	await run(a, "handover pickup /acme/shared/handovers/h.md");
	expect((await summaries("shared"))[0]).toBe(
		"picked up handover handovers/h.md",
	);
});

test("describe sets a workspace's description", async () => {
	const result = await run(
		a,
		'describe /acme/shared "Product notes and handovers"',
	);
	expect(result.isError).toBe(false);
	const ws = (await visibleWorkspaces(h.services.database.db, owner.id)).find(
		(w) => w.name === "shared",
	);
	expect(ws?.description).toBe("Product notes and handovers");
});
