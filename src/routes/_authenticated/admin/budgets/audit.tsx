import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
	CalendarCogIcon,
	CircleCheckIcon,
	CircleXIcon,
	type LucideIcon,
	SearchIcon,
	SlidersHorizontalIcon,
	SplitIcon,
	UserCogIcon,
	WalletIcon,
} from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	auditLogQueryOptions,
	budgetSessionQueryOptions,
} from "@/lib/api/budgets/queries";
import type {
	AuditAction,
	AuditEntry,
	BudgetRole,
} from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { formatDateTime, formatMoney } from "./-shared/format";
import { HelpTip } from "./-shared/help-tip";
import { PersonAvatar } from "./-shared/meta";
import {
	isInPeriod,
	PeriodFilter,
	PeriodSearchSchema,
	periodOf,
} from "./-shared/period-filter";
import { PROVIDERS, providersOf } from "./-shared/providers";

/** Kinds of decision, as people look for them; each covers one or more actions. */
const KINDS = {
	requests: {
		label: "Request decisions",
		actions: ["request-approved", "request-denied"],
	},
	budgets: {
		label: "Budgets and limits",
		actions: ["budget-set", "budget-split", "limits-set", "cycle-set"],
	},
	rules: { label: "Rules", actions: ["rules-set"] },
	managers: {
		label: "Managers",
		actions: ["manager-added", "manager-removed"],
	},
} satisfies Record<string, { label: string; actions: AuditAction[] }>;

type Kind = keyof typeof KINDS;
const KIND_ORDER: Kind[] = ["requests", "budgets", "rules", "managers"];

const AuditSearchSchema = z
	.object({
		kind: z.enum(["requests", "budgets", "rules", "managers"]).optional(),
		/** Matches who decided, who or what it was about, and the note. */
		q: z.string().optional(),
	})
	.extend(PeriodSearchSchema.shape);

export const Route = createFileRoute("/_authenticated/admin/budgets/audit")({
	validateSearch: AuditSearchSchema,
	loader: ({ context: { queryClient } }) =>
		Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			queryClient.ensureQueryData(auditLogQueryOptions()),
		]),
	head: () => ({
		meta: seo({
			title: "Budget audit log",
			description: "Every budget decision: who made it, when, and why.",
		}),
	}),
	component: Audit,
});

const ACTIONS: Record<
	AuditAction,
	{ label: string; icon: LucideIcon; className: string }
> = {
	"request-approved": {
		label: "Approved",
		icon: CircleCheckIcon,
		className: "bg-success-soft text-success-foreground",
	},
	"request-denied": {
		label: "Denied",
		icon: CircleXIcon,
		className: "bg-destructive-soft text-destructive-foreground",
	},
	"budget-set": {
		label: "Budget",
		icon: WalletIcon,
		className: "bg-control text-foreground",
	},
	"budget-split": {
		label: "Split",
		icon: SplitIcon,
		className: "bg-control text-foreground",
	},
	"limits-set": {
		label: "Limit",
		icon: WalletIcon,
		className: "bg-control text-foreground",
	},
	"cycle-set": {
		label: "Cycle",
		icon: CalendarCogIcon,
		className: "bg-control text-foreground",
	},
	"rules-set": {
		label: "Rules",
		icon: SlidersHorizontalIcon,
		className: "bg-control text-foreground",
	},
	"manager-added": {
		label: "Manager added",
		icon: UserCogIcon,
		className: "bg-control text-foreground",
	},
	"manager-removed": {
		label: "Manager removed",
		icon: UserCogIcon,
		className: "bg-control text-foreground",
	},
};

/** Says, in the user's terms, why they see what they see. */
const SCOPE: Record<BudgetRole, string> = {
	admin: "As an admin you see every decision in the organization.",
	"department-manager":
		"You see decisions in your department and its teams, and about you.",
	"department-head":
		"You see decisions in your department and its teams, and about you.",
	"team-manager": "You see decisions in your team, and about you.",
	"group-manager": "You see decisions in your groups, and about you.",
	member:
		"You see decisions about your own requests and limits, and those of people who report to you.",
};

function matches(entry: AuditEntry, q: string): boolean {
	const needle = q.trim().toLowerCase();
	if (!needle) return true;
	return [entry.actor.name, entry.subject, entry.unitName, entry.note ?? ""]
		.join(" ")
		.toLowerCase()
		.includes(needle);
}

/**
 * Every budget decision the user may see, newest first: request approvals and denials,
 * and changes to budgets, limits, rules and managers. Read-only, never edited.
 */
function Audit() {
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const { data: entries } = useSuspenseQuery(auditLogQueryOptions());
	const picked = providersOf(search.provider);

	const period = periodOf(search);
	const kindActions: AuditAction[] | undefined = search.kind
		? KINDS[search.kind].actions
		: undefined;
	const shown = entries.filter(
		(entry) =>
			// Shared changes (managers) belong to every provider.
			(!picked || entry.provider === null || picked.includes(entry.provider)) &&
			(!kindActions || kindActions.includes(entry.action)) &&
			isInPeriod(entry.at, period) &&
			matches(entry, search.q ?? ""),
	);
	const isFiltered = Boolean(search.kind || search.q || period);

	function update(next: Partial<z.infer<typeof AuditSearchSchema>>) {
		void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true });
	}

	return (
		<div
			className="@container flex flex-col gap-4 px-6 py-5"
			data-testid="audit"
		>
			<h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
				Audit log
				<HelpTip label="About the audit log">
					{SCOPE[session.role]} Entries can't be edited or removed.
				</HelpTip>
			</h2>

			<div
				className="flex flex-wrap items-center gap-2"
				data-testid="audit-filters"
			>
				<div className="relative w-64">
					<SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
					<Input
						type="search"
						aria-label="Search the log"
						placeholder="Search people, budgets, notes"
						value={search.q ?? ""}
						onChange={(event) => update({ q: event.target.value || undefined })}
						className="h-8 pl-8 text-sm"
						data-testid="audit-search"
					/>
				</div>
				<Select
					items={[
						{ value: "all", label: "Every decision" },
						...KIND_ORDER.map((kind) => ({
							value: kind,
							label: KINDS[kind].label,
						})),
					]}
					value={search.kind ?? "all"}
					onValueChange={(value) => {
						const parsed = AuditSearchSchema.shape.kind.safeParse(value);
						update({ kind: parsed.success ? parsed.data : undefined });
					}}
				>
					<SelectTrigger
						size="sm"
						aria-label="Kind of decision"
						className="w-48"
						data-testid="audit-kind"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">Every decision</SelectItem>
						{KIND_ORDER.map((kind) => (
							<SelectItem key={kind} value={kind}>
								{KINDS[kind].label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<PeriodFilter
					value={period}
					presets={[
						"7d",
						"30d",
						"this-month",
						"last-month",
						"this-quarter",
						"this-year",
					]}
					today={session.today}
					onChange={(next) => update({ from: next?.start, to: next?.end })}
					testId="audit-period"
				/>
				{isFiltered ? (
					<Button
						variant="ghost"
						size="sm"
						onClick={() =>
							update({
								kind: undefined,
								q: undefined,
								from: undefined,
								to: undefined,
							})
						}
					>
						Clear
					</Button>
				) : null}
				<span className="ml-auto text-xs text-muted-foreground tabular-nums">
					{shown.length} {shown.length === 1 ? "entry" : "entries"}
				</span>
			</div>

			{shown.length === 0 ? (
				<p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
					{entries.length === 0
						? "No decisions yet that you can see."
						: "Nothing matches. Clear a filter to see more."}
				</p>
			) : (
				<table
					className="w-full border-separate border-spacing-0 text-sm"
					data-testid="audit-table"
				>
					<thead>
						<tr className="text-left text-xs text-muted-foreground">
							<th scope="col" className={cn(headClassName, "w-36")}>
								When
							</th>
							<th scope="col" className={cn(headClassName, "w-44")}>
								Decided by
							</th>
							<th scope="col" className={cn(headClassName, "w-36")}>
								Decision
							</th>
							<th scope="col" className={headClassName}>
								About
							</th>
							<th
								scope="col"
								className={cn(headClassName, "hidden w-24 @3xl:table-cell")}
							>
								Provider
							</th>
							<th scope="col" className={cn(headClassName, "w-48")}>
								Change
							</th>
							<th
								scope="col"
								className={cn(headClassName, "hidden @5xl:table-cell")}
							>
								Note
							</th>
						</tr>
					</thead>
					<tbody>
						{shown.map((entry) => (
							<AuditRow key={entry.id} entry={entry} />
						))}
					</tbody>
				</table>
			)}
		</div>
	);
}

const headClassName = "border-b border-border px-2 py-1.5 font-normal";
const cellClassName = "border-b border-border px-2 py-2.5 align-top";

function AuditRow({ entry }: { entry: AuditEntry }) {
	const action = ACTIONS[entry.action];
	const Icon = action.icon;
	return (
		<tr data-testid="audit-row">
			<td
				className={cn(
					cellClassName,
					"text-xs whitespace-nowrap text-muted-foreground tabular-nums",
				)}
			>
				<time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
			</td>
			<td className={cellClassName}>
				<span className="flex min-w-0 items-center gap-2">
					<PersonAvatar person={entry.actor} size="sm" />
					<span className="truncate">{entry.actor.name}</span>
				</span>
			</td>
			<td className={cellClassName}>
				<span
					className={cn(
						"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
						action.className,
					)}
				>
					<Icon className="size-3" aria-hidden />
					{action.label}
				</span>
			</td>
			<td className={cellClassName}>
				<span className="flex flex-col">
					{entry.requestId ? (
						<Link
							to="/admin/budgets/requests"
							search={{ request: entry.requestId, show: "all" }}
							className="w-fit hover:underline"
						>
							{entry.subject}
						</Link>
					) : (
						<span>{entry.subject}</span>
					)}
					{/* Below @5xl the note column is gone; it moves under the subject. */}
					{entry.note ? (
						<span className="text-xs text-muted-foreground @5xl:hidden">
							"{entry.note}"
						</span>
					) : null}
				</span>
			</td>
			<td className={cn(cellClassName, "hidden text-xs @3xl:table-cell")}>
				{entry.provider ? PROVIDERS[entry.provider].label : "All"}
			</td>
			<td className={cn(cellClassName, "tabular-nums")}>
				<span className="flex flex-col">
					<span>{entry.change}</span>
					{entry.asked !== null ? (
						<span className="text-xs text-muted-foreground">
							Asked {formatMoney(entry.asked)}
							{entry.granted !== null && entry.granted > 0
								? `, granted ${formatMoney(entry.granted)}`
								: ""}
						</span>
					) : null}
				</span>
			</td>
			<td
				className={cn(
					cellClassName,
					"hidden text-text-secondary @5xl:table-cell",
				)}
			>
				{entry.note ?? <span className="text-muted-foreground">-</span>}
			</td>
		</tr>
	);
}
