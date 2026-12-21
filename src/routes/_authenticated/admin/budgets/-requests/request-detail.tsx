import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import {
	BanIcon,
	BellRingIcon,
	CalendarClockIcon,
	CircleCheckIcon,
	CircleXIcon,
	ClockAlertIcon,
	KanbanIcon,
	type LucideIcon,
	MessageSquareIcon,
	SendIcon,
	SparklesIcon,
	UserRoundCheckIcon,
	XIcon,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { snackbar } from "@/components/ui/snackbar";
import { Textarea } from "@/components/ui/textarea";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatShortDate } from "@/lib/api/budgets/cycles";
import {
	cancelRequestMutationOptions,
	commentRequestMutationOptions,
} from "@/lib/api/budgets/queries";
import type {
	BudgetRequest,
	BudgetSession,
	RequestEvent,
} from "@/lib/api/types/budgets";
import { DailySparkline } from "../-shared/charts";
import { CycleChip } from "../-shared/cycle";
import {
	forecastOf,
	formatDateTime,
	formatMoney,
	formatPercent,
	formatRelative,
	runOutDate,
} from "../-shared/format";
import { HelpTip } from "../-shared/help-tip";
import {
	HealthBadge,
	PersonAvatar,
	REQUEST_KIND_LABELS,
	UsageMeter,
} from "../-shared/meta";
import { PROVIDERS } from "../-shared/providers";
import { StatusLine } from "../-shared/request-status";
import { DecisionBox, ImpactChain } from "./decision";
import { LineManagerSection, StageTrack } from "./review-stage";

type RequestDetailProps = {
	session: BudgetSession;
	request: BudgetRequest;
	/** Scroll to the decision on open: the card was dropped on Decision. */
	focusDecision?: boolean;
	onClose: () => void;
};

/**
 * Everything needed to decide, top to bottom in the order a manager thinks: who asks
 * and why, how they are spending, what approving does, then the decision itself.
 * Remounted per request (keyed), so the amount and the note never leak between them.
 */
export function RequestDetail({
	session,
	request,
	focusDecision = false,
	onClose,
}: RequestDetailProps) {
	const decisionRef = useRef<HTMLElement>(null);
	const [amount, setAmount] = useState(
		Math.min(request.amount, request.maxGrantable || request.amount),
	);
	const cancel = useMutation(cancelRequestMutationOptions());
	const isPerson = request.subject.type === "person";
	const firstName = request.requester.name.split(" ")[0];
	const { limit, spent } = request.current;
	const { cycle } = request;
	const forecast = forecastOf(spent, cycle);
	const runsOut = runOutDate(spent, limit, cycle);

	useEffect(() => {
		if (!focusDecision) return;
		decisionRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
		decisionRef.current?.focus({ preventScroll: true });
	}, [focusDecision]);

	return (
		<article
			className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-5"
			data-testid="request-detail"
		>
			<header className="flex items-start gap-3">
				<PersonAvatar person={request.requester} />
				<div className="flex min-w-0 flex-1 flex-col gap-1">
					<p className="text-sm text-muted-foreground">
						<span className="font-medium text-foreground">
							{request.requester.name}
						</span>{" "}
						- {request.requester.title} - asked{" "}
						{formatRelative(request.createdAt, session.now)}
					</p>
					<h2 className="text-2xl font-semibold tracking-tight">
						{formatMoney(request.amount)}{" "}
						<span className="text-base font-normal text-muted-foreground">
							{REQUEST_KIND_LABELS[request.kind].toLowerCase()}
						</span>
					</h2>
					<p className="text-sm text-text-secondary">
						{isPerson
							? `For ${request.subject.type === "person" && request.subject.person.id === request.requester.id ? `${firstName}'s own` : "their"} limit in ${request.unitName}`
							: `For ${request.unitName}'s budget`}{" "}
						on {PROVIDERS[request.provider].label}
					</p>
					<p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
						<span
							className="inline-flex items-center gap-1 rounded-full bg-control-active px-2 py-0.5 font-medium text-foreground"
							data-testid="request-applies-to"
						>
							<CalendarClockIcon className="size-3.5" />
							{request.appliesTo.label}
						</span>
					</p>
					<StatusLine request={request} session={session} />
				</div>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								variant="ghost"
								size="icon"
								aria-label="Close request"
								onClick={onClose}
								data-testid="request-close"
							/>
						}
					>
						<XIcon />
					</TooltipTrigger>
					<TooltipContent>Close</TooltipContent>
				</Tooltip>
			</header>

			<StageTrack request={request} />

			<blockquote className="rounded-xl border-l-2 border-brand bg-card px-4 py-3 text-sm leading-relaxed">
				{request.reason}
			</blockquote>

			<section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
				<div className="flex items-center justify-between gap-3">
					<h3 className="flex items-center gap-1 text-sm font-medium">
						{isPerson
							? `${firstName}'s spend in ${request.unitName}`
							: `${request.unitName}'s spend`}{" "}
						{cycle.cadence === "one-time" ? "so far" : `in ${cycle.label}`}
						<HelpTip label="About this spend">
							The line is daily spend. Above the dashed line is faster than the
							limit lasts.
						</HelpTip>
					</h3>
					<span className="flex flex-wrap items-center justify-end gap-2">
						<CycleChip cycle={cycle} />
						<HealthBadge spent={spent} limit={limit} cycle={cycle} />
					</span>
				</div>
				<div className="grid grid-cols-3 gap-3 text-sm">
					<Figure label="Spent" value={formatMoney(spent)} />
					<Figure
						label="Limit"
						value={formatMoney(limit)}
						detail={`${formatPercent(limit > 0 ? spent / limit : 0)} used`}
					/>
					<Figure
						label="At this pace"
						value={formatMoney(forecast)}
						detail={
							runsOut
								? `Runs out ${formatShortDate(runsOut)}`
								: `Lasts until ${formatShortDate(cycle.end)}`
						}
					/>
				</div>
				<UsageMeter spent={spent} limit={limit} cycle={cycle} />
				<DailySparkline
					daily={request.daily}
					limitPerDay={limit / cycle.daysTotal}
				/>
			</section>

			{request.status === "pending" ? (
				<LineManagerSection session={session} request={request} />
			) : null}

			{request.status === "pending" && request.canDecide ? (
				<section
					ref={decisionRef}
					tabIndex={-1}
					aria-label="Decision"
					className={cn(
						"flex scroll-mt-4 flex-col gap-4 rounded-xl border border-border bg-card p-4 outline-none",
						focusDecision && "border-brand",
					)}
					data-testid="request-decision"
				>
					<h3 className="flex items-center gap-1 text-sm font-medium">
						If you approve {formatMoney(amount)}
						<HelpTip label="How approving takes money">
							A budget only gives what it has unallocated. Where it's short, the
							level above makes up the difference.
						</HelpTip>
					</h3>
					<ImpactChain request={request} amount={amount} />
					<div className="h-px bg-border" />
					<DecisionBox
						request={request}
						amount={amount}
						onAmountChange={setAmount}
					/>
				</section>
			) : null}

			{request.status === "pending" && !request.canDecide ? (
				<section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
					<p>
						Waiting on{" "}
						<span className="font-medium">
							{request.approvers.map((p) => p.name).join(", ") || "an admin"}
						</span>
						.{" "}
						{request.escalatesAt
							? `If it isn't decided ${formatRelative(request.escalatesAt, session.now)}, the level above is told too.`
							: request.isEscalated
								? "It waited too long, so the level above was told too."
								: ""}
					</p>
					{request.canCancel ? (
						<div>
							<Button
								variant="outline"
								disabled={cancel.isPending}
								onClick={() =>
									cancel.mutate(request.id, {
										onSuccess: () => snackbar.show("Request cancelled."),
										onError: (error) => snackbar.show(error.message),
									})
								}
								data-testid="request-cancel"
							>
								<BanIcon />
								Cancel request
							</Button>
						</div>
					) : null}
				</section>
			) : null}

			{request.status !== "pending" && request.decisionNote ? (
				<section className="flex gap-3 rounded-xl border border-border bg-card p-4 text-sm">
					{request.decidedBy ? (
						<PersonAvatar person={request.decidedBy} size="sm" />
					) : null}
					<div className="flex flex-col gap-0.5">
						<span className="font-medium">
							{request.decidedBy?.name ?? "Decision"}
						</span>
						<span className="text-text-secondary">{request.decisionNote}</span>
					</div>
				</section>
			) : null}

			<Timeline session={session} request={request} />
		</article>
	);
}

function Figure({
	label,
	value,
	detail,
}: {
	label: string;
	value: string;
	detail?: string;
}) {
	return (
		<div className="flex flex-col">
			<span className="text-xs text-muted-foreground">{label}</span>
			<span className="text-base font-semibold tabular-nums">{value}</span>
			{detail ? (
				<span className="text-xs text-muted-foreground">{detail}</span>
			) : null}
		</div>
	);
}

const EVENT_ICONS: Record<RequestEvent["type"], LucideIcon> = {
	created: SparklesIcon,
	escalated: ClockAlertIcon,
	reminded: BellRingIcon,
	approved: CircleCheckIcon,
	denied: CircleXIcon,
	cancelled: BanIcon,
	commented: MessageSquareIcon,
	moved: KanbanIcon,
	"weighed-in": UserRoundCheckIcon,
};

/** What happened to the request, reminders and escalations included, and a place to ask a question. */
function Timeline({
	session,
	request,
}: {
	session: BudgetSession;
	request: BudgetRequest;
}) {
	const [text, setText] = useState("");
	const comment = useMutation(commentRequestMutationOptions());

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!text.trim()) return;
		comment.mutate(
			{ requestId: request.id, text },
			{
				onSuccess: () => setText(""),
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	return (
		<section className="flex flex-col gap-3" data-testid="request-timeline">
			<h3 className="text-sm font-medium">Activity</h3>
			<ol className="flex flex-col gap-3">
				{request.events.map((event, index) => {
					const Icon = EVENT_ICONS[event.type];
					return (
						<li
							// Events have no ids; their order never changes.
							// biome-ignore lint/suspicious/noArrayIndexKey: append-only list
							key={index}
							className="flex gap-3 text-sm"
						>
							<span
								className={cn(
									"flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-muted-foreground [&_svg]:size-3.5",
									event.type === "approved" && "bg-success-soft text-success",
									event.type === "denied" &&
										"bg-destructive-soft text-destructive-foreground",
									event.type === "escalated" && "bg-warning-soft text-warning",
								)}
							>
								<Icon />
							</span>
							<span className="flex min-w-0 flex-col">
								<span>
									<span className="font-medium">
										{event.actor?.name ?? "Automatic"}
									</span>{" "}
									<span className="text-xs text-muted-foreground">
										{formatDateTime(event.at)} UTC
									</span>
								</span>
								<span className="text-text-secondary">{event.text}</span>
							</span>
						</li>
					);
				})}
			</ol>
			<form onSubmit={handleSubmit} className="flex items-end gap-2">
				<Textarea
					rows={1}
					value={text}
					onChange={(event) => setText(event.target.value)}
					placeholder={`Ask ${request.requester.id === session.user.id ? "your approver" : request.requester.name.split(" ")[0]} something`}
					aria-label="Comment"
					className="min-h-9"
					data-testid="request-comment"
				/>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								type="submit"
								size="icon"
								variant="secondary"
								aria-label="Send comment"
								disabled={comment.isPending || !text.trim()}
							/>
						}
					>
						<SendIcon />
					</TooltipTrigger>
					<TooltipContent>Send - they're notified</TooltipContent>
				</Tooltip>
			</form>
		</section>
	);
}
