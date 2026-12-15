import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SignalField } from "#/components/signal-field.tsx";

export function Wordmark() {
	return (
		<Link
			to="/"
			className="flex items-center gap-2.5 text-lg font-semibold tracking-tight"
		>
			<span className="grid size-5 grid-cols-2 gap-0.5" aria-hidden>
				<span className="bg-current" />
				<span className="bg-current opacity-40" />
				<span className="bg-current opacity-40" />
				<span className="bg-primary" />
			</span>
			actv
		</Link>
	);
}

export function AuthPage({ children }: { children: ReactNode }) {
	return (
		<div className="relative min-h-svh overflow-hidden bg-background">
			<SignalField
				className="absolute inset-0 size-full"
				focus={{ x: 0.5, y: 0.92 }}
			/>
			<div className="pointer-events-none absolute inset-0 bg-linear-to-r from-background via-background/90 via-45% to-transparent" />
			<div className="relative mx-auto flex min-h-svh max-w-6xl flex-col px-6 py-8 md:px-10">
				<Wordmark />
				<div className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1fr_420px]">
					<div className="max-w-xl">
						<h1 className="text-5xl leading-[1.02] font-semibold tracking-[-0.045em] md:text-7xl">
							Context that travels between your agents.
						</h1>
					</div>
					<div className="w-full [&_[data-slot=card]]:shadow-[8px_8px_0_var(--primary)]">
						{children}
					</div>
				</div>
			</div>
		</div>
	);
}
