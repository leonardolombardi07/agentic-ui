import { ORGANIZATION_NAME, USERS } from "@/lib/api/knowledge-base/mock-data";
import type {
	BudgetCadence,
	BudgetPerson,
	BudgetProvider,
	BudgetUnitKind,
	LimitPolicy,
	ManagerRole,
	NotificationChannel,
	NotificationEvent,
	RequestKind,
	RequestStage,
	RequestStatus,
} from "@/lib/api/types/budgets";

/*
 * Mock data until the real API exists. The organization is the Knowledge Base's (same
 * people, departments, teams and groups), plus the rest of each team, who only show up
 * here. Everything is static: spend comes from a seeded generator and "now" is fixed, so
 * the server and the browser render the same numbers.
 */

/** The mock's "now": Friday, December 18, 2026, noon UTC. Day 18 of a 31-day month. */
export const MOCK_NOW = "2026-12-18T12:00:00.000Z";
export const MONTH = "2026-12";
export const DAYS_IN_MONTH = 31;
export const DAY_OF_MONTH = 18;
export const TODAY = "2026-12-18";
/** The first day the mock has spend for: enough for last year's cycles to compare with. */
export const SPEND_FROM = "2025-01-01";

export const ORGANIZATION_UNIT_ID = "org-acme";

/** Seeded PRNG (mulberry32): the same sequence everywhere. */
function random(seed: number) {
	let state = seed >>> 0;
	return function next() {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function hash(text: string): number {
	let h = 2166136261;
	for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
	return h >>> 0;
}

function person(
	id: string,
	name: string,
	title: string,
	isAdmin = false,
): BudgetPerson {
	return {
		id,
		name,
		email: `${name.split(" ")[0].toLowerCase()}@company.com`,
		title,
		isAdmin,
	};
}

/** The Knowledge Base's people first (they are the "View as" personas), then everyone else. */
export const PEOPLE: BudgetPerson[] = [
	...USERS.map((user) =>
		person(user.id, user.name, user.title, user.isSuperadmin),
	),
	person("u-tiago", "Tiago Nunes", "Site reliability engineer"),
	person("u-lucas", "Lucas Prado", "Backend engineer"),
	person("u-beatriz", "Beatriz Lima", "Frontend engineer"),
	person("u-felipe", "Felipe Rocha", "Platform engineer"),
	person("u-gabriel", "Gabriel Torres", "Machine learning engineer"),
	person("u-julia", "Julia Martins", "Data science lead"),
	person("u-pedro", "Pedro Alves", "Analytics engineer"),
	person("u-sofia", "Sofia Carvalho", "Data scientist"),
	person("u-camila", "Camila Reis", "Treasury analyst"),
	person("u-rodrigo", "Rodrigo Pires", "Treasury manager"),
	person("u-vitor", "Vitor Gomes", "Corporate development"),
	person("u-larissa", "Larissa Freitas", "Talent lead"),
	person("u-mateus", "Mateus Costa", "Recruiter"),
	person("u-isabela", "Isabela Rocha", "Recruiter"),
];

/**
 * The ones "View as" offers: exactly one of each role, each the one whose view shows the
 * most. Marina runs Engineering, decides for Data Science (no team manager) and asks for
 * money herself; Rafael has a request to decide and one of his own waiting above him;
 * Helena decides for the board; Julia is a member who is also a line manager, so she
 * weighs in on her report's request and has her own history; Carla heads Finance, so she
 * runs its money but assigns no managers.
 */
export const PERSONA_IDS = [
	"u-leonardo",
	"u-marina",
	"u-rafael",
	"u-helena",
	"u-julia",
	"u-carla",
];

/**
 * Who each person reports to: the org chart's reporting lines, apart from budget roles.
 * Data Science's lead, Julia, is a line manager without a budget role; Treasury's
 * manager, Rodrigo, too. Helena, the CEO, reports to no one.
 */
export const LINE_MANAGERS: Record<string, string> = {
	"u-leonardo": "u-helena",
	"u-marina": "u-helena",
	"u-carla": "u-helena",
	"u-diego": "u-helena",
	"u-rafael": "u-marina",
	"u-tiago": "u-rafael",
	"u-lucas": "u-rafael",
	"u-beatriz": "u-rafael",
	"u-felipe": "u-rafael",
	"u-julia": "u-marina",
	"u-ana": "u-julia",
	"u-gabriel": "u-julia",
	"u-pedro": "u-julia",
	"u-sofia": "u-julia",
	"u-rodrigo": "u-carla",
	"u-bruno": "u-rodrigo",
	"u-camila": "u-rodrigo",
	"u-vitor": "u-carla",
	"u-larissa": "u-diego",
	"u-mateus": "u-larissa",
	"u-isabela": "u-larissa",
};

export type StoredManager = {
	unitId: string;
	userId: string;
	role: ManagerRole;
};

export type StoredUnit = {
	id: string;
	kind: BudgetUnitKind;
	name: string;
	parentId: string | null;
	/** Per cycle. */
	budget: number;
	topUp: number;
	policy: LimitPolicy;
	alertThresholds: number[];
	/** Only where a budget is defined (organization, departments, groups); teams follow. */
	cadence: BudgetCadence;
	/** One-time budgets only: the dates it runs between. */
	fixedPeriod: { start: string; end: string } | null;
};

function unit(
	id: string,
	kind: BudgetUnitKind,
	name: string,
	parentId: string | null,
	budget: number,
	options: {
		policy?: LimitPolicy;
		cadence?: BudgetCadence;
		fixedPeriod?: { start: string; end: string };
	} = {},
): StoredUnit {
	return {
		id,
		kind,
		name,
		parentId,
		budget,
		topUp: 0,
		policy: options.policy ?? "allow-overage",
		alertThresholds: [50, 80, 100],
		cadence: options.cadence ?? "monthly",
		fixedPeriod: options.fixedPeriod ?? null,
	};
}

const ORG = ORGANIZATION_UNIT_ID;

/**
 * Same ids as the Knowledge Base spaces, so both screens point at the same things. Each
 * cadence shows up once: People plans by the year, the board by the quarter, and the
 * launch taskforce has one budget for its three months. Per month they come to what the
 * organization's monthly budget covers ($32k + $9k + $6k + $5k + $3k of $60k).
 */
export const UNITS: StoredUnit[] = [
	unit(ORG, "organization", ORGANIZATION_NAME, null, 60_000),
	unit("sp-eng", "department", "Engineering", ORG, 32_000),
	unit("sp-eng-platform", "team", "Platform", "sp-eng", 14_000),
	unit("sp-eng-data", "team", "Data Science", "sp-eng", 15_000),
	unit("sp-fin", "department", "Finance", ORG, 9_000),
	unit("sp-fin-treasury", "team", "Treasury", "sp-fin", 4_000, {
		policy: "block",
	}),
	unit("sp-fin-mna", "team", "M&A", "sp-fin", 3_500, { policy: "block" }),
	unit("sp-people", "department", "People", ORG, 72_000, {
		cadence: "yearly",
	}),
	unit("sp-people-talent", "team", "Talent", "sp-people", 54_000),
	unit("sp-group-launch", "group", "Q4 Launch Taskforce", ORG, 15_000, {
		cadence: "one-time",
		fixedPeriod: { start: "2026-10-01", end: "2026-12-31" },
	}),
	unit("sp-group-board", "group", "Executive Board", ORG, 9_000, {
		cadence: "quarterly",
	}),
];

/** A person's limit in a team or group, and how fast they spend it (share of the limit per month). */
export type StoredAllocation = {
	unitId: string;
	userId: string;
	limit: number;
	topUp: number;
	/** Mock only: the pace that generates their spend. 1 = exactly the limit by month end. */
	pace: number;
};

function allocation(
	unitId: string,
	userId: string,
	limit: number,
	pace: number,
): StoredAllocation {
	return { unitId, userId, limit, topUp: 0, pace };
}

export const ALLOCATIONS: StoredAllocation[] = [
	allocation("sp-eng-platform", "u-rafael", 2_000, 0.8),
	allocation("sp-eng-platform", "u-marina", 1_500, 0.6),
	allocation("sp-eng-platform", "u-leonardo", 2_500, 0.7),
	allocation("sp-eng-platform", "u-tiago", 1_800, 1.35),
	allocation("sp-eng-platform", "u-lucas", 1_800, 0.9),
	allocation("sp-eng-platform", "u-beatriz", 2_000, 0.75),
	allocation("sp-eng-platform", "u-felipe", 1_500, 1.05),

	// No team manager: requests from here go to the head of Engineering.
	allocation("sp-eng-data", "u-ana", 3_000, 1.55),
	allocation("sp-eng-data", "u-gabriel", 2_800, 1.3),
	allocation("sp-eng-data", "u-julia", 2_600, 1.15),
	allocation("sp-eng-data", "u-pedro", 2_500, 0.95),
	allocation("sp-eng-data", "u-sofia", 2_400, 1.2),

	allocation("sp-fin-treasury", "u-bruno", 1_000, 0.45),
	allocation("sp-fin-treasury", "u-camila", 1_000, 0.6),
	allocation("sp-fin-treasury", "u-rodrigo", 1_200, 0.55),

	allocation("sp-fin-mna", "u-carla", 1_000, 0.7),
	allocation("sp-fin-mna", "u-helena", 1_000, 0.5),
	allocation("sp-fin-mna", "u-vitor", 1_200, 1.1),

	// Yearly, like People's budget.
	allocation("sp-people-talent", "u-diego", 10_800, 0.6),
	allocation("sp-people-talent", "u-larissa", 12_000, 0.85),
	allocation("sp-people-talent", "u-mateus", 10_800, 0.9),
	allocation("sp-people-talent", "u-isabela", 10_800, 1.1),

	// For the taskforce's three months.
	allocation("sp-group-launch", "u-diego", 2_400, 1.0),
	allocation("sp-group-launch", "u-ana", 2_400, 1.2),
	allocation("sp-group-launch", "u-bruno", 2_400, 1.45),
	allocation("sp-group-launch", "u-tiago", 2_400, 1.1),
	allocation("sp-group-launch", "u-larissa", 2_400, 1.3),

	// Per quarter.
	allocation("sp-group-board", "u-helena", 2_100, 0.8),
	allocation("sp-group-board", "u-carla", 1_800, 0.6),
	allocation("sp-group-board", "u-marina", 1_800, 0.5),
	allocation("sp-group-board", "u-diego", 1_800, 0.4),
];

/** Budget managers, one unit each. Admins are not listed: they manage everything. */
/** Departments' managers may be heads instead; any other unit's are plain managers. */
export const MANAGERS: StoredManager[] = [
	{ unitId: "sp-eng", userId: "u-marina", role: "manager" },
	// Carla runs Finance's money, but its teams' managers are the admins' call.
	{ unitId: "sp-fin", userId: "u-carla", role: "head" },
	{ unitId: "sp-people", userId: "u-diego", role: "manager" },
	{ unitId: "sp-eng-platform", userId: "u-rafael", role: "manager" },
	{ unitId: "sp-people-talent", userId: "u-larissa", role: "manager" },
	{ unitId: "sp-group-launch", userId: "u-diego", role: "manager" },
	{ unitId: "sp-group-board", userId: "u-helena", role: "manager" },
];

/**
 * Daily spend of one allocation from `SPEND_FROM` to today, one number a day. The pace is
 * against the limit over its cycle (`cycleDays`); spend grew over the last two years, so
 * earlier days are lighter. Weekdays carry the work, weekends a little, and a seeded
 * wobble keeps it from looking drawn with a ruler. Nothing before `activeFrom`: a one-time
 * budget has no spend before it starts.
 */
export function dailySpend(
	alloc: StoredAllocation,
	provider: BudgetProvider,
	cycleDays: number,
	activeFrom: string,
): number[] {
	// Claude keeps the original seed, so the numbers people already know stay put.
	const salt = provider === "claude" ? "" : `:${provider}`;
	const next = random(hash(`${alloc.unitId}:${alloc.userId}${salt}`));
	const perDay = (alloc.limit * alloc.pace) / cycleDays;
	const start = Date.parse(`${SPEND_FROM}T00:00:00Z`);
	const total =
		Math.round((Date.parse(`${TODAY}T00:00:00Z`) - start) / 86_400_000) + 1;
	const days: number[] = [];
	for (let index = 0; index < total; index++) {
		const date = new Date(start + index * 86_400_000);
		const iso = date.toISOString().slice(0, 10);
		const weekday = date.getUTCDay();
		const isWeekend = weekday === 6 || weekday === 0;
		const wobble = 0.65 + next() * 0.7;
		const growth = 0.6 + 0.4 * (index / (total - 1));
		days.push(
			iso < activeFrom
				? 0
				: perDay * growth * wobble * (isWeekend ? 0.35 : 1.26),
		);
	}
	return days;
}

/** How the budget of a past cycle compared with today's: budgets grew with spend. */
export function pastBudgetShare(daysAgo: number): number {
	return Math.max(0.6, 1 - daysAgo / 1_400);
}

/**
 * Each provider's budgets as a share of the seed numbers above (which are Claude's). Kept
 * as plain shares so every child still fits its parent once rounded down.
 */
export const PROVIDER_SHARES: Record<BudgetProvider, number> = {
	claude: 1,
	litellm: 0.4,
	openai: 0.3,
};

/** The models each provider bills for, and roughly how much of its spend each takes. */
const MODELS: Record<
	BudgetProvider,
	{ model: string; base: number; spread: number }[]
> = {
	claude: [
		{ model: "Claude Opus 5.5", base: 0.4, spread: 0.25 },
		{ model: "Claude Sonnet 5.5", base: 0.25, spread: 0.15 },
		{ model: "Claude Haiku 5.5", base: 0.05, spread: 0.08 },
		{ model: "Knowledge Base search", base: 0.03, spread: 0.05 },
	],
	litellm: [
		{ model: "Llama (self-hosted)", base: 0.35, spread: 0.2 },
		{ model: "Qwen Coder (self-hosted)", base: 0.25, spread: 0.2 },
		{ model: "Mistral Large", base: 0.15, spread: 0.1 },
		{ model: "Embeddings", base: 0.05, spread: 0.05 },
	],
	openai: [
		{ model: "GPT-5", base: 0.45, spread: 0.2 },
		{ model: "GPT-5 mini", base: 0.25, spread: 0.15 },
		{ model: "Embeddings", base: 0.05, spread: 0.05 },
	],
};

/** How a unit's spend splits across its provider's models, seeded per unit. */
export function modelShares(
	unitId: string,
	provider: BudgetProvider,
): { model: string; share: number }[] {
	const salt = provider === "claude" ? "" : `:${provider}`;
	const next = random(hash(`${unitId}:models${salt}`));
	const raw = MODELS[provider].map((entry) => ({
		model: entry.model,
		weight: entry.base + next() * entry.spread,
	}));
	const total = raw.reduce((sum, entry) => sum + entry.weight, 0);
	return raw.map((entry) => ({
		model: entry.model,
		share: entry.weight / total,
	}));
}

export type StoredEvent = {
	at: string;
	type:
		| "created"
		| "escalated"
		| "reminded"
		| "approved"
		| "denied"
		| "cancelled"
		| "commented"
		| "moved"
		| "weighed-in";
	actorId: string | null;
	text: string;
};

export type StoredRequest = {
	id: string;
	requesterId: string;
	subject:
		| { type: "person"; userId: string; unitId: string }
		| { type: "unit"; unitId: string };
	provider: BudgetProvider;
	kind: RequestKind;
	amount: number;
	reason: string;
	status: RequestStatus;
	stage: RequestStage;
	lineManagerView: { supports: boolean; note: string | null } | null;
	approvedAmount: number | null;
	createdAt: string;
	decidedAt: string | null;
	decidedById: string | null;
	decisionNote: string | null;
	events: StoredEvent[];
};

function created(at: string, actorId: string, text: string): StoredEvent {
	return { at, type: "created", actorId, text };
}

export const REQUESTS: StoredRequest[] = [
	{
		id: "req-ana-topup",
		provider: "claude",
		requesterId: "u-ana",
		subject: { type: "person", userId: "u-ana", unitId: "sp-eng-data" },
		kind: "top-up",
		amount: 900,
		reason:
			"The churn model evaluation needs about 40 more hours of long-context runs before the December 23 review. I'm at 95% with two weeks left.",
		status: "pending",
		stage: "awaiting-line-manager",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-17T14:20:00.000Z",
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [
			created("2026-12-17T14:20:00.000Z", "u-ana", "Asked for $900"),
			{
				at: "2026-12-17T16:05:00.000Z",
				type: "moved",
				actorId: "u-marina",
				text: "Moved to In review",
			},
			{
				at: "2026-12-18T09:30:00.000Z",
				type: "moved",
				actorId: "u-marina",
				text: "Asked Julia Martins, Ana's line manager, to weigh in",
			},
		],
	},
	{
		id: "req-tiago-topup",
		provider: "litellm",
		requesterId: "u-tiago",
		subject: { type: "person", userId: "u-tiago", unitId: "sp-eng-platform" },
		kind: "top-up",
		amount: 400,
		reason:
			"Incident follow-ups: the on-call agent ran most of the postmortem analysis this week.",
		status: "pending",
		stage: "in-review",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-16T09:10:00.000Z",
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [
			created("2026-12-16T09:10:00.000Z", "u-tiago", "Asked for $400"),
			{
				at: "2026-12-16T21:10:00.000Z",
				type: "reminded",
				actorId: null,
				text: "Reminded Rafael Souza",
			},
			{
				at: "2026-12-17T09:10:00.000Z",
				type: "escalated",
				actorId: null,
				text: "Waited 24 hours: escalated to Marina Costa",
			},
			{
				at: "2026-12-17T11:40:00.000Z",
				type: "moved",
				actorId: "u-marina",
				text: "Moved to In review",
			},
		],
	},
	{
		id: "req-platform-raise",
		provider: "litellm",
		requesterId: "u-rafael",
		subject: { type: "unit", unitId: "sp-eng-platform" },
		kind: "raise",
		amount: 2_000,
		reason:
			"We are moving the CI review agents to the platform budget in January. They cost about $2,000 a month today, paid from each product team.",
		status: "pending",
		stage: "in-review",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-18T08:30:00.000Z",
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [
			created(
				"2026-12-18T08:30:00.000Z",
				"u-rafael",
				"Asked to raise Platform by $2,000 a month",
			),
			{
				at: "2026-12-18T09:50:00.000Z",
				type: "moved",
				actorId: "u-marina",
				text: "Moved to In review",
			},
		],
	},
	{
		id: "req-eng-raise",
		provider: "claude",
		requesterId: "u-marina",
		subject: { type: "unit", unitId: "sp-eng" },
		kind: "raise",
		amount: 5_000,
		reason:
			"Data Science is forecast to end the month 18% over, and Platform takes over the CI agents in January. Engineering needs $5,000 more a month to cover both without cutting the teams.",
		status: "pending",
		stage: "backlog",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-18T10:05:00.000Z",
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [
			created(
				"2026-12-18T10:05:00.000Z",
				"u-marina",
				"Asked to raise Engineering by $5,000 a month",
			),
		],
	},
	{
		id: "req-isabela-topup",
		provider: "openai",
		requesterId: "u-isabela",
		subject: {
			type: "person",
			userId: "u-isabela",
			unitId: "sp-people-talent",
		},
		kind: "top-up",
		amount: 300,
		reason:
			"Screening the 240 applications for the January engineering cohort with the sourcing agent.",
		status: "pending",
		stage: "backlog",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-18T07:45:00.000Z",
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [
			created("2026-12-18T07:45:00.000Z", "u-isabela", "Asked for $300"),
		],
	},
	{
		id: "req-bruno-launch",
		provider: "claude",
		requesterId: "u-bruno",
		subject: { type: "person", userId: "u-bruno", unitId: "sp-group-launch" },
		kind: "top-up",
		amount: 250,
		reason:
			"Pricing scenarios for the launch: the board asked for three more by Monday.",
		status: "pending",
		stage: "backlog",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-18T09:15:00.000Z",
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [created("2026-12-18T09:15:00.000Z", "u-bruno", "Asked for $250")],
	},
	{
		id: "req-marina-board",
		provider: "claude",
		requesterId: "u-marina",
		subject: { type: "person", userId: "u-marina", unitId: "sp-group-board" },
		kind: "top-up",
		amount: 300,
		reason:
			"Board pack for January: summarising the Q4 engineering reviews and incidents.",
		status: "pending",
		stage: "backlog",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-17T16:20:00.000Z",
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [created("2026-12-17T16:20:00.000Z", "u-marina", "Asked for $300")],
	},
	{
		id: "req-julia-topup",
		provider: "litellm",
		requesterId: "u-julia",
		subject: { type: "person", userId: "u-julia", unitId: "sp-eng-data" },
		kind: "top-up",
		amount: 200,
		reason:
			"Labelling the support tickets for the churn model with an open model.",
		status: "approved",
		stage: "decision",
		lineManagerView: null,
		approvedAmount: 200,
		createdAt: "2026-12-07T09:00:00.000Z",
		decidedAt: "2026-12-07T13:15:00.000Z",
		decidedById: "u-marina",
		decisionNote: "Go ahead. Share the labelled set with Pedro when it's done.",
		events: [
			created("2026-12-07T09:00:00.000Z", "u-julia", "Asked for $200"),
			{
				at: "2026-12-07T13:15:00.000Z",
				type: "approved",
				actorId: "u-marina",
				text: "Approved $200",
			},
		],
	},
	{
		id: "req-gabriel-topup",
		provider: "openai",
		requesterId: "u-gabriel",
		subject: { type: "person", userId: "u-gabriel", unitId: "sp-eng-data" },
		kind: "top-up",
		amount: 500,
		reason: "Re-running the embeddings backfill after the schema change.",
		status: "approved",
		stage: "decision",
		lineManagerView: null,
		approvedAmount: 400,
		createdAt: "2026-12-09T16:00:00.000Z",
		decidedAt: "2026-12-10T08:40:00.000Z",
		decidedById: "u-marina",
		decisionNote:
			"Approved $400: the backfill should fit. Ask again if it doesn't.",
		events: [
			created("2026-12-09T16:00:00.000Z", "u-gabriel", "Asked for $500"),
			{
				at: "2026-12-10T08:40:00.000Z",
				type: "approved",
				actorId: "u-marina",
				text: "Approved $400 of $500",
			},
		],
	},
	{
		id: "req-camila-raise",
		provider: "claude",
		requesterId: "u-camila",
		subject: { type: "person", userId: "u-camila", unitId: "sp-fin-treasury" },
		kind: "raise",
		amount: 1_000,
		reason: "Automating the daily cash position report with an agent.",
		status: "denied",
		stage: "decision",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: "2026-12-11T13:00:00.000Z",
		decidedAt: "2026-12-12T10:20:00.000Z",
		decidedById: "u-carla",
		decisionNote:
			"Let's revisit with the Q1 plan: you are at 35% this month, so the current limit covers a pilot.",
		events: [
			created(
				"2026-12-11T13:00:00.000Z",
				"u-camila",
				"Asked to raise by $1,000",
			),
			{
				at: "2026-12-12T10:20:00.000Z",
				type: "denied",
				actorId: "u-carla",
				text: "Denied",
			},
		],
	},
	{
		id: "req-tiago-november",
		provider: "claude",
		requesterId: "u-tiago",
		subject: { type: "person", userId: "u-tiago", unitId: "sp-eng-platform" },
		kind: "top-up",
		amount: 300,
		reason: "Incident review backlog after the November outage.",
		status: "approved",
		stage: "decision",
		lineManagerView: null,
		approvedAmount: 300,
		createdAt: "2026-11-20T10:00:00.000Z",
		decidedAt: "2026-11-20T15:30:00.000Z",
		decidedById: "u-rafael",
		decisionNote: "For November only. Let's look at the limit in December.",
		events: [
			created("2026-11-20T10:00:00.000Z", "u-tiago", "Asked for $300"),
			{
				at: "2026-11-20T15:30:00.000Z",
				type: "approved",
				actorId: "u-rafael",
				text: "Approved $300",
			},
		],
	},
	{
		id: "req-larissa-launch",
		provider: "claude",
		requesterId: "u-larissa",
		subject: {
			type: "person",
			userId: "u-larissa",
			unitId: "sp-group-launch",
		},
		kind: "top-up",
		amount: 400,
		reason:
			"Candidate outreach for the launch roles, ahead of the hiring push.",
		status: "approved",
		stage: "decision",
		lineManagerView: null,
		approvedAmount: 400,
		createdAt: "2026-10-28T09:00:00.000Z",
		decidedAt: "2026-10-28T11:40:00.000Z",
		decidedById: "u-diego",
		decisionNote: null,
		events: [
			created("2026-10-28T09:00:00.000Z", "u-larissa", "Asked for $400"),
			{
				at: "2026-10-28T11:40:00.000Z",
				type: "approved",
				actorId: "u-diego",
				text: "Approved $400",
			},
		],
	},
	{
		id: "req-vitor-topup",
		provider: "claude",
		requesterId: "u-vitor",
		subject: { type: "person", userId: "u-vitor", unitId: "sp-fin-mna" },
		kind: "top-up",
		amount: 300,
		reason: "Due diligence summaries for the data room that opened Monday.",
		status: "approved",
		stage: "decision",
		lineManagerView: null,
		approvedAmount: 300,
		createdAt: "2026-12-14T11:00:00.000Z",
		decidedAt: "2026-12-14T15:30:00.000Z",
		decidedById: "u-carla",
		decisionNote: null,
		events: [
			created("2026-12-14T11:00:00.000Z", "u-vitor", "Asked for $300"),
			{
				at: "2026-12-14T15:30:00.000Z",
				type: "approved",
				actorId: "u-carla",
				text: "Approved $300",
			},
		],
	},
];

export type StoredNotification = {
	id: string;
	userId: string;
	event: NotificationEvent;
	title: string;
	body: string;
	createdAt: string;
	isRead: boolean;
	link:
		| { to: "request"; requestId: string }
		| { to: "unit"; unitId: string }
		| { to: "mine" };
	deliveredTo: NotificationChannel[];
};

function notification(
	id: string,
	userId: string,
	event: NotificationEvent,
	createdAt: string,
	title: string,
	body: string,
	link: StoredNotification["link"],
	deliveredTo: NotificationChannel[] = ["email"],
	isRead = false,
): StoredNotification {
	return {
		id,
		userId,
		event,
		title,
		body,
		createdAt,
		isRead,
		link,
		deliveredTo,
	};
}

export const NOTIFICATIONS: StoredNotification[] = [
	notification(
		"n-1",
		"u-leonardo",
		"request-created",
		"2026-12-18T10:05:00.000Z",
		"Marina Costa asks to raise Engineering by $5,000 a month",
		"Data Science is forecast to end the month 18% over.",
		{ to: "request", requestId: "req-eng-raise" },
		["email", "slack"],
	),
	notification(
		"n-2",
		"u-leonardo",
		"threshold-reached",
		"2026-12-16T06:00:00.000Z",
		"Data Science is forecast to end 18% over budget",
		"$10,270 of $15,000 spent with 13 days left. At this pace it ends at $17,690.",
		{ to: "unit", unitId: "sp-eng-data" },
		["email"],
		true,
	),
	notification(
		"n-3",
		"u-leonardo",
		"weekly-digest",
		"2026-12-14T08:00:00.000Z",
		"Your weekly budget digest",
		"$19,940 spent so far (33% of $60,000). Data Science is forecast over budget.",
		{ to: "unit", unitId: ORGANIZATION_UNIT_ID },
		["email"],
		true,
	),
	notification(
		"n-4",
		"u-marina",
		"request-created",
		"2026-12-17T14:20:00.000Z",
		"Ana Ribeiro asks for a $900 top-up",
		"Data Science. At 95% of their limit.",
		{ to: "request", requestId: "req-ana-topup" },
		["email", "slack"],
	),
	notification(
		"n-5",
		"u-marina",
		"request-escalated",
		"2026-12-17T09:10:00.000Z",
		"Escalated to you: Tiago Nunes asks for $400",
		"Rafael Souza hasn't decided it in 24 hours.",
		{ to: "request", requestId: "req-tiago-topup" },
		["email", "slack"],
	),
	notification(
		"n-6",
		"u-marina",
		"request-created",
		"2026-12-18T08:30:00.000Z",
		"Rafael Souza asks to raise Platform by $2,000 a month",
		"For the CI review agents moving to Platform in January.",
		{ to: "request", requestId: "req-platform-raise" },
		["email"],
	),
	notification(
		"n-7",
		"u-rafael",
		"request-created",
		"2026-12-16T09:10:00.000Z",
		"Tiago Nunes asks for a $400 top-up",
		"Platform. Incident follow-ups.",
		{ to: "request", requestId: "req-tiago-topup" },
		["email"],
	),
	notification(
		"n-8",
		"u-ana",
		"threshold-reached",
		"2026-12-17T06:00:00.000Z",
		"You've used 80% of your Data Science limit",
		"$2,430 of $3,000, with 14 days left in December.",
		{ to: "mine" },
		["email"],
		true,
	),
	notification(
		"n-9",
		"u-helena",
		"weekly-digest",
		"2026-12-14T08:00:00.000Z",
		"Executive Board: weekly digest",
		"$1,032 spent of $3,000. Nobody is near their limit.",
		{ to: "unit", unitId: "sp-group-board" },
		["email"],
		true,
	),
	notification(
		"n-10",
		"u-carla",
		"request-decided",
		"2026-12-12T10:20:00.000Z",
		"You denied Camila Reis's request",
		"Camila was told why, with your note.",
		{ to: "request", requestId: "req-camila-raise" },
		[],
		true,
	),
	notification(
		"n-11",
		"u-helena",
		"request-created",
		"2026-12-17T16:20:00.000Z",
		"Marina Costa asks for $300 on the Executive Board",
		"Board pack for January: summarising the Q4 engineering reviews and incidents.",
		{ to: "request", requestId: "req-marina-board" },
		["email", "slack"],
	),
	notification(
		"n-12",
		"u-julia",
		"weigh-in-asked",
		"2026-12-17T14:00:00.000Z",
		"Ana Ribeiro asks for $900: your view is wanted",
		"As her line manager, say whether you support it before Marina decides.",
		{ to: "request", requestId: "req-ana-topup" },
		["email"],
	),
	notification(
		"n-13",
		"u-julia",
		"request-decided",
		"2026-12-07T13:15:00.000Z",
		"Marina Costa approved $200",
		"Go ahead. Share the labelled set with Pedro when it's done.",
		{ to: "request", requestId: "req-julia-topup" },
		["email"],
		true,
	),
];
