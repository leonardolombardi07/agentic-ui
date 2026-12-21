import { useSuspenseQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import { cn } from "cn";
import {
	ArrowDownIcon,
	ArrowUpIcon,
	ChevronsUpDownIcon,
	SearchIcon,
	UsersIcon,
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
import { addDays, formatShortDate } from "@/lib/api/budgets/cycles";
import {
	budgetSessionQueryOptions,
	peopleBudgetsQueryOptions,
} from "@/lib/api/budgets/queries";
import type { PersonBudget } from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import {
	formatMoney,
	formatPercent,
	type Health,
	healthOf,
} from "./-shared/format";
import { HelpTip } from "./-shared/help-tip";
import { HealthBadge, PersonAvatar, UsageMeter } from "./-shared/meta";
import { ProviderLogo } from "./-shared/provider-logo";
import {
	DEFAULT_PROVIDER,
	PROVIDERS,
	providersLabel,
	providersOf,
	useProviders,
} from "./-shared/providers";

const SortSchema = z.enum(["name", "used", "spent", "limit", "left"]);
type Sort = z.infer<typeof SortSchema>;

const StatusSchema = z.enum(["healthy", "watch", "over"]);

/** Every filter lives in the URL, so a view can be shared and survives a reload. */
const UsersSearchSchema = z.object({
	/** Matches a name or an email. */
	q: z.string().optional(),
	department: z.string().optional(),
	/** Only within the department picked, when there is one. */
	team: z.string().optional(),
	status: StatusSchema.optional(),
	sort: SortSchema.optional(),
	/** Absent: the sort's natural order (most used first, names A to Z). */
	dir: z.enum(["asc", "desc"]).optional(),
});
type UsersSearch = z.infer<typeof UsersSearchSchema>;

export const Route = createFileRoute("/_authenticated/admin/budgets/users")({
	validateSearch: UsersSearchSchema,
	loaderDeps: ({ search }) => ({
		provider: search.provider,
		providers: providersOf(search.provider) ?? [DEFAULT_PROVIDER],
	}),
	loader: async ({ context: { queryClient }, deps }) => {
		const [session] = await Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			queryClient.ensureQueryData(peopleBudgetsQueryOptions(deps.providers)),
		]);
		// A list of other people's limits: only for those who manage some.
		if (!session.managesAnything) {
			throw redirect({
				to: "/admin/budgets/mine",
				search: { provider: deps.provider },
				replace: true,
			});
		}
	},
	head: () => ({
		meta: seo({
			title: "AI budgets by user",
			description: "Every person's limit, spend and status, with filters.",
		}),
	}),
	component: Users,
});

const STATUS_LABELS: Record<Health, string> = {
	healthy: "On track",
	watch: "Watch",
	over: "Over pace",
};

function usedOf(row: PersonBudget): number {
	return row.limit > 0 ? row.spent / row.limit : row.spent > 0 ? 1 : 0;
}

const SORTERS: Record<Sort, (a: PersonBudget, b: PersonBudget) => number> = {
	name: (a, b) => a.person.name.localeCompare(b.person.name),
	used: (a, b) => usedOf(a) - usedOf(b),
	spent: (a, b) => a.spent - b.spent,
	limit: (a, b) => a.limit - b.limit,
	left: (a, b) => a.limit - a.spent - (b.limit - b.spent),
};

/** Names read A to Z first; amounts biggest first. */
function naturalDir(sort: Sort): "asc" | "desc" {
	return sort === "name" ? "asc" : "desc";
}

/**
 * Everyone whose limit the user can see, one row per person and provider: a table to
 * scan, sort and filter, where Usage is for the shape of spend over time. Filters follow
 * what the organization has: no department filter for someone who sees one department,
 * and no team column or filter until teams exist, since people may sit right in their
 * department.
 */
function Users() {
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const providers = useProviders();
	const { data: rows } = useSuspenseQuery(peopleBudgetsQueryOptions(providers));

	const departments = uniqueBy(
		rows.map((row) => row.department),
		(d) => d.id,
	).sort((a, b) => a.name.localeCompare(b.name));
	const teamsInScope = uniqueBy(
		rows
			.filter(
				(row) => !search.department || row.department.id === search.department,
			)
			.flatMap((row) => (row.team ? [row.team] : [])),
		(t) => t.id,
	).sort((a, b) => a.name.localeCompare(b.name));
	const hasTeams = rows.some((row) => row.team !== null);
	const showsProvider = providers.length > 1;

	const query = search.q?.trim().toLowerCase() ?? "";
	const filtered = rows.filter(
		(row) =>
			(!query ||
				row.person.name.toLowerCase().includes(query) ||
				row.person.email.toLowerCase().includes(query)) &&
			(!search.department || row.department.id === search.department) &&
			(!search.team || row.team?.id === search.team) &&
			(!search.status ||
				healthOf(row.spent, row.limit, row.cycle) === search.status),
	);
	const sort = search.sort ?? "used";
	const dir = search.dir ?? naturalDir(sort);
	const sorted = [...filtered].sort((a, b) => {
		const order = SORTERS[sort](a, b) || SORTERS.name(a, b);
		return dir === "asc" ? order : -order;
	});
	const people = new Set(filtered.map((row) => row.person.id)).size;
	const spent = filtered.reduce((sum, row) => sum + row.spent, 0);
	const limit = filtered.reduce((sum, row) => sum + row.limit, 0);
	const isFiltered = Boolean(
		search.q || search.department || search.team || search.status,
	);

	function update(next: Partial<UsersSearch>) {
		void navigate({
			search: (prev) => ({ ...prev, ...next }),
			replace: true,
		});
	}

	function sortBy(next: Sort) {
		// The same header flips the order; a new one starts in its natural order.
		const nextDir =
			next === sort ? (dir === "asc" ? "desc" : "asc") : naturalDir(next);
		update({
			sort: next === "used" ? undefined : next,
			dir: nextDir === naturalDir(next) ? undefined : nextDir,
		});
	}

	return (
		<div
			className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 py-5"
			data-testid="users"
		>
			<div className="flex flex-col gap-0.5">
				<h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
					By user
					<span className="font-normal text-muted-foreground">
						{providersLabel(providers)}
					</span>
					<HelpTip label="About this list">
						Everyone whose limit you can see, this cycle.
						{showsProvider
							? " Each provider is a limit of its own, so a person has one row per provider."
							: ""}{" "}
						Open a row to change that limit.
					</HelpTip>
				</h2>
				<p className="text-sm text-muted-foreground">
					{people} {people === 1 ? "person" : "people"} - {formatMoney(spent)}{" "}
					spent of {formatMoney(limit)}
				</p>
			</div>

			{/* One row of filters above everything they change. */}
			<div
				className="flex flex-wrap items-center gap-2"
				data-testid="users-filters"
			>
				<div className="relative w-64">
					<SearchIcon
						aria-hidden
						className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
					/>
					<Input
						type="search"
						value={search.q ?? ""}
						onChange={(event) => update({ q: event.target.value || undefined })}
						placeholder="Search by name or email"
						aria-label="Search people"
						className="h-8 pl-8"
						data-testid="users-search"
					/>
				</div>
				{departments.length > 1 ? (
					<FilterSelect
						label="Department"
						allLabel="All departments"
						value={search.department}
						options={departments.map((d) => ({ value: d.id, label: d.name }))}
						onChange={(value) =>
							// A team from another department would silently empty the table.
							update({ department: value, team: undefined })
						}
						testId="users-department"
					/>
				) : null}
				{/* Only teams in the department picked; none to pick, no filter. */}
				{teamsInScope.length > 0 ? (
					<FilterSelect
						label="Team"
						allLabel="All teams"
						value={search.team}
						options={teamsInScope.map((t) => ({ value: t.id, label: t.name }))}
						onChange={(value) => update({ team: value })}
						testId="users-team"
					/>
				) : null}
				<FilterSelect
					label="Status"
					allLabel="Any status"
					value={search.status}
					options={StatusSchema.options.map((status) => ({
						value: status,
						label: STATUS_LABELS[status],
					}))}
					onChange={(value) =>
						update({ status: StatusSchema.safeParse(value).data })
					}
					testId="users-status"
				/>
				{isFiltered ? (
					<Button
						variant="ghost"
						size="sm"
						onClick={() =>
							update({
								q: undefined,
								department: undefined,
								team: undefined,
								status: undefined,
							})
						}
						data-testid="users-clear"
					>
						Clear filters
					</Button>
				) : null}
			</div>

			{sorted.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center">
					<UsersIcon className="size-6 text-text-dim" />
					<p className="text-sm text-muted-foreground">
						{isFiltered
							? "Nobody matches these filters."
							: "Nobody has a limit you can see yet."}
					</p>
				</div>
			) : (
				<div className="overflow-x-auto rounded-xl border border-border bg-card">
					<table
						className="w-full min-w-[880px] text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap"
						data-testid="users-table"
					>
						<thead>
							<tr className="border-b border-border text-left text-xs text-muted-foreground">
								<SortHeader
									label="Person"
									sort="name"
									current={sort}
									dir={dir}
									onSort={sortBy}
								/>
								<th className="px-3 py-2 font-medium">
									{hasTeams ? "Department / team" : "Department"}
								</th>
								{showsProvider ? (
									<th className="px-3 py-2 font-medium">Provider</th>
								) : null}
								<SortHeader
									label="Used"
									sort="used"
									current={sort}
									dir={dir}
									onSort={sortBy}
									className="w-40"
								/>
								<SortHeader
									label="Spent"
									sort="spent"
									current={sort}
									dir={dir}
									onSort={sortBy}
									isNumeric
								/>
								<SortHeader
									label="Limit"
									sort="limit"
									current={sort}
									dir={dir}
									onSort={sortBy}
									isNumeric
								/>
								<SortHeader
									label="Left"
									sort="left"
									current={sort}
									dir={dir}
									onSort={sortBy}
									isNumeric
								/>
								<th className="px-3 py-2 font-medium">Status</th>
								<th className="px-3 py-2 font-medium">Resets</th>
							</tr>
						</thead>
						<tbody>
							{sorted.map((row) => (
								<Row
									key={`${row.provider}:${row.unitId}:${row.person.id}`}
									row={row}
									hasTeams={hasTeams}
									showsProvider={showsProvider}
								/>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}

function Row({
	row,
	hasTeams,
	showsProvider,
}: {
	row: PersonBudget;
	hasTeams: boolean;
	showsProvider: boolean;
}) {
	const left = row.limit - row.spent;
	const { cycle } = row;
	return (
		<tr
			className="border-b border-border last:border-0 hover:bg-accent/50"
			data-testid="users-row"
			data-user-id={row.person.id}
			data-provider={row.provider}
		>
			<td className="px-3 py-2">
				<div className="flex items-center gap-2.5">
					<PersonAvatar person={row.person} size="sm" />
					<div className="flex min-w-0 flex-col">
						<Link
							to="/admin/budgets/allocation"
							// Opens the budget the limit belongs to, on this row's provider.
							search={{ unit: row.unitId, provider: row.provider }}
							className="truncate font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-1 focus-visible:ring-ring"
							data-testid="users-row-open"
						>
							{row.person.name}
						</Link>
						<span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
							{row.person.title}
							{row.isManager ? " - manager" : ""}
							{row.openRequests > 0 ? (
								<Link
									to="/admin/budgets/requests"
									search={{ provider: row.provider }}
									className="rounded-full bg-warning-soft px-1.5 text-[11px] font-medium text-warning outline-none focus-visible:ring-1 focus-visible:ring-ring"
									data-testid="users-row-requests"
								>
									{row.openRequests} open
								</Link>
							) : null}
						</span>
					</div>
				</div>
			</td>
			<td className="px-3 py-2">
				<span className="flex flex-col">
					<span className="text-text-secondary">{row.department.name}</span>
					{hasTeams ? (
						<span className="text-xs text-muted-foreground">
							{row.team?.name ?? "No team"}
						</span>
					) : null}
				</span>
			</td>
			{showsProvider ? (
				<td className="px-3 py-2">
					<span className="flex items-center gap-1.5 text-text-secondary">
						<ProviderLogo provider={row.provider} />
						{PROVIDERS[row.provider].label}
					</span>
				</td>
			) : null}
			<td className="px-3 py-2">
				<div className="flex items-center gap-2">
					<UsageMeter
						size="sm"
						spent={row.spent}
						limit={row.limit}
						cycle={cycle}
						className="w-24 shrink-0"
					/>
					<span className="w-10 text-right text-xs tabular-nums text-text-secondary">
						{formatPercent(usedOf(row))}
					</span>
				</div>
			</td>
			<td className="px-3 py-2 text-right tabular-nums">
				{formatMoney(row.spent)}
			</td>
			<td className="px-3 py-2 text-right tabular-nums">
				{formatMoney(row.limit)}
				{row.topUp > 0 ? (
					<span className="block text-[11px] text-muted-foreground">
						incl. {formatMoney(row.topUp)} top-up
					</span>
				) : null}
			</td>
			<td
				className={cn(
					"px-3 py-2 text-right tabular-nums",
					left < 0 && "text-destructive-foreground",
				)}
			>
				{formatMoney(left)}
			</td>
			<td className="px-3 py-2">
				<HealthBadge spent={row.spent} limit={row.limit} cycle={cycle} />
			</td>
			<td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">
				{cycle.cadence === "one-time"
					? `Ends ${formatShortDate(cycle.end)}`
					: formatShortDate(addDays(cycle.end, 1))}
			</td>
		</tr>
	);
}

/** A column header that sorts, saying its order to screen readers. */
function SortHeader({
	label,
	sort,
	current,
	dir,
	onSort,
	isNumeric = false,
	className,
}: {
	label: string;
	sort: Sort;
	current: Sort;
	dir: "asc" | "desc";
	onSort: (sort: Sort) => void;
	isNumeric?: boolean;
	className?: string;
}) {
	const isActive = sort === current;
	const Icon = !isActive
		? ChevronsUpDownIcon
		: dir === "asc"
			? ArrowUpIcon
			: ArrowDownIcon;
	return (
		<th
			aria-sort={
				isActive ? (dir === "asc" ? "ascending" : "descending") : undefined
			}
			className={cn(
				"px-3 py-2 font-medium",
				isNumeric && "text-right",
				className,
			)}
		>
			<button
				type="button"
				onClick={() => onSort(sort)}
				className={cn(
					"inline-flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
					isActive && "text-foreground",
				)}
				data-testid={`users-sort-${sort}`}
			>
				{label}
				<Icon className="size-3" aria-hidden />
			</button>
		</th>
	);
}

/** A filter that is a choice of one, with "all" first. Undefined means all. */
function FilterSelect({
	label,
	allLabel,
	value,
	options,
	onChange,
	testId,
}: {
	label: string;
	allLabel: string;
	value: string | undefined;
	options: { value: string; label: string }[];
	onChange: (value: string | undefined) => void;
	testId: string;
}) {
	return (
		<Select
			items={[{ value: "all", label: allLabel }, ...options]}
			value={value ?? "all"}
			onValueChange={(next) =>
				onChange(next === "all" || next === null ? undefined : next)
			}
		>
			<SelectTrigger
				size="sm"
				aria-label={label}
				className="w-44"
				data-testid={testId}
			>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value="all">{allLabel}</SelectItem>
				{options.map((option) => (
					<SelectItem key={option.value} value={option.value}>
						{option.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

function uniqueBy<T>(items: T[], keyOf: (item: T) => string): T[] {
	const seen = new Map<string, T>();
	for (const item of items) {
		const key = keyOf(item);
		if (!seen.has(key)) seen.set(key, item);
	}
	return [...seen.values()];
}
