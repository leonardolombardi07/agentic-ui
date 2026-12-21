import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatShortDate } from "@/lib/api/budgets/cycles";
import {
	budgetRequestsQueryOptions,
	budgetSessionQueryOptions,
	myBudgetQueryOptions,
	myProvidersQueryOptions,
} from "@/lib/api/budgets/queries";
import type {
	BudgetProvider,
	BudgetRequest,
	MyAllocation,
} from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { QuickAsk } from "./-mine/quick-ask";
import { DailySparkline } from "./-shared/charts";
import { CycleChip } from "./-shared/cycle";
import {
	forecastOf,
	formatMoney,
	formatPercent,
	formatRelative,
	perCycle,
	runOutDate,
} from "./-shared/format";
import { HelpTip } from "./-shared/help-tip";
import {
	HealthBadge,
	Panel,
	UNIT_KIND_ICONS,
	UNIT_KIND_LABELS,
	UsageMeter,
} from "./-shared/meta";
import { ProviderStrip } from "./-shared/provider-strip";
import {
	DEFAULT_PROVIDER,
	PROVIDERS,
	providerParam,
	providersLabel,
	providersOf,
	useProviders,
} from "./-shared/providers";
import { StatusLine } from "./-shared/request-status";

export const Route = createFileRoute("/_authenticated/admin/budgets/mine")({
	loaderDeps: ({ search }) => ({
		providers: providersOf(search.provider) ?? [DEFAULT_PROVIDER],
	}),
	loader: ({ context: { queryClient }, deps }) =>
		Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			queryClient.ensureQueryData(myBudgetQueryOptions(deps.providers)),
			queryClient.ensureQueryData(myProvidersQueryOptions()),
			queryClient.ensureQueryData(budgetRequestsQueryOptions()),
		]),
	head: () => ({ meta: seo({ title: "My AI budget" }) }),
	component: Mine,
});

/**
 * The view everyone has: how much AI they can still use in each cycle, where it's charged,
 * and a one-click way to ask for more before they run out rather than after.
 */
function Mine() {
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const providers = useProviders();
	const { data: allocations } = useSuspenseQuery(
		myBudgetQueryOptions(providers),
	);
	const { data: totals } = useSuspenseQuery(myProvidersQueryOptions());
	const { data: requests } = useSuspenseQuery(budgetRequestsQueryOptions());
	const mine = requests.filter(
		(request) => request.requester.id === session.user.id,
	);

	return (
		<div
			className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-6 py-5"
			data-testid="my-budget"
		>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div className="flex flex-col gap-0.5">
					<h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
						Your AI budget
						<span className="font-normal text-muted-foreground">
							{providersLabel(providers)}
						</span>
						<HelpTip label="About your AI budget">
							Your limit runs on your team's or department's cycle, shown on the
							card: a monthly one resets on the 1st, a yearly one on January 1.
							Each AI provider is a budget of its own.
						</HelpTip>
					</h2>
				</div>
				<Link
					to="/admin/budgets/requests"
					search={{ new: true, provider: providerParam(providers) }}
					className={buttonVariants({ variant: "brand" })}
					data-testid="mine-ask"
				>
					<PlusIcon />
					Ask for more
				</Link>
			</div>

			{/* Totals mix cycles, so they are per month: this calendar month's pace. */}
			<ProviderStrip
				cycle={{
					cadence: "monthly",
					daysGone: session.dayOfMonth,
					daysTotal: session.daysInMonth,
				}}
				totals={totals}
				active={providers}
			/>

			{allocations.length === 0 ? (
				<p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
					You don't have an AI budget yet. It comes with joining a team.
				</p>
			) : (
				<div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
					{allocations.map((allocation, index) => (
						<AllocationCard
							key={allocation.unitId}
							allocation={allocation}
							targetIndex={index}
							providers={providers}
							now={session.now}
							pending={mine.find(
								(request) =>
									request.status === "pending" &&
									request.subject.type === "person" &&
									request.subject.unitId === allocation.unitId &&
									providers.includes(request.provider),
							)}
						/>
					))}
				</div>
			)}

			<Panel
				title="Your requests"
				action={
					mine.length > 0 ? (
						<Link
							to="/admin/budgets/requests"
							search={{ show: "mine" }}
							className={buttonVariants({ variant: "ghost", size: "sm" })}
						>
							See all
							<ArrowRightIcon />
						</Link>
					) : null
				}
			>
				{mine.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						None yet. If you'll run short, ask early: approvers see your pace
						next to the request.
					</p>
				) : (
					<ul className="flex flex-col">
						{mine.slice(0, 5).map((request) => (
							<li
								key={request.id}
								className="border-b border-border last:border-0"
							>
								<Link
									to="/admin/budgets/requests"
									search={{ show: "mine", request: request.id }}
									className="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-foreground outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring"
								>
									<span className="flex min-w-0 flex-col gap-0.5">
										<span className="truncate text-sm">
											<span className="font-medium tabular-nums">
												{formatMoney(request.amount)}
											</span>{" "}
											{request.kind === "raise"
												? perCycle(request.cycle.cadence)
												: request.appliesTo.label.toLowerCase()}{" "}
											- {request.unitName}
										</span>
										<StatusLine request={request} session={session} />
									</span>
									<span className="shrink-0 text-xs text-muted-foreground">
										{formatRelative(request.createdAt, session.now)}
									</span>
								</Link>
							</li>
						))}
					</ul>
				)}
			</Panel>
		</div>
	);
}

function AllocationCard({
	allocation,
	targetIndex,
	providers,
	now,
	pending,
}: {
	allocation: MyAllocation;
	/** Its position in the request form's list, to preselect it. */
	targetIndex: number;
	providers: BudgetProvider[];
	now: string;
	/** The user's open request for it, if any: asking twice would only add noise. */
	pending: BudgetRequest | undefined;
}) {
	const limit = allocation.limit + allocation.topUp;
	const left = Math.max(0, limit - allocation.spent);
	const { cycle } = allocation;
	const forecast = forecastOf(allocation.spent, cycle);
	const runsOut = runOutDate(allocation.spent, limit, cycle);
	const Icon = UNIT_KIND_ICONS[allocation.unitKind];
	const daysLeft = cycle.daysTotal - cycle.daysGone;

	return (
		<section
			className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
			data-testid="my-allocation"
		>
			<header className="flex items-start justify-between gap-3">
				<div className="flex min-w-0 items-center gap-2">
					<Icon className="size-4 shrink-0 text-muted-foreground" />
					<div className="flex min-w-0 flex-col">
						<h3 className="truncate text-sm font-medium">
							{allocation.unitName}
						</h3>
						<span className="text-xs text-muted-foreground">
							{UNIT_KIND_LABELS[allocation.unitKind]}
							{allocation.isManager ? " - you manage it" : ""}
						</span>
					</div>
				</div>
				<HealthBadge spent={allocation.spent} limit={limit} cycle={cycle} />
			</header>
			<CycleChip cycle={cycle} className="self-start" />

			<div className="flex flex-col gap-1">
				<span className="text-3xl font-semibold tracking-tight tabular-nums">
					{formatMoney(left)}
				</span>
				<span className="text-sm text-muted-foreground">
					left of {formatMoney(limit)}
					{allocation.topUp > 0
						? ` (includes a ${formatMoney(allocation.topUp)} top-up)`
						: ""}{" "}
					-{" "}
					{daysLeft === 0
						? "last day"
						: `${daysLeft} ${daysLeft === 1 ? "day" : "days"} to go`}
				</span>
			</div>

			<UsageMeter spent={allocation.spent} limit={limit} cycle={cycle} />

			{allocation.byProvider.length > 1 ? (
				<ul
					className="flex flex-col gap-2 rounded-lg bg-accent p-3"
					aria-label="Your limit on each provider"
					data-testid="my-allocation-providers"
				>
					{allocation.byProvider.map((part) => (
						<li key={part.provider} className="flex flex-col gap-1">
							<span className="flex items-center justify-between gap-2 text-xs">
								<span className="flex items-center gap-1.5 font-medium">
									<span
										aria-hidden
										className="size-2.5 rounded-[3px]"
										style={{ backgroundColor: PROVIDERS[part.provider].color }}
									/>
									{PROVIDERS[part.provider].label}
								</span>
								<span className="text-muted-foreground tabular-nums">
									{formatMoney(Math.max(0, part.budget - part.spent))} left of{" "}
									{formatMoney(part.budget)}
								</span>
							</span>
							<UsageMeter
								size="sm"
								spent={part.spent}
								limit={part.budget}
								cycle={cycle}
							/>
						</li>
					))}
					<li className="text-xs text-muted-foreground">
						Each provider is its own limit: running out on one doesn't stop the
						others.
					</li>
				</ul>
			) : null}

			<p className="text-sm text-text-secondary">
				{runsOut
					? `At your pace you run out around ${formatShortDate(runsOut)}.`
					: `At your pace you'll use ${formatPercent(limit > 0 ? forecast / limit : 0)} by ${formatShortDate(cycle.end)}.`}{" "}
				Requests go to {allocation.approverNames.join(" and ") || "an admin"}.
			</p>

			<div className="flex flex-col gap-1">
				<DailySparkline
					daily={allocation.daily}
					limitPerDay={limit / cycle.daysTotal}
					height={48}
				/>
				<span className="text-xs text-muted-foreground">
					Daily spend. The dashed line is the pace your limit allows.
				</span>
			</div>

			<QuickAsk
				allocation={allocation}
				providers={providers}
				now={now}
				pending={pending}
			/>
			{pending ? null : (
				<Link
					to="/admin/budgets/requests"
					search={{
						new: true,
						target: targetIndex,
						provider: providers[0] ?? DEFAULT_PROVIDER,
					}}
					className="self-start rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring"
					data-testid="my-allocation-ask"
				>
					More options in the full request form
				</Link>
			)}
		</section>
	);
}
