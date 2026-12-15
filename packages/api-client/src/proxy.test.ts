import { afterAll, beforeAll, expect, test } from "vitest";
import { apiUrl, isApiPath, proxyToApi } from "./proxy.ts";

let upstream: ReturnType<typeof Bun.serve>;
beforeAll(() => {
	upstream = Bun.serve({
		port: 0,
		fetch: async (request) =>
			Response.json(
				{
					url: request.url,
					method: request.method,
					host: request.headers.get("x-forwarded-host"),
					proto: request.headers.get("x-forwarded-proto"),
					body: await request.text(),
				},
				{ status: 201, headers: { "content-encoding": "identity" } },
			),
	});
});
afterAll(() => {
	upstream.stop(true);
});

test.each([
	["/api/v1/orgs", true],
	["/mcp", true],
	["/.well-known/oauth-protected-resource", true],
	["/", false],
	["/connect", false],
	["/apiary", false],
])("isApiPath(%j) is %j", (path, expected) => {
	expect(isApiPath(path)).toBe(expected);
});

test("apiUrl defaults to the local api and drops a trailing slash", () => {
	expect(apiUrl({})).toBe("http://localhost:3100");
	expect(apiUrl({ API_URL: "http://api:3100/" })).toBe("http://api:3100");
});

test("proxyToApi forwards the path, query, body and original host", async () => {
	const response = await proxyToApi(
		new Request("https://actv.example.com/api/v1/x?page=2", {
			method: "POST",
			body: "hello",
		}),
		`http://localhost:${upstream.port}`,
	);
	expect(response.status).toBe(201);
	expect(response.headers.get("content-encoding")).toBeNull();
	expect(await response.json()).toEqual({
		url: `http://localhost:${upstream.port}/api/v1/x?page=2`,
		method: "POST",
		host: "actv.example.com",
		proto: "https",
		body: "hello",
	});
});
