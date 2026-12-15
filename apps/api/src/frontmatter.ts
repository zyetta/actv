import { parse, stringify } from "yaml";

const BLOCK = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function parseFrontmatter(
	text: string,
): { data: Record<string, unknown>; body: string } | undefined {
	const match = BLOCK.exec(text);
	if (!match) return undefined;
	try {
		const data = parse(match[1] ?? "");
		if (!data || typeof data !== "object" || Array.isArray(data))
			return undefined;
		return {
			data: data as Record<string, unknown>,
			body: text.slice(match[0].length),
		};
	} catch {
		return undefined;
	}
}

export function withFrontmatter(
	data: Record<string, unknown>,
	body: string,
): string {
	return `---\n${stringify(data).trimEnd()}\n---\n${body}`;
}
