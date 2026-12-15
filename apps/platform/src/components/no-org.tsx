import { Button } from "@actv/ui/components/button";
import { Field, FieldError, FieldLabel } from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { createOrg } from "#/components/org-create.ts";

export function NoOrg() {
	const queryClient = useQueryClient();
	const { valid, formProps } = useValidForm();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const name = String(new FormData(event.currentTarget).get("name")).trim();
		setBusy(true);
		setError(await createOrg(name));
		setBusy(false);
		await queryClient.invalidateQueries();
	}

	return (
		<section className="border bg-muted px-6 py-10 md:px-8">
			<h2 className="text-3xl font-semibold tracking-[-0.04em]">
				Create your org
			</h2>
			<form
				onSubmit={submit}
				{...formProps}
				className="mt-6 flex max-w-md flex-col gap-3"
			>
				<Field>
					<FieldLabel htmlFor="org-name">Org name</FieldLabel>
					<Input
						id="org-name"
						name="name"
						autoComplete="organization"
						required
					/>
				</Field>
				{error ? <FieldError>{error}</FieldError> : null}
				<Button type="submit" disabled={busy || !valid} className="w-fit">
					Create org
				</Button>
			</form>
		</section>
	);
}
