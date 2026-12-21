import { cn } from "cn";
import { CircleCheckIcon, CircleDashedIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
	NotificationChannel,
	NotificationPreferences,
} from "@/lib/api/types/budgets";
import { HelpTip } from "../-shared/help-tip";
import { CHANNEL_ORDER, CHANNELS } from "./labels";

/**
 * Where notifications can go. Connecting is where a real app would run the Slack or
 * Teams OAuth flow; the mock flips the connection.
 */
export function Channels({
	preferences,
	isPending,
	onConnect,
}: {
	preferences: NotificationPreferences;
	isPending: boolean;
	onConnect: (channel: NotificationChannel, isConnected: boolean) => void;
}) {
	return (
		<ul
			className="grid grid-cols-1 gap-2 @xl:grid-cols-2 @5xl:grid-cols-4"
			data-testid="notifications-channels"
		>
			{CHANNEL_ORDER.map((channel) => {
				const meta = CHANNELS[channel];
				const connection = preferences.channels.find(
					(c) => c.channel === channel,
				);
				const isConnected = connection?.isConnected ?? false;
				const Icon = meta.icon;
				return (
					<li
						key={channel}
						className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3"
						data-testid="notifications-channel"
						data-channel={channel}
						data-connected={isConnected}
					>
						<div className="flex items-center gap-2.5">
							<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent">
								<Icon className="size-4" />
							</span>
							<div className="flex min-w-0 flex-1 flex-col">
								<span className="flex items-center gap-1 text-sm font-medium">
									<span className="truncate">{meta.label}</span>
									<HelpTip label={`About ${meta.label}`}>
										{meta.description}
									</HelpTip>
								</span>
								<span
									className={cn(
										"flex items-center gap-1 text-xs",
										isConnected ? "text-success" : "text-muted-foreground",
									)}
								>
									{isConnected ? (
										<CircleCheckIcon className="size-3" />
									) : (
										<CircleDashedIcon className="size-3" />
									)}
									{isConnected ? "Connected" : "Not connected"}
								</span>
							</div>
						</div>
						<p className="min-h-4 truncate text-xs text-muted-foreground">
							{isConnected && connection?.destination
								? `To ${connection.destination}`
								: null}
						</p>
						{channel === "in-app" ? (
							<span className="text-xs text-text-dim">Always on</span>
						) : (
							<Button
								variant={isConnected ? "ghost" : "secondary"}
								size="sm"
								className="self-start"
								disabled={isPending}
								onClick={() => onConnect(channel, !isConnected)}
								data-testid="notifications-channel-toggle"
							>
								{isConnected ? "Disconnect" : `Connect ${meta.short}`}
							</Button>
						)}
					</li>
				);
			})}
		</ul>
	);
}
