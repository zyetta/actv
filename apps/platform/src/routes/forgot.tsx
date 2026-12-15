import { authClient } from "@actv/api-client";
import { Button } from "@actv/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@actv/ui/components/card";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { AuthPage } from "#/components/auth-page.tsx";
import { EmailSent } from "#/components/email-sent.tsx";
import { useCaptcha } from "#/components/turnstile.tsx";

export const Route = createFileRoute("/forgot")({
	head: () => ({ meta: [{ title: "Reset your password · actv" }] }),
	component: Page,
});

function Page() {
	const captcha = useCaptcha("reset");
	const { valid, formProps } = useValidForm();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [sentTo, setSentTo] = useState<string | null>(null);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const email = String(new FormData(event.currentTarget).get("email"));
		setBusy(true);
		setError(null);
		const result = await authClient.requestPasswordReset(
			{ email, redirectTo: "/reset" },
			{ headers: captcha.headers },
		);
		captcha.renew();
		setBusy(false);
		if (result.error)
			return setError(result.error.message ?? "Could not send the link.");
		setSentTo(email);
	}

	return (
		<AuthPage>
			{sentTo ? (
				<EmailSent email={sentTo} what="to choose a new password" />
			) : (
				<Card>
					<CardHeader className="text-center">
						<CardTitle className="text-xl">Reset your password</CardTitle>
					</CardHeader>
					<CardContent>
						<form onSubmit={submit} {...formProps}>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="email">Email</FieldLabel>
									<Input
										id="email"
										name="email"
										type="email"
										autoComplete="email"
										required
									/>
								</Field>
								{captcha.widget}
								{error ? <FieldError>{error}</FieldError> : null}
								<Field>
									<Button
										type="submit"
										disabled={busy || !valid || !captcha.ready}
									>
										Send reset link
									</Button>
									<FieldDescription className="text-center">
										<Link to="/login">Back to sign in</Link>
									</FieldDescription>
								</Field>
							</FieldGroup>
						</form>
					</CardContent>
				</Card>
			)}
		</AuthPage>
	);
}
