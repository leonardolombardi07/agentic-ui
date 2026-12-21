import type { ReactNode } from "react";

/**
 * A page-wide control with a small caps label above it, beside the tabs. The label is
 * only visual: each control carries its own accessible name. In the compact header the
 * label goes and the control's tooltip says what it is.
 */
export function ControlField({
	label,
	isCompact = false,
	children,
}: {
	label: string;
	isCompact?: boolean;
	children: ReactNode;
}) {
	if (isCompact) return children;
	return (
		<div className="flex shrink-0 flex-col gap-1.5">
			<span
				aria-hidden
				className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
			>
				{label}
			</span>
			{children}
		</div>
	);
}
