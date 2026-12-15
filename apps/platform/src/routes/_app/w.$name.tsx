import { authClient } from "@actv/api-client";
import {
	keepPreviousData,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { FileDialog, formatSize } from "#/components/file-dialog.tsx";
import { LoadingRows } from "#/components/loading-rows.tsx";
import { NewFileDialog } from "#/components/new-file-dialog.tsx";
import { NoOrg } from "#/components/no-org.tsx";
import { Pager } from "#/components/pager.tsx";
import { AccessMark, PathHero } from "#/components/path-hero.tsx";
import { workspaceUrl } from "#/components/workspace-api.ts";
import { WorkspaceMenu } from "#/components/workspace-menu.tsx";

const PAGE_SIZE = 20;

export const Route = createFileRoute("/_app/w/$name")({
	validateSearch: z.object({
		page: z.coerce.number().int().min(1).optional(),
		file: z.string().optional(),
	}),
	component: WorkspacePage,
});

interface FilePage {
	workspace: {
		name: string;
		description: string;
		private: boolean;
		deletesAt: string | null;
	};
	canDelete: boolean;
	files: { path: string; size: number; changedAt: string | null }[];
	total: number;
	page: number;
	pageSize: number;
}

const columns = "md:grid-cols-[minmax(0,1fr)_7rem_12rem] gap-x-6 px-5";
const when = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

function WorkspacePage() {
	const { name } = Route.useParams();
	const { page = 1, file } = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const active = authClient.useActiveOrganization();
	const org = active.data;
	const base = workspaceUrl(org?.id ?? "", name);
	const queryClient = useQueryClient();
	const refresh = () =>
		queryClient.invalidateQueries({
			queryKey: ["workspace-files", org?.id, name],
		});

	const files = useQuery({
		queryKey: ["workspace-files", org?.id, name, page],
		enabled: Boolean(org),
		placeholderData: keepPreviousData,
		queryFn: async () => {
			const response = await fetch(
				`${base}/files?page=${page}&pageSize=${PAGE_SIZE}`,
			);
			if (!response.ok) throw new Error(String(response.status));
			return (await response.json()) as FilePage;
		},
	});
	if (!org) return active.isPending ? null : <NoOrg />;
	if (files.isError)
		return (
			<div className="border border-foreground bg-card p-8">
				<h2 className="text-3xl font-semibold tracking-[-0.04em]">
					No workspace called {name}
				</h2>
				<p className="mt-2 text-muted-foreground">
					<Link to="/" className="text-primary underline">
						Back to workspaces
					</Link>
				</p>
			</div>
		);
	const data = files.data;
	const total = data?.total ?? 0;

	return (
		<div className="flex flex-col gap-4">
			<PathHero
				crumbs={[{ label: org.slug, to: "/" }, { label: name }]}
				action={
					data ? (
						<div className="flex items-center gap-2">
							<NewFileDialog
								base={base}
								onSaved={async (path) => {
									await refresh();
									void navigate({ search: (s) => ({ ...s, file: path }) });
								}}
							/>
							<WorkspaceMenu
								base={base}
								path={`/${org.slug}/${name}`}
								description={data.workspace.description}
								canDelete={data.canDelete}
								onChanged={refresh}
								onDeleted={async () => {
									await queryClient.invalidateQueries({
										queryKey: ["workspaces"],
									});
									void navigate({ to: "/" });
								}}
							/>
						</div>
					) : null
				}
				caption={
					<span className="flex flex-wrap items-center gap-x-6 gap-y-2">
						<span className="font-medium">
							{data?.workspace.description || "No description"}
						</span>
						{data ? (
							<AccessMark
								isPrivate={data.workspace.private}
								deletesAt={data.workspace.deletesAt}
							/>
						) : null}
					</span>
				}
			/>
			<div className="border border-foreground bg-card">
				<div
					className={`hidden border-b border-foreground py-2.5 text-xs text-muted-foreground md:grid ${columns}`}
				>
					<span>File</span>
					<span>Size</span>
					<span>Last changed</span>
				</div>
				{data ? null : <LoadingRows rows={3} rowClass="h-[49px] px-5" />}
				{data?.files.map((f) => (
					<button
						key={f.path}
						type="button"
						onClick={() =>
							void navigate({ search: (s) => ({ ...s, file: f.path }) })
						}
						className={`group grid w-full gap-y-1 border-b border-foreground/15 py-3.5 text-left transition-colors hover:bg-accent md:items-center ${columns}`}
					>
						<span className="truncate font-mono text-sm font-medium group-hover:text-primary">
							{f.path}
						</span>
						<span className="font-mono text-xs text-muted-foreground">
							{formatSize(f.size)}
						</span>
						<span className="text-xs text-muted-foreground">
							{f.changedAt
								? when.format(new Date(f.changedAt))
								: "Not saved yet"}
						</span>
					</button>
				))}
				{data && data.files.length === 0 ? (
					<p className="px-5 py-8 text-sm text-muted-foreground">
						No files yet.
					</p>
				) : null}
				<Pager
					page={data?.page ?? page}
					pageSize={data?.pageSize ?? PAGE_SIZE}
					total={total}
					onPage={(next) =>
						void navigate({ search: (s) => ({ ...s, page: next }) })
					}
				/>
			</div>
			<FileDialog
				base={base}
				title={`/${org.slug}/${name}/${file ?? ""}`}
				file={file}
				onClose={() =>
					void navigate({ search: (s) => ({ ...s, file: undefined }) })
				}
				onChanged={refresh}
			/>
		</div>
	);
}
