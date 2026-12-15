import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../../test/harness.ts";
import type { Caller } from "../caller.ts";
import { parseFrontmatter } from "../frontmatter.ts";
import { createWorkspace, visibleWorkspaces } from "../workspace/workspaces.ts";
import { runBash } from "./run.ts";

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
		source: "claude-code",
		readerKey: `${owner.id}#c#-`,
	};
});
afterEach(async () => {
	await h.close();
});

const run = (command: string) => runBash(h.services, caller, command);

async function stored(path: string) {
	const ws = (
		await visibleWorkspaces(h.services.database.db, caller.userId)
	).find((w) => w.name === "shared");
	const bytes = await h.services.store.read(ws?.id ?? "", path);
	return bytes ? new TextDecoder().decode(bytes) : undefined;
}

const handover = `---
type: handover
title: Import
status: open
picked_up_by: ""
---
## Goal
`;

test("history shows the save that created the workspace", async () => {
	const result = await run("history /acme/shared");
	expect(result.text).toMatch(
		/^[0-9a-f]{7} \S+ \/acme\/shared actv via actv: created workspace$/m,
	);
});

test("history with no path covers every workspace", async () => {
	await run("echo x > /acme/shared/a.md");
	const text = (await run("history")).text;
	expect(text).toContain("/acme/shared Owner via claude-code: saved a.md");
	expect(text.match(/created workspace/g)).toHaveLength(2);
});

test("restore brings back the previous content", async () => {
	await run("echo old > /acme/shared/a.md");
	const [first] = (await run("history /acme/shared/a.md")).text.split(" ");
	await run("cat /acme/shared/a.md > /dev/null; echo new > /acme/shared/a.md");
	const result = await run(`restore /acme/shared/a.md ${first}`);
	expect(result.isError).toBe(false);
	expect(await stored("a.md")).toBe("old\n");
});

test("restore of an unknown version exits 1", async () => {
	const result = await run("restore /acme/shared/a.md deadbee");
	expect(result.text).toContain("no such version of /acme/shared/a.md");
	expect(result.text).toContain("[exit 1]");
});

test("handover pickup sets status and picked_up_by", async () => {
	await run(`cat > /acme/shared/handovers/h.md <<'EOF'\n${handover}EOF`);
	const result = await run("handover pickup /acme/shared/handovers/h.md");
	expect(result.isError).toBe(false);
	const data = parseFrontmatter((await stored("handovers/h.md")) ?? "")?.data;
	expect(data?.status).toBe("picked-up");
	expect(data?.picked_up_by).toBe("claude-code");
});

test("handover done on a non-handover exits 1", async () => {
	await run("echo plain > /acme/shared/p.md");
	const result = await run("handover done /acme/shared/p.md");
	expect(result.text).toContain("not a handover");
	expect(result.text).toContain("[exit 1]");
});

test("parseFrontmatter returns undefined for broken YAML", () => {
	expect(parseFrontmatter("---\na: [\n---\nbody")).toBeUndefined();
	expect(parseFrontmatter("no block")).toBeUndefined();
	expect(parseFrontmatter("---\na: 1\n---\nbody\n")).toEqual({
		data: { a: 1 },
		body: "body\n",
	});
});
