import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
	ArrowDownIcon,
	ArrowUpIcon,
	ChevronsUpDownIcon,
	MessageSquareTextIcon,
	UserRoundIcon,
} from "lucide-react";
import type { MouseEvent } from "react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BudgetRequest, BudgetSession } from "@/lib/api/types/budgets";
import {
	formatMoney,
	formatPercent,
	formatRelative,
	perCycle,
} from "../-shared/format";
import { PersonAvatar, UNIT_KIND_ICONS, UsageMeter } from "../-shared/meta";
import { PROVIDER_ORDER, PROVIDERS } from "../-shared/providers";
import { STAGE_ORDER } from "../-shared/request-stages";
import { StatusLine } from "../-shared/request-status";
import { isWaitingOnMe } from "../-shared/waiting";
import { QuickDecision } from "./quick-decision";

export type SortKey =
	| "requester"
	| "provider"
	| "amount"
	| "usage"
	| "status"
	| "asked";
export type SortDir = "asc" | "desc";

/**
 * Where a request stands, for sorting: what waits on the user first, then the review
 * stages in order, then the outcomes.
 */
function statusRank(request: BudgetRequest): number {
	if (request.status !== "pending")
		return 10 + ["approved", "denied", "cancelled"].indexOf(request.status);
	return (isWaitingOnMe(request) ? 0 : 5) + STAGE_ORDER.indexOf(request.stage);
}

function usageOf(request: BudgetRequest): number {
	return request.current.limit > 0
		? request.current.spent / request.current.limit
		: 1;
}

const COMPARE: Record<SortKey, (a: BudgetRequest, b: BudgetRequest) => number> =
	{
		requester: (a, b) => a.requester.name.localeCompare(b.requester.name),
		provider: (a, b) =>
			PROVIDER_ORDER.indexOf(a.provider) - PROVIDER_ORDER.indexOf(b.provider),
		amount: (a, b) => a.amount - b.amount,
		usage: (a, b) => usageOf(a) - usageOf(b),
		status: (a, b) => statusRank(a) - statusRank(b),
		asked: (a, b) => a.createdAt.localeCompare(b.createdAt),
	};

/** Sorted by `key`, oldest first as the tie-breaker, so equal rows never jump around. */
export function sortRequests(
	requests: BudgetRequest[],
	key: SortKey,
	dir: SortDir,
): BudgetRequest[] {
	const sign = dir === "asc" ? 1 : -1;
	return [...requests].sort(
		(a, b) => sign * COMPARE[key](a, b) || COMPARE.asked(a, b),
	);
}

/** What a click on a header sorts by first: biggest and most urgent on top. */
export const FIRST_DIR: Record<SortKey, SortDir> = {
	requester: "asc",
	provider: "asc",
	amount: "desc",
	usage: "desc",
	status: "asc",
	asked: "asc",
};

type Column = {
	key: SortKey;
	label: string;
	/** Container width below which the column hides, so the table never scrolls sideways. */
	className?: string;
	align?: "end";
};

const COLUMNS: Column[] = [
	{ key: "requester", label: "Requester" },
	{ key: "provider", label: "Provider", className: "hidden @2xl:table-cell" },
	{ key: "amount", label: "Ask", align: "end" },
	{ key: "usage", label: "Usage", className: "hidden @4xl:table-cell" },
	{ key: "status", label: "Status", className: "hidden @xl:table-cell" },
	{ key: "asked", label: "Asked", className: "hidden @lg:table-cell" },
];

/**
 * Every request the user can see, one per row: who asked, on which provider, how much,
 * how much of the limit is spent, where it stands and since when. Any column sorts; a
 * row opens the request beside the table, and approving or denying needs no opening.
 */
export function RequestTable({
	session,
	requests,
	sort,
	dir,
	openId,
	onSort,
	onOpen,
}: {
	session: BudgetSession;
	requests: BudgetRequest[];
	sort: SortKey;
	dir: SortDir;
	openId: string | undefined;
	onSort: (key: SortKey, dir: SortDir) => void;
	onOpen: (requestId: string, decide?: boolean) => void;
}) {
	const showsActions = requests.some(
		(request) => request.status === "pending" && request.canDecide,
	);

	return (
		<table className="w-full table-fixed border-separate border-spacing-0 text-sm">
			<thead className="sticky top-0 z-10 bg-background">
				<tr>
					{COLUMNS.map((column) => {
						const isSorted = column.key === sort;
						const SortIcon = isSorted
							? dir === "asc"
								? ArrowUpIcon
								: ArrowDownIcon
							: ChevronsUpDownIcon;
						return (
							<th
								key={column.key}
								scope="col"
								aria-sort={
									isSorted
										? dir === "asc"
											? "ascending"
											: "descending"
										: "none"
								}
								className={cn(
									"border-b border-border px-2 py-1.5 font-normal first:pl-4",
									column.key === "requester" && "w-[38%] @2xl:w-[30%]",
									column.key === "usage" && "w-48",
									column.key === "status" && "w-[22%]",
									column.key === "asked" && "w-24",
									column.key === "amount" && "w-28",
									column.key === "provider" && "w-24",
									column.className,
								)}
							>
								<button
									type="button"
									onClick={() =>
										onSort(
											column.key,
											isSorted
												? dir === "asc"
													? "desc"
													: "asc"
												: FIRST_DIR[column.key],
										)
									}
									className={cn(
										"-mx-1.5 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground outline-none transition-colors duration-120 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
										column.align === "end" && "ml-auto",
										isSorted && "text-foreground",
									)}
									data-testid={`requests-sort-${column.key}`}
								>
									{column.label}
									<SortIcon
										aria-hidden
										className={cn("size-3", !isSorted && "opacity-40")}
									/>
								</button>
							</th>
						);
					})}
					{showsActions ? (
						<th
							scope="col"
							className="hidden w-48 border-b border-border px-2 py-1.5 pr-4 text-right text-xs font-normal text-muted-foreground @xl:table-cell"
						>
							Decide
						</th>
					) : null}
				</tr>
			</thead>
			<tbody>
				{requests.map((request) => (
					<Row
						key={request.id}
						session={session}
						request={request}
						isOpen={request.id === openId}
						showsActions={showsActions}
						onOpen={onOpen}
					/>
				))}
			</tbody>
		</table>
	);
}

const cellClassName =
	"border-b border-border px-2 py-2.5 align-middle first:pl-4 last:pr-4";

function Row({
	session,
	request,
	isOpen,
	showsActions,
	onOpen,
}: {
	session: BudgetSession;
	request: BudgetRequest;
	isOpen: boolean;
	showsActions: boolean;
	onOpen: (requestId: string, decide?: boolean) => void;
}) {
	const isWaiting = isWaitingOnMe(request);
	const LevelIcon =
		request.level === "person" ? UserRoundIcon : UNIT_KIND_ICONS[request.level];
	const usage = usageOf(request);

	/* The whole row opens the request; its controls keep their own clicks. */
	function handleClick(event: MouseEvent<HTMLTableRowElement>) {
		if (
			event.target instanceof Element &&
			event.target.closest("a, button, input, textarea, [role=dialog]")
		)
			return;
		onOpen(request.id);
	}

	return (
		<tr
			onClick={handleClick}
			aria-current={isOpen ? "true" : undefined}
			className={cn(
				"group cursor-pointer transition-colors duration-120 hover:bg-accent/60",
				isOpen && "bg-accent",
			)}
			data-testid="request-row"
			data-request-id={request.id}
		>
			<td className={cn(cellClassName, "relative")}>
				{isWaiting ? (
					<span
						aria-hidden
						className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-warning"
					/>
				) : null}
				<div className="flex min-w-0 items-center gap-2.5">
					<PersonAvatar person={request.requester} />
					<div className="flex min-w-0 flex-col">
						<Link
							from="/admin/budgets/requests"
							to="/admin/budgets/requests"
							search={(prev) => ({
								...prev,
								request: request.id,
								decide: undefined,
								new: undefined,
							})}
							className="truncate font-medium text-foreground outline-none hover:underline focus-visible:underline"
							data-testid="request-open"
						>
							{request.requester.id === session.user.id
								? "You"
								: request.requester.name}
						</Link>
						<span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
							<LevelIcon aria-hidden className="size-3 shrink-0" />
							<span className="truncate">
								{request.level === "person"
									? request.unitName
									: `${request.unitName}'s budget`}
							</span>
						</span>
						<span
							className="hidden truncate text-xs text-text-secondary @3xl:block"
							title={request.reason}
						>
							{request.reason}
						</span>
						{/* Below the Status column's breakpoint, where it stands goes under the name. */}
						<span className="@xl:hidden">
							<StatusLine request={request} session={session} />
						</span>
					</div>
				</div>
			</td>
			<td className={cn(cellClassName, "hidden @2xl:table-cell")}>
				<span className="inline-flex h-6 items-center rounded-full border border-border px-2 text-xs">
					{PROVIDERS[request.provider].label}
				</span>
			</td>
			<td className={cn(cellClassName, "text-right")}>
				<div className="flex flex-col items-end">
					<span className="font-medium tabular-nums">
						+{formatMoney(request.amount)}
					</span>
					<span className="text-xs text-muted-foreground">
						{request.kind === "raise"
							? perCycle(request.cycle.cadence)
							: request.appliesTo.label}
					</span>
				</div>
			</td>
			<td className={cn(cellClassName, "hidden @4xl:table-cell")}>
				<div className="flex flex-col gap-1">
					<span className="flex justify-between gap-2 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
						<span>{formatPercent(usage)}</span>
						<span>
							{formatMoney(request.current.spent)} /{" "}
							{formatMoney(request.current.limit)}
						</span>
					</span>
					<UsageMeter
						size="sm"
						spent={request.current.spent}
						limit={request.current.limit}
						cycle={request.cycle}
					/>
				</div>
			</td>
			<td className={cn(cellClassName, "hidden @xl:table-cell")}>
				<div className="flex min-w-0 flex-col gap-0.5">
					<StatusLine request={request} session={session} />
					{request.decisionNote ? (
						<Tooltip>
							<TooltipTrigger
								render={
									<span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground" />
								}
							>
								<MessageSquareTextIcon
									aria-hidden
									className="size-3 shrink-0"
								/>
								<span className="truncate">{request.decisionNote}</span>
							</TooltipTrigger>
							<TooltipContent className="max-w-72">
								{request.decidedBy?.name}: {request.decisionNote}
							</TooltipContent>
						</Tooltip>
					) : null}
				</div>
			</td>
			<td
				className={cn(
					cellClassName,
					"hidden text-xs text-muted-foreground @lg:table-cell",
				)}
			>
				{formatRelative(request.createdAt, session.now)}
			</td>
			{/* Hidden when the list is narrow: an open request has its own, bigger buttons. */}
			{showsActions ? (
				<td className={cn(cellClassName, "hidden @xl:table-cell")}>
					{request.status === "pending" && request.canDecide ? (
						<QuickDecision
							request={request}
							onOpenToDecide={() => onOpen(request.id, true)}
						/>
					) : null}
				</td>
			) : null}
		</tr>
	);
}
