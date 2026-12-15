import { Button } from "@actv/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@actv/ui/components/dialog";
import { Input } from "@actv/ui/components/input";
import { Label } from "@actv/ui/components/label";
import { ToggleGroup, ToggleGroupItem } from "@actv/ui/components/toggle-group";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

export function NewWorkspaceDialog({
	orgId,
	scratchDays,
}: {
	orgId: string;
	scratchDays: number;
}) {
	const [open, setOpen] = useState(false);
	const { valid, formProps } = useValidForm();
	const [visibility, setVisibility] = useState<"shared" | "private">("shared");
	const queryClient = useQueryClient();

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const response = await fetch(`/api/v1/orgs/${orgId}/workspaces`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				name: String(form.get("name")).trim(),
				description: String(form.get("description")).trim(),
				private: visibility === "private",
			}),
		});
		if (!response.ok) {
			const body = (await response.json().catch(() => ({}))) as {
				error?: string;
			};
			return void toast.error(body.error ?? "Could not create the workspace.");
		}
		await queryClient.invalidateQueries({ queryKey: ["workspaces", orgId] });
		setOpen(false);
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button>
					<PlusIcon /> New workspace
				</Button>
			</DialogTrigger>
			<DialogContent>
				<form onSubmit={submit} {...formProps} className="grid min-w-0 gap-4">
					<DialogHeader>
						<DialogTitle>New workspace</DialogTitle>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor="ws-name">Name</Label>
						<Input
							id="ws-name"
							name="name"
							pattern="[a-z0-9][a-z0-9\-]{0,39}"
							title="Lowercase letters, digits and dashes"
							className="font-mono"
							required
						/>
					</div>
					<div className="grid gap-2">
						<Label htmlFor="ws-description">Description</Label>
						<Input id="ws-description" name="description" />
					</div>
					<ToggleGroup
						type="single"
						variant="outline"
						className="grid w-full grid-cols-2 items-stretch"
						value={visibility}
						onValueChange={(value) =>
							value && setVisibility(value as "shared" | "private")
						}
					>
						<ToggleGroupItem
							value="shared"
							className="h-auto py-2.5 whitespace-normal"
						>
							Shared with the org
						</ToggleGroupItem>
						<ToggleGroupItem
							value="private"
							className="h-auto py-2.5 whitespace-normal"
						>
							Private, deleted after {scratchDays} idle days
						</ToggleGroupItem>
					</ToggleGroup>
					<DialogFooter>
						<Button type="submit" disabled={!valid}>
							Create workspace
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
