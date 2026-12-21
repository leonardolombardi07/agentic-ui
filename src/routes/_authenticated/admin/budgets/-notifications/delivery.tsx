import { useId } from "react";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { NotificationPreferences } from "@/lib/api/types/budgets";
import { HelpTip } from "../-shared/help-tip";
import { formatHour, WEEKDAYS } from "./labels";

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
	value: hour,
	label: formatHour(hour),
}));

const DAYS = WEEKDAYS.map((label, index) => ({ value: index + 1, label }));

/** When non-urgent notifications go out: quiet hours and the digest's day. */
export function Delivery({
	preferences,
	showDigest,
	onQuietHoursChange,
	onDigestDayChange,
}: {
	preferences: NotificationPreferences;
	/** Only people who get the digest choose its day. */
	showDigest: boolean;
	onQuietHoursChange: (
		quietHours: NotificationPreferences["quietHours"],
	) => void;
	onDigestDayChange: (day: number) => void;
}) {
	const switchId = useId();
	const { quietHours } = preferences;

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col gap-2">
				<div className="flex items-center justify-between gap-3">
					<span className="flex items-center gap-1">
						<label htmlFor={switchId} className="text-sm font-medium">
							Quiet hours
						</label>
						<HelpTip label="About quiet hours">
							Email, Slack and Teams wait until they end. Requests about to
							escalate still go out.
						</HelpTip>
					</span>
					<Switch
						id={switchId}
						checked={quietHours.isEnabled}
						onCheckedChange={(isEnabled) =>
							onQuietHoursChange({ ...quietHours, isEnabled })
						}
						data-testid="notifications-quiet-hours"
					/>
				</div>
				<div className="flex items-center gap-2 text-sm text-muted-foreground">
					From
					<HourSelect
						label="Quiet hours start"
						value={quietHours.from}
						disabled={!quietHours.isEnabled}
						onChange={(from) => onQuietHoursChange({ ...quietHours, from })}
					/>
					to
					<HourSelect
						label="Quiet hours end"
						value={quietHours.to}
						disabled={!quietHours.isEnabled}
						onChange={(to) => onQuietHoursChange({ ...quietHours, to })}
					/>
					<span className="text-xs">your time</span>
				</div>
			</div>

			{showDigest ? (
				<div className="flex items-center justify-between gap-3 border-t border-border pt-4">
					<span className="flex items-center gap-1">
						<span className="text-sm font-medium">Weekly digest</span>
						<HelpTip label="About the weekly digest">
							Arrives at 8 AM on the day you pick.
						</HelpTip>
					</span>
					<Select
						items={DAYS}
						value={preferences.digestDay}
						onValueChange={(value) => {
							if (typeof value === "number") onDigestDayChange(value);
						}}
					>
						<SelectTrigger
							aria-label="Digest day"
							className="w-36"
							data-testid="notifications-digest-day"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{DAYS.map((day) => (
								<SelectItem key={day.value} value={day.value}>
									{day.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			) : null}
		</div>
	);
}

function HourSelect({
	label,
	value,
	disabled,
	onChange,
}: {
	label: string;
	value: number;
	disabled: boolean;
	onChange: (hour: number) => void;
}) {
	return (
		<Select
			items={HOURS}
			value={value}
			disabled={disabled}
			onValueChange={(next) => {
				if (typeof next === "number") onChange(next);
			}}
		>
			<SelectTrigger aria-label={label} size="sm" className="w-24">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{HOURS.map((hour) => (
					<SelectItem key={hour.value} value={hour.value}>
						{hour.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
