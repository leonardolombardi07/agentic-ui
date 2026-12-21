import { Link } from "@tanstack/react-router";
import {
	CircleAlertIcon,
	CircleCheckIcon,
	ClockAlertIcon,
	TriangleAlertIcon,
} from "lucide-react";
import type {
	BudgetRequest,
	BudgetSession,
	BudgetUnit,
} from "@/lib/api/types/budgets";
import {
	forecastOf,
	formatMoney,
	formatPercent,
	formatRelative,
	healthOf,
} from "../-shared/format";
import { Panel } from "../-shared/meta";
import { isWaitingOnMe } from "../-shared/waiting";

/** Escalations closer than this are worth a nudge. */
const SOON_MS = 6 * 3_600_000;

type NeedsAttentionProps = {
	session: BudgetSession;
	/** Units below the one on screen. */
	units: BudgetUnit[];
	requests: BudgetRequest[];
};

/**
 * The short list a manager should act on today: requests about to escalate past them,
 * and budgets that will run out at this pace. Each line links to where it is fixed.
 */
export function NeedsAttention({
	session,
	units,
	requests,
}: NeedsAttentionProps) {
	const urgent = requests.filter(
		(request) =>
			isWaitingOnMe(request) &&
			(request.isEscalated ||
				(request.escalatesAt !== null &&
					Date.parse(request.escalatesAt) - Date.parse(session.now) < SOON_MS)),
	);
	const atRisk = units
		.map((unit) => {
			const limit = unit.budget + unit.topUp;
			return {
				unit,
				limit,
				health: healthOf(unit.spent, limit, unit.cycle),
				ratio: limit > 0 ? forecastOf(unit.spent, unit.cycle) / limit : 0,
			};
		})
		.filter((entry) => entry.health !== "healthy")
		.sort((a, b) => b.ratio - a.ratio);

	const isEmpty = urgent.length === 0 && atRisk.length === 0;

	return (
		<Panel
			title="Needs attention"
			description="What will go wrong if nobody acts."
			testId="overview-attention"
		>
			{isEmpty ? (
				<p className="flex items-center gap-2 text-sm text-muted-foreground">
					<CircleCheckIcon className="size-4 text-success" />
					Nothing right now. Budgets are on pace and no request is waiting long.
				</p>
			) : (
				<ul className="flex flex-col gap-1">
					{urgent.map((request) => (
						<li key={request.id}>
							<Link
								to="/admin/budgets/requests"
								search={{ request: request.id, show: "waiting" }}
								className="flex gap-2.5 rounded-lg p-2 text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring"
								data-testid="attention-request"
							>
								<ClockAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
								<span className="flex min-w-0 flex-col">
									<span className="truncate font-medium">
										{request.requester.name}: {formatMoney(request.amount)}
									</span>
									<span className="text-xs text-muted-foreground">
										{request.isEscalated
											? `Escalated - asked ${formatRelative(request.createdAt, session.now)}`
											: `Escalates ${formatRelative(request.escalatesAt ?? session.now, session.now)}`}
									</span>
								</span>
							</Link>
						</li>
					))}
					{atRisk.map(({ unit, limit, health, ratio }) => {
						const Icon =
							health === "over" ? CircleAlertIcon : TriangleAlertIcon;
						return (
							<li key={unit.id}>
								<Link
									to="/admin/budgets/allocation"
									search={{ unit: unit.id }}
									className="flex gap-2.5 rounded-lg p-2 text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring"
									data-testid="attention-unit"
								>
									<Icon
										className={
											health === "over"
												? "mt-0.5 size-4 shrink-0 text-destructive-foreground"
												: "mt-0.5 size-4 shrink-0 text-warning"
										}
									/>
									<span className="flex min-w-0 flex-col">
										<span className="truncate font-medium">{unit.name}</span>
										<span className="text-xs text-muted-foreground">
											{health === "over"
												? `Forecast ${formatPercent(ratio)} of ${formatMoney(limit)}`
												: `${formatPercent(limit > 0 ? unit.spent / limit : 0)} spent, forecast ${formatPercent(ratio)}`}
										</span>
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			)}
		</Panel>
	);
}
