import { ComponentProps, useState } from "react";
import { LaunchProps, Action, ActionPanel, List, launchCommand, LaunchType, Icon, Color, getPreferenceValues, open, popToRoot, closeMainWindow } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Preferences, Client } from "./types";
import { openHoursFile } from "./open-hours-file";
import { getClients, readCSV } from "./get-clients";
import { startTimer } from "./Timer";
import { invoiceUrlFor } from "./invoice-url";

const filters = {
  all: "All",
  active: "Active",
  archived: "Archived",
};

type FilterValue = keyof typeof filters;

const preferences = getPreferenceValues<Preferences>();

async function getClientsFromHoursFile(): Promise<Set<number>> {
	try {
		const rawRows = await readCSV(preferences.hoursFile);
		const clientIDs = new Set(rawRows.map((row: any) => +row['client id']));
		return clientIDs;
	} catch (error) {
		console.error("Failed to read hours file:", error);
		return new Set();
	}
}

export default function Command(context: LaunchProps) {
	let workingTimerType = 'running';
	if (context.launchContext?.timerType) {
		workingTimerType = context.launchContext.timerType;
	}
	const [searchText, setSearchText] = useState("");
  const [searchFilter, setSearchFilter] = useState<FilterValue>( 'active');
  const { data, isLoading } = usePromise(getClients);
	const { data: clientsFromHours, isLoading: hoursLoading } = usePromise(getClientsFromHoursFile);
	const ONE_YEAR = 1000 * 60 * 60 * 24 * 365;
	const YEARS_AGO = 2;
	const PAST_COMPARISON = new Date(Date.now() - ONE_YEAR * YEARS_AGO);
	const isActive = (client: Client) => {
		const activityDate = client.mostRecentActivityDate || client.created_at;
		const isRecentlyActive = activityDate ? new Date(activityDate) > PAST_COMPARISON : false;
		const hasHoursEntry = clientsFromHours?.has(client.id) || false;
		return isRecentlyActive || hasHoursEntry;
	};

	const clients = (data ?? [])
		.filter((client: Client) => {
			if (searchFilter == 'active') { return isActive(client); }
			if (searchFilter == 'archived') { return !isActive(client); }
			return true;
		})
		// Build accessories alongside the client instead of mutating the shared objects.
		.map((client: Client) => {
			const accessories: List.Item.Accessory[] = [];
			if (client.minutes) {
				accessories.push({ tag: { value: client.timeFormatted, color: Color.Blue } });
			}
			if (workingTimerType == 'invoice') {
				accessories.push({ tag: { value: client.currentrate ? `$${client.currentrate}` : '----', color: Color.Green } });
			}
			return { client, accessories };
		});

	const sharedProps: ComponentProps<typeof List> = {
    searchBarPlaceholder: "Search clients",
    isLoading: isLoading || hoursLoading,
    searchText,
    onSearchTextChange: setSearchText,
    filtering: true,
  };

  return (
    <List
      {...sharedProps}
			searchBarAccessory={
        <List.Dropdown
          tooltip="Filter search"
          value={searchFilter}
          onChange={(newValue) => setSearchFilter(newValue as FilterValue)}
        >
          {Object.entries(filters).map(([value, label]) => (
            <List.Dropdown.Item key={value} title={label} value={value} />
          ))}
        </List.Dropdown>
      }
    >
      {clients.map(({ client, accessories }) => (
        <List.Item
					key={client.id}
					title={client.name}
					subtitle={client.contact}
					keywords={[client.contact]}
					accessories={accessories}
					actions={<Actions item={client} timerType={workingTimerType} />}
				/>
      ))}
    </List>
  );
}

function Actions(props: { item: Client, timerType: String }) {
  return (
    <ActionPanel title={`Client: ${props.item.name}`}>
      <ActionPanel.Section>
				{props.item.id && props.timerType == 'running' && (
					<>
					<StartTimer item={props.item} />
					<EnterTime item={props.item} />
					<NewInvoice item={props.item} />
					</>
				)}
				{props.item.id && props.timerType == 'enter' && (
					<>
					<EnterTime item={props.item} />
					<StartTimer item={props.item} />
					<NewInvoice item={props.item} />
					</>
				)}
				{props.item.id && props.timerType == 'invoice' && (
					<>
					<NewInvoice item={props.item} />
					<EnterTime item={props.item} />
					<StartTimer item={props.item} />
					</>
				)}
				<Action.OpenInBrowser
					title="Open on Biz"
					icon={{ source: Icon.Globe }}
					shortcut={{ modifiers: ["cmd"], key: "o" }}
					url={`${preferences.domain_frontend}/clients/${props.item.id}`}
				/>
      </ActionPanel.Section>
			<ActionPanel.Section>
				<Action
					title="Refresh Clients List"
					icon={{ source: Icon.RotateClockwise }}
					shortcut={{ modifiers: ["cmd"], key: "r" }}
					onAction={() => getClients(true) }
				/>
				<Action
					title="Open Hours File"
					icon={{ source: Icon.Document }}
					shortcut={{ modifiers: ["cmd"], key: "h" }}
					onAction={() => openHoursFile() }
				/>
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function StartTimer(props: { item: Client }) {
	return (
		<Action
			title="Start Timer"
			icon={{ source: Icon.Stopwatch, tintColor: Color.Green }}
			shortcut={{ modifiers: ["cmd"], key: "s" }}
			onAction={() => {
				startTimer(props.item.id, props.item.name);
			}}
		/>
	);
}

function EnterTime(props: { item: Client }) {
	return (
		<Action
			title="Enter Time"
			icon={{ source: Icon.Pencil, tintColor: Color.Blue }}
			shortcut={{ modifiers: ["cmd"], key: "e" }}
			onAction={() => launchCommand({ name: "enter-timer-form", type: LaunchType.UserInitiated, context: { client: props.item } }) }
		/>
	);
}

function NewInvoice(props: { item: Client }) {
	return (
		<Action
			title="Invoice"
			icon={{ source: Icon.BankNote, tintColor: Color.Yellow }}
			shortcut={{ modifiers: ["cmd"], key: "i" }}
			onAction={async () => {
				await open(await invoiceUrlFor(props.item));
				popToRoot();
				closeMainWindow();
			}}
		/>
	);
}
