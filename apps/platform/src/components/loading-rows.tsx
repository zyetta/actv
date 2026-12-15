export function LoadingRows({
	rows,
	rowClass,
}: {
	rows: number;
	rowClass: string;
}) {
	return Array.from({ length: rows }, (_, i) => `loading-${i}`).map((id) => (
		<div
			key={id}
			aria-hidden
			className={`flex items-center border-b border-foreground/15 ${rowClass}`}
		>
			<span className="h-3 w-48 animate-pulse bg-foreground/10" />
		</div>
	));
}
