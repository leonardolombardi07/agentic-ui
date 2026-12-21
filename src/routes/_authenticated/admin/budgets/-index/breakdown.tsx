import { Link } from "@tanstack/react-router";
import type { BudgetCycle, UnitDetail } from "@/lib/api/types/budgets";
import { CADENCE_LABELS } from "../-shared/cycle";
import { forecastOf, formatMoney, formatPercent } from "../-shared/format";
import {
	HealthBadge,
	Panel,
	PersonAvatar,
	UNIT_KIND_ICONS,
	UsageMeter,
} from "../-shared/meta";

type Row = {
	id: string;
	name: string;
	icon: React.ReactNode;
	spent: number;
	limit: number;
	thresholds: number[];
	cycle: BudgetCycle;
	/** Units link to their allocation; people don't have a page. */
	unitId?: string;
};

/**
 * One line per part of the budget: the child units of an organization or department, or
 * the people of a team (or of a department without teams). Sorted by forecast, so the ones heading over come first.
 */
export function Breakdown({ detail }: { detail: UnitDetail }) {
	const isPeople = detail.children.length === 0;
	const rows: Row[] = isPeople
		? detail.allocations.map((allocation) => ({
				id: allocation.person.id,
				name: allocation.person.name,
				icon: <PersonAvatar person={allocation.person} size="sm" />,
				spent: allocation.spent,
				limit: allocation.limit + allocation.topUp,
				thresholds: [],
				cycle: allocation.cycle,
			}))
		: detail.children.map((child) => {
				const Icon = UNIT_KIND_ICONS[child.kind];
				return {
					id: child.id,
					name: child.name,
					icon: <Icon className="size-4 text-muted-foreground" />,
					spent: child.spent,
					limit: child.budget + child.topUp,
					thresholds: [],
					cycle: child.cycle,
					unitId: child.id,
				};
			});
	const sorted = [...rows].sort(
		(a, b) =>
			forecastOf(b.spent, b.cycle) / Math.max(b.limit, 1) -
			forecastOf(a.spent, a.cycle) / Math.max(a.limit, 1),
	);

	return (
		<Panel
			title={isPeople ? "People" : "Budgets inside"}
			description={
				isPeople
					? "Each person's limit this cycle. The lighter part of a bar is where their pace ends it."
					: "How each part is doing in its own cycle. The lighter part of a bar is where its pace ends that cycle; ticks are alert thresholds."
			}
			testId="overview-breakdown"
		>
			{sorted.length === 0 ? (
				<p className="text-sm text-muted-foreground">Nothing allocated yet.</p>
			) : (
				<div className="flex flex-col">
					<div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_6rem_6rem_7rem] gap-4 border-b border-border px-2 pb-2 text-xs text-muted-foreground @3xl:grid">
						<span>{isPeople ? "Person" : "Budget"}</span>
						<span>Spent of limit</span>
						<span className="text-right">Spent</span>
						<span className="text-right">Forecast</span>
						<span />
					</div>
					<ul className="flex flex-col">
						{sorted.map((row) => {
							const forecast = forecastOf(row.spent, row.cycle);
							const content = (
								<>
									<span className="flex min-w-0 items-center gap-2 text-sm font-medium">
										{row.icon}
										<span className="flex min-w-0 flex-col">
											<span className="truncate">{row.name}</span>
											{/* Parts can run on other cycles than this budget: say which. */}
											{row.cycle.cadence !== detail.unit.cycle.cadence ? (
												<span
													className="truncate text-xs font-normal text-muted-foreground"
													data-testid="breakdown-cycle"
												>
													{CADENCE_LABELS[row.cycle.cadence]} -{" "}
													{row.cycle.label}
												</span>
											) : null}
										</span>
									</span>
									<span className="order-last col-span-2 flex min-w-0 flex-col justify-center gap-1 @3xl:order-none @3xl:col-span-1">
										<UsageMeter
											spent={row.spent}
											limit={row.limit}
											cycle={row.cycle}
											thresholds={row.thresholds}
										/>
										<span className="text-xs text-muted-foreground tabular-nums">
											{formatPercent(row.limit > 0 ? row.spent / row.limit : 0)}{" "}
											of {formatMoney(row.limit)}
										</span>
									</span>
									<span className="hidden text-right text-sm tabular-nums @3xl:block">
										{formatMoney(row.spent)}
									</span>
									<span className="hidden text-right text-sm text-muted-foreground tabular-nums @3xl:block">
										{formatMoney(forecast)}
									</span>
									<span className="flex justify-end">
										<HealthBadge
											spent={row.spent}
											limit={row.limit}
											cycle={row.cycle}
										/>
									</span>
								</>
							);
							const className =
								"grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-lg px-2 py-2.5 @3xl:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_6rem_6rem_7rem]";
							return (
								<li
									key={row.id}
									className="border-b border-border last:border-0"
								>
									{row.unitId ? (
										<Link
											to="/admin/budgets/allocation"
											search={{ unit: row.unitId }}
											className={`${className} text-foreground outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring`}
											data-testid="breakdown-row"
										>
											{content}
										</Link>
									) : (
										<div className={className} data-testid="breakdown-row">
											{content}
										</div>
									)}
								</li>
							);
						})}
					</ul>
				</div>
			)}
		</Panel>
	);
}
