import { cn } from "cn";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatMoney, formatMoneyCompact } from "../-shared/format";

/** Drags and arrow keys move money in steps of this; Shift moves ten. */
export const STEP = 100;

/** One share of the bar: a child unit's budget, or a person's limit. */
export type SplitItem = {
	id: string;
	/** Shown inside the segment when it fits; short (a first name, a team). */
	label: string;
	/** This cycle's amount, top-ups included, as drafted. */
	value: number;
	/** The least it can go down to, e.g. what it already gave to its own children. */
	min: number;
	/** Differs from what is saved: drawn so the draft reads as a draft. */
	isChanged: boolean;
};

type SplitBarProps = {
	items: SplitItem[];
	/** What the parent has to split: the bar's full width. */
	total: number;
	/** Absent: read-only, no dividers. */
	onChange?: (updates: { id: string; value: number }[]) => void;
	/** What the bar splits, for screen readers: "Engineering's budget". */
	"aria-label": string;
	"data-testid"?: string;
};

/** Width of an element, following resizes. */
function useWidth() {
	const ref = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0);
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setWidth(entry.contentRect.width);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	return { ref, width };
}

function clamp(value: number, min: number, max: number) {
	return Math.min(Math.max(value, min), max);
}

/** About the width of a label in the bar's 11-12px text. Enough to decide if it fits. */
function textWidth(text: string) {
	return text.length * 6.5 + 16;
}

const UNALLOCATED = "unallocated";

/**
 * A budget split as one bar: a segment per share and a hatched one for what is left.
 * Dragging the divider between two segments moves money from one to the other, so the
 * total never changes; the last divider trades with what is unallocated. Each divider is
 * also a keyboard control (arrows, Shift for bigger steps), like the app's resize handles.
 *
 * It only reports drafts: the caller keeps them and saves on an explicit Apply.
 */
export function SplitBar({
	items,
	total,
	onChange,
	"aria-label": ariaLabel,
	"data-testid": testId,
}: SplitBarProps) {
	const { ref, width } = useWidth();
	const allocated = items.reduce((sum, item) => sum + item.value, 0);
	const unallocated = total - allocated;
	// Over-split drafts widen the bar instead of overflowing it; the summary flags them.
	const scale = Math.max(total, allocated, 1);
	const pxPerDollar = width / scale;
	const [active, setActive] = useState<number>();

	let cursor = 0;
	const segments = items.map((item) => {
		const left = cursor;
		cursor += item.value;
		return { item, left, right: cursor };
	});

	/** The neighbours a divider trades between, and how much they hold together. */
	function pairOf(index: number) {
		const left = items[index];
		const right = items[index + 1];
		return {
			left,
			rightId: right?.id ?? UNALLOCATED,
			rightLabel: right?.label ?? "Unallocated",
			rightValue: right ? right.value : Math.max(0, unallocated),
			rightMin: right ? right.min : 0,
		};
	}

	/** Moves the divider so the left neighbour holds `wanted`; the right one gives or takes the difference. */
	function trade(
		index: number,
		start: { left: number; right: number },
		wanted: number,
	) {
		if (!onChange) return;
		const { left, rightId, rightMin } = pairOf(index);
		if (!left) return;
		const pool = start.left + start.right;
		const max = pool - rightMin;
		if (max < left.min) return;
		const next = clamp(Math.round(wanted / STEP) * STEP, left.min, max);
		const updates = [{ id: left.id, value: next }];
		if (rightId !== UNALLOCATED)
			updates.push({ id: rightId, value: pool - next });
		onChange(updates);
	}

	return (
		<div className="flex flex-col gap-1.5">
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset implies form controls; this groups a drawing and its separators. */}
			<div
				ref={ref}
				role="group"
				aria-label={ariaLabel}
				className="relative h-11 w-full rounded-lg bg-control-active/40"
				data-testid={testId}
			>
				{width > 0
					? segments.map(({ item, left, right }) => {
							const x = left * pxPerDollar;
							const w = Math.max(0, (right - left) * pxPerDollar - 2);
							const name = item.label;
							const amount = formatMoneyCompact(item.value);
							const fits = w >= Math.max(textWidth(name), textWidth(amount));
							return (
								<Tooltip key={item.id}>
									<TooltipTrigger
										render={
											<div
												className={cn(
													"absolute inset-y-0 flex flex-col justify-center overflow-hidden rounded-md bg-brand px-2 text-brand-foreground transition-[left,width] duration-75",
													item.isChanged &&
														"bg-brand-hover ring-2 ring-white/50 ring-inset",
												)}
												style={{ left: x, width: w }}
												data-testid="split-segment"
												data-id={item.id}
											/>
										}
									>
										{fits ? (
											<>
												<span className="truncate text-xs font-medium">
													{name}
												</span>
												<span className="truncate text-[11px] tabular-nums opacity-80">
													{amount}
												</span>
											</>
										) : null}
									</TooltipTrigger>
									<TooltipContent>
										{name}: {formatMoney(item.value)}
										{item.min > 0 ? ` (at least ${formatMoney(item.min)})` : ""}
									</TooltipContent>
								</Tooltip>
							);
						})
					: null}

				{width > 0 && unallocated > 0 ? (
					<div
						className="absolute inset-y-0 flex flex-col justify-center overflow-hidden rounded-md px-2 text-muted-foreground ring-1 ring-border ring-inset"
						style={{
							left: allocated * pxPerDollar,
							width: Math.max(0, unallocated * pxPerDollar),
							backgroundImage:
								"repeating-linear-gradient(135deg, var(--control-active) 0 6px, transparent 6px 12px)",
						}}
						data-testid="split-unallocated"
					>
						{unallocated * pxPerDollar >=
						textWidth(`Left ${formatMoneyCompact(unallocated)}`) ? (
							<>
								<span className="truncate text-xs font-medium">
									Unallocated
								</span>
								<span className="truncate text-[11px] tabular-nums">
									{formatMoneyCompact(unallocated)}
								</span>
							</>
						) : null}
					</div>
				) : null}

				{onChange && width > 0
					? segments.map(({ right }, index) => {
							const pair = pairOf(index);
							if (!pair.left) return null;
							return (
								<Divider
									key={pair.left.id}
									x={right * pxPerDollar - 1}
									leftLabel={pair.left.label}
									leftValue={pair.left.value}
									leftMin={pair.left.min}
									rightLabel={pair.rightLabel}
									rightValue={pair.rightValue}
									rightMin={pair.rightMin}
									pxPerDollar={pxPerDollar}
									isActive={active === index}
									onActiveChange={(isActive) =>
										setActive(isActive ? index : undefined)
									}
									onTrade={(start, wanted) => trade(index, start, wanted)}
								/>
							);
						})
					: null}
			</div>
			<div className="flex justify-between text-[11px] text-text-dim tabular-nums">
				<span>$0</span>
				<span>
					{unallocated < 0
						? `${formatMoney(-unallocated)} over ${formatMoney(total)}`
						: formatMoney(total)}
				</span>
			</div>
		</div>
	);
}

/**
 * The handle between two segments. Pointer capture keeps the drag alive off the handle;
 * the trade is always computed from where the drag started, so it never drifts.
 */
function Divider({
	x,
	leftLabel,
	leftValue,
	leftMin,
	rightLabel,
	rightValue,
	rightMin,
	pxPerDollar,
	isActive,
	onActiveChange,
	onTrade,
}: {
	x: number;
	leftLabel: string;
	leftValue: number;
	leftMin: number;
	rightLabel: string;
	rightValue: number;
	rightMin: number;
	pxPerDollar: number;
	isActive: boolean;
	onActiveChange: (isActive: boolean) => void;
	onTrade: (start: { left: number; right: number }, wanted: number) => void;
}) {
	const start = useRef<{ x: number; left: number; right: number } | null>(null);
	const max = leftValue + rightValue - rightMin;

	function handleKeyDown(event: KeyboardEvent) {
		const step = event.shiftKey ? STEP * 10 : STEP;
		let wanted: number;
		if (event.key === "ArrowRight" || event.key === "ArrowUp") {
			wanted = leftValue + step;
		} else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
			wanted = leftValue - step;
		} else if (event.key === "Home") {
			wanted = leftMin;
		} else if (event.key === "End") {
			wanted = max;
		} else {
			return;
		}
		event.preventDefault();
		onTrade({ left: leftValue, right: rightValue }, wanted);
	}

	return (
		<>
			{/* biome-ignore lint/a11y/useSemanticElements: <hr> can't be focusable or draggable; a valued separator is the ARIA splitter pattern. */}
			<div
				role="separator"
				aria-orientation="vertical"
				aria-label={`Move budget between ${leftLabel} and ${rightLabel}`}
				aria-valuenow={Math.round(leftValue)}
				aria-valuemin={Math.round(leftMin)}
				aria-valuemax={Math.round(max)}
				aria-valuetext={`${leftLabel} ${formatMoney(leftValue)}, ${rightLabel} ${formatMoney(rightValue)}`}
				tabIndex={0}
				className="group/divider absolute -top-1 -bottom-1 z-10 flex w-3 -translate-x-1/2 cursor-col-resize touch-none items-center justify-center outline-none select-none"
				style={{ left: x }}
				onPointerDown={(event) => {
					if (event.button !== 0) return;
					event.preventDefault();
					event.currentTarget.setPointerCapture(event.pointerId);
					event.currentTarget.focus();
					start.current = {
						x: event.clientX,
						left: leftValue,
						right: rightValue,
					};
					document.documentElement.style.cursor = "col-resize";
					document.documentElement.style.userSelect = "none";
					onActiveChange(true);
				}}
				onPointerMove={(event) => {
					const origin = start.current;
					if (!origin || pxPerDollar <= 0) return;
					const dollars = (event.clientX - origin.x) / pxPerDollar;
					onTrade(
						{ left: origin.left, right: origin.right },
						origin.left + dollars,
					);
				}}
				onLostPointerCapture={() => {
					start.current = null;
					document.documentElement.style.removeProperty("cursor");
					document.documentElement.style.removeProperty("user-select");
					onActiveChange(false);
				}}
				onFocus={() => onActiveChange(true)}
				onBlur={() => {
					if (!start.current) onActiveChange(false);
				}}
				onKeyDown={handleKeyDown}
				data-testid="split-divider"
			>
				<span
					aria-hidden
					className={cn(
						"h-7 w-1 rounded-full bg-card shadow-[0_0_0_1px_var(--border)] transition-[height,background-color] duration-120 group-hover/divider:h-9 group-hover/divider:bg-foreground group-focus-visible/divider:h-9 group-focus-visible/divider:bg-foreground",
						isActive && "h-9 bg-foreground",
					)}
				/>
			</div>
			{isActive ? (
				<div
					aria-hidden
					className="pointer-events-none absolute -top-9 z-20 -translate-x-1/2 rounded-md bg-popover px-2 py-1 text-[11px] whitespace-nowrap text-popover-foreground tabular-nums shadow-md ring-1 ring-input"
					style={{ left: x }}
				>
					{leftLabel} {formatMoney(leftValue)}
					<span className="px-1.5 text-text-dim">|</span>
					{rightLabel} {formatMoney(rightValue)}
				</div>
			) : null}
		</>
	);
}
