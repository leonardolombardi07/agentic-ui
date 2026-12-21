import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
	ArrowUpCircleIcon,
	BellIcon,
	CalendarDaysIcon,
	CircleCheckIcon,
	GaugeIcon,
	InboxIcon,
	KanbanIcon,
	type LucideIcon,
	SettingsIcon,
	SlidersHorizontalIcon,
	UserCogIcon,
	UserRoundSearchIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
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
import {
	budgetSessionQueryOptions,
	markNotificationsReadMutationOptions,
	notificationsQueryOptions,
} from "@/lib/api/budgets/queries";
import type {
	Notification,
	NotificationChannel,
	NotificationEvent,
} from "@/lib/api/types/budgets";

const EVENT_ICONS: Record<NotificationEvent, LucideIcon> = {
	"request-created": InboxIcon,
	"request-escalated": ArrowUpCircleIcon,
	"request-decided": CircleCheckIcon,
	"request-moved": KanbanIcon,
	"weigh-in-asked": UserRoundSearchIcon,
	"threshold-reached": GaugeIcon,
	"budget-changed": SlidersHorizontalIcon,
	"role-changed": UserCogIcon,
	"weekly-digest": CalendarDaysIcon,
};

const CHANNEL_NAMES: Record<NotificationChannel, string> = {
	"in-app": "in the app",
	email: "email",
	slack: "Slack",
	teams: "Teams",
};

/** "email and Slack". */
function listChannels(channels: NotificationChannel[]): string {
	const names = channels.map((c) => CHANNEL_NAMES[c]);
	if (names.length <= 1) return names.join("");
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * "3h ago" against the API's clock: the mock's "now" is fixed, so the browser's clock
 * would read the seed as days old.
 */
function ago(iso: string, now: string): string {
	const minutes = Math.round((Date.parse(now) - Date.parse(iso)) / 60_000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes}m ago`;
	if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h ago`;
	return `${Math.round(minutes / (60 * 24))}d ago`;
}

type BellProps = {
	itemClassName: string;
	activeClassName: string;
};

/**
 * The in-app inbox, always one click away: what waits on the user and what happened to
 * their budgets. Opening an item marks it read and goes where it is about.
 */
export function NotificationsBell({
	itemClassName,
	activeClassName,
}: BellProps) {
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);
	// Not suspense: the bar is always on screen and must never wait on the list.
	const { data: notifications = [] } = useQuery(notificationsQueryOptions());
	const { data: session } = useQuery(budgetSessionQueryOptions());
	const markRead = useMutation(markNotificationsReadMutationOptions());
	/* Client-only, like the Home badge: the list changes in the browser after hydration. */
	const isHydrated = useHydrated();
	const unread = isHydrated ? notifications.filter((n) => !n.isRead).length : 0;
	const now = session?.now ?? new Date().toISOString();

	function openItem(notification: Notification) {
		setOpen(false);
		if (!notification.isRead) markRead.mutate([notification.id]);
		const { link } = notification;
		if (link.to === "request") {
			void navigate({
				to: "/admin/budgets/requests",
				search: { request: link.requestId },
			});
		} else if (link.to === "unit") {
			void navigate({
				to: "/admin/budgets/allocation",
				search: { unit: link.unitId },
			});
		} else {
			void navigate({ to: "/admin/budgets/mine" });
		}
	}

	const label =
		unread > 0 ? `Notifications, ${unread} unread` : "Notifications";

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<button
									type="button"
									aria-label={label}
									className={cn(itemClassName, open && activeClassName)}
									data-testid="activity-notifications"
								/>
							}
						/>
					}
				>
					<BellIcon />
					{unread > 0 ? (
						<span
							aria-hidden
							className="pointer-events-none absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-[10px] leading-none font-semibold text-neutral-950 ring-2 ring-sidebar tabular-nums"
							data-testid="notifications-badge"
						>
							{unread > 9 ? "9+" : unread}
						</span>
					) : null}
				</TooltipTrigger>
				<TooltipContent side="right">{label}</TooltipContent>
			</Tooltip>
			<PopoverContent
				side="right"
				align="end"
				sideOffset={8}
				className="flex w-96 flex-col gap-0 p-0"
				data-testid="notifications-popover"
			>
				<div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
					<PopoverTitle className="text-sm text-foreground">
						Notifications
					</PopoverTitle>
					<Button
						variant="ghost"
						size="xs"
						disabled={unread === 0 || markRead.isPending}
						onClick={() => markRead.mutate(undefined)}
						data-testid="notifications-mark-all"
					>
						Mark all as read
					</Button>
				</div>
				{notifications.length === 0 ? (
					<p className="px-3 py-8 text-center text-sm text-muted-foreground">
						Nothing yet. Requests and budget alerts will show up here.
					</p>
				) : (
					<ul className="flex max-h-[min(480px,70dvh)] flex-col overflow-y-auto p-1">
						{notifications.map((notification) => {
							const Icon = EVENT_ICONS[notification.event];
							return (
								<li key={notification.id}>
									<button
										type="button"
										onClick={() => openItem(notification)}
										className="flex w-full gap-3 rounded-md px-2 py-2 text-left outline-none transition-colors duration-120 hover:bg-accent focus-visible:bg-accent"
										data-testid="notifications-item"
										data-read={notification.isRead}
									>
										<span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-muted-foreground">
											<Icon className="size-4" />
										</span>
										<span className="flex min-w-0 flex-1 flex-col gap-0.5">
											<span
												className={cn(
													"text-sm",
													notification.isRead
														? "text-text-secondary"
														: "font-medium text-foreground",
												)}
											>
												{notification.title}
											</span>
											{notification.body ? (
												<span className="line-clamp-2 text-xs text-muted-foreground">
													{notification.body}
												</span>
											) : null}
											<span className="text-[11px] text-text-dim">
												{ago(notification.createdAt, now)}
												{notification.deliveredTo.length > 0
													? ` - also sent by ${listChannels(notification.deliveredTo)}`
													: ""}
											</span>
										</span>
										{notification.isRead ? null : (
											<span
												className="mt-1.5 size-2 shrink-0 rounded-full bg-brand"
												role="img"
												aria-label="Unread"
											/>
										)}
									</button>
								</li>
							);
						})}
					</ul>
				)}
				<Link
					to="/admin/budgets/notifications"
					onClick={() => setOpen(false)}
					className="flex items-center gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
					data-testid="notifications-settings-link"
				>
					<SettingsIcon className="size-3.5" />
					Notification settings
				</Link>
			</PopoverContent>
		</Popover>
	);
}
