import { LoginForm } from "@actv/api-client/login-form";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";
import { AuthPage } from "#/components/auth-page.tsx";

export const Route = createFileRoute("/login")({
	validateSearch: z.object({ redirect: z.string().startsWith("/").optional() }),
	head: () => ({ meta: [{ title: "Sign in · actv" }] }),
	component: Page,
});

// An MCP client's sign-in arrives with a signed OAuth query; the auth client then carries on to consent by itself.
const inOAuthFlow = () =>
	new URLSearchParams(window.location.search).has("sig");

function Page() {
	const router = useRouter();
	const { redirect } = Route.useSearch();
	useEffect(() => {
		void fetch("/api/setup")
			.then((r) => r.json() as Promise<{ pending: boolean }>)
			.then(({ pending }) => {
				if (pending) void router.navigate({ to: "/setup" });
			});
	}, [router]);
	return (
		<AuthPage>
			<LoginForm
				title="Welcome back"
				description="Sign in with your email and password."
				onSignedIn={async () => {
					if (inOAuthFlow()) return;
					await router.invalidate();
					await router.navigate({ to: redirect ?? "/" });
				}}
			/>
		</AuthPage>
	);
}
