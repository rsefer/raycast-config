import { ComponentProps, useState } from "react";
import { LaunchProps, Action, ActionPanel, List, launchCommand, LaunchType, Icon, Color, getPreferenceValues, open, popToRoot, closeMainWindow } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import moment from "moment";
import { Preferences, Client } from "./types";
import { openHoursFile } from "./open-hours-file";
import { getClients } from "./get-clients";
import { startTimer } from "./Timer";
import { invoiceUrl } from "./invoice-url";

const filters = {
  all: "All",
  active: "Active",
  archived: "Inactive",
};

type FilterValue = keyof typeof filters;

const preferences = getPreferenceValues<Preferences>();

const ACTIVE_WITHIN_MONTHS = 24;

export default function Command(context: LaunchProps) {
	let workingTimerType = 'running';
	if (context.launchContext?.timerType) {
		workingTimerType = context.launchContext.timerType;
	}
	const [searchText, setSearchText] = useState("");
  const [searchFilter, setSearchFilter] = useState<FilterValue>( 'active');
  const { data, isLoading } = usePromise(getClients);
	// Biz doesn't say when a client was added, so "active" means time logged recently. Until anything has
	// been logged at all, everyone counts, or a fresh install would list nobody.
	const activeSince = moment().subtract(ACTIVE_WITHIN_MONTHS, "months").format("YYYY-MM-DD");
	const anyTimeLogged = (data ?? []).some((client) => client.lastEntryDateTime);
	const isActive = (client: Client) => !anyTimeLogged || client.lastEntryDateTime >= activeSince;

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
				accessories.push({ tag: { value: client.rate ? `$${client.rate}` : '----', color: Color.Green } });
			}
			return { client, accessories };
		});

	const sharedProps: ComponentProps<typeof List> = {
    searchBarPlaceholder: "Search clients",
    isLoading,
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
					keywords={[String(client.id)]}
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
					title="Sync with Biz"
					icon={{ source: Icon.RotateClockwise }}
					shortcut={{ modifiers: ["cmd"], key: "r" }}
					onAction={() => getClients(true) }
				/>
				<Action
					title="Open Time File"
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
				await open(invoiceUrl(props.item.id));
				popToRoot();
				closeMainWindow();
			}}
		/>
	);
}
