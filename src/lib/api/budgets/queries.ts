import {
	mutationOptions,
	type QueryClient,
	queryOptions,
} from "@tanstack/react-query";
import type {
	Allocation,
	AuditAction,
	AuditEntry,
	BudgetPerson,
	BudgetPolicy,
	BudgetProvider,
	BudgetRequest,
	BudgetRole,
	BudgetSession,
	BudgetUnit,
	DailySpend,
	DirectoryEntry,
	ImpactStep,
	LimitPolicy,
	MovableStage,
	MyAllocation,
	NewRequest,
	Notification,
	NotificationChannel,
	NotificationEvent,
	NotificationPreferences,
	ProviderTotal,
	RequestTarget,
	UnitDetail,
	UnitPermissions,
	UsageRow,
} from "@/lib/api/types/budgets";
import {
	ALLOCATIONS,
	DAY_OF_MONTH,
	DAYS_IN_MONTH,
	dailySpend,
	LINE_MANAGERS,
	MANAGERS,
	MOCK_NOW,
	MONTH,
	modelShares,
	NOTIFICATIONS,
	PAST_MONTHS,
	PEOPLE,
	PERSONA_IDS,
	PROVIDER_SHARES,
	pastMonth,
	REQUESTS,
	type StoredAllocation,
	type StoredEvent,
	type StoredNotification,
	type StoredRequest,
	type StoredUnit,
	UNITS,
} from "./mock-data";

/*
 * Mock backend until the real API exists. Only the query/mutation options are public.
 *
 * As in the Knowledge Base, authorization lives here: every query returns only what the
 * acting user may see, already carrying what they may do with it, and every mutation
 * checks again. The rules, from the spec:
 *
 * - Admins define every budget, assign every manager and decide every request.
 * - A department manager splits the department's budget between its teams, assigns the
 *   teams' managers, and decides requests from its teams and their people. Not the
 *   department's own budget: that is the admins'.
 * - A team manager sets the personal limits in the team and decides its people's requests.
 * - A group manager sets the personal limits in the group, assigns the group's other
 *   managers, and decides its people's requests.
 *
 * Requests move through a review board (backlog, in review, awaiting line manager,
 * decision). Whoever can decide a request can move it; the requester's line manager, a
 * reporting line rather than a budget role, can only weigh in when asked.
 */

const ROOT_KEY = "budgets";

/**
 * One provider's money: its budgets at every level, people's limits, and spend. The units
 * and people are the same in each (managers and membership are shared); only the amounts
 * differ.
 */
type Ledger = {
	units: StoredUnit[];
	allocations: StoredAllocation[];
	/** Spend is generated once from the seed limits: raising a limit doesn't rewrite the past. */
	spend: Map<string, number[]>;
};

/** Rounded down to $10, so a parent always still covers its children. */
function shareOf(amount: number, share: number): number {
	return Math.floor((amount * share) / 10) * 10;
}

function seedLedger(provider: BudgetProvider): Ledger {
	const share = PROVIDER_SHARES[provider];
	const seeded = ALLOCATIONS.map((a) => ({
		...a,
		limit: shareOf(a.limit, share),
	}));
	return {
		units: UNITS.map((u) => ({ ...u, budget: shareOf(u.budget, share) })),
		allocations: seeded,
		spend: new Map(
			seeded.map((a) => [`${a.unitId}:${a.userId}`, dailySpend(a, provider)]),
		),
	};
}

const PROVIDERS: BudgetProvider[] = ["claude", "litellm", "openai"];

const ledgers: Record<BudgetProvider, Ledger> = {
	claude: seedLedger("claude"),
	litellm: seedLedger("litellm"),
	openai: seedLedger("openai"),
};

/*
 * The ledger the helpers below read. Mock-only plumbing: a query or mutation switches it
 * with `inProvider` for its synchronous part, after its delay, so nothing can interleave.
 * Outside of that it is Claude's, which is fine for what is shared (units, membership).
 */
let ledger: Ledger = ledgers.claude;

function inProvider<T>(provider: BudgetProvider, run: () => T): T {
	const previous = ledger;
	ledger = ledgers[provider];
	try {
		return run();
	} finally {
		ledger = previous;
	}
}

/** For notification texts; the screens have their own labels. */
const PROVIDER_NAMES: Record<BudgetProvider, string> = {
	claude: "Claude",
	litellm: "LiteLLM",
	openai: "OpenAI",
};

let managers = [...MANAGERS];
const requests: StoredRequest[] = REQUESTS.map((r) => ({
	...r,
	events: [...r.events],
}));
let notifications: StoredNotification[] = [...NOTIFICATIONS];

/**
 * Changes to budgets, limits, rules and managers, newest last. Request decisions are not
 * stored here: they are read from the requests' own events, so the two can never disagree.
 */
type StoredAuditEntry = {
	id: string;
	at: string;
	actorId: string;
	action: Exclude<AuditAction, "request-approved" | "request-denied">;
	provider: BudgetProvider | null;
	unitId: string;
	/** Who the change is about, when it is one person: they see it in their log too. */
	aboutUserId: string | null;
	subject: string;
	change: string;
};

const configLog: StoredAuditEntry[] = [
	{
		id: "audit-seed-1",
		at: "2026-12-01T09:00:00.000Z",
		actorId: "u-leonardo",
		action: "budget-split",
		provider: "claude",
		unitId: "sp-eng",
		aboutUserId: null,
		subject: "Engineering",
		change: "$30,000 -> $32,000 a month",
	},
	{
		id: "audit-seed-2",
		at: "2026-12-02T14:10:00.000Z",
		actorId: "u-marina",
		action: "budget-set",
		provider: "claude",
		unitId: "sp-eng-data",
		aboutUserId: null,
		subject: "Data Science",
		change: "$14,000 -> $15,000 a month",
	},
	{
		id: "audit-seed-3",
		at: "2026-12-03T10:25:00.000Z",
		actorId: "u-rafael",
		action: "limits-set",
		provider: "claude",
		unitId: "sp-eng-platform",
		aboutUserId: "u-tiago",
		subject: "Tiago Nunes's limit in Platform",
		change: "$1,500 -> $1,800 a month",
	},
	{
		id: "audit-seed-4",
		at: "2026-12-05T16:45:00.000Z",
		actorId: "u-carla",
		action: "rules-set",
		provider: "claude",
		unitId: "sp-fin-treasury",
		aboutUserId: null,
		subject: "Treasury",
		change: "At the limit: keep working -> stop",
	},
	{
		id: "audit-seed-5",
		at: "2026-12-08T11:00:00.000Z",
		actorId: "u-leonardo",
		action: "manager-added",
		provider: null,
		unitId: "sp-group-board",
		aboutUserId: "u-helena",
		subject: "Executive Board",
		change: "Helena now manages its budget",
	},
	{
		id: "audit-seed-6",
		at: "2026-12-15T09:30:00.000Z",
		actorId: "u-larissa",
		action: "limits-set",
		provider: "litellm",
		unitId: "sp-people-talent",
		aboutUserId: "u-isabela",
		subject: "Isabela Rocha's limit in Talent",
		change: "$300 -> $360 a month",
	},
];

/** Writes a change to the audit log. Called by every mutation that changes money or roles. */
function record(entry: Omit<StoredAuditEntry, "id" | "at">) {
	configLog.push({ ...entry, id: `audit-${configLog.length + 1}`, at: now() });
}

/** "View as": who the mock answers for. In memory only, so a reload is the admin again. */
let actingUserId = PEOPLE[0].id;

let policy: Omit<BudgetPolicy, "canEdit"> = {
	escalateAfterHours: 24,
	remindEveryHours: 12,
	personalThresholds: [80, 100],
};

const NOW_MS = Date.parse(MOCK_NOW);
/** When the mock loaded, so what users do now happens after the seed's fixed "now". */
const LOADED_AT = Date.now();

/**
 * The mock's clock: the seed's fixed "now", moving forward in the browser only, so what
 * the user does lands after the seed. The server always answers the fixed time: the page
 * it renders must match the first render in the browser, whatever the server's uptime.
 */
function now(): string {
	const elapsed = typeof window === "undefined" ? 0 : Date.now() - LOADED_AT;
	return new Date(NOW_MS + elapsed).toISOString();
}

function delay(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

const money = new Intl.NumberFormat("en", {
	style: "currency",
	currency: "USD",
	maximumFractionDigits: 0,
});

function personOf(userId: string): BudgetPerson {
	const found = PEOPLE.find((p) => p.id === userId);
	if (!found) throw new Error("Unknown person.");
	return found;
}

function actingUser(): BudgetPerson {
	return personOf(actingUserId);
}

function unitOf(unitId: string): StoredUnit {
	const found = ledger.units.find((u) => u.id === unitId);
	if (!found) throw new Error("That budget doesn't exist.");
	return found;
}

function parentOf(unit: StoredUnit): StoredUnit | undefined {
	return unit.parentId
		? ledger.units.find((u) => u.id === unit.parentId)
		: undefined;
}

function childrenOf(unitId: string): StoredUnit[] {
	return ledger.units.filter((u) => u.parentId === unitId);
}

function allocationsOf(unitId: string): StoredAllocation[] {
	return ledger.allocations.filter((a) => a.unitId === unitId);
}

function isManagerOf(userId: string, unitId: string): boolean {
	return managers.some((m) => m.userId === userId && m.unitId === unitId);
}

function managersOf(unitId: string): BudgetPerson[] {
	return managers
		.filter((m) => m.unitId === unitId)
		.map((m) => personOf(m.userId));
}

function admins(): BudgetPerson[] {
	return PEOPLE.filter((p) => p.isAdmin);
}

/** This month's budget: the monthly one plus top-ups. */
function effective(item: { budget: number; topUp: number }): number {
	return item.budget + item.topUp;
}

function limitOf(alloc: StoredAllocation): number {
	return alloc.limit + alloc.topUp;
}

function dailyOfAllocation(alloc: StoredAllocation): number[] {
	return (
		ledger.spend.get(`${alloc.unitId}:${alloc.userId}`) ??
		Array.from({ length: DAY_OF_MONTH }, () => 0)
	);
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

/** Daily spend of a unit: its people's for teams and groups, its children's above. */
function dailyOfUnit(unit: StoredUnit): number[] {
	const parts =
		unit.kind === "team" || unit.kind === "group"
			? allocationsOf(unit.id).map(dailyOfAllocation)
			: childrenOf(unit.id).map(dailyOfUnit);
	return Array.from({ length: DAY_OF_MONTH }, (_, day) =>
		sum(parts.map((part) => part[day] ?? 0)),
	);
}

function spentOfUnit(unit: StoredUnit): number {
	return sum(dailyOfUnit(unit));
}

/** What the unit has given away: its children's budgets, or its people's limits. */
function allocatedOf(unit: StoredUnit): number {
	return unit.kind === "team" || unit.kind === "group"
		? sum(allocationsOf(unit.id).map(limitOf))
		: sum(childrenOf(unit.id).map(effective));
}

function headroomOf(unit: StoredUnit): number {
	return effective(unit) - allocatedOf(unit);
}

function toDaily(values: number[]): DailySpend[] {
	return values.map((amount, index) => ({
		date: `${MONTH}-${String(index + 1).padStart(2, "0")}`,
		amount: Math.round(amount * 100) / 100,
	}));
}

/** THE permission rule: what a user may do in a unit. All false means they don't see it. */
function permissionsIn(user: BudgetPerson, unit: StoredUnit): UnitPermissions {
	if (user.isAdmin) {
		return {
			canSetBudget: true,
			canSplitBudget:
				unit.kind === "organization" || unit.kind === "department",
			canSetMemberLimits: unit.kind === "team" || unit.kind === "group",
			// Admins are made in the organization's settings, not here.
			canManageManagers: unit.kind !== "organization",
			canDecideRequests: true,
		};
	}
	const parent = parentOf(unit);
	const managesParent =
		unit.kind === "team" && parent ? isManagerOf(user.id, parent.id) : false;
	const managesUnit = isManagerOf(user.id, unit.id);
	return {
		// A department manager defines its teams' budgets; nobody else below admins sets one.
		canSetBudget: managesParent,
		canSplitBudget: unit.kind === "department" && managesUnit,
		canSetMemberLimits:
			(unit.kind === "team" || unit.kind === "group") &&
			(managesUnit || managesParent),
		// Team managers assign nobody; department managers assign their teams'; groups their own.
		canManageManagers: managesParent || (unit.kind === "group" && managesUnit),
		canDecideRequests:
			unit.kind !== "organization" && (managesUnit || managesParent),
	};
}

function canSee(user: BudgetPerson, unit: StoredUnit): boolean {
	return Object.values(permissionsIn(user, unit)).some(Boolean);
}

function toUnit(unit: StoredUnit, user: BudgetPerson): BudgetUnit {
	return {
		id: unit.id,
		kind: unit.kind,
		name: unit.name,
		parentId: unit.parentId,
		budget: unit.budget,
		topUp: unit.topUp,
		spent: spentOfUnit(unit),
		allocated: allocatedOf(unit),
		policy: unit.policy,
		alertThresholds: [...unit.alertThresholds],
		managerIds: managers
			.filter((m) => m.unitId === unit.id)
			.map((m) => m.userId),
		memberCount:
			unit.kind === "team" || unit.kind === "group"
				? allocationsOf(unit.id).length
				: new Set(
						ledger.allocations
							.filter((a) => isInside(a.unitId, unit.id))
							.map((a) => a.userId),
					).size,
		permissions: permissionsIn(user, unit),
	};
}

/** Whether `unitId` is `ancestorId` or below it. */
function isInside(unitId: string, ancestorId: string): boolean {
	let current: StoredUnit | undefined = unitOf(unitId);
	while (current) {
		if (current.id === ancestorId) return true;
		current = parentOf(current);
	}
	return false;
}

function pathOf(unit: StoredUnit): { id: string; name: string }[] {
	const path: { id: string; name: string }[] = [];
	let current = parentOf(unit);
	while (current) {
		path.unshift({ id: current.id, name: current.name });
		current = parentOf(current);
	}
	return path;
}

function toAllocation(alloc: StoredAllocation): Allocation {
	return {
		unitId: alloc.unitId,
		person: personOf(alloc.userId),
		limit: alloc.limit,
		topUp: alloc.topUp,
		spent: sum(dailyOfAllocation(alloc)),
		isManager: isManagerOf(alloc.userId, alloc.unitId),
	};
}

/** The strongest role, for the header and the "View as" list. */
function roleOf(user: BudgetPerson): BudgetRole {
	if (user.isAdmin) return "admin";
	const kinds = new Set(
		managers
			.filter((m) => m.userId === user.id)
			.map((m) => unitOf(m.unitId).kind),
	);
	if (kinds.has("department")) return "department-manager";
	if (kinds.has("team")) return "team-manager";
	if (kinds.has("group")) return "group-manager";
	return "member";
}

/* ---------- Requests ---------- */

/** The unit a request is charged to: the person's team or group, or the unit itself. */
function subjectUnit(request: StoredRequest): StoredUnit {
	return unitOf(request.subject.unitId);
}

/** Approver levels, nearest first. The requester never decides their own request. */
function approverLevels(request: StoredRequest): BudgetPerson[][] {
	const unit = subjectUnit(request);
	const levels: BudgetPerson[][] = [];
	if (request.subject.type === "person") levels.push(managersOf(unit.id));
	const parent = parentOf(unit);
	if (unit.kind === "team" && parent) levels.push(managersOf(parent.id));
	levels.push(admins());
	return levels
		.map((level) => level.filter((p) => p.id !== request.requesterId))
		.filter((level) => level.length > 0);
}

function escalationTime(request: StoredRequest): number {
	return Date.parse(request.createdAt) + policy.escalateAfterHours * 3_600_000;
}

function isEscalated(request: StoredRequest): boolean {
	return (
		request.status === "pending" &&
		approverLevels(request).length > 1 &&
		Date.parse(now()) >= escalationTime(request)
	);
}

function approversOf(request: StoredRequest): BudgetPerson[] {
	const levels = approverLevels(request);
	const reached = isEscalated(request)
		? levels.slice(0, 2)
		: levels.slice(0, 1);
	return reached.flat();
}

/** Whether the user decides it: one of its approvers, or anyone above them. */
function canDecide(user: BudgetPerson, request: StoredRequest): boolean {
	if (request.status !== "pending" || user.id === request.requesterId) {
		return false;
	}
	if (approversOf(request).some((p) => p.id === user.id)) return true;
	const unit = subjectUnit(request);
	// Asking for a unit's own budget is decided above it, never by its managers.
	const decidedIn = request.subject.type === "unit" ? parentOf(unit) : unit;
	return decidedIn ? permissionsIn(user, decidedIn).canDecideRequests : false;
}

/**
 * The levels approving `amount` touches, bottom up. A person's limit takes from their
 * team or group; a unit's budget from its parent. A level short of headroom must grow by
 * the difference, which takes from the level above, and so on.
 */
function impactOf(
	user: BudgetPerson,
	request: StoredRequest,
	amount: number,
): ImpactStep[] {
	const steps: ImpactStep[] = [];
	const first = subjectUnit(request);
	let level: StoredUnit | undefined =
		request.subject.type === "person" ? first : parentOf(first);
	let needed = amount;
	while (level && needed > 0) {
		const headroom = Math.max(0, headroomOf(level));
		const raiseBy = Math.max(0, needed - headroom);
		steps.push({
			unitId: level.id,
			unitName: level.name,
			headroom,
			raiseBy,
			canRaise: raiseBy === 0 || permissionsIn(user, level).canSetBudget,
		});
		needed = raiseBy;
		level = parentOf(level);
	}
	return steps;
}

/** The most the user can grant, going up only through levels they can raise. */
function maxGrantable(user: BudgetPerson, request: StoredRequest): number {
	const first = subjectUnit(request);
	let level: StoredUnit | undefined =
		request.subject.type === "person" ? first : parentOf(first);
	let total = 0;
	while (level) {
		total += Math.max(0, headroomOf(level));
		if (!permissionsIn(user, level).canSetBudget) break;
		// The organization's budget is the ceiling of ceilings: admins can raise it freely.
		if (!parentOf(level)) return request.amount;
		level = parentOf(level);
	}
	return Math.min(request.amount, Math.floor(total));
}

function currentOf(request: StoredRequest): {
	limit: number;
	spent: number;
	daily: number[];
} {
	if (request.subject.type === "person") {
		const { userId, unitId } = request.subject;
		const alloc = ledger.allocations.find(
			(a) => a.userId === userId && a.unitId === unitId,
		);
		if (!alloc) return { limit: 0, spent: 0, daily: [] };
		const daily = dailyOfAllocation(alloc);
		return { limit: limitOf(alloc), spent: sum(daily), daily };
	}
	const unit = subjectUnit(request);
	const daily = dailyOfUnit(unit);
	return { limit: effective(unit), spent: sum(daily), daily };
}

function toEvent(event: StoredEvent) {
	return {
		at: event.at,
		type: event.type,
		actor: event.actorId ? personOf(event.actorId) : null,
		text: event.text,
	};
}

function toRequest(request: StoredRequest, user: BudgetPerson): BudgetRequest {
	return inProvider(request.provider, () => toRequestIn(request, user));
}

/** `toRequest`, inside the request's own provider. */
function toRequestIn(
	request: StoredRequest,
	user: BudgetPerson,
): BudgetRequest {
	const current = currentOf(request);
	const escalated = isEscalated(request);
	return {
		id: request.id,
		requester: personOf(request.requesterId),
		subject:
			request.subject.type === "person"
				? {
						type: "person",
						person: personOf(request.subject.userId),
						unitId: request.subject.unitId,
					}
				: { type: "unit", unitId: request.subject.unitId },
		unitName: subjectUnit(request).name,
		level:
			request.subject.type === "person" ? "person" : subjectUnit(request).kind,
		provider: request.provider,
		kind: request.kind,
		amount: request.amount,
		reason: request.reason,
		status: request.status,
		stage: request.stage,
		lineManager: lineManagerOf(request),
		lineManagerView: request.lineManagerView,
		approvedAmount: request.approvedAmount,
		createdAt: request.createdAt,
		decidedAt: request.decidedAt,
		decidedBy: request.decidedById ? personOf(request.decidedById) : null,
		decisionNote: request.decisionNote,
		approvers: approversOf(request),
		isEscalated: escalated,
		escalatesAt:
			request.status === "pending" &&
			!escalated &&
			approverLevels(request).length > 1
				? new Date(escalationTime(request)).toISOString()
				: null,
		current: { limit: current.limit, spent: current.spent },
		daily: toDaily(current.daily),
		events: request.events.map(toEvent),
		canDecide: canDecide(user, request),
		canMove: canMove(user, request),
		canWeighIn: canWeighIn(user, request),
		canCancel: request.status === "pending" && request.requesterId === user.id,
		impact: impactOf(user, request, request.amount),
		maxGrantable: canDecide(user, request) ? maxGrantable(user, request) : 0,
	};
}

/** Who the request's subject reports to; for a unit's budget, who its requester reports to. */
function lineManagerOf(request: StoredRequest): BudgetPerson | null {
	const reportId =
		request.subject.type === "person"
			? request.subject.userId
			: request.requesterId;
	const managerId = LINE_MANAGERS[reportId];
	return managerId ? personOf(managerId) : null;
}

/** Reviewers move requests between stages; Decision is reached only by deciding. */
function canMove(user: BudgetPerson, request: StoredRequest): boolean {
	return canDecide(user, request);
}

function canWeighIn(user: BudgetPerson, request: StoredRequest): boolean {
	return (
		request.status === "pending" &&
		request.stage === "awaiting-line-manager" &&
		lineManagerOf(request)?.id === user.id
	);
}

/** What the user should act on: requests they review (unless a line manager has them) and weigh-ins asked of them. */
function isWaitingOn(user: BudgetPerson, request: StoredRequest): boolean {
	if (canWeighIn(user, request)) return true;
	return canDecide(user, request) && request.stage !== "awaiting-line-manager";
}

/**
 * A request is visible to who asked, who it is about, who decides or oversees it, and
 * the line manager of who it is about.
 */
function canSeeRequest(user: BudgetPerson, request: StoredRequest): boolean {
	if (request.requesterId === user.id) return true;
	if (lineManagerOf(request)?.id === user.id) return true;
	if (request.subject.type === "person" && request.subject.userId === user.id) {
		return true;
	}
	if (approversOf(request).some((p) => p.id === user.id)) return true;
	const unit = subjectUnit(request);
	const decidedIn = request.subject.type === "unit" ? parentOf(unit) : unit;
	return decidedIn ? permissionsIn(user, decidedIn).canDecideRequests : false;
}

/* ---------- Notifications ---------- */

const ALL_CHANNELS: NotificationChannel[] = [
	"in-app",
	"email",
	"slack",
	"teams",
];

const REQUIRED: { event: NotificationEvent; channel: NotificationChannel }[] = [
	{ event: "request-created", channel: "in-app" },
	{ event: "request-escalated", channel: "in-app" },
	{ event: "weigh-in-asked", channel: "in-app" },
];

function defaultMatrix(): NotificationPreferences["matrix"] {
	function row(
		inApp: boolean,
		email: boolean,
		slack: boolean,
	): Record<NotificationChannel, boolean> {
		return { "in-app": inApp, email, slack, teams: false };
	}
	return {
		"request-created": row(true, true, true),
		"request-decided": row(true, true, false),
		"request-escalated": row(true, true, true),
		"request-moved": row(true, false, false),
		"weigh-in-asked": row(true, true, true),
		"threshold-reached": row(true, true, false),
		"budget-changed": row(true, false, false),
		"role-changed": row(true, true, false),
		"weekly-digest": row(false, true, false),
	};
}

type StoredPreferences = Omit<
	NotificationPreferences,
	"relevantEvents" | "required"
>;

const preferences = new Map<string, StoredPreferences>();

function preferencesOf(userId: string): StoredPreferences {
	let found = preferences.get(userId);
	if (!found) {
		const person = personOf(userId);
		found = {
			matrix: defaultMatrix(),
			channels: [
				{ channel: "in-app", isConnected: true, destination: "you" },
				{ channel: "email", isConnected: true, destination: person.email },
				{
					channel: "slack",
					isConnected: true,
					destination: `@${person.name.split(" ")[0].toLowerCase()} in Acme`,
				},
				{ channel: "teams", isConnected: false, destination: "" },
			],
			quietHours: { isEnabled: true, from: 20, to: 8 },
			digestDay: 1,
		};
		preferences.set(userId, found);
	}
	return found;
}

function relevantEvents(user: BudgetPerson): NotificationEvent[] {
	const personal: NotificationEvent[] = [
		"request-moved",
		"request-decided",
		"threshold-reached",
		"budget-changed",
		"role-changed",
	];
	const isLineManager = Object.values(LINE_MANAGERS).includes(user.id);
	const asLineManager: NotificationEvent[] = isLineManager
		? ["weigh-in-asked"]
		: [];
	return roleOf(user) === "member"
		? [...asLineManager, ...personal]
		: [
				"request-created",
				"request-escalated",
				...asLineManager,
				...personal,
				"weekly-digest",
			];
}

/**
 * Sends a notification as the real backend would: in the app if the person wants it,
 * and on every other channel they turned on and connected. Here "sending" only records
 * where it went, so the inbox can say "also sent by email".
 */
function notify(
	userIds: string[],
	event: NotificationEvent,
	title: string,
	body: string,
	link: StoredNotification["link"],
) {
	const at = now();
	for (const userId of new Set(userIds)) {
		const prefs = preferencesOf(userId);
		const wants = prefs.matrix[event];
		const deliveredTo = ALL_CHANNELS.filter(
			(channel) =>
				channel !== "in-app" &&
				wants[channel] &&
				prefs.channels.some((c) => c.channel === channel && c.isConnected),
		);
		notifications = [
			{
				id: crypto.randomUUID(),
				userId,
				event,
				title,
				body,
				createdAt: at,
				// Not wanted in the app: kept, but already read, so it never badges.
				isRead: !wants["in-app"],
				link,
				deliveredTo,
			},
			...notifications,
		];
	}
}

/* ---------- Queries ---------- */

/* ---------- Usage and audit ---------- */

/**
 * Each person's spend, per team or group, on one provider. Only where the user manages or
 * oversees: a team manager sees their team, not what its people spend in groups elsewhere.
 */
export function usageQueryOptions(provider: BudgetProvider) {
	return queryOptions({
		queryKey: [ROOT_KEY, "usage", provider],
		queryFn: async (): Promise<UsageRow[]> => {
			await delay(150);
			return inProvider(provider, () => {
				const user = actingUser();
				return ledger.allocations
					.filter((alloc) => canSee(user, unitOf(alloc.unitId)))
					.map((alloc) => {
						const unit = unitOf(alloc.unitId);
						return {
							person: personOf(alloc.userId),
							unitId: unit.id,
							unitName: unit.name,
							// The unit and every unit above it.
							path: [unit.id, ...pathOf(unit).map((above) => above.id)],
							limit: limitOf(alloc),
							daily: toDaily(dailyOfAllocation(alloc)),
						};
					});
			});
		},
	});
}

function requestDecisions(request: StoredRequest): AuditEntry[] {
	const unit = subjectUnit(request);
	const subject =
		request.subject.type === "person"
			? `${personOf(request.subject.userId).name}'s limit in ${unit.name}`
			: `${unit.name}'s budget`;
	const per = request.kind === "raise" ? "a month" : "this month";
	return request.events.flatMap((event) => {
		if (
			(event.type !== "approved" && event.type !== "denied") ||
			!event.actorId
		) {
			return [];
		}
		const granted =
			event.type === "approved"
				? (request.approvedAmount ?? request.amount)
				: 0;
		return [
			{
				id: `${request.id}:${event.at}`,
				at: event.at,
				actor: personOf(event.actorId),
				action:
					event.type === "approved" ? "request-approved" : "request-denied",
				provider: request.provider,
				unitId: unit.id,
				unitName: unit.name,
				subject,
				change:
					event.type === "approved"
						? `+${money.format(granted)} ${per}`
						: "Nothing granted",
				asked: request.amount,
				granted,
				note: request.decisionNote,
				requestId: request.id,
			} satisfies AuditEntry,
		];
	});
}

/**
 * Every decision the user may see, newest first. The same rules as everywhere else:
 * requests they can see, and changes in units they manage or oversee, or about them.
 */
export function auditLogQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "audit"],
		queryFn: async (): Promise<AuditEntry[]> => {
			await delay(150);
			const user = actingUser();
			const decisions = requests
				.filter((request) => canSeeRequest(user, request))
				.flatMap(requestDecisions);
			const changes = configLog
				.filter(
					(entry) =>
						entry.aboutUserId === user.id || canSee(user, unitOf(entry.unitId)),
				)
				.map(
					(entry): AuditEntry => ({
						id: entry.id,
						at: entry.at,
						actor: personOf(entry.actorId),
						action: entry.action,
						provider: entry.provider,
						unitId: entry.unitId,
						unitName: unitOf(entry.unitId).name,
						subject: entry.subject,
						change: entry.change,
						asked: null,
						granted: null,
						note: null,
						requestId: null,
					}),
				);
			return [...decisions, ...changes].sort((a, b) =>
				b.at.localeCompare(a.at),
			);
		},
	});
}

export function budgetSessionQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "session"],
		queryFn: async (): Promise<BudgetSession> => {
			await delay(80);
			const user = actingUser();
			return {
				user,
				role: roleOf(user),
				managesAnything: ledger.units.some((u) => canSee(user, u)),
				pendingToDecide: requests.filter((r) => isWaitingOn(user, r)).length,
				personas: PERSONA_IDS.map((id) => {
					const person = personOf(id);
					return { person, role: roleOf(person) };
				}),
				now: now(),
				monthLabel: "December 2026",
				dayOfMonth: DAY_OF_MONTH,
				daysInMonth: DAYS_IN_MONTH,
			};
		},
	});
}

/** The units the acting user manages in any way, in tree order (parents before children). */
export function budgetUnitsQueryOptions(provider: BudgetProvider) {
	return queryOptions({
		queryKey: [ROOT_KEY, "units", provider],
		queryFn: async (): Promise<BudgetUnit[]> => {
			await delay(120);
			const user = actingUser();
			return inProvider(provider, () =>
				ledger.units.filter((u) => canSee(user, u)).map((u) => toUnit(u, user)),
			);
		},
	});
}

/** One unit's budget and spend on every provider, for comparing them side by side. */
export function unitProvidersQueryOptions(unitId: string) {
	return queryOptions({
		queryKey: [ROOT_KEY, "unit-providers", unitId],
		queryFn: async (): Promise<ProviderTotal[]> => {
			await delay(100);
			const user = actingUser();
			return PROVIDERS.flatMap((provider) =>
				inProvider(provider, () => {
					const unit = ledger.units.find((u) => u.id === unitId);
					if (!unit || !canSee(user, unit)) return [];
					return [
						{ provider, limit: effective(unit), spent: spentOfUnit(unit) },
					];
				}),
			);
		},
	});
}

/** The acting user's own limits added up per provider, across their teams and groups. */
export function myProvidersQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "mine-providers"],
		queryFn: async (): Promise<ProviderTotal[]> => {
			await delay(100);
			const user = actingUser();
			return PROVIDERS.map((provider) =>
				inProvider(provider, () => {
					const own = ledger.allocations.filter((a) => a.userId === user.id);
					return {
						provider,
						limit: sum(own.map(limitOf)),
						spent: sum(own.map((a) => sum(dailyOfAllocation(a)))),
					};
				}),
			);
		},
	});
}

/** A unit with its children, people, spend and managers. Null when the user can't see it. */
export function unitDetailQueryOptions(
	provider: BudgetProvider,
	unitId: string,
) {
	return queryOptions({
		queryKey: [ROOT_KEY, "unit", provider, unitId],
		queryFn: async (): Promise<UnitDetail | null> => {
			await delay(150);
			const user = actingUser();
			return inProvider(provider, () => unitDetail(provider, unitId, user));
		},
	});
}

function unitDetail(
	provider: BudgetProvider,
	unitId: string,
	user: BudgetPerson,
): UnitDetail | null {
	const unit = ledger.units.find((u) => u.id === unitId);
	if (!unit || !canSee(user, unit)) return null;
	const spent = spentOfUnit(unit);
	return {
		unit: toUnit(unit, user),
		path: pathOf(unit),
		children: childrenOf(unit.id).map((child) => toUnit(child, user)),
		allocations: allocationsOf(unit.id).map(toAllocation),
		daily: toDaily(dailyOfUnit(unit)),
		history: PAST_MONTHS.map((month, index) => {
			const { budgetShare, spentShare } = pastMonth(unit.id, index);
			return {
				month,
				budget: Math.round(unit.budget * budgetShare),
				amount: Math.round(unit.budget * spentShare),
			};
		}),
		byModel: modelShares(unit.id, provider).map(({ model, share }) => ({
			model,
			amount: spent * share,
		})),
		managers: managersOf(unit.id),
	};
}

/** Requests the acting user asked, is the subject of, decides or oversees. Newest first. */
export function budgetRequestsQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "requests"],
		queryFn: async (): Promise<BudgetRequest[]> => {
			await delay(150);
			const user = actingUser();
			return requests
				.filter((r) => canSeeRequest(user, r))
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
				.map((r) => toRequest(r, user));
		},
	});
}

/** Where the acting user can ask for more: their own limits, and the budgets of units they manage. */
export function requestTargetsQueryOptions(provider: BudgetProvider) {
	return queryOptions({
		queryKey: [ROOT_KEY, "request-targets", provider],
		queryFn: async (): Promise<RequestTarget[]> => {
			await delay(100);
			return inProvider(provider, requestTargets);
		},
	});
}

function requestTargets(): RequestTarget[] {
	const user = actingUser();
	const own = ledger.allocations
		.filter((a) => a.userId === user.id)
		.map((alloc): RequestTarget => {
			const draft: StoredRequest = draftRequest(user.id, {
				type: "person",
				userId: user.id,
				unitId: alloc.unitId,
			});
			return {
				subject: { type: "person", unitId: alloc.unitId },
				label: `My limit in ${unitOf(alloc.unitId).name}`,
				limit: limitOf(alloc),
				spent: sum(dailyOfAllocation(alloc)),
				approverNames: (approverLevels(draft)[0] ?? []).map((p) => p.name),
			};
		});
	const managed = managers
		.filter((m) => m.userId === user.id)
		.map((m): RequestTarget => {
			const unit = unitOf(m.unitId);
			const draft = draftRequest(user.id, { type: "unit", unitId: unit.id });
			return {
				subject: { type: "unit", unitId: unit.id },
				label: `${unit.name}'s budget`,
				limit: effective(unit),
				spent: spentOfUnit(unit),
				approverNames: (approverLevels(draft)[0] ?? []).map((p) => p.name),
			};
		});
	return [...own, ...managed];
}

function draftRequest(
	requesterId: string,
	subject: StoredRequest["subject"],
): StoredRequest {
	return {
		id: "",
		requesterId,
		subject,
		provider: "claude",
		kind: "top-up",
		amount: 0,
		reason: "",
		status: "pending",
		stage: "backlog",
		lineManagerView: null,
		approvedAmount: null,
		createdAt: now(),
		decidedAt: null,
		decidedById: null,
		decisionNote: null,
		events: [],
	};
}

/** The limits the acting user spends from. Everyone has at least their team's. */
export function myBudgetQueryOptions(provider: BudgetProvider) {
	return queryOptions({
		queryKey: [ROOT_KEY, "mine", provider],
		queryFn: async (): Promise<MyAllocation[]> => {
			await delay(120);
			const user = actingUser();
			return inProvider(provider, () => myAllocations(user));
		},
	});
}

function myAllocations(user: BudgetPerson): MyAllocation[] {
	return ledger.allocations
		.filter((a) => a.userId === user.id)
		.map((alloc) => {
			const unit = unitOf(alloc.unitId);
			const draft = draftRequest(user.id, {
				type: "person",
				userId: user.id,
				unitId: unit.id,
			});
			return {
				...toAllocation(alloc),
				unitName: unit.name,
				unitKind: unit.kind,
				daily: toDaily(dailyOfAllocation(alloc)),
				policy: unit.policy,
				approverNames: (approverLevels(draft)[0] ?? []).map((p) => p.name),
			};
		});
}

/** Everyone who could be made a budget manager. Only for people who assign managers. */
export function budgetDirectoryQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "directory"],
		queryFn: async (): Promise<DirectoryEntry[]> => {
			await delay(120);
			const user = actingUser();
			if (!ledger.units.some((u) => permissionsIn(user, u).canManageManagers))
				return [];
			return PEOPLE.map((person) => {
				const team = ledger.allocations
					.map((a) => unitOf(a.unitId))
					.find(
						(u) =>
							u.kind === "team" &&
							ledger.allocations.some(
								(a) => a.unitId === u.id && a.userId === person.id,
							),
					);
				return {
					person,
					teamName: team?.name ?? "No team",
					managedUnitIds: managers
						.filter((m) => m.userId === person.id)
						.map((m) => m.unitId),
				};
			});
		},
	});
}

export function notificationsQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "notifications"],
		queryFn: async (): Promise<Notification[]> => {
			await delay(80);
			return notifications
				.filter((n) => n.userId === actingUserId)
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
				.map(({ userId: _userId, ...rest }) => rest);
		},
	});
}

export function notificationPreferencesQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "preferences"],
		queryFn: async (): Promise<NotificationPreferences> => {
			await delay(100);
			const user = actingUser();
			const stored = preferencesOf(user.id);
			return {
				...structuredClone(stored),
				relevantEvents: relevantEvents(user),
				required: REQUIRED,
			};
		},
	});
}

export function budgetPolicyQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "policy"],
		queryFn: async (): Promise<BudgetPolicy> => {
			await delay(80);
			return {
				...policy,
				personalThresholds: [...policy.personalThresholds],
				canEdit: actingUser().isAdmin,
			};
		},
	});
}

/* ---------- Mutations ---------- */

function invalidateAll({ client }: { client: QueryClient }) {
	return client.invalidateQueries({ queryKey: [ROOT_KEY] });
}

export function budgetViewAsMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "view-as"],
		mutationFn: async (userId: string) => {
			await delay(150);
			personOf(userId);
			actingUserId = userId;
		},
		onSuccess: (_data, _userId, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

function ensure(condition: boolean, message: string): asserts condition {
	if (!condition) throw new Error(message);
}

/**
 * Sets the monthly budgets of a unit's children in one go: the split the allocation bar
 * edits. Every child must keep at least what it already gave away, and together they
 * can't exceed the parent.
 */
export function splitBudgetMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "split"],
		mutationFn: async (input: {
			/** Whose budget: the same unit has one per provider. */
			provider: BudgetProvider;
			parentId: string;
			budgets: { unitId: string; budget: number }[];
		}) => {
			await delay(250);
			return inProvider(input.provider, () => {
				const user = actingUser();
				const parent = unitOf(input.parentId);
				ensure(
					permissionsIn(user, parent).canSplitBudget,
					`You can't split ${parent.name}'s budget.`,
				);
				const children = childrenOf(parent.id);
				const next = new Map(
					input.budgets.map((b) => [b.unitId, Math.round(b.budget)]),
				);
				for (const child of children) {
					const budget = next.get(child.id);
					if (budget === undefined) continue;
					ensure(budget >= 0, "A budget can't be negative.");
					ensure(
						budget + child.topUp >= allocatedOf(child),
						`${child.name} already gives ${money.format(allocatedOf(child))} to its ${child.kind === "department" ? "teams" : "people"}. Lower those first.`,
					);
				}
				const total = sum(
					children.map(
						(child) => (next.get(child.id) ?? child.budget) + child.topUp,
					),
				);
				ensure(
					total <= effective(parent),
					`That's ${money.format(total - effective(parent))} more than ${parent.name} has.`,
				);
				const changed: StoredUnit[] = [];
				for (const child of children) {
					const budget = next.get(child.id);
					if (budget !== undefined && budget !== child.budget) {
						record({
							actorId: user.id,
							action: "budget-split",
							provider: input.provider,
							unitId: child.id,
							aboutUserId: null,
							subject: child.name,
							change: `${money.format(child.budget)} -> ${money.format(budget)} a month`,
						});
						child.budget = budget;
						changed.push(child);
					}
				}
				for (const child of changed) {
					notify(
						managers.filter((m) => m.unitId === child.id).map((m) => m.userId),
						"budget-changed",
						`${child.name}'s ${PROVIDER_NAMES[input.provider]} budget is now ${money.format(child.budget)} a month`,
						`Changed by ${user.name}.`,
						{ to: "unit", unitId: child.id },
					);
				}
				return changed.length;
			});
		},
		onSuccess: (_count, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Changes a unit's own monthly budget, taking from or giving back to its parent. */
export function setUnitBudgetMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "set-budget"],
		mutationFn: async (input: {
			/** Whose budget: the same unit has one per provider. */
			provider: BudgetProvider;
			unitId: string;
			budget: number;
		}) => {
			await delay(200);
			return inProvider(input.provider, () => {
				const user = actingUser();
				const unit = unitOf(input.unitId);
				ensure(
					permissionsIn(user, unit).canSetBudget,
					`You can't change ${unit.name}'s budget.`,
				);
				const budget = Math.round(input.budget);
				ensure(budget >= 0, "A budget can't be negative.");
				ensure(
					budget + unit.topUp >= allocatedOf(unit),
					`${unit.name} already gives away ${money.format(allocatedOf(unit))}. Lower that first.`,
				);
				const parent = parentOf(unit);
				if (parent) {
					const growth = budget - unit.budget;
					ensure(
						growth <= headroomOf(parent),
						`${parent.name} has only ${money.format(headroomOf(parent))} unallocated.`,
					);
				}
				if (budget !== unit.budget) {
					record({
						actorId: user.id,
						action: "budget-set",
						provider: input.provider,
						unitId: unit.id,
						aboutUserId: null,
						subject: unit.name,
						change: `${money.format(unit.budget)} -> ${money.format(budget)} a month`,
					});
				}
				unit.budget = budget;
				notify(
					managers.filter((m) => m.unitId === unit.id).map((m) => m.userId),
					"budget-changed",
					`${unit.name}'s ${PROVIDER_NAMES[input.provider]} budget is now ${money.format(budget)} a month`,
					`Changed by ${user.name}.`,
					{ to: "unit", unitId: unit.id },
				);
			});
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** What happens at the limit and when managers are alerted. */
export function setUnitRulesMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "set-rules"],
		mutationFn: async (input: {
			/** Whose budget: the same unit has one per provider. */
			provider: BudgetProvider;
			unitId: string;
			policy: LimitPolicy;
			alertThresholds: number[];
		}) => {
			await delay(200);
			return inProvider(input.provider, () => {
				const unit = unitOf(input.unitId);
				const permissions = permissionsIn(actingUser(), unit);
				ensure(
					permissions.canSetBudget || permissions.canSetMemberLimits,
					`You can't change ${unit.name}'s rules.`,
				);
				const thresholds = [...new Set(input.alertThresholds)]
					.filter((t) => t > 0 && t <= 150)
					.sort((a, b) => a - b);
				const changes: string[] = [];
				if (input.policy !== unit.policy) {
					const said = { block: "stop", "allow-overage": "keep working" };
					changes.push(
						`At the limit: ${said[unit.policy]} -> ${said[input.policy]}`,
					);
				}
				if (thresholds.join() !== unit.alertThresholds.join()) {
					changes.push(
						`Alerts: ${unit.alertThresholds.join("%, ") || "none"}% -> ${thresholds.join("%, ") || "none"}%`,
					);
				}
				if (changes.length > 0) {
					record({
						actorId: actingUser().id,
						action: "rules-set",
						provider: input.provider,
						unitId: unit.id,
						aboutUserId: null,
						subject: unit.name,
						change: changes.join("; "),
					});
				}
				unit.policy = input.policy;
				unit.alertThresholds = thresholds;
			});
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Sets people's monthly limits in a team or group. Together they can't exceed the unit. */
export function setMemberLimitsMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "set-member-limits"],
		mutationFn: async (input: {
			/** Whose budget: the same unit has one per provider. */
			provider: BudgetProvider;
			unitId: string;
			limits: { userId: string; limit: number }[];
		}) => {
			await delay(250);
			return inProvider(input.provider, () => {
				const user = actingUser();
				const unit = unitOf(input.unitId);
				ensure(
					permissionsIn(user, unit).canSetMemberLimits,
					`You can't change limits in ${unit.name}.`,
				);
				const next = new Map(
					input.limits.map((l) => [l.userId, Math.round(l.limit)]),
				);
				for (const limit of next.values()) {
					ensure(limit >= 0, "A limit can't be negative.");
				}
				const total = sum(
					allocationsOf(unit.id).map(
						(a) => (next.get(a.userId) ?? a.limit) + a.topUp,
					),
				);
				ensure(
					total <= effective(unit),
					`That's ${money.format(total - effective(unit))} more than ${unit.name} has. Raise its budget first.`,
				);
				const changed: StoredAllocation[] = [];
				ledger.allocations = ledger.allocations.map((a) => {
					const limit = a.unitId === unit.id ? next.get(a.userId) : undefined;
					if (limit === undefined || limit === a.limit) return a;
					record({
						actorId: user.id,
						action: "limits-set",
						provider: input.provider,
						unitId: unit.id,
						aboutUserId: a.userId,
						subject: `${personOf(a.userId).name}'s limit in ${unit.name}`,
						change: `${money.format(a.limit)} -> ${money.format(limit)} a month`,
					});
					const updated = { ...a, limit };
					changed.push(updated);
					return updated;
				});
				for (const alloc of changed) {
					notify(
						[alloc.userId],
						"budget-changed",
						`Your ${PROVIDER_NAMES[input.provider]} limit in ${unit.name} is now ${money.format(alloc.limit)} a month`,
						`Changed by ${user.name}.`,
						{ to: "mine" },
					);
				}
				return changed.length;
			});
		},
		onSuccess: (_count, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Makes someone a budget manager of a unit, or stops them being one. */
export function setBudgetManagerMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "set-manager"],
		mutationFn: async (input: {
			unitId: string;
			userId: string;
			isManager: boolean;
		}) => {
			await delay(200);
			const user = actingUser();
			const unit = unitOf(input.unitId);
			const person = personOf(input.userId);
			ensure(
				permissionsIn(user, unit).canManageManagers,
				`You can't change who manages ${unit.name}'s budget.`,
			);
			const isAlready = isManagerOf(person.id, unit.id);
			if (isAlready === input.isManager) return;
			const others = managers.filter(
				(m) => !(m.unitId === unit.id && m.userId === person.id),
			);
			/*
			 * A group has no department above it: without a manager of its own, its people's
			 * requests would all land on the admins.
			 */
			if (
				!input.isManager &&
				unit.kind === "group" &&
				!others.some((m) => m.unitId === unit.id)
			) {
				throw new Error("A group needs at least one budget manager.");
			}
			managers = input.isManager
				? [...others, { unitId: unit.id, userId: person.id }]
				: others;
			record({
				actorId: user.id,
				action: input.isManager ? "manager-added" : "manager-removed",
				provider: null,
				unitId: unit.id,
				aboutUserId: person.id,
				subject: unit.name,
				change: input.isManager
					? `${person.name} now manages its budget`
					: `${person.name} no longer manages its budget`,
			});
			notify(
				[person.id],
				"role-changed",
				input.isManager
					? `You now manage ${unit.name}'s AI budget`
					: `You no longer manage ${unit.name}'s AI budget`,
				input.isManager
					? `${user.name} made you a budget manager. You'll get its requests and alerts.`
					: `Changed by ${user.name}.`,
				{ to: "unit", unitId: unit.id },
			);
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Files a request and tells its approvers. Resolves to the new request's id. */
export function createRequestMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "create-request"],
		mutationFn: async (input: NewRequest): Promise<string> => {
			await delay(300);
			const user = actingUser();
			const target = inProvider(input.provider, requestTargets)[
				input.targetIndex
			];
			ensure(Boolean(target), "You can't ask for more there.");
			const subject: StoredRequest["subject"] =
				target.subject.type === "person"
					? { type: "person", userId: user.id, unitId: target.subject.unitId }
					: { type: "unit", unitId: target.subject.unitId };
			const at = now();
			const amount = Math.round(input.amount);
			const request: StoredRequest = {
				...draftRequest(user.id, subject),
				id: crypto.randomUUID(),
				provider: input.provider,
				kind: input.kind,
				amount,
				reason: input.reason.trim(),
				createdAt: at,
				events: [
					{
						at,
						type: "created",
						actorId: user.id,
						text:
							input.kind === "raise"
								? `Asked to raise by ${money.format(amount)} a month`
								: `Asked for ${money.format(amount)}`,
					},
				],
			};
			requests.unshift(request);
			const unit = subjectUnit(request);
			notify(
				approversOf(request).map((p) => p.id),
				"request-created",
				subject.type === "person"
					? `${user.name} asks for ${input.kind === "raise" ? `a ${money.format(amount)} raise` : `a ${money.format(amount)} top-up`}`
					: `${user.name} asks to raise ${unit.name} by ${money.format(amount)}${input.kind === "raise" ? " a month" : " this month"}`,
				`${unit.name}. ${request.reason}`,
				{ to: "request", requestId: request.id },
			);
			return request.id;
		},
		onSuccess: (_id, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/**
 * Approves (all or part of the amount) or denies a request. Approving raises the subject
 * and, where a level is short, each level above it as far as needed: the impact preview
 * showed exactly these steps.
 */
export function decideRequestMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "decide-request"],
		mutationFn: async (input: {
			requestId: string;
			decision: "approve" | "deny";
			/** Approve only: what to grant. */
			amount?: number;
			note: string;
		}) => {
			await delay(300);
			const user = actingUser();
			const request = requests.find((r) => r.id === input.requestId);
			ensure(Boolean(request), "That request no longer exists.");
			if (!request) return;
			ensure(
				request.status === "pending",
				"Someone already decided this request.",
			);
			ensure(canDecide(user, request), "You can't decide this request.");
			// Granting moves money on the request's own provider only.
			return inProvider(request.provider, () => decide(user, request, input));
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

function decide(
	user: BudgetPerson,
	request: StoredRequest,
	input: {
		decision: "approve" | "deny";
		amount?: number;
		note: string;
	},
) {
	const note = input.note.trim() || null;
	const at = now();

	// A note is welcome either way, never required: the decider judges when to explain.
	if (input.decision === "deny") {
		Object.assign(request, {
			status: "denied",
			stage: "decision",
			decidedAt: at,
			decidedById: user.id,
			decisionNote: note,
		});
		request.events.push({
			at,
			type: "denied",
			actorId: user.id,
			text: "Denied",
		});
		notify(
			[request.requesterId],
			"request-decided",
			`${user.name} denied your request for ${money.format(request.amount)}`,
			note ?? "",
			{ to: "request", requestId: request.id },
		);
		return;
	}

	const amount = Math.round(input.amount ?? request.amount);
	ensure(amount > 0, "Grant more than $0, or deny it.");
	ensure(amount <= request.amount, "You can't grant more than was asked.");
	ensure(
		amount <= maxGrantable(user, request),
		"That's more than the budgets above allow you to give.",
	);
	const field = request.kind === "raise" ? "budget" : "topUp";
	const steps = impactOf(user, request, amount);
	// Top down, so each level has the room before the one below takes it.
	for (const step of [...steps].reverse()) {
		if (step.raiseBy > 0) unitOf(step.unitId)[field] += step.raiseBy;
	}
	if (request.subject.type === "person") {
		const { userId, unitId } = request.subject;
		ledger.allocations = ledger.allocations.map((a) =>
			a.userId === userId && a.unitId === unitId
				? {
						...a,
						limit: request.kind === "raise" ? a.limit + amount : a.limit,
						topUp: request.kind === "top-up" ? a.topUp + amount : a.topUp,
					}
				: a,
		);
	} else {
		subjectUnit(request)[field] += amount;
	}
	Object.assign(request, {
		status: "approved",
		stage: "decision",
		approvedAmount: amount,
		decidedAt: at,
		decidedById: user.id,
		decisionNote: note,
	});
	request.events.push({
		at,
		type: "approved",
		actorId: user.id,
		text:
			amount === request.amount
				? `Approved ${money.format(amount)}`
				: `Approved ${money.format(amount)} of ${money.format(request.amount)}`,
	});
	notify(
		[request.requesterId],
		"request-decided",
		`${user.name} approved ${money.format(amount)}${amount < request.amount ? ` of the ${money.format(request.amount)} you asked` : ""}`,
		note ??
			(request.kind === "raise"
				? "Your monthly limit is higher from now on."
				: "Available right away, for the rest of the month."),
		{ to: "request", requestId: request.id },
	);
}

export function cancelRequestMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "cancel-request"],
		mutationFn: async (requestId: string) => {
			await delay(200);
			const user = actingUser();
			const request = requests.find((r) => r.id === requestId);
			ensure(
				Boolean(request) && request?.requesterId === user.id,
				"You can only cancel your own requests.",
			);
			if (!request) return;
			ensure(request.status === "pending", "It was already decided.");
			request.status = "cancelled";
			request.stage = "decision";
			request.events.push({
				at: now(),
				type: "cancelled",
				actorId: user.id,
				text: "Cancelled",
			});
		},
		onSuccess: (_data, _id, _onMutateResult, context) => invalidateAll(context),
	});
}

const STAGE_LABELS: Record<MovableStage, string> = {
	backlog: "Backlog",
	"in-review": "In review",
	"awaiting-line-manager": "Awaiting line manager",
};

/**
 * Moves a request between the review stages, as dragging it on the board does. Sending
 * it to the line manager asks them to weigh in; the requester hears of every move, so
 * they always know where it stands.
 */
export function moveRequestMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "move-request"],
		mutationFn: async (input: { requestId: string; stage: MovableStage }) => {
			await delay(200);
			const user = actingUser();
			const request = requests.find((r) => r.id === input.requestId);
			ensure(Boolean(request), "That request no longer exists.");
			if (!request) return;
			ensure(request.status === "pending", "It was already decided.");
			ensure(canMove(user, request), "You can't move this request.");
			if (request.stage === input.stage) return;
			const lineManager = lineManagerOf(request);
			if (input.stage === "awaiting-line-manager") {
				ensure(Boolean(lineManager), "They have no line manager to ask.");
				ensure(
					lineManager?.id !== user.id,
					"You are their line manager: decide it, or comment.",
				);
			}
			request.stage = input.stage;
			const subjectName =
				request.subject.type === "person"
					? personOf(request.subject.userId).name.split(" ")[0]
					: personOf(request.requesterId).name.split(" ")[0];
			const at = now();
			request.events.push({
				at,
				type: "moved",
				actorId: user.id,
				text:
					input.stage === "awaiting-line-manager" && lineManager
						? `Asked ${lineManager.name}, ${subjectName}'s line manager, to weigh in`
						: `Moved to ${STAGE_LABELS[input.stage]}`,
			});
			const link = { to: "request", requestId: request.id } as const;
			const unit = subjectUnit(request);
			if (input.stage === "awaiting-line-manager" && lineManager) {
				request.lineManagerView = null;
				notify(
					[lineManager.id],
					"weigh-in-asked",
					`${user.name} asks for your view on ${subjectName}'s request`,
					`${money.format(request.amount)} for ${unit.name}. ${request.reason}`,
					link,
				);
			}
			if (request.requesterId !== user.id) {
				notify(
					[request.requesterId],
					"request-moved",
					input.stage === "awaiting-line-manager" && lineManager
						? `Your request is with ${lineManager.name}`
						: `Your request is in ${STAGE_LABELS[input.stage]}`,
					input.stage === "in-review"
						? `${user.name} is looking at it.`
						: input.stage === "backlog"
							? "It waits to be picked up."
							: `${user.name} asked them to weigh in before deciding.`,
					link,
				);
			}
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/**
 * The line manager's answer: they support the request or not, with a note. It goes back
 * to In review, and its reviewers are told.
 */
export function weighInMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "weigh-in"],
		mutationFn: async (input: {
			requestId: string;
			supports: boolean;
			note: string;
		}) => {
			await delay(250);
			const user = actingUser();
			const request = requests.find((r) => r.id === input.requestId);
			ensure(Boolean(request), "That request no longer exists.");
			if (!request) return;
			ensure(
				canWeighIn(user, request),
				"It no longer waits on you: someone moved or decided it.",
			);
			const note = input.note.trim() || null;
			ensure(
				input.supports || Boolean(note),
				"Say what concerns you, so the reviewers can weigh it.",
			);
			request.lineManagerView = { supports: input.supports, note };
			request.stage = "in-review";
			request.events.push({
				at: now(),
				type: "weighed-in",
				actorId: user.id,
				text: input.supports
					? `Supports it${note ? `: ${note}` : ""}`
					: `Has concerns: ${note}`,
			});
			notify(
				approversOf(request).map((p) => p.id),
				"request-created",
				`${user.name} ${input.supports ? "supports" : "has concerns about"} ${personOf(request.requesterId).name.split(" ")[0]}'s request`,
				note ?? "It is back in review.",
				{ to: "request", requestId: request.id },
			);
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Adds a comment to a request's timeline, e.g. a question to the requester. */
export function commentRequestMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "comment-request"],
		mutationFn: async (input: { requestId: string; text: string }) => {
			await delay(200);
			const user = actingUser();
			const request = requests.find((r) => r.id === input.requestId);
			ensure(
				Boolean(request) &&
					request !== undefined &&
					canSeeRequest(user, request),
				"That request no longer exists.",
			);
			if (!request) return;
			const text = input.text.trim();
			ensure(text.length > 0, "Write something first.");
			request.events.push({
				at: now(),
				type: "commented",
				actorId: user.id,
				text,
			});
			const others = [
				request.requesterId,
				...approversOf(request).map((p) => p.id),
			].filter((id) => id !== user.id);
			notify(
				others,
				request.requesterId === user.id ? "request-created" : "request-decided",
				`${user.name} commented on a request`,
				text,
				{ to: "request", requestId: request.id },
			);
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Marks notifications read; no ids marks all of them. */
export function markNotificationsReadMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "mark-read"],
		mutationFn: async (ids?: string[]) => {
			await delay(60);
			const wanted = ids ? new Set(ids) : undefined;
			notifications = notifications.map((n) =>
				n.userId === actingUserId && (!wanted || wanted.has(n.id))
					? { ...n, isRead: true }
					: n,
			);
		},
		onSuccess: (_data, _ids, _onMutateResult, context) =>
			context.client.invalidateQueries({
				queryKey: [ROOT_KEY, "notifications"],
			}),
	});
}

/** Changes the acting user's own notification settings. */
export function updatePreferencesMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "preferences"],
		mutationFn: async (
			input:
				| {
						type: "matrix";
						event: NotificationEvent;
						channel: NotificationChannel;
						isEnabled: boolean;
				  }
				| {
						type: "connection";
						channel: NotificationChannel;
						isConnected: boolean;
				  }
				| {
						type: "quiet-hours";
						quietHours: NotificationPreferences["quietHours"];
				  }
				| { type: "digest-day"; digestDay: number },
		) => {
			await delay(120);
			const prefs = preferencesOf(actingUserId);
			switch (input.type) {
				case "matrix": {
					const isRequired = REQUIRED.some(
						(r) => r.event === input.event && r.channel === input.channel,
					);
					ensure(
						!isRequired || input.isEnabled,
						"Approvers always see requests in the app.",
					);
					prefs.matrix[input.event][input.channel] = input.isEnabled;
					return;
				}
				case "connection": {
					ensure(input.channel !== "in-app", "The app is always connected.");
					const person = actingUser();
					prefs.channels = prefs.channels.map((c) =>
						c.channel === input.channel
							? {
									...c,
									isConnected: input.isConnected,
									destination: input.isConnected
										? c.destination ||
											(input.channel === "teams"
												? `${person.name} in Acme`
												: person.email)
										: c.destination,
								}
							: c,
					);
					return;
				}
				case "quiet-hours":
					prefs.quietHours = { ...input.quietHours };
					return;
				case "digest-day":
					prefs.digestDay = input.digestDay;
					return;
			}
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			context.client.invalidateQueries({ queryKey: [ROOT_KEY, "preferences"] }),
	});
}

/** Organization-wide escalation and alert rules. Admins only. */
export function updateBudgetPolicyMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "policy"],
		mutationFn: async (input: Omit<BudgetPolicy, "canEdit">) => {
			await delay(200);
			ensure(actingUser().isAdmin, "Only admins change these rules.");
			policy = {
				escalateAfterHours: input.escalateAfterHours,
				remindEveryHours: input.remindEveryHours,
				personalThresholds: [...new Set(input.personalThresholds)].sort(
					(a, b) => a - b,
				),
			};
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Sends a sample of an event to one channel. The mock only records it in the app. */
export function sendTestNotificationMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "test"],
		mutationFn: async (input: {
			event: NotificationEvent;
			channel: NotificationChannel;
		}) => {
			await delay(400);
			const prefs = preferencesOf(actingUserId);
			const connection = prefs.channels.find(
				(c) => c.channel === input.channel,
			);
			ensure(Boolean(connection?.isConnected), "Connect that channel first.");
			return connection?.destination ?? "";
		},
	});
}
