import { cn } from "cn";
import {
	BanIcon,
	CircleCheckIcon,
	CircleXIcon,
	ClockAlertIcon,
	ClockIcon,
	UserRoundSearchIcon,
} from "lucide-react";
import type { BudgetRequest, BudgetSession } from "@/lib/api/types/budgets";
import { formatMoney, formatRelative } from "../-shared/format";
import { STAGES } from "./stages";

/**
 * Where a request stands, in words and an icon: its stage while pending (with who it is
 * with and when it escalates), its outcome once decided.
 */
export function StatusLine({
	request,
	session,
}: {
	request: BudgetRequest;
	session: BudgetSession;
}) {
	const base = "flex items-center gap-1 text-xs [&_svg]:size-3.5";
	switch (request.status) {
		case "pending": {
			if (request.stage === "awaiting-line-manager" && request.lineManager) {
				return (
					<span className={cn(base, "text-muted-foreground")}>
						<UserRoundSearchIcon />
						Awaiting{" "}
						{request.lineManager.id === session.user.id
							? "your view"
							: `${request.lineManager.name}, the line manager`}
					</span>
				);
			}
			const stage = STAGES[request.stage].label;
			if (request.isEscalated) {
				return (
					<span className={cn(base, "text-warning")}>
						<ClockAlertIcon />
						{stage} - escalated to{" "}
						{request.approvers.at(-1)?.name.split(" ")[0] ?? "the next level"}
					</span>
				);
			}
			return (
				<span className={cn(base, "text-muted-foreground")}>
					<ClockIcon />
					{request.escalatesAt
						? `${stage} - escalates ${formatRelative(request.escalatesAt, session.now)}`
						: stage}
				</span>
			);
		}
		case "approved":
			return (
				<span className={cn(base, "text-success")}>
					<CircleCheckIcon />
					Approved {formatMoney(request.approvedAmount ?? 0)}
					{request.approvedAmount !== null &&
					request.approvedAmount < request.amount
						? ` of ${formatMoney(request.amount)}`
						: ""}
				</span>
			);
		case "denied":
			return (
				<span className={cn(base, "text-destructive-foreground")}>
					<CircleXIcon />
					Denied
				</span>
			);
		case "cancelled":
			return (
				<span className={cn(base, "text-muted-foreground")}>
					<BanIcon />
					Cancelled
				</span>
			);
	}
}
