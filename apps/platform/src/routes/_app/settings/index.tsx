import { authClient } from "@actv/api-client";
import { Button } from "@actv/ui/components/button";
import { Card, CardContent } from "@actv/ui/components/card";
import {
	Field,
	FieldGroup,
	FieldLabel,
	FieldSet,
} from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useCallback, useState } from "react";
import { toast } from "sonner";
import { DeleteAccount } from "#/components/delete-account.tsx";

export const Route = createFileRoute("/_app/settings/")({
	staticData: { title: "Profile", narrow: true },
	component: Profile,
});

function Profile() {
	const session = authClient.useSession();
	const [busy, setBusy] = useState(false);
	const user = session.data?.user;
	const currentName = user?.name;
	const { valid, formProps } = useValidForm(
		useCallback(
			(form: HTMLFormElement) =>
				(form.elements.namedItem("name") as HTMLInputElement).value.trim() !==
				currentName,
			[currentName],
		),
	);
	if (!user) return null;

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const name = String(new FormData(event.currentTarget).get("name")).trim();
		setBusy(true);
		const { error } = await authClient.updateUser({ name });
		setBusy(false);
		if (error) return void toast.error(error.message ?? "Could not save.");
		toast.success("Profile saved");
	}

	return (
		<div className="flex flex-col gap-6">
			<Card>
				<CardContent>
					<form onSubmit={save} {...formProps}>
						<FieldSet>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="name">Name</FieldLabel>
									<Input
										id="name"
										name="name"
										autoComplete="name"
										defaultValue={user.name}
										required
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="email">Email</FieldLabel>
									<Input id="email" type="email" value={user.email} readOnly />
								</Field>
								<Button
									type="submit"
									disabled={busy || !valid}
									className="w-fit"
								>
									Save
								</Button>
							</FieldGroup>
						</FieldSet>
					</form>
				</CardContent>
			</Card>
			<DeleteAccount />
		</div>
	);
}
