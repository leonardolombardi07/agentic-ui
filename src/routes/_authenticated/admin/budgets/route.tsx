import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Outlet,
	useLocation,
	useNavigate,
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { snackbar } from "@/components/ui/snackbar";
import {
	budgetSessionQueryOptions,
	budgetViewAsMutationOptions,
} from "@/lib/api/budgets/queries";
import type { BudgetSession } from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { Nav } from "./-route/nav";
import { ProviderSwitcher } from "./-route/provider-switcher";
import { ViewAs } from "./-route/view-as";
import { HelpTip } from "./-shared/help-tip";
import { ROLE_LABELS } from "./-shared/meta";
import { ProviderParamSchema } from "./-shared/providers";

/**
 * Shared by every Budgets page, so switching tabs keeps the provider. Pages showing one
 * provider default to the first; Requests reads none as all of them.
 */
const BudgetsSearchSchema = z.object({
	provider: ProviderParamSchema.optional(),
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
	const rootRef = useRef<HTMLDivElement>(null);
	const isCompact = useIsScrolled(rootRef);

	const viewAsControl = (
		<ViewAs
			session={session}
			isCompact={isCompact}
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
	);

	return (
		// `contents`: a box for the scroll listener that leaves the layout to the parent.
		<div ref={rootRef} className="contents">
			{/* A container: the tabs and controls wrap by the header's own width, not the window's. */}
			{/*
			 * Title and description on the left, the page-wide controls (provider, who is
			 * looking) on the right of them, and the tabs below with the full width to
			 * themselves, so none is ever pushed out of sight.
			 */}
			{isCompact ? (
				<header
					className="flex shrink-0 items-center gap-3 border-b border-border px-6 py-1.5 animate-in fade-in-0 slide-in-from-top-1"
					data-testid="budgets-header"
					data-compact="true"
				>
					<h1 className="shrink-0 font-display text-lg tracking-tight">
						AI budgets
					</h1>
					<div aria-hidden className="h-5 w-px shrink-0 bg-border" />
					<div className="min-w-0 flex-1">
						<Nav session={session} isCompact />
					</div>
					<div className="flex shrink-0 items-center gap-1">
						<ProviderSwitcher isCompact />
						{viewAsControl}
					</div>
				</header>
			) : (
				<header className="shrink-0 px-6 pt-5" data-testid="budgets-header">
					<div className="flex flex-col border-b border-border">
						{/* When the controls don't fit beside the title, they wrap below it. */}
						<div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
							<div className="shrink-0">
								<Title session={session} />
							</div>
							<div className="flex flex-wrap items-end gap-2">
								<ProviderSwitcher />
								{viewAsControl}
							</div>
						</div>
						<div className="min-w-0">
							<Nav session={session} />
						</div>
					</div>
				</header>
			)}
			<main className="@container relative min-h-0 flex-1 overflow-y-auto">
				<Outlet />
			</main>
		</div>
	);
}

/** Scrolled past this, the header goes compact; back above `EXPAND_AT`, it opens again. */
const COMPACT_AT = 48;
const EXPAND_AT = 8;

/**
 * Whether anything inside `ref` is scrolled down: the page, or a pane of its own (the
 * allocation tree, the requests list). Scroll events don't bubble, so it listens in the
 * capture phase. The gap between the two thresholds keeps it from flickering, and a
 * scroller that would fit once the header shrinks never collapses it, since that would
 * pull it back to the top and open the header again.
 */
function useIsScrolled(ref: React.RefObject<HTMLElement | null>): boolean {
	const [isScrolled, setIsScrolled] = useState(false);
	const pathname = useLocation({ select: (location) => location.pathname });

	// A new page starts at its top.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on navigation only
	useEffect(() => {
		setIsScrolled(false);
	}, [pathname]);

	useEffect(() => {
		const root = ref.current;
		if (!root) return;
		function handleScroll(event: Event) {
			const target = event.target;
			if (!(target instanceof HTMLElement)) return;
			const { scrollTop, scrollHeight, clientHeight } = target;
			// Sideways scrollers (the tabs) have no say.
			if (scrollHeight <= clientHeight) return;
			setIsScrolled((was) => {
				if (was) return scrollTop > EXPAND_AT;
				return scrollTop > COMPACT_AT && scrollHeight - clientHeight > 160;
			});
		}
		root.addEventListener("scroll", handleScroll, {
			capture: true,
			passive: true,
		});
		return () =>
			root.removeEventListener("scroll", handleScroll, { capture: true });
	}, [ref]);

	return isScrolled;
}

/**
 * The page title alone; what the section is for, the day of the month and what this role
 * sees sit behind the "?" so the header stays a title, controls and tabs.
 */
function Title({ session }: { session: BudgetSession }) {
	return (
		<div className="flex items-center gap-2">
			<h1 className="font-display text-3xl tracking-tight whitespace-nowrap">
				AI budgets
			</h1>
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
