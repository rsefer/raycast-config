import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { bizErrorMessage, listClients, listEntries } from "../biz";
import { buildDashboard, parseThreshold, readBudgets } from "../client-status";
import { duration, money } from "../format";
import { Preferences } from "../types";
import { summarizeStatuses } from "../widget-summary";

// The same rows as the Client Dashboard. This reads biz directly rather than through getClients, which shows a
// toast on failure, and a widget refresh may not.
async function load() {
	const preferences = getPreferenceValues<Preferences>();
	const thresholds = {
		days: parseThreshold(preferences.invoiceReminderDays),
		amount: parseThreshold(preferences.invoiceReminderAmount),
	};
	const [entries, clients, budgets] = await Promise.all([listEntries(), listClients(), readBudgets()]);
	return summarizeStatuses(buildDashboard(entries, clients, budgets, thresholds));
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export default function ClientSummaryWidget() {
	const { data: summary, isLoading, error, revalidate } = usePromise(load, [], { onError: () => {} });

	// Same thresholds as the dashboard's budget tags.
	const budgetColor =
		summary?.budgetUsed == null
			? Color.Blue
			: summary.budgetUsed >= 1
				? Color.Red
				: summary.budgetUsed >= 0.8
					? Color.Orange
					: Color.Green;

	return (
		<Widget.Stats
			isLoading={isLoading}
			actions={
				<ActionPanel>
					<Action
						title="Open Client Dashboard"
						icon={Icon.BarChart}
						onAction={() => launchCommand({ name: "client-dashboard", type: LaunchType.UserInitiated })}
					/>
					<Action
						title="Invoice"
						icon={{ source: Icon.BankNote, tintColor: Color.Yellow }}
						onAction={() => launchCommand({ name: "invoice", type: LaunchType.UserInitiated })}
					/>
					<Action title="Reload" icon={Icon.RotateClockwise} onAction={revalidate} />
				</ActionPanel>
			}
		>
			{summary && summary.clientCount > 0 && (
				<Widget.Stats.Item
					title="This Month"
					value={duration(summary.monthMinutes)}
					fraction={summary.budgetUsed === null ? undefined : Math.min(1, summary.budgetUsed)}
					color={budgetColor}
					tooltip={
						summary.budgetUsed === null
							? "Logged this month"
							: `${duration(summary.budgetedMinutes)} of ${duration(summary.budgetMinutes)} budgeted, across clients with a budget`
					}
				/>
			)}
			{summary && summary.clientCount > 0 && (
				<Widget.Stats.Item
					title="Unbilled"
					value={
						summary.unbilledAmount === null ? duration(summary.unbilledMinutes) : money.format(summary.unbilledAmount)
					}
					tooltip={`${duration(summary.unbilledMinutes)} across ${plural(summary.unbilledClients, "client")}`}
				/>
			)}
			{summary && summary.clientCount > 0 && (
				<Widget.Stats.Item
					title="Due for Invoice"
					value={String(summary.dueNames.length)}
					tooltip={summary.dueNames.length > 0 ? summary.dueNames.join(", ") : "No one has hit a reminder yet"}
				/>
			)}
			<Widget.EmptyState
				title={error ? "Couldn't load Biz" : "Nothing to show"}
				subtitle={error ? bizErrorMessage(error) : "Clients with hours this month or unbilled time appear here."}
			/>
		</Widget.Stats>
	);
}
