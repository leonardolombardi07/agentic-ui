import { Link, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import {
	BellIcon,
	ChartColumnIcon,
	InboxIcon,
	LayoutDashboardIcon,
	type LucideIcon,
	ScrollTextIcon,
	SplitIcon,
	UserCogIcon,
	UsersIcon,
	WalletIcon,
} from "lucide-react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BudgetSession } from "@/lib/api/types/budgets";

type NavItem = {
	to:
		| "/admin/budgets"
		| "/admin/budgets/allocation"
		| "/admin/budgets/usage"
		| "/admin/budgets/users"
		| "/admin/budgets/requests"
		| "/admin/budgets/audit"
		| "/admin/budgets/managers"
		| "/admin/budgets/mine"
		| "/admin/budgets/notifications";
	label: string;
	/** For the compact header, where the tabs are icons with tooltips. */
	icon: LucideIcon;
	/** Only these see it. Undefined: everyone. */
	isVisible?: (session: BudgetSession) => boolean;
	badge?: (session: BudgetSession) => number;
	testId: string;
};

function managesAnything(session: BudgetSession) {
	return session.managesAnything;
}

const BUDGET_ITEMS: NavItem[] = [
	{
		to: "/admin/budgets",
		label: "Overview",
		icon: LayoutDashboardIcon,
		isVisible: managesAnything,
		testId: "admin-nav-overview",
	},
	{
		to: "/admin/budgets/allocation",
		label: "Allocation",
		icon: SplitIcon,
		isVisible: managesAnything,
		testId: "admin-nav-allocation",
	},
	{
		to: "/admin/budgets/usage",
		label: "Usage",
		icon: ChartColumnIcon,
		isVisible: managesAnything,
		testId: "admin-nav-usage",
	},
	{
		to: "/admin/budgets/users",
		label: "By user",
		icon: UsersIcon,
		isVisible: managesAnything,
		testId: "admin-nav-users",
	},
	{
		to: "/admin/budgets/requests",
		label: "Requests",
		icon: InboxIcon,
		badge: (session) => session.pendingToDecide,
		testId: "admin-nav-requests",
	},
	{
		to: "/admin/budgets/audit",
		label: "Audit log",
		icon: ScrollTextIcon,
		testId: "admin-nav-audit",
	},
	{
		to: "/admin/budgets/managers",
		label: "Managers",
		icon: UserCogIcon,
		// Only admins and department heads assign managers: nobody else has anything to do there.
		isVisible: (session) =>
			session.role === "admin" || session.role === "department-head",
		testId: "admin-nav-managers",
	},
];

const PERSONAL_ITEMS: NavItem[] = [
	{
		to: "/admin/budgets/mine",
		label: "My budget",
		icon: WalletIcon,
		testId: "admin-nav-mine",
	},
	{
		to: "/admin/budgets/notifications",
		label: "Notifications",
		icon: BellIcon,
		testId: "admin-nav-notifications",
	},
];

/**
 * The Budgets section's pages as plain text tabs under the page title, like a dashboard's
 * views: words read faster than icons, and the row scrolls sideways when it runs out of
 * room. Only what the acting user can use is listed; their own pages come after a divider.
 * Compact, once the page is scrolled, each tab is its icon with the name in a tooltip.
 */
export function Nav({
	session,
	isCompact = false,
}: {
	session: BudgetSession;
	isCompact?: boolean;
}) {
	// Tabs keep the provider: comparing a page across tabs shouldn't reset it.
	const provider = useSearch({
		from: "/_authenticated/admin/budgets",
		select: (search) => search.provider,
	});
	function render(items: NavItem[]) {
		return items
			.filter((item) => !item.isVisible || item.isVisible(session))
			.map((item) => {
				const count = item.badge?.(session) ?? 0;
				if (isCompact) {
					return (
						<li key={item.label}>
							<CompactTab item={item} count={count} provider={provider} />
						</li>
					);
				}
				return (
					<li key={item.label}>
						<Link
							from="/admin/budgets"
							to={item.to}
							search={{ provider }}
							activeOptions={{ exact: true, includeSearch: false }}
							className="relative flex h-11 items-center gap-1.5 px-3 text-[15px] whitespace-nowrap text-muted-foreground outline-none transition-colors duration-120 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
							activeProps={{
								className:
									"font-medium text-foreground after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground",
								"aria-current": "page",
							}}
							data-testid={item.testId}
						>
							{item.label}
							{count > 0 ? (
								<span
									className="flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-[11px] font-semibold text-neutral-950 tabular-nums"
									aria-hidden
								>
									{count}
								</span>
							) : null}
							{count > 0 ? (
								<span className="sr-only">, {count} waiting on you</span>
							) : null}
						</Link>
					</li>
				);
			});
	}

	return (
		<nav
			aria-label="Budgets"
			// The negative margin lines the first tab's text up with the title above it.
			className={cn(
				"flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]",
				!isCompact && "-ml-3",
			)}
			data-testid="admin-nav"
			data-compact={isCompact ? "true" : undefined}
		>
			<ul className="flex items-center gap-0.5">{render(BUDGET_ITEMS)}</ul>
			<div aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
			<ul className="flex items-center gap-0.5">{render(PERSONAL_ITEMS)}</ul>
		</nav>
	);
}

/** A tab as its icon, the name in a tooltip and the accessible name; a count as a dot badge. */
function CompactTab({
	item,
	count,
	provider,
}: {
	item: NavItem;
	count: number;
	/** The URL's provider param, passed along as is. */
	provider: string | undefined;
}) {
	const Icon = item.icon;
	const label =
		count > 0 ? `${item.label}, ${count} waiting on you` : item.label;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Link
						from="/admin/budgets"
						to={item.to}
						search={{ provider }}
						activeOptions={{ exact: true, includeSearch: false }}
						aria-label={label}
						className="relative flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
						activeProps={{
							className: "bg-control-active text-foreground",
							"aria-current": "page",
						}}
						data-testid={item.testId}
					/>
				}
			>
				<Icon className="size-4" />
				{count > 0 ? (
					<span
						aria-hidden
						className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-warning px-1 text-[9px] font-semibold text-neutral-950 tabular-nums"
					>
						{count}
					</span>
				) : null}
			</TooltipTrigger>
			<TooltipContent>{item.label}</TooltipContent>
		</Tooltip>
	);
}
