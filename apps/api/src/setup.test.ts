import { member } from "@actv/db";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { cookieOf, harness, testUrls } from "../test/harness.ts";
import { SetupGate } from "./setup.ts";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => {
	h = await harness();
});
afterEach(async () => {
	await h.close();
});

const post = (
	path: string,
	body: unknown,
	headers: Record<string, string> = {},
) =>
	h.app.request(path, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			origin: testUrls.platform,
			...headers,
		},
		body: JSON.stringify(body),
	});

const password = "correct horse battery";

function setup(code = h.services.setup.code ?? "") {
	return post("/api/setup", {
		code,
		email: "owner@example.com",
		password,
		name: "Owner",
		org: "Acme",
	});
}

test("refuses sign-up without an invite", async () => {
	const response = await post("/api/auth/sign-up/email", {
		email: "x@example.com",
		password,
		name: "X",
	});
	expect(response.status).toBe(403);
	expect(await response.json()).toMatchObject({
		message: "Sign-up needs an invite.",
	});
});

test("setup with the right code creates the owner and lets them sign in", async () => {
	expect((await setup()).status).toBe(201);
	const signIn = await post("/api/auth/sign-in/email", {
		email: "owner@example.com",
		password,
	});
	expect(signIn.status).toBe(200);
});

test("setup creates an org with the new user as owner", async () => {
	const { id } = (await (await setup()).json()) as { id: string };
	const rows = await h.services.database.db
		.select()
		.from(member)
		.where(eq(member.userId, id));
	expect(rows).toHaveLength(1);
	expect(rows[0]?.role).toBe("owner");
});

test("setup with a wrong code is refused", async () => {
	const response = await setup("AAAA-AAAA-AAAA");
	expect(response.status).toBe(403);
	expect(await response.json()).toEqual({ error: "Wrong setup code." });
});

test("setup is refused once an owner exists", async () => {
	const code = h.services.setup.code ?? "";
	await setup(code);
	const again = await setup(code);
	expect(again.status).toBe(409);
	expect(await again.json()).toEqual({ error: "Setup is already done." });
});

async function invite(email: string) {
	const owner = await h.setupOwner();
	const response = await post(
		"/api/auth/organization/invite-member",
		{ email, role: "member", organizationId: owner.orgId },
		{ cookie: owner.cookie },
	);
	expect(response.status).toBe(200);
	const { id } = (await response.json()) as { id: string };
	return { owner, invitationId: id };
}

test("an invited email can sign up and accept", async () => {
	const { owner, invitationId } = await invite("ann@example.com");
	const signUp = await post(
		"/api/auth/sign-up/email",
		{ email: "ann@example.com", password, name: "Ann" },
		{ "x-invitation-id": invitationId },
	);
	expect(signUp.status).toBe(200);
	const accept = await post(
		"/api/auth/organization/accept-invitation",
		{ invitationId },
		{ cookie: cookieOf(signUp) },
	);
	expect(accept.status).toBe(200);
	const { user: ann } = (await signUp.json()) as { user: { id: string } };
	const rows = await h.services.database.db
		.select()
		.from(member)
		.where(
			and(eq(member.userId, ann.id), eq(member.organizationId, owner.orgId)),
		);
	expect(rows).toHaveLength(1);
});

test("an invite for one email does not let another sign up", async () => {
	const { invitationId } = await invite("ann@example.com");
	const response = await post(
		"/api/auth/sign-up/email",
		{ email: "mallory@example.com", password, name: "M" },
		{ "x-invitation-id": invitationId },
	);
	expect(response.status).toBe(403);
});

test("SetupGate.matches accepts lowercase and missing dashes", () => {
	const gate = new SetupGate("ABCD-EFGH-JKLM");
	expect(gate.matches("abcdefghjklm")).toBe(true);
	expect(gate.matches("abcd-efgh-jkln")).toBe(false);
});

test("setup status says pending until an owner exists", async () => {
	const status = async () =>
		(await (await h.app.request("/api/setup")).json()) as { pending: boolean };
	expect(await status()).toEqual({ pending: true });
	await h.setupOwner();
	expect(await status()).toEqual({ pending: false });
});
