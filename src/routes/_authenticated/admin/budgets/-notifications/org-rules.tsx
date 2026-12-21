import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { snackbar } from "@/components/ui/snackbar";
import { updateBudgetPolicyMutationOptions } from "@/lib/api/budgets/queries";
import { type BudgetPolicy, BudgetPolicySchema } from "@/lib/api/types/budgets";
import { HelpTip } from "../-shared/help-tip";

/** Thresholds offered for personal alerts. */
const THRESHOLD_OPTIONS = [50, 75, 80, 90, 100];

/**
 * The rules everyone's notifications follow: when waiting requests escalate and remind,
 * and when people hear about their own limit. Admins edit them; everyone else reads them,
 * so they know when to expect what.
 */
export function OrgRules({ policy }: { policy: BudgetPolicy }) {
	const update = useMutation(updateBudgetPolicyMutationOptions());
	const [draft, setDraft] = useState(() => ({
		escalateAfterHours: String(policy.escalateAfterHours),
		remindEveryHours: String(policy.remindEveryHours),
		personalThresholds: policy.personalThresholds,
	}));
	const [error, setError] = useState<string>();
	const escalateId = useId();
	const remindId = useId();

	if (!policy.canEdit) {
		return (
			<dl
				className="flex flex-col gap-3 text-sm"
				data-testid="notifications-org-rules"
			>
				<Rule label="Escalation">
					A request waiting {policy.escalateAfterHours} hours also goes to the
					level above.
				</Rule>
				<Rule label="Reminders">
					{policy.remindEveryHours === 0
						? "Approvers aren't reminded."
						: `Approvers are reminded every ${policy.remindEveryHours} hours while a request waits.`}
				</Rule>
				<Rule label="Personal alerts">
					Everyone is told at{" "}
					{policy.personalThresholds.map((t) => `${t}%`).join(", ")} of their
					own limit.
				</Rule>
				<p className="text-xs text-text-dim">Admins set these rules.</p>
			</dl>
		);
	}

	const isDirty =
		draft.escalateAfterHours !== String(policy.escalateAfterHours) ||
		draft.remindEveryHours !== String(policy.remindEveryHours) ||
		draft.personalThresholds.join() !== policy.personalThresholds.join();

	function save() {
		const parsed = BudgetPolicySchema.omit({ canEdit: true }).safeParse({
			escalateAfterHours: Number(draft.escalateAfterHours),
			remindEveryHours: Number(draft.remindEveryHours),
			personalThresholds: draft.personalThresholds,
		});
		if (!parsed.success) {
			setError(
				"Escalation takes 1 to 168 hours, reminders 0 (never) to 168, in whole hours.",
			);
			return;
		}
		setError(undefined);
		update.mutate(parsed.data, {
			onSuccess: () => snackbar.show("Organization rules saved."),
			onError: (cause) => setError(cause.message),
		});
	}

	function toggleThreshold(threshold: number) {
		setDraft((prev) => ({
			...prev,
			personalThresholds: prev.personalThresholds.includes(threshold)
				? prev.personalThresholds.filter((t) => t !== threshold)
				: [...prev.personalThresholds, threshold].sort((a, b) => a - b),
		}));
	}

	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				save();
			}}
			data-testid="notifications-org-rules"
		>
			<HoursField
				id={escalateId}
				label="Escalate after"
				hint="A waiting request also goes to the level above, up to the admins."
				value={draft.escalateAfterHours}
				onChange={(escalateAfterHours) =>
					setDraft((prev) => ({ ...prev, escalateAfterHours }))
				}
				testId="notifications-escalate-hours"
			/>
			<HoursField
				id={remindId}
				label="Remind every"
				hint="Nudges approvers while a request waits. 0 turns reminders off."
				value={draft.remindEveryHours}
				onChange={(remindEveryHours) =>
					setDraft((prev) => ({ ...prev, remindEveryHours }))
				}
				testId="notifications-remind-hours"
			/>
			<fieldset className="flex flex-col gap-2">
				<legend className="flex items-center gap-1 text-sm font-medium">
					Personal alerts
					<HelpTip label="About personal alerts">
						Tell everyone when they reach these shares of their own limit.
					</HelpTip>
				</legend>
				<div className="flex flex-wrap gap-1.5">
					{THRESHOLD_OPTIONS.map((threshold) => {
						const isOn = draft.personalThresholds.includes(threshold);
						return (
							<button
								key={threshold}
								type="button"
								aria-pressed={isOn}
								onClick={() => toggleThreshold(threshold)}
								className={cn(
									"h-7 rounded-full border border-border px-3 text-xs font-medium tabular-nums outline-none transition-colors duration-120 hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring",
									isOn &&
										"border-brand bg-brand-soft text-brand-text hover:bg-brand-soft",
								)}
								data-testid="notifications-threshold"
							>
								{threshold}%
							</button>
						);
					})}
				</div>
			</fieldset>
			{error ? (
				<p role="alert" className="text-sm text-destructive-foreground">
					{error}
				</p>
			) : null}
			<div className="flex justify-end gap-2">
				<Button
					type="button"
					variant="ghost"
					disabled={!isDirty || update.isPending}
					onClick={() => {
						setError(undefined);
						setDraft({
							escalateAfterHours: String(policy.escalateAfterHours),
							remindEveryHours: String(policy.remindEveryHours),
							personalThresholds: policy.personalThresholds,
						});
					}}
				>
					Reset
				</Button>
				<Button
					type="submit"
					disabled={!isDirty || update.isPending}
					data-testid="notifications-org-rules-save"
				>
					Save rules
				</Button>
			</div>
		</form>
	);
}

function Rule({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex flex-col gap-0.5">
			<dt className="font-medium">{label}</dt>
			<dd className="text-muted-foreground">{children}</dd>
		</div>
	);
}

function HoursField({
	id,
	label,
	hint,
	value,
	onChange,
	testId,
}: {
	id: string;
	label: string;
	hint: string;
	value: string;
	onChange: (value: string) => void;
	testId: string;
}) {
	return (
		<div className="flex items-center justify-between gap-3">
			<span className="flex items-center gap-1">
				<label htmlFor={id} className="text-sm font-medium">
					{label}
				</label>
				<HelpTip label={`About ${label.toLowerCase()}`}>{hint}</HelpTip>
			</span>
			<div className="flex shrink-0 items-center gap-2">
				<Input
					id={id}
					type="number"
					inputMode="numeric"
					min={0}
					max={168}
					value={value}
					onChange={(event) => onChange(event.target.value)}
					className="w-20 text-right tabular-nums"
					data-testid={testId}
				/>
				<span className="text-sm text-muted-foreground">hours</span>
			</div>
		</div>
	);
}
