import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SignalField } from "#/components/signal-field.tsx";

export interface Crumb {
	label: string;
	to?: "/";
}

export function PathHero({
	crumbs,
	caption,
	action,
}: {
	crumbs: Crumb[];
	caption: ReactNode;
	action?: ReactNode;
}) {
	return (
		<>
			<section className="relative -mx-4 mb-6 h-36 overflow-hidden border-y border-foreground bg-card md:mx-0 md:h-48 md:border-x">
				{/* The canvas keeps the taller size so the orbit's scale and position stay put; the band just crops it. */}
				<SignalField className="absolute inset-x-0 top-1/2 h-56 w-full -translate-y-1/2 md:h-72" />
				<div className="absolute top-4 left-4 border border-foreground bg-card px-3 py-2 text-sm md:top-6 md:left-6">
					{caption}
				</div>
			</section>
			<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
				<h1 className="min-w-0 font-mono text-lg font-semibold wrap-break-word">
					{crumbs.map((crumb) =>
						crumb.to ? (
							<Link
								key={crumb.label}
								to={crumb.to}
								className="text-muted-foreground transition-colors hover:text-primary"
							>
								/{crumb.label}
							</Link>
						) : (
							<span key={crumb.label}>/{crumb.label}</span>
						),
					)}
				</h1>
				{action}
			</div>
		</>
	);
}

const DAY = 86_400_000;

function privateLabel(deletesAt: string | null | undefined): string {
	if (!deletesAt) return "Private";
	const days = Math.max(
		1,
		Math.ceil((new Date(deletesAt).getTime() - Date.now()) / DAY),
	);
	return `Private, deleting after ${days} ${days === 1 ? "day" : "days"}`;
}

export function AccessMark({
	isPrivate,
	deletesAt,
}: {
	isPrivate: boolean;
	deletesAt?: string | null | undefined;
}) {
	return (
		<span className="flex items-center gap-2 text-sm">
			<span
				aria-hidden
				className={isPrivate ? "size-2.5 bg-warning" : "size-2.5 bg-primary"}
			/>
			{isPrivate ? privateLabel(deletesAt) : "Shared with the org"}
		</span>
	);
}
