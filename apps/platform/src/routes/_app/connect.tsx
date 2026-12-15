import { Button } from "@actv/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckIcon, CopyIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

export const Route = createFileRoute("/_app/connect")({
	staticData: { title: "Connect" },
	component: Connect,
});

function useMcpAddress() {
	return useQuery({
		queryKey: ["mcp-address"],
		queryFn: async () => {
			const response = await fetch("/.well-known/oauth-protected-resource");
			if (!response.ok) throw new Error("Could not load the MCP address.");
			return ((await response.json()) as { resource: string }).resource;
		},
		staleTime: Number.POSITIVE_INFINITY,
	});
}

function CopyField({ label, value }: { label: string; value: string }) {
	const [copied, setCopied] = useState(false);
	async function copy() {
		await navigator.clipboard.writeText(value);
		setCopied(true);
		setTimeout(() => setCopied(false), 1500);
	}
	return (
		<div className="flex min-w-0 border border-foreground bg-card">
			<code className="min-w-0 flex-1 overflow-x-auto px-3 py-2.5 font-mono text-sm whitespace-nowrap">
				{value}
			</code>
			<Button
				type="button"
				onClick={copy}
				aria-label={`Copy ${label}`}
				className="h-auto shrink-0"
			>
				{copied ? <CheckIcon /> : <CopyIcon />}
				{copied ? "Copied" : "Copy"}
			</Button>
		</div>
	);
}

function Client({ name, children }: { name: string; children: ReactNode }) {
	return (
		<section className="grid gap-4 border-foreground px-5 not-first:border-t py-6 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-8">
			<h2 className="pt-2 text-lg font-semibold">{name}</h2>
			<div className="grid min-w-0 gap-3 text-sm">{children}</div>
		</section>
	);
}

function Unreachable({ app }: { app: string }) {
	return (
		<p className="border-l-4 border-warning py-1 pl-3">
			{app} can't reach localhost.
		</p>
	);
}

function Connect() {
	const address = useMcpAddress();
	const url = address.data;
	const local = url ? /^http:\/\/(localhost|127\.0\.0\.1)\b/.test(url) : false;

	if (address.isError)
		return <p className="text-destructive">{address.error.message}</p>;
	if (!url) return <p className="text-muted-foreground">Loading…</p>;

	return (
		<div className="border border-foreground bg-background">
			<Client name="MCP address">
				<CopyField label="the MCP address" value={url} />
			</Client>
			<Client name="Claude Code">
				<CopyField
					label="the Claude Code command"
					value={`claude mcp add --transport http actv ${url}`}
				/>
				<p>
					Then run <code className="font-mono">/mcp</code>, pick actv, choose
					Authenticate.
				</p>
			</Client>
			<Client name="claude.ai">
				<p>
					Settings, Connectors, Add custom connector, then paste the address.
					Claude Desktop and the phone app pick it up.
				</p>
				{local && <Unreachable app="claude.ai" />}
			</Client>
			<Client name="ChatGPT">
				<p>
					Settings, Apps & Connectors, Advanced settings, turn on Developer
					mode. Then Create, paste the address and choose OAuth.
				</p>
				{local && <Unreachable app="ChatGPT" />}
			</Client>
			<Client name="Codex">
				<CopyField
					label="the Codex command"
					value={`codex mcp add actv --url ${url}`}
				/>
				<CopyField label="the Codex sign-in" value="codex mcp login actv" />
			</Client>
			<Client name="Cursor">
				<CopyField
					label="the Cursor config"
					value={JSON.stringify({ mcpServers: { actv: { url } } })}
				/>
				<p>
					Add to <code className="font-mono">~/.cursor/mcp.json</code>, then
					sign in from Settings, MCP.
				</p>
			</Client>
			<Client name="VS Code">
				<CopyField
					label="the VS Code command"
					value={`code --add-mcp '${JSON.stringify({ name: "actv", type: "http", url })}'`}
				/>
			</Client>
			<Client name="Gemini CLI">
				<CopyField
					label="the Gemini CLI command"
					value={`gemini mcp add --transport http actv ${url}`}
				/>
				<p>
					Then run <code className="font-mono">/mcp auth actv</code>.
				</p>
			</Client>
			<Client name="Other agents">
				<p>Any MCP client with streamable HTTP and OAuth: paste the address.</p>
			</Client>
		</div>
	);
}
