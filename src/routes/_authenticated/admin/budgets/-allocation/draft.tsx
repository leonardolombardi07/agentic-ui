import { cn } from "cn";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "../-shared/format";

/** Saved amount of one share, and how low it may go. */
export type DraftBase = {
	id: string;
	label: string;
	/** This cycle's amount, top-ups included. */
	value: number;
	min: number;
};

/**
 * Edits to a split that aren't saved yet. Only overrides are stored, so once the save
 * lands and the data refreshes, clearing them shows the new saved values.
 */
export function useDraft(bases: DraftBase[]) {
	const [overrides, setOverrides] = useState<Record<string, number>>({});

	function amountOf(base: DraftBase): number {
		return overrides[base.id] ?? base.value;
	}

	const changes = bases
		.filter((base) => amountOf(base) !== base.value)
		.map((base) => ({
			id: base.id,
			label: base.label,
			from: base.value,
			to: amountOf(base),
		}));

	return {
		amountOf,
		changes,
		set(updates: { id: string; value: number }[]) {
			setOverrides((prev) => {
				const next = { ...prev };
				for (const update of updates) next[update.id] = update.value;
				return next;
			});
		},
		reset() {
			setOverrides({});
		},
	};
}

/** "+$1,000" / "-$500". */
export function formatDelta(delta: number): string {
	return `${delta > 0 ? "+" : delta < 0 ? "-" : ""}${formatMoney(Math.abs(delta))}`;
}

/**
 * What the draft changes, in one line, with Discard and Save. Sits under the editor it
 * belongs to and says plainly that nothing is saved yet, and on which provider, so
 * nobody walks away thinking a drag already took effect.
 */
export function DraftSummary({
	changes,
	error,
	providerLabel,
	isPending,
	onReset,
	onApply,
	testId,
}: {
	changes: { id: string; label: string; from: number; to: number }[];
	/** Why it can't be applied yet. */
	error?: string;
	/** The provider the changes go to: each provider is a budget of its own. */
	providerLabel: string;
	isPending: boolean;
	onReset: () => void;
	onApply: () => void;
	testId: string;
}) {
	if (changes.length === 0) return null;
	return (
		<div
			className={cn(
				"flex flex-wrap items-center gap-3 rounded-lg px-3 py-2 text-sm",
				error ? "bg-destructive-soft" : "bg-brand-soft",
			)}
			aria-live="polite"
			data-testid={testId}
		>
			<p className="min-w-0 flex-1">
				<span className="font-medium">
					Not saved yet: {changes.length}{" "}
					{changes.length === 1 ? "change" : "changes"} to the {providerLabel}{" "}
					budget.
				</span>{" "}
				<span className="text-text-secondary">
					{changes
						.map(
							(change) =>
								`${change.label} ${formatDelta(change.to - change.from)}`,
						)
						.join(", ")}
				</span>
				{error ? (
					<span className="block text-xs text-destructive-foreground">
						{error}
					</span>
				) : null}
			</p>
			<div className="flex shrink-0 gap-2">
				<Button
					variant="ghost"
					size="sm"
					onClick={onReset}
					disabled={isPending}
					data-testid={`${testId}-reset`}
				>
					Discard changes
				</Button>
				<Button
					variant="brand"
					size="sm"
					onClick={onApply}
					disabled={isPending || Boolean(error)}
					data-testid={`${testId}-apply`}
				>
					{isPending ? "Saving..." : "Save changes"}
				</Button>
			</div>
		</div>
	);
}
