import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { LayersIcon } from "lucide-react";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import {
	type BudgetProvider,
	BudgetProviderSchema,
} from "@/lib/api/types/budgets";
import { ProviderLogo } from "../-shared/provider-logo";
import {
	DEFAULT_PROVIDER,
	PROVIDER_ORDER,
	PROVIDERS,
} from "../-shared/providers";
import { ControlField } from "./control-field";

/** "." keeps the page and its own params; only the provider changes. */
type ProviderSearch = { provider?: BudgetProvider } & Record<string, unknown>;

/** Pages that show one provider's money. Managers and notifications are the same for all. */
const SCOPED_PAGES = [
	"/admin/budgets",
	"/admin/budgets/allocation",
	"/admin/budgets/mine",
	"/admin/budgets/requests",
	"/admin/budgets/usage",
	"/admin/budgets/audit",
];

/** Pages that can also show every provider at once (lists of things, not one budget). */
const ALLOWS_ALL = ["/admin/budgets/requests", "/admin/budgets/audit"];

/**
 * Which provider's budgets the page shows: each provider has its own at every level. A
 * menu beside the tabs, like a dashboard's period: it changes every number below it.
 * Hidden on pages that are the same for every provider.
 */
export function ProviderSwitcher({
	isCompact = false,
}: {
	/** In the compact header: the logo alone, its name in a tooltip. */
	isCompact?: boolean;
}) {
	const navigate = useNavigate();
	const pathname = useLocation({
		select: (location) => location.pathname.replace(/\/$/, ""),
	});
	const provider = useSearch({
		from: "/_authenticated/admin/budgets",
		select: (search) => search.provider,
	});
	if (!SCOPED_PAGES.includes(pathname)) return null;
	const allowsAll = ALLOWS_ALL.includes(pathname);
	const current = provider ?? (allowsAll ? undefined : DEFAULT_PROVIDER);
	const options: { value: BudgetProvider | "all"; label: string }[] = [
		...(allowsAll ? [{ value: "all" as const, label: "All providers" }] : []),
		...PROVIDER_ORDER.map((option) => ({
			value: option,
			label: PROVIDERS[option].label,
		})),
	];

	const currentLabel =
		options.find((option) => option.value === (current ?? "all"))?.label ?? "";

	return (
		<ControlField label="Provider" isCompact={isCompact}>
			<Select
				items={options}
				value={current ?? "all"}
				onValueChange={(value) => {
					const parsed = BudgetProviderSchema.safeParse(value);
					void navigate({
						to: ".",
						search: (prev: ProviderSearch) => ({
							...prev,
							provider: parsed.success ? parsed.data : undefined,
						}),
					});
				}}
			>
				{isCompact ? (
					<Tooltip>
						<TooltipTrigger
							render={
								<SelectTrigger
									size="sm"
									aria-label={`AI provider: ${currentLabel}`}
									className="w-auto gap-1.5 px-2"
									data-testid="provider-select"
								/>
							}
						>
							<SelectValue>
								{(value: string) => <Mark value={value} />}
							</SelectValue>
						</TooltipTrigger>
						<TooltipContent>Provider: {currentLabel}</TooltipContent>
					</Tooltip>
				) : (
					<SelectTrigger
						aria-label="AI provider"
						className="w-40 data-[size=default]:h-9"
						data-testid="provider-select"
					>
						<SelectValue>
							{(value: string) => (
								<span className="flex items-center gap-2">
									<Mark value={value} />
									{options.find((option) => option.value === value)?.label}
								</span>
							)}
						</SelectValue>
					</SelectTrigger>
				)}
				<SelectContent className="min-w-64">
					{options.map((option) => (
						<SelectItem
							key={option.value}
							value={option.value}
							className="h-auto items-start py-2"
						>
							<Mark value={option.value} className="mt-0.5" />
							<span className="flex flex-col gap-0.5 whitespace-normal">
								<span className="leading-tight">{option.label}</span>
								<span className="text-xs leading-tight text-muted-foreground">
									{option.value === "all"
										? "Every provider at once"
										: PROVIDERS[option.value].description}
								</span>
							</span>
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</ControlField>
	);
}

/** The provider's logo, or a stack for "All providers". */
function Mark({ value, className }: { value: string; className?: string }) {
	const parsed = BudgetProviderSchema.safeParse(value);
	return parsed.success ? (
		<ProviderLogo provider={parsed.data} className={className} />
	) : (
		<LayersIcon className={className} />
	);
}
