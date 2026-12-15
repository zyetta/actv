import { describe, expect, test } from "vitest";
import { themeFromCookie } from "./theme.ts";

describe("themeFromCookie", () => {
	test.each([
		undefined,
		null,
		"",
		"theme=blue",
		"theme=darker",
		"theme=light",
		"other=dark",
	])("%j is light", (header) => {
		expect(themeFromCookie(header)).toBe("light");
	});

	test.each(["theme=dark", "a=1; theme=dark", "theme=dark; b=2"])(
		"%j is dark",
		(header) => {
			expect(themeFromCookie(header)).toBe("dark");
		},
	);
});
