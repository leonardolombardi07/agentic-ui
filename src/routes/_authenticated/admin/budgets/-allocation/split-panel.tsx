import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { TriangleAlertIcon } from "lucide-react";
import { snackbar } from "@/components/ui/snackbar";
import { splitBudgetMutationOptions } from "@/lib/api/budgets/queries";
import type { UnitDetail } from "@/lib/api/types/budgets";
import { forecastOf, formatMoney, perCycle } from "../-shared/format";
import { Panel, UNIT_KIND_ICONS, UsageMeter } from "../-shared/meta";
import { useProvider } from "../-shared/providers";
import { type DraftBase, DraftSummary, formatDelta, useDraft } from "./draft";
import { MoneyInput } from "./money-input";
import { SplitBar } from "./split-bar";

/**
 * How a unit's budget is split between its children: the draggable bar for the feel of
 * it, a table for exact numbers, both editing the same draft until Apply. The draft and
 * the bar count in this unit's cycle; where a child runs on another (a yearly department
 * under a monthly organization), its row shows its own amount and what it is here.
 */
export function SplitPanel({ detail }: { detail: UnitDetail }) {
	const { unit, children } = detail;
	const provider = useProvider();
	// A combined view adds budgets up; each provider's split is changed on its own.
	const canEdit = unit.permissions.canSplitBudget && provider !== null;
	const split = useMutation(splitBudgetMutationOptions());
	const total = unit.budget + unit.topUp;
	const bases: DraftBase[] = children.map((child) => ({
		id: child.id,
		label: child.name,
		value: Math.round((child.budget + child.topUp) * child.toParent),
		// A child keeps at least what it gave away; its top-up is spoken for this cycle.
		min: Math.ceil(Math.max(child.allocated, child.topUp) * child.toParent),
	}));
	const draft = useDraft(bases);
	const drafted = bases.reduce((sum, base) => sum + draft.amountOf(base), 0);
	const belowMin = bases.find((base) => draft.amountOf(base) < base.min);
	const error =
		drafted > total
			? `That's ${formatMoney(drafted - total)} more than ${unit.name} has.`
			: belowMin
				? `${belowMin.label} needs at least ${formatMoney(belowMin.min)}.`
				: undefined;
	const childNoun =
		unit.kind === "department" ? "teams" : "departments and groups";

	function apply() {
		if (!provider) return;
		split.mutate(
			{
				provider,
				parentId: unit.id,
				budgets: draft.changes.map((change) => {
					const child = children.find((c) => c.id === change.id);
					const toParent = child?.toParent ?? 1;
					return {
						unitId: change.id,
						budget: Math.round(change.to / toParent) - (child?.topUp ?? 0),
					};
				}),
			},
			{
				onSuccess: (count) => {
					draft.reset();
					snackbar.show(
						`${count} ${count === 1 ? "budget" : "budgets"} changed. Their managers were notified.`,
					);
				},
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	return (
		<Panel
			title={`Split between ${childNoun}`}
			description={
				!provider
					? "Added up across providers. Pick one provider to change it."
					: canEdit
						? "Drag a divider to move money between neighbours, or type exact amounts. Nothing changes until you apply."
						: `How ${unit.name}'s budget is split. Admins change it.`
			}
			testId="allocation-split"
		>
			<SplitBar
				items={bases.map((base) => ({
					id: base.id,
					label: base.label,
					value: draft.amountOf(base),
					min: base.min,
					isChanged: draft.amountOf(base) !== base.value,
				}))}
				total={total}
				onChange={canEdit ? draft.set : undefined}
				aria-label={`${unit.name}'s budget split`}
				data-testid="allocation-split-bar"
			/>

			<DraftSummary
				changes={draft.changes}
				error={error}
				isPending={split.isPending}
				onReset={draft.reset}
				onApply={apply}
				testId="allocation-split-draft"
			/>

			<table className="w-full text-sm">
				<thead>
					<tr className="text-left text-xs text-muted-foreground">
						<th className="py-2 font-medium">Unit</th>
						<th className="hidden w-1/4 py-2 font-medium @3xl:table-cell">
							Spent of new budget
						</th>
						<th className="w-36 py-2 text-right font-medium">Budget</th>
						<th className="w-24 py-2 text-right font-medium">Change</th>
					</tr>
				</thead>
				<tbody>
					{children.map((child) => {
						const base = bases.find((b) => b.id === child.id);
						if (!base) return null;
						const value = draft.amountOf(base);
						const delta = value - base.value;
						// In the child's own cycle, for its row; times `toParent` against the draft.
						const own = Math.round(value / child.toParent);
						const forecast = forecastOf(child.spent, child.cycle);
						const Icon = UNIT_KIND_ICONS[child.kind];
						return (
							<tr
								key={child.id}
								className="border-t border-border align-top"
								data-testid="allocation-split-row"
							>
								<td className="py-2.5 pr-3">
									<Link
										to="/admin/budgets/allocation"
										search={{ unit: child.id }}
										className="flex items-center gap-2 font-medium outline-none hover:underline focus-visible:ring-1 focus-visible:ring-ring"
									>
										<Icon className="size-4 text-muted-foreground" />
										{child.name}
									</Link>
									<RowHint
										value={value}
										min={base.min}
										forecast={Math.round(forecast * child.toParent)}
										minReason={`it already gives ${formatMoney(child.allocated)} away`}
									/>
								</td>
								<td className="hidden py-2.5 pr-3 @3xl:table-cell">
									<div className="flex flex-col gap-1.5 pt-1">
										<UsageMeter
											spent={child.spent}
											limit={own}
											cycle={child.cycle}
											size="sm"
										/>
										<span className="text-xs text-muted-foreground tabular-nums">
											{formatMoney(child.spent)} spent
										</span>
									</div>
								</td>
								<td className="py-2.5">
									{canEdit ? (
										<MoneyInput
											value={own - child.topUp}
											onValueChange={(next) =>
												draft.set([
													{
														id: child.id,
														value: Math.round(
															(next + child.topUp) * child.toParent,
														),
													},
												])
											}
											aria-label={`${child.name}'s budget ${perCycle(child.cycle.cadence)}`}
											aria-invalid={value < base.min}
											data-testid="allocation-split-input"
										/>
									) : (
										<span className="block text-right tabular-nums">
											{formatMoney(own - child.topUp)}
										</span>
									)}
									<span className="block pt-1 text-right text-xs text-muted-foreground">
										{perCycle(child.cycle.cadence)}
										{child.toParent !== 1
											? `, ${formatMoney(value)} ${perCycle(unit.cycle.cadence)} here`
											: null}
									</span>
									{child.topUp > 0 ? (
										<span className="block pt-1 text-right text-xs text-muted-foreground">
											+ {formatMoney(child.topUp)} top-up
										</span>
									) : null}
								</td>
								<td
									className={cn(
										"py-2.5 pt-4 text-right text-xs tabular-nums",
										delta > 0 && "text-success",
										delta < 0 && "text-destructive-foreground",
										delta === 0 && "text-text-dim",
									)}
								>
									{delta === 0 ? "-" : formatDelta(delta)}
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</Panel>
	);
}

/** One warning per row, the most serious first: below the floor, or below its own forecast. */
export function RowHint({
	value,
	min,
	forecast,
	minReason,
}: {
	value: number;
	min: number;
	forecast: number;
	minReason: string;
}) {
	if (value < min) {
		return (
			<span
				className="mt-1 block text-xs text-destructive-foreground"
				role="alert"
			>
				At least {formatMoney(min)}: {minReason}.
			</span>
		);
	}
	if (value < forecast) {
		return (
			<span className="mt-1 flex items-center gap-1 text-xs text-warning">
				<TriangleAlertIcon className="size-3.5 shrink-0" />
				Below its forecast of {formatMoney(forecast)}
			</span>
		);
	}
	return null;
}
