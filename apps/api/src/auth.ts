import { type Database, invitation, schema } from "@actv/db";
import { cimd } from "@better-auth/cimd";

import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { captcha, jwt, organization, twoFactor } from "better-auth/plugins";
import { and, eq, gt } from "drizzle-orm";
import { fetchClientMetadata } from "./metadata-fetch.ts";
import { type Urls, urls } from "./urls.ts";
import { isSafeOrgSlug } from "./workspace/workspaces.ts";

const UNSAFE_SLUG =
	"Org slugs are lowercase letters, digits and dashes, up to 40 characters.";

export const mcpScopes = ["openid", "profile", "offline_access", "workspace"];

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export interface JoinedOrg {
	orgId: string;
	user: { id: string; name: string };
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

// CLI agents register localhost callbacks without naming themselves native, and the provider treats unnamed clients as web apps, which may not use localhost.
function asNativeWhenLoopback(ctx: { body?: Record<string, unknown> }) {
	const body = ctx.body;
	const uris = body?.redirect_uris;
	if (
		!body ||
		body.application_type ||
		!Array.isArray(uris) ||
		uris.length === 0
	)
		return;
	const loopback = uris.every((uri) => {
		try {
			return LOOPBACK.has(new URL(String(uri)).hostname);
		} catch {
			return false;
		}
	});
	if (loopback)
		return {
			context: { ...ctx, body: { ...body, application_type: "native" } },
		};
}

export function createAuth(
	database: Pick<Database, "db">,
	origins: Urls = urls(),
	env: NodeJS.ProcessEnv = process.env,
	onJoin: (joined: JoinedOrg) => Promise<void> = async () => {},
	onLeave: (left: {
		orgId: string;
		userId: string;
	}) => Promise<void> = async () => {},
) {
	const turnstileSecret = env.TURNSTILE_SECRET_KEY;

	return betterAuth({
		appName: "actv",
		baseURL: origins.platform,
		trustedOrigins: [origins.platform],
		database: drizzleAdapter(database.db, { provider: "pg", schema }),
		session: { expiresIn: 30 * 24 * HOUR },
		emailAndPassword: {
			enabled: true,
			minPasswordLength: 12,
			revokeSessionsOnPasswordReset: true,
		},
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (ctx.path === "/oauth2/register") return asNativeWhenLoopback(ctx);
				if (ctx.path !== "/sign-up/email") return;
				const invitationId = ctx.headers?.get("x-invitation-id");
				const email = String(ctx.body?.email ?? "")
					.trim()
					.toLowerCase();
				const [pending] = invitationId
					? await database.db
							.select({ id: invitation.id })
							.from(invitation)
							.where(
								and(
									eq(invitation.id, invitationId),
									eq(invitation.email, email),
									eq(invitation.status, "pending"),
									gt(invitation.expiresAt, new Date()),
								),
							)
					: [];
				if (!pending)
					throw new APIError("FORBIDDEN", {
						message: "Sign-up needs an invite.",
					});
			}),
		},
		// Stored in the database so every api instance counts the same requests; on in production only.
		rateLimit: {
			storage: "database",
			customRules: {
				"/sign-in/email": { window: 15 * MINUTE, max: 10 },
				"/sign-up/email": { window: HOUR, max: 5 },
				"/two-factor/verify-totp": { window: 15 * MINUTE, max: 10 },
			},
		},
		// The JWT plugin's own token route and header hand out session JWTs signed with the access-token key.
		disabledPaths: ["/token"],
		plugins: [
			twoFactor(),
			organization({
				sendInvitationEmail: async () => {},
				organizationHooks: {
					beforeCreateOrganization: async ({ organization }) => {
						if (!isSafeOrgSlug(organization.slug ?? ""))
							throw new APIError("BAD_REQUEST", { message: UNSAFE_SLUG });
					},
					beforeUpdateOrganization: async ({ organization }) => {
						if (
							organization.slug !== undefined &&
							!isSafeOrgSlug(organization.slug)
						)
							throw new APIError("BAD_REQUEST", { message: UNSAFE_SLUG });
					},
					afterCreateOrganization: async ({ organization, user }) =>
						onJoin({ orgId: organization.id, user }),
					afterAcceptInvitation: async ({ organization, user }) =>
						onJoin({ orgId: organization.id, user }),
					afterRemoveMember: async ({ organization, member }) =>
						onLeave({ orgId: organization.id, userId: member.userId }),
				},
			}),
			jwt({ disableSettingJwtHeader: true }),
			mcp({
				loginPage: "/login",
				consentPage: "/consent",
				resource: origins.mcpResource,
				scopes: mcpScopes,
				refreshTokenReuseInterval: 0,
				allowDynamicClientRegistration: true,
				allowUnauthenticatedClientRegistration: true,
			}),
			cimd({
				fetchClientMetadataResource: fetchClientMetadata,
				metadataProfile: "mcp-2026-07-28",
			}),
			...(turnstileSecret
				? [
						captcha({
							provider: "cloudflare-turnstile",
							secretKey: turnstileSecret,
							endpoints: ["/sign-up/email", "/sign-in/email"],
						}),
					]
				: []),
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;
