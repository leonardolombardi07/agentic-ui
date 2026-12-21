import { GripVerticalIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import type { DirectoryEntry } from "@/lib/api/types/budgets";
import { HelpTip } from "../-shared/help-tip";
import { PersonAvatar } from "../-shared/meta";
import { personDragProps } from "./drag";

/** Matches every word of the filter against the name, title, team and email. */
export function matchesPerson(entry: DirectoryEntry, filter: string): boolean {
	const terms = filter.toLowerCase().split(/\s+/).filter(Boolean);
	const haystack =
		`${entry.person.name} ${entry.person.title} ${entry.teamName} ${entry.person.email}`.toLowerCase();
	return terms.every((term) => haystack.includes(term));
}

/**
 * Everyone who could manage a budget, to drag onto a unit. Kept beside the board, not in a
 * dialog, so several assignments in a row are just several drags.
 */
export function PeoplePalette({ directory }: { directory: DirectoryEntry[] }) {
	const [filter, setFilter] = useState("");
	const matches = directory.filter((entry) => matchesPerson(entry, filter));

	return (
		<aside
			aria-label="People"
			className="flex w-64 shrink-0 flex-col border-r border-border"
			data-testid="managers-palette"
		>
			<div className="flex flex-col gap-2 border-b border-border p-3">
				<h2 className="flex items-center gap-1 text-sm font-medium">
					People
					<HelpTip label="How to assign managers">
						Drag someone onto a budget to make them its manager.
					</HelpTip>
				</h2>
				<div className="relative">
					<SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						type="search"
						value={filter}
						onChange={(event) => setFilter(event.target.value)}
						placeholder="Search people"
						aria-label="Search people"
						className="pl-8"
						autoComplete="off"
						data-testid="managers-palette-search"
					/>
				</div>
			</div>
			<ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2">
				{matches.length === 0 ? (
					<li className="px-2 py-1.5 text-sm text-muted-foreground">
						Nobody matches "{filter}".
					</li>
				) : (
					matches.map((entry) => (
						<li key={entry.person.id}>
							<div
								{...personDragProps(entry.person.id)}
								className="group flex cursor-grab items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors duration-120 hover:bg-accent active:cursor-grabbing"
								title={`Drag ${entry.person.name} onto a budget`}
								data-testid="managers-person"
								data-user-id={entry.person.id}
							>
								<PersonAvatar person={entry.person} />
								<div className="flex min-w-0 flex-1 flex-col">
									<span className="truncate text-sm">{entry.person.name}</span>
									<span className="truncate text-xs text-muted-foreground">
										{entry.teamName}
										{entry.person.isAdmin
											? " - admin"
											: entry.managedUnitIds.length > 0
												? ` - manages ${entry.managedUnitIds.length}`
												: ""}
									</span>
								</div>
								<GripVerticalIcon className="size-4 shrink-0 text-text-dim opacity-0 transition-opacity group-hover:opacity-100" />
							</div>
						</li>
					))
				)}
			</ul>
		</aside>
	);
}
