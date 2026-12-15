import { readFileSync } from "node:fs";

const ports: Record<string, number> = {
	"apps/api/": 3100,
	"apps/platform/": 3000,
};

// Every service runs from the same image with only the command changed; the worker serves no HTTP to check.
const command = readFileSync("/proc/1/cmdline", "utf8");
const app = Object.keys(ports).find((prefix) => command.includes(prefix));
if (!app) process.exit(0);

const port = process.env.PORT ?? ports[app];
const response = await fetch(`http://127.0.0.1:${port}/healthz`).catch(
	() => undefined,
);
process.exit(response?.ok ? 0 : 1);
