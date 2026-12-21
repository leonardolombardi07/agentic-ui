import type { BudgetCadence } from "@/lib/api/types/budgets";

/*
 * Budget cycles as dates. Everything works on ISO dates (`2026-12-18`) in UTC, so the
 * server and the browser agree whatever the machine's time zone.
 */

const DAY_MS = 86_400_000;

const SHORT_MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

/** A cycle's first and last day, both included. */
export type DateRange = { start: string; end: string };

function toMs(date: string): number {
	return Date.parse(`${date}T00:00:00Z`);
}

function fromMs(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
	return fromMs(toMs(date) + days * DAY_MS);
}

/** Days from `from` to `to`, both included: the same day is 1. */
export function daysIn(range: DateRange): number {
	return Math.round((toMs(range.end) - toMs(range.start)) / DAY_MS) + 1;
}

/** Days from `from` to `to`, `to` excluded: the same day is 0. */
export function daysBetween(from: string, to: string): number {
	return Math.round((toMs(to) - toMs(from)) / DAY_MS);
}

/** 0 for Sunday to 6 for Saturday. */
export function weekdayOf(date: string): number {
	return new Date(toMs(date)).getUTCDay();
}

function parts(date: string): { year: number; month: number; day: number } {
	const [year, month, day] = date.split("-").map(Number);
	return { year, month, day };
}

function iso(year: number, month: number, day: number): string {
	return fromMs(Date.UTC(year, month - 1, day));
}

/** The last day of a month, `month` 1 to 12. */
function lastDay(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * The cycle of a recurring cadence that contains `date`. Weeks start on Monday, quarters
 * and years on the calendar's. A one-time budget has one cycle: its fixed dates.
 */
export function cycleContaining(
	cadence: BudgetCadence,
	date: string,
	fixed: DateRange | null,
): DateRange {
	const { year, month } = parts(date);
	switch (cadence) {
		case "weekly": {
			const back = (weekdayOf(date) + 6) % 7;
			const start = addDays(date, -back);
			return { start, end: addDays(start, 6) };
		}
		case "monthly":
			return {
				start: iso(year, month, 1),
				end: iso(year, month, lastDay(year, month)),
			};
		case "quarterly": {
			const first = month - ((month - 1) % 3);
			return {
				start: iso(year, first, 1),
				end: iso(year, first + 2, lastDay(year, first + 2)),
			};
		}
		case "yearly":
			return { start: iso(year, 1, 1), end: iso(year, 12, 31) };
		case "one-time":
			return fixed ?? { start: date, end: date };
	}
}

/** The cycle before `cycle`. A one-time budget has none. */
export function previousCycle(
	cadence: BudgetCadence,
	cycle: DateRange,
): DateRange | null {
	if (cadence === "one-time") return null;
	return cycleContaining(cadence, addDays(cycle.start, -1), null);
}

function shortDay(date: string): string {
	const { month, day } = parts(date);
	return `${SHORT_MONTHS[month - 1]} ${day}`;
}

/**
 * "Dec 1". Given the reader's `year`, a date in another year says it: "Jan 1, 2027". Dates
 * people read here are near today, so without one the year stays out.
 */
export function formatShortDate(date: string, year?: number): string {
	const { year: own } = parts(date);
	return year === undefined || own === year
		? shortDay(date)
		: `${shortDay(date)}, ${own}`;
}

/** "Dec 14 - 20", "Nov 30 - Dec 6", or across years with both years. */
export function formatRange(range: DateRange): string {
	const start = parts(range.start);
	const end = parts(range.end);
	if (start.year !== end.year) {
		return `${shortDay(range.start)}, ${start.year} - ${shortDay(range.end)}, ${end.year}`;
	}
	if (start.month === end.month) {
		return `${shortDay(range.start)} - ${end.day}`;
	}
	return `${shortDay(range.start)} - ${shortDay(range.end)}`;
}

/** A cycle's short name: "Dec 2026", "Q4 2026", "2026", "Dec 14 - 20" or its dates. */
export function cycleLabel(cadence: BudgetCadence, range: DateRange): string {
	const { year, month } = parts(range.start);
	switch (cadence) {
		case "weekly":
			return formatRange(range);
		case "monthly":
			return `${SHORT_MONTHS[month - 1]} ${year}`;
		case "quarterly":
			return `Q${Math.ceil(month / 3)} ${year}`;
		case "yearly":
			return String(year);
		case "one-time":
			return `${formatRange(range)}, ${parts(range.end).year}`;
	}
}

/** Calendar months a range touches, at least 1: what a one-time budget spreads over. */
function monthsTouched(range: DateRange): number {
	const start = parts(range.start);
	const end = parts(range.end);
	return Math.max(
		1,
		(end.year - start.year) * 12 + (end.month - start.month) + 1,
	);
}

/**
 * How many of a cadence's cycles fit in a month, to compare budgets of different
 * cadences: a quarterly $9,000 is $3,000 a month, a weekly $1,000 is about $4,333.
 */
export function perMonth(cadence: BudgetCadence, range: DateRange): number {
	switch (cadence) {
		case "weekly":
			return 52 / 12;
		case "monthly":
			return 1;
		case "quarterly":
			return 1 / 3;
		case "yearly":
			return 1 / 12;
		case "one-time":
			return 1 / monthsTouched(range);
	}
}
