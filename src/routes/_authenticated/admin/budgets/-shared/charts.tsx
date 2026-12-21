import { cn } from "cn";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { addDays } from "@/lib/api/budgets/cycles";
import type {
	BudgetProvider,
	CycleSpend,
	DailySpend,
} from "@/lib/api/types/budgets";
import { formatDay, formatMoney, formatMoneyCompact } from "./format";
import { PROVIDER_ORDER, PROVIDERS } from "./providers";

/*
 * Hand-drawn SVG charts: the app has no chart library, and these few forms don't justify
 * one. They follow one set of marks: 2px lines, a 10% area wash, a dashed reference line
 * for the budget, hairline grid, and a hover tooltip on every chart. Each also renders a
 * visually hidden table, so the numbers never depend on seeing the drawing.
 *
 * With several providers added up, the spend and history charts stack one layer per
 * provider in its fixed hue, with a legend: each provider is a budget of its own, so the
 * total never hides which one is spending.
 */

/** One provider's part of a combined chart. */
export type ProviderSeries = { provider: BudgetProvider; daily: DailySpend[] };

/** The providers in a chart, named beside their hue. Text stays in the text inks. */
export function ProviderLegend({
	providers,
	className,
}: {
	providers: BudgetProvider[];
	className?: string;
}) {
	return (
		<ul
			className={cn(
				"flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground",
				className,
			)}
			aria-label="Providers"
			data-testid="provider-legend"
		>
			{PROVIDER_ORDER.filter((provider) => providers.includes(provider)).map(
				(provider) => (
					<li key={provider} className="flex items-center gap-1.5">
						<Swatch provider={provider} />
						{PROVIDERS[provider].label}
					</li>
				),
			)}
		</ul>
	);
}

function Swatch({ provider }: { provider: BudgetProvider }) {
	return (
		<span
			aria-hidden
			className="size-2.5 shrink-0 rounded-[3px]"
			style={{ backgroundColor: PROVIDERS[provider].color }}
		/>
	);
}

/** Series in the fixed provider order, so colours and stacking never reshuffle. */
function ordered<T extends { provider: BudgetProvider }>(series: T[]): T[] {
	return PROVIDER_ORDER.flatMap((provider) =>
		series.filter((each) => each.provider === provider),
	);
}

/** Width of an element, following resizes. Starts at `fallback` so the server renders something sane. */
function useWidth(fallback: number) {
	const ref = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(fallback);
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setWidth(Math.max(120, Math.round(entry.contentRect.width)));
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	return { ref, width };
}

/** Round axis ticks: 0 and up to 4 more, on 1/2/2.5/5 steps. */
function ticksFor(max: number): number[] {
	if (max <= 0) return [0];
	const rough = max / 4;
	const magnitude = 10 ** Math.floor(Math.log10(rough));
	const step =
		[1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ??
		magnitude * 10;
	const ticks: number[] = [];
	for (let value = 0; value <= max + step * 0.001; value += step) {
		ticks.push(value);
	}
	if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
	return ticks;
}

function Tooltip({
	x,
	y,
	width,
	children,
}: {
	x: number;
	y: number;
	width: number;
	children: ReactNode;
}) {
	// Flips to the left of the cursor near the right edge, so it never leaves the chart.
	const flip = x > width - 180;
	return (
		<div
			className="pointer-events-none absolute z-10 flex min-w-36 flex-col gap-0.5 rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-input"
			style={{
				left: flip ? undefined : x + 12,
				right: flip ? width - x + 12 : undefined,
				top: Math.max(0, y - 16),
			}}
		>
			{children}
		</div>
	);
}

function TooltipRow({
	label,
	value,
	provider,
}: {
	label: string;
	value: string;
	/** Marks the row with the provider's swatch. */
	provider?: BudgetProvider;
}) {
	return (
		<span className="flex justify-between gap-4">
			<span className="flex items-center gap-1.5 text-muted-foreground">
				{provider ? <Swatch provider={provider} /> : null}
				{label}
			</span>
			<span className="font-medium tabular-nums">{value}</span>
		</span>
	);
}

const PAD = { top: 16, right: 92, bottom: 24, left: 48 };

/**
 * Spend accumulated through the budget's cycle (a week, month, quarter, year or a one-time
 * span) against the budget: where it is, where it is heading at this pace (dashed), and
 * the line it must stay under.
 */
export function SpendChart({
	daily,
	series,
	budget,
	cycle,
	height = 220,
	className,
}: {
	/** From the cycle's first day to today. */
	daily: DailySpend[];
	/** Each provider's part of `daily`. With more than one, each gets its own layer. */
	series?: ProviderSeries[];
	budget: number;
	cycle: { start: string; daysTotal: number };
	height?: number;
	className?: string;
}) {
	const { ref, width } = useWidth(640);
	const [hover, setHover] = useState<number>();

	const cumulative: number[] = [];
	for (const day of daily) {
		cumulative.push((cumulative[cumulative.length - 1] ?? 0) + day.amount);
	}
	const spent = cumulative[cumulative.length - 1] ?? 0;
	const today = daily.length;
	const forecast = today > 0 ? (spent / today) * cycle.daysTotal : 0;
	const ticks = ticksFor(Math.max(budget, forecast, spent) * 1.05);
	const max = ticks[ticks.length - 1] || 1;

	const plotWidth = Math.max(0, width - PAD.left - PAD.right);
	const plotHeight = height - PAD.top - PAD.bottom;
	const x = (day: number) =>
		PAD.left + ((day - 1) / (cycle.daysTotal - 1)) * plotWidth;
	const y = (value: number) =>
		PAD.top + plotHeight - (value / max) * plotHeight;

	const line = cumulative
		.map((value, i) => `${i === 0 ? "M" : "L"}${x(i + 1)},${y(value)}`)
		.join(" ");
	const area = `${line} L${x(today)},${y(0)} L${x(1)},${y(0)} Z`;
	const layers = series && series.length > 1 ? stack(series, daily) : null;
	const pathOf = (values: number[]) =>
		values
			.map((value, i) => `${i === 0 ? "M" : "L"}${x(i + 1)},${y(value)}`)
			.join(" ");
	const isOver = forecast > budget;
	// Five dates spread over the cycle, whatever its length.
	const dayLabels = [
		...new Set(
			[0, 0.25, 0.5, 0.75, 1].map(
				(ratio) => Math.round(ratio * (cycle.daysTotal - 1)) + 1,
			),
		),
	];

	function handleMove(event: React.PointerEvent<SVGRectElement>) {
		const rect = event.currentTarget.getBoundingClientRect();
		const ratio = (event.clientX - rect.left) / rect.width;
		const day = Math.round(ratio * (cycle.daysTotal - 1)) + 1;
		setHover(Math.min(Math.max(day, 1), today));
	}

	const hovered = hover ? daily[hover - 1] : undefined;

	return (
		<div ref={ref} className={cn("relative w-full", className)}>
			<svg
				width={width}
				height={height}
				role="img"
				aria-label={`Spend this cycle: ${formatMoney(spent)} of a ${formatMoney(budget)} budget, forecast ${formatMoney(forecast)} at its end.`}
				className="block overflow-visible"
			>
				{ticks.map((tick) => (
					<g key={tick}>
						<line
							x1={PAD.left}
							x2={width - PAD.right}
							y1={y(tick)}
							y2={y(tick)}
							className="stroke-border"
							strokeWidth={1}
						/>
						<text
							x={PAD.left - 8}
							y={y(tick)}
							textAnchor="end"
							dominantBaseline="middle"
							className="fill-text-dim text-[10px] tabular-nums"
						>
							{formatMoneyCompact(tick)}
						</text>
					</g>
				))}
				{dayLabels.map((day) => (
					<text
						key={day}
						x={x(day)}
						y={height - 6}
						textAnchor="middle"
						className="fill-text-dim text-[10px]"
					>
						{formatDay(`${addDays(cycle.start, day - 1)}T00:00:00Z`)}
					</text>
				))}

				{layers ? (
					layers.map((layer) => (
						<path
							key={layer.provider}
							d={bandPath(layer.upper, layer.lower, x, y)}
							style={{ fill: PROVIDERS[layer.provider].color }}
							fillOpacity={0.85}
							data-testid={`spend-layer-${layer.provider}`}
						/>
					))
				) : (
					<path d={area} className="fill-brand/10" />
				)}
				{/* A 2px surface line between layers, so neighbouring hues never touch. */}
				{layers
					? layers
							.slice(0, -1)
							.map((layer) => (
								<path
									key={layer.provider}
									d={pathOf(layer.upper)}
									fill="none"
									className="stroke-card"
									strokeWidth={2}
									strokeLinejoin="round"
								/>
							))
					: null}

				{/* Budget: the reference line, named and numbered at its end. */}
				<line
					x1={PAD.left}
					x2={width - PAD.right}
					y1={y(budget)}
					y2={y(budget)}
					className="stroke-text-secondary"
					strokeWidth={1.5}
					strokeDasharray="6 4"
				/>
				<text
					x={width - PAD.right + 8}
					y={y(budget)}
					dominantBaseline="middle"
					className="fill-text-secondary text-[11px] font-medium tabular-nums"
				>
					Budget {formatMoneyCompact(budget)}
				</text>

				{today > 0 && today < cycle.daysTotal ? (
					<>
						<line
							x1={x(today)}
							x2={x(cycle.daysTotal)}
							y1={y(spent)}
							y2={y(forecast)}
							// Neutral over layers: blue would read as Claude's.
							className={
								isOver
									? "stroke-destructive"
									: layers
										? "stroke-text-secondary"
										: "stroke-brand"
							}
							strokeWidth={2}
							strokeDasharray="4 4"
							strokeLinecap="round"
						/>
						<circle
							cx={x(cycle.daysTotal)}
							cy={y(forecast)}
							r={4}
							className={cn(
								"stroke-card",
								isOver
									? "fill-destructive"
									: layers
										? "fill-text-secondary"
										: "fill-brand",
							)}
							strokeWidth={2}
						/>
						<text
							x={width - PAD.right + 8}
							y={
								Math.abs(y(forecast) - y(budget)) < 14
									? y(forecast) + (forecast > budget ? -14 : 14)
									: y(forecast)
							}
							dominantBaseline="middle"
							className={cn(
								"text-[11px] font-medium tabular-nums",
								isOver ? "fill-destructive-foreground" : "fill-text-secondary",
							)}
						>
							Forecast {formatMoneyCompact(forecast)}
						</text>
					</>
				) : null}

				{layers ? null : (
					<path
						d={line}
						fill="none"
						className="stroke-brand"
						strokeWidth={2}
						strokeLinejoin="round"
						strokeLinecap="round"
					/>
				)}
				{today > 0 ? (
					<circle
						cx={x(today)}
						cy={y(spent)}
						r={4}
						className={cn(
							"stroke-card",
							layers ? "fill-foreground" : "fill-brand",
						)}
						strokeWidth={2}
					/>
				) : null}

				{hover ? (
					<>
						<line
							x1={x(hover)}
							x2={x(hover)}
							y1={PAD.top}
							y2={PAD.top + plotHeight}
							className="stroke-ring"
							strokeWidth={1}
						/>
						<circle
							cx={x(hover)}
							cy={y(cumulative[hover - 1] ?? 0)}
							r={4}
							className={cn(
								"stroke-card",
								layers ? "fill-foreground" : "fill-brand",
							)}
							strokeWidth={2}
						/>
					</>
				) : null}

				<rect
					x={PAD.left}
					y={PAD.top}
					width={plotWidth}
					height={plotHeight}
					fill="transparent"
					onPointerMove={handleMove}
					onPointerLeave={() => setHover(undefined)}
				/>
			</svg>
			{hover && hovered ? (
				<Tooltip x={x(hover)} y={y(cumulative[hover - 1] ?? 0)} width={width}>
					<span className="font-medium">{formatDay(hovered.date)}</span>
					<TooltipRow label="That day" value={formatMoney(hovered.amount)} />
					<TooltipRow
						label="So far"
						value={formatMoney(cumulative[hover - 1] ?? 0)}
					/>
					{layers
						? [...layers]
								.reverse()
								.map((layer) => (
									<TooltipRow
										key={layer.provider}
										provider={layer.provider}
										label={PROVIDERS[layer.provider].label}
										value={formatMoney(layer.own[hover - 1] ?? 0)}
									/>
								))
						: null}
					<TooltipRow label="Budget" value={formatMoney(budget)} />
				</Tooltip>
			) : null}
			{layers ? (
				<ProviderLegend
					providers={layers.map((layer) => layer.provider)}
					className="mt-2 pl-12"
				/>
			) : null}
			<table className="sr-only">
				<caption>Daily spend this cycle</caption>
				<thead>
					<tr>
						<th>Day</th>
						<th>Spend</th>
						<th>So far</th>
					</tr>
				</thead>
				<tbody>
					{daily.map((day, i) => (
						<tr key={day.date}>
							<td>{formatDay(day.date)}</td>
							<td>{formatMoney(day.amount)}</td>
							<td>{formatMoney(cumulative[i] ?? 0)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

/**
 * Each provider's spend so far, stacked in the fixed order: `lower` and `upper` bound its
 * layer, `own` is its part alone. Days line up by date, as the total's do.
 */
function stack(series: ProviderSeries[], daily: DailySpend[]) {
	let below = daily.map(() => 0);
	return ordered(series).map((each) => {
		const byDate = new Map(each.daily.map((day) => [day.date, day.amount]));
		let running = 0;
		const own = daily.map((day) => {
			running += byDate.get(day.date) ?? 0;
			return running;
		});
		const lower = below;
		const upper = own.map((value, i) => value + (lower[i] ?? 0));
		below = upper;
		return { provider: each.provider, own, lower, upper };
	});
}

/** A layer: along its top edge from the first day, back along its bottom edge. */
function bandPath(
	upper: number[],
	lower: number[],
	x: (day: number) => number,
	y: (value: number) => number,
): string {
	if (upper.length === 0) return "";
	const top = upper.map(
		(value, i) => `${i === 0 ? "M" : "L"}${x(i + 1)},${y(value)}`,
	);
	const bottom = lower.map((value, i) => `L${x(i + 1)},${y(value)}`).reverse();
	return `${top.join(" ")} ${bottom.join(" ")} Z`;
}

const HISTORY_PAD = { top: 16, right: 8, bottom: 24, left: 48 };

/**
 * Past cycles (months, quarters, years...) against their budgets, and this cycle's
 * forecast as a lighter column. Each cycle's budget is a short dashed cap over its column.
 */
export function HistoryChart({
	history,
	current,
	series,
	height = 200,
	className,
}: {
	history: CycleSpend[];
	/** This cycle: spent so far and the forecast. */
	current: { label: string; spent: number; forecast: number; budget: number };
	/**
	 * Each provider's past cycles and spend so far. With more than one, every column is
	 * split into one segment per provider.
	 */
	series?: { provider: BudgetProvider; history: CycleSpend[]; spent: number }[];
	height?: number;
	className?: string;
}) {
	const { ref, width } = useWidth(360);
	const [hover, setHover] = useState<number>();
	const months = [
		...history.map((m) => ({ ...m, isCurrent: false, forecast: m.amount })),
		{
			label: current.label,
			amount: current.spent,
			budget: current.budget,
			forecast: current.forecast,
			isCurrent: true,
		},
	];
	const ticks = ticksFor(
		Math.max(...months.map((m) => Math.max(m.budget, m.forecast))) * 1.05,
	);
	const max = ticks[ticks.length - 1] || 1;
	const plotWidth = Math.max(0, width - HISTORY_PAD.left - HISTORY_PAD.right);
	const plotHeight = height - HISTORY_PAD.top - HISTORY_PAD.bottom;
	const band = plotWidth / months.length;
	const barWidth = Math.min(24, band * 0.5);
	const y = (value: number) =>
		HISTORY_PAD.top + plotHeight - (value / max) * plotHeight;
	const hovered = hover === undefined ? undefined : months[hover];
	const parts = series && series.length > 1 ? ordered(series) : null;
	/** Each provider's spend in a column, bottom up. */
	function segmentsOf(index: number) {
		if (!parts) return [];
		const month = months[index];
		return parts.map((part) => ({
			provider: part.provider,
			amount: month?.isCurrent
				? part.spent
				: (part.history.find((h) => h.label === month?.label)?.amount ?? 0),
		}));
	}

	return (
		<div ref={ref} className={cn("relative w-full", className)}>
			<svg
				width={width}
				height={height}
				role="img"
				aria-label="Spend by cycle against the budget"
				className="block"
			>
				{ticks.map((tick) => (
					<g key={tick}>
						<line
							x1={HISTORY_PAD.left}
							x2={width - HISTORY_PAD.right}
							y1={y(tick)}
							y2={y(tick)}
							className="stroke-border"
						/>
						<text
							x={HISTORY_PAD.left - 8}
							y={y(tick)}
							textAnchor="end"
							dominantBaseline="middle"
							className="fill-text-dim text-[10px] tabular-nums"
						>
							{formatMoneyCompact(tick)}
						</text>
					</g>
				))}
				{months.map((month, index) => {
					const center = HISTORY_PAD.left + band * index + band / 2;
					const left = center - barWidth / 2;
					const isOver = month.forecast > month.budget;
					return (
						<g key={month.label}>
							{month.isCurrent ? (
								<path
									d={columnPath(left, y(month.forecast), barWidth, y(0))}
									className={isOver ? "fill-destructive/25" : "fill-brand/25"}
								/>
							) : null}
							{parts ? (
								<g
									className={cn(
										hover !== undefined && hover !== index && "opacity-50",
									)}
								>
									{
										segmentsOf(index).reduce<{
											base: number;
											marks: ReactNode[];
										}>(
											(acc, segment, at, all) => {
												const top = acc.base + segment.amount;
												const isTop = at === all.length - 1;
												// 2px of surface between segments; only the top one is rounded.
												const bottomY = y(acc.base) - (at === 0 ? 0 : 1);
												const topY = Math.min(
													bottomY,
													y(top) + (isTop ? 0 : 1),
												);
												acc.marks.push(
													<path
														key={segment.provider}
														d={
															isTop
																? columnPath(left, topY, barWidth, bottomY)
																: `M${left},${bottomY} V${topY} H${left + barWidth} V${bottomY} Z`
														}
														style={{ fill: PROVIDERS[segment.provider].color }}
													/>,
												);
												return { base: top, marks: acc.marks };
											},
											{ base: 0, marks: [] },
										).marks
									}
								</g>
							) : (
								<path
									d={columnPath(left, y(month.amount), barWidth, y(0))}
									className={cn(
										month.amount > month.budget
											? "fill-destructive"
											: "fill-brand",
										hover !== undefined && hover !== index && "opacity-50",
									)}
								/>
							)}
							<line
								x1={left - 4}
								x2={left + barWidth + 4}
								y1={y(month.budget)}
								y2={y(month.budget)}
								className="stroke-text-secondary"
								strokeWidth={1.5}
								strokeDasharray="3 2"
							/>
							<text
								x={center}
								y={height - 6}
								textAnchor="middle"
								className={cn(
									"text-[10px]",
									month.isCurrent
										? "fill-foreground font-medium"
										: "fill-text-dim",
								)}
							>
								{month.label}
							</text>
							<rect
								x={HISTORY_PAD.left + band * index}
								y={HISTORY_PAD.top}
								width={band}
								height={plotHeight}
								fill="transparent"
								onPointerEnter={() => setHover(index)}
								onPointerLeave={() => setHover(undefined)}
							/>
						</g>
					);
				})}
			</svg>
			{hovered && hover !== undefined ? (
				<Tooltip
					x={HISTORY_PAD.left + band * hover + band / 2}
					y={y(Math.max(hovered.forecast, hovered.budget))}
					width={width}
				>
					<span className="font-medium">
						{hovered.label}
						{hovered.isCurrent ? " (so far)" : ""}
					</span>
					<TooltipRow label="Spent" value={formatMoney(hovered.amount)} />
					{[...segmentsOf(hover)].reverse().map((segment) => (
						<TooltipRow
							key={segment.provider}
							provider={segment.provider}
							label={PROVIDERS[segment.provider].label}
							value={formatMoney(segment.amount)}
						/>
					))}
					{hovered.isCurrent ? (
						<TooltipRow
							label="Forecast"
							value={formatMoney(hovered.forecast)}
						/>
					) : null}
					<TooltipRow label="Budget" value={formatMoney(hovered.budget)} />
				</Tooltip>
			) : null}
			{parts ? (
				<ProviderLegend
					providers={parts.map((part) => part.provider)}
					className="mt-2 pl-12"
				/>
			) : null}
			<table className="sr-only">
				<caption>Spend by cycle</caption>
				<thead>
					<tr>
						<th>Cycle</th>
						<th>Spent</th>
						<th>Budget</th>
					</tr>
				</thead>
				<tbody>
					{months.map((month) => (
						<tr key={month.label}>
							<td>{month.label}</td>
							<td>{formatMoney(month.amount)}</td>
							<td>{formatMoney(month.budget)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

/** A column with a 4px rounded top and a square base. */
function columnPath(
	x: number,
	top: number,
	width: number,
	base: number,
): string {
	const height = base - top;
	if (height <= 0) return "";
	const r = Math.min(4, height, width / 2);
	return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${base} Z`;
}

/** Tiny daily columns, for a row or a card. Hover names the day. */
export function DailySparkline({
	daily,
	limitPerDay,
	height = 40,
	className,
}: {
	daily: DailySpend[];
	/** The even daily share of the limit, drawn as a dashed line: above it means fast. */
	limitPerDay?: number;
	height?: number;
	className?: string;
}) {
	const { ref, width } = useWidth(240);
	const [hover, setHover] = useState<number>();
	const max =
		Math.max(...daily.map((d) => d.amount), limitPerDay ?? 0, 1) * 1.1;
	const band = width / Math.max(daily.length, 1);
	const barWidth = Math.max(2, Math.min(10, band - 2));
	const hovered = hover === undefined ? undefined : daily[hover];
	return (
		<div ref={ref} className={cn("relative w-full", className)}>
			<svg
				width={width}
				height={height}
				role="img"
				aria-label={`Daily spend over ${daily.length} days`}
				className="block"
			>
				{daily.map((day, index) => {
					const barHeight = (day.amount / max) * height;
					const left = band * index + (band - barWidth) / 2;
					return (
						<g key={day.date}>
							<path
								d={columnPath(left, height - barHeight, barWidth, height)}
								className={cn(
									"fill-brand",
									hover !== undefined && hover !== index && "opacity-40",
								)}
							/>
							<rect
								x={band * index}
								y={0}
								width={band}
								height={height}
								fill="transparent"
								onPointerEnter={() => setHover(index)}
								onPointerLeave={() => setHover(undefined)}
							/>
						</g>
					);
				})}
				{limitPerDay ? (
					<line
						x1={0}
						x2={width}
						y1={height - (limitPerDay / max) * height}
						y2={height - (limitPerDay / max) * height}
						className="pointer-events-none stroke-text-secondary"
						strokeWidth={1.5}
						strokeDasharray="6 4"
					/>
				) : null}
			</svg>
			{hovered && hover !== undefined ? (
				<Tooltip x={band * hover + band / 2} y={0} width={width}>
					<span className="font-medium">{formatDay(hovered.date)}</span>
					<TooltipRow label="Spent" value={formatMoney(hovered.amount)} />
				</Tooltip>
			) : null}
		</div>
	);
}

/**
 * Horizontal bars, sorted, each labeled with its value: a breakdown. One hue, unless an
 * item says which provider it is: then its bar wears that provider's hue.
 */
export function BarList({
	items,
	className,
}: {
	items: {
		id: string;
		label: ReactNode;
		value: number;
		detail?: string;
		provider?: BudgetProvider;
	}[];
	className?: string;
}) {
	const max = Math.max(...items.map((item) => item.value), 1);
	const sorted = [...items].sort((a, b) => b.value - a.value);
	return (
		<ul className={cn("flex flex-col gap-2.5", className)}>
			{sorted.map((item) => (
				<li key={item.id} className="flex flex-col gap-1" title={item.detail}>
					<div className="flex items-baseline justify-between gap-3 text-sm">
						<span className="min-w-0 truncate">{item.label}</span>
						<span className="shrink-0 text-xs font-medium tabular-nums text-text-secondary">
							{formatMoney(item.value)}
						</span>
					</div>
					<div className="h-1.5 w-full overflow-hidden rounded-full bg-control-active">
						<div
							className={cn(
								"h-full rounded-full",
								!item.provider && "bg-brand",
							)}
							style={{
								width: `${(item.value / max) * 100}%`,
								backgroundColor: item.provider
									? PROVIDERS[item.provider].color
									: undefined,
							}}
						/>
					</div>
				</li>
			))}
		</ul>
	);
}
