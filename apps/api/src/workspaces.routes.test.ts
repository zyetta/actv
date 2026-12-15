import { workspaces } from "@actv/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { harness, testUrls } from "../test/harness.ts";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => {
	h = await harness();
});
afterEach(async () => {
	await h.close();
});

const call = (cookie: string, path: string, body?: unknown) =>
	h.app.request(path, {
		method: body === undefined ? "GET" : "POST",
		headers: {
			cookie,
			"content-type": "application/json",
			origin: testUrls.platform,
		},
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});

test("lists shared workspaces and only my private one", async () => {
	const owner = await h.setupOwner();
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	expect(
		(
			await call(owner.cookie, `/api/v1/orgs/${owner.orgId}/workspaces`, {
				name: "shared",
				description: "Team",
				private: false,
			})
		).status,
	).toBe(201);
	const response = await call(
		ann.cookie,
		`/api/v1/orgs/${owner.orgId}/workspaces`,
	);
	expect(response.status).toBe(200);
	const { workspaces } = (await response.json()) as {
		workspaces: { name: string; private: boolean; expiresAfterDays?: number }[];
	};
	expect(
		workspaces.map((w) => [w.name, w.private, w.expiresAfterDays]),
	).toEqual([
		["ann", true, 30],
		["shared", false, undefined],
	]);
});

test("a non-member gets 403", async () => {
	const owner = await h.setupOwner();
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	const beta = await h.services.auth.api.createOrganization({
		body: { name: "Beta", slug: "beta", userId: ann.id },
	});
	const response = await call(
		owner.cookie,
		`/api/v1/orgs/${beta?.id}/workspaces`,
	);
	expect(response.status).toBe(403);
});

test("creating a duplicate name gives 409", async () => {
	const owner = await h.setupOwner();
	const path = `/api/v1/orgs/${owner.orgId}/workspaces`;
	const body = { name: "x", description: "", private: false };
	await call(owner.cookie, path, body);
	const again = await call(owner.cookie, path, body);
	expect(again.status).toBe(409);
	expect(await again.json()).toEqual({
		error: "That name is taken in this org.",
	});
});

test("needs a session", async () => {
	const owner = await h.setupOwner();
	expect(
		(await call("", `/api/v1/orgs/${owner.orgId}/workspaces`)).status,
	).toBe(401);
});

test("pages the workspace list", async () => {
	const owner = await h.setupOwner();
	const path = `/api/v1/orgs/${owner.orgId}/workspaces`;
	for (const name of ["a", "b", "c"])
		await call(owner.cookie, path, { name, description: "", private: false });
	const response = await call(owner.cookie, `${path}?page=2&pageSize=2`);
	const body = (await response.json()) as {
		workspaces: { name: string }[];
		total: number;
		page: number;
		pageSize: number;
	};
	expect(body.total).toBe(4);
	expect([body.page, body.pageSize]).toEqual([2, 2]);
	const all = (await (await call(owner.cookie, path)).json()) as {
		workspaces: { name: string }[];
	};
	expect(body.workspaces).toEqual(all.workspaces.slice(2, 4));
});

test("lists a workspace's files a page at a time and previews one", async () => {
	const owner = await h.setupOwner();
	const base = `/api/v1/orgs/${owner.orgId}/workspaces`;
	await call(owner.cookie, base, {
		name: "team",
		description: "",
		private: false,
	});
	const files = await call(owner.cookie, `${base}/team/files?pageSize=1`);
	expect(files.status).toBe(200);
	const listed = (await files.json()) as {
		files: { path: string; size: number; changedAt: string | null }[];
		total: number;
	};
	expect(listed.total).toBe(2);
	expect(listed.files.map((f) => f.path)).toEqual(["AGENTS.md"]);
	expect(listed.files[0]?.changedAt).toEqual(expect.any(String));

	const preview = await call(owner.cookie, `${base}/team/file?path=index.md`);
	expect(await preview.json()).toEqual({
		path: "index.md",
		size: 8,
		hash: expect.any(String),
		binary: false,
		content: "# Index\n",
	});
});

test("someone else's private workspace and bad paths are refused", async () => {
	const owner = await h.setupOwner();
	await h.addMember(owner, "ann@example.com", "Ann");
	const base = `/api/v1/orgs/${owner.orgId}/workspaces`;
	expect((await call(owner.cookie, `${base}/ann/files`)).status).toBe(404);
	expect(
		(await call(owner.cookie, `${base}/ann/file?path=index.md`)).status,
	).toBe(404);
	const mine = (await call(owner.cookie, base)).json() as Promise<{
		workspaces: { name: string; private: boolean }[];
	}>;
	const own = (await mine).workspaces.find((w) => w.private)?.name;
	expect(
		(await call(owner.cookie, `${base}/${own}/file?path=../x`)).status,
	).toBe(400);
	expect(
		(await call(owner.cookie, `${base}/${own}/file?path=nope.md`)).status,
	).toBe(404);
});

const send = (cookie: string, method: string, path: string, body?: unknown) =>
	h.app.request(path, {
		method,
		headers: {
			cookie,
			"content-type": "application/json",
			origin: testUrls.platform,
		},
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});

test("edits a workspace's description", async () => {
	const owner = await h.setupOwner();
	const base = `/api/v1/orgs/${owner.orgId}/workspaces`;
	await call(owner.cookie, base, {
		name: "team",
		description: "",
		private: false,
	});
	const edited = await send(owner.cookie, "PATCH", `${base}/team`, {
		description: "Shared notes",
	});
	expect(edited.status).toBe(200);
	const { workspaces } = (await (await call(owner.cookie, base)).json()) as {
		workspaces: { name: string; description: string }[];
	};
	expect(workspaces.find((w) => w.name === "team")?.description).toBe(
		"Shared notes",
	);
});

test("only an owner or admin deletes a shared workspace", async () => {
	const owner = await h.setupOwner();
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	const base = `/api/v1/orgs/${owner.orgId}/workspaces`;
	await call(owner.cookie, base, {
		name: "team",
		description: "",
		private: false,
	});
	expect((await send(ann.cookie, "DELETE", `${base}/team`)).status).toBe(403);
	expect((await send(owner.cookie, "DELETE", `${base}/team`)).status).toBe(204);
	expect((await call(owner.cookie, `${base}/team/files`)).status).toBe(404);
});

test("a member deletes their own private workspace", async () => {
	const owner = await h.setupOwner();
	const ann = await h.addMember(owner, "ann@example.com", "Ann");
	const base = `/api/v1/orgs/${owner.orgId}/workspaces`;
	expect((await send(ann.cookie, "DELETE", `${base}/ann`)).status).toBe(204);
	expect((await call(ann.cookie, `${base}/ann/files`)).status).toBe(404);
});

test("saves a file, and edits it only from the version that was read", async () => {
	const owner = await h.setupOwner();
	const base = `/api/v1/orgs/${owner.orgId}/workspaces`;
	await call(owner.cookie, base, {
		name: "team",
		description: "",
		private: false,
	});
	const file = `${base}/team/file`;
	const created = await send(owner.cookie, "PUT", file, {
		path: "notes/a.md",
		content: "one",
		previous: null,
	});
	expect(created.status).toBe(201);
	const { hash } = (await created.json()) as { hash: string };
	expect(
		(
			await send(owner.cookie, "PUT", file, {
				path: "notes/a.md",
				content: "clash",
				previous: null,
			})
		).status,
	).toBe(409);
	const edited = await send(owner.cookie, "PUT", file, {
		path: "notes/a.md",
		content: "two",
		previous: hash,
	});
	expect(edited.status).toBe(200);
	const stale = await send(owner.cookie, "PUT", file, {
		path: "notes/a.md",
		content: "three",
		previous: hash,
	});
	expect(stale.status).toBe(409);
	const preview = (await (
		await call(owner.cookie, `${file}?path=notes/a.md`)
	).json()) as { content: string; hash: string };
	expect(preview.content).toBe("two");
	expect(preview.hash).not.toBe(hash);
});

test("deleting a file moves it to the trash", async () => {
	const owner = await h.setupOwner();
	const base = `/api/v1/orgs/${owner.orgId}/workspaces`;
	await call(owner.cookie, base, {
		name: "team",
		description: "",
		private: false,
	});
	expect(
		(await send(owner.cookie, "DELETE", `${base}/team/file?path=index.md`))
			.status,
	).toBe(204);
	const { files } = (await (
		await call(owner.cookie, `${base}/team/files`)
	).json()) as { files: { path: string }[] };
	expect(files.map((f) => f.path)).toEqual(["AGENTS.md"]);
	expect(
		(await call(owner.cookie, `${base}/team/file?path=.trash/index.md`)).status,
	).toBe(200);
});

test("removing a member deletes their private workspace", async () => {
	const owner = await h.setupOwner();
	await h.addMember(owner, "ann@example.com", "Ann");
	const removed = await send(
		owner.cookie,
		"POST",
		"/api/auth/organization/remove-member",
		{ memberIdOrEmail: "ann@example.com", organizationId: owner.orgId },
	);
	expect(removed.status).toBe(200);
	const rows = await h.services.database.db
		.select({ name: workspaces.name })
		.from(workspaces)
		.where(eq(workspaces.orgId, owner.orgId));
	expect(rows.map((r) => r.name)).not.toContain("ann");
});
