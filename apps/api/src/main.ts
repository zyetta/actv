import { createApp } from "./app.ts";
import { lazyServices } from "./context.ts";

const services = lazyServices();
const app = createApp(services);
const port = Number(process.env.PORT ?? 3100);

Bun.serve({ port, fetch: app.fetch });
console.info(`api listening on ${port}`);
services().catch((error) => console.error("api:", error));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.once(signal, async () => {
		await (await services().catch(() => undefined))?.database.close();
		process.exit(0);
	});
}
