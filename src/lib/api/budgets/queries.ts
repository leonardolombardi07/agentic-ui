import {
	mutationOptions,
	type QueryClient,
	queryOptions,
} from "@tanstack/react-query";
import type {
	Allocation,
	AuditAction,
	AuditEntry,
	BudgetCadence,
	BudgetCycle,
	BudgetPerson,
	BudgetPolicy,
	BudgetProvider,
	BudgetRequest,
	BudgetRole,
	BudgetSession,
	BudgetUnit,
	CycleSpend,
	DailySpend,
	DirectoryEntry,
	ImpactStep,
	ManagerRole,
	MovableStage,
	MyAllocation,
	NewRequest,
	Notification,
	NotificationChannel,
	NotificationEvent,
	NotificationPreferences,
	PersonBudget,
	ProviderTotal,
	RequestTarget,
	UnitDetail,
	UnitPermissions,
	UsageRow,
} from "@/lib/api/types/budgets";
import {
	addDays,
	cycleContaining,
	cycleLabel,
	type DateRange,
	daysBetween,
	daysIn,
	formatShortDate,
	perMonth,
	previousCycle,
} from "./cycles";
import {
	ALLOCATIONS,
	DAY_OF_MONTH,
	DAYS_IN_MONTH,
	dailySpend,
	LINE_MANAGERS,
	MANAGERS,
	MOCK_NOW,
	modelShares,
	NOTIFICATIONS,
	PEOPLE,
	PERSONA_IDS,
	PROVIDER_SHARES,
	pastBudgetShare,
	REQUESTS,
	SPEND_FROM,
	type StoredAllocation,
	type StoredEvent,
	type StoredNotification,
	type StoredRequest,
	type StoredUnit,
	TODAY,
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
 * - A department head splits the department's budget between its teams (or sets the
 *   limits of the people directly in it), decides requests from the department and its
 *   people, and assigns the department's other heads and managers and its teams' managers.
 *   Not the department's own budget: that is the admins'. Every department keeps a head.
 * - A department manager does the same with the money, but assigns nobody.
 * - A team manager sets the personal limits in the team and decides its people's requests.
 *
 * Every provider is a budget of its own: changes name the provider they are made to.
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
	const units = UNITS.map((u) => ({
		...u,
		budget: shareOf(u.budget, share),
		fixedPeriod: u.fixedPeriod ? { ...u.fixedPeriod } : null,
	}));
	const seeded = ALLOCATIONS.map((a) => ({
		...a,
		limit: shareOf(a.limit, share),
	}));
	return {
		units,
		allocations: seeded,
		spend: new Map(
			seeded.map((a) => {
				// The cycle comes from where the budget is defined: a team's department.
				const own = units.find((u) => u.id === a.unitId);
				const holder =
					own?.kind === "team" ? units.find((u) => u.id === own.parentId) : own;
				const cadence = holder?.cadence ?? "monthly";
				const fixed = holder?.fixedPeriod ?? null;
				const cycle = cycleContaining(cadence, TODAY, fixed);
				return [
					`${a.unitId}:${a.userId}`,
					dailySpend(
						a,
						provider,
						daysIn(cycle),
						cadence === "one-time" && fixed ? fixed.start : SPEND_FROM,
					),
				];
			}),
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
/** Whose ledger `ledger` is, so a read can say which provider its amounts are for. */
let ledgerProvider: BudgetProvider = "claude";

function inProvider<T>(provider: BudgetProvider, run: () => T): T {
	const previous = ledger;
	const previousProvider = ledgerProvider;
	ledger = ledgers[provider];
	ledgerProvider = provider;
	try {
		return run();
	} finally {
		ledger = previous;
		ledgerProvider = previousProvider;
	}
}

/*
 * ---------- Several providers at once ----------
 * Every ledger has the same units and people; only amounts and spend differ. So a view
 * over several providers runs the single-provider read on each and adds them up by id.
 * Cycles are shared, so the first provider's stand for all. Each merged amount keeps its
 * per-provider parts (`byProvider`), so charts can still show every provider apart.
 */

/** In a fixed order and without repeats, so the same pick shares a cache entry. */
function normalized(providers: BudgetProvider[]): BudgetProvider[] {
	const picked = PROVIDERS.filter((provider) => providers.includes(provider));
	return picked.length > 0 ? picked : ["claude"];
}

function sumDaily(series: DailySpend[][]): DailySpend[] {
	const byDate = new Map<string, number>();
	for (const days of series) {
		for (const day of days) {
			byDate.set(day.date, (byDate.get(day.date) ?? 0) + day.amount);
		}
	}
	return [...byDate.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([date, amount]) => ({
			date,
			amount: Math.round(amount * 100) / 100,
		}));
}

/** Adds up lists of the same things across providers, matched by `keyOf`, in first-seen order. */
function mergeBy<T>(
	lists: T[][],
	keyOf: (item: T) => string,
	merge: (a: T, b: T) => T,
): T[] {
	const merged = new Map<string, T>();
	for (const list of lists) {
		for (const item of list) {
			const key = keyOf(item);
			const seen = merged.get(key);
			merged.set(key, seen ? merge(seen, item) : item);
		}
	}
	return [...merged.values()];
}

function mergeUnit(a: BudgetUnit, b: BudgetUnit): BudgetUnit {
	return {
		...a,
		budget: a.budget + b.budget,
		topUp: a.topUp + b.topUp,
		spent: a.spent + b.spent,
		allocated: a.allocated + b.allocated,
		byProvider: [...a.byProvider, ...b.byProvider],
	};
}

function mergeAllocation<T extends Allocation>(a: T, b: T): T {
	return {
		...a,
		limit: a.limit + b.limit,
		topUp: a.topUp + b.topUp,
		spent: a.spent + b.spent,
	};
}

function mergeDetail(details: UnitDetail[]): UnitDetail | null {
	const [first] = details;
	if (!first) return null;
	return {
		...first,
		unit: details
			.slice(1)
			.reduce((unit, d) => mergeUnit(unit, d.unit), first.unit),
		children: mergeBy(
			details.map((d) => d.children),
			(child) => child.id,
			mergeUnit,
		),
		allocations: mergeBy(
			details.map((d) => d.allocations),
			(alloc) => alloc.person.id,
			mergeAllocation,
		),
		daily: sumDaily(details.map((d) => d.daily)),
		byProvider: details.flatMap((d) => d.byProvider),
		history: mergeBy(
			details.map((d) => d.history),
			(cycle) => cycle.start,
			(a, b) => ({
				...a,
				amount: a.amount + b.amount,
				budget: a.budget + b.budget,
			}),
		),
		// Each provider has its own models, so the list just grows.
		byModel: details
			.flatMap((d) => d.byModel)
			.sort((a, b) => b.amount - a.amount),
	};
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
		id: "audit-cycle-people",
		at: "2026-09-30T10:00:00.000Z",
		actorId: "u-leonardo",
		action: "cycle-set",
		provider: null,
		unitId: "sp-people",
		aboutUserId: null,
		subject: "People",
		change: "monthly -> yearly",
	},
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
		id: "audit-seed-5",
		at: "2026-12-08T11:00:00.000Z",
		actorId: "u-helena",
		action: "manager-added",
		provider: null,
		unitId: "sp-people",
		aboutUserId: "u-diego",
		subject: "People",
		change: "Diego Farias now manages its budget",
	},
	{
		id: "audit-seed-6",
		at: "2026-12-15T09:30:00.000Z",
		actorId: "u-diego",
		action: "limits-set",
		provider: "litellm",
		unitId: "sp-people",
		aboutUserId: "u-isabela",
		subject: "Isabela Rocha's limit in People",
		change: "$9,600 -> $10,800 a year",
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

/** A department's head: runs it and assigns its managers. Its managers only run the money. */
function isHeadOf(userId: string, unitId: string): boolean {
	return managers.some(
		(m) => m.userId === userId && m.unitId === unitId && m.role === "head",
	);
}

/**
 * Whether people hold their limits right in the unit: a team's do, and so do a
 * department's until it has teams (or while some are still directly in it).
 */
function holdsPeople(unit: StoredUnit): boolean {
	if (unit.kind === "team") return true;
	if (unit.kind !== "department") return false;
	return childrenOf(unit.id).length === 0 || allocationsOf(unit.id).length > 0;
}

/** The department a unit belongs to: itself, or a team's parent. */
function departmentOf(unit: StoredUnit): StoredUnit | undefined {
	if (unit.kind === "department") return unit;
	if (unit.kind === "team") return parentOf(unit);
	return undefined;
}

function headsOf(unitId: string): BudgetPerson[] {
	return managers
		.filter((m) => m.unitId === unitId && m.role === "head")
		.map((m) => personOf(m.userId));
}

function managersOf(unitId: string): BudgetPerson[] {
	return managers
		.filter((m) => m.unitId === unitId)
		.map((m) => personOf(m.userId));
}

function admins(): BudgetPerson[] {
	return PEOPLE.filter((p) => p.isAdmin);
}

/** The current cycle's budget: the per-cycle one plus top-ups. */
function effective(item: { budget: number; topUp: number }): number {
	return item.budget + item.topUp;
}

function limitOf(alloc: StoredAllocation): number {
	return alloc.limit + alloc.topUp;
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

/** Rounded to $10, for amounts converted between cycles. */
function round10(amount: number): number {
	return Math.round(amount / 10) * 10;
}

/* ---------- Cycles ---------- */

/** January 1 of this year: how far back usage can be picked. */
const YEAR_START = cycleContaining("yearly", TODAY, null).start;

/** Where a unit's cycle is set: a team follows its department; everything else its own. */
function cycleHolder(unit: StoredUnit): StoredUnit {
	const parent = parentOf(unit);
	return unit.kind === "team" && parent ? parent : unit;
}

function cadenceOf(unit: StoredUnit): BudgetCadence {
	return cycleHolder(unit).cadence;
}

/** The unit's cycle that contains `date` (today by default). */
function rangeOf(unit: StoredUnit, date: string = TODAY): DateRange {
	const holder = cycleHolder(unit);
	return cycleContaining(holder.cadence, date, holder.fixedPeriod);
}

/** The part of a range that has spend: from the data's start to today. */
function soFar(range: DateRange): DateRange | null {
	const start = range.start < SPEND_FROM ? SPEND_FROM : range.start;
	const end = range.end > TODAY ? TODAY : range.end;
	return start > end ? null : { start, end };
}

function toCycle(unit: StoredUnit): BudgetCycle {
	const holder = cycleHolder(unit);
	const range = rangeOf(unit);
	const gone = soFar(range);
	return {
		cadence: holder.cadence,
		start: range.start,
		end: range.end,
		daysGone: gone ? daysIn(gone) : 0,
		daysTotal: daysIn(range),
		label: cycleLabel(holder.cadence, range),
		setBy: holder.id === unit.id ? null : { id: holder.id, name: holder.name },
	};
}

/**
 * Multiplies a unit's amounts into its parent's cycle: what a yearly department's budget
 * counts as against a monthly organization. 1 at the top and where cycles match.
 */
function toParentOf(unit: StoredUnit): number {
	const parent = parentOf(unit);
	if (!parent) return 1;
	const own = perMonth(cadenceOf(unit), rangeOf(unit));
	const theirs = perMonth(cadenceOf(parent), rangeOf(parent));
	// Cycles per month: $72,000 a year (1/12) is $6,000 in a monthly parent (1).
	return own / theirs;
}

/** "a month", "a quarter"... or "in total" for a one-time budget. */
function perCycle(cadence: BudgetCadence): string {
	return {
		weekly: "a week",
		monthly: "a month",
		quarterly: "a quarter",
		yearly: "a year",
		"one-time": "in total",
	}[cadence];
}

/* ---------- Spend ---------- */

function seriesOf(alloc: StoredAllocation): number[] {
	return ledger.spend.get(`${alloc.unitId}:${alloc.userId}`) ?? [];
}

/** Daily spend of an allocation over a range, one number a day (0 where there is none). */
function dailyOfAllocation(
	alloc: StoredAllocation,
	range: DateRange | null = soFar(rangeOf(unitOf(alloc.unitId))),
): number[] {
	if (!range) return [];
	const series = seriesOf(alloc);
	const from = daysBetween(SPEND_FROM, range.start);
	return Array.from(
		{ length: daysIn(range) },
		(_, day) => series[from + day] ?? 0,
	);
}

/**
 * Daily spend of a unit over a range: the people directly in it, plus its children.
 * Children may run on other cycles; by date they still add up.
 */
function dailyOfUnit(
	unit: StoredUnit,
	range: DateRange | null = soFar(rangeOf(unit)),
): number[] {
	if (!range) return [];
	const parts = [
		...allocationsOf(unit.id).map((alloc) => dailyOfAllocation(alloc, range)),
		...childrenOf(unit.id).map((child) => dailyOfUnit(child, range)),
	];
	return Array.from({ length: daysIn(range) }, (_, day) =>
		sum(parts.map((part) => part[day] ?? 0)),
	);
}

/** Spent in the unit's current cycle so far. */
function spentOfUnit(unit: StoredUnit): number {
	return sum(dailyOfUnit(unit));
}

/**
 * What the unit has given away: the limits of the people directly in it, plus its
 * children's budgets counted in its own cycle (a yearly department is a twelfth of its
 * budget against a monthly organization).
 */
function allocatedOf(unit: StoredUnit): number {
	return (
		sum(allocationsOf(unit.id).map(limitOf)) +
		round10(sum(childrenOf(unit.id).map((c) => effective(c) * toParentOf(c))))
	);
}

function headroomOf(unit: StoredUnit): number {
	return effective(unit) - allocatedOf(unit);
}

function toDaily(values: number[], start: string): DailySpend[] {
	return values.map((amount, index) => ({
		date: addDays(start, index),
		amount: Math.round(amount * 100) / 100,
	}));
}

/** The unit's past cycles with spend, oldest first: up to five, none for a one-time budget. */
function historyOf(unit: StoredUnit): CycleSpend[] {
	const cadence = cadenceOf(unit);
	const past: CycleSpend[] = [];
	let cycle = previousCycle(cadence, rangeOf(unit));
	while (cycle && past.length < 5 && cycle.start >= SPEND_FROM) {
		past.unshift({
			label: cycleLabel(cadence, cycle),
			start: cycle.start,
			amount: sum(dailyOfUnit(unit, cycle)),
			budget: round10(
				unit.budget * pastBudgetShare(daysBetween(cycle.start, TODAY)),
			),
		});
		cycle = previousCycle(cadence, cycle);
	}
	return past;
}

/** THE permission rule: what a user may do in a unit. All false means they don't see it. */
function permissionsIn(user: BudgetPerson, unit: StoredUnit): UnitPermissions {
	if (user.isAdmin) {
		return {
			canSetBudget: true,
			canSplitBudget:
				unit.kind === "organization" || unit.kind === "department",
			canSetMemberLimits: holdsPeople(unit),
			// Admins are made in the organization's settings, not here.
			canManageManagers: unit.kind !== "organization",
			canDecideRequests: true,
		};
	}
	const department = departmentOf(unit);
	// Heads and managers alike run the department's money.
	const runsDepartment = department
		? isManagerOf(user.id, department.id)
		: false;
	const headsDepartment = department ? isHeadOf(user.id, department.id) : false;
	const managesTeam = unit.kind === "team" && isManagerOf(user.id, unit.id);
	return {
		// The department's own budget is the admins'; its teams' are its head's and managers'.
		canSetBudget: unit.kind === "team" && runsDepartment,
		canSplitBudget: unit.kind === "department" && runsDepartment,
		canSetMemberLimits: holdsPeople(unit) && (runsDepartment || managesTeam),
		// Only heads assign: the department's heads and managers, and its teams' managers.
		canManageManagers: headsDepartment,
		canDecideRequests:
			unit.kind !== "organization" && (runsDepartment || managesTeam),
	};
}

function canSee(user: BudgetPerson, unit: StoredUnit): boolean {
	return Object.values(permissionsIn(user, unit)).some(Boolean);
}

function toUnit(unit: StoredUnit, user: BudgetPerson): BudgetUnit {
	const spent = spentOfUnit(unit);
	return {
		id: unit.id,
		kind: unit.kind,
		name: unit.name,
		parentId: unit.parentId,
		budget: unit.budget,
		topUp: unit.topUp,
		spent,
		cycle: toCycle(unit),
		toParent: toParentOf(unit),
		allocated: allocatedOf(unit),
		byProvider: [{ provider: ledgerProvider, budget: effective(unit), spent }],
		managerIds: managers
			.filter((m) => m.unitId === unit.id)
			.map((m) => m.userId),
		headIds: managers
			.filter((m) => m.unitId === unit.id && m.role === "head")
			.map((m) => m.userId),
		memberCount: new Set(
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
		cycle: toCycle(unitOf(alloc.unitId)),
		isManager: isManagerOf(alloc.userId, alloc.unitId),
	};
}

/** The strongest role, for the header and the "View as" list. */
function roleOf(user: BudgetPerson): BudgetRole {
	if (user.isAdmin) return "admin";
	const mine = managers.filter((m) => m.userId === user.id);
	const kinds = new Set(mine.map((m) => unitOf(m.unitId).kind));
	const departmentRoles = new Set(
		mine
			.filter((m) => unitOf(m.unitId).kind === "department")
			.map((m) => m.role),
	);
	if (departmentRoles.has("head")) return "department-head";
	if (departmentRoles.has("manager")) return "department-manager";
	if (kinds.has("team")) return "team-manager";
	return "member";
}

/* ---------- Requests ---------- */

/** The unit a request is charged to: the person's team or department, or the unit itself. */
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
 * team or department; a unit's budget from its parent. A level short of headroom must grow by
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
		// The level above counts in its own cycle: a quarterly raise is a third a month.
		needed = Math.ceil((raiseBy * toParentOf(level)) / 10) * 10;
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
	// From this level's cycle to the subject's: headroom above counts in its own cycle.
	let scale = 1;
	while (level) {
		total += Math.max(0, headroomOf(level)) / scale;
		if (!permissionsIn(user, level).canSetBudget) break;
		// The organization's budget is the ceiling of ceilings: admins can raise it freely.
		if (!parentOf(level)) return request.amount;
		scale *= toParentOf(level);
		level = parentOf(level);
	}
	return Math.min(request.amount, Math.floor(total));
}

function currentOf(request: StoredRequest): {
	limit: number;
	spent: number;
	daily: number[];
	start: string;
} {
	const start = rangeOf(subjectUnit(request)).start;
	if (request.subject.type === "person") {
		const { userId, unitId } = request.subject;
		const alloc = ledger.allocations.find(
			(a) => a.userId === userId && a.unitId === unitId,
		);
		if (!alloc) return { limit: 0, spent: 0, daily: [], start };
		const daily = dailyOfAllocation(alloc);
		return { limit: limitOf(alloc), spent: sum(daily), daily, start };
	}
	const unit = subjectUnit(request);
	const daily = dailyOfUnit(unit);
	return { limit: effective(unit), spent: sum(daily), daily, start };
}

/**
 * When a request's money applies, from when it was asked: a top-up is for the cycle it was
 * asked in and ends with it; a raise counts from that day on, every cycle.
 */
function appliesToOf(request: StoredRequest): BudgetRequest["appliesTo"] {
	const unit = subjectUnit(request);
	const asked = request.createdAt.slice(0, 10);
	if (request.kind === "raise") {
		return {
			label: `From ${formatShortDate(asked)} on`,
			from: asked,
			until: null,
		};
	}
	// A date reads the same whatever the cycle: "Until Dec 31", not "2026 only".
	const cycle = rangeOf(unit, asked);
	return {
		label: `Until ${formatShortDate(cycle.end)}`,
		from: asked,
		until: cycle.end,
	};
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
		cycle: toCycle(subjectUnit(request)),
		appliesTo: appliesToOf(request),
		daily: toDaily(current.daily, current.start),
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
 * Each person's spend in their team or department. Only where the user manages or
 * oversees: a team manager sees their team.
 */
export function usageQueryOptions(providers: BudgetProvider[]) {
	const picked = normalized(providers);
	return queryOptions({
		queryKey: [ROOT_KEY, "usage", picked],
		queryFn: async (): Promise<UsageRow[]> => {
			await delay(150);
			return mergeBy(
				picked.map(usageOf),
				(row) => `${row.unitId}:${row.person.id}`,
				(a, b) => ({
					...a,
					limit: a.limit + b.limit,
					daily: sumDaily([a.daily, b.daily]),
				}),
			);
		},
	});
}

function usageOf(provider: BudgetProvider): UsageRow[] {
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
					cycle: toCycle(unit),
					daily: toDaily(
						dailyOfAllocation(alloc, { start: YEAR_START, end: TODAY }),
						YEAR_START,
					),
				};
			});
	});
}

/**
 * Everyone's limit on each provider picked, one row per person and provider: what the By
 * user table lists. Only the people the user may see: a team manager their team, a
 * department's head or manager the department, admins everyone.
 */
export function peopleBudgetsQueryOptions(providers: BudgetProvider[]) {
	const picked = normalized(providers);
	return queryOptions({
		queryKey: [ROOT_KEY, "people", picked],
		queryFn: async (): Promise<PersonBudget[]> => {
			await delay(150);
			return picked.flatMap((provider) =>
				inProvider(provider, () => {
					const user = actingUser();
					return ledger.allocations
						.filter((alloc) => canSee(user, unitOf(alloc.unitId)))
						.flatMap((alloc): PersonBudget[] => {
							const unit = unitOf(alloc.unitId);
							const department = departmentOf(unit);
							if (!department) return [];
							const spent = sum(dailyOfAllocation(alloc));
							return [
								{
									provider,
									person: personOf(alloc.userId),
									unitId: unit.id,
									department: { id: department.id, name: department.name },
									team:
										unit.kind === "team"
											? { id: unit.id, name: unit.name }
											: null,
									limit: limitOf(alloc),
									topUp: alloc.topUp,
									spent,
									cycle: toCycle(unit),
									isManager:
										isManagerOf(alloc.userId, unit.id) ||
										isManagerOf(alloc.userId, department.id),
									openRequests: requests.filter(
										(request) =>
											request.status === "pending" &&
											request.provider === provider &&
											request.requesterId === alloc.userId &&
											request.subject.type === "person" &&
											request.subject.unitId === unit.id,
									).length,
								},
							];
						});
				}),
			);
		},
	});
}

function requestDecisions(request: StoredRequest): AuditEntry[] {
	const unit = subjectUnit(request);
	const subject =
		request.subject.type === "person"
			? `${personOf(request.subject.userId).name}'s limit in ${unit.name}`
			: `${unit.name}'s budget`;
	const applies = appliesToOf(request);
	const per =
		request.kind === "raise"
			? `${perCycle(cadenceOf(unit))}, ${applies.label.toLowerCase()}`
			: `for ${applies.label.replace(/ only$/, "")}`;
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
				today: TODAY,
				monthLabel: "December 2026",
				dayOfMonth: DAY_OF_MONTH,
				daysInMonth: DAYS_IN_MONTH,
			};
		},
	});
}

/** The units the acting user manages in any way, in tree order (parents before children). */
export function budgetUnitsQueryOptions(providers: BudgetProvider[]) {
	const picked = normalized(providers);
	return queryOptions({
		queryKey: [ROOT_KEY, "units", picked],
		queryFn: async (): Promise<BudgetUnit[]> => {
			await delay(120);
			const user = actingUser();
			return mergeBy(
				picked.map((provider) =>
					inProvider(provider, () =>
						ledger.units
							.filter((u) => canSee(user, u))
							.map((u) => toUnit(u, user)),
					),
				),
				(unit) => unit.id,
				mergeUnit,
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

/** The acting user's own limits added up per provider. */
export function myProvidersQueryOptions() {
	return queryOptions({
		queryKey: [ROOT_KEY, "mine-providers"],
		queryFn: async (): Promise<ProviderTotal[]> => {
			await delay(100);
			const user = actingUser();
			return PROVIDERS.map((provider) =>
				inProvider(provider, () => {
					/*
					 * Limits may run on different cycles (a team's month, a department's year),
					 * so they add up per month: this month's spend against a month's share.
					 */
					const own = ledger.allocations.filter((a) => a.userId === user.id);
					const month = cycleContaining("monthly", TODAY, null);
					return {
						provider,
						limit: round10(
							sum(
								own.map((a) => {
									const unit = unitOf(a.unitId);
									return limitOf(a) / perMonth(cadenceOf(unit), rangeOf(unit));
								}),
							),
						),
						spent: sum(own.map((a) => sum(dailyOfAllocation(a, soFar(month))))),
					};
				}),
			);
		},
	});
}

/** A unit with its children, people, spend and managers. Null when the user can't see it. */
export function unitDetailQueryOptions(
	providers: BudgetProvider[],
	unitId: string,
) {
	const picked = normalized(providers);
	return queryOptions({
		queryKey: [ROOT_KEY, "unit", picked, unitId],
		queryFn: async (): Promise<UnitDetail | null> => {
			await delay(150);
			const user = actingUser();
			const details = picked.flatMap((provider) => {
				const detail = inProvider(provider, () =>
					unitDetail(provider, unitId, user),
				);
				return detail ? [detail] : [];
			});
			return mergeDetail(details);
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
	const daily = toDaily(dailyOfUnit(unit), rangeOf(unit).start);
	const history = historyOf(unit);
	return {
		unit: toUnit(unit, user),
		path: pathOf(unit),
		children: childrenOf(unit.id).map((child) => toUnit(child, user)),
		allocations: allocationsOf(unit.id).map(toAllocation),
		daily,
		history,
		byProvider: [{ provider, daily, history }],
		byModel: modelShares(unit.id, provider).map(({ model, share }) => ({
			provider,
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
				cycle: toCycle(unitOf(alloc.unitId)),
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
				cycle: toCycle(unit),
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
export function myBudgetQueryOptions(providers: BudgetProvider[]) {
	const picked = normalized(providers);
	return queryOptions({
		queryKey: [ROOT_KEY, "mine", picked],
		queryFn: async (): Promise<MyAllocation[]> => {
			await delay(120);
			const user = actingUser();
			return mergeBy(
				picked.map((provider) =>
					inProvider(provider, () => myAllocations(user)),
				),
				(alloc) => alloc.unitId,
				(a, b) => ({
					...mergeAllocation(a, b),
					daily: sumDaily([a.daily, b.daily]),
					byProvider: [...a.byProvider, ...b.byProvider],
				}),
			);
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
			const allocation = toAllocation(alloc);
			return {
				...allocation,
				unitName: unit.name,
				unitKind: unit.kind,
				daily: toDaily(dailyOfAllocation(alloc), rangeOf(unit).start),
				byProvider: [
					{
						provider: ledgerProvider,
						budget: limitOf(alloc),
						spent: allocation.spent,
					},
				],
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
				// Where they sit: their team, or their department while it has no teams.
				const home = ledger.allocations
					.filter((a) => a.userId === person.id)
					.map((a) => unitOf(a.unitId))
					.sort(
						(a, b) =>
							(a.kind === "team" ? -1 : 0) - (b.kind === "team" ? -1 : 0),
					)[0];
				return {
					person,
					teamName: home?.name ?? "No budget yet",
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
				// Each child counts in the parent's cycle (a yearly department a twelfth a month).
				const total = round10(
					sum(
						children.map(
							(child) =>
								((next.get(child.id) ?? child.budget) + child.topUp) *
								toParentOf(child),
						),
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
							change: `${money.format(child.budget)} -> ${money.format(budget)} ${perCycle(cadenceOf(child))}`,
						});
						child.budget = budget;
						changed.push(child);
					}
				}
				for (const child of changed) {
					notify(
						managers.filter((m) => m.unitId === child.id).map((m) => m.userId),
						"budget-changed",
						`${child.name}'s ${PROVIDER_NAMES[input.provider]} budget is now ${money.format(child.budget)} ${perCycle(cadenceOf(child))}`,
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
					// The parent counts the growth in its own cycle.
					const growth = round10((budget - unit.budget) * toParentOf(unit));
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
						change: `${money.format(unit.budget)} -> ${money.format(budget)} ${perCycle(cadenceOf(unit))}`,
					});
				}
				unit.budget = budget;
				notify(
					managers.filter((m) => m.unitId === unit.id).map((m) => m.userId),
					"budget-changed",
					`${unit.name}'s ${PROVIDER_NAMES[input.provider]} budget is now ${money.format(budget)} ${perCycle(cadenceOf(unit))}`,
					`Changed by ${user.name}.`,
					{ to: "unit", unitId: unit.id },
				);
			});
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
}

/** Sets people's limits in a team (or a department without teams). Together they can't exceed the unit. */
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
						change: `${money.format(a.limit)} -> ${money.format(limit)} ${perCycle(cadenceOf(unit))}`,
					});
					const updated = { ...a, limit };
					changed.push(updated);
					return updated;
				});
				for (const alloc of changed) {
					notify(
						[alloc.userId],
						"budget-changed",
						`Your ${PROVIDER_NAMES[input.provider]} limit in ${unit.name} is now ${money.format(alloc.limit)} ${perCycle(cadenceOf(unit))}`,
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

/**
 * Makes someone a budget manager of a unit, or stops them being one. In a department,
 * `role` says whether they manage it or head it; a manager can be made head and back.
 */
export function setBudgetManagerMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "set-manager"],
		mutationFn: async (input: {
			unitId: string;
			userId: string;
			isManager: boolean;
			role?: ManagerRole;
		}) => {
			await delay(200);
			const user = actingUser();
			const unit = unitOf(input.unitId);
			const person = personOf(input.userId);
			ensure(
				permissionsIn(user, unit).canManageManagers,
				`You can't change who manages ${unit.name}'s budget.`,
			);
			const role: ManagerRole = input.role ?? "manager";
			ensure(
				role === "manager" || unit.kind === "department",
				"Only departments have heads.",
			);
			const isAlready = isManagerOf(person.id, unit.id);
			const wasHead = isHeadOf(person.id, unit.id);
			if (isAlready === input.isManager) {
				if (!input.isManager || wasHead === (role === "head")) return;
				managers = managers.map((m) =>
					m.unitId === unit.id && m.userId === person.id ? { ...m, role } : m,
				);
				// A department can't be left without a head, even for a moment.
				if (wasHead && role !== "head") {
					ensure(
						headsOf(unit.id).length > 1,
						`${unit.name} needs a head. Make someone else its head first.`,
					);
				}
				const title = role === "head" ? "head" : "budget manager";
				record({
					actorId: user.id,
					action: "manager-added",
					provider: null,
					unitId: unit.id,
					aboutUserId: person.id,
					subject: unit.name,
					change: `${person.name} is now its ${title}`,
				});
				notify(
					[person.id],
					"role-changed",
					`You're now ${unit.name}'s ${title}`,
					role === "head"
						? `${user.name} made you its head: you can now assign its managers and its teams' managers too.`
						: `${user.name} made you a budget manager: you still run its budget, but no longer assign managers.`,
					{ to: "unit", unitId: unit.id },
				);
				return;
			}
			const others = managers.filter(
				(m) => !(m.unitId === unit.id && m.userId === person.id),
			);
			// Every department keeps a head: someone has to own it and assign its managers.
			if (!input.isManager && wasHead) {
				ensure(
					headsOf(unit.id).length > 1,
					`${unit.name} needs a head. Make someone else its head before removing ${person.name}.`,
				);
			}
			managers = input.isManager
				? [...others, { unitId: unit.id, userId: person.id, role }]
				: others;
			const verb =
				(wasHead && !input.isManager) || role === "head" ? "heads" : "manages";
			record({
				actorId: user.id,
				action: input.isManager ? "manager-added" : "manager-removed",
				provider: null,
				unitId: unit.id,
				aboutUserId: person.id,
				subject: unit.name,
				change: input.isManager
					? `${person.name} now ${verb} its budget`
					: `${person.name} no longer ${verb} its budget`,
			});
			notify(
				[person.id],
				"role-changed",
				input.isManager
					? `You now ${role === "head" ? "head" : "manage"} ${unit.name}'s AI budget`
					: `You no longer ${wasHead ? "head" : "manage"} ${unit.name}'s AI budget`,
				input.isManager
					? role === "head"
						? `${user.name} made you its head. You'll get its requests and alerts; its teams' managers stay with the admins.`
						: `${user.name} made you a budget manager. You'll get its requests and alerts.`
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
								? `Asked to raise by ${money.format(amount)} ${perCycle(cadenceOf(unitOf(subject.unitId)))}`
								: `Asked for ${money.format(amount)} until ${formatShortDate(rangeOf(unitOf(subject.unitId)).end)}`,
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
					: `${user.name} asks to raise ${unit.name} by ${money.format(amount)} ${input.kind === "raise" ? perCycle(cadenceOf(unit)) : `until ${formatShortDate(rangeOf(unit).end)}`}`,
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
				? `Your limit is higher ${perCycle(cadenceOf(subjectUnit(request)))} from now on.`
				: `Available right away, until ${formatShortDate(rangeOf(subjectUnit(request)).end)}.`),
		{ to: "request", requestId: request.id },
	);
}

/**
 * Changes how often a budget starts over, or the dates of a one-time one. Set where the
 * budget is defined (organization, departments) and the same on every provider.
 * Amounts follow so the money per month stays what it was: going from monthly to
 * quarterly triples the budget and every limit inside it.
 */
export function setUnitCycleMutationOptions() {
	return mutationOptions({
		mutationKey: [ROOT_KEY, "set-cycle"],
		mutationFn: async (input: {
			unitId: string;
			cadence: BudgetCadence;
			/** One-time only: the dates it runs between. */
			fixedPeriod: DateRange | null;
		}) => {
			await delay(250);
			const user = actingUser();
			const unit = unitOf(input.unitId);
			ensure(
				unit.kind !== "team",
				`${unit.name} follows its department's cycle.`,
			);
			ensure(
				user.isAdmin || permissionsIn(user, unit).canSetBudget,
				`You can't change ${unit.name}'s cycle.`,
			);
			const fixed = input.cadence === "one-time" ? input.fixedPeriod : null;
			if (input.cadence === "one-time") {
				ensure(Boolean(fixed), "Pick the dates it runs between.");
				ensure(
					Boolean(fixed && fixed.start <= fixed.end),
					"It has to end after it starts.",
				);
				ensure(
					Boolean(fixed && fixed.end >= TODAY),
					"Pick an end date from today on.",
				);
			}
			const before = toCycle(unit);
			const ratio =
				perMonth(unit.cadence, rangeOf(unit)) /
				perMonth(input.cadence, cycleContaining(input.cadence, TODAY, fixed));
			for (const provider of PROVIDERS) {
				inProvider(provider, () => {
					const own = unitOf(unit.id);
					// Only what runs on this cycle: the unit and the teams that follow it. A
					// department below an organization keeps its own.
					const inside = ledger.units.filter(
						(u) => cycleHolder(u).id === own.id,
					);
					for (const each of inside) {
						each.budget = round10(each.budget * ratio);
						each.topUp = round10(each.topUp * ratio);
					}
					own.cadence = input.cadence;
					own.fixedPeriod = fixed ? { ...fixed } : null;
					ledger.allocations = ledger.allocations.map((a) =>
						inside.some((u) => u.id === a.unitId)
							? {
									...a,
									limit: round10(a.limit * ratio),
									topUp: round10(a.topUp * ratio),
								}
							: a,
					);
				});
			}
			const after = toCycle(unitOf(unit.id));
			const names: Record<BudgetCadence, string> = {
				weekly: "weekly",
				monthly: "monthly",
				quarterly: "quarterly",
				yearly: "yearly",
				"one-time": "one-time",
			};
			const said = (cycle: BudgetCycle) =>
				cycle.cadence === "one-time"
					? `one-time (${cycle.label})`
					: names[cycle.cadence];
			record({
				actorId: user.id,
				action: "cycle-set",
				provider: null,
				unitId: unit.id,
				aboutUserId: null,
				subject: unit.name,
				change: `${said(before)} -> ${said(after)}`,
			});
			notify(
				managers
					.filter((m) => isInside(m.unitId, unit.id))
					.map((m) => m.userId),
				"budget-changed",
				`${unit.name}'s budget is now ${said(after)}`,
				`Changed by ${user.name}. Amounts were converted so the money per month stays the same.`,
				{ to: "unit", unitId: unit.id },
			);
		},
		onSuccess: (_data, _input, _onMutateResult, context) =>
			invalidateAll(context),
	});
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
