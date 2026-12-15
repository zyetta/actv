import type { AppType } from "@actv/api";
import { hc } from "hono/client";
import { apiUrl } from "./proxy.ts";

// For server-side rendering: calls api directly, as the browser's user, by passing their cookie on.
export function apiClient(cookie: string | undefined) {
	return hc<AppType>(apiUrl(), {
		headers: cookie ? { cookie } : {},
	});
}
