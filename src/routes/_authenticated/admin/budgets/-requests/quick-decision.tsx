import { useMutation } from "@tanstack/react-query";
import { CheckIcon, XIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { snackbar } from "@/components/ui/snackbar";
import { Textarea } from "@/components/ui/textarea";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { decideRequestMutationOptions } from "@/lib/api/budgets/queries";
import type { BudgetRequest } from "@/lib/api/types/budgets";
import { formatMoney } from "../-shared/format";

type Decision = "approve" | "deny";

/**
 * Approve or deny from the list, without opening the request. Labelled, coloured buttons
 * rather than icons: it's the one thing a manager comes here to do, and the two must never
 * be mistaken for each other. Each asks for an optional note first, in a popover. Approving here grants the full ask; when
 * the user can only grant part of it, approving opens the request to choose the amount.
 */
export function QuickDecision({
	request,
	onOpenToDecide,
}: {
	request: BudgetRequest;
	/** Opens the request on its decision, for a partial grant. */
	onOpenToDecide: () => void;
}) {
	const canGrantAll = request.maxGrantable >= request.amount;
	const canGrantAny = request.maxGrantable > 0;

	return (
		<div className="flex justify-end gap-1.5">
			{canGrantAll ? (
				<DecisionPopover request={request} decision="approve" />
			) : (
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								size="sm"
								variant="success"
								aria-label={
									canGrantAny
										? `Approve part: you can grant up to ${formatMoney(request.maxGrantable)}`
										: "Can't approve: no budget it takes from has room"
								}
								disabled={!canGrantAny}
								onClick={onOpenToDecide}
								data-testid="request-quick-approve"
							/>
						}
					>
						<CheckIcon />
						Approve
					</TooltipTrigger>
					<TooltipContent>
						{canGrantAny
							? `You can grant up to ${formatMoney(request.maxGrantable)}: choose how much`
							: "No budget it takes from has room, and you can't raise them"}
					</TooltipContent>
				</Tooltip>
			)}
			<DecisionPopover request={request} decision="deny" />
		</div>
	);
}

function DecisionPopover({
	request,
	decision,
}: {
	request: BudgetRequest;
	decision: Decision;
}) {
	const noteId = useId();
	const [open, setOpen] = useState(false);
	const [note, setNote] = useState("");
	const decide = useMutation(decideRequestMutationOptions());
	const first = request.requester.name.split(" ")[0];
	const isApprove = decision === "approve";
	const label = isApprove
		? `Approve ${formatMoney(request.amount)} for ${first}`
		: `Deny ${first}'s request`;

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		decide.mutate(
			{ requestId: request.id, decision, amount: request.amount, note },
			{
				onSuccess: () => {
					setOpen(false);
					snackbar.show(
						isApprove
							? `Approved ${formatMoney(request.amount)}. ${first} was told.`
							: `Denied. ${first} was told.`,
					);
				},
			},
		);
	}

	return (
		<Popover
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) decide.reset();
			}}
		>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									size="sm"
									variant={isApprove ? "success" : "destructive"}
									aria-label={label}
									data-testid={`request-quick-${decision}`}
								/>
							}
						/>
					}
				>
					{isApprove ? <CheckIcon /> : <XIcon />}
					{isApprove ? "Approve" : "Deny"}
				</TooltipTrigger>
				<TooltipContent>{label}</TooltipContent>
			</Tooltip>
			<PopoverContent
				align="end"
				className="w-80 p-3"
				data-testid="request-quick-popover"
			>
				<form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
					<PopoverTitle className="text-sm font-medium text-foreground">
						{label}?
					</PopoverTitle>
					<label htmlFor={noteId} className="text-xs text-muted-foreground">
						Note to {first} (optional)
					</label>
					<Textarea
						id={noteId}
						rows={2}
						autoFocus
						value={note}
						onChange={(event) => setNote(event.target.value)}
						onKeyDown={(event) => {
							// Ctrl/Cmd+Enter sends, like a chat composer; Enter alone is a new line.
							if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
								event.preventDefault();
								event.currentTarget.form?.requestSubmit();
							}
						}}
						placeholder={
							isApprove
								? "e.g. Go ahead. Let's review the limit in January."
								: "e.g. Not this cycle: the team budget is spoken for."
						}
						data-testid="request-quick-note"
					/>
					{decide.error ? (
						<p role="alert" className="text-xs text-destructive-foreground">
							{decide.error.message}
						</p>
					) : null}
					<div className="flex justify-end gap-2">
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={() => setOpen(false)}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							size="sm"
							variant={isApprove ? "success" : "destructive"}
							disabled={decide.isPending}
							data-testid="request-quick-confirm"
						>
							{isApprove ? <CheckIcon /> : <XIcon />}
							{isApprove ? `Approve ${formatMoney(request.amount)}` : "Deny"}
						</Button>
					</div>
				</form>
			</PopoverContent>
		</Popover>
	);
}
