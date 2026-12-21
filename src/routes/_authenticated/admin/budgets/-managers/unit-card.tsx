import { cn } from "cn";
import {
	ArrowDownIcon,
	ArrowUpIcon,
	LockIcon,
	UserPlusIcon,
	XIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
	BudgetPerson,
	BudgetUnit,
	DirectoryEntry,
	ManagerRole,
} from "@/lib/api/types/budgets";
import {
	PersonAvatar,
	UNIT_KIND_ICONS,
	UNIT_KIND_LABELS,
} from "../-shared/meta";
import { usePersonDropTarget } from "./drag";
import { matchesPerson } from "./people-palette";

type UnitCardProps = {
	unit: BudgetUnit;
	/** The department of a team, to say who else assigns its managers. */
	parent: BudgetUnit | undefined;
	managers: BudgetPerson[];
	directory: DirectoryEntry[];
	isPending: boolean;
	onAssign: (unit: BudgetUnit, userId: string, role?: ManagerRole) => void;
	onRemove: (unit: BudgetUnit, person: BudgetPerson) => void;
	/** Makes a department's manager its head, or back. */
	onSetRole: (
		unit: BudgetUnit,
		person: BudgetPerson,
		role: ManagerRole,
	) => void;
	/** Teams nested in a department's card. */
	children?: ReactNode;
};

/** Who assigns a unit's managers, for the tooltip of a card the user can't change. */
function whoAssigns(unit: BudgetUnit, parent: BudgetUnit | undefined): string {
	if (unit.kind === "team") {
		return `Admins and ${parent?.name ?? "the department"}'s managers assign ${unit.name}'s managers.`;
	}
	if (unit.kind === "group") {
		return `Admins and ${unit.name}'s managers assign its managers.`;
	}
	return `Only admins assign ${unit.name}'s managers.`;
}

/**
 * A budget and its managers. A drop target for people when the user can assign its
 * managers; otherwise dimmed and inert, with a tooltip saying who can.
 */
export function UnitCard({
	unit,
	parent,
	managers,
	directory,
	isPending,
	onAssign,
	onRemove,
	onSetRole,
	children,
}: UnitCardProps) {
	const canManage = unit.permissions.canManageManagers;
	const hasHeads = unit.kind === "department";
	const { isOver, dropProps } = usePersonDropTarget({
		disabled: !canManage,
		onDrop: (userId) => onAssign(unit, userId),
	});
	const Icon = UNIT_KIND_ICONS[unit.kind];

	return (
		<section
			{...dropProps}
			aria-label={`${unit.name} budget managers`}
			className={cn(
				"flex flex-col gap-3 rounded-xl border border-border bg-card p-3 transition-[background-color,box-shadow] duration-120",
				isOver && "bg-brand-soft ring-2 ring-brand",
			)}
			data-testid="managers-unit"
			data-unit-id={unit.id}
			data-can-manage={canManage}
		>
			<header className="flex items-center gap-2">
				<Icon className="size-4 shrink-0 text-muted-foreground" />
				<div className="flex min-w-0 flex-1 flex-col">
					<h3 className="truncate text-sm font-medium">{unit.name}</h3>
					<span className="text-xs text-muted-foreground">
						{UNIT_KIND_LABELS[unit.kind]} - {unit.memberCount}{" "}
						{unit.memberCount === 1 ? "person" : "people"}
					</span>
				</div>
				{canManage ? (
					<AddManager
						unit={unit}
						managers={managers}
						directory={directory}
						isPending={isPending}
						onAssign={(userId, role) => onAssign(unit, userId, role)}
					/>
				) : (
					<Tooltip>
						<TooltipTrigger
							render={
								<span
									role="img"
									aria-label={whoAssigns(unit, parent)}
									className="flex size-7 shrink-0 items-center justify-center text-text-dim"
									data-testid="managers-unit-locked"
								/>
							}
						>
							<LockIcon className="size-3.5" />
						</TooltipTrigger>
						<TooltipContent className="max-w-64">
							{whoAssigns(unit, parent)}
						</TooltipContent>
					</Tooltip>
				)}
			</header>

			<ul
				className={cn(
					"flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-transparent p-1",
					canManage && "border-border",
					isOver && "border-brand",
				)}
				aria-label="Managers"
			>
				{managers.length === 0 ? (
					<li className="px-1.5 text-xs text-muted-foreground">
						{canManage
							? unit.kind === "group"
								? "No manager yet: requests go to admins. Drop someone here."
								: "No manager yet: requests go up a level. Drop someone here."
							: "No manager: requests go up a level."}
					</li>
				) : (
					managers.map((person) => {
						const isHead = unit.headIds.includes(person.id);
						return (
							<li
								key={person.id}
								className={cn(
									"flex h-8 items-center gap-1.5 rounded-full bg-accent pr-1 pl-1",
									!canManage && "pr-3",
								)}
								data-testid="managers-chip"
								data-user-id={person.id}
								data-role={isHead ? "head" : "manager"}
							>
								<PersonAvatar person={person} size="sm" />
								<span className="text-sm">{person.name}</span>
								{isHead ? (
									<Tooltip>
										<TooltipTrigger
											render={
												<span className="rounded-full bg-card px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground" />
											}
										>
											Head
										</TooltipTrigger>
										<TooltipContent className="max-w-64">
											Runs {unit.name}'s budget and decides its requests, but
											doesn't assign its teams' managers.
										</TooltipContent>
									</Tooltip>
								) : null}
								{canManage && hasHeads ? (
									<Tooltip>
										<TooltipTrigger
											render={
												<Button
													variant="ghost"
													size="icon-xs"
													aria-label={
														isHead
															? `Make ${person.name} a budget manager of ${unit.name}`
															: `Make ${person.name} head of ${unit.name}`
													}
													disabled={isPending}
													onClick={() =>
														onSetRole(unit, person, isHead ? "manager" : "head")
													}
													data-testid="managers-chip-role"
												/>
											}
										>
											{isHead ? <ArrowUpIcon /> : <ArrowDownIcon />}
										</TooltipTrigger>
										<TooltipContent className="max-w-64">
											{isHead
												? "Make budget manager: can also assign the teams' managers"
												: "Make head: keeps the budget, stops assigning managers"}
										</TooltipContent>
									</Tooltip>
								) : null}
								{canManage ? (
									<Tooltip>
										<TooltipTrigger
											render={
												<Button
													variant="ghost"
													size="icon-xs"
													aria-label={`Remove ${person.name} as manager of ${unit.name}`}
													disabled={isPending}
													onClick={() => onRemove(unit, person)}
													data-testid="managers-chip-remove"
												/>
											}
										>
											<XIcon />
										</TooltipTrigger>
										<TooltipContent>
											{isHead ? "Remove as head" : "Remove as manager"}
										</TooltipContent>
									</Tooltip>
								) : null}
							</li>
						);
					})
				)}
			</ul>

			{children ? (
				<div className="flex flex-col gap-2 pl-3">{children}</div>
			) : null}
		</section>
	);
}

/** The keyboard and click way to assign: search and pick, without dragging. */
function AddManager({
	unit,
	managers,
	directory,
	isPending,
	onAssign,
}: {
	unit: BudgetUnit;
	managers: BudgetPerson[];
	directory: DirectoryEntry[];
	isPending: boolean;
	onAssign: (userId: string, role: ManagerRole) => void;
}) {
	const [open, setOpen] = useState(false);
	const [filter, setFilter] = useState("");
	const [role, setRole] = useState<ManagerRole>("manager");
	const hasHeads = unit.kind === "department";
	const candidates = directory.filter(
		(entry) =>
			!managers.some((m) => m.id === entry.person.id) &&
			matchesPerson(entry, filter),
	);

	return (
		<Popover
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) {
					setFilter("");
					setRole("manager");
				}
			}}
		>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={`Add a manager to ${unit.name}`}
									data-testid="managers-unit-add"
								/>
							}
						/>
					}
				>
					<UserPlusIcon />
				</TooltipTrigger>
				<TooltipContent>Add manager</TooltipContent>
			</Tooltip>
			<PopoverContent align="end" className="flex w-72 flex-col gap-2">
				<PopoverTitle>
					{role === "head" ? "Head" : "Manager"} of {unit.name}
				</PopoverTitle>
				{hasHeads ? <RoleChoice value={role} onChange={setRole} /> : null}
				<Input
					value={filter}
					onChange={(event) => setFilter(event.target.value)}
					placeholder="Search people"
					aria-label="Search people"
					autoComplete="off"
					autoFocus
					data-testid="managers-picker-search"
				/>
				<ul className="flex max-h-64 flex-col overflow-y-auto">
					{candidates.length === 0 ? (
						<li className="px-2 py-1.5 text-sm text-muted-foreground">
							Nobody else matches.
						</li>
					) : (
						candidates.map((entry) => (
							<li key={entry.person.id}>
								<button
									type="button"
									disabled={isPending}
									onClick={() => {
										onAssign(entry.person.id, role);
										setOpen(false);
										setFilter("");
									}}
									className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-colors duration-120 hover:bg-accent focus-visible:bg-accent disabled:opacity-50"
									data-testid="managers-picker-option"
									data-user-id={entry.person.id}
								>
									<PersonAvatar person={entry.person} size="sm" />
									<span className="flex min-w-0 flex-col">
										<span className="truncate text-sm">
											{entry.person.name}
										</span>
										<span className="truncate text-xs text-muted-foreground">
											{entry.person.title} - {entry.teamName}
										</span>
									</span>
								</button>
							</li>
						))
					)}
				</ul>
			</PopoverContent>
		</Popover>
	);
}

const ROLE_CHOICES: { value: ManagerRole; label: string; hint: string }[] = [
	{
		value: "manager",
		label: "Budget manager",
		hint: "Runs the budget and assigns its teams' managers",
	},
	{
		value: "head",
		label: "Head",
		hint: "Runs the budget, assigns no managers",
	},
];

/** In a department: whether the person picked next manages it or heads it. */
function RoleChoice({
	value,
	onChange,
}: {
	value: ManagerRole;
	onChange: (role: ManagerRole) => void;
}) {
	return (
		<fieldset
			className="grid grid-cols-2 gap-1"
			data-testid="managers-picker-role"
		>
			<legend className="sr-only">Role</legend>
			{ROLE_CHOICES.map((choice) => {
				const isChecked = choice.value === value;
				return (
					<label
						key={choice.value}
						className={cn(
							"flex cursor-pointer flex-col gap-0.5 rounded-md border border-border px-2 py-1.5 transition-colors duration-120 hover:bg-accent has-focus-visible:ring-1 has-focus-visible:ring-ring",
							isChecked && "border-brand bg-brand-soft/40",
						)}
					>
						<input
							type="radio"
							name="manager-role"
							value={choice.value}
							checked={isChecked}
							onChange={() => onChange(choice.value)}
							className="sr-only"
							data-testid={`managers-picker-role-${choice.value}`}
						/>
						<span className="text-sm leading-tight">{choice.label}</span>
						<span className="text-xs leading-tight text-muted-foreground">
							{choice.hint}
						</span>
					</label>
				);
			})}
		</fieldset>
	);
}
