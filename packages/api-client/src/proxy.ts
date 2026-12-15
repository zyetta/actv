export const apiPrefixes = ["/api/", "/mcp", "/.well-known/"];

export function isApiPath(pathname: string): boolean {
	return apiPrefixes.some((prefix) => pathname.startsWith(prefix));
}

export function apiUrl(env: NodeJS.ProcessEnv = process.env): string {
	return (env.API_URL ?? "http://localhost:3100").replace(/\/$/, "");
}

// Bun's fetch decompresses bodies, so the upstream length and encoding no longer describe what is sent on.
const dropped = ["content-encoding", "content-length", "transfer-encoding"];

export async function proxyToApi(
	request: Request,
	target = apiUrl(),
): Promise<Response> {
	const incoming = new URL(request.url);
	const headers = new Headers(request.headers);
	headers.set("x-forwarded-host", incoming.host);
	headers.set("x-forwarded-proto", incoming.protocol.replace(":", ""));
	const upstream = await fetch(
		`${target}${incoming.pathname}${incoming.search}`,
		{
			method: request.method,
			headers,
			body: request.body,
			redirect: "manual",
			// @ts-expect-error Bun and Node require this to stream a request body.
			duplex: "half",
		},
	);
	const responseHeaders = new Headers(upstream.headers);
	for (const name of dropped) responseHeaders.delete(name);
	return new Response(upstream.body, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers: responseHeaders,
	});
}
