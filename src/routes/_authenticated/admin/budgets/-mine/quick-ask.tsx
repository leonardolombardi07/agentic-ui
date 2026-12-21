import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ClockIcon, PlusIcon, SendIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { snackbar } from "@/components/ui/snackbar";
import { Textarea } from "@/components/ui/textarea";
import { formatShortDate } from "@/lib/api/budgets/cycles";
import {
	createRequestMutationOptions,
	requestTargetsQueryOptions,
} from "@/lib/api/budgets/queries";
import {
	type BudgetProvider,
	type BudgetRequest,
	type MyAllocation,
	NewRequestSchema,
	type RequestKind,
} from "@/lib/api/types/budgets";
import {
	forecastOf,
	formatMoney,
	formatRelative,
	healthOf,
	perCycle,
	runOutDate,
} from "../-shared/format";
import { ProviderLogo } from "../-shared/provider-logo";
import { PROVIDERS } from "../-shared/providers";

/** Suggested amounts are rounded to this, so they read like a person picked them. */
const STEP = 50;

function roundUp(amount: number): number {
	return Math.max(STEP, Math.ceil(amount / STEP) * STEP);
}

/**
 * Two amounts to pick from: what the pace says is missing (and twice that, for slack), or
 * for someone on track, a tenth and a quarter of the limit.
 */
function suggestionsFor(limit: number, forecast: number): number[] {
	const short = forecast - limit;
	const picks =
		short > 0
			? [roundUp(short), roundUp(short * 2)]
			: [roundUp(limit * 0.1), roundUp(limit * 0.25)];
	return [...new Set(picks)];
}

/**
 * Asking for more, right on the budget card: amounts suggested from the pace, a reason
 * already written from the same numbers, one button to send. Open from the start when the
 * pace runs short; one click away otherwise. The full form is still there for more.
 */
export function QuickAsk({
	allocation,
	providers,
	now,
	pending,
}: {
	allocation: MyAllocation;
	/** The providers on screen: the request is for one of them, the first by default. */
	providers: BudgetProvider[];
	now: string;
	/** A request of the user's for this budget that is still open. */
	pending: BudgetRequest | undefined;
}) {
	const limit = allocation.limit + allocation.topUp;
	const { cycle } = allocation;
	const forecast = forecastOf(allocation.spent, cycle);
	const isShort = healthOf(allocation.spent, limit, cycle) !== "healthy";
	const suggestions = suggestionsFor(limit, forecast);
	const runsOut = runOutDate(allocation.spent, limit, cycle);
	const until = formatShortDate(cycle.end);

	const [isOpen, setIsOpen] = useState(isShort);
	const [provider, setProvider] = useState<BudgetProvider>(
		providers[0] ?? "claude",
	);
	const [amount, setAmount] = useState<number | "">(suggestions[0] ?? STEP);
	const [isCustom, setIsCustom] = useState(false);
	const [kind, setKind] = useState<RequestKind>("top-up");
	const [reason, setReason] = useState(
		runsOut
			? `At my current pace I run out around ${formatShortDate(runsOut)}, before ${until}.`
			: "I have more AI-heavy work coming up than this budget covers.",
	);
	const [error, setError] = useState<string>();
	const reasonId = useId();
	const amountId = useId();

	const targets = useQuery(requestTargetsQueryOptions(provider));
	const targetIndex = targets.data?.findIndex(
		(target) =>
			target.subject.type === "person" &&
			target.subject.unitId === allocation.unitId,
	);
	const create = useMutation(createRequestMutationOptions());

	if (pending) {
		return (
			<Link
				to="/admin/budgets/requests"
				search={{ show: "mine", request: pending.id }}
				className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm outline-none transition-colors duration-120 hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring"
				data-testid="quick-ask-pending"
			>
				<ClockIcon className="size-4 shrink-0 text-muted-foreground" />
				<span className="min-w-0 flex-1">
					You asked for{" "}
					<span className="font-medium tabular-nums">
						{formatMoney(pending.amount)}
					</span>{" "}
					{formatRelative(pending.createdAt, now)}. Waiting on{" "}
					{pending.approvers.map((p) => p.name.split(" ")[0]).join(" or ") ||
						"an approver"}
					.
				</span>
			</Link>
		);
	}

	if (!isOpen) {
		return (
			<Button
				variant="brand"
				className="self-start"
				onClick={() => setIsOpen(true)}
				data-testid="quick-ask-open"
			>
				<PlusIcon />
				Ask for more
			</Button>
		);
	}

	function send(event: FormEvent) {
		event.preventDefault();
		if (targetIndex === undefined || targetIndex < 0) {
			setError("You can't ask for more here with this provider.");
			return;
		}
		const parsed = NewRequestSchema.safeParse({
			targetIndex,
			provider,
			kind,
			amount: amount === "" ? undefined : amount,
			reason,
		});
		if (!parsed.success) {
			setError(parsed.error.issues[0]?.message);
			return;
		}
		setError(undefined);
		create.mutate(parsed.data, {
			onSuccess: () =>
				snackbar.show(
					`Sent to ${allocation.approverNames.join(" and ") || "an admin"}. You'll be told when they decide.`,
				),
			onError: (failure) => setError(failure.message),
		});
	}

	const kinds: { value: RequestKind; label: string }[] = [
		{ value: "top-up", label: `Until ${until}` },
		{
			value: "raise",
			label:
				cycle.cadence === "one-time"
					? "Raise the total"
					: `Every ${perCycle(cycle.cadence).replace(/^an? /, "")} from now`,
		},
	];

	return (
		<form
			onSubmit={send}
			className="flex flex-col gap-3 rounded-lg border border-brand/30 bg-brand-soft/30 p-3"
			aria-label={`Ask for more in ${allocation.unitName}`}
			data-testid="quick-ask"
		>
			<div className="flex flex-col gap-0.5">
				<h4 className="text-sm font-medium">
					{isShort ? "Running short? Ask for more" : "Ask for more"}
				</h4>
				<p className="text-xs text-muted-foreground">
					{allocation.approverNames.join(" and ") || "An admin"}{" "}
					{allocation.approverNames.length > 1
						? "decide, and see"
						: "decides, and sees"}{" "}
					your pace next to it.
				</p>
			</div>

			<fieldset className="flex flex-col gap-1.5">
				<legend className="mb-1.5 text-xs text-muted-foreground">
					How much
				</legend>
				<div className="flex flex-wrap items-center gap-1.5">
					{suggestions.map((value) => (
						<Chip
							key={value}
							isPressed={!isCustom && amount === value}
							onClick={() => {
								setIsCustom(false);
								setAmount(value);
							}}
							testId="quick-ask-amount"
						>
							{formatMoney(value)}
						</Chip>
					))}
					{isCustom ? (
						<div className="relative w-28">
							<span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
								$
							</span>
							<Input
								id={amountId}
								type="number"
								inputMode="numeric"
								min={1}
								step={STEP}
								value={amount}
								onChange={(event) =>
									setAmount(
										event.target.value === "" ? "" : Number(event.target.value),
									)
								}
								aria-label="Amount in dollars"
								className="h-8 pl-6"
								autoFocus
								data-testid="quick-ask-custom-amount"
							/>
						</div>
					) : (
						<Chip
							isPressed={false}
							onClick={() => {
								setIsCustom(true);
								setAmount("");
							}}
							testId="quick-ask-other"
						>
							Other
						</Chip>
					)}
				</div>
			</fieldset>

			<fieldset className="flex flex-col gap-1.5">
				<legend className="mb-1.5 text-xs text-muted-foreground">For</legend>
				<div className="flex flex-wrap gap-1.5">
					{kinds.map((option) => (
						<Chip
							key={option.value}
							isPressed={kind === option.value}
							onClick={() => setKind(option.value)}
							testId={`quick-ask-kind-${option.value}`}
						>
							{option.label}
						</Chip>
					))}
				</div>
			</fieldset>

			{providers.length > 1 ? (
				<fieldset className="flex flex-col gap-1.5">
					<legend className="mb-1.5 text-xs text-muted-foreground">
						Provider
					</legend>
					<div className="flex flex-wrap gap-1.5">
						{providers.map((option) => (
							<Chip
								key={option}
								isPressed={provider === option}
								onClick={() => setProvider(option)}
								testId={`quick-ask-provider-${option}`}
							>
								<ProviderLogo provider={option} className="size-3.5" />
								{PROVIDERS[option].label}
							</Chip>
						))}
					</div>
				</fieldset>
			) : null}

			<div className="flex flex-col gap-1.5">
				<label htmlFor={reasonId} className="text-xs text-muted-foreground">
					Why (written for you, change it if you like)
				</label>
				<Textarea
					id={reasonId}
					value={reason}
					onChange={(event) => setReason(event.target.value)}
					rows={2}
					className="min-h-0 resize-none bg-card text-sm"
					data-testid="quick-ask-reason"
				/>
			</div>

			{error ? (
				<p role="alert" className="text-xs text-destructive">
					{error}
				</p>
			) : null}

			<div className="flex flex-wrap items-center gap-2">
				<Button
					type="submit"
					variant="brand"
					disabled={create.isPending || targets.isPending}
					data-testid="quick-ask-send"
				>
					<SendIcon />
					{amount === "" ? "Ask" : `Ask for ${formatMoney(amount)}`}
				</Button>
				{isShort ? null : (
					<Button
						type="button"
						variant="ghost"
						onClick={() => setIsOpen(false)}
					>
						Cancel
					</Button>
				)}
			</div>
		</form>
	);
}

/** A choice among a few: pressed when picked. */
function Chip({
	isPressed,
	onClick,
	testId,
	children,
}: {
	isPressed: boolean;
	onClick: () => void;
	testId: string;
	children: React.ReactNode;
}) {
	return (
		<button
			type="button"
			aria-pressed={isPressed}
			onClick={onClick}
			className={cn(
				"flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm tabular-nums outline-none transition-colors duration-120 hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring",
				isPressed &&
					"border-brand bg-brand-soft text-brand-text hover:bg-brand-soft",
			)}
			data-testid={testId}
		>
			{children}
		</button>
	);
}
