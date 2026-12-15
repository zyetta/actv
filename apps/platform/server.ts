import { join } from "node:path";
import { isApiPath, proxyToApi } from "@actv/api-client/proxy";

// Built by `vite build`, so it does not exist when the typechecker runs.
const serverEntry = "./dist/server/server.js";
const handler: { fetch(request: Request): Response | Promise<Response> } = (
	await import(serverEntry)
).default;
const clientDir = join(import.meta.dir, "dist", "client");
const port = Number(process.env.PORT ?? 3000);

Bun.serve({
	port,
	async fetch(request) {
		const { pathname } = new URL(request.url);
		if (isApiPath(pathname)) return proxyToApi(request);
		if (pathname !== "/" && !pathname.includes("..")) {
			const file = Bun.file(join(clientDir, pathname));
			if (await file.exists()) {
				const immutable = pathname.startsWith("/assets/");
				return new Response(file, {
					headers: immutable
						? { "cache-control": "public, max-age=31536000, immutable" }
						: {},
				});
			}
		}
		return handler.fetch(request);
	},
});

console.info(`platform listening on ${port}`);
