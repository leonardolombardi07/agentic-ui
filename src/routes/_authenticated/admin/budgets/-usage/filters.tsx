import { cn } from "cn";
import { ChevronDownIcon, SearchIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import type { BudgetPerson } from "@/lib/api/types/budgets";
import { PersonAvatar } from "../-shared/meta";
import type { Period } from "./aggregate";

/** Day ranges managers ask about most, ending today. */
export const PRESETS = [
	{ id: "7d", label: "Last 7 days", days: 7 },
	{ id: "14d", label: "Last 14 days", days: 14 },
	{ id: "month", label: "Month to date", days: null },
] as const;

/** The preset that gives this period, if any: so a typed range that matches lights it. */
export function presetOf(
	period: Period,
	{ first, today }: { first: string; today: string },
): (typeof PRESETS)[number]["id"] | undefined {
	if (period.to !== today) return undefined;
	return PRESETS.find((preset) => {
		const from =
			preset.days === null ? first : shiftDays(today, -(preset.days - 1));
		return (from < first ? first : from) === period.from;
	})?.id;
}

/** "YYYY-MM-DD" plus or minus some days. */
export function shiftDays(date: string, days: number): string {
	const shifted = new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000);
	return shifted.toISOString().slice(0, 10);
}

const chipClassName =
	"h-7 rounded-full px-3 text-xs whitespace-nowrap text-muted-foreground outline-none transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring aria-pressed:bg-control aria-pressed:font-medium aria-pressed:text-foreground";

/** Preset chips, then the exact range: presets cover most asks, the dates the rest. */
export function PeriodFilter({
	period,
	bounds,
	onChange,
}: {
	period: Period;
	/** The month's first day and today: no spend exists outside them. */
	bounds: { first: string; today: string };
	onChange: (period: Period) => void;
}) {
	const active = presetOf(period, bounds);
	return (
		<div
			className="flex flex-wrap items-center gap-2"
			data-testid="usage-period"
		>
			<div className="flex items-center gap-1">
				{PRESETS.map((preset) => {
					const from =
						preset.days === null
							? bounds.first
							: shiftDays(bounds.today, -(preset.days - 1));
					return (
						<button
							key={preset.id}
							type="button"
							aria-pressed={active === preset.id}
							className={chipClassName}
							onClick={() =>
								onChange({
									from: from < bounds.first ? bounds.first : from,
									to: bounds.today,
								})
							}
							data-testid={`usage-period-${preset.id}`}
						>
							{preset.label}
						</button>
					);
				})}
			</div>
			<div className="flex items-center gap-1.5 text-xs text-muted-foreground">
				<Input
					type="date"
					aria-label="From"
					min={bounds.first}
					max={period.to}
					value={period.from}
					onChange={(event) => {
						if (event.target.value) {
							onChange({ ...period, from: event.target.value });
						}
					}}
					className="h-7 w-34 text-xs"
					data-testid="usage-from"
				/>
				to
				<Input
					type="date"
					aria-label="To"
					min={period.from}
					max={bounds.today}
					value={period.to}
					onChange={(event) => {
						if (event.target.value) {
							onChange({ ...period, to: event.target.value });
						}
					}}
					className="h-7 w-34 text-xs"
					data-testid="usage-to"
				/>
			</div>
		</div>
	);
}

/** Pick some people to compare. None picked means everyone in view. */
export function PeopleFilter({
	people,
	selected,
	onChange,
}: {
	people: BudgetPerson[];
	selected: string[];
	onChange: (selected: string[]) => void;
}) {
	const [query, setQuery] = useState("");
	const shown = people.filter((person) =>
		person.name.toLowerCase().includes(query.trim().toLowerCase()),
	);
	const label =
		selected.length === 0
			? "Everyone"
			: selected.length === 1
				? (people.find((person) => person.id === selected[0])?.name ??
					"1 person")
				: `${selected.length} people`;

	function toggle(id: string) {
		onChange(
			selected.includes(id)
				? selected.filter((other) => other !== id)
				: [...selected, id],
		);
	}

	return (
		<Popover>
			<PopoverTrigger
				render={
					<Button
						variant="secondary"
						size="sm"
						className={cn("max-w-52", selected.length > 0 && "text-brand-text")}
						data-testid="usage-people"
					/>
				}
			>
				<UsersIcon />
				<span className="truncate">{label}</span>
				<ChevronDownIcon className="text-muted-foreground" />
			</PopoverTrigger>
			<PopoverContent align="start" className="flex w-72 flex-col gap-2 p-2">
				<div className="relative">
					<SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
					<Input
						autoFocus
						aria-label="Find a person"
						placeholder="Find a person"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						className="h-8 pl-8 text-sm"
					/>
				</div>
				<ul className="flex max-h-72 flex-col overflow-y-auto">
					{shown.map((person) => (
						<li key={person.id}>
							<label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
								<input
									type="checkbox"
									checked={selected.includes(person.id)}
									onChange={() => toggle(person.id)}
									className="size-3.5 accent-brand"
									data-testid="usage-person-option"
								/>
								<PersonAvatar person={person} size="sm" />
								<span className="truncate">{person.name}</span>
							</label>
						</li>
					))}
					{shown.length === 0 ? (
						<li className="px-2 py-3 text-sm text-muted-foreground">
							Nobody matches.
						</li>
					) : null}
				</ul>
				{selected.length > 0 ? (
					<Button
						variant="ghost"
						size="sm"
						className="self-start"
						onClick={() => onChange([])}
					>
						Clear, show everyone
					</Button>
				) : null}
			</PopoverContent>
		</Popover>
	);
}
