import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type {
	BudgetCadence,
	BudgetProvider,
	ProviderTotal,
} from "@/lib/api/types/budgets";
import { formatMoney, formatPercent, type Pace } from "./format";
import { HealthBadge, UsageMeter } from "./meta";
import { ProviderLogo } from "./provider-logo";
import { PROVIDERS } from "./providers";

/**
 * The same budget on every provider, side by side: a team can be fine on Claude and out
 * on LiteLLM. Each card switches the page to that provider.
 */
export function ProviderStrip({
	cycle,
	totals,
	active,
}: {
	/** What the totals are measured over: the budget's cycle, or a month for mixed ones. */
	cycle: Pace & { cadence?: BudgetCadence };
	totals: ProviderTotal[];
	/** The providers the page adds up; one card each is highlighted. */
	active: BudgetProvider[];
}) {
	return (
		<nav
			aria-label="Budgets by provider"
			className="grid grid-cols-1 gap-2 @xl:grid-cols-3"
			data-testid="overview-providers"
		>
			{totals.map((total) => {
				const isActive = active.includes(total.provider);
				return (
					<Link
						key={total.provider}
						to="."
						// A card shows that provider alone.
						search={(prev: { provider?: string }) => ({
							...prev,
							provider: total.provider,
						})}
						aria-current={isActive ? "true" : undefined}
						className={cn(
							"flex flex-col gap-2 rounded-xl border border-border bg-card p-3 outline-none transition-colors duration-120 hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring",
							isActive &&
								"border-brand bg-brand-soft/40 hover:bg-brand-soft/60",
						)}
						data-testid={`overview-provider-${total.provider}`}
					>
						<span className="flex items-center justify-between gap-2">
							<span className="flex items-center gap-2 text-sm font-medium">
								<ProviderLogo provider={total.provider} />
								{PROVIDERS[total.provider].label}
							</span>
							<HealthBadge
								spent={total.spent}
								limit={total.limit}
								cycle={cycle}
							/>
						</span>
						<UsageMeter
							size="sm"
							spent={total.spent}
							limit={total.limit}
							cycle={cycle}
						/>
						<span className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
							<span>
								{formatMoney(total.spent)} of {formatMoney(total.limit)}
							</span>
							<span>
								{formatPercent(total.limit > 0 ? total.spent / total.limit : 0)}
							</span>
						</span>
					</Link>
				);
			})}
		</nav>
	);
}
