import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SplitIcon } from "lucide-react";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { formatShortDate } from "@/lib/api/budgets/cycles";
import {
	budgetSessionQueryOptions,
	budgetUnitsQueryOptions,
	unitDetailQueryOptions,
} from "@/lib/api/budgets/queries";
import type {
	BudgetSession,
	BudgetUnit,
	UnitDetail,
} from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { PeoplePanel } from "./-allocation/people-panel";
import { ProviderTabs } from "./-allocation/provider-tabs";
import { SplitPanel } from "./-allocation/split-panel";
import { UnitHeader } from "./-allocation/unit-header";
import { UnitTree } from "./-allocation/unit-tree";
import { BarList, HistoryChart, SpendChart } from "./-shared/charts";
import { pastCycles, thisCycle } from "./-shared/cycle";
import { cycleNoun, forecastOf } from "./-shared/format";
import { Panel } from "./-shared/meta";
import {
	DEFAULT_PROVIDER,
	providersOf,
	useProviders,
} from "./-shared/providers";

const AllocationSearchSchema = z.object({
	/** The selected unit. Absent: the first one the user manages. */
	unit: z.string().optional(),
});

/** The unit to show: the one asked for, else the top of what the user manages. */
function resolveUnitId(
	units: BudgetUnit[],
	unitId: string | undefined,
): string | undefined {
	return unitId ?? units[0]?.id;
}

export const Route = createFileRoute(
	"/_authenticated/admin/budgets/allocation",
)({
	validateSearch: AllocationSearchSchema,
	loaderDeps: ({ search }) => ({
		unit: search.unit,
		// One provider at a time: each is a budget of its own.
		providers: (providersOf(search.provider) ?? [DEFAULT_PROVIDER]).slice(0, 1),
	}),
	loader: async ({ context: { queryClient }, deps }) => {
		const units = await queryClient.ensureQueryData(
			budgetUnitsQueryOptions(deps.providers),
		);
		const unitId = resolveUnitId(units, deps.unit);
		// Awaited, so picking a unit swaps the detail in one go instead of flashing a fallback.
		if (unitId) {
			await queryClient.ensureQueryData(
				unitDetailQueryOptions(deps.providers, unitId),
			);
		}
	},
	head: () => ({
		meta: seo({
			title: "Budget allocation",
			description: "Split AI budgets between departments, teams and people.",
		}),
	}),
	component: Allocation,
});

/**
 * Where budgets are defined: the units the user manages on the left, and the selected
 * one on the right, with its split between children or people and its spend. One
 * provider at a time: each provider is a budget of its own.
 */
function Allocation() {
	const search = Route.useSearch();
	const providers = useProviders();
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const { data: units } = useSuspenseQuery(budgetUnitsQueryOptions(providers));
	const unitId = resolveUnitId(units, search.unit);

	if (!unitId) {
		return (
			<EmptyState
				title="No budgets to allocate"
				description="You don't manage any budget. Your own limits are in My budget."
			/>
		);
	}

	return (
		<div className="flex h-full min-h-0" data-testid="allocation">
			<UnitTree units={units} activeUnitId={unitId} />
			<div className="@container relative min-w-0 flex-1 overflow-y-auto">
				{/* Keyed: drafts belong to one unit and provider, and must not follow the user. */}
				<UnitView
					key={`${providers.join(",")}:${unitId}`}
					unitId={unitId}
					session={session}
				/>
			</div>
		</div>
	);
}

function UnitView({
	unitId,
	session,
}: {
	unitId: string;
	session: BudgetSession;
}) {
	const providers = useProviders();
	const { data: detail } = useSuspenseQuery(
		unitDetailQueryOptions(providers, unitId),
	);
	if (!detail) {
		return (
			<EmptyState
				title="Budget not available"
				description="It doesn't exist, or you don't manage it."
			/>
		);
	}
	return <UnitBody detail={detail} session={session} />;
}

function UnitBody({
	detail,
	session,
}: {
	detail: UnitDetail;
	session: BudgetSession;
}) {
	const { unit } = detail;
	const limit = unit.budget + unit.topUp;
	// A team's people, or a department's while it has no teams (or some are still in it).
	const hasPeople =
		unit.kind === "team" ||
		(unit.kind === "department" &&
			(detail.children.length === 0 || detail.allocations.length > 0));
	const { cycle } = unit;

	return (
		<div className="mx-auto flex max-w-6xl flex-col gap-5 p-6">
			<ProviderTabs unit={unit} />
			<UnitHeader detail={detail} session={session} />

			<Panel
				title={`Spend ${thisCycle(cycle.cadence)}`}
				description={`Accumulated spend against the budget from ${formatShortDate(cycle.start)}. The dashed line is where this pace ends ${cycleNoun(cycle.cadence)}.`}
				testId="allocation-spend-chart"
			>
				<SpendChart daily={detail.daily} budget={limit} cycle={cycle} />
			</Panel>

			{detail.children.length > 0 ? <SplitPanel detail={detail} /> : null}
			{hasPeople ? <PeoplePanel detail={detail} /> : null}

			<div className="grid grid-cols-1 gap-5 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				{detail.history.length > 0 ? (
					<Panel
						title={pastCycles(cycle.cadence, detail.history.length + 1)}
						description={`Spent per cycle; the dashed cap is that cycle's budget. ${cycle.label} shows its forecast lighter.`}
						testId="allocation-history"
					>
						<HistoryChart
							history={detail.history}
							current={{
								label: cycle.label,
								spent: unit.spent,
								forecast: forecastOf(unit.spent, cycle),
								budget: limit,
							}}
						/>
					</Panel>
				) : null}
				<Panel
					title="Spend by model"
					description={`${cycle.label}, so far.`}
					testId="allocation-by-model"
				>
					<BarList
						items={detail.byModel.map((entry) => ({
							id: `${entry.provider}:${entry.model}`,
							label: entry.model,
							value: entry.amount,
						}))}
					/>
				</Panel>
			</div>
		</div>
	);
}

function EmptyState({
	title,
	description,
}: {
	title: string;
	description: string;
}) {
	return (
		<div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
			<SplitIcon className="size-8 text-muted-foreground" aria-hidden />
			<div className="flex flex-col gap-1">
				<h2 className="text-base font-medium">{title}</h2>
				<p className="text-sm text-muted-foreground">{description}</p>
			</div>
			<div className="flex gap-2">
				<Link
					to="/admin/budgets/allocation"
					className={buttonVariants({ variant: "outline" })}
				>
					Back to allocation
				</Link>
				<Link
					to="/admin/budgets/mine"
					className={buttonVariants({ variant: "ghost" })}
				>
					My budget
				</Link>
			</div>
		</div>
	);
}
