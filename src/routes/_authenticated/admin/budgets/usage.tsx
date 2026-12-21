import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { formatRange } from "@/lib/api/budgets/cycles";
import {
	budgetSessionQueryOptions,
	budgetUnitsQueryOptions,
	usageQueryOptions,
} from "@/lib/api/budgets/queries";
import type { BudgetPerson, BudgetUnit } from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { formatMoney, formatPercent } from "./-shared/format";
import { HelpTip } from "./-shared/help-tip";
import { Panel, StatTile } from "./-shared/meta";
import {
	PeriodFilter,
	PeriodSearchSchema,
	periodOf,
	presetRange,
} from "./-shared/period-filter";
import {
	DEFAULT_PROVIDER,
	providersLabel,
	providersOf,
	useProviders,
} from "./-shared/providers";
import {
	byDay,
	byPerson,
	byWeek,
	daysIn,
	filterRows,
	MAX_DAY_COLUMNS,
	type Period,
	paceOf,
} from "./-usage/aggregate";
import { DailyColumns } from "./-usage/daily-columns";
import { PeopleFilter } from "./-usage/filters";
import { PersonBars } from "./-usage/person-bars";

/** Every filter lives in the URL, so a view can be shared and survives a reload. */
const UsageSearchSchema = z.object({
	/** The period, both ends included. Absent: the month so far. */
	...PeriodSearchSchema.shape,
	/** Only people under this unit. */
	unit: z.string().optional(),
	/** Only these people. */
	people: z.array(z.string()).optional(),
	sort: z.enum(["spend", "pace", "name"]).optional(),
});

export const Route = createFileRoute("/_authenticated/admin/budgets/usage")({
	validateSearch: UsageSearchSchema,
	loaderDeps: ({ search }) => ({
		provider: search.provider,
		providers: providersOf(search.provider) ?? [DEFAULT_PROVIDER],
	}),
	loader: async ({ context: { queryClient }, deps }) => {
		const [session] = await Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			queryClient.ensureQueryData(usageQueryOptions(deps.providers)),
			queryClient.ensureQueryData(budgetUnitsQueryOptions(deps.providers)),
		]);
		// Usage is about the people one manages; everyone else has My budget.
		if (!session.managesAnything) {
			throw redirect({
				to: "/admin/budgets/mine",
				search: { provider: deps.provider },
				replace: true,
			});
		}
	},
	head: () => ({
		meta: seo({
			title: "AI usage by person",
			description: "Who spends what, in any period, team or department.",
		}),
	}),
	component: Usage,
});

/** The units to filter by, as a tree: each after its parent, with its depth. */
function unitOptions(
	units: BudgetUnit[],
	inView: Set<string>,
): { unit: BudgetUnit; depth: number }[] {
	const visible = units.filter((unit) => inView.has(unit.id));
	const ids = new Set(visible.map((unit) => unit.id));
	const options: { unit: BudgetUnit; depth: number }[] = [];
	function walk(parentId: string | null, depth: number) {
		for (const unit of visible) {
			const isRoot = !unit.parentId || !ids.has(unit.parentId);
			if (parentId === null ? isRoot : unit.parentId === parentId) {
				options.push({ unit, depth });
				walk(unit.id, depth + 1);
			}
		}
	}
	walk(null, 0);
	return options;
}

/**
 * How much each person spends, for any period this year, under any team or department the
 * user manages. Each limit is spread over its own cycle, so monthly, quarterly and
 * one-time budgets compare fairly over the same days. Bars compare people; the day columns show the period's shape.
 */
function Usage() {
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const providers = useProviders();
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const { data: rows } = useSuspenseQuery(usageQueryOptions(providers));
	const { data: units } = useSuspenseQuery(budgetUnitsQueryOptions(providers));

	const { today } = session;
	const monthSoFar = presetRange("this-month", today);
	const range = periodOf(search, monthSoFar) ?? monthSoFar;
	const period: Period = { from: range.start, to: range.end };
	const sort = search.sort ?? "spend";
	const selectedPeople = search.people ?? [];

	const inUnit = filterRows(rows, { unitId: search.unit });
	const inView = filterRows(inUnit, { people: selectedPeople });
	const people = byPerson(inView, period, sort);
	const daily = byDay(inView, period);
	const isWeekly = daysIn(period) > MAX_DAY_COLUMNS;
	const days = isWeekly ? byWeek(daily) : daily;
	const total = people.reduce((sum, usage) => sum + usage.spent, 0);
	const periodLimit = people.reduce((sum, usage) => sum + usage.periodLimit, 0);
	const overPace = people.filter((usage) => paceOf(usage) > 1).length;

	const choosable = new Map<string, BudgetPerson>();
	for (const row of inUnit) choosable.set(row.person.id, row.person);
	const peopleOptions = [...choosable.values()].sort((a, b) =>
		a.name.localeCompare(b.name),
	);
	const options = unitOptions(units, new Set(rows.flatMap((row) => row.path)));
	const isFiltered = Boolean(
		search.from || search.to || search.unit || selectedPeople.length > 0,
	);

	function update(next: Partial<z.infer<typeof UsageSearchSchema>>) {
		void navigate({
			search: (prev) => ({ ...prev, ...next }),
			replace: true,
		});
	}

	return (
		<div
			className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 py-5"
			data-testid="usage"
		>
			<div className="flex flex-col gap-0.5">
				<h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
					Usage by person
					<span className="font-normal text-muted-foreground">
						{providersLabel(providers)}
					</span>
					<HelpTip label="About usage">
						{formatRange(range)}, {daysIn(period)} days. Only the departments
						and teams you manage. Each limit counts at its own cycle's pace.
					</HelpTip>
				</h2>
			</div>

			{/* One row of filters above everything they change. */}
			<div
				className="flex flex-wrap items-center gap-2"
				data-testid="usage-filters"
			>
				<PeriodFilter
					value={range}
					presets={[
						"7d",
						"30d",
						"this-week",
						"this-month",
						"last-month",
						"this-quarter",
						"this-year",
					]}
					today={today}
					allowAny={false}
					earliest={presetRange("this-year", today).start}
					onChange={(next) => {
						const isDefault =
							next?.start === monthSoFar.start && next.end === monthSoFar.end;
						update({
							from: isDefault ? undefined : next?.start,
							to: isDefault ? undefined : next?.end,
						});
					}}
					testId="usage-period"
				/>
				<Select
					items={[
						{ value: "all", label: "Everything I manage" },
						...options.map(({ unit }) => ({
							value: unit.id,
							label: unit.name,
						})),
					]}
					value={search.unit ?? "all"}
					onValueChange={(value) =>
						update({
							unit: value === "all" || value === null ? undefined : value,
							// People outside the new unit would silently empty the chart.
							people: undefined,
						})
					}
				>
					<SelectTrigger
						size="sm"
						aria-label="Department or team"
						className="w-48"
						data-testid="usage-unit"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">Everything I manage</SelectItem>
						{options.map(({ unit, depth }) => (
							<SelectItem key={unit.id} value={unit.id}>
								<span style={{ paddingLeft: depth * 12 }}>{unit.name}</span>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<PeopleFilter
					people={peopleOptions}
					selected={selectedPeople}
					onChange={(next) =>
						update({ people: next.length > 0 ? next : undefined })
					}
				/>
				{isFiltered ? (
					<Button
						variant="ghost"
						size="sm"
						onClick={() =>
							update({
								from: undefined,
								to: undefined,
								unit: undefined,
								people: undefined,
							})
						}
						data-testid="usage-clear"
					>
						Clear
					</Button>
				) : null}
			</div>

			<div className="grid grid-cols-1 gap-3 @xs:grid-cols-2 @3xl:grid-cols-4">
				<StatTile
					label="Spent in the period"
					value={formatMoney(total)}
					detail={`${formatPercent(periodLimit > 0 ? total / periodLimit : 0)} of what the limits allow`}
					testId="usage-total"
				/>
				<StatTile
					label="People"
					value={String(people.length)}
					detail={
						selectedPeople.length > 0 ? "Picked by you" : "Everyone in view"
					}
				/>
				<StatTile
					label="Average per person"
					value={formatMoney(people.length > 0 ? total / people.length : 0)}
					detail={`${formatMoney(people.length > 0 ? total / people.length / daysIn(period) : 0)} a day`}
				/>
				<StatTile
					label="Faster than their limit"
					value={String(overPace)}
					tone={overPace > 0 ? "warning" : "default"}
					detail={
						overPace > 0
							? "Spending faster than their limits allow"
							: "Everyone on pace"
					}
					testId="usage-over-pace"
				/>
			</div>

			<Panel
				title="Spend per person"
				description="Hover a bar for where it was spent."
				action={
					<Select
						items={[
							{ value: "spend", label: "Most spent" },
							{ value: "pace", label: "Fastest pace" },
							{ value: "name", label: "Name" },
						]}
						value={sort}
						onValueChange={(value) => {
							if (value === "pace" || value === "name") update({ sort: value });
							else update({ sort: undefined });
						}}
					>
						<SelectTrigger
							size="sm"
							aria-label="Sort by"
							className="w-36"
							data-testid="usage-sort"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="spend">Most spent</SelectItem>
							<SelectItem value="pace">Fastest pace</SelectItem>
							<SelectItem value="name">Name</SelectItem>
						</SelectContent>
					</Select>
				}
				testId="usage-people-panel"
			>
				{people.length > 0 ? (
					<PersonBars people={people} />
				) : (
					<p className="py-6 text-center text-sm text-muted-foreground">
						Nobody in view. Clear a filter to see more people.
					</p>
				)}
			</Panel>

			<Panel
				title={isWeekly ? "Spend per week" : "Spend per day"}
				description={
					isWeekly
						? "Everyone in view, added up by week, Monday to Sunday."
						: "Everyone in view, added up. Weekends are the low ones."
				}
				testId="usage-daily-panel"
			>
				<DailyColumns days={days} step={isWeekly ? "week" : "day"} />
			</Panel>
		</div>
	);
}
