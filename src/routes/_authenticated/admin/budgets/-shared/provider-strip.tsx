import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type {
	BudgetProvider,
	BudgetSession,
	ProviderTotal,
} from "@/lib/api/types/budgets";
import { formatMoney, formatPercent } from "./format";
import { HealthBadge, UsageMeter } from "./meta";
import { PROVIDERS } from "./providers";

/**
 * The same budget on every provider, side by side: a team can be fine on Claude and out
 * on LiteLLM. Each card switches the page to that provider.
 */
export function ProviderStrip({
	session,
	totals,
	active,
}: {
	session: BudgetSession;
	totals: ProviderTotal[];
	active: BudgetProvider;
}) {
	return (
		<nav
			aria-label="Budgets by provider"
			className="grid grid-cols-1 gap-2 @xl:grid-cols-3"
			data-testid="overview-providers"
		>
			{totals.map((total) => {
				const isActive = total.provider === active;
				return (
					<Link
						key={total.provider}
						to="."
						search={(prev: { provider?: BudgetProvider }) => ({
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
							<span className="text-sm font-medium">
								{PROVIDERS[total.provider].label}
							</span>
							<HealthBadge
								spent={total.spent}
								limit={total.limit}
								month={session}
							/>
						</span>
						<UsageMeter
							size="sm"
							spent={total.spent}
							limit={total.limit}
							month={session}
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
