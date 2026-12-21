import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { EqualIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { snackbar } from "@/components/ui/snackbar";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { setMemberLimitsMutationOptions } from "@/lib/api/budgets/queries";
import type { UnitDetail } from "@/lib/api/types/budgets";
import { thisCycle } from "../-shared/cycle";
import { forecastOf, formatMoney, perCycle } from "../-shared/format";
import { HealthBadge, Panel, PersonAvatar, UsageMeter } from "../-shared/meta";
import { useProvider } from "../-shared/providers";
import { type DraftBase, DraftSummary, formatDelta, useDraft } from "./draft";
import { MoneyInput } from "./money-input";
import { SplitBar, STEP } from "./split-bar";
import { RowHint } from "./split-panel";

/**
 * The personal limits inside a team or group, edited like the split above: drag between
 * neighbours or type, then apply. People are told when their limit changes.
 */
export function PeoplePanel({ detail }: { detail: UnitDetail }) {
	const { unit, allocations } = detail;
	const provider = useProvider();
	// A combined view adds limits up; each provider's limits are changed on their own.
	const canEdit = unit.permissions.canSetMemberLimits && provider !== null;
	const setLimits = useMutation(setMemberLimitsMutationOptions());
	const total = unit.budget + unit.topUp;
	const bases: DraftBase[] = allocations.map((alloc) => ({
		id: alloc.person.id,
		label: alloc.person.name.split(" ")[0] ?? alloc.person.name,
		value: alloc.limit + alloc.topUp,
		// A top-up was granted for this cycle: it can't be taken back by lowering the limit.
		min: alloc.topUp,
	}));
	const draft = useDraft(bases);
	const drafted = bases.reduce((sum, base) => sum + draft.amountOf(base), 0);
	const error =
		drafted > total
			? `That's ${formatMoney(drafted - total)} more than ${unit.name} has. Raise its budget first.`
			: undefined;

	/** Same total, shared equally (in $100 steps); keeps each top-up. */
	function splitEvenly() {
		if (bases.length === 0) return;
		const each = Math.floor(drafted / bases.length / STEP) * STEP;
		draft.set(
			bases.map((base) => ({ id: base.id, value: Math.max(each, base.min) })),
		);
	}

	function apply() {
		if (!provider) return;
		setLimits.mutate(
			{
				provider,
				unitId: unit.id,
				limits: draft.changes.map((change) => {
					const alloc = allocations.find((a) => a.person.id === change.id);
					return { userId: change.id, limit: change.to - (alloc?.topUp ?? 0) };
				}),
			},
			{
				onSuccess: (count) => {
					draft.reset();
					snackbar.show(
						`${count} ${count === 1 ? "limit" : "limits"} changed. Each person was notified.`,
					);
				},
				onError: (cause) => snackbar.show(cause.message),
			},
		);
	}

	return (
		<Panel
			title="People"
			description={
				!provider
					? "Added up across providers. Pick one provider to change limits."
					: canEdit
						? `Personal limits inside ${unit.name}, ${perCycle(unit.cycle.cadence)} like its budget. Together they can't exceed it.`
						: `Personal limits inside ${unit.name}, ${perCycle(unit.cycle.cadence)} like its budget. Its budget managers change them.`
			}
			action={
				canEdit && bases.length > 1 ? (
					<Tooltip>
						<TooltipTrigger
							render={
								<Button
									variant="outline"
									size="sm"
									onClick={splitEvenly}
									data-testid="allocation-people-even"
								/>
							}
						>
							<EqualIcon />
							Split evenly
						</TooltipTrigger>
						<TooltipContent className="max-w-64">
							Shares what is given to people now equally between them. Review,
							then apply.
						</TooltipContent>
					</Tooltip>
				) : null
			}
			testId="allocation-people"
		>
			{allocations.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					Nobody spends from {unit.name} yet.
				</p>
			) : (
				<>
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
						aria-label={`Personal limits in ${unit.name}`}
						data-testid="allocation-people-bar"
					/>
					<DraftSummary
						changes={draft.changes.map((change) => ({
							...change,
							label:
								allocations.find((a) => a.person.id === change.id)?.person
									.name ?? change.label,
						}))}
						error={error}
						isPending={setLimits.isPending}
						onReset={draft.reset}
						onApply={apply}
						testId="allocation-people-draft"
					/>
					<table className="w-full text-sm">
						<thead>
							<tr className="text-left text-xs text-muted-foreground">
								<th className="py-2 font-medium">Person</th>
								<th className="hidden w-1/4 py-2 font-medium @3xl:table-cell">
									Spent {thisCycle(unit.cycle.cadence)}
								</th>
								<th className="w-36 py-2 text-right font-medium">
									Limit {perCycle(unit.cycle.cadence)}
								</th>
								<th className="w-24 py-2 text-right font-medium">Change</th>
							</tr>
						</thead>
						<tbody>
							{allocations.map((alloc) => {
								const base = bases.find((b) => b.id === alloc.person.id);
								if (!base) return null;
								const value = draft.amountOf(base);
								const delta = value - base.value;
								return (
									<tr
										key={alloc.person.id}
										className="border-t border-border align-top"
										data-testid="allocation-person-row"
									>
										<td className="py-2.5 pr-3">
											<div className="flex items-center gap-2.5">
												<PersonAvatar person={alloc.person} size="sm" />
												<div className="flex min-w-0 flex-col">
													<span className="flex items-center gap-1.5 font-medium">
														<span className="truncate">
															{alloc.person.name}
														</span>
														{alloc.isManager ? (
															<span className="shrink-0 rounded-full bg-brand-soft px-1.5 py-px text-[10px] font-medium text-brand-text">
																Manager
															</span>
														) : null}
													</span>
													<span className="truncate text-xs text-muted-foreground">
														{alloc.person.title}
													</span>
												</div>
											</div>
											<RowHint
												value={value}
												min={base.min}
												forecast={forecastOf(alloc.spent, alloc.cycle)}
												minReason="their top-up this cycle stays"
											/>
										</td>
										<td className="hidden py-2.5 pr-3 @3xl:table-cell">
											<div className="flex flex-col gap-1.5 pt-1">
												<UsageMeter
													spent={alloc.spent}
													limit={value}
													cycle={alloc.cycle}
													size="sm"
												/>
												<span className="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
													{formatMoney(alloc.spent)}
													<HealthBadge
														spent={alloc.spent}
														limit={value}
														cycle={alloc.cycle}
													/>
												</span>
											</div>
										</td>
										<td className="py-2.5">
											{canEdit ? (
												<MoneyInput
													value={value - alloc.topUp}
													onValueChange={(next) =>
														draft.set([
															{
																id: alloc.person.id,
																value: next + alloc.topUp,
															},
														])
													}
													aria-label={`${alloc.person.name}'s limit ${perCycle(unit.cycle.cadence)}`}
													data-testid="allocation-person-input"
												/>
											) : (
												<span className="block text-right tabular-nums">
													{formatMoney(value - alloc.topUp)}
												</span>
											)}
											{alloc.topUp > 0 ? (
												<span className="block pt-1 text-right text-xs text-muted-foreground">
													+ {formatMoney(alloc.topUp)} top-up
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
				</>
			)}
		</Panel>
	);
}
