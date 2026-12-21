import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatDay, formatMoney, formatMoneyCompact } from "../-shared/format";

/**
 * Spend per day for everyone in view: shows the shape of the period (weekends, a spike)
 * that the per-person totals flatten. Columns, since days are an ordered scale.
 */
export function DailyColumns({
	days,
}: {
	days: { date: string; amount: number }[];
}) {
	const max = Math.max(...days.map((day) => day.amount), 1);
	const peak = days.reduce<(typeof days)[number] | undefined>(
		(best, day) => (!best || day.amount > best.amount ? day : best),
		undefined,
	);

	return (
		<div className="flex flex-col gap-1.5" data-testid="usage-daily">
			<div className="flex h-32 items-end gap-[2px]">
				{days.map((day) => (
					<Tooltip key={day.date}>
						<TooltipTrigger
							render={
								<div
									// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip holds the day's value
									tabIndex={0}
									role="img"
									aria-label={`${formatDay(`${day.date}T00:00:00Z`)}: ${formatMoney(day.amount)}`}
									className="group flex h-full min-w-0 flex-1 items-end outline-none"
								/>
							}
						>
							<span
								className="w-full rounded-t-sm bg-brand transition-opacity group-hover:opacity-80 group-focus-visible:ring-1 group-focus-visible:ring-ring"
								style={{ height: `max(2px, ${(day.amount / max) * 100}%)` }}
							/>
						</TooltipTrigger>
						<TooltipContent>
							{formatDay(`${day.date}T00:00:00Z`)}: {formatMoney(day.amount)}
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			<div className="flex justify-between text-xs text-muted-foreground tabular-nums">
				<span>{days[0] ? formatDay(`${days[0].date}T00:00:00Z`) : ""}</span>
				{peak ? (
					<span>
						Peak {formatMoneyCompact(peak.amount)} on{" "}
						{formatDay(`${peak.date}T00:00:00Z`)}
					</span>
				) : null}
				<span>
					{days.length > 1
						? formatDay(`${days[days.length - 1]?.date}T00:00:00Z`)
						: ""}
				</span>
			</div>
		</div>
	);
}
