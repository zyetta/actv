import { authClient } from "@actv/api-client";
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
import { UserPlusIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

export const inviteLink = (id: string) =>
	`${window.location.origin}/invite/${id}`;

export function InviteDialog({ orgId }: { orgId: string }) {
	const [open, setOpen] = useState(false);
	const { valid, formProps } = useValidForm();
	const [role, setRole] = useState<"member" | "admin">("member");
	const [link, setLink] = useState<string | null>(null);
	const queryClient = useQueryClient();

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const email = String(new FormData(event.currentTarget).get("email")).trim();
		const { data, error } = await authClient.organization.inviteMember({
			email,
			role,
			organizationId: orgId,
		});
		if (error || !data)
			return void toast.error(error?.message ?? "Could not invite.");
		setLink(inviteLink(data.id));
		await queryClient.invalidateQueries({ queryKey: ["org", orgId] });
	}

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) setLink(null);
			}}
		>
			<DialogTrigger asChild>
				<Button>
					<UserPlusIcon /> Invite
				</Button>
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Invite to the org</DialogTitle>
				</DialogHeader>
				{link ? (
					<div className="flex gap-2">
						<Input readOnly value={link} className="font-mono text-xs" />
						<Button
							variant="outline"
							onClick={() =>
								void navigator.clipboard
									.writeText(link)
									.then(() => toast.success("Copied"))
							}
						>
							Copy
						</Button>
					</div>
				) : (
					<form onSubmit={submit} {...formProps} className="grid gap-4">
						<div className="grid gap-2">
							<Label htmlFor="invite-email">Email</Label>
							<Input id="invite-email" name="email" type="email" required />
						</div>
						<ToggleGroup
							type="single"
							variant="outline"
							value={role}
							onValueChange={(value) =>
								value && setRole(value as "member" | "admin")
							}
						>
							<ToggleGroupItem value="member">Member</ToggleGroupItem>
							<ToggleGroupItem value="admin">Admin</ToggleGroupItem>
						</ToggleGroup>
						<DialogFooter>
							<Button type="submit" disabled={!valid}>
								Create invite link
							</Button>
						</DialogFooter>
					</form>
				)}
			</DialogContent>
		</Dialog>
	);
}
