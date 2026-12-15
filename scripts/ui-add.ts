import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { $, Glob } from "bun";

const SHADCN = "shadcn@4.23.0";
const root = join(import.meta.dir, "..");
const args = process.argv.slice(2);
const toApp = args[0] === "--app";
const items = toApp ? args.slice(1) : args;

if (items.length === 0) {
	console.error(
		"usage: bun run ui:add <component…>          atoms into packages/ui\n" +
			"       bun run ui:add --app <block…>    blocks into apps/platform",
	);
	process.exit(1);
}

function installedVersion(name: string, workspace: string): string {
	for (const base of [workspace, root]) {
		try {
			return JSON.parse(
				readFileSync(join(base, "node_modules", name, "package.json"), "utf8"),
			).version;
		} catch {}
	}
	throw new Error(`${name} is not installed; run bun install and retry`);
}

const cwd = join(root, toApp ? "apps/platform" : "packages/ui");
await $`yes N | bunx ${SHADCN} add ${items}`.cwd(cwd).nothrow();

const sourceDirs = ["packages/ui/src", "apps/platform/src"];
const changed: string[] = [];
for (const dir of sourceDirs) {
	for await (const file of new Glob("**/*.tsx").scan(join(root, dir))) {
		const path = join(root, dir, file);
		const text = readFileSync(path, "utf8");
		// shadcn 4.23 rewrites the utils import to an unrelated npm package called "cn".
		const fixed = text.replaceAll(
			/from ["']cn["']/g,
			'from "@actv/ui/lib/utils"',
		);
		if (fixed !== text) {
			writeFileSync(path, fixed);
			changed.push(path);
		}
	}
}

for (const pkg of ["packages/ui/package.json", "apps/platform/package.json"]) {
	const path = join(root, pkg);
	const json = JSON.parse(readFileSync(path, "utf8"));
	delete json.dependencies?.cn;
	for (const [name, range] of Object.entries<string>(json.dependencies ?? {})) {
		if (/^[\^~]|^\d+$/.test(range)) {
			json.dependencies[name] = installedVersion(name, join(root, pkg, ".."));
		}
	}
	writeFileSync(path, `${JSON.stringify(json, null, "\t")}\n`);
}

const basePath = join(root, "packages/ui/src/styles/base.css");
const base = readFileSync(basePath, "utf8");
const injected = [...base.matchAll(/\n(?::root|\.dark)\s*\{[^}]*\}\n?/g)];
if (injected.length > 0) {
	// shadcn writes default colours into the css file it is given; values belong in the theme files.
	const names = new Set(
		injected.flatMap((m) =>
			[...m[0].matchAll(/(--[\w-]+)\s*:/g)].map((n) => n[1]),
		),
	);
	writeFileSync(
		basePath,
		`${injected.reduce((css, m) => css.replace(m[0], "\n"), base).trimEnd()}\n`,
	);
	console.log(
		`\nRemoved shadcn's default values from base.css for: ${[...names].join(", ")}\n` +
			"Any of these the themes don't define yet must be added to every file in packages/ui/src/styles/themes/.",
	);
}

await $`bun install`.cwd(root).quiet();
await $`bunx biome check --write ${sourceDirs}`.cwd(root).nothrow().quiet();
console.log(
	`\nFixed the cn import in ${changed.length} file(s) and pinned new dependencies.\n` +
		"Check new versions are at least two weeks old before committing.",
);
