import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { CalendarClockIcon, RepeatIcon, SendIcon, XIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { snackbar } from "@/components/ui/snackbar";
import { Textarea } from "@/components/ui/textarea";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatShortDate } from "@/lib/api/budgets/cycles";
import {
	createRequestMutationOptions,
	requestTargetsQueryOptions,
} from "@/lib/api/budgets/queries";
import {
	type BudgetCycle,
	type BudgetProvider,
	NewRequestSchema,
	type RequestKind,
	type RequestTarget,
} from "@/lib/api/types/budgets";
import { CycleChip } from "../-shared/cycle";
import {
	cycleNoun,
	forecastOf,
	formatMoney,
	formatPercent,
	perCycle,
} from "../-shared/format";
import { UsageMeter } from "../-shared/meta";
import { PROVIDER_ORDER, PROVIDERS } from "../-shared/providers";

type NewRequestProps = {
	/** Where the user may ask, on the provider the page shows: loaded with the page. */
	initialTargets: RequestTarget[];
	initialProvider: BudgetProvider;
	initialTarget: number;
	onClose: () => void;
	onCreated: (id: string) => void;
};

/**
 * The two asks, in the target's own cycle: a top-up lasts until the cycle ends, a raise
 * stays. Dates make the difference concrete ("until Dec 31" vs "from now on").
 */
function kindsFor(cycle: BudgetCycle): {
	kind: RequestKind;
	label: string;
	description: string;
	icon: typeof RepeatIcon;
}[] {
	const until = formatShortDate(cycle.end);
	const isOneTime = cycle.cadence === "one-time";
	return [
		{
			kind: "top-up",
			label: `Top-up until ${until}`,
			description: isOneTime
				? `A one-off amount, for a peak. Ends with the budget on ${until}.`
				: `A one-off amount for ${cycle.label}, for a peak. Gone when it resets.`,
			icon: CalendarClockIcon,
		},
		{
			kind: "raise",
			label: isOneTime ? "Raise the total" : "Raise from now on",
			description: isOneTime
				? `The total goes up until ${until}. For more work than planned.`
				: `The limit goes up ${perCycle(cycle.cadence)}, every cycle. For a lasting change in work.`,
			icon: RepeatIcon,
		},
	];
}

/**
 * Asking for more. It says who will decide before sending, and suggests an amount from
 * the current pace, so the ask is grounded in numbers the approver will see too.
 */
export function NewRequest({
	initialTargets,
	initialProvider,
	initialTarget,
	onClose,
	onCreated,
}: NewRequestProps) {
	const ids = { amount: useId(), reason: useId(), target: useId() };
	const [provider, setProvider] = useState(initialProvider);
	/*
	 * Each provider has its own limits, so the meter and the suggested amount follow the
	 * pick. The previous numbers stay while the next load, instead of a flash of nothing.
	 */
	const { data: targets = initialTargets } = useQuery({
		...requestTargetsQueryOptions(provider),
		placeholderData: keepPreviousData,
	});
	const [targetIndex, setTargetIndex] = useState(
		initialTarget < initialTargets.length ? initialTarget : 0,
	);
	const target = targets[targetIndex];
	const shortfall = target
		? Math.max(
				0,
				Math.ceil(
					(forecastOf(target.spent, target.cycle) - target.limit) / 50,
				) * 50,
			)
		: 0;
	const [kind, setKind] = useState<RequestKind>("top-up");
	const [amount, setAmount] = useState(shortfall > 0 ? String(shortfall) : "");
	/** Once the user types an amount, switching provider no longer replaces it. */
	const [isAmountEdited, setIsAmountEdited] = useState(false);
	const suggestion = shortfall > 0 ? String(shortfall) : "";
	if (!isAmountEdited && amount !== suggestion) setAmount(suggestion);
	const [reason, setReason] = useState("");
	const [errors, setErrors] = useState<Record<string, string | undefined>>({});
	const create = useMutation(createRequestMutationOptions());

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const parsed = NewRequestSchema.safeParse({
			targetIndex,
			provider,
			kind,
			amount: amount === "" ? undefined : Number(amount),
			reason,
		});
		if (!parsed.success) {
			const next: Record<string, string> = {};
			for (const issue of parsed.error.issues) {
				const key = String(issue.path[0]);
				next[key] ??= issue.message;
			}
			setErrors(next);
			return;
		}
		setErrors({});
		create.mutate(parsed.data, {
			onSuccess: (id) => {
				snackbar.show(
					`Sent to ${target?.approverNames.join(" and ") || "your budget manager"}. You'll be told when they decide.`,
				);
				onCreated(id);
			},
			onError: (error) => setErrors({ form: error.message }),
		});
	}

	if (!target) return null;

	return (
		<form
			onSubmit={handleSubmit}
			className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-5"
			data-testid="new-request"
			noValidate
		>
			<header className="flex items-start justify-between gap-3">
				<div className="flex flex-col gap-1">
					<h2 className="text-xl font-semibold tracking-tight">
						Ask for more AI budget
					</h2>
					<p className="text-sm text-muted-foreground">
						Goes to{" "}
						<span className="font-medium text-foreground">
							{target.approverNames.join(" and ") || "an admin"}
						</span>
						. If they don't decide in time, it escalates to the level above.
					</p>
				</div>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label="Close"
								onClick={onClose}
							/>
						}
					>
						<XIcon />
					</TooltipTrigger>
					<TooltipContent>Close without sending</TooltipContent>
				</Tooltip>
			</header>

			{targets.length > 1 ? (
				<div className="flex flex-col gap-1.5">
					<Label htmlFor={ids.target}>For</Label>
					<Select
						value={targetIndex}
						onValueChange={(value) => {
							if (typeof value === "number") setTargetIndex(value);
						}}
						items={targets.map((t, index) => ({
							value: index,
							label: t.label,
						}))}
					>
						<SelectTrigger
							id={ids.target}
							className="w-full"
							data-testid="new-request-target"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{targets.map((t, index) => (
								<SelectItem key={t.label} value={index}>
									{t.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			) : null}

			<div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
				<div className="flex items-baseline justify-between gap-3 text-sm">
					<span className="flex flex-wrap items-center gap-2 font-medium">
						{target.label}
						<CycleChip cycle={target.cycle} />
					</span>
					<span className="text-muted-foreground tabular-nums">
						{formatMoney(target.spent)} of {formatMoney(target.limit)} (
						{formatPercent(target.limit > 0 ? target.spent / target.limit : 0)})
					</span>
				</div>
				<UsageMeter
					spent={target.spent}
					limit={target.limit}
					cycle={target.cycle}
				/>
				<p className="text-xs text-muted-foreground">
					{shortfall > 0
						? `At this pace you'll need about ${formatMoney(shortfall)} more by ${formatShortDate(target.cycle.end)}.`
						: `At this pace the limit lasts ${cycleNoun(target.cycle.cadence)} (${formatMoney(forecastOf(target.spent, target.cycle))} forecast by ${formatShortDate(target.cycle.end)}).`}
				</p>
			</div>

			<fieldset className="flex flex-col gap-1.5">
				<legend className="mb-1.5 text-sm font-medium">Which provider</legend>
				<div className="flex flex-wrap gap-1.5">
					{PROVIDER_ORDER.map((option) => {
						const isSelected = provider === option;
						return (
							<label
								key={option}
								title={PROVIDERS[option].description}
								className={cn(
									"flex h-8 cursor-pointer items-center rounded-full border border-border px-3 text-sm transition-colors has-focus-visible:ring-1 has-focus-visible:ring-ring",
									isSelected
										? "border-brand bg-brand-soft text-foreground"
										: "text-muted-foreground hover:bg-accent hover:text-foreground",
								)}
							>
								<input
									type="radio"
									name="provider"
									value={option}
									checked={isSelected}
									onChange={() => setProvider(option)}
									className="sr-only"
									data-testid={`new-request-provider-${option}`}
								/>
								{PROVIDERS[option].label}
							</label>
						);
					})}
				</div>
			</fieldset>

			<fieldset className="flex flex-col gap-1.5">
				<legend className="mb-1.5 text-sm font-medium">What you need</legend>
				<div className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
					{kindsFor(target.cycle).map((option) => {
						const Icon = option.icon;
						const isSelected = kind === option.kind;
						return (
							<label
								key={option.kind}
								className={cn(
									"flex cursor-pointer gap-3 rounded-xl border border-border p-3 transition-colors has-focus-visible:ring-1 has-focus-visible:ring-ring",
									isSelected ? "border-brand bg-brand-soft" : "hover:bg-accent",
								)}
							>
								<input
									type="radio"
									name="kind"
									value={option.kind}
									checked={isSelected}
									onChange={() => setKind(option.kind)}
									className="sr-only"
									data-testid={`new-request-kind-${option.kind}`}
								/>
								<Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
								<span className="flex flex-col">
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

			<div className="flex flex-col gap-1.5">
				<Label htmlFor={ids.amount}>
					Amount{" "}
					{kind === "raise"
						? perCycle(target.cycle.cadence)
						: `until ${formatShortDate(target.cycle.end)}`}
				</Label>
				<div className="flex flex-wrap items-center gap-2">
					<div className="relative w-36">
						<span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
							$
						</span>
						<Input
							id={ids.amount}
							type="number"
							inputMode="numeric"
							min={1}
							value={amount}
							onChange={(event) => {
								setIsAmountEdited(true);
								setAmount(event.target.value);
							}}
							className="pl-6 tabular-nums"
							aria-invalid={Boolean(errors.amount)}
							data-testid="new-request-amount"
						/>
					</div>
					{[100, 250, 500, 1000].map((preset) => (
						<Button
							key={preset}
							type="button"
							size="xs"
							variant={amount === String(preset) ? "secondary" : "ghost"}
							onClick={() => {
								setIsAmountEdited(true);
								setAmount(String(preset));
							}}
						>
							{formatMoney(preset)}
						</Button>
					))}
				</div>
				{errors.amount ? (
					<p role="alert" className="text-sm text-destructive-foreground">
						{errors.amount}
					</p>
				) : null}
			</div>

			<div className="flex flex-col gap-1.5">
				<Label htmlFor={ids.reason}>Why</Label>
				<Textarea
					id={ids.reason}
					rows={4}
					value={reason}
					onChange={(event) => setReason(event.target.value)}
					placeholder="What the extra budget is for, and why now. Approvers decide faster with a concrete reason and a date."
					aria-invalid={Boolean(errors.reason)}
					data-testid="new-request-reason"
				/>
				<p className="flex justify-between text-xs text-muted-foreground">
					<span>
						{errors.reason ? "" : "Your approver sees your spend next to it."}
					</span>
					<span className="shrink-0 tabular-nums">
						{reason.trim().length}/500
					</span>
				</p>
				{errors.reason ? (
					<p role="alert" className="text-sm text-destructive-foreground">
						{errors.reason}
					</p>
				) : null}
			</div>

			{errors.form ? (
				<p role="alert" className="text-sm text-destructive-foreground">
					{errors.form}
				</p>
			) : null}

			<div className="flex justify-end gap-2">
				<Button type="button" variant="ghost" onClick={onClose}>
					Cancel
				</Button>
				<Button
					type="submit"
					variant="brand"
					disabled={create.isPending}
					data-testid="new-request-submit"
				>
					<SendIcon />
					Send request
				</Button>
			</div>
		</form>
	);
}
