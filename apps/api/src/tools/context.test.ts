import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../../test/harness.ts";
import type { Caller } from "../caller.ts";
import { runBash } from "../shell/run.ts";
import { createWorkspace } from "../workspace/workspaces.ts";
import { buildContext } from "./context.ts";
import { saveDocument } from "./save.ts";

let h: Awaited<ReturnType<typeof harness>>;
let caller: Caller;
let orgId: string;

beforeEach(async () => {
	h = await harness();
	const owner = await h.setupOwner();
	orgId = owner.orgId;
	await createWorkspace(h.services.database.db, h.services.store, owner.orgId, {
		name: "shared",
		description: "Team work",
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

const handover = (title: string) =>
	saveDocument(h.services, caller, {
		workspace: "shared",
		kind: "handover",
		title,
		description: `${title} handover`,
		body: "## Goal\n",
	});

test("context without a workspace lists visible workspaces and open handovers", async () => {
	const { path } = await handover("Import");
	const text = await buildContext(h.services, caller, {});
	expect(text).toContain("## Workspaces");
	expect(text).toContain("/acme/owner - Owner's scratchpad (private)");
	expect(text).toContain("/acme/shared - Team work");
	expect(text).toContain("## Open handovers");
	expect(text).toContain(`${path} - Import (from claude.ai,`);
	expect(text).toContain("## Recent changes");
});

test("context for a workspace includes AGENTS.md and index.md", async () => {
	await handover("Import");
	const text = await buildContext(h.services, caller, { workspace: "shared" });
	expect(text).toContain("## AGENTS.md\n# shared");
	expect(text).toContain("## Index\n# Index");
	expect(text).toContain("Import handover");
	expect(text).not.toContain("/acme/owner");
});

test("picked-up handovers are not listed as open", async () => {
	const { path } = await handover("Import");
	await runBash(h.services, caller, `handover pickup ${path}`);
	const text = await buildContext(h.services, caller, {});
	expect(text).not.toContain(`${path} - Import`);
});

test("context skips handovers with unreadable frontmatter", async () => {
	await runBash(
		h.services,
		caller,
		"printf -- '---\\ntype: [\\n---\\n' > /acme/shared/handovers/bad.md",
	);
	await handover("Good");
	const text = await buildContext(h.services, caller, {});
	const handovers =
		text.split("## Open handovers")[1]?.split("## Recent changes")[0] ?? "";
	expect(handovers).toContain("Good (from");
	expect(handovers).not.toContain("bad.md");
});

test("a workspace without a description says so", async () => {
	await createWorkspace(h.services.database.db, h.services.store, orgId, {
		name: "bare",
		description: "",
	});
	const text = await buildContext(h.services, caller, {});
	expect(text).toContain(
		"/acme/bare - (no description; set one with describe)",
	);
});
