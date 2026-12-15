import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../../test/harness.ts";
import type { Caller } from "../caller.ts";
import { parseFrontmatter } from "../frontmatter.ts";
import { createWorkspace, visibleWorkspaces } from "../workspace/workspaces.ts";
import { saveDocument } from "./save.ts";

let h: Awaited<ReturnType<typeof harness>>;
let caller: Caller;

beforeEach(async () => {
	h = await harness();
	const owner = await h.setupOwner();
	await createWorkspace(h.services.database.db, h.services.store, owner.orgId, {
		name: "shared",
		description: "",
	});
	caller = {
		userId: owner.id,
		userName: "Owner",
		clientId: "c",
		source: "claude.ai",
		readerKey: `${owner.id}#c#-`,
	};
});
afterEach(async () => {
	await h.close();
});

async function stored(path: string) {
	const ws = (
		await visibleWorkspaces(h.services.database.db, caller.userId)
	).find((w) => w.name === "shared");
	const bytes = await h.services.store.read(ws?.id ?? "", path);
	return bytes ? new TextDecoder().decode(bytes) : undefined;
}

const today = new Date().toISOString().slice(0, 10);
const base = {
	workspace: "shared",
	title: "Import plan",
	description: "How the importer will work",
	body: "## Goal\nImport things.\n",
};

test("save output writes frontmatter and an index line", async () => {
	const { path } = await saveDocument(h.services, caller, {
		...base,
		kind: "output",
	});
	expect(path).toBe(`/acme/shared/outputs/${today}-import-plan.md`);
	const doc = parseFrontmatter(
		(await stored(`outputs/${today}-import-plan.md`)) ?? "",
	);
	expect(doc?.data).toMatchObject({
		title: "Import plan",
		description: "How the importer will work",
		tags: [],
		updated: today,
		author: "Owner",
		source: "claude.ai",
	});
	expect(doc?.body).toBe(base.body);
	expect(await stored("index.md")).toContain(
		`- outputs/${today}-import-plan.md - How the importer will work`,
	);
});

test("save handover adds type, from and status open", async () => {
	await saveDocument(h.services, caller, {
		...base,
		kind: "handover",
		repos: ["web-app"],
	});
	const doc = parseFrontmatter(
		(await stored(`handovers/${today}-import-plan.md`)) ?? "",
	);
	expect(doc?.data).toMatchObject({
		type: "handover",
		from: "claude.ai",
		status: "open",
		picked_up_by: "",
		repos: ["web-app"],
		files: [],
	});
});

test("save note goes to notes/<slug>.md", async () => {
	const { path } = await saveDocument(h.services, caller, {
		...base,
		kind: "note",
	});
	expect(path).toBe("/acme/shared/notes/import-plan.md");
});

test("save picks a free name when the slug is taken", async () => {
	await saveDocument(h.services, caller, { ...base, kind: "output" });
	const second = await saveDocument(h.services, caller, {
		...base,
		kind: "output",
	});
	expect(second.path).toBe(`/acme/shared/outputs/${today}-import-plan-2.md`);
});

test("save accepts org/workspace", async () => {
	const { path } = await saveDocument(h.services, caller, {
		...base,
		workspace: "acme/shared",
		kind: "note",
	});
	expect(path).toBe("/acme/shared/notes/import-plan.md");
});

test("save to a new workspace name creates it as a shared workspace", async () => {
	const saved = await saveDocument(h.services, caller, {
		...base,
		workspace: "acme/actv",
		kind: "note",
	});
	expect(saved.path).toBe("/acme/actv/notes/import-plan.md");
	expect(saved.created).toBe(true);
	expect(saved.workspace.private).toBe(false);
	const plain = await saveDocument(h.services, caller, {
		...base,
		workspace: "research",
		kind: "note",
	});
	expect(plain.path).toBe("/acme/research/notes/import-plan.md");
	const [entry] = await h.services.store.history(plain.workspace.id);
	expect(entry?.summary).toBe("saved note notes/import-plan.md");
});

test("save refuses an org you are not in", async () => {
	await expect(
		saveDocument(h.services, caller, {
			...base,
			workspace: "other/x",
			kind: "note",
		}),
	).rejects.toThrow("no workspace named other/x");
});
