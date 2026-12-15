import type { SessionUser } from "@actv/api-client";
import { apiUrl } from "@actv/api-client/proxy";
import { themeFromCookie } from "@actv/ui/theme";
import { createServerFn } from "@tanstack/react-start";
import { getRequest, getRequestHeader } from "@tanstack/react-start/server";
import { requestOrigin } from "#/server/origin.ts";

export const getShell = createServerFn({ method: "GET" }).handler(async () => {
	const cookie = getRequestHeader("cookie");
	const clientIp = getRequestHeader("cf-connecting-ip");
	const response = await fetch(`${apiUrl()}/api/auth/get-session`, {
		headers: {
			...(cookie ? { cookie } : {}),
			// Without the visitor's IP, the api's rate limiter puts every page render in one shared bucket.
			...(clientIp ? { "cf-connecting-ip": clientIp } : {}),
		},
	});
	const session = response.ok
		? ((await response.json()) as { user: SessionUser } | null)
		: null;
	return {
		theme: themeFromCookie(cookie),
		user: session?.user ?? null,
		origin: requestOrigin(getRequest()),
		turnstileSiteKey: process.env.TURNSTILE_SITE_KEY?.trim() || null,
	};
});
