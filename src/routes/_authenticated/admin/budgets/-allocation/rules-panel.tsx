import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { BanIcon, PlusIcon, TrendingUpIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { snackbar } from "@/components/ui/snackbar";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { setUnitRulesMutationOptions } from "@/lib/api/budgets/queries";
import type { BudgetUnit, LimitPolicy } from "@/lib/api/types/budgets";
import { Panel } from "../-shared/meta";
import { useProvider } from "../-shared/providers";

const POLICIES: {
	value: LimitPolicy;
	label: string;
	description: string;
	icon: typeof BanIcon;
}[] = [
	{
		value: "block",
		label: "Stop at the limit",
		description:
			"AI pauses for the unit until next month or a top-up. Nothing is spent over budget.",
		icon: BanIcon,
	},
	{
		value: "allow-overage",
		label: "Allow overage",
		description:
			"Work goes on. Managers are alerted and the overage shows in red until it is covered.",
		icon: TrendingUpIcon,
	},
];

/**
 * What happens at the limit and when managers hear about it. Each change saves at once:
 * these are settings, not a split that has to add up.
 */
export function RulesPanel({ unit }: { unit: BudgetUnit }) {
	const provider = useProvider();
	// Rules are set per provider, so a combined view shows the first one's, read-only.
	const canEdit =
		(unit.permissions.canSetBudget || unit.permissions.canSetMemberLimits) &&
		provider !== null;
	const setRules = useMutation(setUnitRulesMutationOptions());
	const inputId = useId();
	const [newThreshold, setNewThreshold] = useState("");
	const parsed = Number(newThreshold);
	const isValid =
		newThreshold !== "" &&
		Number.isInteger(parsed) &&
		parsed >= 1 &&
		parsed <= 150 &&
		!unit.alertThresholds.includes(parsed);

	function save(next: { policy?: LimitPolicy; alertThresholds?: number[] }) {
		if (!provider) return;
		setRules.mutate(
			{
				provider,
				unitId: unit.id,
				policy: next.policy ?? unit.policy,
				alertThresholds: next.alertThresholds ?? unit.alertThresholds,
			},
			{
				onSuccess: () => snackbar.show(`${unit.name}'s rules saved.`),
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	return (
		<Panel
			title="Rules"
			description={
				!provider
					? "Each provider has its own rules: these are the first one's. Pick one provider to change them."
					: canEdit
						? "Above 100% alerts on overage. Channels are each person's own choice, in Notifications."
						: "Set by whoever defines this budget. You can see them, not change them. Above 100% alerts on overage."
			}
			testId="allocation-rules"
		>
			<fieldset
				className="flex flex-col gap-2"
				disabled={!canEdit || setRules.isPending}
			>
				<legend className="pb-2 text-xs font-medium text-muted-foreground">
					When spend reaches the budget
				</legend>
				<div className="grid grid-cols-1 gap-2 @2xl:grid-cols-2">
					{POLICIES.map((option) => {
						const isSelected = unit.policy === option.value;
						const Icon = option.icon;
						return (
							<label
								key={option.value}
								className={cn(
									"flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors duration-120 has-focus-visible:ring-1 has-focus-visible:ring-ring has-disabled:cursor-default",
									isSelected
										? "border-brand bg-brand-soft"
										: "border-border hover:bg-accent",
								)}
								data-testid="allocation-policy-option"
								data-policy={option.value}
							>
								<input
									type="radio"
									name={`policy-${unit.id}`}
									value={option.value}
									checked={isSelected}
									onChange={() => save({ policy: option.value })}
									className="sr-only"
								/>
								<Icon
									className={cn(
										"mt-0.5 size-4 shrink-0",
										isSelected ? "text-brand-text" : "text-muted-foreground",
									)}
								/>
								<span className="flex flex-col gap-0.5">
									<span className="text-sm font-medium">{option.label}</span>
									<span className="text-xs text-muted-foreground">
										{option.description}
									</span>
								</span>
							</label>
						);
					})}
				</div>
			</fieldset>

			<div className="flex flex-col gap-2">
				<label
					htmlFor={inputId}
					className="text-xs font-medium text-muted-foreground"
				>
					Alert its managers at
				</label>
				<div className="flex flex-wrap items-center gap-2">
					{unit.alertThresholds.length === 0 ? (
						<span className="text-sm text-muted-foreground">No alerts</span>
					) : null}
					{unit.alertThresholds.map((threshold) => (
						<span
							key={threshold}
							className="inline-flex h-7 items-center gap-1 rounded-full bg-accent pr-1 pl-2.5 text-sm tabular-nums"
							data-testid="allocation-threshold"
						>
							{threshold}%
							{canEdit ? (
								<Tooltip>
									<TooltipTrigger
										render={
											<button
												type="button"
												aria-label={`Stop alerting at ${threshold}%`}
												disabled={setRules.isPending}
												onClick={() =>
													save({
														alertThresholds: unit.alertThresholds.filter(
															(t) => t !== threshold,
														),
													})
												}
												className="flex size-5 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-control-active hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
											/>
										}
									>
										<XIcon className="size-3" />
									</TooltipTrigger>
									<TooltipContent>Remove this alert</TooltipContent>
								</Tooltip>
							) : null}
						</span>
					))}
					{canEdit ? (
						<form
							className="flex items-center gap-1.5"
							onSubmit={(event) => {
								event.preventDefault();
								if (!isValid) return;
								save({ alertThresholds: [...unit.alertThresholds, parsed] });
								setNewThreshold("");
							}}
						>
							<div className="relative w-20">
								<Input
									id={inputId}
									inputMode="numeric"
									value={newThreshold}
									onChange={(event) =>
										setNewThreshold(event.target.value.replace(/[^\d]/g, ""))
									}
									placeholder="90"
									className="h-7 pr-6 text-right tabular-nums"
									data-testid="allocation-threshold-input"
								/>
								<span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-sm text-muted-foreground">
									%
								</span>
							</div>
							<Button
								type="submit"
								variant="ghost"
								size="sm"
								disabled={!isValid || setRules.isPending}
								data-testid="allocation-threshold-add"
							>
								<PlusIcon />
								Add
							</Button>
						</form>
					) : null}
				</div>
			</div>
		</Panel>
	);
}
