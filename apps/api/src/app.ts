import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { Services } from "./context.ts";
import { mcpRoute } from "./mcp.ts";
import { StorageFullError } from "./workspace/store.ts";
import { workspaceRoutes } from "./workspaces.routes.ts";

type Env = { Variables: { services: Services } };

export function createApp(services: () => Promise<Services>) {
	const withServices = createMiddleware<Env>(async (c, next) => {
		c.set("services", await services());
		await next();
	});

	return new Hono<Env>()
		.get("/healthz", async (c) => {
			try {
				await services();
				return c.json({ status: "ok" as const });
			} catch (error) {
				return c.json(
					{ status: "error" as const, error: (error as Error).message },
					503,
				);
			}
		})
		.use(withServices)
		.on(["GET", "POST"], "/api/auth/*", (c) =>
			c.var.services.auth.handler(c.req.raw),
		)
		.get("/.well-known/*", (c) => c.var.services.auth.handler(c.req.raw))
		.route("/api/v1/orgs", workspaceRoutes)
		.post("/mcp", (c) => mcpRoute(c.var.services, c.req.raw))
		.onError((error, c) => {
			if (error instanceof HTTPException) return error.getResponse();
			if (error instanceof StorageFullError)
				return c.json({ error: error.message }, 413);
			console.error(error);
			return c.json({ error: "Something went wrong." }, 500);
		});
}

export type AppType = ReturnType<typeof createApp>;
