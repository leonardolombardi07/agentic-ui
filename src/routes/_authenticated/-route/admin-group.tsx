import { useQuery } from "@tanstack/react-query";
import { Link, type LinkProps, useHydrated } from "@tanstack/react-router";
import { cn } from "cn";
import {
	CircleDollarSignIcon,
	LibraryBigIcon,
	type LucideIcon,
	ShieldIcon,
} from "lucide-react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { budgetSessionQueryOptions } from "@/lib/api/budgets/queries";

type Section = {
	to: LinkProps["to"];
	label: string;
	icon: LucideIcon;
	testId: string;
};

/**
 * The admin area's sections. A new one (users, agents, settings) is one entry here and a
 * route under `/admin`.
 */
const SECTIONS: Section[] = [
	{
		to: "/admin/budgets",
		label: "Budgets",
		icon: CircleDollarSignIcon,
		testId: "activity-admin-budgets",
	},
	{
		to: "/admin/knowledge-base",
		label: "Knowledge Base",
		icon: LibraryBigIcon,
		testId: "activity-admin-knowledge-base",
	},
];

const childClassName =
	"relative flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors duration-120 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-4";
/* The child sits 4px further in than a top-level item, so its bar reaches the edge at -left-3. */
const childActiveClassName =
	"bg-accent text-foreground before:absolute before:top-1.5 before:bottom-1.5 before:-left-3 before:w-0.5 before:rounded-full before:bg-brand";

/**
 * Admin as a group in the activity bar, always open: the shield heads it and each section
 * is an icon of its own, so every admin page is one click away.
 */
export function AdminGroup({ itemClassName }: { itemClassName: string }) {
	/*
	 * The count comes from the client cache, so the server and the first client render agree
	 * on no badge; it appears once hydrated.
	 */
	const isHydrated = useHydrated();
	const { data: pendingCount = 0 } = useQuery({
		...budgetSessionQueryOptions(),
		select: (session) => session.pendingToDecide,
	});
	const pending = isHydrated ? pendingCount : 0;
	const pendingDescription =
		pending > 0
			? `${pending} budget ${pending === 1 ? "request waits" : "requests wait"} on you`
			: null;

	return (
		<div
			className="flex flex-col items-center gap-1 rounded-xl bg-muted/60 pb-1"
			data-testid="activity-admin-group"
		>
			{/* A heading, not a control: the group is always open. */}
			<Tooltip>
				<TooltipTrigger
					render={
						<span
							role="img"
							aria-label="Admin"
							className={cn(
								itemClassName,
								"cursor-default hover:bg-transparent",
							)}
							data-testid="activity-admin"
						/>
					}
				>
					<ShieldIcon />
				</TooltipTrigger>
				<TooltipContent side="right">Admin</TooltipContent>
			</Tooltip>
			<ul aria-label="Admin" className="flex flex-col items-center gap-1">
				{SECTIONS.map((section) => {
					const Icon = section.icon;
					const description =
						section.testId === "activity-admin-budgets"
							? pendingDescription
							: null;
					return (
						<li key={section.testId}>
							<Tooltip>
								<TooltipTrigger
									render={
										<Link
											to={section.to}
											aria-label={
												description
													? `${section.label}, ${description}`
													: section.label
											}
											className={childClassName}
											activeProps={{
												className: childActiveClassName,
												"aria-current": "page",
											}}
											data-testid={section.testId}
										/>
									}
								>
									<Icon />
									{description ? (
										<Badge
											count={pending}
											className="top-0 -right-1.5 ring-muted"
										/>
									) : null}
								</TooltipTrigger>
								<TooltipContent side="right">
									{description
										? `${section.label} - ${description}`
										: section.label}
								</TooltipContent>
							</Tooltip>
						</li>
					);
				})}
			</ul>
		</div>
	);
}

/** Capped at 9+ so it stays a small pill over the icon. */
function Badge({
	count,
	className,
}: {
	count: number;
	/** Where it sits, and a ring matching what's behind it: the bar, or the open group's tint. */
	className: string;
}) {
	return (
		<span
			aria-hidden
			className={cn(
				"pointer-events-none absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-[10px] leading-none font-semibold text-neutral-950 ring-2 tabular-nums",
				className,
			)}
			data-testid="activity-badge"
		>
			{count > 9 ? "9+" : count}
		</span>
	);
}
