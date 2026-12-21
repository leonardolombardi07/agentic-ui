import { cycleContaining } from "@/lib/api/budgets/cycles";
import type { BudgetPerson, UsageRow } from "@/lib/api/types/budgets";

/** A day range, both ends included, as "YYYY-MM-DD". */
export type Period = { from: string; to: string };

/** One person's spend in the period, over every team and department in view. */
export type PersonUsage = {
	person: BudgetPerson;
	spent: number;
	/** What their limits allow for the period: each limit spread over its own cycle's days. */
	periodLimit: number;
	units: { unitId: string; unitName: string; spent: number }[];
};

export type UsageSort = "spend" | "pace" | "name";

/** Rows in view: under the chosen unit, for the chosen people. Empty filters keep all. */
export function filterRows(
	rows: UsageRow[],
	{ unitId, people }: { unitId?: string; people?: string[] },
): UsageRow[] {
	return rows.filter(
		(row) =>
			(!unitId || row.path.includes(unitId)) &&
			(!people || people.length === 0 || people.includes(row.person.id)),
	);
}

function inPeriod(date: string, period: Period): boolean {
	return date >= period.from && date <= period.to;
}

/** Days in the period, both ends included. */
export function daysIn(period: Period): number {
	const ms = Date.parse(period.to) - Date.parse(period.from);
	return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

/**
 * What a limit allows over the period, at the pace its cycle sets: a $600 monthly limit
 * gives about $20 a day, a yearly one a 365th a day. A one-time budget only counts the
 * days it runs.
 */
function allowanceOf(row: UsageRow, period: Period): number {
	const { cycle } = row;
	const perDay = row.limit / cycle.daysTotal;
	if (cycle.cadence !== "one-time") return perDay * daysIn(period);
	const from = period.from > cycle.start ? period.from : cycle.start;
	const to = period.to < cycle.end ? period.to : cycle.end;
	return from > to ? 0 : perDay * daysIn({ from, to });
}

/** Spend per person in the period, sorted. A person in two teams is one bar with both parts. */
export function byPerson(
	rows: UsageRow[],
	period: Period,
	sort: UsageSort,
): PersonUsage[] {
	const people = new Map<string, PersonUsage>();
	for (const row of rows) {
		const spent = row.daily
			.filter((day) => inPeriod(day.date, period))
			.reduce((total, day) => total + day.amount, 0);
		const entry = people.get(row.person.id) ?? {
			person: row.person,
			spent: 0,
			periodLimit: 0,
			units: [],
		};
		entry.spent += spent;
		entry.periodLimit += allowanceOf(row, period);
		entry.units.push({ unitId: row.unitId, unitName: row.unitName, spent });
		people.set(row.person.id, entry);
	}
	const list = [...people.values()];
	const compare: Record<UsageSort, (a: PersonUsage, b: PersonUsage) => number> =
		{
			spend: (a, b) => b.spent - a.spent,
			pace: (a, b) => paceOf(b) - paceOf(a),
			name: (a, b) => a.person.name.localeCompare(b.person.name),
		};
	return list.sort(compare[sort]);
}

/** Spend against what the limit allows for the period: above 1 is faster than it lasts. */
export function paceOf(usage: PersonUsage): number {
	return usage.periodLimit > 0 ? usage.spent / usage.periodLimit : 0;
}

/** Total spend per day of the period, for everyone in view. */
export function byDay(
	rows: UsageRow[],
	period: Period,
): { date: string; amount: number }[] {
	const days = new Map<string, number>();
	for (const row of rows) {
		for (const day of row.daily) {
			if (!inPeriod(day.date, period)) continue;
			days.set(day.date, (days.get(day.date) ?? 0) + day.amount);
		}
	}
	return [...days.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([date, amount]) => ({ date, amount }));
}

/**
 * Days added up into weeks (Monday to Sunday), for periods too long to read day by day.
 * Each week is dated by its Monday, or the period's first day for a partial first week.
 */
export function byWeek(
	days: { date: string; amount: number }[],
): { date: string; amount: number }[] {
	const weeks = new Map<string, number>();
	for (const day of days) {
		const monday = cycleContaining("weekly", day.date, null).start;
		const key = days[0] && monday < days[0].date ? days[0].date : monday;
		weeks.set(key, (weeks.get(key) ?? 0) + day.amount);
	}
	return [...weeks.entries()].map(([date, amount]) => ({ date, amount }));
}

/** Longer than this, the day columns get too thin to point at: show weeks. */
export const MAX_DAY_COLUMNS = 62;
