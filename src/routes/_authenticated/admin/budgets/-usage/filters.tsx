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
