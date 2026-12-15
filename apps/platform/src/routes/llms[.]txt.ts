import { createFileRoute } from "@tanstack/react-router";
import { requestOrigin } from "#/server/origin.ts";

export const Route = createFileRoute("/llms.txt")({
	server: {
		handlers: {
			GET: ({ request }) => {
				const origin = requestOrigin(request);
				return new Response(
					`# actv

> Interoperable context and handoffs for AI agents. actv is one shared workspace that Claude Code, claude.ai, Claude Desktop, ChatGPT, Codex, Cursor, VS Code, Gemini CLI and any other MCP client read and write over MCP. At the end of a session an agent saves a handover (a handoff note); the next session, in any tool and for anyone on the team, opens it first.

actv is free and open source. The MCP server is at ${origin}/mcp and has three tools: \`context\` (open handovers, recent changes and reachable workspaces), \`bash\` (read, search and edit files with ordinary shell commands on a virtual filesystem) and \`save\` (save a handover, note or output). Files live at /<org>/<workspace>/<path>. Every change is versioned and attributed to the person and agent that made it.

## Links

- [Home](${origin}/): what actv is and how handoffs work
- [Create an account](${origin}/signup)
- [Source code and self-hosting](https://github.com/zyetta/actv)
- [Terms](${origin}/terms)
- [Privacy](${origin}/privacy)

## Connect

- Claude Code: \`claude mcp add --transport http actv ${origin}/mcp\`
- claude.ai and ChatGPT: add ${origin}/mcp as a custom connector and sign in.
`,
					{ headers: { "content-type": "text/plain; charset=utf-8" } },
				);
			},
		},
	},
});
