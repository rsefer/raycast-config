import { Action, ActionPanel, Alert, Color, Form, Icon, List, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { useForm, FormValidation, usePromise } from "@raycast/utils";
import moment from "moment";
import { getCachedClients } from "./get-clients";
import { deleteHourEntry, readHourEntries, updateHourEntry } from "./hours-file";
import { openHoursFile } from "./open-hours-file";
import { formatDuration, minutesToMilliseconds } from "./Timer";
import { HourEntry } from "./types";

const MAX_ENTRIES = 200;

function formatMinutes(minutes: number): string {
	const text = formatDuration(minutesToMilliseconds(Math.abs(minutes)), "short");
	return minutes < 0 ? `-${text}` : text;
}

function dayTitle(date: string): string {
	const day = moment(date, "YYYY-MM-DD");
	if (day.isSame(moment(), "day")) { return `Today · ${day.format("ddd, MMM D")}`; }
	if (day.isSame(moment().subtract(1, "day"), "day")) { return `Yesterday · ${day.format("ddd, MMM D")}`; }
	return day.format("ddd, MMM D, YYYY");
}

async function load() {
	const entries = await readHourEntries();
	const names = new Map(getCachedClients().map((client) => [+client.id, client.name]));
	// Newest first: by date, then time, then file position for entries logged in the same second.
	const recent = [...entries]
		.sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.lineIndex - a.lineIndex)
		.slice(0, MAX_ENTRIES);
	const days = new Map<string, HourEntry[]>();
	for (const entry of recent) {
		days.set(entry.date, [...(days.get(entry.date) ?? []), entry]);
	}
	return { days, names };
}

export default function Command() {
	const { data, isLoading, revalidate } = usePromise(load);

	async function onDelete(entry: HourEntry, name: string) {
		const confirmed = await confirmAlert({
			title: "Delete this entry?",
			message: `${name}: ${formatMinutes(entry.minutes)} on ${entry.date} at ${entry.time}. A backup of the hours file is kept.`,
			primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
		});
		if (!confirmed) { return; }
		try {
			await deleteHourEntry(entry);
			await showToast({ style: Toast.Style.Success, title: "Entry deleted" });
		} catch (error) {
			await showToast({ style: Toast.Style.Failure, title: "Couldn't delete entry", message: error instanceof Error ? error.message : String(error) });
		}
		revalidate();
	}

	return (
		<List isLoading={isLoading} searchBarPlaceholder="Search entries by client or date">
			{[...(data?.days ?? [])].map(([date, entries]) => {
				const total = entries.reduce((sum, entry) => sum + entry.minutes, 0);
				return (
					<List.Section key={date} title={dayTitle(date)} subtitle={formatMinutes(total)}>
						{entries.map((entry) => {
							const name = data?.names.get(entry.clientId) ?? entry.clientName;
							return (
								<List.Item
									key={`${entry.lineIndex}-${entry.raw}`}
									title={name}
									subtitle={entry.time.slice(0, 5)}
									keywords={[entry.clientName, entry.date, String(entry.clientId)]}
									accessories={[
										entry.minutes < 0
											? { tag: { value: formatMinutes(entry.minutes), color: Color.Red }, tooltip: "Correction" }
											: { tag: { value: formatMinutes(entry.minutes), color: Color.Blue } },
									]}
									actions={
										<ActionPanel>
											<Action.Push
												title="Edit Entry"
												icon={Icon.Pencil}
												target={<EditEntryForm entry={entry} name={name} onSaved={revalidate} />}
											/>
											<Action
												title="Delete Entry"
												icon={Icon.Trash}
												style={Action.Style.Destructive}
												shortcut={{ modifiers: ["ctrl"], key: "x" }}
												onAction={() => onDelete(entry, name)}
											/>
											<ActionPanel.Section>
												<Action
													title="Refresh"
													icon={Icon.RotateClockwise}
													shortcut={{ modifiers: ["cmd"], key: "r" }}
													onAction={revalidate}
												/>
												<Action
													title="Open Hours File"
													icon={Icon.Document}
													shortcut={{ modifiers: ["cmd"], key: "h" }}
													onAction={() => openHoursFile()}
												/>
											</ActionPanel.Section>
										</ActionPanel>
									}
								/>
							);
						})}
					</List.Section>
				);
			})}
			<List.EmptyView title="No entries yet" description="Time you log will show up here." />
		</List>
	);
}

function EditEntryForm(props: { entry: HourEntry; name: string; onSaved: () => void }) {
	const { entry } = props;
	const { pop } = useNavigation();
	const { handleSubmit, itemProps } = useForm<{ minutes: string; date: Date | null }>({
		async onSubmit(values) {
			try {
				await updateHourEntry(entry, {
					minutes: +values.minutes,
					date: moment(values.date ?? moment(entry.date, "YYYY-MM-DD").toDate()).format("YYYY-MM-DD"),
				});
				await showToast({ style: Toast.Style.Success, title: "Entry updated" });
				props.onSaved();
				pop();
			} catch (error) {
				await showToast({ style: Toast.Style.Failure, title: "Couldn't update entry", message: error instanceof Error ? error.message : String(error) });
			}
		},
		initialValues: {
			minutes: String(entry.minutes),
			date: moment(entry.date, "YYYY-MM-DD").toDate(),
		},
		validation: {
			minutes: (value) => {
				if (!value || !/^-?\d+$/.test(value.trim())) {
					return "Whole minutes only (negative for a correction).";
				}
			},
			date: FormValidation.Required,
		},
	});

	return (
		<Form
			navigationTitle="Edit Entry"
			actions={
				<ActionPanel>
					<Action.SubmitForm title="Save" onSubmit={handleSubmit} />
				</ActionPanel>
			}
		>
			<Form.Description title="Client" text={props.name} />
			<Form.Description title="Logged At" text={`${entry.date} ${entry.time}`} />
			<Form.Separator />
			<Form.TextField title="Minutes" autoFocus {...itemProps.minutes} />
			<Form.DatePicker title="Date" type={Form.DatePicker.Type.Date} {...itemProps.date} />
		</Form>
	);
}
