import { cn } from "cn";
import { CalendarRangeIcon, RepeatIcon } from "lucide-react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatRange } from "@/lib/api/budgets/cycles";
import type { BudgetCadence, BudgetCycle } from "@/lib/api/types/budgets";

export const CADENCE_LABELS: Record<BudgetCadence, string> = {
	weekly: "Weekly",
	monthly: "Monthly",
	quarterly: "Quarterly",
	yearly: "Yearly",
	"one-time": "One-time",
};

/** What a stat or chart title calls the current cycle: "this month", "this quarter". */
export function thisCycle(cadence: BudgetCadence): string {
	return {
		weekly: "this week",
		monthly: "this month",
		quarterly: "this quarter",
		yearly: "this year",
		"one-time": "so far",
	}[cadence];
}

/** "Last 5 months", "Last 4 quarters"... the history chart's title. */
export function pastCycles(cadence: BudgetCadence, count: number): string {
	const noun = {
		weekly: "week",
		monthly: "month",
		quarterly: "quarter",
		yearly: "year",
		"one-time": "cycle",
	}[cadence];
	return count === 1 ? `Last ${noun}` : `Last ${count} ${noun}s`;
}

/** Days until the cycle starts over (recurring) or ends (one-time), today excluded. */
function daysLeft(cycle: BudgetCycle): number {
	return cycle.daysTotal - cycle.daysGone;
}

function countdown(cycle: BudgetCycle): string {
	const left = daysLeft(cycle);
	if (cycle.cadence === "one-time") {
		if (left <= 0) return "ends today";
		return left === 1 ? "ends tomorrow" : `ends in ${left} days`;
	}
	// A recurring budget starts over the day after its cycle ends.
	return left + 1 === 1 ? "resets tomorrow" : `resets in ${left + 1} days`;
}

/**
 * When a budget's money is for, always in sight next to it: how often it starts over,
 * the dates of this cycle and how long is left. Budgets run on different cycles, so every
 * amount is read against its own. A budget that follows another's cycle says whose.
 */
export function CycleChip({
	cycle,
	className,
}: {
	cycle: BudgetCycle;
	className?: string;
}) {
	const Icon = cycle.cadence === "one-time" ? CalendarRangeIcon : RepeatIcon;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						className={cn(
							"inline-flex shrink-0 cursor-default items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs font-normal text-muted-foreground",
							className,
						)}
						data-testid="budget-cycle"
						data-cadence={cycle.cadence}
					/>
				}
			>
				<Icon className="size-3.5" />
				<span className="font-medium text-foreground">
					{CADENCE_LABELS[cycle.cadence]}
				</span>
				<span aria-hidden>·</span>
				{formatRange(cycle)}
				<span aria-hidden>·</span>
				{countdown(cycle)}
			</TooltipTrigger>
			<TooltipContent className="max-w-72 text-pretty">
				{cycle.cadence === "one-time"
					? `One budget for ${cycle.label}. It doesn't start over: what's left when it ends is gone.`
					: `Starts over every ${cycleNounOf(cycle.cadence)}: spend goes back to $0 and top-ups end. This one is ${cycle.label}, day ${cycle.daysGone} of ${cycle.daysTotal}.`}
				{cycle.setBy ? ` Follows ${cycle.setBy.name}'s cycle.` : null}
			</TooltipContent>
		</Tooltip>
	);
}

function cycleNounOf(cadence: BudgetCadence): string {
	return {
		weekly: "week",
		monthly: "month",
		quarterly: "quarter",
		yearly: "year",
		"one-time": "cycle",
	}[cadence];
}
