import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BudgetRole, BudgetSession } from "@/lib/api/types/budgets";
import { PersonAvatar } from "../-shared/meta";
import { ControlField } from "./control-field";

type ViewAsProps = {
	session: BudgetSession;
	/** In the compact header: the person's avatar, who they are in a tooltip. */
	isCompact?: boolean;
	isPending: boolean;
	onChange: (userId: string) => void;
};

/** Short on purpose: in the switcher the role is what tells the personas apart. */
const ROLES: Record<BudgetRole, string> = {
	admin: "Admin",
	"department-manager": "Department manager",
	"department-head": "Department head",
	"team-manager": "Team manager",
	"group-manager": "Group manager",
	member: "Member",
};

/**
 * Prototype only: see the budgets as someone with another role, to check what each one
 * gets. The role leads and the name follows, since the role is what changes the page.
 * It goes away with the mock backend, when the signed-in user is the only one.
 */
export function ViewAs({
	session,
	isCompact = false,
	isPending,
	onChange,
}: ViewAsProps) {
	const firstName = session.user.name.split(" ")[0];
	const label = `View as: ${ROLES[session.role]}, ${session.user.name}`;
	return (
		<ControlField label="View as" isCompact={isCompact}>
			<DropdownMenu>
				{isCompact ? (
					<Tooltip>
						<TooltipTrigger
							render={
								<DropdownMenuTrigger
									disabled={isPending}
									render={
										<Button
											variant="ghost"
											size="sm"
											aria-label={label}
											className="gap-1 px-1"
											data-testid="admin-view-as"
										/>
									}
								/>
							}
						>
							<PersonAvatar person={session.user} size="sm" />
							<ChevronDownIcon className="text-muted-foreground" />
						</TooltipTrigger>
						<TooltipContent>{label}</TooltipContent>
					</Tooltip>
				) : (
					<DropdownMenuTrigger
						disabled={isPending}
						render={
							<Button
								variant="outline"
								aria-label={label}
								className="h-9 justify-between gap-3 px-3"
								data-testid="admin-view-as"
							/>
						}
					>
						<span className="flex items-baseline gap-1.5">
							<span className="font-medium">{ROLES[session.role]}</span>
							<span className="text-muted-foreground">{firstName}</span>
						</span>
						<ChevronDownIcon className="text-muted-foreground" />
					</DropdownMenuTrigger>
				)}
				<DropdownMenuContent align="end" className="w-64">
					<DropdownMenuGroup>
						<DropdownMenuLabel>View as (prototype)</DropdownMenuLabel>
						{session.personas.map(({ person, role }) => (
							<DropdownMenuItem
								key={person.id}
								className="h-auto items-start py-1.5"
								onClick={() => {
									if (person.id !== session.user.id) onChange(person.id);
								}}
								data-testid="admin-view-as-option"
								data-user-id={person.id}
							>
								<CheckIcon
									className={
										person.id === session.user.id
											? "mt-0.5"
											: "invisible mt-0.5"
									}
								/>
								<span className="flex flex-col">
									<span className="font-medium">{ROLES[role]}</span>
									<span className="text-xs text-muted-foreground">
										{person.name}
									</span>
								</span>
							</DropdownMenuItem>
						))}
					</DropdownMenuGroup>
				</DropdownMenuContent>
			</DropdownMenu>
		</ControlField>
	);
}
