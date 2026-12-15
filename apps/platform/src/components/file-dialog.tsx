import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@actv/ui/components/alert-dialog";
import { Button } from "@actv/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@actv/ui/components/dialog";
import { Textarea } from "@actv/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { deleteFile, saveFile } from "#/components/workspace-api.ts";

const EDIT_LIMIT = 512 * 1024;

interface Preview {
	path: string;
	size: number;
	hash: string;
	binary: boolean;
	content: string;
}

export function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function FileDialog({
	base,
	title,
	file,
	onClose,
	onChanged,
}: {
	base: string;
	title: string;
	file: string | undefined;
	onClose: () => void;
	onChanged: () => Promise<void>;
}) {
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState("");
	const [busy, setBusy] = useState(false);
	const preview = useQuery({
		queryKey: ["workspace-file", base, file],
		enabled: Boolean(file),
		queryFn: async () => {
			const response = await fetch(
				`${base}/file?path=${encodeURIComponent(file ?? "")}`,
			);
			if (!response.ok) throw new Error(String(response.status));
			return (await response.json()) as Preview;
		},
	});
	const data = preview.data;
	const editable = data && !data.binary && data.size <= EDIT_LIMIT;

	useEffect(() => {
		if (!file) setEditing(false);
	}, [file]);

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!data || !file) return;
		setBusy(true);
		const error = await saveFile(base, {
			path: file,
			content: draft,
			previous: data.hash,
		});
		setBusy(false);
		if (error) return void toast.error(error);
		setEditing(false);
		await Promise.all([preview.refetch(), onChanged()]);
	}

	async function remove() {
		if (!file) return;
		const error = await deleteFile(base, file);
		if (error) return void toast.error(error);
		toast.success(`Deleted ${file}`);
		onClose();
		await onChanged();
	}

	return (
		<Dialog open={Boolean(file)} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-4xl">
				<DialogHeader>
					<DialogTitle className="font-mono text-lg break-all">
						{title}
					</DialogTitle>
					<DialogDescription>
						{data ? formatSize(data.size) : "Loading"}
					</DialogDescription>
				</DialogHeader>
				{preview.isError ? (
					<p className="text-sm text-destructive">Could not open this file.</p>
				) : data?.binary ? (
					<p className="text-sm text-muted-foreground">
						Binary file, no preview.
					</p>
				) : editing ? (
					<form id="file-edit" onSubmit={save}>
						<Textarea
							aria-label="Content"
							value={draft}
							onChange={(event) => setDraft(event.target.value)}
							className="h-[60vh] font-mono text-sm leading-relaxed"
						/>
					</form>
				) : (
					<pre className="max-h-[60vh] overflow-auto border border-foreground bg-muted p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap">
						{data?.content ?? ""}
					</pre>
				)}
				{data ? (
					<DialogFooter>
						<AlertDialog>
							<AlertDialogTrigger asChild>
								<Button variant="outline" className="sm:mr-auto">
									Delete
								</Button>
							</AlertDialogTrigger>
							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle>Delete {file}?</AlertDialogTitle>
									<AlertDialogDescription>
										Agents can still find it in .trash.
									</AlertDialogDescription>
								</AlertDialogHeader>
								<AlertDialogFooter>
									<AlertDialogCancel>Cancel</AlertDialogCancel>
									<AlertDialogAction
										variant="destructive"
										onClick={() => void remove()}
									>
										Delete
									</AlertDialogAction>
								</AlertDialogFooter>
							</AlertDialogContent>
						</AlertDialog>
						{editing ? (
							<>
								<Button variant="outline" onClick={() => setEditing(false)}>
									Cancel
								</Button>
								<Button
									type="submit"
									form="file-edit"
									disabled={busy || draft === data.content}
								>
									Save
								</Button>
							</>
						) : editable ? (
							<Button
								onClick={() => {
									setDraft(data.content);
									setEditing(true);
								}}
							>
								Edit
							</Button>
						) : null}
					</DialogFooter>
				) : null}
			</DialogContent>
		</Dialog>
	);
}
