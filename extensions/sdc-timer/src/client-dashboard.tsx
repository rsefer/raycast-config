import { Action, ActionPanel, Color, Form, Icon, LaunchType, List, Toast, getPreferenceValues, launchCommand, showToast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import moment from "moment";
import { useMemo } from "react";
import { ClientStatus, buildDashboard, parseThreshold, readBudgets, setBudget } from "./client-status";
import { getClients } from "./get-clients";
import { invoiceUrl, trackedMinutesByClient } from "./invoice-url";
import { readHourEntries } from "./hours-file";
import { formatDuration, minutesToMilliseconds, startTimer } from "./Timer";
import { Client, Preferences } from "./types";

const preferences = getPreferenceValues<Preferences>();
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const thresholds = { days: parseThreshold(preferences.invoiceReminderDays), amount: parseThreshold(preferences.invoiceReminderAmount) };

const duration = (minutes: number) => formatDuration(minutesToMilliseconds(minutes), "short");

async function load() {
	const [entries, clients, budgets] = await Promise.all([readHourEntries(), getClients(), readBudgets()]);
	return { entries, clients, budgets };
}

function BudgetForm({ status, onSaved }: { status: ClientStatus; onSaved: () => void }) {
	const { pop } = useNavigation();
	return (
		<Form
			navigationTitle={`Monthly Budget · ${status.name}`}
			actions={
				<ActionPanel>
					<Action.SubmitForm
						title="Save Budget"
						onSubmit={async (values: { hours: string }) => {
							const text = values.hours.trim();
							const hours = text === "" ? null : Number(text);
							if (hours !== null && (!Number.isFinite(hours) || hours < 0)) {
								await showToast({ style: Toast.Style.Failure, title: "Enter a number of hours" });
								return;
							}
							await setBudget(status.clientId, hours);
							await showToast({ title: hours ? `Budget set to ${hours}h a month` : "Budget removed" });
							onSaved();
							pop();
						}}
					/>
				</ActionPanel>
			}
		>
			<Form.TextField
				id="hours"
				title="Hours per Month"
				placeholder="e.g. 20"
				defaultValue={status.budgetHours ? String(status.budgetHours) : ""}
				info="Leave blank to remove the budget. It's kept on this Mac only."
			/>
		</Form>
	);
}

function describe(status: ClientStatus): string {
	const lines = [`${status.name}`, `This month: ${duration(status.monthMinutes)}${status.budgetHours ? ` of ${status.budgetHours}h` : ""}`];
	if (status.unbilledMinutes > 0) {
		lines.push(
			`Unbilled: ${duration(status.unbilledMinutes)}${status.unbilledAmount !== null ? ` (${money.format(status.unbilledAmount)})` : ""}${
				status.unbilledDays !== null ? `, oldest ${status.unbilledDays} day${status.unbilledDays === 1 ? "" : "s"} ago` : ""
			}`,
		);
	}
	return lines.join("\n");
}

function accessories(status: ClientStatus): List.Item.Accessory[] {
	const items: List.Item.Accessory[] = [];
	if (status.budgetHours) {
		const used = status.monthMinutes / 60 / status.budgetHours;
		const color = status.overBudget ? Color.Red : used >= 0.8 ? Color.Orange : Color.Green;
		items.push({
			tag: { value: `${duration(status.monthMinutes)} / ${status.budgetHours}h`, color },
			tooltip: `${Math.round(used * 100)}% of this month's budget`,
		});
	} else if (status.monthMinutes > 0) {
		items.push({ tag: { value: duration(status.monthMinutes), color: Color.Blue }, tooltip: "Logged this month" });
	}
	if (status.unbilledMinutes > 0) {
		items.push({
			tag: {
				value: `${duration(status.unbilledMinutes)}${status.unbilledAmount !== null ? ` · ${money.format(status.unbilledAmount)}` : ""}`,
				color: status.needsInvoice ? Color.Yellow : Color.SecondaryText,
			},
			tooltip:
				status.oldestUnbilled === null
					? "Unbilled"
					: `Unbilled since ${moment(status.oldestUnbilled).format("MMM D")} (${status.unbilledDays} day${status.unbilledDays === 1 ? "" : "s"})`,
		});
	}
	return items;
}

export default function Command() {
	const { data, isLoading, revalidate } = usePromise(load);
	const statuses = useMemo(() => (data ? buildDashboard(data.entries, data.clients, data.budgets, thresholds) : []), [data]);
	const clientsById = useMemo(() => new Map((data?.clients ?? []).map((client): [number, Client] => [+client.id, client])), [data]);
	const tracked = useMemo(() => (data ? trackedMinutesByClient(data.entries) : new Map<number, number>()), [data]);
	const due = statuses.filter((status) => status.needsInvoice);
	const rest = statuses.filter((status) => !status.needsInvoice);

	const refreshClients = async () => {
		await getClients(true);
		revalidate();
	};

	const row = (status: ClientStatus) => {
		const client = clientsById.get(status.clientId);
		return (
			<List.Item
				key={status.clientId}
				title={status.name}
				subtitle={status.archived ? "Archived" : undefined}
				keywords={[String(status.clientId)]}
				icon={
					status.needsInvoice
						? { source: Icon.BankNote, tintColor: Color.Yellow }
						: status.overBudget
							? { source: Icon.ExclamationMark, tintColor: Color.Red }
							: { source: Icon.Person, tintColor: Color.SecondaryText }
				}
				accessories={accessories(status)}
				actions={
					<ActionPanel>
						{client && (
							<Action.OpenInBrowser
								title="Invoice"
								icon={{ source: Icon.BankNote, tintColor: Color.Yellow }}
								url={invoiceUrl(client.id, tracked.get(status.clientId))}
							/>
						)}
						{client && (
							<Action
								title="Start Timer"
								icon={{ source: Icon.Stopwatch, tintColor: Color.Green }}
								shortcut={{ modifiers: ["cmd"], key: "s" }}
								onAction={() => startTimer(client.id, client.name)}
							/>
						)}
						{client && (
							<Action
								title="Enter Time"
								icon={{ source: Icon.Pencil, tintColor: Color.Blue }}
								shortcut={{ modifiers: ["cmd"], key: "e" }}
								onAction={() => launchCommand({ name: "enter-timer-form", type: LaunchType.UserInitiated, context: { client } })}
							/>
						)}
						<Action.Push
							title={status.budgetHours ? "Change Monthly Budget" : "Set Monthly Budget"}
							icon={Icon.Gauge}
							shortcut={{ modifiers: ["cmd"], key: "b" }}
							target={<BudgetForm status={status} onSaved={revalidate} />}
						/>
						<Action.OpenInBrowser
							title="Open on Biz"
							icon={Icon.Globe}
							shortcut={{ modifiers: ["cmd"], key: "o" }}
							url={`${preferences.domain_frontend}/clients/${status.clientId}`}
						/>
						<ActionPanel.Section>
							<Action.CopyToClipboard title="Copy Summary" shortcut={{ modifiers: ["cmd"], key: "c" }} content={describe(status)} />
							<Action title="Refresh Clients" icon={Icon.RotateClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={refreshClients} />
						</ActionPanel.Section>
					</ActionPanel>
				}
			/>
		);
	};

	return (
		<List isLoading={isLoading} searchBarPlaceholder="Search clients">
			{due.length > 0 && <List.Section title="Due for an Invoice">{due.map(row)}</List.Section>}
			{rest.length > 0 && <List.Section title={due.length > 0 ? "Everyone Else" : "Clients"}>{rest.map(row)}</List.Section>}
			<List.EmptyView title="Nothing to show" description="Clients with hours this month, unbilled time or a budget appear here." />
		</List>
	);
}
