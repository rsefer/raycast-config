import { Action, ActionPanel, Color, Icon, LaunchType, List, getPreferenceValues, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { getClients } from "./get-clients";
import { readHourEntries } from "./hours-file";
import { invoiceUrl, unbilledMinutesByClient } from "./invoice-url";
import { ClientTotal, Period, periods, summarize } from "./hours-totals";
import { formatDuration, minutesToMilliseconds, startTimer } from "./Timer";
import { Preferences } from "./types";

const preferences = getPreferenceValues<Preferences>();
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const duration = (minutes: number) => formatDuration(minutesToMilliseconds(minutes), "short");

async function load() {
	const [entries, clients] = await Promise.all([readHourEntries(), getClients()]);
	return { entries, clients };
}

function summaryText(label: string, totals: ClientTotal[], totalMinutes: number, totalAmount: number) {
	const lines = totals.map((total) => `${total.name}: ${duration(total.minutes)}${total.amount === null ? "" : ` (${money.format(total.amount)})`}`);
	return [`${label} — ${duration(totalMinutes)}${totalAmount ? ` (${money.format(totalAmount)})` : ""}`, ...lines].join("\n");
}

export default function Command() {
	const [period, setPeriod] = useState<Period>("thisWeek");
	const { data, isLoading, revalidate } = usePromise(load);
	const summary = useMemo(() => (data ? summarize(data.entries, data.clients, period) : null), [data, period]);
	const unbilled = useMemo(() => (data ? unbilledMinutesByClient(data.entries, data.clients) : new Map<number, number>()), [data]);
	const clientsById = useMemo(() => new Map((data?.clients ?? []).map((client) => [+client.id, client])), [data]);

	const refreshClients = async () => {
		await getClients(true);
		revalidate();
	};

	return (
		<List
			isLoading={isLoading}
			searchBarPlaceholder="Search clients"
			searchBarAccessory={
				<List.Dropdown tooltip="Period" value={period} onChange={(value) => setPeriod(value as Period)}>
					{Object.entries(periods).map(([value, label]) => (
						<List.Dropdown.Item key={value} title={label} value={value} />
					))}
				</List.Dropdown>
			}
		>
			{summary?.invoiceDatesMissing && (
				<List.Section title="Notice">
					<List.Item
						icon={{ source: Icon.Warning, tintColor: Color.Orange }}
						title="Invoice dates unavailable"
						subtitle="Showing every logged hour for some clients. Refresh the client list while online."
						actions={
							<ActionPanel>
								<Action title="Refresh Clients" icon={Icon.RotateClockwise} onAction={refreshClients} />
							</ActionPanel>
						}
					/>
				</List.Section>
			)}
			{summary && summary.totals.length > 0 && (
				<List.Section title={periods[period]}>
					<List.Item
						icon={Icon.Clock}
						title="Total"
						accessories={[
							...(summary.totalAmount > 0 ? [{ tag: { value: money.format(summary.totalAmount), color: Color.Green } }] : []),
							{ tag: { value: duration(summary.totalMinutes), color: Color.Blue } },
						]}
						actions={
							<ActionPanel>
								<Action.CopyToClipboard
									title="Copy Summary"
									content={summaryText(periods[period], summary.totals, summary.totalMinutes, summary.totalAmount)}
								/>
								<Action title="Refresh Clients" icon={Icon.RotateClockwise} onAction={refreshClients} />
							</ActionPanel>
						}
					/>
				</List.Section>
			)}
			{summary && summary.totals.length > 0 && (
				<List.Section title="By Client">
					{summary.totals.map((total) => {
						const client = clientsById.get(total.clientId);
						return (
							<List.Item
								key={total.clientId}
								title={total.name}
								keywords={[String(total.clientId)]}
								accessories={[
									...(total.amount !== null ? [{ tag: { value: money.format(total.amount), color: Color.Green }, tooltip: `${money.format(total.rate ?? 0)}/hr` }] : []),
									{ tag: { value: duration(total.minutes), color: Color.Blue } },
								]}
								actions={
									<ActionPanel>
										{client && period === "unbilled" && (
											<Action.OpenInBrowser
												title="Invoice"
												icon={{ source: Icon.BankNote, tintColor: Color.Yellow }}
												url={invoiceUrl(client.id, unbilled.get(total.clientId))}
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
										{client && (
											<Action
												title="Start Timer"
												icon={{ source: Icon.Stopwatch, tintColor: Color.Green }}
												shortcut={{ modifiers: ["cmd"], key: "s" }}
												onAction={() => startTimer(client.id, client.name)}
											/>
										)}
										{client && period !== "unbilled" && (
											<Action.OpenInBrowser
												title="Invoice"
												icon={{ source: Icon.BankNote, tintColor: Color.Yellow }}
												shortcut={{ modifiers: ["cmd"], key: "i" }}
												url={invoiceUrl(client.id, unbilled.get(total.clientId))}
											/>
										)}
										<Action.OpenInBrowser
											title="Open on Biz"
											icon={Icon.Globe}
											shortcut={{ modifiers: ["cmd"], key: "o" }}
											url={`${preferences.domain_frontend}/clients/${total.clientId}`}
										/>
										<ActionPanel.Section>
											<Action.CopyToClipboard
												title="Copy Summary"
												shortcut={{ modifiers: ["cmd"], key: "c" }}
												content={summaryText(periods[period], summary.totals, summary.totalMinutes, summary.totalAmount)}
											/>
											<Action
												title="Refresh Clients"
												icon={Icon.RotateClockwise}
												shortcut={{ modifiers: ["cmd"], key: "r" }}
												onAction={refreshClients}
											/>
										</ActionPanel.Section>
									</ActionPanel>
								}
							/>
						);
					})}
				</List.Section>
			)}
			<List.EmptyView
				title={period === "unbilled" ? "Nothing unbilled" : `No hours ${periods[period].toLowerCase()}`}
				description={period === "unbilled" ? "Everything logged is covered by an invoice." : "Time you log will show up here."}
			/>
		</List>
	);
}
