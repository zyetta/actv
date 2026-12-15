import { expect, test } from "vitest";
import { InvalidPathError, normalizePath } from "./paths.ts";

test("strips the leading slash and dot segments", () => {
	expect(normalizePath("/notes/a.md")).toBe("notes/a.md");
	expect(normalizePath("notes/./a.md")).toBe("notes/a.md");
	expect(normalizePath("a/b/../c.md")).toBe("a/c.md");
});

test.each(["../x", "a/../../x", "a/.git/config", ".git", "a\0b", "", "/", "."])(
	"rejects %j",
	(input) => {
		expect(() => normalizePath(input)).toThrow(InvalidPathError);
	},
);
