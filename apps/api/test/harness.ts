import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { member } from "@actv/db";
import { openTestDatabase } from "@actv/db/testing";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app.ts";
import { type Services, startServices } from "../src/context.ts";
import { urls } from "../src/urls.ts";
import { DiskStore } from "../src/workspace/disk-store.ts";

export const testUrls = urls({
	PLATFORM_URL: "http://localhost:3000",
});

export function cookieOf(response: Response) {
	return response.headers
		.getSetCookie()
		.map((c) => c.split(";")[0])
		.join("; ");
}

export async function harness() {
	const services: Services = await startServices(
		openTestDatabase(),
		testUrls,
		new DiskStore({ root: mkdtempSync(join(tmpdir(), "actv-store-")) }),
	);
	const app = createApp(() => Promise.resolve(services));

	async function setupOwner(email = "owner@example.com") {
		const password = "correct horse battery";
		const code = services.setup.code;
		if (!code) throw new Error("setup already done in this harness");
		const response = await app.request("/api/setup", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin: testUrls.platform,
			},
			body: JSON.stringify({
				code,
				email,
				password,
				name: "Owner",
				org: "Acme",
			}),
		});
		if (response.status !== 201)
			throw new Error(`setup ${response.status}: ${await response.text()}`);
		const { id } = (await response.json()) as { id: string };
		const signIn = await app.request("/api/auth/sign-in/email", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin: testUrls.platform,
			},
			body: JSON.stringify({ email, password }),
		});
		if (!signIn.ok) throw new Error(`sign-in ${signIn.status}`);
		const [membership] = await services.database.db
			.select({ orgId: member.organizationId })
			.from(member)
			.where(eq(member.userId, id));
		if (!membership) throw new Error("owner has no org");
		return { id, cookie: cookieOf(signIn), orgId: membership.orgId };
	}

	const json = (body: unknown, headers: Record<string, string> = {}) => ({
		method: "POST",
		headers: {
			"content-type": "application/json",
			origin: testUrls.platform,
			...headers,
		},
		body: JSON.stringify(body),
	});

	async function addMember(
		owner: { cookie: string; orgId: string },
		email: string,
		name: string,
	) {
		const password = "correct horse battery";
		const invited = await app.request(
			"/api/auth/organization/invite-member",
			json(
				{ email, role: "member", organizationId: owner.orgId },
				{ cookie: owner.cookie },
			),
		);
		if (!invited.ok) throw new Error(`invite ${invited.status}`);
		const { id: invitationId } = (await invited.json()) as { id: string };
		const signUp = await app.request(
			"/api/auth/sign-up/email",
			json({ email, password, name }, { "x-invitation-id": invitationId }),
		);
		if (!signUp.ok) throw new Error(`sign-up ${signUp.status}`);
		const cookie = cookieOf(signUp);
		const accepted = await app.request(
			"/api/auth/organization/accept-invitation",
			json({ invitationId }, { cookie }),
		);
		if (!accepted.ok) throw new Error(`accept ${accepted.status}`);
		const { user } = (await signUp.json()) as { user: { id: string } };
		return { id: user.id, cookie };
	}

	return {
		app,
		addMember,
		services,
		setupOwner,
		close: () => services.database.close(),
	};
}
