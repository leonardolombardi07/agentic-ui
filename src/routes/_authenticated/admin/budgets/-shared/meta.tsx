import { cn } from "cn";
import {
	Building2Icon,
	CircleAlertIcon,
	CircleCheckIcon,
	GlobeIcon,
	HandshakeIcon,
	type LucideIcon,
	TriangleAlertIcon,
	UsersIcon,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
	BudgetCadence,
	BudgetPerson,
	BudgetRole,
	BudgetUnitKind,
	RequestKind,
} from "@/lib/api/types/budgets";
import {
	cycleNoun,
	forecastOf,
	formatMoney,
	formatPercent,
	type Health,
	healthOf,
	initialsOf,
	type Pace,
} from "./format";
import { HelpTip } from "./help-tip";

export const UNIT_KIND_ICONS: Record<BudgetUnitKind, LucideIcon> = {
	organization: GlobeIcon,
	department: Building2Icon,
	team: UsersIcon,
	group: HandshakeIcon,
};

export const UNIT_KIND_LABELS: Record<BudgetUnitKind, string> = {
	organization: "Organization",
	department: "Department",
	team: "Team",
	group: "Group",
};

export const ROLE_LABELS: Record<BudgetRole, string> = {
	admin: "Admin",
	"department-manager": "Department budget manager",
	"department-head": "Department head",
	"team-manager": "Team budget manager",
	"group-manager": "Group budget manager",
	member: "Member",
};

export const REQUEST_KIND_LABELS: Record<RequestKind, string> = {
	"top-up": "Top-up",
	raise: "Raise",
};

const HEALTH: Record<
	Health,
	{ label: string; icon: LucideIcon; className: string; bar: string }
> = {
	healthy: {
		label: "On track",
		icon: CircleCheckIcon,
		className: "bg-success-soft text-success",
		bar: "bg-brand",
	},
	watch: {
		label: "Watch",
		icon: TriangleAlertIcon,
		className: "bg-warning-soft text-warning",
		bar: "bg-warning",
	},
	over: {
		label: "Over pace",
		icon: CircleAlertIcon,
		className: "bg-destructive-soft text-destructive-foreground",
		bar: "bg-destructive",
	},
};

/** A budget's state in a word and an icon, never color alone. The tooltip says why. */
export function HealthBadge({
	spent,
	limit,
	cycle,
	className,
}: {
	spent: number;
	limit: number;
	cycle: Pace & { cadence?: BudgetCadence };
	className?: string;
}) {
	const health = healthOf(spent, limit, cycle);
	const { label, icon: Icon, className: tone } = HEALTH[health];
	const forecast = forecastOf(spent, cycle);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						className={cn(
							"inline-flex shrink-0 cursor-default items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
							tone,
							className,
						)}
						data-testid="budget-health"
						data-health={health}
					/>
				}
			>
				<Icon className="size-3.5" />
				{label}
			</TooltipTrigger>
			<TooltipContent className="max-w-64">
				{formatMoney(spent)} of {formatMoney(limit)} spent. At this pace{" "}
				{cycleNoun(cycle.cadence ?? "monthly")} ends at {formatMoney(forecast)}{" "}
				({formatPercent(limit > 0 ? forecast / limit : 0)}).
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * Spent so far as a filled bar, the forecast at the cycle's end as a lighter extension, and alert
 * thresholds as ticks. The fill takes the status color only when it needs attention.
 */
export function UsageMeter({
	spent,
	limit,
	cycle,
	thresholds = [],
	size = "default",
	className,
}: {
	spent: number;
	limit: number;
	cycle: Pace;
	thresholds?: number[];
	size?: "sm" | "default";
	className?: string;
}) {
	const health = healthOf(spent, limit, cycle);
	const ratio = limit > 0 ? Math.min(spent / limit, 1) : 1;
	const forecastRatio =
		limit > 0 ? Math.min(forecastOf(spent, cycle) / limit, 1) : 1;
	return (
		<div
			className={cn(
				"relative w-full overflow-hidden rounded-full bg-control-active",
				size === "sm" ? "h-1.5" : "h-2",
				className,
			)}
			role="img"
			aria-label={`${formatMoney(spent)} of ${formatMoney(limit)}, ${HEALTH[health].label}`}
		>
			<div
				className={cn(
					"absolute inset-y-0 left-0 opacity-30",
					HEALTH[health].bar,
				)}
				style={{ width: `${forecastRatio * 100}%` }}
			/>
			<div
				className={cn(
					"absolute inset-y-0 left-0 rounded-full",
					HEALTH[health].bar,
				)}
				style={{ width: `${ratio * 100}%` }}
			/>
			{thresholds
				.filter((t) => t < 100)
				.map((threshold) => (
					<div
						key={threshold}
						aria-hidden
						className="absolute inset-y-0 w-0.5 bg-background"
						style={{ left: `${threshold}%` }}
					/>
				))}
		</div>
	);
}

/** Avatar with initials; the people here have no pictures in the mock. */
export function PersonAvatar({
	person,
	size = "default",
	className,
}: {
	person: BudgetPerson;
	size?: "sm" | "default";
	className?: string;
}) {
	return (
		<Avatar
			className={cn(size === "sm" ? "size-6" : "size-8", className)}
			aria-hidden
		>
			<AvatarFallback className={size === "sm" ? "text-[10px]" : "text-xs"}>
				{initialsOf(person.name)}
			</AvatarFallback>
		</Avatar>
	);
}

/** A tile of the KPI row: label, big number, and one line of context. */
export function StatTile({
	label,
	value,
	detail,
	tone = "default",
	className,
	testId,
}: {
	label: string;
	value: string;
	detail?: React.ReactNode;
	tone?: "default" | "warning" | "danger";
	className?: string;
	testId?: string;
}) {
	return (
		<div
			className={cn(
				"flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-card p-4",
				className,
			)}
			data-testid={testId}
		>
			<span className="text-xs font-medium text-muted-foreground">{label}</span>
			<span
				className={cn(
					"text-2xl font-semibold tracking-tight tabular-nums",
					tone === "warning" && "text-warning",
					tone === "danger" && "text-destructive-foreground",
				)}
			>
				{value}
			</span>
			{detail ? (
				<span className="text-xs text-muted-foreground">{detail}</span>
			) : null}
		</div>
	);
}

/** A titled card that holds a chart or a list. */
export function Panel({
	title,
	description,
	action,
	children,
	className,
	testId,
}: {
	title: string;
	description?: React.ReactNode;
	action?: React.ReactNode;
	children: React.ReactNode;
	className?: string;
	testId?: string;
}) {
	return (
		<section
			className={cn(
				"flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4",
				className,
			)}
			data-testid={testId}
		>
			<header className="flex items-start justify-between gap-3">
				<div className="flex min-w-0 items-center gap-1">
					<h2 className="text-sm font-medium">{title}</h2>
					{description ? (
						<HelpTip label={`About ${title.toLowerCase()}`}>
							{description}
						</HelpTip>
					) : null}
				</div>
				{action}
			</header>
			{children}
		</section>
	);
}
