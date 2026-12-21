import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { snackbar } from "@/components/ui/snackbar";
import {
	budgetPolicyQueryOptions,
	budgetSessionQueryOptions,
	notificationPreferencesQueryOptions,
	updatePreferencesMutationOptions,
} from "@/lib/api/budgets/queries";
import { seo } from "@/lib/seo";
import { Channels } from "./-notifications/channels";
import { Delivery } from "./-notifications/delivery";
import { CHANNELS } from "./-notifications/labels";
import { Matrix } from "./-notifications/matrix";
import { OrgRules } from "./-notifications/org-rules";
import { Preview } from "./-notifications/preview";
import { HelpTip } from "./-shared/help-tip";
import { Panel } from "./-shared/meta";

export const Route = createFileRoute(
	"/_authenticated/admin/budgets/notifications",
)({
	loader: ({ context: { queryClient } }) =>
		Promise.all([
			queryClient.ensureQueryData(budgetSessionQueryOptions()),
			queryClient.ensureQueryData(notificationPreferencesQueryOptions()),
			queryClient.ensureQueryData(budgetPolicyQueryOptions()),
		]),
	head: () => ({
		meta: seo({
			title: "Budget notifications",
			description: "Where and when you hear about AI budgets and requests.",
		}),
	}),
	component: Notifications,
});

/**
 * The user's own notification settings: channels, which events go where, when, and a
 * preview of what arrives. Organization rules (escalation, reminders) sit beside them,
 * since they decide when most notifications fire.
 */
function Notifications() {
	const { data: session } = useSuspenseQuery(budgetSessionQueryOptions());
	const { data: preferences } = useSuspenseQuery(
		notificationPreferencesQueryOptions(),
	);
	const { data: policy } = useSuspenseQuery(budgetPolicyQueryOptions());
	const update = useMutation(updatePreferencesMutationOptions());

	function showError(error: Error) {
		snackbar.show(error.message);
	}

	return (
		<div className="flex flex-col gap-6 p-6" data-testid="notifications">
			<h2 className="flex items-center gap-2 text-xl font-medium tracking-tight">
				Notifications
				<HelpTip label="About notifications">
					Where and when you hear about budgets
					{session.managesAnything ? " and the requests waiting on you" : ""}.
					These settings are yours alone.
				</HelpTip>
			</h2>

			<Panel title="Channels" description="Where notifications can reach you.">
				<Channels
					preferences={preferences}
					isPending={update.isPending}
					onConnect={(channel, isConnected) =>
						update.mutate(
							{ type: "connection", channel, isConnected },
							{
								onSuccess: () =>
									snackbar.show(
										`${CHANNELS[channel].label} ${isConnected ? "connected" : "disconnected"}.`,
									),
								onError: showError,
							},
						)
					}
				/>
			</Panel>

			<div className="grid grid-cols-1 items-start gap-6 @6xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				<div className="flex min-w-0 flex-col gap-6">
					<Panel
						title="What you get, and where"
						description="Changes save as you go."
					>
						<Matrix
							preferences={preferences}
							onChange={(event, channel, isEnabled) =>
								update.mutate(
									{ type: "matrix", event, channel, isEnabled },
									{ onError: showError },
								)
							}
						/>
					</Panel>

					<Panel title="Timing">
						<Delivery
							preferences={preferences}
							showDigest={preferences.relevantEvents.includes("weekly-digest")}
							onQuietHoursChange={(quietHours) =>
								update.mutate(
									{ type: "quiet-hours", quietHours },
									{ onError: showError },
								)
							}
							onDigestDayChange={(digestDay) =>
								update.mutate(
									{ type: "digest-day", digestDay },
									{ onError: showError },
								)
							}
						/>
					</Panel>

					<Panel
						title="Organization rules"
						description="When waiting requests escalate, and when people hear about their own limit. The same for everyone."
					>
						<OrgRules
							// Remounts after a save elsewhere, so the draft starts from what is stored.
							key={`${policy.escalateAfterHours}-${policy.remindEveryHours}-${policy.personalThresholds.join()}`}
							policy={policy}
						/>
					</Panel>
				</div>

				<Panel
					title="Preview"
					description="What arrives by email and in Slack or Teams. Sample data."
					className="@6xl:sticky @6xl:top-6"
				>
					<Preview preferences={preferences} user={session.user} />
				</Panel>
			</div>
		</div>
	);
}
