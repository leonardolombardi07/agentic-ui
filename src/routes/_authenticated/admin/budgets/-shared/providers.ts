import { useLocation, useSearch } from "@tanstack/react-router";
import { z } from "zod";
import type { BudgetProvider } from "@/lib/api/types/budgets";

/** How each provider reads in lists, filters and forms. */
export const PROVIDERS: Record<
	BudgetProvider,
	{
		label: string;
		description: string;
		/** Its hue in charts (a `--provider-*` token): marks only, never text. */
		color: string;
	}
> = {
	claude: {
		label: "Claude",
		description: "Claude seats and the Claude API",
		color: "var(--provider-claude)",
	},
	litellm: {
		label: "LiteLLM",
		description: "Models behind the LiteLLM proxy",
		color: "var(--provider-litellm)",
	},
	openai: {
		label: "OpenAI",
		description: "The OpenAI API",
		color: "var(--provider-openai)",
	},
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
 * Pages where budgets are changed. Each provider is a budget of its own, so they show one
 * provider at a time: the first one picked. The pick itself stays in the URL, so going
 * back to the Overview shows the providers added up again.
 */
export const SINGLE_PROVIDER_PAGES = ["/admin/budgets/allocation"];

export function isSingleProviderPage(pathname: string): boolean {
	return SINGLE_PROVIDER_PAGES.includes(pathname.replace(/\/$/, ""));
}

/** The providers a param names, as a page shows them: one on the pages that change budgets. */
export function providersFor(
	pathname: string,
	param: string | undefined,
): BudgetProvider[] {
	const picked = providersOf(param) ?? [DEFAULT_PROVIDER];
	return isSingleProviderPage(pathname) ? picked.slice(0, 1) : picked;
}

/**
 * The providers the Budgets pages show, from the URL (`?provider=`), so a link keeps them.
 * Pages about budgets fall back to the first provider; Requests and Audit read the raw
 * param instead, where none means all.
 */
export function useProviders(): BudgetProvider[] {
	const pathname = useLocation({ select: (location) => location.pathname });
	const param = useSearch({
		from: "/_authenticated/admin/budgets",
		select: (search) => search.provider,
	});
	return providersFor(pathname, param);
}

/**
 * The provider whose budget is being changed. On the pages that change budgets there is
 * always exactly one.
 */
export function useEditedProvider(): BudgetProvider {
	return useProviders()[0] ?? DEFAULT_PROVIDER;
}
