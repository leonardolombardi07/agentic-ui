import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	addDays,
	cycleContaining,
	type DateRange,
	formatRange,
} from "@/lib/api/budgets/cycles";

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * A period in the URL, as two dates (both included). Presets resolve to dates too, so a
 * shared link shows the same rows tomorrow, and "custom" needs nothing extra.
 */
export const PeriodSearchSchema = z.object({
	from: IsoDateSchema.optional(),
	to: IsoDateSchema.optional(),
});

export type PeriodSearch = z.infer<typeof PeriodSearchSchema>;

export type PeriodPreset =
	| "7d"
	| "30d"
	| "this-week"
	| "this-month"
	| "last-month"
	| "this-quarter"
	| "this-year";

const PRESET_LABELS: Record<PeriodPreset, string> = {
	"7d": "Last 7 days",
	"30d": "Last 30 days",
	"this-week": "This week",
	"this-month": "This month",
	"last-month": "Last month",
	"this-quarter": "This quarter",
	"this-year": "This year",
};

export function presetRange(preset: PeriodPreset, today: string): DateRange {
	switch (preset) {
		case "7d":
			return { start: addDays(today, -6), end: today };
		case "30d":
			return { start: addDays(today, -29), end: today };
		case "this-week":
			return { ...cycleContaining("weekly", today, null), end: today };
		case "this-month":
			return { ...cycleContaining("monthly", today, null), end: today };
		case "last-month": {
			const { start } = cycleContaining("monthly", today, null);
			return cycleContaining("monthly", addDays(start, -1), null);
		}
		case "this-quarter":
			return { ...cycleContaining("quarterly", today, null), end: today };
		case "this-year":
			return { ...cycleContaining("yearly", today, null), end: today };
	}
}

/** The period the search asks for, or `fallback` (undefined: any time). */
export function periodOf(
	search: PeriodSearch,
	fallback?: DateRange,
): DateRange | undefined {
	if (search.from && search.to) {
		return search.from <= search.to
			? { start: search.from, end: search.to }
			: { start: search.to, end: search.from };
	}
	return fallback;
}

/** Whether an ISO date or timestamp falls in the period; any time when there is none. */
export function isInPeriod(at: string, period: DateRange | undefined): boolean {
	if (!period) return true;
	const day = at.slice(0, 10);
	return day >= period.start && day <= period.end;
}

/**
 * Picks a period: the presets people reach for, then exact dates. Lists (requests, the
 * audit log) start at "Any time"; spend starts at a period and has no "any".
 */
export function PeriodFilter({
	value,
	presets,
	today,
	allowAny = true,
	earliest,
	onChange,
	testId,
}: {
	value: DateRange | undefined;
	presets: PeriodPreset[];
	today: string;
	/** Offer "Any time", which clears the period. */
	allowAny?: boolean;
	/** The first date with data, for the custom inputs. */
	earliest?: string;
	onChange: (next: DateRange | undefined) => void;
	testId: string;
}) {
	const matched = value
		? presets.find((preset) => {
				const range = presetRange(preset, today);
				return range.start === value.start && range.end === value.end;
			})
		: undefined;
	const [isCustom, setIsCustom] = useState(Boolean(value) && !matched);
	// Custom stays custom while dates are edited, even when they happen to match a preset.
	const selected = !value
		? allowAny
			? "any"
			: "custom"
		: isCustom
			? "custom"
			: (matched ?? "custom");
	const items = [
		...(allowAny ? [{ value: "any", label: "Any time" }] : []),
		...presets.map((preset) => ({
			value: preset,
			label: PRESET_LABELS[preset],
		})),
		{ value: "custom", label: "Custom dates" },
	];

	function pick(next: string) {
		if (next === "custom") {
			setIsCustom(true);
			if (!value) onChange(presetRange("30d", today));
			return;
		}
		setIsCustom(false);
		const preset = presets.find((candidate) => candidate === next);
		onChange(preset ? presetRange(preset, today) : undefined);
	}

	return (
		<div className="flex flex-wrap items-center gap-1.5" data-testid={testId}>
			<Select
				items={items}
				value={selected}
				onValueChange={(next) => {
					if (typeof next === "string") pick(next);
				}}
			>
				<SelectTrigger
					size="sm"
					aria-label="Period"
					className="w-auto min-w-36"
				>
					<CalendarIcon className="text-muted-foreground" />
					<SelectValue>
						{(current: string) =>
							current === "any"
								? "Any time"
								: current === "custom" && value
									? formatRange(value)
									: (items.find((item) => item.value === current)?.label ?? "")
						}
					</SelectValue>
				</SelectTrigger>
				<SelectContent>
					{items.map((item) => {
						const preset = presets.find((p) => p === item.value);
						return (
							<SelectItem key={item.value} value={item.value}>
								<span className="flex w-full items-baseline justify-between gap-4">
									{item.label}
									{preset ? (
										<span className="text-xs text-muted-foreground">
											{formatRange(presetRange(preset, today))}
										</span>
									) : null}
								</span>
							</SelectItem>
						);
					})}
				</SelectContent>
			</Select>
			{selected === "custom" && value ? (
				<span className="flex items-center gap-1">
					<Input
						type="date"
						aria-label="From"
						value={value.start}
						min={earliest}
						max={value.end}
						onChange={(event) => {
							if (event.target.value)
								onChange({ start: event.target.value, end: value.end });
						}}
						className="h-8 w-36 text-sm"
						data-testid={`${testId}-from`}
					/>
					<span className="text-xs text-muted-foreground">to</span>
					<Input
						type="date"
						aria-label="To"
						value={value.end}
						min={value.start}
						max={today}
						onChange={(event) => {
							if (event.target.value)
								onChange({ start: value.start, end: event.target.value });
						}}
						className="h-8 w-36 text-sm"
						data-testid={`${testId}-to`}
					/>
				</span>
			) : null}
		</div>
	);
}
