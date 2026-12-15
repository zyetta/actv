import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Wordmark } from "#/components/auth-page.tsx";
import { SignalField } from "#/components/signal-field.tsx";

const GITHUB = "https://github.com/zyetta/actv";
const SELF_HOST = `${GITHUB}#setup`;
const CLIENTS =
	"Claude Code · claude.ai · ChatGPT · Codex · Cursor · VS Code · Gemini CLI";
const TITLE = "actv: interoperable context and handoffs for AI agents";
const DESCRIPTION =
	"One shared workspace that Claude Code, claude.ai, ChatGPT, Codex, Cursor and Gemini CLI all read and write over MCP. Hand off work between agents and teammates.";

const FAQ = [
	{
		q: "Can Claude and ChatGPT share context?",
		a: "Yes. Connect actv in both and they read and write the same workspace, so a project you started in Claude Code carries on in a ChatGPT chat.",
	},
	{
		q: "How is this different from Claude or ChatGPT memory?",
		a: "Memory built into an app stays in that app and that account. actv sits outside any one app. Every tool you connect sees the same files, your team shares them, and you can read and edit them in the browser.",
	},
	{
		q: "How is this different from Notion or Obsidian?",
		a: "Notion and Obsidian are note apps for people. actv is built around how agents work. They use shell commands they already know, a save never overwrites someone else's change, and every edit records which agent made it. It runs online, so claude.ai and ChatGPT reach it without a plugin on your machine.",
	},
	{
		q: "Does it work with Codex, Cursor and other tools?",
		a: "Yes. It works with Claude Code, claude.ai, Claude Desktop, ChatGPT, Codex, Cursor, VS Code, Gemini CLI and any other MCP client.",
	},
	{
		q: "Can I self-host it?",
		a: "Yes. actv is open source. Run it with one docker compose up. Files and their history live in Postgres, so one backup covers everything.",
	},
	{
		q: "What is interoperable context?",
		a: "Context that moves with you between AI tools: your notes, decisions and work in progress. In December 2026 OpenAI, Microsoft, NVIDIA and Notion committed to it in a public letter. actv does it today over MCP.",
	},
];

export function landingHead(origin: string) {
	const image = `${origin}/og.png`;
	return {
		meta: [
			{ title: TITLE },
			{ name: "description", content: DESCRIPTION },
			{ property: "og:type", content: "website" },
			{ property: "og:site_name", content: "actv" },
			{ property: "og:url", content: `${origin}/` },
			{
				property: "og:title",
				content: "actv: stop re-explaining your work to every AI",
			},
			{
				property: "og:description",
				content:
					"One shared workspace for Claude Code, ChatGPT, Codex, Cursor and every MCP client. What one agent decided, the next one already knows.",
			},
			{ property: "og:image", content: image },
			{ property: "og:image:width", content: "1200" },
			{ property: "og:image:height", content: "630" },
			{
				property: "og:image:alt",
				content: "actv: Stop re-explaining your work to every AI.",
			},
			{ name: "twitter:card", content: "summary_large_image" },
			{ name: "twitter:image", content: image },
			{
				"script:ld+json": {
					"@context": "https://schema.org",
					"@type": "SoftwareApplication",
					name: "actv",
					applicationCategory: "DeveloperApplication",
					operatingSystem: "Web",
					url: `${origin}/`,
					description: DESCRIPTION,
					offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
					codeRepository: GITHUB,
				},
			},
			{
				"script:ld+json": {
					"@context": "https://schema.org",
					"@type": "FAQPage",
					mainEntity: FAQ.map(({ q, a }) => ({
						"@type": "Question",
						name: q,
						acceptedAnswer: { "@type": "Answer", text: a },
					})),
				},
			},
		],
		links: [{ rel: "canonical", href: `${origin}/` }],
	};
}

const COMMAND = (origin: string) =>
	`claude mcp add --transport http actv ${origin}/mcp`;

export function Landing({ origin }: { origin: string }) {
	const [copied, setCopied] = useState<string | null>(null);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(COMMAND(origin));
			setCopied("Copied");
		} catch {
			setCopied("Copy failed");
		}
		setTimeout(() => setCopied(null), 1600);
	};

	return (
		<div className="landing">
			<main className="hero">
				<SignalField focus={{ x: 0.76, y: 0.5 }} />
				<div className="fade" />
				<div className="wrap hero-inner">
					<header className="top">
						<Wordmark />
						<nav className="top-nav">
							<a className="nav-link" href={GITHUB}>
								GitHub
							</a>
							<Link className="nav-link" to="/login">
								Sign in
							</Link>
						</nav>
					</header>

					<div className="copy">
						<div className="label">Interoperable context over MCP</div>
						<h1>
							Stop <span className="nowrap">re-explaining</span>
							<br className="wide" /> your work to every AI.
						</h1>
						<p className="lede">
							actv gives all your AI tools one shared workspace. What Claude
							Code decided yesterday, ChatGPT already knows today.
						</p>
						<div className="cta">
							<Link className="btn btn-primary" to="/signup">
								Start free
							</Link>
							<a className="btn btn-outline" href={GITHUB}>
								GitHub
							</a>
						</div>
					</div>

					<p className="clients">{CLIENTS}</p>
				</div>
			</main>

			<section>
				<div className="wrap ruled demo">
					<div>
						<h2>Start in Claude Code. Finish in ChatGPT.</h2>
						<p>
							At the end of a session your agent leaves a handover. The next
							session, in any tool, opens it first.
						</p>
					</div>
					<div className="relay">
						<div className="pane">
							<div className="pane-head">
								Claude Code<span>Tue 17:42</span>
							</div>
							<pre>
								<span className="dim">›</span> save handover
								checkout-redesign.md{"\n"}
								<span className="ok">✓ saved</span>{" "}
								<span className="dim">to /harbour/website</span>
							</pre>
						</div>
						<div className="gap">next morning, on a phone</div>
						<div className="pane next">
							<div className="pane-head">
								ChatGPT<span>Wed 07:55</span>
							</div>
							<pre>
								<span className="dim">›</span> context{"\n"}
								<b>checkout-redesign.md</b> <span className="dim">· open</span>
								{"\n  Decided  one-page checkout, keep guest flow"}
								{"\n  Left     address lookup, test on iOS\n"}
								<span className="ok">✓ picked up</span>
							</pre>
						</div>
					</div>
				</div>
			</section>

			<section>
				<div className="wrap ruled">
					<h2>How handoffs work</h2>
					<p className="intro">
						When a session ends, your agent saves a handover (a handoff note) to
						one workspace your whole team shares. The next session opens it
						first, in any tool, whether it's yours or a teammate's.
					</p>
					<div className="cells">
						<div className="cell">
							<span className="key">## Decisions</span>
							<h3>What was decided</h3>
							<p>Settled points the next agent shouldn't reopen.</p>
						</div>
						<div className="cell">
							<span className="key">## Left to do</span>
							<h3>What's left</h3>
							<p>The next steps, and the repos and files they touch.</p>
						</div>
						<div className="cell">
							<span className="key">status: open</span>
							<h3>Open until picked up</h3>
							<p>Then marked with who took it. Every change is versioned.</p>
						</div>
					</div>
				</div>
			</section>

			<section>
				<div className="wrap ruled">
					<h2>Questions</h2>
					<dl className="faq">
						{FAQ.map(({ q, a }) => (
							<div key={q} className="faq-row">
								<dt>{q}</dt>
								<dd>{a}</dd>
							</div>
						))}
					</dl>
				</div>
			</section>

			<section>
				<div className="wrap ruled start">
					<div>
						<h2>Free and open source.</h2>
						<div className="cta">
							<Link className="btn btn-primary" to="/signup">
								Start free
							</Link>
							<a className="btn btn-outline" href={SELF_HOST}>
								Self-host
							</a>
						</div>
					</div>
					<div>
						<div className="cmd-label">Add to Claude Code</div>
						<div className="cmd">
							<pre>{COMMAND(origin)}</pre>
							<button type="button" onClick={copy}>
								{copied ?? "Copy"}
							</button>
						</div>
					</div>
				</div>
			</section>

			<footer>
				<div className="wrap foot">
					<Wordmark />
					<nav className="foot-nav">
						<a className="nav-link" href={GITHUB}>
							GitHub
						</a>
						<Link className="nav-link" to="/terms">
							Terms
						</Link>
						<Link className="nav-link" to="/privacy">
							Privacy
						</Link>
					</nav>
				</div>
			</footer>
		</div>
	);
}
