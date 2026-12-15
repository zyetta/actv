import { authClient } from "@actv/api-client";
import { Button } from "@actv/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@actv/ui/components/card";
import {
	Field,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { MIN_PASSWORD } from "#/components/account-form.tsx";
import { AuthPage } from "#/components/auth-page.tsx";

export const Route = createFileRoute("/reset")({
	validateSearch: z.object({
		token: z.string().optional(),
		error: z.string().optional(),
	}),
	head: () => ({ meta: [{ title: "Choose a new password · actv" }] }),
	component: Page,
});

const passwordsMatch = (form: HTMLFormElement) =>
	(form.elements.namedItem("password") as HTMLInputElement).value ===
	(form.elements.namedItem("confirm-password") as HTMLInputElement).value;

function Page() {
	const { token, error: linkError } = Route.useSearch();
	const router = useRouter();
	const { valid, formProps } = useValidForm(passwordsMatch);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (!token || linkError)
		return (
			<AuthPage>
				<Card>
					<CardHeader className="text-center">
						<CardTitle className="text-xl">This link has expired</CardTitle>
						<CardDescription>
							Reset links work once and only for an hour.
						</CardDescription>
					</CardHeader>
					<CardContent>
						<Button className="w-full" asChild>
							<Link to="/forgot">Send a new link</Link>
						</Button>
					</CardContent>
				</Card>
			</AuthPage>
		);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const newPassword = String(
			new FormData(event.currentTarget).get("password"),
		);
		setBusy(true);
		setError(null);
		const result = await authClient.resetPassword({ newPassword, token });
		setBusy(false);
		if (result.error)
			return setError(result.error.message ?? "Could not change the password.");
		toast.success("Password changed");
		await router.navigate({ to: "/login" });
	}

	return (
		<AuthPage>
			<Card>
				<CardHeader className="text-center">
					<CardTitle className="text-xl">Choose a new password</CardTitle>
				</CardHeader>
				<CardContent>
					<form onSubmit={submit} {...formProps}>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor="password">New password</FieldLabel>
								<Input
									id="password"
									name="password"
									type="password"
									autoComplete="new-password"
									minLength={MIN_PASSWORD}
									placeholder={`${MIN_PASSWORD}+ characters`}
									required
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="confirm-password">
									Confirm password
								</FieldLabel>
								<Input
									id="confirm-password"
									name="confirm-password"
									type="password"
									autoComplete="new-password"
									minLength={MIN_PASSWORD}
									required
								/>
							</Field>
							{error ? <FieldError>{error}</FieldError> : null}
							<Button type="submit" disabled={busy || !valid}>
								Change password
							</Button>
						</FieldGroup>
					</form>
				</CardContent>
			</Card>
		</AuthPage>
	);
}
