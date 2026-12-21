import type { BudgetSession } from "@/lib/api/types/budgets";

const wholeDollars = new Intl.NumberFormat("en", {
	style: "currency",
	currency: "USD",
	maximumFractionDigits: 0,
});

const cents = new Intl.NumberFormat("en", {
	style: "currency",
	currency: "USD",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

const compact = new Intl.NumberFormat("en", {
	style: "currency",
	currency: "USD",
	notation: "compact",
	maximumFractionDigits: 1,
});

/** "$1,234". Under $10 keeps cents, so a light user doesn't read "$0". */
export function formatMoney(amount: number): string {
	return Math.abs(amount) < 10 && amount !== 0
		? cents.format(amount)
		: wholeDollars.format(amount);
}

/** "$12.3K", for axes and tight spots. */
export function formatMoneyCompact(amount: number): string {
	return Math.abs(amount) < 10_000
		? wholeDollars.format(amount)
		: compact.format(amount);
}

/** "84%". */
export function formatPercent(ratio: number): string {
	return `${Math.round(ratio * 100)}%`;
}

const dayFormat = new Intl.DateTimeFormat("en", {
	month: "short",
	day: "numeric",
	// Fixed, so the server and the browser render the same text.
	timeZone: "UTC",
});

const dateTimeFormat = new Intl.DateTimeFormat("en", {
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
	timeZone: "UTC",
});

const monthFormat = new Intl.DateTimeFormat("en", {
	month: "short",
	timeZone: "UTC",
});

/** "Dec 18". */
export function formatDay(iso: string): string {
	return dayFormat.format(new Date(iso));
}

/** "Dec 18, 2:20 PM". */
export function formatDateTime(iso: string): string {
	return dateTimeFormat.format(new Date(iso));
}

/** "2026-07" -> "Jul". */
export function formatMonth(month: string): string {
	return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}

/**
 * "3h ago", "2d ago", "in 4h". Against the API's clock, not the browser's, so the
 * server and the browser agree and the mock's fixed "now" reads right.
 */
export function formatRelative(iso: string, now: string): string {
	const diff = Date.parse(iso) - Date.parse(now);
	const minutes = Math.round(Math.abs(diff) / 60_000);
	const text =
		minutes < 1
			? "now"
			: minutes < 60
				? `${minutes}m`
				: minutes < 60 * 24
					? `${Math.round(minutes / 60)}h`
					: `${Math.round(minutes / (60 * 24))}d`;
	if (text === "now") return "just now";
	return diff < 0 ? `${text} ago` : `in ${text}`;
}

/** Where the month ends at the current pace: spend per day so far, times the days in it. */
export function forecastOf(
	spent: number,
	month: Pick<BudgetSession, "dayOfMonth" | "daysInMonth">,
): number {
	return (spent / month.dayOfMonth) * month.daysInMonth;
}

/** How a budget is doing. Status colors carry it, always with an icon and words. */
export type Health = "healthy" | "watch" | "over";

/**
 * Over: spent it all, or will at this pace. Watch: will end above 90%, or already above
 * the last alert threshold before 100%. Healthy otherwise.
 */
export function healthOf(
	spent: number,
	limit: number,
	month: Pick<BudgetSession, "dayOfMonth" | "daysInMonth">,
): Health {
	if (limit <= 0) return spent > 0 ? "over" : "healthy";
	const forecast = forecastOf(spent, month) / limit;
	if (spent >= limit || forecast > 1) return "over";
	if (forecast > 0.9 || spent / limit >= 0.8) return "watch";
	return "healthy";
}

/** The day spend reaches the limit at this pace, or undefined if it won't this month. */
export function runOutDay(
	spent: number,
	limit: number,
	month: Pick<BudgetSession, "dayOfMonth" | "daysInMonth">,
): number | undefined {
	if (spent <= 0) return undefined;
	const perDay = spent / month.dayOfMonth;
	const day = Math.ceil(limit / perDay);
	return day <= month.daysInMonth ? Math.max(day, month.dayOfMonth) : undefined;
}

/** "Marina Costa" -> "MC". */
export function initialsOf(name: string): string {
	const words = name.split(/\s+/).filter(Boolean);
	const first = words[0]?.[0] ?? "";
	const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
	return `${first}${last}`.toUpperCase();
}
