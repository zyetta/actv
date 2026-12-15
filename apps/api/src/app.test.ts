import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { harness, testUrls } from "../test/harness.ts";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => {
	h = await harness();
});
afterAll(async () => {
	await h.close();
});

test("/healthz", async () => {
	const response = await h.app.request("/healthz");
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ status: "ok" });
});

describe("mcp", () => {
	test("challenges a request without a token, pointing at the resource metadata", async () => {
		const response = await h.app.request("/mcp", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
		});
		expect(response.status).toBe(401);
		expect(response.headers.get("www-authenticate")).toContain(
			"resource_metadata=",
		);
	});

	test("publishes protected resource metadata for the MCP endpoint", async () => {
		const response = await h.app.request(
			"/.well-known/oauth-protected-resource",
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			resource: testUrls.mcpResource,
		});
	});
});

test("an agent can register itself as an OAuth client", async () => {
	const response = await h.app.request("/api/auth/oauth2/register", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			client_name: "Codex",
			redirect_uris: ["http://127.0.0.1:1455/callback"],
			token_endpoint_auth_method: "none",
		}),
	});
	expect(response.status).toBe(201);
	expect(((await response.json()) as { client_id: string }).client_id).toEqual(
		expect.any(String),
	);
});
