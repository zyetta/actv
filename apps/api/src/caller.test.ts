import { expect, test } from "vitest";
import { sourceOf } from "./caller.ts";

test.each([
	["https://claude.ai/oauth/x", "Claude", "claude"],
	["https://claude.ai/oauth/x", null, "claude.ai"],
	["abc", "Claude Code", "claude-code"],
	["abc", null, "abc"],
	["abc", "  ", "abc"],
])("sourceOf(%j, %j) is %j", (clientId, name, expected) => {
	expect(sourceOf(clientId, name)).toBe(expected);
});
