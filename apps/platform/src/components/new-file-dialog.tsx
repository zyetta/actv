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
import { Textarea } from "@actv/ui/components/textarea";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { PlusIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { saveFile } from "#/components/workspace-api.ts";

export function NewFileDialog({
	base,
	onSaved,
}: {
	base: string;
	onSaved: (path: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const { valid, formProps } = useValidForm();

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const path = String(form.get("path")).trim();
		setBusy(true);
		const error = await saveFile(base, {
			path,
			content: String(form.get("content")),
			previous: null,
		});
		setBusy(false);
		if (error) return void toast.error(error);
		setOpen(false);
		await onSaved(path);
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button>
					<PlusIcon /> New file
				</Button>
			</DialogTrigger>
			<DialogContent className="sm:max-w-2xl">
				<form onSubmit={submit} className="grid min-w-0 gap-4" {...formProps}>
					<DialogHeader>
						<DialogTitle>New file</DialogTitle>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor="file-path">Path</Label>
						<Input
							id="file-path"
							name="path"
							placeholder="notes/plan.md"
							pattern="[^/].*[^/]|[^/]"
							title="A path inside the workspace, like notes/plan.md"
							className="font-mono"
							required
						/>
					</div>
					<div className="grid gap-2">
						<Label htmlFor="file-content">Content</Label>
						<Textarea
							id="file-content"
							name="content"
							className="min-h-64 font-mono text-sm"
						/>
					</div>
					<DialogFooter>
						<Button type="submit" disabled={busy || !valid}>
							Create file
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
