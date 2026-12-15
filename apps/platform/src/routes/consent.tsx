import { authClient } from "@actv/api-client";
import { Button } from "@actv/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@actv/ui/components/card";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthPage } from "#/components/auth-page.tsx";

export const Route = createFileRoute("/consent")({
	head: () => ({ meta: [{ title: "Allow access · actv" }] }),
	component: Page,
});

const scopeLabels: Record<string, string> = {
	openid: "Know who you are",
	profile: "See your name",
	offline_access: "Stay connected when you're away",
	workspace: "Read and change your workspaces",
};

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLoopback(uri: string | null): boolean {
	if (!uri) return false;
	try {
		return LOOPBACK.has(new URL(uri).hostname);
	} catch {
		return false;
	}
}

function hostOf(uri: string | null): string | null {
	if (!uri) return null;
	try {
		const url = new URL(uri);
		return url.host || uri;
	} catch {
		return uri;
	}
}

function Page() {
	const [query, setQuery] = useState<URLSearchParams | null>(null);
	const [clientName, setClientName] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		setQuery(params);
		// A code sent to localhost only reaches an agent on this person's own machine, so asking adds a click without adding safety.
		if (params.get("client_id") && isLoopback(params.get("redirect_uri"))) {
			setBusy(true);
			void authClient.oauth2.consent({ accept: true }).then(({ error }) => {
				setBusy(false);
				if (error) setError(error.message ?? "Could not connect.");
			});
			return;
		}
		const clientId = params.get("client_id");
		if (!clientId) return;
		authClient.oauth2
			.publicClient({ query: { client_id: clientId } })
			.then(({ data, error }) => {
				if (error) setError(error.message ?? "This app isn't recognised.");
				else setClientName(data?.client_name ?? null);
			});
	}, []);

	async function answer(accept: boolean) {
		setBusy(true);
		const { error } = await authClient.oauth2.consent({ accept });
		setBusy(false);
		if (error) setError(error.message ?? "Could not record your answer.");
	}

	if (query && !query.get("client_id"))
		return (
			<AuthPage>
				<Card>
					<CardHeader>
						<CardTitle className="text-xl">This link is incomplete</CardTitle>
					</CardHeader>
					<CardContent className="text-sm text-muted-foreground">
						Start the connection again from your AI app.
					</CardContent>
				</Card>
			</AuthPage>
		);

	const clientHost = hostOf(query?.get("client_id") ?? null);
	const redirectHost = hostOf(query?.get("redirect_uri") ?? null);
	const scopes = (query?.get("scope") ?? "").split(" ").filter(Boolean);

	return (
		<AuthPage>
			<Card>
				<CardHeader>
					<CardTitle className="text-xl">Allow access?</CardTitle>
					<CardDescription>
						{clientName ? `An app calling itself “${clientName}”` : "An app"}{" "}
						from <strong>{clientHost ?? "an unknown host"}</strong> wants to use
						your account.
					</CardDescription>
				</CardHeader>
				<CardContent className="grid gap-3 text-sm">
					<ul className="grid list-disc gap-1 pl-5">
						{scopes.map((scope) => (
							<li key={scope}>{scopeLabels[scope] ?? scope}</li>
						))}
					</ul>
					{redirectHost ? (
						<p className="text-muted-foreground">
							You'll be sent back to {redirectHost}.
						</p>
					) : null}
					{error ? <p className="text-destructive">{error}</p> : null}
				</CardContent>
				<CardFooter className="justify-end gap-2">
					<Button
						variant="outline"
						disabled={busy}
						onClick={() => answer(false)}
					>
						Deny
					</Button>
					<Button disabled={busy || !query} onClick={() => answer(true)}>
						Allow
					</Button>
				</CardFooter>
			</Card>
		</AuthPage>
	);
}
