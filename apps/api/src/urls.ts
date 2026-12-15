export interface Urls {
	platform: string;
	mcpResource: string;
}

export function urls(env: NodeJS.ProcessEnv = process.env): Urls {
	const platform = (env.PLATFORM_URL ?? "http://localhost:3000").replace(
		/\/$/,
		"",
	);
	return { platform, mcpResource: `${platform}/mcp` };
}
