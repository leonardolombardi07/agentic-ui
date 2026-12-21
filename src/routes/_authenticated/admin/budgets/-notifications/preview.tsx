import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { SendIcon, SparklesIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { snackbar } from "@/components/ui/snackbar";
import { sendTestNotificationMutationOptions } from "@/lib/api/budgets/queries";
import type {
	BudgetPerson,
	NotificationEvent,
	NotificationPreferences,
} from "@/lib/api/types/budgets";
import { CHANNELS, EVENT_ORDER, EVENTS } from "./labels";

/** What a notification of each event says. Sample data, the same the seed uses. */
type Sample = {
	subject: string;
	heading: string;
	body: string;
	facts: [string, string][];
	/** The one thing to do about it. */
	action: string;
	/** Approvals get buttons in chat, so a manager can decide without opening the app. */
	canDecideInChat: boolean;
};

function sampleOf(event: NotificationEvent): Sample {
	switch (event) {
		case "request-created":
			return {
				subject: "Ana Ribeiro asks for a $900 top-up",
				heading: "Ana Ribeiro asks for a $900 top-up",
				body: "The churn model evaluation needs about 40 more hours of long-context runs before the December 23 review.",
				facts: [
					["Budget", "Data Science"],
					["Their limit", "$2,838 of $3,000 spent (95%)"],
					["Escalates", "In 2 hours, to the admins"],
				],
				action: "Review request",
				canDecideInChat: true,
			};
		case "request-escalated":
			return {
				subject: "Escalated to you: Tiago Nunes asks for $400",
				heading: "Tiago Nunes's request is waiting",
				body: "Rafael Souza hasn't decided it in 24 hours, so it reaches you too. Either of you can decide it.",
				facts: [
					["Budget", "Platform"],
					["Asked", "$400 top-up for December"],
					["Waiting", "2 days"],
				],
				action: "Review request",
				canDecideInChat: true,
			};
		case "weigh-in-asked":
			return {
				subject: "Marina Costa asks for your view on Ana's request",
				heading: "Does Ana need this?",
				body: "Ana Ribeiro asks for a $900 top-up. As her line manager, say whether you support it before the budget managers decide.",
				facts: [
					["Budget", "Data Science"],
					["Their limit", "$2,838 of $3,000 spent (95%)"],
					["Asked by", "Marina Costa, reviewing it"],
				],
				action: "Give your view",
				canDecideInChat: false,
			};
		case "request-moved":
			return {
				subject: "Your request is with Julia Martins",
				heading: "Your request moved",
				body: "Marina Costa asked your line manager to weigh in before deciding.",
				facts: [
					["Request", "$900 top-up for Data Science"],
					["Stage", "Awaiting line manager"],
				],
				action: "See your request",
				canDecideInChat: false,
			};
		case "request-decided":
			return {
				subject: "Marina Costa approved $400 of the $500 you asked",
				heading: "Your request was approved",
				body: "Approved $400: the backfill should fit. Ask again if it doesn't.",
				facts: [
					["Budget", "Data Science"],
					["Available", "Right away, for the rest of December"],
				],
				action: "See your budget",
				canDecideInChat: false,
			};
		case "threshold-reached":
			return {
				subject: "Data Science is forecast to end 18% over budget",
				heading: "Data Science passed 80% of its forecast",
				body: "At this pace it ends December at $17,690, $2,690 over its $15,000 budget.",
				facts: [
					["Spent", "$10,270 of $15,000 (68%)"],
					["Days left", "13"],
					["On limit", "Keeps working, overage shows in red"],
				],
				action: "Open the budget",
				canDecideInChat: false,
			};
		case "budget-changed":
			return {
				subject: "Your Data Science limit is now $3,500 a month",
				heading: "Your limit changed",
				body: "Marina Costa raised your monthly limit from $3,000 to $3,500.",
				facts: [["From", "December 18"]],
				action: "See your budget",
				canDecideInChat: false,
			};
		case "role-changed":
			return {
				subject: "You now manage Platform's AI budget",
				heading: "You are now a budget manager",
				body: "Marina Costa made you a budget manager of Platform. You'll get its requests and alerts, and you set its people's limits.",
				facts: [["Budget", "Platform - $14,000 a month"]],
				action: "Open the budget",
				canDecideInChat: false,
			};
		case "weekly-digest":
			return {
				subject: "Your weekly AI budget digest",
				heading: "This week in AI budgets",
				body: "$19,940 spent so far in December (33% of $60,000). Data Science is forecast over budget.",
				facts: [
					["Open requests", "4 waiting on you"],
					["Forecast over", "Data Science, Q4 Launch Taskforce"],
				],
				action: "Open the overview",
				canDecideInChat: false,
			};
	}
}

/**
 * Shows exactly what an event looks like by email and in chat, so people choose channels
 * knowing what they'll get, and can send themselves a test.
 */
export function Preview({
	preferences,
	user,
}: {
	preferences: NotificationPreferences;
	user: BudgetPerson;
}) {
	const events = EVENT_ORDER.filter((event) =>
		preferences.relevantEvents.includes(event),
	);
	const [event, setEvent] = useState<NotificationEvent>(
		events[0] ?? "request-decided",
	);
	const sample = sampleOf(event);
	const sendTest = useMutation(sendTestNotificationMutationOptions());
	const testable = preferences.channels.filter(
		(c) => c.isConnected && c.channel !== "in-app",
	);

	return (
		<div className="flex flex-col gap-4" data-testid="notifications-preview">
			<div
				role="tablist"
				aria-label="Event to preview"
				className="flex flex-wrap gap-1"
			>
				{events.map((option) => (
					<button
						key={option}
						type="button"
						role="tab"
						aria-selected={option === event}
						onClick={() => setEvent(option)}
						className={cn(
							"h-7 rounded-full px-3 text-xs font-medium text-muted-foreground outline-none transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
							option === event && "bg-accent text-foreground",
						)}
						data-testid="notifications-preview-event"
						data-event={option}
					>
						{EVENTS[option].label}
					</button>
				))}
			</div>

			<EmailPreview sample={sample} user={user} />
			<ChatPreview sample={sample} />

			<div className="flex flex-wrap items-center gap-2">
				<span className="text-xs text-muted-foreground">
					Send yourself a test:
				</span>
				{testable.length === 0 ? (
					<span className="text-xs text-text-dim">
						Connect a channel first.
					</span>
				) : (
					testable.map((connection) => (
						<Button
							key={connection.channel}
							variant="secondary"
							size="sm"
							disabled={sendTest.isPending}
							onClick={() =>
								sendTest.mutate(
									{ event, channel: connection.channel },
									{
										onSuccess: (destination) =>
											snackbar.show(
												`Test "${EVENTS[event].label}" sent to ${destination}.`,
											),
										onError: (error) => snackbar.show(error.message),
									},
								)
							}
							data-testid="notifications-send-test"
							data-channel={connection.channel}
						>
							<SendIcon />
							{CHANNELS[connection.channel].short}
						</Button>
					))
				)}
			</div>
		</div>
	);
}

function EmailPreview({
	sample,
	user,
}: {
	sample: Sample;
	user: BudgetPerson;
}) {
	return (
		<figure className="flex flex-col overflow-hidden rounded-xl border border-border">
			<figcaption className="sr-only">Email preview</figcaption>
			<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-b border-border bg-muted px-4 py-2.5 text-xs">
				<dt className="text-muted-foreground">From</dt>
				<dd className="truncate">
					Agentic UI budgets &lt;budgets@company.com&gt;
				</dd>
				<dt className="text-muted-foreground">To</dt>
				<dd className="truncate">{user.email}</dd>
				<dt className="text-muted-foreground">Subject</dt>
				<dd className="truncate font-medium">{sample.subject}</dd>
			</dl>
			{/* Emails are light whatever the app's theme: that is how inboxes show them. */}
			<div className="flex flex-col gap-4 bg-white p-5 text-neutral-900">
				<div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
					<SparklesIcon className="size-4 text-[#007cf7]" />
					AI budgets
				</div>
				<h3 className="text-lg font-semibold tracking-tight">
					{sample.heading}
				</h3>
				<p className="text-sm leading-relaxed text-neutral-700">
					{sample.body}
				</p>
				<table className="text-sm">
					<tbody>
						{sample.facts.map(([label, value]) => (
							<tr key={label} className="border-t border-neutral-200">
								<td className="py-1.5 pr-4 text-neutral-500">{label}</td>
								<td className="py-1.5 font-medium">{value}</td>
							</tr>
						))}
					</tbody>
				</table>
				<span className="self-start rounded-full bg-[#007cf7] px-4 py-2 text-sm font-medium text-white">
					{sample.action}
				</span>
				<p className="border-t border-neutral-200 pt-3 text-xs text-neutral-500">
					You get this because of your notification settings. Change them in
					Admin, Notifications.
				</p>
			</div>
		</figure>
	);
}

function ChatPreview({ sample }: { sample: Sample }) {
	return (
		<figure className="flex gap-3 rounded-xl border border-border bg-card p-4">
			<figcaption className="sr-only">Slack and Teams preview</figcaption>
			<span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-foreground">
				<SparklesIcon className="size-4" />
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<div className="flex items-baseline gap-2">
					<span className="text-sm font-semibold">Agentic UI</span>
					<span className="rounded bg-accent px-1 text-[10px] font-medium text-muted-foreground">
						APP
					</span>
					<span className="text-xs text-text-dim">12:00 PM</span>
				</div>
				<p className="text-sm font-semibold">{sample.subject}</p>
				<p className="text-sm text-text-secondary">{sample.body}</p>
				<div className="grid grid-cols-1 gap-x-4 gap-y-1 border-l-2 border-brand/50 pl-3 text-xs @md:grid-cols-2">
					{sample.facts.map(([label, value]) => (
						<span key={label}>
							<span className="font-semibold">{label}: </span>
							{value}
						</span>
					))}
				</div>
				<div className="flex flex-wrap gap-2 pt-1">
					{sample.canDecideInChat ? (
						<>
							<ChatButton tone="primary">Approve</ChatButton>
							<ChatButton tone="danger">Deny</ChatButton>
						</>
					) : null}
					<ChatButton>
						{sample.canDecideInChat ? "Open" : sample.action}
					</ChatButton>
				</div>
			</div>
		</figure>
	);
}

/** Looks like a chat app's button; it is a picture of one, so not focusable. */
function ChatButton({
	tone = "default",
	children,
}: {
	tone?: "default" | "primary" | "danger";
	children: ReactNode;
}) {
	return (
		<span
			className={cn(
				"rounded-md border px-3 py-1 text-xs font-medium",
				tone === "primary" && "border-success bg-success text-white",
				tone === "danger" && "border-border text-destructive-foreground",
				tone === "default" && "border-border",
			)}
		>
			{children}
		</span>
	);
}
