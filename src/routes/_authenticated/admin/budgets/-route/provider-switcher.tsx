import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import { CheckIcon, ChevronDownIcon, LayersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BudgetProvider } from "@/lib/api/types/budgets";
import { ProviderLogo } from "../-shared/provider-logo";
import {
	DEFAULT_PROVIDER,
	isSingleProviderPage,
	PROVIDER_ORDER,
	PROVIDERS,
	providerParam,
	providersLabel,
	providersOf,
} from "../-shared/providers";
import { ControlField } from "./control-field";

/** "." keeps the page and its own params; only the provider changes. */
type ProviderSearch = { provider?: string } & Record<string, unknown>;

/** Pages that show providers' money. Managers and notifications are the same for all. */
const SCOPED_PAGES = [
	"/admin/budgets",
	"/admin/budgets/allocation",
	"/admin/budgets/mine",
	"/admin/budgets/requests",
	"/admin/budgets/usage",
	"/admin/budgets/users",
	"/admin/budgets/audit",
];

/** Lists of things, where no pick means every provider. Elsewhere it means the first. */
const LISTS_ALL = ["/admin/budgets/requests", "/admin/budgets/audit"];

/**
 * Which providers' budgets the page shows: one, a few added up (Claude and LiteLLM), or
 * all of them. A menu beside the tabs, like a dashboard's filter: it changes every
 * number below it. Hidden on pages that are the same for every provider.
 */
export function ProviderSwitcher({
	isCompact = false,
}: {
	/** In the compact header: the logos alone, the names in a tooltip. */
	isCompact?: boolean;
}) {
	const navigate = useNavigate();
	const pathname = useLocation({
		select: (location) => location.pathname.replace(/\/$/, ""),
	});
	const param = useSearch({
		from: "/_authenticated/admin/budgets",
		select: (search) => search.provider,
	});
	if (!SCOPED_PAGES.includes(pathname)) return null;
	const listsAll = LISTS_ALL.includes(pathname);
	// Where budgets are changed, one at a time: each provider is a budget of its own.
	const isSingle = isSingleProviderPage(pathname);
	const all =
		providersOf(param) ?? (listsAll ? [...PROVIDER_ORDER] : [DEFAULT_PROVIDER]);
	const picked = isSingle ? all.slice(0, 1) : all;
	const isAll = picked.length === PROVIDER_ORDER.length;
	const label = providersLabel(picked);

	function pick(next: BudgetProvider[]) {
		// At least one: an empty pick would show nothing at all.
		if (next.length === 0) return;
		const isEveryone = next.length === PROVIDER_ORDER.length;
		void navigate({
			to: ".",
			search: (prev: ProviderSearch) => ({
				...prev,
				// Lists show everyone by default, so "all" needs no param there.
				provider: isEveryone && listsAll ? undefined : providerParam(next),
			}),
		});
	}

	function toggle(provider: BudgetProvider) {
		pick(
			picked.includes(provider)
				? picked.filter((p) => p !== provider)
				: [...picked, provider],
		);
	}

	const trigger = (
		<Button
			variant="outline"
			size={isCompact ? "sm" : "default"}
			aria-label={`AI providers: ${label}`}
			className={cn(
				"justify-between gap-2",
				isCompact ? "px-2" : "h-9 w-48 px-3",
			)}
			data-testid="provider-select"
			data-providers={picked.join(",")}
		/>
	);

	return (
		<ControlField label="Provider" isCompact={isCompact}>
			<Popover>
				{isCompact ? (
					<Tooltip>
						<TooltipTrigger render={<PopoverTrigger render={trigger} />}>
							<Marks providers={picked} />
						</TooltipTrigger>
						<TooltipContent>Providers: {label}</TooltipContent>
					</Tooltip>
				) : (
					<PopoverTrigger render={trigger}>
						<span className="flex min-w-0 items-center gap-2">
							<Marks providers={picked} />
							<span className="truncate">{label}</span>
						</span>
						<ChevronDownIcon className="text-muted-foreground" />
					</PopoverTrigger>
				)}
				<PopoverContent
					align="end"
					className="w-72 p-1"
					data-testid="provider-menu"
				>
					<fieldset className="flex flex-col">
						<legend className="sr-only">AI providers</legend>
						{isSingle ? null : (
							<>
								<Option
									isChecked={isAll}
									onToggle={() => pick([...PROVIDER_ORDER])}
									mark={<LayersIcon className="size-4" />}
									label="All providers"
									description="Every provider, added up"
									testId="provider-option-all"
								/>
								<div aria-hidden className="my-1 h-px bg-border" />
							</>
						)}
						{PROVIDER_ORDER.map((provider) => (
							<Option
								key={provider}
								isChecked={picked.includes(provider)}
								isLast={picked.length === 1 && picked[0] === provider}
								onToggle={() =>
									isSingle ? pick([provider]) : toggle(provider)
								}
								onOnly={isSingle ? undefined : () => pick([provider])}
								mark={<ProviderLogo provider={provider} />}
								label={PROVIDERS[provider].label}
								description={PROVIDERS[provider].description}
								testId={`provider-option-${provider}`}
							/>
						))}
					</fieldset>
					<p className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">
						{isSingle
							? "Each provider is a budget of its own: you change one at a time."
							: "Several picked are added up in charts and totals, each provider in its own colour."}
					</p>
				</PopoverContent>
			</Popover>
		</ControlField>
	);
}

/**
 * A provider to tick. "Only" beside it picks it alone, the quick way back from a combined
 * view; the last one left can't be unticked.
 */
function Option({
	isChecked,
	isLast = false,
	onToggle,
	onOnly,
	mark,
	label,
	description,
	testId,
}: {
	isChecked: boolean;
	isLast?: boolean;
	onToggle: () => void;
	onOnly?: () => void;
	mark: React.ReactNode;
	label: string;
	description: string;
	testId: string;
}) {
	return (
		<div className="group flex items-center gap-1 rounded-md hover:bg-accent has-focus-visible:ring-1 has-focus-visible:ring-ring">
			<label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5">
				<input
					type="checkbox"
					checked={isChecked}
					disabled={isLast}
					onChange={onToggle}
					className="sr-only"
					data-testid={testId}
				/>
				<span
					aria-hidden
					className={cn(
						"mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-input",
						isChecked && "border-brand bg-brand text-white",
					)}
				>
					{isChecked ? <CheckIcon className="size-3" /> : null}
				</span>
				<span className="mt-0.5 shrink-0">{mark}</span>
				<span className="flex min-w-0 flex-col gap-0.5">
					<span className="text-sm leading-tight">{label}</span>
					<span className="text-xs leading-tight text-muted-foreground">
						{description}
					</span>
				</span>
			</label>
			{onOnly ? (
				<button
					type="button"
					onClick={onOnly}
					aria-label={`Only ${label}`}
					className="mr-1 shrink-0 rounded px-1.5 py-0.5 text-xs text-muted-foreground opacity-0 outline-none group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring"
					data-testid={`${testId}-only`}
				>
					Only
				</button>
			) : null}
		</div>
	);
}

/** The picked providers' logos, overlapping a little; a stack icon for all of them. */
function Marks({ providers }: { providers: BudgetProvider[] }) {
	if (providers.length === PROVIDER_ORDER.length) {
		return <LayersIcon className="size-4 shrink-0" />;
	}
	return (
		<span className="flex shrink-0 items-center -space-x-1">
			{providers.map((provider) => (
				<span
					key={provider}
					className="flex size-5 items-center justify-center rounded-full bg-popover"
				>
					<ProviderLogo provider={provider} />
				</span>
			))}
		</span>
	);
}
