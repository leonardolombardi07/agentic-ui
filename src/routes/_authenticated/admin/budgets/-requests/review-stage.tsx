import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import {
	CheckIcon,
	ThumbsDownIcon,
	ThumbsUpIcon,
	UndoIcon,
	UserRoundSearchIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { snackbar } from "@/components/ui/snackbar";
import { Textarea } from "@/components/ui/textarea";
import {
	moveRequestMutationOptions,
	weighInMutationOptions,
} from "@/lib/api/budgets/queries";
import type { BudgetRequest, BudgetSession } from "@/lib/api/types/budgets";
import { PersonAvatar } from "../-shared/meta";
import { STAGE_ORDER, STAGES, whyNotTo } from "../-shared/request-stages";

/** The four stages as steps, so anyone (the requester too) sees how far it got. */
export function StageTrack({ request }: { request: BudgetRequest }) {
	const current = STAGE_ORDER.indexOf(request.stage);
	return (
		<ol
			aria-label="Review stage"
			className="grid grid-cols-4 gap-1.5"
			data-testid="request-stage-track"
		>
			{STAGE_ORDER.map((stage, index) => {
				const isCurrent = index === current;
				const isDone = index < current;
				return (
					<li
						key={stage}
						aria-current={isCurrent ? "step" : undefined}
						className="flex min-w-0 flex-col gap-1.5"
					>
						<span
							aria-hidden
							className={cn(
								"h-1 rounded-full",
								isDone || isCurrent ? STAGES[stage].dotClassName : "bg-accent",
								isDone && "opacity-50",
							)}
						/>
						<span
							className={cn(
								"flex items-center gap-1 truncate text-xs",
								isCurrent
									? "font-medium text-foreground"
									: "text-muted-foreground",
							)}
						>
							{isDone ? <CheckIcon className="size-3 shrink-0" /> : null}
							<span className="truncate">{STAGES[stage].label}</span>
						</span>
					</li>
				);
			})}
		</ol>
	);
}

/**
 * The line manager's part: what they said, the form to say it when asked, and, for
 * reviewers, the button to ask them. They vouch for the need; the budget managers decide.
 */
export function LineManagerSection({
	session,
	request,
}: {
	session: BudgetSession;
	request: BudgetRequest;
}) {
	const lineManager = request.lineManager;
	const move = useMutation(moveRequestMutationOptions());
	if (!lineManager) return null;
	const firstName = lineManager.name.split(" ")[0];
	const subjectName =
		request.subject.type === "person"
			? request.subject.person.name.split(" ")[0]
			: request.requester.name.split(" ")[0];

	if (request.canWeighIn) {
		return <WeighIn request={request} subjectName={subjectName} />;
	}

	const canAsk =
		request.stage !== "awaiting-line-manager" &&
		whyNotTo(request, "awaiting-line-manager", session) === null;
	const canTakeBack =
		request.stage === "awaiting-line-manager" && request.canMove;

	return (
		<section
			className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm"
			data-testid="request-line-manager"
		>
			<div className="flex items-start gap-3">
				<PersonAvatar person={lineManager} size="sm" />
				<div className="flex min-w-0 flex-1 flex-col gap-0.5">
					<span>
						<span className="font-medium">{lineManager.name}</span>
						<span className="text-muted-foreground">
							{" "}
							- {subjectName}'s line manager
						</span>
					</span>
					{request.lineManagerView ? (
						<>
							<span
								className={cn(
									"flex items-center gap-1 font-medium [&_svg]:size-3.5",
									request.lineManagerView.supports
										? "text-success"
										: "text-warning",
								)}
							>
								{request.lineManagerView.supports ? (
									<ThumbsUpIcon />
								) : (
									<ThumbsDownIcon />
								)}
								{request.lineManagerView.supports
									? "Supports it"
									: "Has concerns"}
							</span>
							{request.lineManagerView.note ? (
								<span className="text-text-secondary">
									{request.lineManagerView.note}
								</span>
							) : null}
						</>
					) : request.stage === "awaiting-line-manager" ? (
						<span className="text-muted-foreground">
							Asked to weigh in. It comes back to review once {firstName}{" "}
							answers.
						</span>
					) : (
						<span className="text-muted-foreground">
							Not asked. Ask when you want to know if the need is real before
							deciding.
						</span>
					)}
				</div>
			</div>
			{canAsk || canTakeBack ? (
				<div>
					<Button
						variant="outline"
						size="sm"
						disabled={move.isPending}
						onClick={() =>
							move.mutate(
								{
									requestId: request.id,
									stage: canAsk ? "awaiting-line-manager" : "in-review",
								},
								{
									onSuccess: () =>
										snackbar.show(
											canAsk
												? `Asked ${lineManager.name} to weigh in.`
												: "Back in review.",
										),
									onError: (error) => snackbar.show(error.message),
								},
							)
						}
						data-testid={
							canAsk ? "request-ask-line-manager" : "request-back-to-review"
						}
					>
						{canAsk ? <UserRoundSearchIcon /> : <UndoIcon />}
						{canAsk
							? `Ask ${firstName} to weigh in`
							: "Stop waiting, back to review"}
					</Button>
				</div>
			) : null}
		</section>
	);
}

function WeighIn({
	request,
	subjectName,
}: {
	request: BudgetRequest;
	subjectName: string;
}) {
	const [note, setNote] = useState("");
	const [error, setError] = useState<string | null>(null);
	const weighIn = useMutation(weighInMutationOptions());

	function submit(supports: boolean) {
		if (!supports && note.trim().length === 0) {
			setError("Say what concerns you, so the reviewers can weigh it.");
			return;
		}
		setError(null);
		weighIn.mutate(
			{ requestId: request.id, supports, note },
			{
				onSuccess: () => snackbar.show("Thanks: the reviewers have your view."),
				onError: (mutationError) => setError(mutationError.message),
			},
		);
	}

	return (
		<section
			className="flex flex-col gap-3 rounded-xl border border-warning/50 bg-card p-4"
			data-testid="request-weigh-in"
		>
			<div className="flex flex-col gap-1">
				<h3 className="text-sm font-medium">Your view is asked</h3>
				<p className="text-sm text-text-secondary">
					You are {subjectName}'s line manager. Does {subjectName} need this?
					The budget managers decide; your view helps them.
				</p>
			</div>
			<Textarea
				value={note}
				onChange={(event) => setNote(event.target.value)}
				placeholder="A line of context, e.g. what it unblocks (needed if you have concerns)"
				rows={3}
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? "weigh-in-error" : undefined}
				data-testid="request-weigh-in-note"
			/>
			{error ? (
				<p id="weigh-in-error" className="text-sm text-destructive-foreground">
					{error}
				</p>
			) : null}
			<div className="flex flex-wrap gap-2">
				<Button
					variant="brand"
					disabled={weighIn.isPending}
					onClick={() => submit(true)}
					data-testid="request-weigh-in-support"
				>
					<ThumbsUpIcon />
					Support it
				</Button>
				<Button
					variant="outline"
					disabled={weighIn.isPending}
					onClick={() => submit(false)}
					data-testid="request-weigh-in-concerns"
				>
					<ThumbsDownIcon />I have concerns
				</Button>
			</div>
		</section>
	);
}
