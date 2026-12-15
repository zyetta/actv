import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@actv/ui/components/alert-dialog";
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
	DropdownMenuTrigger,
} from "@actv/ui/components/dropdown-menu";
import { Input } from "@actv/ui/components/input";
import { Label } from "@actv/ui/components/label";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { MoreHorizontalIcon } from "lucide-react";
import { type FormEvent, useCallback, useState } from "react";
import { toast } from "sonner";
import {
	deleteWorkspace,
	updateWorkspace,
} from "#/components/workspace-api.ts";

export function WorkspaceMenu({
	base,
	path,
	description,
	canDelete,
	onChanged,
	onDeleted,
}: {
	base: string;
	path: string;
	description: string;
	canDelete: boolean;
	onChanged: () => Promise<void>;
	onDeleted: () => Promise<void>;
}) {
	const [editing, setEditing] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [busy, setBusy] = useState(false);
	const { valid, formProps } = useValidForm(
		useCallback(
			(form: HTMLFormElement) =>
				(
					form.elements.namedItem("description") as HTMLInputElement
				).value.trim() !== description,
			[description],
		),
	);

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setBusy(true);
		const error = await updateWorkspace(
			base,
			String(form.get("description")).trim(),
		);
		setBusy(false);
		if (error) return void toast.error(error);
		setEditing(false);
		await onChanged();
	}

	async function remove() {
		const error = await deleteWorkspace(base);
		if (error) return void toast.error(error);
		toast.success(`Deleted ${path}`);
		await onDeleted();
	}

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="outline" size="icon" aria-label="Workspace actions">
						<MoreHorizontalIcon />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem onSelect={() => setEditing(true)}>
						Edit description
					</DropdownMenuItem>
					{canDelete ? (
						<DropdownMenuItem
							variant="destructive"
							onSelect={() => setDeleting(true)}
						>
							Delete workspace
						</DropdownMenuItem>
					) : null}
				</DropdownMenuContent>
			</DropdownMenu>
			<Dialog open={editing} onOpenChange={setEditing}>
				<DialogContent>
					<form onSubmit={save} className="grid min-w-0 gap-4" {...formProps}>
						<DialogHeader>
							<DialogTitle>Edit description</DialogTitle>
						</DialogHeader>
						<div className="grid gap-2">
							<Label htmlFor="ws-edit-description">Description</Label>
							<Input
								id="ws-edit-description"
								name="description"
								defaultValue={description}
								maxLength={500}
							/>
						</div>
						<DialogFooter>
							<Button type="submit" disabled={busy || !valid}>
								Save
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
			<AlertDialog open={deleting} onOpenChange={setDeleting}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete {path}?</AlertDialogTitle>
						<AlertDialogDescription>
							Every file and its history is deleted.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => void remove()}
						>
							Delete workspace
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
