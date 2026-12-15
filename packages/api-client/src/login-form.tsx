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
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { cn } from "@actv/ui/lib/utils";
import { type FormEvent, type ReactNode, useState } from "react";
import { authClient } from "./auth.ts";

type SignInClient = Pick<typeof authClient, "signIn" | "twoFactor">;

export function LoginForm({
	client = authClient,
	title,
	description,
	footer,
	onSignedIn,
	className,
}: {
	client?: SignInClient;
	title: string;
	description: string;
	footer?: ReactNode;
	onSignedIn: () => void | Promise<void>;
	className?: string;
}) {
	const [step, setStep] = useState<"password" | "code">("password");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const { valid, formProps } = useValidForm();

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setBusy(true);
		setError(null);
		try {
			if (step === "password") {
				const { data, error } = await client.signIn.email({
					email: String(form.get("email")),
					password: String(form.get("password")),
				});
				if (error) return setError(error.message ?? "Could not sign in.");
				if (data && "twoFactorRedirect" in data && data.twoFactorRedirect)
					return setStep("code");
			} else {
				const { error } = await client.twoFactor.verifyTotp({
					code: String(form.get("code")),
					trustDevice: true,
				});
				if (error) return setError(error.message ?? "That code didn't work.");
			}
			await onSignedIn();
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<Card>
				<CardHeader className="text-center">
					<CardTitle className="text-xl">{title}</CardTitle>
					<CardDescription>
						{step === "password"
							? description
							: "Enter the six-digit code from your authenticator app."}
					</CardDescription>
				</CardHeader>
				<CardContent>
					<form key={step} onSubmit={submit} {...formProps}>
						<FieldGroup>
							{step === "password" ? (
								<>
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
									<Field>
										<FieldLabel htmlFor="password">Password</FieldLabel>
										<Input
											id="password"
											name="password"
											type="password"
											autoComplete="current-password"
											required
										/>
									</Field>
								</>
							) : (
								<Field>
									<FieldLabel htmlFor="code">Code</FieldLabel>
									<Input
										id="code"
										name="code"
										inputMode="numeric"
										autoComplete="one-time-code"
										pattern="[0-9]{6}"
										required
										autoFocus
									/>
								</Field>
							)}
							{error ? <FieldError>{error}</FieldError> : null}
							<Field>
								<Button type="submit" disabled={busy || !valid}>
									{step === "password" ? "Sign in" : "Verify"}
								</Button>
								{footer ? (
									<FieldDescription className="text-center">
										{footer}
									</FieldDescription>
								) : null}
							</Field>
						</FieldGroup>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
