import { Button } from "@actv/ui/components/button";
import {
	Card,
	CardContent,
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
import { type FormEvent, type ReactNode, useState } from "react";

const MIN_PASSWORD = 12;

export interface AccountInput {
	name: string;
	email: string;
	password: string;
	form: FormData;
}

const passwordsMatch = (form: HTMLFormElement) =>
	(form.elements.namedItem("password") as HTMLInputElement).value ===
	(form.elements.namedItem("confirm-password") as HTMLInputElement).value;

export function AccountForm({
	title,
	before,
	after,
	email,
	submitLabel,
	footer,
	onSubmit,
}: {
	title: string;
	before?: ReactNode;
	after?: ReactNode;
	email?: string;
	submitLabel: string;
	footer?: ReactNode;
	onSubmit: (input: AccountInput) => Promise<string | null>;
}) {
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const { valid, formProps } = useValidForm(passwordsMatch);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const password = String(form.get("password"));
		if (password !== form.get("confirm-password"))
			return setError("The passwords don't match.");
		setBusy(true);
		setError(null);
		const failure = await onSubmit({
			name: String(form.get("name")),
			email: String(form.get("email")),
			password,
			form,
		});
		setBusy(false);
		if (failure) setError(failure);
	}

	return (
		<Card>
			<CardHeader className="text-center">
				<CardTitle className="text-xl">{title}</CardTitle>
			</CardHeader>
			<CardContent>
				<form onSubmit={submit} {...formProps}>
					<FieldGroup>
						{before}
						<Field>
							<FieldLabel htmlFor="name">Full name</FieldLabel>
							<Input id="name" name="name" autoComplete="name" required />
						</Field>
						<Field>
							<FieldLabel htmlFor="email">Email</FieldLabel>
							<Input
								id="email"
								name="email"
								type="email"
								autoComplete="email"
								defaultValue={email}
								readOnly={email !== undefined}
								required
							/>
						</Field>
						<Field className="grid grid-cols-2 gap-4">
							<Field>
								<FieldLabel htmlFor="password">
									Password ({MIN_PASSWORD}+ characters)
								</FieldLabel>
								<Input
									id="password"
									name="password"
									type="password"
									autoComplete="new-password"
									minLength={MIN_PASSWORD}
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
									required
								/>
							</Field>
						</Field>
						{after}
						{error ? <FieldError>{error}</FieldError> : null}
						<Field>
							<Button type="submit" disabled={busy || !valid}>
								{submitLabel}
							</Button>
							{footer}
						</Field>
					</FieldGroup>
				</form>
			</CardContent>
		</Card>
	);
}
