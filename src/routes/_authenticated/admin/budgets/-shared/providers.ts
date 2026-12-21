import { useSearch } from "@tanstack/react-router";
import { z } from "zod";
import type { BudgetProvider } from "@/lib/api/types/budgets";

/** How each provider reads in lists, filters and forms. */
export const PROVIDERS: Record<
	BudgetProvider,
	{ label: string; description: string }
> = {
	claude: { label: "Claude", description: "Claude seats and the Claude API" },
	litellm: {
		label: "LiteLLM",
		description: "Models behind the LiteLLM proxy",
	},
	openai: { label: "OpenAI", description: "The OpenAI API" },
};

/** Fixed order, so switchers and filters never reshuffle. */
export const PROVIDER_ORDER: BudgetProvider[] = ["claude", "litellm", "openai"];

/** The first provider, shown when the URL names none. */
export const DEFAULT_PROVIDER: BudgetProvider = "claude";

/**
 * Which providers a page shows, as the URL spells it: one ("claude"), several joined by
 * commas ("claude,litellm"), or "all". A plain string keeps links readable and lets every
 * link pass it along untouched.
 */
export const ProviderParamSchema = z
	.string()
	.regex(/^(all|(claude|litellm|openai)(,(claude|litellm|openai))*)$/);

/** The providers a param names, in the fixed order; undefined when it names none. */
export function providersOf(
	param: string | undefined,
): BudgetProvider[] | undefined {
	if (!param) return undefined;
	if (param === "all") return [...PROVIDER_ORDER];
	const named = param.split(",");
	const picked = PROVIDER_ORDER.filter((provider) => named.includes(provider));
	return picked.length > 0 ? picked : undefined;
}

/** The param for a pick: undefined for none, "all" for every provider. */
export function providerParam(providers: BudgetProvider[]): string | undefined {
	const picked = PROVIDER_ORDER.filter((provider) =>
		providers.includes(provider),
	);
	if (picked.length === 0) return undefined;
	if (picked.length === PROVIDER_ORDER.length) return "all";
	return picked.join(",");
}

/** "Claude", "Claude + LiteLLM", "All providers". */
export function providersLabel(providers: BudgetProvider[]): string {
	if (providers.length === PROVIDER_ORDER.length) return "All providers";
	return providers.map((provider) => PROVIDERS[provider].label).join(" + ");
}

/**
 * The providers the Budgets pages show, from the URL (`?provider=`), so a link keeps them.
 * Pages about budgets fall back to the first provider; Requests and Audit read the raw
 * param instead, where none means all.
 */
export function useProviders(): BudgetProvider[] {
	return useSearch({
		from: "/_authenticated/admin/budgets",
		select: (search) => providersOf(search.provider) ?? [DEFAULT_PROVIDER],
	});
}

/**
 * The one provider being looked at, or null when several are added up. Changing amounts
 * happens one provider at a time: a combined number has no single budget behind it.
 */
export function useProvider(): BudgetProvider | null {
	const providers = useProviders();
	return providers.length === 1 ? (providers[0] ?? null) : null;
}
