import { cn } from "cn";
import {
	Building2Icon,
	HandshakeIcon,
	IdCardIcon,
	LandmarkIcon,
	type LucideIcon,
	ShieldIcon,
	UsersIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BudgetRole } from "@/lib/api/types/budgets";
import { ROLE_LABELS } from "../-shared/meta";

type RoleSummary = {
	role: Exclude<BudgetRole, "member">;
	icon: LucideIcon;
	/** What they can do, in the spec's order: define, assign, decide. */
	can: string[];
};

const ROLES: RoleSummary[] = [
	{
		role: "admin",
		icon: ShieldIcon,
		can: [
			"Define department, team and group budgets",
			"Assign every budget manager",
			"Decide every request",
		],
	},
	{
		role: "department-manager",
		icon: Building2Icon,
		can: [
			"Split the department's budget between its teams",
			"Assign the teams' budget managers",
			"Decide requests from its teams and their people",
		],
	},
	{
		role: "department-head",
		icon: LandmarkIcon,
		can: [
			"Split the department's budget between its teams",
			"Decide requests from its teams and their people",
			"Doesn't assign managers: that stays with admins and department managers",
		],
	},
	{
		role: "team-manager",
		icon: UsersIcon,
		can: [
			"Set personal limits in the team",
			"Decide requests from the team's people",
		],
	},
	{
		role: "group-manager",
		icon: HandshakeIcon,
		can: [
			"Set personal limits in the group",
			"Assign the group's other budget managers",
			"Decide requests from the group's people",
		],
	},
];

/**
 * The roles reference toggle: an icon at the right of the page title, so the legend
 * costs no space until someone asks for it.
 */
export function RolesToggle({
	isOpen,
	controls,
	onToggle,
}: {
	isOpen: boolean;
	controls: string;
	onToggle: () => void;
}) {
	const label = isOpen ? "Hide what each role can do" : "What each role can do";
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant={isOpen ? "secondary" : "ghost"}
						size="icon-sm"
						aria-label={label}
						aria-expanded={isOpen}
						aria-controls={controls}
						onClick={onToggle}
						data-testid="managers-legend-toggle"
					/>
				}
			>
				<IdCardIcon />
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

/**
 * What each role hands out, so whoever assigns a manager knows what they are giving.
 * The acting user's own role is highlighted: it explains what they can do on this page.
 */
export function RolesLegend({ id, role }: { id: string; role: BudgetRole }) {
	return (
		<section
			id={id}
			aria-label="What budget managers can do"
			className="grid grid-cols-1 gap-2 @2xl:grid-cols-2 @5xl:grid-cols-3 @7xl:grid-cols-5"
			data-testid="managers-legend"
		>
			{ROLES.map((summary) => {
				const Icon = summary.icon;
				const isYours = summary.role === role;
				return (
					<div
						key={summary.role}
						className={cn(
							"flex flex-col gap-2 rounded-xl border border-border bg-card p-3",
							isYours && "border-brand/40 bg-brand-soft/40",
						)}
					>
						<div className="flex items-center gap-2">
							<Icon className="size-4 shrink-0 text-muted-foreground" />
							<h3 className="min-w-0 flex-1 truncate text-sm font-medium">
								{ROLE_LABELS[summary.role]}
							</h3>
							{isYours ? (
								<span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-text">
									You
								</span>
							) : null}
						</div>
						<ul className="flex flex-col gap-1 text-xs text-muted-foreground">
							{summary.can.map((line) => (
								<li key={line} className="flex gap-1.5">
									<span aria-hidden>-</span>
									{line}
								</li>
							))}
						</ul>
					</div>
				);
			})}
		</section>
	);
}
