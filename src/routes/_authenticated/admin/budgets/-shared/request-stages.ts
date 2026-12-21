import type {
	BudgetRequest,
	BudgetSession,
	RequestStage,
} from "@/lib/api/types/budgets";

/** Board order: left to right, the way a request travels. */
export const STAGE_ORDER: RequestStage[] = [
	"backlog",
	"in-review",
	"awaiting-line-manager",
	"decision",
];

export const STAGES: Record<
	RequestStage,
	{
		label: string;
		/** What the stage means, for the column's tooltip and screen readers. */
		description: string;
		/** The dot beside the column title. Identity only: the title always names it. */
		dotClassName: string;
	}
> = {
	backlog: {
		label: "Backlog",
		description: "New requests, waiting for a reviewer to pick them up.",
		dotClassName: "bg-text-dim",
	},
	"in-review": {
		label: "In review",
		description: "A budget manager is looking at it.",
		dotClassName: "bg-brand",
	},
	"awaiting-line-manager": {
		label: "Awaiting line manager",
		description:
			"The requester's line manager was asked to weigh in before the decision.",
		dotClassName: "bg-warning",
	},
	decision: {
		label: "Decision",
		description:
			"Approved, denied or cancelled this week. Older ones are in past requests.",
		dotClassName: "bg-success",
	},
};

/**
 * Why a request can't go to a stage, or null when it can. Decision is reachable only by
 * deciding, so dropping there opens the decision instead of moving.
 */
export function whyNotTo(
	request: BudgetRequest,
	stage: RequestStage,
	session: BudgetSession,
): string | null {
	if (request.status !== "pending") return "It was already decided.";
	if (!request.canMove) return "Only its reviewers can move it.";
	if (stage === request.stage) return "It is already there.";
	if (stage === "awaiting-line-manager") {
		if (!request.lineManager) return "They have no line manager to ask.";
		if (request.lineManager.id === session.user.id) {
			return "You are their line manager.";
		}
	}
	return null;
}
