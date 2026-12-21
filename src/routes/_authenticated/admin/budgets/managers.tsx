import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { UserCogIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { snackbar } from "@/components/ui/snackbar";
import {
	budgetDirectoryQueryOptions,
	budgetSessionQueryOptions,
	budgetUnitsQueryOptions,
	setBudgetManagerMutationOptions,
} from "@/lib/api/budgets/queries";
import type {
	BudgetPerson,
	BudgetUnit,
	DirectoryEntry,
	ManagerRole,
} from "@/lib/api/types/budgets";
import { seo } from "@/lib/seo";
import { PeoplePalette } from "./-managers/people-palette";
import { RolesLegend, RolesToggle } from "./-managers/roles-legend";
import { UnitCard } from "./-managers/unit-card";
import { HelpTip } from "./-shared/help-tip";
import { DEFAULT_PROVIDER } from "./-shared/providers";

export const Route = createFileRoute("/_authenticated/admin/budgets/managers")({
	loader: ({ context: { queryClient } }) =>
		Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			// Managers are the same on every provider: any one gives the units.
			queryClient.ensureQueryData(budgetUnitsQueryOptions([DEFAULT_PROVIDER])),
			queryClient.ensureQueryData(budgetDirectoryQueryOptions()),
		]),
	head: () => ({
		meta: seo({
			title: "Budget managers",
			description: "Who manages each department, team and group's AI budget.",
		}),
	}),
	component: Managers,
});

/**
 * Who manages each budget, as a board: people on the left, budgets on the right, and a
 * drag from one to the other makes someone a manager. Every unit the user can see is on
 * the board, the ones they can't change too, so the whole picture is in one place.
 */
function Managers() {
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const { data: units } = useSuspenseQuery(
		budgetUnitsQueryOptions([DEFAULT_PROVIDER]),
	);
	const { data: directory } = useSuspenseQuery(budgetDirectoryQueryOptions());
	const setManager = useMutation(setBudgetManagerMutationOptions());
	const [isLegendOpen, setIsLegendOpen] = useState(false);
	const legendId = useId();

	const board = units.filter((unit) => unit.kind !== "organization");
	const canManageAny = board.some((unit) => unit.permissions.canManageManagers);

	if (!canManageAny) {
		return (
			<div
				className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center"
				data-testid="managers-empty"
			>
				<UserCogIcon className="size-8 text-text-dim" />
				<h2 className="text-base font-medium">
					You don't assign budget managers
				</h2>
				<p className="max-w-sm text-sm text-muted-foreground">
					Admins assign department and group managers, department managers
					assign their teams', and group managers their group's.
				</p>
			</div>
		);
	}

	const byId = new Map(units.map((unit) => [unit.id, unit]));
	const people = new Map(directory.map((entry) => [entry.person.id, entry]));
	const visibleIds = new Set(board.map((unit) => unit.id));
	/*
	 * A team whose department the user doesn't see is listed on its own among the
	 * departments, so it is still reachable.
	 */
	const departments = board.filter(
		(unit) =>
			unit.kind === "department" ||
			(unit.kind === "team" &&
				!(unit.parentId && visibleIds.has(unit.parentId))),
	);
	const groups = board.filter((unit) => unit.kind === "group");

	function managersOf(unit: BudgetUnit): BudgetPerson[] {
		return unit.managerIds.flatMap((id) => people.get(id)?.person ?? []);
	}

	function assign(
		unit: BudgetUnit,
		userId: string,
		role: ManagerRole = "manager",
	) {
		const entry: DirectoryEntry | undefined = people.get(userId);
		if (!entry) return;
		if (unit.managerIds.includes(userId)) {
			snackbar.show(`${entry.person.name} already manages ${unit.name}.`);
			return;
		}
		setManager.mutate(
			{ unitId: unit.id, userId, isManager: true, role },
			{
				onSuccess: () =>
					snackbar.show(
						role === "head"
							? `${entry.person.name} now heads ${unit.name}. They were notified.`
							: `${entry.person.name} now manages ${unit.name}'s budget. They were notified.`,
					),
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	/** Makes a department's manager its head, or its head a manager. */
	function setRole(unit: BudgetUnit, person: BudgetPerson, role: ManagerRole) {
		setManager.mutate(
			{ unitId: unit.id, userId: person.id, isManager: true, role },
			{
				onSuccess: () =>
					snackbar.show(
						role === "head"
							? `${person.name} now heads ${unit.name}: they no longer assign its teams' managers.`
							: `${person.name} is now a budget manager of ${unit.name}.`,
					),
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	function remove(unit: BudgetUnit, person: BudgetPerson) {
		setManager.mutate(
			{ unitId: unit.id, userId: person.id, isManager: false },
			{
				onSuccess: () =>
					snackbar.show(`${person.name} no longer manages ${unit.name}.`),
				onError: (error) => snackbar.show(error.message),
			},
		);
	}

	function renderCard(unit: BudgetUnit, nested?: BudgetUnit[]) {
		return (
			<UnitCard
				key={unit.id}
				unit={unit}
				parent={unit.parentId ? byId.get(unit.parentId) : undefined}
				managers={managersOf(unit)}
				directory={directory}
				isPending={setManager.isPending}
				onAssign={assign}
				onRemove={remove}
				onSetRole={setRole}
			>
				{nested && nested.length > 0
					? nested.map((child) => renderCard(child))
					: null}
			</UnitCard>
		);
	}

	return (
		<div className="flex h-full min-h-0" data-testid="managers">
			<PeoplePalette directory={directory} />
			<div className="@container relative min-w-0 flex-1 overflow-y-auto">
				<div className="flex flex-col gap-6 p-6">
					<div className="flex items-center gap-1">
						<h2 className="flex items-center gap-2 text-xl font-medium tracking-tight">
							Budget managers
							<HelpTip label="About budget managers">
								Managers get their budget's requests and alerts. A budget with
								no manager sends its requests one level up.
							</HelpTip>
						</h2>
						<RolesToggle
							isOpen={isLegendOpen}
							controls={legendId}
							onToggle={() => setIsLegendOpen(!isLegendOpen)}
						/>
					</div>

					{isLegendOpen ? (
						<RolesLegend id={legendId} role={session.role} />
					) : null}

					{departments.length > 0 ? (
						<BoardSection title="Departments and teams">
							{departments.map((unit) =>
								renderCard(
									unit,
									unit.kind === "department"
										? board.filter((child) => child.parentId === unit.id)
										: undefined,
								),
							)}
						</BoardSection>
					) : null}

					{groups.length > 0 ? (
						<BoardSection title="Groups">
							{groups.map((unit) => renderCard(unit))}
						</BoardSection>
					) : null}
				</div>
			</div>
		</div>
	);
}

function BoardSection({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className="text-[11px] font-semibold tracking-[0.08em] text-text-dim uppercase">
				{title}
			</h3>
			<div className="grid grid-cols-1 items-start gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3">
				{children}
			</div>
		</section>
	);
}
