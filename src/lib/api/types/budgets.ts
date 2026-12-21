import { z } from "zod";

/*
 * AI budgets: how much each part of the organization may spend on AI in a month, who
 * decides it, and how people ask for more.
 *
 * The organization is a tree of budget units. The organization's budget is split between
 * departments; a department's between its teams, if it has any. People spend from the
 * team they work in, or straight from their department while it has no teams, each with
 * a personal limit there.
 *
 * Every provider (Claude, LiteLLM, OpenAI) is a budget of its own: the same tree, people
 * and cycles, with its own amounts. Changes are always made to one provider.
 *
 * Invariants, enforced by the API on every change:
 * - A unit's children never get more than the unit has: the sum of their budgets is at
 *   most the parent's budget. What is left is the parent's "unallocated" headroom, and
 *   raising a child takes from it.
 * - Wherever people hold limits, the sum of the limits is at most the unit's budget too.
 * - A person spends from one place: their team, or their department until it has teams.
 * - Every budget runs in cycles: weekly, monthly, quarterly, yearly, or once between two
 *   dates. The cycle is set where a budget is defined (the organization or a department);
 *   a department's teams and everyone's personal limits follow it, so amounts
 *   inside one budget always share a period. Where cycles meet (the organization and the
 *   budgets under it), amounts are compared per month.
 * - A one-off top-up adds to the current cycle only and ends with it; a raise changes the
 *   budget from now on. Both count against the parent's headroom.
 */

/** Where a unit sits: departments under the organization, teams under a department. */
export const BudgetUnitKindSchema = z.enum([
	"organization",
	"department",
	"team",
]);

/** Who someone is to the budgets, from the image of the spec: admins, and managers of one unit each. */
export const BudgetRoleSchema = z.enum([
	"admin",
	"department-head",
	"department-manager",
	"team-manager",
	"member",
]);

/**
 * How someone manages a department. Its head runs it (splits its budget, sets limits,
 * decides requests) and assigns its managers, other heads and its teams' managers. A
 * department manager does the same with the money but assigns nobody. Every department
 * has at least one head. Teams have managers only.
 */
export const ManagerRoleSchema = z.enum(["manager", "head"]);

export const BudgetPersonSchema = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	/** Job title, shown next to the name when picking people. */
	title: z.string(),
	/** Admins define every budget and decide every request. */
	isAdmin: z.boolean(),
});

/** What the acting user may do in a unit. Worked out by the API: the UI never derives it. */
export const UnitPermissionsSchema = z.object({
	/** Change the unit's own monthly budget (and so take from its parent). */
	canSetBudget: z.boolean(),
	/** Change the budgets of its child units, i.e. split this unit's budget. */
	canSplitBudget: z.boolean(),
	/** Change the personal limits of people in the unit (teams, or departments without teams). */
	canSetMemberLimits: z.boolean(),
	/** Assign and remove the unit's budget managers. */
	canManageManagers: z.boolean(),
	/** Decide requests about the unit or the people in it. */
	canDecideRequests: z.boolean(),
});

/** How often a budget starts over. "one-time" runs once between two dates and then ends. */
export const BudgetCadenceSchema = z.enum([
	"weekly",
	"monthly",
	"quarterly",
	"yearly",
	"one-time",
]);

/** The cycle a budget is in today: what its amounts, pace and forecast are measured over. */
export const BudgetCycleSchema = z.object({
	cadence: BudgetCadenceSchema,
	/** ISO dates, both included. */
	start: z.string(),
	end: z.string(),
	/** Days gone, today included, and days in the cycle: for pace and forecasts. */
	daysGone: z.number(),
	daysTotal: z.number(),
	/** Short name of this cycle: "Dec 2026", "Q4 2026", "2026", "Dec 14 - 20". */
	label: z.string(),
	/** Where the cycle was set, when the budget follows another's (a team its department's). */
	setBy: z.object({ id: z.string(), name: z.string() }).nullable(),
});

/** Spend of one day. */
/**
 * Which AI provider a budget is for. Each has budgets of its own at every level (Claude, a
 * LiteLLM proxy, the OpenAI API): a team can be fine on one and out on another, so limits,
 * spend and requests are always per provider. Managers and membership are not.
 */
export const BudgetProviderSchema = z.enum(["claude", "litellm", "openai"]);

/** One provider's share of an amount that is shown added up. */
export const ProviderAmountSchema = z.object({
	provider: BudgetProviderSchema,
	/** Budget or limit for the current cycle, top-ups included. */
	budget: z.number(),
	spent: z.number(),
});

export const DailySpendSchema = z.object({
	/** ISO date, `2026-12-01`. */
	date: z.string(),
	amount: z.number(),
});

/** Total of a past cycle (or the current one, so far). */
export const CycleSpendSchema = z.object({
	/** The cycle's short name, e.g. "Nov 2026" or "Q3 2026". */
	label: z.string(),
	start: z.string(),
	amount: z.number(),
	/** The budget in that cycle. */
	budget: z.number(),
});

/** Money a unit spent per model in its current cycle. */
export const ModelSpendSchema = z.object({
	/** Models belong to one provider: the legend colours them by it. */
	provider: BudgetProviderSchema,
	model: z.string(),
	amount: z.number(),
});

/** One unit as the acting user sees it. The API only returns units they can see. */
export const BudgetUnitSchema = z.object({
	id: z.string(),
	kind: BudgetUnitKindSchema,
	name: z.string(),
	/** The department of a team; the organization for departments; null for the organization. */
	parentId: z.string().nullable(),
	/** Budget per cycle, in USD. */
	budget: z.number(),
	/** Added to the current cycle only, by one-off top-ups. */
	topUp: z.number(),
	/** Spent in the current cycle so far. */
	spent: z.number(),
	cycle: BudgetCycleSchema,
	/**
	 * Multiplies this unit's amounts into its parent's cycle, where cycles differ: a
	 * quarterly department under a monthly organization counts a third of its budget there. 1
	 * when they match or at the top.
	 */
	toParent: z.number(),
	/** What it gave away: its child units' budgets plus the limits of people directly in it. */
	allocated: z.number(),
	/**
	 * The same budget on each provider shown, in the fixed provider order: one entry for
	 * one provider. What charts and legends split by; amounts above are their sum.
	 */
	byProvider: z.array(ProviderAmountSchema),
	managerIds: z.array(z.string()),
	/** The managers who are department heads: a subset of `managerIds`. */
	headIds: z.array(z.string()),
	memberCount: z.number(),
	permissions: UnitPermissionsSchema,
});

/** A person's limit inside a team, or a department without teams. */
export const AllocationSchema = z.object({
	unitId: z.string(),
	person: BudgetPersonSchema,
	/** Limit per cycle (the unit's), in USD. */
	limit: z.number(),
	topUp: z.number(),
	/** Spent in the current cycle so far. */
	spent: z.number(),
	cycle: BudgetCycleSchema,
	/** Their budget role in this unit, so the table can tag managers. */
	isManager: z.boolean(),
});

/** Everything the detail of a unit shows. */
export const UnitDetailSchema = z.object({
	unit: BudgetUnitSchema,
	/** The unit's ancestors, outermost first, for the breadcrumb. */
	path: z.array(z.object({ id: z.string(), name: z.string() })),
	children: z.array(BudgetUnitSchema),
	/** People who spend from the unit: a team's, or a department's while it has no teams. */
	allocations: z.array(AllocationSchema),
	/** Daily spend in the current cycle so far. */
	daily: z.array(DailySpendSchema),
	/** Past cycles, oldest first, then the current one. Empty before the first ends. */
	history: z.array(CycleSpendSchema),
	/** `daily` and `history` for each provider shown, for charts that split by provider. */
	byProvider: z.array(
		z.object({
			provider: BudgetProviderSchema,
			daily: z.array(DailySpendSchema),
			history: z.array(CycleSpendSchema),
		}),
	),
	byModel: z.array(ModelSpendSchema),
	managers: z.array(BudgetPersonSchema),
});

export const RequestStatusSchema = z.enum([
	"pending",
	"approved",
	"denied",
	"cancelled",
]);

/**
 * Where a request is in its review, as a board shows it. New requests wait in the
 * backlog; a reviewer (anyone who can decide it) picks one up, may ask the requester's
 * line manager to weigh in, and ends it with a decision. Separate from `status`, which is
 * the outcome: everything in "decision" is approved, denied or cancelled.
 */
export const RequestStageSchema = z.enum([
	"backlog",
	"in-review",
	"awaiting-line-manager",
	"decision",
]);

/** The stages a reviewer can move a request to by hand. Decision takes an approve or deny. */
export const MovableStageSchema = RequestStageSchema.exclude(["decision"]);

/** A raise changes the budget from now on; a top-up adds to the current cycle only. */
export const RequestKindSchema = z.enum(["top-up", "raise"]);

/** Whose budget the request is about. */
export const RequestSubjectSchema = z.discriminatedUnion("type", [
	/** A person's limit in a team or group. */
	z.object({
		type: z.literal("person"),
		person: BudgetPersonSchema,
		unitId: z.string(),
	}),
	/** A unit's budget, asked by one of its managers. */
	z.object({ type: z.literal("unit"), unitId: z.string() }),
]);

/** Something that happened to a request, for its timeline. */
export const RequestEventSchema = z.object({
	at: z.string(),
	type: z.enum([
		"created",
		"escalated",
		"reminded",
		"approved",
		"denied",
		"cancelled",
		"commented",
		"moved",
		"weighed-in",
	]),
	/** Who did it. Null when the system did (escalations and reminders). */
	actor: BudgetPersonSchema.nullable(),
	text: z.string(),
});

/** One level a decision touches, bottom up: the limit raised and the headroom it uses. */
export const ImpactStepSchema = z.object({
	unitId: z.string(),
	unitName: z.string(),
	/** Headroom left at this level before the change. */
	headroom: z.number(),
	/** How much this level must grow to fit the amount. 0 when its headroom is enough. */
	raiseBy: z.number(),
	/** Whether the acting user can make that raise. */
	canRaise: z.boolean(),
});

export const BudgetRequestSchema = z.object({
	id: z.string(),
	requester: BudgetPersonSchema,
	subject: RequestSubjectSchema,
	/** Name of the unit the subject spends from, or of the unit itself. */
	unitName: z.string(),
	/** Whether the subject is a person in a unit, or which kind of unit it is. */
	level: z.enum(["person", "department", "team", "organization"]),
	/** Which provider's budget it asks more of. */
	provider: BudgetProviderSchema,
	kind: RequestKindSchema,
	amount: z.number(),
	reason: z.string(),
	status: RequestStatusSchema,
	stage: RequestStageSchema,
	/**
	 * Who the subject reports to: asked to weigh in before a decision. A reporting line,
	 * not a budget role: they vouch for the need, the budget managers decide.
	 */
	lineManager: BudgetPersonSchema.nullable(),
	/** What the line manager said, once they weighed in. */
	lineManagerView: z
		.object({ supports: z.boolean(), note: z.string().nullable() })
		.nullable(),
	/** What was granted. Can be less than asked. Null until approved. */
	approvedAmount: z.number().nullable(),
	createdAt: z.string(),
	decidedAt: z.string().nullable(),
	decidedBy: BudgetPersonSchema.nullable(),
	decisionNote: z.string().nullable(),
	/** Who can decide now: the nearest managers, plus the next level once escalated. */
	approvers: z.array(BudgetPersonSchema),
	/** Pending past the escalation delay: the level above was told. */
	isEscalated: z.boolean(),
	/** When it escalates if still pending. Null once escalated or decided. */
	escalatesAt: z.string().nullable(),
	/** The subject's limit and spend in its current cycle, so it can be judged at a glance. */
	current: z.object({ limit: z.number(), spent: z.number() }),
	/** The subject's budget cycle today. */
	cycle: BudgetCycleSchema,
	/**
	 * When what it asks for applies, worked out from when it was asked: a top-up is for
	 * the cycle it was asked in, a raise is from that day on.
	 */
	appliesTo: z.object({
		/** "Dec 2026 only" or "From Dec 7, 2026". */
		label: z.string(),
		/** ISO dates. `until` is null for a raise: it doesn't end. */
		from: z.string(),
		until: z.string().nullable(),
	}),
	/** The subject's daily spend in its current cycle. */
	daily: z.array(DailySpendSchema),
	events: z.array(RequestEventSchema),
	/** Whether the acting user can decide it. */
	canDecide: z.boolean(),
	/** Whether the acting user can move it between the review stages. */
	canMove: z.boolean(),
	/** Whether the acting user is the line manager it waits on. */
	canWeighIn: z.boolean(),
	/** Whether the acting user asked it and can still cancel it. */
	canCancel: z.boolean(),
	/**
	 * What approving the full amount touches, bottom up. A level without headroom must
	 * grow, which only someone allowed to set that level's budget can do.
	 */
	impact: z.array(ImpactStepSchema),
	/** The most the acting user can grant without going over a level they can't raise. */
	maxGrantable: z.number(),
});

/** Where a new request can be filed: a limit the acting user spends from, or a unit they manage. */
export const RequestTargetSchema = z.object({
	subject: z.discriminatedUnion("type", [
		z.object({ type: z.literal("person"), unitId: z.string() }),
		z.object({ type: z.literal("unit"), unitId: z.string() }),
	]),
	label: z.string(),
	limit: z.number(),
	spent: z.number(),
	cycle: BudgetCycleSchema,
	/** Who will get it, by name: the user should know who they are asking. */
	approverNames: z.array(z.string()),
});

export const NewRequestSchema = z.object({
	targetIndex: z.number().int().min(0),
	provider: BudgetProviderSchema,
	kind: RequestKindSchema,
	amount: z
		.number({ error: "Enter an amount." })
		.positive("Enter an amount above $0.")
		.max(100_000, "Ask for at most $100,000 at a time."),
	reason: z
		.string()
		.trim()
		.min(10, "Say in a sentence what it is for (10 characters or more).")
		.max(500, "Keep it under 500 characters."),
});

/** Events a person can be notified of. */
export const NotificationEventSchema = z.enum([
	"request-created",
	"request-decided",
	"request-escalated",
	"request-moved",
	"weigh-in-asked",
	"threshold-reached",
	"budget-changed",
	"role-changed",
	"weekly-digest",
]);

export const NotificationChannelSchema = z.enum([
	"in-app",
	"email",
	"slack",
	"teams",
]);

export const NotificationSchema = z.object({
	id: z.string(),
	event: NotificationEventSchema,
	title: z.string(),
	body: z.string(),
	createdAt: z.string(),
	isRead: z.boolean(),
	/** Where clicking it goes. */
	link: z.discriminatedUnion("to", [
		z.object({ to: z.literal("request"), requestId: z.string() }),
		z.object({ to: z.literal("unit"), unitId: z.string() }),
		z.object({ to: z.literal("mine") }),
	]),
	/** Channels it went out on besides the app, for "also sent by email". */
	deliveredTo: z.array(NotificationChannelSchema),
});

export const ChannelConnectionSchema = z.object({
	channel: NotificationChannelSchema,
	isConnected: z.boolean(),
	/** e.g. the email address or "#ai-budgets in Acme". */
	destination: z.string(),
});

/** On which channels the acting user gets each event. */
export const NotificationPreferencesSchema = z.object({
	matrix: z.record(
		NotificationEventSchema,
		z.record(NotificationChannelSchema, z.boolean()),
	),
	channels: z.array(ChannelConnectionSchema),
	/** Non-urgent email and chat waits until quiet hours end. Approvals that would escalate don't. */
	quietHours: z.object({
		isEnabled: z.boolean(),
		/** 0-23, local time. */
		from: z.number().int().min(0).max(23),
		to: z.number().int().min(0).max(23),
	}),
	/** Day of the weekly digest, 1 = Monday. */
	digestDay: z.number().int().min(1).max(7),
	/** The events that concern the user (approvals only reach managers). Others are hidden. */
	relevantEvents: z.array(NotificationEventSchema),
	/** Combinations that can't be turned off: an approver must always see what waits on them. */
	required: z.array(
		z.object({
			event: NotificationEventSchema,
			channel: NotificationChannelSchema,
		}),
	),
});

/** Organization-wide rules. Admins change them; everyone can read them. */
export const BudgetPolicySchema = z.object({
	/** Hours a request waits before the level above is told. */
	escalateAfterHours: z.number().int().min(1).max(168),
	/** Hours between reminders to approvers while a request waits. 0 = never. */
	remindEveryHours: z.number().int().min(0).max(168),
	/** Tell people when they reach these percentages of their own limit. */
	personalThresholds: z.array(z.number().int().min(1).max(100)),
	canEdit: z.boolean(),
});

/** Who is using budgets, and what they may do outside any one unit. */
export const BudgetSessionSchema = z.object({
	user: BudgetPersonSchema,
	/** The strongest role they have, for the header. */
	role: BudgetRoleSchema,
	/** Whether they manage anything: the admin pages are for them. */
	managesAnything: z.boolean(),
	/** Requests they can decide right now. */
	pendingToDecide: z.number(),
	/** Mock only: the people the "View as" switcher offers, with the role each shows. */
	personas: z.array(
		z.object({ person: BudgetPersonSchema, role: BudgetRoleSchema }),
	),
	/** The API's clock, ISO date-time. Fixed in the mock. */
	now: z.string(),
	/** Today, ISO date, in the organization's time zone. */
	today: z.string(),
	/** "December 2026". */
	monthLabel: z.string(),
	/** Days of the calendar month gone, today included, and days in it. */
	dayOfMonth: z.number(),
	daysInMonth: z.number(),
});

/** Someone who can be made a budget manager, with what they manage already. */
export const DirectoryEntrySchema = z.object({
	person: BudgetPersonSchema,
	/** The team their usage is charged to. */
	teamName: z.string(),
	managedUnitIds: z.array(z.string()),
});

/** A limit the acting user spends from, with its daily spend this cycle. */
export const MyAllocationSchema = AllocationSchema.extend({
	unitName: z.string(),
	unitKind: BudgetUnitKindSchema,
	daily: z.array(DailySpendSchema),
	/** The limit on each provider shown, like `BudgetUnit.byProvider`. */
	byProvider: z.array(ProviderAmountSchema),
	/** Who decides their requests here, by name. */
	approverNames: z.array(z.string()),
});

export type BudgetUnitKind = z.infer<typeof BudgetUnitKindSchema>;
export type BudgetRole = z.infer<typeof BudgetRoleSchema>;
export type ManagerRole = z.infer<typeof ManagerRoleSchema>;
export type BudgetPerson = z.infer<typeof BudgetPersonSchema>;
export type UnitPermissions = z.infer<typeof UnitPermissionsSchema>;
export type DailySpend = z.infer<typeof DailySpendSchema>;
export type BudgetCadence = z.infer<typeof BudgetCadenceSchema>;
export type BudgetCycle = z.infer<typeof BudgetCycleSchema>;
export type CycleSpend = z.infer<typeof CycleSpendSchema>;
export type ModelSpend = z.infer<typeof ModelSpendSchema>;
export type BudgetUnit = z.infer<typeof BudgetUnitSchema>;
export type Allocation = z.infer<typeof AllocationSchema>;
export type UnitDetail = z.infer<typeof UnitDetailSchema>;
export type RequestStatus = z.infer<typeof RequestStatusSchema>;
export type RequestStage = z.infer<typeof RequestStageSchema>;
export type MovableStage = z.infer<typeof MovableStageSchema>;
export type RequestKind = z.infer<typeof RequestKindSchema>;
export type RequestSubject = z.infer<typeof RequestSubjectSchema>;
export type RequestEvent = z.infer<typeof RequestEventSchema>;
export type ImpactStep = z.infer<typeof ImpactStepSchema>;
export type BudgetRequest = z.infer<typeof BudgetRequestSchema>;
export type RequestTarget = z.infer<typeof RequestTargetSchema>;
export type NewRequest = z.infer<typeof NewRequestSchema>;
export type BudgetProvider = z.infer<typeof BudgetProviderSchema>;

/** A budget and its spend this cycle on one provider, for comparing providers. */
export type ProviderTotal = {
	provider: BudgetProvider;
	/** This cycle's budget or limit, top-ups included. */
	limit: number;
	spent: number;
};
/** One person's spend in one team or department, day by day this year. */
export const UsageRowSchema = z.object({
	person: BudgetPersonSchema,
	unitId: z.string(),
	unitName: z.string(),
	/** The unit and every unit above it, so filtering by a department finds its teams' people. */
	path: z.array(z.string()),
	/** Limit per cycle, top-ups included. */
	limit: z.number(),
	cycle: BudgetCycleSchema,
	/** From January 1 to today, so any period can be picked. */
	daily: z.array(DailySpendSchema),
});

/**
 * One person's limit on one provider, for the By user table: where it sits (department,
 * and team if there is one), how far into it they are, and whether they asked for more.
 */
export const PersonBudgetSchema = z.object({
	provider: BudgetProviderSchema,
	person: BudgetPersonSchema,
	unitId: z.string(),
	department: z.object({ id: z.string(), name: z.string() }),
	/** Null for someone directly in their department. */
	team: z.object({ id: z.string(), name: z.string() }).nullable(),
	/** Limit this cycle, top-ups included. */
	limit: z.number(),
	topUp: z.number(),
	spent: z.number(),
	cycle: BudgetCycleSchema,
	/** Manages the unit they spend from (or heads/manages its department). */
	isManager: z.boolean(),
	/** Their requests on this provider that aren't decided yet. */
	openRequests: z.number(),
});

/** What can be decided or changed about budgets, as the audit log names it. */
export const AuditActionSchema = z.enum([
	"request-approved",
	"request-denied",
	"budget-set",
	"budget-split",
	"limits-set",
	"cycle-set",
	"manager-added",
	"manager-removed",
]);

/**
 * One decision, as it happened: who, when, on which budget, and what changed. Entries are
 * never edited or removed, so the log can be trusted after the fact.
 */
export const AuditEntrySchema = z.object({
	id: z.string(),
	at: z.string(),
	actor: BudgetPersonSchema,
	action: AuditActionSchema,
	/** Null for what every provider shares, like who manages a unit. */
	provider: BudgetProviderSchema.nullable(),
	unitId: z.string(),
	unitName: z.string(),
	/** Who or what it was about, e.g. "Isabela Rocha's limit in Talent" or "Platform". */
	subject: z.string(),
	/** What changed, in a short sentence, e.g. "$270 -> $570 a month". */
	change: z.string(),
	/** Requests only: what was asked, and what was granted (0 when denied). */
	asked: z.number().nullable(),
	granted: z.number().nullable(),
	note: z.string().nullable(),
	requestId: z.string().nullable(),
});

export type UsageRow = z.infer<typeof UsageRowSchema>;
export type PersonBudget = z.infer<typeof PersonBudgetSchema>;
export type ProviderAmount = z.infer<typeof ProviderAmountSchema>;
export type AuditAction = z.infer<typeof AuditActionSchema>;
export type AuditEntry = z.infer<typeof AuditEntrySchema>;
export type NotificationEvent = z.infer<typeof NotificationEventSchema>;
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;
export type Notification = z.infer<typeof NotificationSchema>;
export type ChannelConnection = z.infer<typeof ChannelConnectionSchema>;
export type NotificationPreferences = z.infer<
	typeof NotificationPreferencesSchema
>;
export type BudgetPolicy = z.infer<typeof BudgetPolicySchema>;
export type BudgetSession = z.infer<typeof BudgetSessionSchema>;
export type DirectoryEntry = z.infer<typeof DirectoryEntrySchema>;
export type MyAllocation = z.infer<typeof MyAllocationSchema>;
