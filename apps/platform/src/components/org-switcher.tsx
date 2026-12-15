import { authClient } from "@actv/api-client";
import { Button } from "@actv/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@actv/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@actv/ui/components/dropdown-menu";
import { Input } from "@actv/ui/components/input";
import { Label } from "@actv/ui/components/label";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronsUpDown, Plus } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { createOrg } from "#/components/org-create.ts";

export function OrgSwitcher() {
	const orgs = authClient.useListOrganizations();
	const active = authClient.useActiveOrganization();
	const queryClient = useQueryClient();
	const [creating, setCreating] = useState(false);
	const { valid, formProps } = useValidForm();

	useEffect(() => {
		const first = orgs.data?.[0];
		if (!active.isPending && !active.data && first)
			void authClient.organization.setActive({ organizationId: first.id });
	}, [orgs.data, active.isPending, active.data]);

	async function choose(organizationId: string) {
		await authClient.organization.setActive({ organizationId });
		await queryClient.invalidateQueries();
	}

	async function create(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const name = String(new FormData(event.currentTarget).get("name")).trim();
		const failure = await createOrg(name);
		if (failure) return void toast.error(failure);
		setCreating(false);
		await queryClient.invalidateQueries();
	}

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger className="flex h-9 items-center gap-2 px-2 font-mono text-sm outline-none hover:bg-background/10 focus-visible:ring-2 focus-visible:ring-primary">
					{active.data ? `/${active.data.slug}` : "No org"}
					<ChevronsUpDown className="size-3.5 opacity-60" />
				</DropdownMenuTrigger>
				<DropdownMenuContent className="min-w-64" align="start" sideOffset={10}>
					{orgs.data?.map((org) => (
						<DropdownMenuItem key={org.id} onClick={() => void choose(org.id)}>
							{org.name}
							<span className="ml-auto font-mono text-xs">/{org.slug}</span>
						</DropdownMenuItem>
					))}
					<DropdownMenuSeparator />
					<DropdownMenuItem onClick={() => setCreating(true)}>
						<Plus className="size-4" /> Create org
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<Dialog open={creating} onOpenChange={setCreating}>
				<DialogContent>
					<form onSubmit={create} {...formProps} className="grid gap-4">
						<DialogHeader>
							<DialogTitle>Create org</DialogTitle>
						</DialogHeader>
						<div className="grid gap-2">
							<Label htmlFor="org-name">Name</Label>
							<Input id="org-name" name="name" required />
						</div>
						<DialogFooter>
							<Button type="submit" disabled={!valid}>
								Create org
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</>
	);
}
