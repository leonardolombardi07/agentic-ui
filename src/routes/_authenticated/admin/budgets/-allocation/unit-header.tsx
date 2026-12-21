import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, PencilIcon, SendIcon } from "lucide-react";
import { Fragment, useState } from "react";
import { Button } from "@/components/ui/button";
import { snackbar } from "@/components/ui/snackbar";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { addDays, formatShortDate } from "@/lib/api/budgets/cycles";
import { setUnitBudgetMutationOptions } from "@/lib/api/budgets/queries";
import type { BudgetSession, UnitDetail } from "@/lib/api/types/budgets";
import { CycleChip } from "../-shared/cycle";
import {
	cycleNoun,
	forecastOf,
	formatMoney,
	formatPercent,
	perCycle,
	runOutDate,
} from "../-shared/format";
import {
	HealthBadge,
	PersonAvatar,
	StatTile,
	UNIT_KIND_ICONS,
	UNIT_KIND_LABELS,
} from "../-shared/meta";
import { useProvider } from "../-shared/providers";
import { CycleEditor } from "./cycle-editor";
import { MoneyInput } from "./money-input";

/** Who sets a unit's own budget, for those who can't: the rule, in the user's terms. */
function whoSets(detail: UnitDetail): string {
	const { unit, path } = detail;
	const parent = path[path.length - 1];
	if (unit.kind === "team" && parent) {
		return `${parent.name}'s budget managers and admins set ${unit.name}'s budget.`;
	}
	return `Admins set ${unit.name}'s budget.`;
}

/** Breadcrumb, name, state and managers, then the four numbers that say how the unit is doing. */
export function UnitHeader({
	detail,
	session,
}: {
	detail: UnitDetail;
	session: BudgetSession;
}) {
	const { unit, path, managers } = detail;
	const Icon = UNIT_KIND_ICONS[unit.kind];
	const limit = unit.budget + unit.topUp;
	const { cycle } = unit;
	const forecast = forecastOf(unit.spent, cycle);
	const runOut = runOutDate(unit.spent, limit, cycle);
	// Teams follow their department's cycle; everyone else sets their own.
	const canSetCycle = unit.permissions.canSetBudget && unit.kind !== "team";
	const headroom = limit - unit.allocated;
	const isManager = unit.managerIds.includes(session.user.id);
	const givesTo =
		unit.kind === "team" || unit.kind === "group"
			? "people"
			: unit.kind === "department"
				? "teams"
				: "departments and groups";

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col gap-2">
				{path.length > 0 ? (
					<nav aria-label="Breadcrumb">
						<ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
							{path.map((crumb) => (
								<Fragment key={crumb.id}>
									<li>
										<Link
											to="/admin/budgets/allocation"
											search={{ unit: crumb.id }}
											className="rounded-sm outline-none hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring"
										>
											{crumb.name}
										</Link>
									</li>
									<li aria-hidden>
										<ChevronRightIcon className="size-3" />
									</li>
								</Fragment>
							))}
							<li aria-current="page" className="text-foreground">
								{unit.name}
							</li>
						</ol>
					</nav>
				) : null}
				<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
					<Icon className="size-5 text-muted-foreground" aria-hidden />
					<h2 className="text-xl font-semibold tracking-tight">{unit.name}</h2>
					<span className="text-sm text-muted-foreground">
						{UNIT_KIND_LABELS[unit.kind]}
						{unit.memberCount > 0
							? ` - ${unit.memberCount} ${unit.memberCount === 1 ? "person" : "people"}`
							: ""}
					</span>
					<HealthBadge spent={unit.spent} limit={limit} cycle={cycle} />
					<span className="flex items-center gap-0.5">
						<CycleChip cycle={cycle} />
						{canSetCycle ? (
							<CycleEditor key={unit.id} unit={unit} today={session.today} />
						) : null}
					</span>
					<div className="flex-1" />
					<Managers detail={detail} />
				</div>
				{unit.permissions.canSetBudget ? null : (
					<p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
						{whoSets(detail)}
						{isManager ? (
							<Link
								to="/admin/budgets/requests"
								search={{ new: true }}
								className="inline-flex items-center gap-1 text-brand-text underline-offset-4 hover:underline"
								data-testid="allocation-ask-more"
							>
								<SendIcon className="size-3.5" />
								Ask for more
							</Link>
						) : null}
					</p>
				)}
			</div>

			<div className="grid grid-cols-1 gap-3 @xs:grid-cols-2 @3xl:grid-cols-4">
				<BudgetTile detail={detail} />
				<StatTile
					label="Spent"
					value={formatMoney(unit.spent)}
					detail={`${formatPercent(limit > 0 ? unit.spent / limit : 0)} of the budget, day ${cycle.daysGone} of ${cycle.daysTotal}`}
					testId="allocation-spent"
				/>
				<StatTile
					label={`Forecast on ${formatShortDate(cycle.end)}`}
					value={formatMoney(forecast)}
					tone={forecast > limit ? "danger" : "default"}
					detail={
						runOut
							? `Runs out around ${formatShortDate(runOut)} at this pace`
							: cycle.cadence === "one-time"
								? `${formatMoney(limit - forecast)} to spare when it ends`
								: `${formatMoney(limit - forecast)} to spare at the end of ${cycleNoun(cycle.cadence).replace("the ", "")}`
					}
					testId="allocation-forecast"
				/>
				<StatTile
					label="Unallocated"
					value={formatMoney(headroom)}
					tone={headroom < 0 ? "danger" : "default"}
					detail={`${formatMoney(unit.allocated)} given to its ${givesTo}`}
					testId="allocation-unallocated"
				/>
			</div>

			{managers.length === 0 && unit.kind !== "organization" ? (
				<p className="text-xs text-muted-foreground">
					{unit.name} has no budget manager: its requests go to the level above.
					{unit.permissions.canManageManagers ? (
						<>
							{" "}
							<Link
								to="/admin/budgets/managers"
								className="text-brand-text underline-offset-4 hover:underline"
							>
								Assign one
							</Link>
						</>
					) : null}
				</p>
			) : null}
		</div>
	);
}

/** Stacked avatars of the unit's budget managers; the tooltip names them. */
function Managers({ detail }: { detail: UnitDetail }) {
	const { managers, unit } = detail;
	if (managers.length === 0) return null;
	const avatars = (
		<span className="flex -space-x-2">
			{managers.map((person) => (
				<PersonAvatar
					key={person.id}
					person={person}
					size="sm"
					className="ring-2 ring-background"
				/>
			))}
		</span>
	);
	const label = `Budget ${managers.length === 1 ? "manager" : "managers"}: ${managers.map((p) => p.name).join(", ")}`;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					unit.permissions.canManageManagers ? (
						<Link
							to="/admin/budgets/managers"
							aria-label={`${label}. Manage`}
							className="flex items-center gap-2 rounded-full pr-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
							data-testid="allocation-managers"
						/>
					) : (
						<span
							role="img"
							aria-label={label}
							className="flex items-center gap-2 text-xs text-muted-foreground"
							data-testid="allocation-managers"
						/>
					)
				}
			>
				{avatars}
				<span className="hidden @2xl:inline">
					{managers.length === 1
						? managers[0]?.name
						: `${managers.length} managers`}
				</span>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

/**
 * The budget per cycle, editable in place by whoever may set it. Raising it takes from
 * the parent's unallocated money, which the API checks.
 */
function BudgetTile({ detail }: { detail: UnitDetail }) {
	const { unit } = detail;
	const provider = useProvider();
	const setBudget = useMutation(setUnitBudgetMutationOptions());
	const [draft, setDraft] = useState<number>();
	const limit = unit.budget + unit.topUp;
	const isEditing = draft !== undefined;

	function save() {
		if (draft === undefined || !provider) return;
		if (draft === unit.budget) {
			setDraft(undefined);
			return;
		}
		setBudget.mutate(
			{ provider, unitId: unit.id, budget: draft },
			{
				onSuccess: () => {
					setDraft(undefined);
					snackbar.show(
						`${unit.name}'s budget is now ${formatMoney(draft)} ${perCycle(unit.cycle.cadence)}. Its managers were notified.`,
					);
				},
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	return (
		<div
			className="flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-card p-4"
			data-testid="allocation-budget"
		>
			<span className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
				Budget {perCycle(unit.cycle.cadence)}
				{unit.permissions.canSetBudget && provider && !isEditing ? (
					<Tooltip>
						<TooltipTrigger
							render={
								<Button
									variant="ghost"
									size="icon-xs"
									aria-label={`Change ${unit.name}'s budget`}
									onClick={() => setDraft(unit.budget)}
									data-testid="allocation-budget-edit"
								/>
							}
						>
							<PencilIcon />
						</TooltipTrigger>
						<TooltipContent>Change the budget</TooltipContent>
					</Tooltip>
				) : null}
			</span>
			{isEditing ? (
				<form
					className="flex flex-col gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						save();
					}}
				>
					<MoneyInput
						value={draft}
						onValueChange={setDraft}
						aria-label={`${unit.name}'s budget ${perCycle(unit.cycle.cadence)}`}
						autoFocus
						onKeyDown={(event) => {
							if (event.key === "Escape") setDraft(undefined);
						}}
						data-testid="allocation-budget-input"
					/>
					<div className="flex justify-end gap-1.5">
						<Button
							type="button"
							variant="ghost"
							size="xs"
							onClick={() => setDraft(undefined)}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							variant="brand"
							size="xs"
							disabled={setBudget.isPending}
							data-testid="allocation-budget-save"
						>
							Save
						</Button>
					</div>
				</form>
			) : (
				<span className="text-2xl font-semibold tracking-tight tabular-nums">
					{formatMoney(limit)}
				</span>
			)}
			<span className="text-xs text-muted-foreground">
				{unit.topUp > 0
					? `${formatMoney(unit.budget)} ${perCycle(unit.cycle.cadence)} + ${formatMoney(unit.topUp)} top-up until ${formatShortDate(unit.cycle.end)}`
					: unit.cycle.cadence === "one-time"
						? `Until ${formatShortDate(unit.cycle.end)}`
						: `Resets ${formatShortDate(addDays(unit.cycle.end, 1))}`}
			</span>
		</div>
	);
}
