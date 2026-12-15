import { authClient } from "@actv/api-client";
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
import { Badge } from "@actv/ui/components/badge";
import { Button } from "@actv/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@actv/ui/components/dropdown-menu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { MoreHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { InviteDialog, inviteLink } from "#/components/invite-dialog.tsx";
import { NoOrg } from "#/components/no-org.tsx";
import { Pager } from "#/components/pager.tsx";

const PAGE_SIZE = 20;

export const Route = createFileRoute("/_app/members")({
	staticData: { title: "Members" },
	component: Members,
});

function Members() {
	const active = authClient.useActiveOrganization();
	const session = authClient.useSession();
	const queryClient = useQueryClient();
	const [removing, setRemoving] = useState<{ id: string; name: string } | null>(
		null,
	);
	const [page, setPage] = useState(1);
	const orgId = active.data?.id;
	const org = useQuery({
		queryKey: ["org", orgId],
		enabled: Boolean(orgId),
		queryFn: async () => {
			const { data, error } = await authClient.organization.getFullOrganization(
				{
					query: { organizationId: orgId },
				},
			);
			if (error || !data)
				throw new Error(error?.message ?? "Could not load the org.");
			return data;
		},
	});
	if (!orgId) return active.isPending ? null : <NoOrg />;
	if (!org.data) return null;
	const me = org.data.members.find((m) => m.userId === session.data?.user.id);
	const canManage = me?.role === "owner" || me?.role === "admin";
	const refresh = () =>
		queryClient.invalidateQueries({ queryKey: ["org", orgId] });
	const pending = org.data.invitations.filter((i) => i.status === "pending");
	const { members } = org.data;
	const total = members.length + pending.length;
	const current = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
	const start = (current - 1) * PAGE_SIZE;
	const shownMembers = members.slice(start, start + PAGE_SIZE);
	const shownInvites = pending.slice(
		Math.max(0, start - members.length),
		Math.max(0, start + PAGE_SIZE - members.length),
	);

	async function remove() {
		if (!removing || !orgId) return;
		const { error } = await authClient.organization.removeMember({
			memberIdOrEmail: removing.id,
			organizationId: orgId,
		});
		if (error) toast.error(error.message ?? "Could not remove.");
		else toast.success(`Removed ${removing.name}`);
		setRemoving(null);
		await refresh();
	}

	return (
		<>
			<div className="flex flex-col gap-4">
				{canManage ? (
					<div className="flex justify-end">
						<InviteDialog orgId={orgId} />
					</div>
				) : null}
				<div className="divide-y divide-foreground/20 border border-foreground bg-card">
					{shownMembers.map((m) => (
						<div
							key={m.id}
							className="flex items-center gap-3 px-5 py-3.5 text-sm"
						>
							<span className="font-medium">{m.user.name}</span>
							<span className="text-muted-foreground">{m.user.email}</span>
							<Badge variant="outline" className="ml-auto">
								{m.role}
							</Badge>
							{canManage && m.id !== me?.id ? (
								<DropdownMenu>
									<DropdownMenuTrigger asChild>
										<Button
											variant="outline"
											size="icon"
											aria-label="Member actions"
										>
											<MoreHorizontalIcon />
										</Button>
									</DropdownMenuTrigger>
									<DropdownMenuContent align="end">
										<DropdownMenuItem
											onClick={() =>
												setRemoving({ id: m.id, name: m.user.name })
											}
										>
											Remove from org
										</DropdownMenuItem>
									</DropdownMenuContent>
								</DropdownMenu>
							) : null}
						</div>
					))}
					{shownInvites.map((i) => (
						<div
							key={i.id}
							className="flex items-center gap-3 px-5 py-3.5 text-sm"
						>
							<span className="text-muted-foreground">{i.email}</span>
							<Badge variant="outline">invited as {i.role}</Badge>
							{canManage ? (
								<div className="ml-auto flex gap-2">
									<Button
										variant="outline"
										size="sm"
										onClick={() =>
											void navigator.clipboard
												.writeText(inviteLink(i.id))
												.then(() => toast.success("Copied"))
										}
									>
										Copy link
									</Button>
									<Button
										variant="outline"
										size="sm"
										onClick={async () => {
											const { error } =
												await authClient.organization.cancelInvitation({
													invitationId: i.id,
												});
											if (error)
												toast.error(error.message ?? "Could not revoke.");
											else toast.success("Invite revoked");
											await refresh();
										}}
									>
										Revoke
									</Button>
								</div>
							) : null}
						</div>
					))}
					<Pager
						page={current}
						pageSize={PAGE_SIZE}
						total={total}
						onPage={setPage}
					/>
				</div>
			</div>
			<AlertDialog
				open={removing !== null}
				onOpenChange={(open) => !open && setRemoving(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							Remove {removing?.name} from the org?
						</AlertDialogTitle>
						<AlertDialogDescription>
							Their private workspace and its files are deleted.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => void remove()}
						>
							Remove
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
