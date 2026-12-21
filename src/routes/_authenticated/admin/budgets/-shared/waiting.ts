import type { BudgetRequest } from "@/lib/api/types/budgets";

/**
 * Whether a request waits on the acting user: one they review (unless it is parked with
 * the line manager), or one whose line manager they are and whose view is asked. The
 * badges, the overview and the board all count by this, so they always agree.
 */
export function isWaitingOnMe(request: BudgetRequest): boolean {
	if (request.canWeighIn) return true;
	return request.canDecide && request.stage !== "awaiting-line-manager";
}
