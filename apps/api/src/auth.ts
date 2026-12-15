import { type Database, invitation, schema } from "@actv/db";
import { cimd } from "@better-auth/cimd";

import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { jwt, organization, twoFactor } from "better-auth/plugins";
import { and, eq, gt } from "drizzle-orm";
import {
	type CaptchaVerifier,
	guard,
	turnstileVerifier,
} from "./auth-guard.ts";
import {
	inviteEmail,
	LINK_HOURS,
	type OutboundEmail,
	resetPasswordEmail,
	verifyEmail,
} from "./email.ts";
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

export interface AuthOptions {
	env?: NodeJS.ProcessEnv;
	onJoin?: (joined: JoinedOrg) => Promise<void>;
	onLeave?: (left: { orgId: string; userId: string }) => Promise<void>;
	onDeleteUser?: (userId: string) => Promise<void>;
	sendEmail?: (email: OutboundEmail) => Promise<void>;
	verifyCaptcha?: CaptchaVerifier;
}

const emailOf = (body: unknown) => {
	const email = (body as { email?: unknown } | undefined)?.email;
	return typeof email === "string" ? email.trim().toLowerCase() : null;
};

export function createAuth(
	database: Pick<Database, "db">,
	origins: Urls = urls(),
	{
		env = process.env,
		onJoin = async () => {},
		onLeave = async () => {},
		onDeleteUser = async () => {},
		sendEmail,
		verifyCaptcha = turnstileVerifier(env),
	}: AuthOptions = {},
) {
	const pendingInvite = async (invitationId: string | null, email: string) => {
		if (!invitationId) return false;
		const [pending] = await database.db
			.select({ id: invitation.id })
			.from(invitation)
			.where(
				and(
					eq(invitation.id, invitationId),
					eq(invitation.email, email),
					eq(invitation.status, "pending"),
					gt(invitation.expiresAt, new Date()),
				),
			);
		return Boolean(pending);
	};

	return betterAuth({
		appName: "actv",
		baseURL: origins.platform,
		trustedOrigins: [origins.platform],
		...(env.ACTV_TRUST_CLOUDFLARE === "1"
			? { advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } } }
			: {}),
		database: drizzleAdapter(database.db, { provider: "pg", schema }),
		session: { expiresIn: 30 * 24 * HOUR },
		emailAndPassword: {
			enabled: true,
			minPasswordLength: 12,
			revokeSessionsOnPasswordReset: true,
			// Without a mail provider nobody could ever verify, so a self-hosted instance without one skips the step.
			requireEmailVerification: Boolean(sendEmail),
			resetPasswordTokenExpiresIn: LINK_HOURS.reset * HOUR,
			...(sendEmail
				? {
						sendResetPassword: async ({ user, url }) =>
							sendEmail(resetPasswordEmail(user.email, url)),
					}
				: {}),
		},
		emailVerification: {
			sendOnSignUp: Boolean(sendEmail),
			autoSignInAfterVerification: true,
			expiresIn: LINK_HOURS.verify * HOUR,
			...(sendEmail
				? {
						sendVerificationEmail: async ({ user, url }) =>
							sendEmail(verifyEmail(user.email, url)),
					}
				: {}),
		},
		user: {
			deleteUser: {
				enabled: true,
				beforeDelete: async (user) => onDeleteUser(user.id),
			},
		},
		databaseHooks: {
			user: {
				create: {
					// An invite link names one address, so signing up through it proves the address as a verification email would.
					before: async (user, ctx) =>
						(await pendingInvite(
							ctx?.headers?.get("x-invitation-id") ?? null,
							user.email.toLowerCase(),
						))
							? { data: { ...user, emailVerified: true } }
							: undefined,
				},
			},
		},
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (ctx.path === "/oauth2/register") return asNativeWhenLoopback(ctx);
				await guard(
					database.db,
					ctx.path,
					{ headers: ctx.headers, email: emailOf(ctx.body) },
					verifyCaptcha,
					env,
				);
			}),
		},
		// Stored in the database so every api instance counts the same requests; on in production only.
		rateLimit: {
			storage: "database",
			customRules: {
				"/two-factor/verify-totp": { window: 15 * MINUTE, max: 10 },
				"/organization/invite-member": { window: HOUR, max: 30 },
			},
		},
		// The JWT plugin's own token route and header hand out session JWTs signed with the access-token key.
		disabledPaths: ["/token"],
		plugins: [
			twoFactor(),
			organization({
				organizationLimit: 5,
				sendInvitationEmail: async ({ id, email, inviter, organization }) => {
					await sendEmail?.(
						inviteEmail(email, `${origins.platform}/invite/${id}`, {
							inviter: inviter.user.name,
							org: organization.name,
						}),
					);
				},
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
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;
