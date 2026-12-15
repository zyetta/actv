import { user } from "@actv/db";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import type { Services } from "./context.ts";
import { mcpRoute } from "./mcp.ts";
import { createOwnerOrg, saveOwner } from "./owner.ts";
import { workspaceRoutes } from "./workspaces.routes.ts";

const setupBody = z.object({
	code: z.string(),
	email: z.email(),
	password: z.string(),
	name: z.string().trim().min(1),
	org: z.string().trim().optional(),
});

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
		.get("/api/setup", (c) =>
			c.json({ pending: c.var.services.setup.code !== undefined }),
		)
		.post("/api/setup", async (c) => {
			const { auth, database, setup } = c.var.services;
			const parsed = setupBody.safeParse(await c.req.json().catch(() => null));
			if (!parsed.success)
				return c.json(
					{ error: parsed.error.issues[0]?.message ?? "Invalid setup" },
					400,
				);
			if ((await database.db.$count(user)) > 0) {
				setup.clear();
				return c.json({ error: "Setup is already done." }, 409);
			}
			if (!setup.matches(parsed.data.code))
				return c.json({ error: "Wrong setup code." }, 403);
			setup.clear();
			const { email, password, name, org } = parsed.data;
			const owner = await saveOwner(auth, { email, password, name });
			await createOwnerOrg(auth, owner.id, org || name);
			return c.json({ id: owner.id }, 201);
		})
		.get("/.well-known/*", (c) => c.var.services.auth.handler(c.req.raw))
		.route("/api/v1/orgs", workspaceRoutes)
		.post("/mcp", (c) => mcpRoute(c.var.services, c.req.raw));
}

export type AppType = ReturnType<typeof createApp>;
