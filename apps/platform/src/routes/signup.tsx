import { authClient } from "@actv/api-client";
import { FieldDescription } from "@actv/ui/components/field";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { AccountForm } from "#/components/account-form.tsx";
import { AuthPage } from "#/components/auth-page.tsx";
import { EmailSent } from "#/components/email-sent.tsx";
import { useCaptcha } from "#/components/turnstile.tsx";

export const Route = createFileRoute("/signup")({
	head: () => ({ meta: [{ title: "Create an account · actv" }] }),
	component: Page,
});

function Page() {
	const router = useRouter();
	const captcha = useCaptcha("signup");
	const [sentTo, setSentTo] = useState<string | null>(null);

	if (sentTo)
		return (
			<AuthPage>
				<EmailSent
					email={sentTo}
					what="to confirm it's yours"
					resend={async () => {
						const { error } = await authClient.sendVerificationEmail({
							email: sentTo,
							callbackURL: "/",
						});
						return error ? (error.message ?? "Could not send it.") : null;
					}}
				/>
			</AuthPage>
		);

	return (
		<AuthPage>
			<AccountForm
				title="Create your account"
				submitLabel="Create account"
				after={captcha.widget}
				ready={captcha.ready}
				footer={
					<FieldDescription className="text-center">
						By creating an account you agree to the{" "}
						<Link to="/terms">terms</Link> and{" "}
						<Link to="/privacy">privacy policy</Link>. Already have one?{" "}
						<Link to="/login">Sign in</Link>
					</FieldDescription>
				}
				onSubmit={async ({ name, email, password }) => {
					const { data, error } = await authClient.signUp.email(
						{ name, email, password, callbackURL: "/" },
						{ headers: captcha.headers },
					);
					captcha.renew();
					if (error) return error.message ?? "Could not create the account.";
					if (data?.token) {
						await router.invalidate();
						await router.navigate({ to: "/" });
						return null;
					}
					setSentTo(email);
					return null;
				}}
			/>
		</AuthPage>
	);
}
