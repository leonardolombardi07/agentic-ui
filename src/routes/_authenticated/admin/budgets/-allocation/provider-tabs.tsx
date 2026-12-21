import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { unitProvidersQueryOptions } from "@/lib/api/budgets/queries";
import type { BudgetUnit } from "@/lib/api/types/budgets";
import { formatMoney } from "../-shared/format";
import { ProviderLogo } from "../-shared/provider-logo";
import {
	PROVIDER_ORDER,
	PROVIDERS,
	useEditedProvider,
} from "../-shared/providers";

/**
 * Which provider's budget is open, as tabs above everything else on the unit. Each
 * provider is a budget of its own, so the page says which one every change goes to, and
 * the other providers' amounts sit one click away instead of being added in.
 */
export function ProviderTabs({ unit }: { unit: BudgetUnit }) {
	const provider = useEditedProvider();
	// Not suspended: the tabs work from the order alone while the amounts load.
	const { data: totals = [] } = useQuery(unitProvidersQueryOptions(unit.id));

	return (
		<div className="flex flex-col gap-2" data-testid="allocation-providers">
			<nav
				aria-label={`${unit.name}'s budget by provider`}
				className="flex flex-wrap gap-1 rounded-xl bg-accent p-1"
			>
				{PROVIDER_ORDER.map((each) => {
					const total = totals.find((t) => t.provider === each);
					const isActive = each === provider;
					return (
						<Link
							key={each}
							to="."
							search={(prev: { provider?: string }) => ({
								...prev,
								provider: each,
							})}
							aria-current={isActive ? "page" : undefined}
							className={cn(
								"flex min-w-40 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none transition-colors duration-120 hover:bg-card/60 focus-visible:ring-1 focus-visible:ring-ring",
								isActive && "bg-card shadow-sm hover:bg-card",
							)}
							data-testid={`allocation-provider-${each}`}
						>
							<ProviderLogo provider={each} className="size-5" />
							<span className="flex min-w-0 flex-col">
								<span
									className={cn(
										"truncate font-medium whitespace-nowrap",
										!isActive && "text-muted-foreground",
									)}
								>
									{PROVIDERS[each].label}
								</span>
								<span className="truncate text-xs whitespace-nowrap text-muted-foreground tabular-nums">
									{total
										? `${formatMoney(total.spent)} of ${formatMoney(total.limit)}`
										: "\u00a0"}
								</span>
							</span>
						</Link>
					);
				})}
			</nav>
			<p className="text-xs text-muted-foreground">
				You're looking at {unit.name}'s{" "}
				<span className="font-medium text-foreground">
					{PROVIDERS[provider].label}
				</span>{" "}
				budget. Each provider has its own budget: changes here don't touch the
				others.
			</p>
		</div>
	);
}
