import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { CalendarCogIcon } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { snackbar } from "@/components/ui/snackbar";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import {
	addDays,
	cycleContaining,
	cycleLabel,
	type DateRange,
	perMonth,
} from "@/lib/api/budgets/cycles";
import { setUnitCycleMutationOptions } from "@/lib/api/budgets/queries";
import {
	type BudgetCadence,
	BudgetCadenceSchema,
	type BudgetUnit,
} from "@/lib/api/types/budgets";
import { CADENCE_LABELS } from "../-shared/cycle";
import { formatMoney, perCycle } from "../-shared/format";

const HINTS: Record<BudgetCadence, string> = {
	weekly: "Starts over every Monday",
	monthly: "Starts over on the 1st",
	quarterly: "Jan, Apr, Jul and Oct",
	yearly: "Starts over on Jan 1",
	"one-time": "Fixed dates, doesn't repeat",
};

/**
 * Where a budget's cycle is set: how often it starts over, or the dates of a one-time
 * budget (a launch, a project). Set where budgets are defined, organizations, departments
 * and groups; teams follow their department. Amounts are converted so the money per month
 * stays the same, and the preview says what they become before anything changes.
 */
export function CycleEditor({
	unit,
	today,
}: {
	unit: BudgetUnit;
	today: string;
}) {
	const [isOpen, setIsOpen] = useState(false);
	const [cadence, setCadence] = useState<BudgetCadence>(unit.cycle.cadence);
	const [period, setPeriod] = useState<DateRange>(() =>
		unit.cycle.cadence === "one-time"
			? { start: unit.cycle.start, end: unit.cycle.end }
			: { start: today, end: addDays(today, 89) },
	);
	const setCycle = useMutation(setUnitCycleMutationOptions());
	const titleId = useId();

	const isOneTime = cadence === "one-time";
	const isValid =
		!isOneTime || (period.start <= period.end && period.end >= today);
	const next = isOneTime ? period : cycleContaining(cadence, today, null);
	const isSame =
		cadence === unit.cycle.cadence &&
		(!isOneTime ||
			(period.start === unit.cycle.start && period.end === unit.cycle.end));
	const ratio =
		perMonth(unit.cycle.cadence, unit.cycle) /
		Math.max(perMonth(cadence, next), Number.EPSILON);
	const converted = Math.round((unit.budget * ratio) / 10) * 10;

	function reset(open: boolean) {
		setIsOpen(open);
		if (!open) return;
		setCadence(unit.cycle.cadence);
		setCycle.reset();
	}

	function save() {
		setCycle.mutate(
			{ unitId: unit.id, cadence, fixedPeriod: isOneTime ? period : null },
			{
				onSuccess: () => {
					setIsOpen(false);
					snackbar.show(
						`${unit.name} is now ${CADENCE_LABELS[cadence].toLowerCase()}. Its managers were notified.`,
					);
				},
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	return (
		<Popover open={isOpen} onOpenChange={reset}>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									variant="ghost"
									size="icon-xs"
									aria-label={`Change ${unit.name}'s cycle`}
									data-testid="allocation-cycle-edit"
								/>
							}
						/>
					}
				>
					<CalendarCogIcon />
				</TooltipTrigger>
				<TooltipContent>Change the cycle</TooltipContent>
			</Tooltip>
			<PopoverContent
				className="flex w-80 flex-col gap-3 p-3"
				aria-labelledby={titleId}
				data-testid="allocation-cycle-editor"
			>
				<PopoverTitle id={titleId} className="text-sm font-medium">
					How often {unit.name}'s budget starts over
				</PopoverTitle>
				<div
					role="radiogroup"
					aria-labelledby={titleId}
					className="flex flex-col gap-0.5"
				>
					{BudgetCadenceSchema.options.map((option) => (
						<label
							key={option}
							className={cn(
								"flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors duration-120 hover:bg-accent has-focus-visible:ring-1 has-focus-visible:ring-ring",
								cadence === option && "bg-accent",
							)}
						>
							<input
								type="radio"
								name={`${titleId}-cadence`}
								value={option}
								checked={cadence === option}
								onChange={() => setCadence(option)}
								className="accent-brand"
								data-testid={`allocation-cycle-${option}`}
							/>
							<span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
								<span>{CADENCE_LABELS[option]}</span>
								<span className="text-xs text-muted-foreground">
									{HINTS[option]}
								</span>
							</span>
						</label>
					))}
				</div>

				{isOneTime ? (
					<div className="grid grid-cols-2 gap-2">
						<DateField
							label="Starts"
							value={period.start}
							onChange={(start) => setPeriod((prev) => ({ ...prev, start }))}
							testId="allocation-cycle-start"
						/>
						<DateField
							label="Ends"
							value={period.end}
							min={period.start > today ? period.start : today}
							onChange={(end) => setPeriod((prev) => ({ ...prev, end }))}
							testId="allocation-cycle-end"
						/>
					</div>
				) : null}

				<p
					className="rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground"
					aria-live="polite"
					data-testid="allocation-cycle-preview"
				>
					{!isValid ? (
						<span className="text-destructive-foreground">
							Pick an end date from today on, after the start.
						</span>
					) : isSame ? (
						"That's the current cycle."
					) : (
						<>
							Current cycle:{" "}
							<span className="text-foreground">
								{cycleLabel(cadence, next)}
							</span>
							. {formatMoney(unit.budget)} {perCycle(unit.cycle.cadence)}{" "}
							becomes{" "}
							<span className="font-medium text-foreground tabular-nums">
								{formatMoney(converted)} {perCycle(cadence)}
							</span>
							, and its teams' and people's limits convert the same way.
						</>
					)}
				</p>

				<div className="flex justify-end gap-1.5">
					<Button variant="ghost" size="xs" onClick={() => setIsOpen(false)}>
						Cancel
					</Button>
					<Button
						variant="brand"
						size="xs"
						disabled={!isValid || isSame || setCycle.isPending}
						onClick={save}
						data-testid="allocation-cycle-save"
					>
						Change cycle
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
}

function DateField({
	label,
	value,
	min,
	onChange,
	testId,
}: {
	label: string;
	value: string;
	min?: string;
	onChange: (value: string) => void;
	testId: string;
}) {
	const id = useId();
	return (
		<div className="flex flex-col gap-1">
			<label htmlFor={id} className="text-xs text-muted-foreground">
				{label}
			</label>
			<Input
				id={id}
				type="date"
				value={value}
				min={min}
				required
				onChange={(event) => {
					if (event.target.value) onChange(event.target.value);
				}}
				data-testid={testId}
			/>
		</div>
	);
}
