import { authLimits, type Db } from "@actv/db";
import { APIError } from "better-auth/api";
import { sql } from "drizzle-orm";

interface Limit {
	name: string;
	max: number;
	windowSeconds: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const LIMITS = {
	signupIp: { name: "signup:ip", max: 5, windowSeconds: HOUR },
	loginIp: { name: "login:ip", max: 30, windowSeconds: 15 * MINUTE },
	loginEmail: { name: "login:email", max: 10, windowSeconds: 15 * MINUTE },
	resetIp: { name: "reset:ip", max: 10, windowSeconds: HOUR },
	resetEmail: { name: "reset:email", max: 3, windowSeconds: HOUR },
	verifyIp: { name: "verify:ip", max: 10, windowSeconds: HOUR },
	verifyEmail: { name: "verify:email", max: 3, windowSeconds: HOUR },
	tokenIp: { name: "token:ip", max: 20, windowSeconds: HOUR },
} satisfies Record<string, Limit>;

interface Rule {
	limits: readonly (readonly [Limit, "ip" | "email"])[];
	captcha: boolean;
}

// Per-email limits stop the "send me a link" endpoints being aimed at someone else's inbox.
export const guardedPaths: Record<string, Rule> = {
	"/sign-up/email": { limits: [[LIMITS.signupIp, "ip"]], captcha: true },
	"/sign-in/email": {
		limits: [
			[LIMITS.loginIp, "ip"],
			[LIMITS.loginEmail, "email"],
		],
		captcha: false,
	},
	"/request-password-reset": {
		limits: [
			[LIMITS.resetIp, "ip"],
			[LIMITS.resetEmail, "email"],
		],
		captcha: true,
	},
	"/send-verification-email": {
		limits: [
			[LIMITS.verifyIp, "ip"],
			[LIMITS.verifyEmail, "email"],
		],
		captcha: false,
	},
	"/verify-email": { limits: [[LIMITS.tokenIp, "ip"]], captcha: false },
	"/reset-password": { limits: [[LIMITS.tokenIp, "ip"]], captcha: false },
};

// A fixed window per key, counted in one upsert so concurrent requests and separate api instances agree.
export async function hitLimit(
	db: Db,
	limit: Limit,
	subject: string,
): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
	const expired = sql`${authLimits.windowStart} <= now() - make_interval(secs => ${limit.windowSeconds})`;
	const [row] = await db
		.insert(authLimits)
		.values({
			key: `${limit.name}:${subject}`,
			windowStart: sql`now()`,
			count: 1,
		})
		.onConflictDoUpdate({
			target: authLimits.key,
			set: {
				count: sql`case when ${expired} then 1 else ${authLimits.count} + 1 end`,
				windowStart: sql`case when ${expired} then now() else ${authLimits.windowStart} end`,
			},
		})
		.returning({
			count: authLimits.count,
			windowStart: authLimits.windowStart,
		});
	if (!row || row.count <= limit.max) return { ok: true };
	const ends = new Date(row.windowStart).getTime() + limit.windowSeconds * 1000;
	return {
		ok: false,
		retryAfterSeconds: Math.max(1, Math.ceil((ends - Date.now()) / 1000)),
	};
}

export function clientIp(
	headers: Headers | null | undefined,
	env: NodeJS.ProcessEnv = process.env,
): string | null {
	// Only Cloudflare's header can be trusted, and only when every request comes through Cloudflare.
	if (env.ACTV_TRUST_CLOUDFLARE !== "1") return null;
	return headers?.get("cf-connecting-ip")?.trim() || null;
}

export type CaptchaVerifier = (
	token: string | undefined,
	ip: string | null,
) => Promise<"passed" | "failed" | "not_configured">;

export function turnstileVerifier(
	env: NodeJS.ProcessEnv = process.env,
): CaptchaVerifier {
	return async (token, ip) => {
		const secret = env.TURNSTILE_SECRET_KEY?.trim();
		if (!secret) return "not_configured";
		if (!token) return "failed";
		const body = new URLSearchParams({ secret, response: token });
		if (ip) body.set("remoteip", ip);
		try {
			const response = await fetch(
				"https://challenges.cloudflare.com/turnstile/v0/siteverify",
				{ method: "POST", body, signal: AbortSignal.timeout(10_000) },
			);
			const result = (await response.json()) as { success?: boolean };
			return result.success === true ? "passed" : "failed";
		} catch (error) {
			console.error("turnstile:", error);
			return "failed";
		}
	};
}

function refuse(code: string, message: string, retryAfter?: number) {
	return new APIError(
		code === "rate_limited" ? "TOO_MANY_REQUESTS" : "FORBIDDEN",
		{ code, message },
		retryAfter ? { "retry-after": String(retryAfter) } : undefined,
	);
}

export async function guard(
	db: Db,
	path: string,
	request: { headers?: Headers | null | undefined; email: string | null },
	verifyCaptcha: CaptchaVerifier,
	env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
	const rule = guardedPaths[path];
	if (!rule) return;
	const ip = clientIp(request.headers, env);
	for (const [limit, on] of rule.limits) {
		const subject = on === "ip" ? ip : request.email;
		if (!subject) continue;
		const result = await hitLimit(db, limit, subject);
		if (!result.ok)
			throw refuse(
				"rate_limited",
				"Too many attempts. Wait a while and try again.",
				result.retryAfterSeconds,
			);
	}
	if (!rule.captcha) return;
	const verdict = await verifyCaptcha(
		request.headers?.get("x-captcha-response") ?? undefined,
		ip,
	);
	if (verdict !== "failed") return;
	throw refuse("captcha_failed", "The captcha check failed. Try again.");
}
