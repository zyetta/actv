import { authClient } from "@actv/api-client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AppShell } from "#/components/app-shell.tsx";
import { Landing, landingHead } from "#/components/landing.tsx";
import { LoadingRows } from "#/components/loading-rows.tsx";
import { NewWorkspaceDialog } from "#/components/new-workspace-dialog.tsx";
import { NoOrg } from "#/components/no-org.tsx";
import { Pager } from "#/components/pager.tsx";
import { AccessMark, PathHero } from "#/components/path-hero.tsx";

const PAGE_SIZE = 10;

export const Route = createFileRoute("/")({
	validateSearch: z.object({ page: z.coerce.number().int().min(1).optional() }),
	loader: ({ context }) => ({
		user: context.shell.user,
		origin: context.shell.origin,
	}),
	head: ({ loaderData }) =>
		loaderData && !loaderData.user ? landingHead(loaderData.origin) : {},
	component: Home,
});

function Home() {
	const { user, origin } = Route.useLoaderData();
	if (!user) return <Landing origin={origin} />;
	return (
		<AppShell user={user}>
			<Workspaces />
		</AppShell>
	);
}

interface WorkspaceRow {
	id: string;
	name: string;
	description: string;
	private: boolean;
	deletesAt?: string | null;
}

interface WorkspacePage {
	workspaces: WorkspaceRow[];
	scratchDays: number;
	total: number;
	page: number;
	pageSize: number;
}

const columns = "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_18rem] gap-x-6 px-5";

function Workspaces() {
	const active = authClient.useActiveOrganization();
	const org = active.data;
	const { page = 1 } = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const workspaces = useQuery({
		queryKey: ["workspaces", org?.id, page],
		enabled: Boolean(org),
		placeholderData: keepPreviousData,
		queryFn: async () => {
			const response = await fetch(
				`/api/v1/orgs/${org?.id}/workspaces?page=${page}&pageSize=${PAGE_SIZE}`,
			);
			if (!response.ok) throw new Error(`workspaces ${response.status}`);
			return (await response.json()) as WorkspacePage;
		},
	});
	if (!org) return active.isPending ? null : <NoOrg />;
	const data = workspaces.data;
	const total = data?.total ?? 0;

	return (
		<div className="flex flex-col gap-4">
			<PathHero
				crumbs={[{ label: org.slug }]}
				caption={
					<span className="flex flex-wrap items-center gap-x-6 gap-y-1">
						<span className="font-medium">{org.name}</span>
						<span className="text-muted-foreground">
							{total} {total === 1 ? "workspace" : "workspaces"}
						</span>
					</span>
				}
				action={
					<NewWorkspaceDialog
						orgId={org.id}
						scratchDays={data?.scratchDays ?? 30}
					/>
				}
			/>
			<div className="border border-foreground bg-card">
				<div
					className={`hidden border-b border-foreground py-2.5 text-xs text-muted-foreground md:grid ${columns}`}
				>
					<span>Path</span>
					<span>About</span>
					<span>Access</span>
				</div>
				{data ? null : <LoadingRows rows={3} rowClass="h-[57px] px-5" />}
				{data?.workspaces.map((ws) => (
					<Link
						key={ws.id}
						to="/w/$name"
						params={{ name: ws.name }}
						className={`group grid gap-y-1 border-b border-foreground/15 py-4 transition-colors hover:bg-accent md:items-center ${columns}`}
					>
						<span className="truncate font-mono text-base font-medium group-hover:text-primary">
							/{ws.name}
						</span>
						<span className="truncate text-sm text-muted-foreground">
							{ws.description || "No description"}
						</span>
						<AccessMark isPrivate={ws.private} deletesAt={ws.deletesAt} />
					</Link>
				))}
				<Pager
					page={data?.page ?? page}
					pageSize={data?.pageSize ?? PAGE_SIZE}
					total={total}
					onPage={(next) => void navigate({ search: { page: next } })}
				/>
			</div>
		</div>
	);
}
