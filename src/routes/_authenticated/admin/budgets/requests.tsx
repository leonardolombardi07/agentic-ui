import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useRef } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResizeHandle } from "@/components/ui/resize-handle";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	budgetRequestsQueryOptions,
	budgetSessionQueryOptions,
	requestTargetsQueryOptions,
} from "@/lib/api/budgets/queries";
import type { BudgetRequest, BudgetSession } from "@/lib/api/types/budgets";
import { resizeDrag } from "@/lib/resize-drag";
import { seo } from "@/lib/seo";
import { createPersistedStore } from "@/lib/store";
import { NewRequest } from "./-requests/new-request";
import { RequestDetail } from "./-requests/request-detail";
import {
	FIRST_DIR,
	RequestTable,
	type SortDir,
	type SortKey,
	sortRequests,
} from "./-requests/request-table";
import {
	isInPeriod,
	PeriodFilter,
	PeriodSearchSchema,
	periodOf,
} from "./-shared/period-filter";
import { DEFAULT_PROVIDER, providersOf } from "./-shared/providers";
import { isWaitingOnMe } from "./-shared/waiting";

const ShowSchema = z.enum(["open", "waiting", "decided", "mine", "all"]);
type Show = z.infer<typeof ShowSchema>;

const LevelSchema = z.enum(["person", "team", "group", "department"]);
type Level = z.infer<typeof LevelSchema>;

/** In the URL, so a notification or an email can link straight to a request or a view. */
const RequestsSearchSchema = z.object({
	/** The request open in the side panel. */
	request: z.string().optional(),
	/** With `request`: scroll to its decision (a partial grant from the list). */
	decide: z.boolean().optional(),
	/** Which requests the table lists. Everyone sees only what they may anyway. */
	show: ShowSchema.optional(),
	/** Only requests about this level: a person's limit, or a team's, group's or department's budget. */
	level: LevelSchema.optional(),
	/** Matches the requester, the unit or the reason. */
	q: z.string().optional(),
	/** When it was asked: `from` and `to`, both included. */
	...PeriodSearchSchema.shape,
	sort: z
		.enum(["requester", "provider", "amount", "usage", "status", "asked"])
		.optional(),
	dir: z.enum(["asc", "desc"]).optional(),
	/** Opens the "Ask for more" panel. */
	new: z.boolean().optional(),
	/** With `new`: which of the user's request targets to preselect. */
	target: z.number().int().min(0).optional(),
});

export const Route = createFileRoute("/_authenticated/admin/budgets/requests")({
	validateSearch: RequestsSearchSchema,
	// A request is for one provider: the form starts on the first one picked.
	loaderDeps: ({ search }) => ({
		provider: providersOf(search.provider)?.[0] ?? DEFAULT_PROVIDER,
	}),
	loader: ({ context: { queryClient }, deps }) =>
		Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			queryClient.ensureQueryData(budgetRequestsQueryOptions()),
			queryClient.ensureQueryData(requestTargetsQueryOptions(deps.provider)),
		]),
	head: () => ({ meta: seo({ title: "Budget requests" }) }),
	component: Requests,
});

const MIN_WIDTH = 380;
const MAX_WIDTH = 760;
const DEFAULT_WIDTH = 520;

/** The side panel's width is a preference, like the Knowledge Base's panels. */
const panelStore = createPersistedStore({
	key: "budget-requests-panel-v1",
	schema: z.object({ width: z.number().min(MIN_WIDTH).max(MAX_WIDTH) }),
	initialState: { width: DEFAULT_WIDTH },
});

function setWidth(width: number) {
	panelStore.setState(() => ({
		width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)),
	}));
}

const SHOW_OPTIONS: { show: Show; label: string; reviewersOnly: boolean }[] = [
	{ show: "waiting", label: "Waiting on you", reviewersOnly: true },
	{ show: "open", label: "Open", reviewersOnly: false },
	{ show: "decided", label: "Decided", reviewersOnly: false },
	{ show: "mine", label: "Asked by you", reviewersOnly: false },
	{ show: "all", label: "All", reviewersOnly: false },
];

const LEVELS: { level: Level; label: string }[] = [
	{ level: "person", label: "People" },
	{ level: "team", label: "Teams" },
	{ level: "group", label: "Groups" },
	{ level: "department", label: "Departments" },
];

function shownBy(
	show: Show,
	requests: BudgetRequest[],
	session: BudgetSession,
): BudgetRequest[] {
	switch (show) {
		case "open":
			return requests.filter((request) => request.status === "pending");
		case "waiting":
			return requests.filter(isWaitingOnMe);
		case "decided":
			return requests.filter((request) => request.status !== "pending");
		case "mine":
			return requests.filter(
				(request) => request.requester.id === session.user.id,
			);
		case "all":
			return requests;
	}
}

function matches(request: BudgetRequest, query: string): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return [request.requester.name, request.unitName, request.reason].some(
		(text) => text.toLowerCase().includes(needle),
	);
}

/**
 * Requests for more budget as one table: who asked, for which AI budget, how much and
 * where it stands. Views, filters and sorting live in the URL. Managers approve or deny
 * from the row, with an optional note; the open request (or the form to ask for more)
 * slides in beside the table.
 */
function Requests() {
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const { data: requests } = useSuspenseQuery(budgetRequestsQueryOptions());
	const picked = providersOf(search.provider);
	const formProvider = picked?.[0] ?? DEFAULT_PROVIDER;
	const { data: targets } = useSuspenseQuery(
		requestTargetsQueryOptions(formProvider),
	);
	const width = panelStore.useStore((state) => state.width);
	const widthAtDragStart = useRef(width);

	/* Line managers count as reviewers: a request can wait on their view. */
	const isReviewer = requests.some(
		(request) => request.canDecide || request.canWeighIn,
	);
	const waitingCount = shownBy("waiting", requests, session).length;
	const show = search.show ?? "open";
	const sort: SortKey =
		search.sort ?? (show === "decided" ? "asked" : "status");
	const dir: SortDir =
		search.dir ??
		(search.sort || show !== "decided" ? FIRST_DIR[sort] : "desc");
	// The provider switcher above filters too, but it has its own "All": not a filter to clear here.
	const period = periodOf(search);
	const isFiltered = Boolean(search.level || search.q || period);
	const rows = sortRequests(
		shownBy(show, requests, session).filter(
			(request) =>
				(!picked || picked.includes(request.provider)) &&
				(!search.level || request.level === search.level) &&
				isInPeriod(request.createdAt, period) &&
				matches(request, search.q ?? ""),
		),
		sort,
		dir,
	);
	const open = search.request
		? requests.find((request) => request.id === search.request)
		: undefined;
	const isPanelOpen = Boolean(search.new) || Boolean(open);

	function closePanel() {
		void navigate({
			search: (prev) => ({
				...prev,
				request: undefined,
				decide: undefined,
				new: undefined,
				target: undefined,
			}),
		});
	}

	return (
		<div className="flex h-full min-h-0" data-testid="budget-requests">
			<div className="flex min-w-80 flex-1 flex-col">
				<div className="flex shrink-0 flex-col gap-3 px-4 pt-4 pb-3">
					<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
						<h2 className="text-base font-semibold tracking-tight">Requests</h2>
						<nav
							aria-label="Which requests"
							className="flex flex-wrap items-center gap-1"
						>
							{SHOW_OPTIONS.filter(
								(option) => isReviewer || !option.reviewersOnly,
							).map((option) => {
								const isActive = option.show === show;
								return (
									<Link
										key={option.show}
										from="/admin/budgets/requests"
										to="/admin/budgets/requests"
										search={(prev) => ({
											...prev,
											show: option.show,
											sort: undefined,
											dir: undefined,
										})}
										aria-current={isActive ? "page" : undefined}
										className={cn(
											"flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-3 text-xs text-muted-foreground outline-none transition-colors duration-120 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
											isActive &&
												"border-foreground/30 bg-accent text-foreground",
										)}
										data-testid={`requests-show-${option.show}`}
									>
										{option.label}
										{option.show === "waiting" && waitingCount > 0 ? (
											<span className="rounded-full bg-warning px-1.5 text-[11px] font-semibold text-neutral-950 tabular-nums">
												{waitingCount}
											</span>
										) : null}
									</Link>
								);
							})}
						</nav>
						<div className="flex-1" />
						<Button
							size="sm"
							variant="brand"
							disabled={targets.length === 0}
							onClick={() =>
								void navigate({
									search: (prev) => ({
										...prev,
										new: true,
										request: undefined,
										decide: undefined,
									}),
								})
							}
							data-testid="requests-new"
						>
							<PlusIcon />
							Ask for more
						</Button>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<div className="relative w-full max-w-64 min-w-40 flex-1">
							<SearchIcon
								aria-hidden
								className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
							/>
							<Input
								type="search"
								aria-label="Search requests"
								placeholder="Search people, units, reasons"
								value={search.q ?? ""}
								onChange={(event) =>
									void navigate({
										replace: true,
										search: (prev) => ({
											...prev,
											q: event.target.value || undefined,
										}),
									})
								}
								className="h-8 pl-8 text-sm"
								data-testid="requests-search"
							/>
						</div>
						<Select
							items={[
								{ value: "all", label: "All levels" },
								...LEVELS.map((option) => ({
									value: option.level,
									label: option.label,
								})),
							]}
							value={search.level ?? "all"}
							onValueChange={(value) => {
								const parsed = LevelSchema.safeParse(value);
								void navigate({
									search: (prev) => ({
										...prev,
										level: parsed.success ? parsed.data : undefined,
									}),
								});
							}}
						>
							<SelectTrigger
								size="sm"
								aria-label="Level"
								className="w-36"
								data-testid="requests-filter-level"
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">All levels</SelectItem>
								{LEVELS.map((option) => (
									<SelectItem key={option.level} value={option.level}>
										{option.label}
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
							]}
							today={session.today}
							onChange={(next) =>
								void navigate({
									search: (prev) => ({
										...prev,
										from: next?.start,
										to: next?.end,
									}),
									replace: true,
								})
							}
							testId="requests-filter-period"
						/>
						{isFiltered ? (
							<Button
								size="sm"
								variant="ghost"
								onClick={() =>
									void navigate({
										search: (prev) => ({
											...prev,
											level: undefined,
											q: undefined,
											from: undefined,
											to: undefined,
										}),
									})
								}
								data-testid="requests-clear-filters"
							>
								<XIcon />
								Clear
							</Button>
						) : null}
						<span className="ml-auto text-xs text-muted-foreground tabular-nums">
							{rows.length} {rows.length === 1 ? "request" : "requests"}
						</span>
					</div>
				</div>
				<div className="@container relative min-h-0 flex-1 overflow-y-auto">
					{rows.length === 0 ? (
						<p
							className="m-4 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground"
							data-testid="requests-empty"
						>
							{isFiltered
								? "No requests match these filters."
								: show === "waiting"
									? "Nothing waits on you. You're all caught up."
									: "No requests here yet."}
						</p>
					) : (
						<RequestTable
							session={session}
							requests={rows}
							sort={sort}
							dir={dir}
							openId={open?.id}
							onSort={(nextSort, nextDir) =>
								void navigate({
									replace: true,
									search: (prev) => ({ ...prev, sort: nextSort, dir: nextDir }),
								})
							}
							onOpen={(requestId, decide) =>
								void navigate({
									search: (prev) => ({
										...prev,
										request: requestId,
										decide: decide || undefined,
										new: undefined,
									}),
								})
							}
						/>
					)}
				</div>
			</div>

			{isPanelOpen ? (
				<aside
					aria-label={search.new ? "Ask for more" : "Request"}
					// The table keeps at least its first columns in view: the panel gives way on narrow screens.
					className="relative flex max-w-[calc(100%-20rem)] shrink-0 border-l border-border bg-background"
					style={{ width }}
					data-testid="requests-panel"
				>
					<ResizeHandle
						aria-label="Resize the request panel"
						className="-left-[3.5px]"
						value={width}
						min={MIN_WIDTH}
						max={MAX_WIDTH}
						onResizeStart={() => {
							widthAtDragStart.current = panelStore.getState().width;
							resizeDrag.start();
						}}
						onResizeEnd={resizeDrag.end}
						// The handle is on the panel's left edge: dragging left widens it.
						onResize={(deltaX) => setWidth(widthAtDragStart.current - deltaX)}
						onKeyboardResize={(step) =>
							setWidth(panelStore.getState().width - step)
						}
						onReset={() => setWidth(DEFAULT_WIDTH)}
						data-testid="requests-panel-resize"
					/>
					<div className="@container relative min-w-0 flex-1 overflow-y-auto">
						{search.new ? (
							<NewRequest
								initialTargets={targets}
								initialProvider={formProvider}
								initialTarget={search.target ?? 0}
								onClose={closePanel}
								onCreated={(id) =>
									void navigate({
										search: (prev) => ({
											...prev,
											new: undefined,
											target: undefined,
											request: id,
										}),
									})
								}
							/>
						) : open ? (
							<RequestDetail
								key={open.id}
								session={session}
								request={open}
								focusDecision={Boolean(search.decide)}
								onClose={closePanel}
							/>
						) : null}
					</div>
				</aside>
			) : null}
		</div>
	);
}
