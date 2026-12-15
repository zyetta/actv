import { posix } from "node:path";

export class InvalidPathError extends Error {
	constructor(input: string) {
		super(`invalid path: ${JSON.stringify(input)}`);
		this.name = "InvalidPathError";
	}
}

export function normalizePath(input: string): string {
	if (input.includes("\0")) throw new InvalidPathError(input);
	const resolved = posix
		.normalize(input.replace(/^\/+/, ""))
		.replace(/\/$/, "");
	if (
		resolved === "" ||
		resolved === "." ||
		resolved === ".." ||
		resolved.startsWith("../") ||
		resolved.split("/").includes(".git") ||
		resolved.split("/").some((part) => Buffer.byteLength(part) > 255)
	)
		throw new InvalidPathError(input);
	return resolved;
}
