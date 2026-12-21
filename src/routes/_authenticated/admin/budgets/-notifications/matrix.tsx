import { LockIcon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
	NotificationChannel,
	NotificationEvent,
	NotificationPreferences,
} from "@/lib/api/types/budgets";
import { HelpTip } from "../-shared/help-tip";
import { CHANNEL_ORDER, CHANNELS, EVENT_ORDER, EVENTS } from "./labels";

/**
 * Which events reach the user on which channels. Only the events that concern them are
 * rows, so a member isn't asked about approvals they never get.
 */
export function Matrix({
	preferences,
	onChange,
}: {
	preferences: NotificationPreferences;
	onChange: (
		event: NotificationEvent,
		channel: NotificationChannel,
		isEnabled: boolean,
	) => void;
}) {
	const events = EVENT_ORDER.filter((event) =>
		preferences.relevantEvents.includes(event),
	);
	const connected = new Set(
		preferences.channels.filter((c) => c.isConnected).map((c) => c.channel),
	);

	return (
		<div className="overflow-x-auto">
			<table
				className="w-full min-w-[560px] text-sm"
				data-testid="notifications-matrix"
			>
				<thead>
					<tr className="border-b border-border">
						<th
							scope="col"
							className="py-2 pr-4 text-left text-xs font-medium text-muted-foreground"
						>
							Event
						</th>
						{CHANNEL_ORDER.map((channel) => {
							const Icon = CHANNELS[channel].icon;
							const isConnected = connected.has(channel);
							return (
								<th
									key={channel}
									scope="col"
									className="w-20 py-2 text-center text-xs font-medium text-muted-foreground"
								>
									<Tooltip>
										<TooltipTrigger
											render={
												<span className="inline-flex cursor-default flex-col items-center gap-1" />
											}
										>
											<Icon className="size-4" />
											{CHANNELS[channel].short}
										</TooltipTrigger>
										<TooltipContent>
											{isConnected
												? CHANNELS[channel].label
												: `${CHANNELS[channel].label} isn't connected. Connect it above to use it.`}
										</TooltipContent>
									</Tooltip>
								</th>
							);
						})}
					</tr>
				</thead>
				<tbody>
					{events.map((event) => {
						const Icon = EVENTS[event].icon;
						return (
							<tr
								key={event}
								className="border-b border-border last:border-b-0"
								data-testid="notifications-matrix-row"
								data-event={event}
							>
								<th scope="row" className="py-3 pr-4 text-left font-normal">
									<span className="flex items-center gap-2.5">
										<Icon className="size-4 shrink-0 text-muted-foreground" />
										<span className="font-medium">{EVENTS[event].label}</span>
										<HelpTip
											label={`When: ${EVENTS[event].label.toLowerCase()}`}
											className="-ml-1.5"
										>
											{EVENTS[event].when}
										</HelpTip>
									</span>
								</th>
								{CHANNEL_ORDER.map((channel) => {
									const isRequired = preferences.required.some(
										(r) => r.event === event && r.channel === channel,
									);
									const isConnected = connected.has(channel);
									const isOn = preferences.matrix[event][channel];
									const label = `${EVENTS[event].label} by ${CHANNELS[channel].label}`;
									return (
										<td key={channel} className="py-3 text-center">
											{isRequired ? (
												<Tooltip>
													<TooltipTrigger
														render={
															<span
																role="img"
																aria-label={`${label}: always on`}
																className="inline-flex items-center gap-1 text-text-dim"
																data-testid="notifications-required"
															/>
														}
													>
														<Switch
															checked
															disabled
															size="sm"
															aria-hidden
															tabIndex={-1}
														/>
														<LockIcon className="size-3" />
													</TooltipTrigger>
													<TooltipContent className="max-w-60">
														Always on: approvers always see what waits on them
														in the app, so requests can't get lost.
													</TooltipContent>
												</Tooltip>
											) : (
												<Switch
													checked={isOn && isConnected}
													disabled={!isConnected}
													onCheckedChange={(checked) =>
														onChange(event, channel, checked)
													}
													aria-label={label}
													data-testid="notifications-switch"
													data-event={event}
													data-channel={channel}
												/>
											)}
										</td>
									);
								})}
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}
