import { TriangleAlertIcon } from "lucide-react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatMoney, formatPercent } from "../-shared/format";
import { PersonAvatar } from "../-shared/meta";
import { type PersonUsage, paceOf } from "./aggregate";

/**
 * One horizontal bar per person: names read across, and a long list stays legible where
 * columns would not. One hue, since the bars are a magnitude, not identities; the tick is
 * what their limit allows for the period, and passing it is said in words with an icon.
 */
export function PersonBars({ people }: { people: PersonUsage[] }) {
	const max = Math.max(
		...people.map((usage) => Math.max(usage.spent, usage.periodLimit)),
		1,
	);

	return (
		<div className="flex flex-col" data-testid="usage-bars">
			<ul className="flex flex-col">
				{people.map((usage) => {
					const pace = paceOf(usage);
					const isOver = pace > 1;
					return (
						<li key={usage.person.id}>
							<Tooltip>
								<TooltipTrigger
									render={
										<div
											// Focusable, so the breakdown is reachable without a mouse.
											// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip holds the row's detail
											tabIndex={0}
											className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_6.5rem] items-center gap-3 rounded-md px-2 py-1.5 outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring @2xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_7.5rem]"
											data-testid="usage-bar"
										/>
									}
								>
									<span className="flex min-w-0 items-center gap-2">
										<PersonAvatar person={usage.person} size="sm" />
										<span className="flex min-w-0 flex-col">
											<span className="truncate text-sm">
												{usage.person.name}
											</span>
											<span className="truncate text-xs text-muted-foreground">
												{usage.units.map((unit) => unit.unitName).join(", ")}
											</span>
										</span>
									</span>
									<span className="relative h-5">
										<span className="absolute inset-y-1.5 left-0 right-0 rounded-full bg-control-active" />
										<span
											className="absolute inset-y-1 left-0 rounded-r-sm bg-brand"
											style={{
												width: `max(2px, ${(usage.spent / max) * 100}%)`,
											}}
										/>
										<span
											aria-hidden
											className="absolute inset-y-0 w-0.5 rounded-full bg-foreground/70"
											style={{ left: `${(usage.periodLimit / max) * 100}%` }}
										/>
									</span>
									<span className="flex flex-col items-end text-right">
										<span className="text-sm font-medium tabular-nums">
											{formatMoney(usage.spent)}
										</span>
										<span
											className={
												isOver
													? "flex items-center gap-1 text-xs text-warning"
													: "text-xs text-muted-foreground"
											}
										>
											{isOver ? (
												<TriangleAlertIcon className="size-3" aria-hidden />
											) : null}
											{formatPercent(pace)} of pace
										</span>
									</span>
								</TooltipTrigger>
								<TooltipContent
									side="top"
									align="start"
									className="flex flex-col gap-1"
								>
									<span className="font-medium">{usage.person.name}</span>
									{usage.units.map((unit) => (
										<span
											key={unit.unitId}
											className="flex justify-between gap-6"
										>
											<span>{unit.unitName}</span>
											<span className="tabular-nums">
												{formatMoney(unit.spent)}
											</span>
										</span>
									))}
									<span className="flex justify-between gap-6">
										<span>Limit for the period</span>
										<span className="tabular-nums">
											{formatMoney(usage.periodLimit)}
										</span>
									</span>
									<span className="flex justify-between gap-6">
										<span>Monthly limit</span>
										<span className="tabular-nums">
											{formatMoney(usage.limit)}
										</span>
									</span>
								</TooltipContent>
							</Tooltip>
						</li>
					);
				})}
			</ul>
			<p className="mt-2 flex items-center gap-2 px-2 text-xs text-muted-foreground">
				<span aria-hidden className="h-3 w-0.5 rounded-full bg-foreground/70" />
				What their limit allows for the period. Pace is spend against it.
			</p>
		</div>
	);
}
