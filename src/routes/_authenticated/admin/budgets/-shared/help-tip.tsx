import { cn } from "cn";
import { CircleHelpIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * A "?" beside a heading that holds the explanation the heading would otherwise carry as
 * a line of muted text. Budgets pages stay clean; the why is one hover or focus away. It
 * is a button so keyboard users reach it too, and the label names what it explains.
 */
export function HelpTip({
	label,
	children,
	className,
}: {
	/** What it explains, e.g. "About notifications": read by screen readers. */
	label: string;
	children: ReactNode;
	className?: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						aria-label={label}
						className={cn(
							"inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle text-text-dim transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
							className,
						)}
						data-testid="help-tip"
					/>
				}
			>
				<CircleHelpIcon className="size-4" />
			</TooltipTrigger>
			<TooltipContent className="max-w-72 text-pretty">
				{children}
			</TooltipContent>
		</Tooltip>
	);
}
