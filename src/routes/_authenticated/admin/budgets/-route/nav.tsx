import { Link, useSearch } from "@tanstack/react-router";
import type { BudgetSession } from "@/lib/api/types/budgets";

type NavItem = {
	to:
		| "/admin/budgets"
		| "/admin/budgets/allocation"
		| "/admin/budgets/usage"
		| "/admin/budgets/requests"
		| "/admin/budgets/audit"
		| "/admin/budgets/managers"
		| "/admin/budgets/mine"
		| "/admin/budgets/notifications";
	label: string;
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
		isVisible: managesAnything,
		testId: "admin-nav-overview",
	},
	{
		to: "/admin/budgets/allocation",
		label: "Allocation",
		isVisible: managesAnything,
		testId: "admin-nav-allocation",
	},
	{
		to: "/admin/budgets/usage",
		label: "Usage",
		isVisible: managesAnything,
		testId: "admin-nav-usage",
	},
	{
		to: "/admin/budgets/requests",
		label: "Requests",
		badge: (session) => session.pendingToDecide,
		testId: "admin-nav-requests",
	},
	{
		to: "/admin/budgets/audit",
		label: "Audit log",
		testId: "admin-nav-audit",
	},
	{
		to: "/admin/budgets/managers",
		label: "Managers",
		// Team managers assign nobody, so they have nothing to do there.
		isVisible: (session) =>
			session.role === "admin" ||
			session.role === "department-manager" ||
			session.role === "group-manager",
		testId: "admin-nav-managers",
	},
];

const PERSONAL_ITEMS: NavItem[] = [
	{
		to: "/admin/budgets/mine",
		label: "My budget",
		testId: "admin-nav-mine",
	},
	{
		to: "/admin/budgets/notifications",
		label: "Notifications",
		testId: "admin-nav-notifications",
	},
];

/**
 * The Budgets section's pages as plain text tabs under the page title, like a dashboard's
 * views: words read faster than icons, and the row scrolls sideways when it runs out of
 * room. Only what the acting user can use is listed; their own pages come after a divider.
 */
export function Nav({ session }: { session: BudgetSession }) {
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
			className="-ml-3 flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
			data-testid="admin-nav"
		>
			<ul className="flex items-center">{render(BUDGET_ITEMS)}</ul>
			<div aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
			<ul className="flex items-center">{render(PERSONAL_ITEMS)}</ul>
		</nav>
	);
}
