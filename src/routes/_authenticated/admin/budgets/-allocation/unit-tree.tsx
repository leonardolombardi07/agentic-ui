import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { z } from "zod";
import { ResizeHandle } from "@/components/ui/resize-handle";
import type { BudgetCadence, BudgetUnit } from "@/lib/api/types/budgets";
import { resizeDrag } from "@/lib/resize-drag";
import { createPersistedStore } from "@/lib/store";
import { formatMoney, healthOf } from "../-shared/format";
import { UNIT_KIND_ICONS, UsageMeter } from "../-shared/meta";

/** After an amount, so a yearly $72,000 doesn't read like a monthly one. */
const CADENCE_SUFFIX: Record<BudgetCadence, string> = {
	weekly: "/wk",
	// The usual cycle goes unsaid, so the others stand out.
	monthly: "",
	quarterly: "/qtr",
	yearly: "/yr",
	"one-time": " total",
};

const MIN_WIDTH = 200;
const MAX_WIDTH = 420;
const DEFAULT_WIDTH = 248;

/** A preference, like the Knowledge Base's spaces: long unit names need more room in some companies. */
const treeStore = createPersistedStore({
	key: "budgets-unit-tree-v1",
	schema: z.object({ width: z.number().min(MIN_WIDTH).max(MAX_WIDTH) }),
	initialState: { width: DEFAULT_WIDTH },
});

function setWidth(width: number) {
	treeStore.setState(() => ({
		width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)),
	}));
}

/**
 * The units the user manages, as the organization's tree: the organization, departments
 * with their teams, then groups. Each row shows how far into its budget the unit is, so
 * the tree doubles as a heat map of where to look.
 */
export function UnitTree({
	units,
	activeUnitId,
}: {
	/** Only the units the user manages: the tree never hints at the others. */
	units: BudgetUnit[];
	activeUnitId: string;
}) {
	const width = treeStore.useStore((state) => state.width);
	const widthAtDragStart = useRef(width);
	const visibleIds = new Set(units.map((unit) => unit.id));
	const top = units.filter((unit) => unit.kind === "organization");
	/* A team whose department the user can't see is listed at the top level, so it is still reachable. */
	const departments = units.filter(
		(unit) =>
			unit.kind === "department" ||
			(unit.kind === "team" &&
				!(unit.parentId && visibleIds.has(unit.parentId))),
	);
	const groups = units.filter((unit) => unit.kind === "group");

	function renderItem(unit: BudgetUnit, depth = 0) {
		return (
			<UnitItem
				key={unit.id}
				unit={unit}
				depth={depth}
				isActive={unit.id === activeUnitId}
			/>
		);
	}

	return (
		<div
			className="relative flex shrink-0 border-r border-border"
			style={{ width }}
		>
			<nav
				aria-label="Budgets"
				className="relative flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-3"
				data-testid="allocation-tree"
			>
				{top.length > 0 ? (
					<ul className="flex flex-col gap-0.5">
						{top.map((u) => renderItem(u))}
					</ul>
				) : null}
				{departments.length > 0 ? (
					<Section title="Departments">
						<ul className="flex flex-col gap-0.5">
							{departments.map((department) => (
								<li key={department.id}>
									<ul className="flex flex-col gap-0.5">
										{renderItem(department)}
										{department.kind === "department"
											? units
													.filter((unit) => unit.parentId === department.id)
													.map((team) => renderItem(team, 1))
											: null}
									</ul>
								</li>
							))}
						</ul>
					</Section>
				) : null}
				{groups.length > 0 ? (
					<Section title="Groups">
						<ul className="flex flex-col gap-0.5">
							{groups.map((unit) => renderItem(unit))}
						</ul>
					</Section>
				) : null}
			</nav>
			<ResizeHandle
				aria-label="Resize budgets list"
				className="-right-[3.5px]"
				value={width}
				min={MIN_WIDTH}
				max={MAX_WIDTH}
				onResizeStart={() => {
					widthAtDragStart.current = treeStore.getState().width;
					resizeDrag.start();
				}}
				onResizeEnd={resizeDrag.end}
				onResize={(deltaX) => setWidth(widthAtDragStart.current + deltaX)}
				onKeyboardResize={(step) => setWidth(treeStore.getState().width + step)}
				onReset={() => setWidth(DEFAULT_WIDTH)}
				data-testid="allocation-tree-resize"
			/>
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-1">
			<h2 className="flex h-6 items-center px-2 text-[11px] font-semibold tracking-[0.08em] text-text-dim uppercase">
				{title}
			</h2>
			{children}
		</section>
	);
}

function UnitItem({
	unit,
	depth,
	isActive,
}: {
	unit: BudgetUnit;
	depth: number;
	isActive: boolean;
}) {
	const Icon = UNIT_KIND_ICONS[unit.kind];
	const limit = unit.budget + unit.topUp;
	const health = healthOf(unit.spent, limit, unit.cycle);
	return (
		<li>
			<Link
				to="/admin/budgets/allocation"
				search={{ unit: unit.id }}
				aria-current={isActive ? "page" : undefined}
				className={cn(
					"flex flex-col gap-1.5 rounded-md py-1.5 pr-2 text-sm text-text-secondary outline-none transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
					isActive && "bg-accent font-medium text-foreground",
				)}
				style={{ paddingLeft: `${0.5 + depth * 1.25}rem` }}
				data-testid="allocation-tree-item"
				data-unit-id={unit.id}
			>
				<span className="flex items-center gap-2">
					<Icon className="size-4 shrink-0 text-muted-foreground" />
					<span className="min-w-0 flex-1 truncate">{unit.name}</span>
					{health === "over" ? (
						<CircleAlertIcon
							role="img"
							className="size-3.5 shrink-0 text-destructive-foreground"
							aria-label="Over pace"
						/>
					) : health === "watch" ? (
						<TriangleAlertIcon
							role="img"
							className="size-3.5 shrink-0 text-warning"
							aria-label="Watch"
						/>
					) : null}
					<span className="shrink-0 text-[11px] font-normal text-text-dim tabular-nums">
						{formatMoney(limit)}
						{CADENCE_SUFFIX[unit.cycle.cadence]}
					</span>
				</span>
				<UsageMeter
					spent={unit.spent}
					limit={limit}
					cycle={unit.cycle}
					size="sm"
					className="ml-6 w-auto"
				/>
			</Link>
		</li>
	);
}
