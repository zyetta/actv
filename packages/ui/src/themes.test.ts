import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const styles = join(import.meta.dirname, "styles");
const themeFiles = readdirSync(join(styles, "themes")).filter((f) =>
	f.endsWith(".css"),
);
const read = (...parts: string[]) => readFileSync(join(...parts), "utf8");

function declared(css: string, selector: string) {
	const body = css.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
	return new Set(
		[...body.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1] as string),
	);
}

describe("themes", () => {
	const base = read(styles, "base.css");
	const used = new Set(
		[...base.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1] as string),
	);
	used.add("--header-height");

	test.each(themeFiles)("%s defines every variable base.css uses", (file) => {
		const root = declared(read(styles, "themes", file), ":root");
		expect([...used].filter((name) => !root.has(name))).toEqual([]);
	});
});

describe("components take every colour from the theme", () => {
	const dirs = [
		join(import.meta.dirname, "components"),
		join(
			import.meta.dirname,
			"..",
			"..",
			"..",
			"apps",
			"platform",
			"src",
			"components",
		),
		join(
			import.meta.dirname,
			"..",
			"..",
			"..",
			"apps",
			"platform",
			"src",
			"routes",
		),
	];
	const files = dirs.flatMap((dir) =>
		readdirSync(dir, { recursive: true, encoding: "utf8" })
			.filter((f) => f.endsWith(".tsx"))
			.map((f) => join(dir, f)),
	);

	test.each(files)("%s has no raw colour", (file) => {
		expect(readFileSync(file, "utf8")).not.toMatch(
			/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i,
		);
	});
});

describe("clickable things show a pointer", () => {
	const base = readFileSync(join(styles, "base.css"), "utf8");
	test.each([
		"button",
		'[role="button"]',
		'[role="tab"]',
		'[role="checkbox"]',
		'[role="switch"]',
		'[role="option"]',
		'[role="menuitem"]',
		"label[for]",
		"summary",
	])("%s", (selector) => {
		const rule =
			base.match(/:is\(([^{]*)\)\s*\{\s*cursor: pointer;/)?.[1] ?? "";
		expect(rule).toContain(selector);
	});
});
