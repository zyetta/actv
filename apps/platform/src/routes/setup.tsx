import { authClient } from "@actv/api-client";
import { Field, FieldLabel } from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { AccountForm } from "#/components/account-form.tsx";
import { AuthPage } from "#/components/auth-page.tsx";

export const Route = createFileRoute("/setup")({
	head: () => ({ meta: [{ title: "Set up · actv" }] }),
	component: Page,
});

function Page() {
	const router = useRouter();
	useEffect(() => {
		void fetch("/api/setup")
			.then((r) => r.json() as Promise<{ pending: boolean }>)
			.then(({ pending }) => {
				if (!pending) void router.navigate({ to: "/login" });
			});
	}, [router]);
	return (
		<AuthPage>
			<AccountForm
				title="Set up actv"
				submitLabel="Create account and org"
				before={
					<Field>
						<FieldLabel htmlFor="code">Setup code</FieldLabel>
						<Input
							id="code"
							name="code"
							autoComplete="off"
							placeholder="Printed in the api log on first start"
							className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
							required
						/>
					</Field>
				}
				after={
					<Field>
						<FieldLabel htmlFor="org">Org name</FieldLabel>
						<Input id="org" name="org" required />
					</Field>
				}
				onSubmit={async ({ name, email, password, form }) => {
					const response = await fetch("/api/setup", {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({
							code: String(form.get("code")),
							org: String(form.get("org")),
							name,
							email,
							password,
						}),
					});
					if (!response.ok) {
						const body = (await response.json().catch(() => ({}))) as {
							error?: string;
						};
						return body.error ?? "Setup failed.";
					}
					const { error } = await authClient.signIn.email({ email, password });
					if (error) return error.message ?? "Could not sign in.";
					await router.invalidate();
					await router.navigate({ to: "/" });
					return null;
				}}
			/>
		</AuthPage>
	);
}
