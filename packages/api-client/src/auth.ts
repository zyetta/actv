import type { AppType } from "@actv/api";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import {
	organizationClient,
	twoFactorClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { hc } from "hono/client";

// No baseURL: in the browser it calls /api/auth on the page's own origin, which the app proxies to api.
export const authClient = createAuthClient({
	plugins: [twoFactorClient(), organizationClient(), oauthProviderClient()],
});

export type Session = typeof authClient.$Infer.Session;
export type SessionUser = Session["user"];

// Relative, so the browser calls its own origin and the app's proxy forwards to api.
export const api = hc<AppType>("/");
