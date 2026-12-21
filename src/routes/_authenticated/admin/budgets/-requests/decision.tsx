import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import {
	ArrowUpIcon,
	CheckIcon,
	CircleCheckIcon,
	LockIcon,
	XIcon,
} from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { snackbar } from "@/components/ui/snackbar";
import { Textarea } from "@/components/ui/textarea";
import { decideRequestMutationOptions } from "@/lib/api/budgets/queries";
import type { BudgetRequest, ImpactStep } from "@/lib/api/types/budgets";
import { formatMoney, perCycle } from "../-shared/format";

/**
 * The impact steps for granting `amount` instead of the full ask. The API gives each
 * level's headroom bottom up, so a smaller grant is replayed here: it may stop needing a
 * level, never need a new one.
 */
export function impactFor(steps: ImpactStep[], amount: number): ImpactStep[] {
	const result: ImpactStep[] = [];
	let needed = amount;
	for (const step of steps) {
		if (needed <= 0) break;
		const raiseBy = Math.max(0, needed - step.headroom);
		result.push({ ...step, raiseBy, canRaise: raiseBy === 0 || step.canRaise });
		needed = raiseBy;
	}
	return result;
}

/** What approving does, bottom up: the subject's limit, then each budget it takes from. */
export function ImpactChain({
	request,
	amount,
}: {
	request: BudgetRequest;
	amount: number;
}) {
	const steps = impactFor(request.impact, amount);
	const subject =
		request.subject.type === "person"
			? `${request.subject.person.name.split(" ")[0]}'s limit in ${request.unitName}`
			: `${request.unitName}'s budget`;
	// "until Dec 31" for a top-up, "a quarter, from Dec 18 on" for a raise.
	const period =
		request.kind === "raise"
			? `${perCycle(request.cycle.cadence)}, ${request.appliesTo.label.toLowerCase()}`
			: request.appliesTo.label.replace(/^./, (c) => c.toLowerCase());

	return (
		<ol className="flex flex-col" data-testid="request-impact">
			<Step
				tone="change"
				title={subject}
				detail={`${formatMoney(request.current.limit)} -> ${formatMoney(request.current.limit + amount)} ${period}`}
			/>
			{steps.map((step) => (
				<Step
					key={step.unitId}
					tone={step.raiseBy === 0 ? "ok" : step.canRaise ? "raise" : "blocked"}
					title={step.unitName}
					detail={
						step.raiseBy === 0
							? `Has ${formatMoney(step.headroom)} unallocated: takes ${formatMoney(Math.min(amount, step.headroom))} from it`
							: step.canRaise
								? `Has ${formatMoney(step.headroom)} unallocated: grows by ${formatMoney(step.raiseBy)}`
								: `Has ${formatMoney(step.headroom)} unallocated, and you can't raise it: ${formatMoney(step.raiseBy)} short`
					}
				/>
			))}
		</ol>
	);
}

const STEP_TONES = {
	change: { icon: ArrowUpIcon, className: "bg-brand-soft text-brand-text" },
	ok: { icon: CheckIcon, className: "bg-success-soft text-success" },
	raise: { icon: ArrowUpIcon, className: "bg-warning-soft text-warning" },
	blocked: {
		icon: LockIcon,
		className: "bg-destructive-soft text-destructive-foreground",
	},
} as const;

function Step({
	tone,
	title,
	detail,
}: {
	tone: keyof typeof STEP_TONES;
	title: string;
	detail: string;
}) {
	const { icon: Icon, className } = STEP_TONES[tone];
	return (
		<li className="relative flex gap-3 pb-3 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-7 [&:not(:last-child)]:before:bottom-1 [&:not(:last-child)]:before:left-3 [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-border">
			<span
				className={cn(
					"flex size-6 shrink-0 items-center justify-center rounded-full [&_svg]:size-3.5",
					className,
				)}
			>
				<Icon />
			</span>
			<span className="flex min-w-0 flex-col">
				<span className="text-sm font-medium">{title}</span>
				<span className="text-xs text-muted-foreground tabular-nums">
					{detail}
				</span>
			</span>
		</li>
	);
}

/**
 * Approve all or part, or deny, with an optional note either way. The amount is capped at what the approver
 * can grant without raising a budget they don't own; the impact chain above follows the
 * amount as it changes.
 */
export function DecisionBox({
	request,
	amount,
	onAmountChange,
}: {
	request: BudgetRequest;
	amount: number;
	onAmountChange: (amount: number) => void;
}) {
	const noteId = useId();
	const amountId = useId();
	const [note, setNote] = useState("");
	const [error, setError] = useState<string>();
	const decide = useMutation(decideRequestMutationOptions());
	const max = request.maxGrantable;
	const firstHeadroom = request.impact[0]?.headroom ?? 0;
	const isCapped = max < request.amount;

	function submit(decision: "approve" | "deny") {
		setError(undefined);
		if (decision === "approve" && (amount <= 0 || amount > max)) {
			setError(`Grant between $1 and ${formatMoney(max)}.`);
			return;
		}
		decide.mutate(
			{ requestId: request.id, decision, amount, note },
			{
				onSuccess: () =>
					snackbar.show(
						decision === "approve"
							? `Approved ${formatMoney(amount)}. ${request.requester.name.split(" ")[0]} was told.`
							: `Denied. ${request.requester.name.split(" ")[0]} was told.`,
					),
				onError: (cause) => setError(cause.message),
			},
		);
	}

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		submit("approve");
	}

	if (max <= 0) {
		return (
			<p className="flex gap-2 rounded-lg bg-accent p-3 text-sm text-muted-foreground">
				<LockIcon className="mt-0.5 size-4 shrink-0" />
				None of the budgets this takes from has room, and you can't raise them.
				Deny it, or leave it: it escalates to someone who can.
			</p>
		);
	}

	const presets = [
		{ label: `All ${formatMoney(request.amount)}`, value: request.amount },
		{ label: "Half", value: Math.round(request.amount / 2) },
		...(firstHeadroom > 0 && firstHeadroom < request.amount
			? [
					{
						label: `What fits (${formatMoney(firstHeadroom)})`,
						value: firstHeadroom,
					},
				]
			: []),
	].filter((preset) => preset.value > 0 && preset.value <= max);

	return (
		<form
			onSubmit={handleSubmit}
			className="flex flex-col gap-4"
			data-testid="request-decision"
		>
			<div className="flex flex-col gap-2">
				<div className="flex items-end justify-between gap-3">
					<Label htmlFor={amountId}>Grant</Label>
					<div className="flex flex-wrap justify-end gap-1">
						{presets.map((preset) => (
							<Button
								key={preset.label}
								type="button"
								size="xs"
								variant={amount === preset.value ? "secondary" : "ghost"}
								onClick={() => onAmountChange(preset.value)}
							>
								{preset.label}
							</Button>
						))}
					</div>
				</div>
				<div className="flex items-center gap-4">
					<div className="relative w-32 shrink-0">
						<span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
							$
						</span>
						<Input
							id={amountId}
							type="number"
							inputMode="numeric"
							min={1}
							max={max}
							value={amount}
							onChange={(event) =>
								onAmountChange(
									Math.max(
										0,
										Math.min(max, Math.round(Number(event.target.value) || 0)),
									),
								)
							}
							className="pl-6 tabular-nums"
							data-testid="request-amount"
						/>
					</div>
					<Slider
						aria-label="Amount to grant"
						min={0}
						max={max}
						step={max >= 500 ? 10 : 1}
						value={amount}
						onValueChange={(value) =>
							onAmountChange(Array.isArray(value) ? (value[0] ?? 0) : value)
						}
					/>
				</div>
				{isCapped ? (
					<p className="text-xs text-muted-foreground">
						You can grant up to {formatMoney(max)}: the rest needs a budget only
						someone above you can raise. It escalates to them if you leave it.
					</p>
				) : null}
			</div>
			<div className="flex flex-col gap-1.5">
				<Label htmlFor={noteId}>
					Note to {request.requester.name.split(" ")[0]}{" "}
					<span className="font-normal text-muted-foreground">(optional)</span>
				</Label>
				<Textarea
					id={noteId}
					rows={2}
					value={note}
					onChange={(event) => setNote(event.target.value)}
					placeholder="e.g. Approved for the evaluation runs. Let's review the limit in January."
					data-testid="request-note"
				/>
			</div>
			{error ? (
				<p role="alert" className="text-sm text-destructive-foreground">
					{error}
				</p>
			) : null}
			{/* Full-width and equal: the decision is the point of this panel, and neither side is the default. */}
			<div className="grid grid-cols-2 gap-2">
				<Button
					type="button"
					size="lg"
					variant="destructive"
					disabled={decide.isPending}
					onClick={() => submit("deny")}
					data-testid="request-deny"
				>
					<XIcon />
					Deny
				</Button>
				<Button
					type="submit"
					size="lg"
					variant="success"
					disabled={decide.isPending || amount <= 0}
					data-testid="request-approve"
				>
					<CircleCheckIcon />
					Approve {formatMoney(amount)}
				</Button>
			</div>
		</form>
	);
}
