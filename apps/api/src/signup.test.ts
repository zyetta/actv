import { member, organization, user } from "@actv/db";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { cookieOf, harness, testUrls } from "../test/harness.ts";
import type { OutboundEmail } from "./email.ts";

const PASSWORD = "correct horse battery";
let close: (() => Promise<void>) | undefined;
afterEach(async () => {
	await close?.();
	close = undefined;
});

async function open(
	verdict: "passed" | "failed" | "not_configured" = "passed",
) {
	const sent: OutboundEmail[] = [];
	const h = await harness({
		sendEmail: async (email) => {
			sent.push(email);
		},
		verifyCaptcha: async () => verdict,
	});
	close = h.close;
	const post = (path: string, body: unknown, headers = {}) =>
		h.app.request(path, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin: testUrls.platform,
				...headers,
			},
			body: JSON.stringify(body),
		});
	const linkIn = (email: OutboundEmail | undefined) => {
		const url = email?.text.match(/https?:\/\/\S+/)?.[0];
		if (!url) throw new Error("no link in the email");
		const parsed = new URL(url);
		return `${parsed.pathname}${parsed.search}`;
	};
	return { ...h, sent, post, linkIn };
}

test("a stranger signs up, confirms by email and creates an org", async () => {
	const { app, post, sent, linkIn, services } = await open();
	const signUp = await post("/api/auth/sign-up/email", {
		email: "Ann@Example.com",
		password: PASSWORD,
		name: "Ann",
		callbackURL: "/",
	});
	expect(signUp.status).toBe(200);
	expect(cookieOf(signUp)).not.toContain("session_token=");

	const early = await post("/api/auth/sign-in/email", {
		email: "ann@example.com",
		password: PASSWORD,
	});
	expect(early.status).toBe(403);

	expect(sent.map((e) => [e.to, e.subject])).toEqual([
		["ann@example.com", "Confirm your actv email"],
	]);
	expect(sent[0]?.html).toContain("Confirm email");
	const verified = await app.request(linkIn(sent[0]));
	expect(verified.status).toBe(302);
	const cookie = cookieOf(verified);
	expect(cookie).toContain("session_token=");

	const created = await post(
		"/api/auth/organization/create",
		{ name: "Ann's team", slug: "anns-team" },
		{ cookie },
	);
	expect(created.status).toBe(200);
	const { id: orgId } = (await created.json()) as { id: string };
	const listed = await app.request(`/api/v1/orgs/${orgId}/workspaces`, {
		headers: { cookie },
	});
	const { workspaces } = (await listed.json()) as {
		workspaces: { private: boolean }[];
	};
	expect(workspaces.some((w) => w.private)).toBe(true);
	const [row] = await services.database.db
		.select({ verified: user.emailVerified })
		.from(user)
		.where(eq(user.email, "ann@example.com"));
	expect(row?.verified).toBe(true);
});

test("a forgotten password is reset through the emailed link", async () => {
	const { app, post, sent, linkIn } = await open();
	await post("/api/auth/sign-up/email", {
		email: "bo@example.com",
		password: PASSWORD,
		name: "Bo",
	});
	await app.request(linkIn(sent[0]));
	const asked = await post("/api/auth/request-password-reset", {
		email: "bo@example.com",
		redirectTo: "/reset",
	});
	expect(asked.status).toBe(200);
	const reset = sent.at(-1);
	expect(reset?.subject).toBe("Reset your actv password");
	const followed = await app.request(linkIn(reset));
	const token = new URL(
		followed.headers.get("location") ?? "",
		testUrls.platform,
	).searchParams.get("token");
	expect(token).toBeTruthy();
	const changed = await post("/api/auth/reset-password", {
		newPassword: "a brand new passphrase",
		token,
	});
	expect(changed.status).toBe(200);
	const signIn = await post("/api/auth/sign-in/email", {
		email: "bo@example.com",
		password: "a brand new passphrase",
	});
	expect(signIn.status).toBe(200);
});

test("an emailed invite signs up without a separate confirmation", async () => {
	const h = await open();
	const owner = await h.setupOwner();
	const invited = await h.post(
		"/api/auth/organization/invite-member",
		{ email: "cy@example.com", role: "member", organizationId: owner.orgId },
		{ cookie: owner.cookie },
	);
	const { id } = (await invited.json()) as { id: string };
	const invite = h.sent.find((e) => e.to === "cy@example.com");
	expect(invite?.subject).toBe("Owner invited you to Acme on actv");
	expect(h.linkIn(invite)).toBe(`/invite/${id}`);
	await h.post(
		"/api/auth/sign-up/email",
		{ email: "cy@example.com", password: PASSWORD, name: "Cy" },
		{ "x-invitation-id": id },
	);
	const signIn = await h.post("/api/auth/sign-in/email", {
		email: "cy@example.com",
		password: PASSWORD,
	});
	expect(signIn.status).toBe(200);
});

test("sign-up needs the captcha to pass", async () => {
	const { post } = await open("failed");
	const signUp = await post("/api/auth/sign-up/email", {
		email: "bot@example.com",
		password: PASSWORD,
		name: "Bot",
	});
	expect(signUp.status).toBe(403);
	expect(await signUp.json()).toMatchObject({ code: "captcha_failed" });
});

test("reset links to one address are capped, whoever asks", async () => {
	const { post, sent } = await open();
	const statuses = [];
	for (let i = 0; i < 4; i++)
		statuses.push(
			(
				await post("/api/auth/request-password-reset", {
					email: "victim@example.com",
				})
			).status,
		);
	expect(statuses).toEqual([200, 200, 200, 429]);
	expect(sent).toHaveLength(0);
});

test("deleting an account removes orgs nobody else is in", async () => {
	const h = await open("not_configured");
	const owner = await h.setupOwner();
	const deleted = await h.post(
		"/api/auth/delete-user",
		{ password: PASSWORD },
		{ cookie: owner.cookie },
	);
	expect(deleted.status).toBe(200);
	const db = h.services.database.db;
	expect(await db.$count(organization)).toBe(0);
	expect(await db.$count(member)).toBe(0);
}, 15_000);
