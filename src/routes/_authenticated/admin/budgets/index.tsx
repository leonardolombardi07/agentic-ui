import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { formatShortDate } from "@/lib/api/budgets/cycles";
import {
	budgetRequestsQueryOptions,
	budgetSessionQueryOptions,
	budgetUnitsQueryOptions,
	unitDetailQueryOptions,
	unitProvidersQueryOptions,
} from "@/lib/api/budgets/queries";
import type { BudgetUnit } from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { Breakdown } from "./-index/breakdown";
import { NeedsAttention } from "./-index/needs-attention";
import { RecentRequests } from "./-index/recent-requests";
import {
	BarList,
	HistoryChart,
	ProviderLegend,
	SpendChart,
} from "./-shared/charts";
import { CycleChip, pastCycles, thisCycle } from "./-shared/cycle";
import {
	cycleNoun,
	forecastOf,
	formatMoney,
	formatPercent,
	formatRelative,
	perCycle,
} from "./-shared/format";
import { HealthBadge, Panel, StatTile, UNIT_KIND_ICONS } from "./-shared/meta";
import { ProviderStrip } from "./-shared/provider-strip";
import {
	DEFAULT_PROVIDER,
	providerParam,
	providersLabel,
	providersOf,
	useProviders,
} from "./-shared/providers";
import { isWaitingOnMe } from "./-shared/waiting";

const OverviewSearchSchema = z.object({
	/** Which of the user's top units the dashboard is about. */
	scope: z.string().optional(),
});

/**
 * The units at the top of what the user manages: the organization for admins, a
 * department for its manager, or several for someone who runs more than one department.
 */
function rootsOf(units: BudgetUnit[]): BudgetUnit[] {
	const ids = new Set(units.map((unit) => unit.id));
	return units.filter((unit) => !unit.parentId || !ids.has(unit.parentId));
}

function resolveScope(units: BudgetUnit[], scope: string | undefined): string {
	const roots = rootsOf(units);
	return roots.find((root) => root.id === scope)?.id ?? roots[0]?.id ?? "";
}

export const Route = createFileRoute("/_authenticated/admin/budgets/")({
	validateSearch: OverviewSearchSchema,
	loaderDeps: ({ search }) => ({
		scope: search.scope,
		provider: search.provider,
		providers: providersOf(search.provider) ?? [DEFAULT_PROVIDER],
	}),
	loader: async ({ context: { queryClient }, deps }) => {
		const [session, units] = await Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			queryClient.ensureQueryData(budgetUnitsQueryOptions(deps.providers)),
			queryClient.ensureQueryData(budgetRequestsQueryOptions()),
		]);
		// Someone who manages nothing has only their own budget to look at.
		if (!session.managesAnything) {
			throw redirect({
				to: "/admin/budgets/mine",
				search: { provider: deps.provider },
				replace: true,
			});
		}
		const scopeId = resolveScope(units, deps.scope);
		await Promise.all([
			queryClient.ensureQueryData(
				unitDetailQueryOptions(deps.providers, scopeId),
			),
			queryClient.ensureQueryData(unitProvidersQueryOptions(scopeId)),
		]);
	},
	head: () => ({ meta: seo({ title: "AI budgets" }) }),
	component: Overview,
});

function Overview() {
	const search = Route.useSearch();
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const providers = useProviders();
	const { data: units } = useSuspenseQuery(budgetUnitsQueryOptions(providers));
	const { data: requests } = useSuspenseQuery(budgetRequestsQueryOptions());
	const scopeId = resolveScope(units, search.scope);
	const { data: detail } = useSuspenseQuery(
		unitDetailQueryOptions(providers, scopeId),
	);
	const { data: totals } = useSuspenseQuery(unitProvidersQueryOptions(scopeId));
	const roots = rootsOf(units);

	if (!detail) return null;
	const { unit } = detail;
	const budget = unit.budget + unit.topUp;
	const { cycle } = unit;
	const forecast = forecastOf(unit.spent, cycle);
	const cycleGone = cycle.daysGone / cycle.daysTotal;
	const isOneTime = cycle.cadence === "one-time";
	// The picked providers' requests only, like every other number on the page.
	const onProvider = requests.filter((request) =>
		providers.includes(request.provider),
	);
	const waiting = onProvider.filter(isWaitingOnMe);
	const oldest = waiting.reduce<string | undefined>(
		(min, request) =>
			!min || request.createdAt < min ? request.createdAt : min,
		undefined,
	);
	const inScope = units.filter(
		(candidate) =>
			candidate.id !== unit.id && isBelow(units, candidate, unit.id),
	);

	return (
		<div
			className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 py-5"
			data-testid="budgets-overview"
		>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex min-w-0 flex-col gap-0.5">
					<h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
						{unit.name}
						<span className="font-normal text-muted-foreground">
							{providersLabel(providers)}
						</span>
						<HealthBadge spent={unit.spent} limit={budget} cycle={cycle} />
					</h2>
					<CycleChip cycle={cycle} className="self-start" />
				</div>
				{roots.length > 1 ? (
					<ScopeSwitch roots={roots} activeId={unit.id} />
				) : null}
			</div>

			<ProviderStrip cycle={cycle} totals={totals} active={providers} />

			<div className="grid grid-cols-1 gap-3 @xs:grid-cols-2 @3xl:grid-cols-4">
				<StatTile
					label={isOneTime ? "Budget" : `Budget ${thisCycle(cycle.cadence)}`}
					value={formatMoney(budget)}
					detail={
						unit.topUp > 0
							? `${formatMoney(unit.budget)} ${perCycle(cycle.cadence)} + ${formatMoney(unit.topUp)} top-ups`
							: `${formatMoney(budget - unit.allocated)} not yet allocated`
					}
					testId="overview-budget"
				/>
				<StatTile
					label="Spent so far"
					value={formatMoney(unit.spent)}
					detail={`${formatPercent(budget > 0 ? unit.spent / budget : 0)} of the budget, ${formatPercent(cycleGone)} of ${cycleNoun(cycle.cadence)} gone`}
					testId="overview-spent"
				/>
				<StatTile
					label={`Forecast on ${formatShortDate(cycle.end)}`}
					value={formatMoney(forecast)}
					tone={
						forecast > budget
							? "danger"
							: forecast > budget * 0.9
								? "warning"
								: "default"
					}
					detail={
						forecast > budget
							? `${formatMoney(forecast - budget)} over at this pace`
							: `${formatMoney(budget - forecast)} to spare at this pace`
					}
					testId="overview-forecast"
				/>
				<Link
					to="/admin/budgets/requests"
					search={{ show: "waiting", provider: providerParam(providers) }}
					className="group rounded-xl outline-none focus-visible:ring-1 focus-visible:ring-ring"
					data-testid="overview-waiting"
				>
					<StatTile
						label="Waiting on you"
						value={String(waiting.length)}
						tone={waiting.length > 0 ? "warning" : "default"}
						className="h-full transition-colors group-hover:bg-accent"
						detail={
							oldest ? (
								<span className="flex items-center gap-1">
									Oldest asked {formatRelative(oldest, session.now)}
									<ArrowRightIcon className="size-3" />
								</span>
							) : (
								"No requests to decide"
							)
						}
					/>
				</Link>
			</div>

			<RecentRequests
				session={session}
				requests={onProvider}
				providerParam={providerParam(providers)}
				showsProvider={providers.length > 1}
			/>

			<div className="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,1fr)_320px]">
				<Panel
					title={`Spend ${thisCycle(cycle.cadence)}`}
					description={`Accumulated daily from ${formatShortDate(cycle.start)}. The dashed line is where this pace ends ${cycleNoun(cycle.cadence)}.`}
					testId="overview-spend-chart"
				>
					<SpendChart
						daily={detail.daily}
						series={detail.byProvider}
						budget={budget}
						cycle={cycle}
					/>
				</Panel>
				<NeedsAttention
					session={session}
					units={inScope}
					requests={onProvider}
				/>
			</div>

			<Breakdown detail={detail} />

			<div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
				{detail.history.length > 0 ? (
					<Panel
						title={pastCycles(cycle.cadence, detail.history.length + 1)}
						description={`Spend against each ${cycleNoun(cycle.cadence).replace("the ", "")}'s budget. ${cycle.label} shows the forecast, lighter.`}
					>
						<HistoryChart
							history={detail.history}
							current={{
								label: cycle.label,
								spent: unit.spent,
								forecast,
								budget,
							}}
							series={detail.byProvider.map((part) => ({
								provider: part.provider,
								history: part.history,
								spent:
									unit.byProvider.find((p) => p.provider === part.provider)
										?.spent ?? 0,
							}))}
						/>
					</Panel>
				) : null}
				<Panel
					title="Where it goes, by model"
					description={`${cycle.label} so far. Long-context work on the largest model costs the most.`}
				>
					{providers.length > 1 ? (
						<ProviderLegend providers={providers} className="mb-3" />
					) : null}
					<BarList
						items={detail.byModel.map((entry) => ({
							id: `${entry.provider}:${entry.model}`,
							label: entry.model,
							provider: providers.length > 1 ? entry.provider : undefined,
							value: entry.amount,
							detail: formatPercent(
								unit.spent > 0 ? entry.amount / unit.spent : 0,
							),
						}))}
					/>
				</Panel>
			</div>
		</div>
	);
}

/** Whether `unit` is under the unit `ancestorId`, through units the user can see. */
function isBelow(
	units: BudgetUnit[],
	unit: BudgetUnit,
	ancestorId: string,
): boolean {
	let parentId = unit.parentId;
	while (parentId) {
		if (parentId === ancestorId) return true;
		parentId =
			units.find((candidate) => candidate.id === parentId)?.parentId ?? null;
	}
	return false;
}

/** Switches between the user's top units, e.g. two departments. */
function ScopeSwitch({
	roots,
	activeId,
}: {
	roots: BudgetUnit[];
	activeId: string;
}) {
	return (
		<nav
			aria-label="Budget to show"
			className="flex rounded-full bg-control-active p-0.5"
			data-testid="overview-scope"
		>
			{roots.map((root) => {
				const Icon = UNIT_KIND_ICONS[root.kind];
				const isActive = root.id === activeId;
				return (
					<Link
						key={root.id}
						to="/admin/budgets"
						search={{ scope: root.id }}
						aria-current={isActive ? "page" : undefined}
						className={cn(
							buttonVariants({ variant: "ghost", size: "sm" }),
							isActive && "bg-card text-foreground shadow-sm hover:bg-card",
						)}
					>
						<Icon />
						{root.name}
					</Link>
				);
			})}
		</nav>
	);
}
