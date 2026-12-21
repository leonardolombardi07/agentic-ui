import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { snackbar } from "@/components/ui/snackbar";
import {
	budgetSessionQueryOptions,
	budgetViewAsMutationOptions,
} from "@/lib/api/budgets/queries";
import {
	BudgetProviderSchema,
	type BudgetSession,
} from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { Nav } from "./-route/nav";
import { ProviderSwitcher } from "./-route/provider-switcher";
import { ViewAs } from "./-route/view-as";
import { HelpTip } from "./-shared/help-tip";
import { ROLE_LABELS } from "./-shared/meta";

/**
 * Shared by every Budgets page, so switching tabs keeps the provider. Pages showing one
 * provider default to the first; Requests reads none as all of them.
 */
const BudgetsSearchSchema = z.object({
	provider: BudgetProviderSchema.optional(),
});

export const Route = createFileRoute("/_authenticated/admin/budgets")({
	validateSearch: BudgetsSearchSchema,
	loader: ({ context: { queryClient } }) =>
		queryClient.ensureQueryData(budgetSessionQueryOptions()),
	head: () => ({
		meta: seo({
			title: "AI budgets",
			description:
				"AI budgets for the organization: who spends what, who decides, and requests for more.",
		}),
	}),
	component: BudgetsLayout,
});

/**
 * The Budgets section of the admin area, laid out like a dashboard: a title, its pages as
 * tabs, and the controls that change every page (provider, and who is looking) beside them.
 */
function BudgetsLayout() {
	const navigate = useNavigate();

	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const viewAs = useMutation(budgetViewAsMutationOptions());

	return (
		<>
			{/* A container: the tabs and controls wrap by the header's own width, not the window's. */}
			{/*
			 * Title and description on the left, the page-wide controls (provider, who is
			 * looking) on the right of them, and the tabs below with the full width to
			 * themselves, so none is ever pushed out of sight.
			 */}
			<header className="shrink-0 px-6 pt-5" data-testid="budgets-header">
				<div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 border-b border-border">
					<div className="col-start-1 row-start-1 min-w-0 pb-4">
						<Title session={session} />
					</div>
					<div className="col-start-2 row-start-1 flex items-end gap-2 self-end pb-4">
						<ProviderSwitcher />
						<ViewAs
							session={session}
							isPending={viewAs.isPending}
							onChange={(userId) =>
								viewAs.mutate(userId, {
									/*
									 * Somewhere everyone can be: the page that was open may be one this
									 * person can't use, and the units in the URL may not be theirs.
									 */
									onSuccess: () =>
										void navigate({
											to: "/admin/budgets",
											search: (prev) => ({ provider: prev.provider }),
										}),
									onError: (error) => snackbar.show(error.message),
								})
							}
						/>
					</div>
					<div className="col-span-2 row-start-2 min-w-0">
						<Nav session={session} />
					</div>
				</div>
			</header>
			<main className="@container relative min-h-0 flex-1 overflow-y-auto">
				<Outlet />
			</main>
		</>
	);
}

/**
 * The page title alone; what the section is for, the day of the month and what this role
 * sees sit behind the "?" so the header stays a title, controls and tabs.
 */
function Title({ session }: { session: BudgetSession }) {
	return (
		<div className="flex items-center gap-2">
			<h1 className="font-display text-3xl tracking-tight">AI budgets</h1>
			<HelpTip label="About AI budgets" className="mt-1.5">
				<p>Who spends what on AI, who decides, and requests for more.</p>
				<p className="mt-1">
					Each budget has its own cycle (weekly, monthly, quarterly, yearly or
					one-time), shown next to it. As{" "}
					{ROLE_LABELS[session.role].toLowerCase()}
					{session.role === "admin"
						? ", you see everything."
						: ", you see what you manage."}
				</p>
			</HelpTip>
		</div>
	);
}
