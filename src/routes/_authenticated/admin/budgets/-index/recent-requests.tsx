import { Link } from "@tanstack/react-router";
import { ArrowRightIcon } from "lucide-react";
import type { BudgetRequest, BudgetSession } from "@/lib/api/types/budgets";
import { formatMoney, formatRelative } from "../-shared/format";
import { Panel, PersonAvatar, REQUEST_KIND_LABELS } from "../-shared/meta";
import { ProviderLogo } from "../-shared/provider-logo";
import { StatusLine } from "../-shared/request-status";
import { isWaitingOnMe } from "../-shared/waiting";

/** One row of cards: enough to see what's asked, not a second Requests tab. */
const SHOWN = 4;

/**
 * The open requests, as small cards: who asks how much for what, and where it stands.
 * The ones waiting on the user come first, oldest first, since those are the ones to act
 * on. A card opens the request; "See all" opens the Requests tab.
 */
export function RecentRequests({
	session,
	requests,
	providerParam,
	showsProvider,
}: {
	session: BudgetSession;
	/** Already narrowed to the providers on screen. */
	requests: BudgetRequest[];
	/** Passed along to Requests, so it opens on the same providers. */
	providerParam: string | undefined;
	/** Several providers on screen: each card says which one it's for. */
	showsProvider: boolean;
}) {
	const open = requests
		.filter((request) => request.status === "pending")
		.sort(
			(a, b) =>
				Number(isWaitingOnMe(b)) - Number(isWaitingOnMe(a)) ||
				a.createdAt.localeCompare(b.createdAt),
		);
	const shown = open.slice(0, SHOWN);

	return (
		<Panel
			title="Open requests"
			description="Requests for more budget that aren't decided yet. Waiting on you first."
			action={
				<Link
					to="/admin/budgets/requests"
					search={{ provider: providerParam }}
					className="flex shrink-0 items-center gap-1 rounded-sm text-xs text-muted-foreground outline-none transition-colors duration-120 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
					data-testid="overview-requests-all"
				>
					See all{open.length > SHOWN ? ` ${open.length}` : ""}
					<ArrowRightIcon className="size-3" />
				</Link>
			}
			testId="overview-requests"
		>
			{shown.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					Nothing open. New requests show up here.
				</p>
			) : (
				<ul className="grid grid-cols-1 gap-2 @xl:grid-cols-2 @5xl:grid-cols-4">
					{shown.map((request) => (
						<li key={request.id} className="min-w-0">
							<RequestCard
								request={request}
								session={session}
								providerParam={providerParam}
								showsProvider={showsProvider}
							/>
						</li>
					))}
				</ul>
			)}
		</Panel>
	);
}

function RequestCard({
	request,
	session,
	providerParam,
	showsProvider,
}: {
	request: BudgetRequest;
	session: BudgetSession;
	providerParam: string | undefined;
	showsProvider: boolean;
}) {
	const isMine = isWaitingOnMe(request);
	const who =
		request.requester.id === session.user.id ? "You" : request.requester.name;
	return (
		<Link
			to="/admin/budgets/requests"
			search={{ request: request.id, provider: providerParam }}
			aria-label={`${who} asks ${formatMoney(request.amount)} for ${request.unitName}${isMine ? ", waiting on you" : ""}`}
			className="flex h-full flex-col gap-2 rounded-lg border border-border p-3 outline-none transition-colors duration-120 hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring"
			data-testid="overview-request"
			data-request-id={request.id}
		>
			<div className="flex items-center gap-2">
				<PersonAvatar person={request.requester} size="sm" />
				<span className="min-w-0 flex-1 truncate text-sm font-medium">
					{who}
				</span>
				<span className="shrink-0 text-sm font-semibold tabular-nums">
					{formatMoney(request.amount)}
				</span>
			</div>
			<div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
				{showsProvider ? (
					<ProviderLogo provider={request.provider} className="size-3.5" />
				) : null}
				<span className="truncate">
					{REQUEST_KIND_LABELS[request.kind]} - {request.unitName} -{" "}
					{formatRelative(request.createdAt, session.now)}
				</span>
			</div>
			<div className="mt-auto flex items-center justify-between gap-2">
				<StatusLine request={request} session={session} />
				{isMine ? (
					<span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
						Your turn
					</span>
				) : null}
			</div>
		</Link>
	);
}
