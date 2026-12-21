import {
	ArrowUpCircleIcon,
	BellIcon,
	CalendarDaysIcon,
	CircleCheckIcon,
	GaugeIcon,
	HashIcon,
	InboxIcon,
	KanbanIcon,
	type LucideIcon,
	MailIcon,
	MessagesSquareIcon,
	SlidersHorizontalIcon,
	UserCogIcon,
	UserRoundSearchIcon,
} from "lucide-react";
import type {
	NotificationChannel,
	NotificationEvent,
} from "@/lib/api/types/budgets";

export const EVENTS: Record<
	NotificationEvent,
	{ label: string; when: string; icon: LucideIcon }
> = {
	"request-created": {
		label: "New request",
		when: "Someone asks for more budget and you decide it.",
		icon: InboxIcon,
	},
	"request-escalated": {
		label: "Escalated request",
		when: "A request waited too long a level below and now reaches you too.",
		icon: ArrowUpCircleIcon,
	},
	"request-moved": {
		label: "Request moved",
		when: "A request you made is picked up, or sent to your line manager.",
		icon: KanbanIcon,
	},
	"weigh-in-asked": {
		label: "Your view asked",
		when: "Reviewers ask you, as someone's line manager, to weigh in on their request.",
		icon: UserRoundSearchIcon,
	},
	"request-decided": {
		label: "Request decided",
		when: "A request you made is approved or denied, or someone comments on it.",
		icon: CircleCheckIcon,
	},
	"threshold-reached": {
		label: "Alert threshold",
		when: "A budget you manage, or your own limit, passes an alert threshold or is forecast over.",
		icon: GaugeIcon,
	},
	"budget-changed": {
		label: "Budget changed",
		when: "Your limit, or a budget you manage, is raised or lowered.",
		icon: SlidersHorizontalIcon,
	},
	"role-changed": {
		label: "Role changed",
		when: "You are made a budget manager, or stop being one.",
		icon: UserCogIcon,
	},
	"weekly-digest": {
		label: "Weekly digest",
		when: "Once a week: spend, forecasts and open requests of what you manage.",
		icon: CalendarDaysIcon,
	},
};

/** Matrix and card order. */
export const EVENT_ORDER: NotificationEvent[] = [
	"request-created",
	"request-escalated",
	"weigh-in-asked",
	"request-moved",
	"request-decided",
	"threshold-reached",
	"budget-changed",
	"role-changed",
	"weekly-digest",
];

export const CHANNELS: Record<
	NotificationChannel,
	{ label: string; short: string; icon: LucideIcon; description: string }
> = {
	"in-app": {
		label: "In the app",
		short: "App",
		icon: BellIcon,
		description: "The bell in the activity bar.",
	},
	email: {
		label: "Email",
		short: "Email",
		icon: MailIcon,
		description: "Sent from budgets@company.com.",
	},
	slack: {
		label: "Slack",
		short: "Slack",
		icon: HashIcon,
		description: "A direct message from the Agentic UI app.",
	},
	teams: {
		label: "Microsoft Teams",
		short: "Teams",
		icon: MessagesSquareIcon,
		description: "A chat message from the Agentic UI bot.",
	},
};

export const CHANNEL_ORDER: NotificationChannel[] = [
	"in-app",
	"email",
	"slack",
	"teams",
];

export const WEEKDAYS = [
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
	"Sunday",
];

/** 0-23 -> "8 PM". */
export function formatHour(hour: number): string {
	const suffix = hour < 12 ? "AM" : "PM";
	const twelve = hour % 12 === 0 ? 12 : hour % 12;
	return `${twelve} ${suffix}`;
}
