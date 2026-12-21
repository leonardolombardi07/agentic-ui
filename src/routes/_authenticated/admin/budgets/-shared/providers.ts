import { useSearch } from "@tanstack/react-router";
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
 * The provider the Budgets pages show, from the URL (`?provider=`), so a link keeps it.
 * Pages that need one budget at a time fall back to the first; Requests reads the raw
 * param instead, where none means all.
 */
export function useProvider(): BudgetProvider {
	return useSearch({
		from: "/_authenticated/admin/budgets",
		select: (search) => search.provider ?? DEFAULT_PROVIDER,
	});
}
