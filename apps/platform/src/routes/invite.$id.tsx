import { authClient } from "@actv/api-client";
import { Button } from "@actv/ui/components/button";
import { FieldDescription } from "@actv/ui/components/field";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { AccountForm } from "#/components/account-form.tsx";
import { AuthPage } from "#/components/auth-page.tsx";

export const Route = createFileRoute("/invite/$id")({
	head: () => ({ meta: [{ title: "Join an org · actv" }] }),
	component: Page,
});

function Page() {
	const { id } = Route.useParams();
	const router = useRouter();
	const session = authClient.useSession();
	const [error, setError] = useState<string | null>(null);

	async function accept(): Promise<string | null> {
		const { error } = await authClient.organization.acceptInvitation({
			invitationId: id,
		});
		if (error) return error.message ?? "Could not accept the invite.";
		await router.invalidate();
		await router.navigate({ to: "/" });
		return null;
	}

	if (session.data)
		return (
			<AuthPage>
				<div className="flex flex-col gap-3">
					<Button onClick={async () => setError(await accept())}>
						Join as {session.data.user.email}
					</Button>
					{error ? <p className="text-destructive text-sm">{error}</p> : null}
				</div>
			</AuthPage>
		);

	return (
		<AuthPage>
			<AccountForm
				title="Join an org"
				submitLabel="Create account and join"
				footer={
					<FieldDescription className="text-center">
						Already have an account?{" "}
						<Link to="/login" search={{ redirect: `/invite/${id}` }}>
							Sign in
						</Link>
					</FieldDescription>
				}
				onSubmit={async ({ name, email, password }) => {
					const { error } = await authClient.signUp.email(
						{ name, email, password },
						{ headers: { "x-invitation-id": id } },
					);
					if (error) return error.message ?? "Could not create the account.";
					return accept();
				}}
			/>
		</AuthPage>
	);
}
