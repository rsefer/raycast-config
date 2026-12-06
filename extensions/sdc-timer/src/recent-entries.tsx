import { Action, ActionPanel, Alert, Color, Form, Icon, List, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { useForm, FormValidation, usePromise } from "@raycast/utils";
import moment from "moment";
import { bizErrorMessage, editEntry, listEntries, removeEntry, syncBiz } from "./biz";
import { parseDuration } from "./duration";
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

/** "2:05 PM" from biz's 24-hour "14:05"; empty when the entry has no time of day. */
function clockTime(time: string): string {
	return time ? moment(time, "HH:mm").format("h:mm A") : "";
}

async function load() {
	// Biz lists oldest first and `--limit` keeps the newest N, so reverse for newest first.
	const entries = (await listEntries({ limit: MAX_ENTRIES })).reverse();
	// Newest first within a day too: by time of day, ties keep biz's order (so newer-logged entries come first).
	const days = new Map<string, HourEntry[]>();
	for (const entry of entries) {
		days.set(entry.date, [...(days.get(entry.date) ?? []), entry]);
	}
	const ordered = [...days].sort(([a], [b]) => b.localeCompare(a));
	return {
		days: new Map(ordered.map(([date, list]) => [date, [...list].sort((a, b) => b.time.localeCompare(a.time))])),
	};
}

export default function Command() {
	const { data, isLoading, revalidate } = usePromise(load);

	async function onDelete(entry: HourEntry) {
		const confirmed = await confirmAlert({
			title: "Delete this entry?",
			message: `${entry.clientName}: ${formatMinutes(entry.minutes)} on ${entry.date}${entry.time ? ` at ${clockTime(entry.time)}` : ""}.`,
			primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
		});
		if (!confirmed) { return; }
		try {
			await removeEntry(entry.id);
			await showToast({ style: Toast.Style.Success, title: "Entry deleted" });
		} catch (error) {
			await showToast({ style: Toast.Style.Failure, title: "Couldn't delete entry", message: bizErrorMessage(error) });
		}
		revalidate();
	}

	async function onSync() {
		await showToast({ style: Toast.Style.Animated, title: "Syncing with Biz" });
		try {
			await syncBiz();
			await showToast({ style: Toast.Style.Success, title: "Synced with Biz" });
		} catch (error) {
			await showToast({ style: Toast.Style.Failure, title: "Couldn't sync", message: bizErrorMessage(error) });
		}
		revalidate();
	}

	return (
		<List isLoading={isLoading} searchBarPlaceholder="Search entries by client, date or description">
			{[...(data?.days ?? [])].map(([date, entries]) => {
				const total = entries.reduce((sum, entry) => sum + entry.minutes, 0);
				return (
					<List.Section key={date} title={dayTitle(date)} subtitle={formatMinutes(total)}>
						{entries.map((entry) => {
							const accessories: List.Item.Accessory[] = [];
							if (entry.archived) {
								accessories.push({
									tag: { value: entry.invoice ? `Invoice #${entry.invoice}` : "Archived", color: Color.SecondaryText },
									tooltip: "Archived on an invoice",
								});
							}
							if (!entry.billable) {
								accessories.push({ tag: { value: "Unbillable", color: Color.Orange } });
							}
							accessories.push({ tag: { value: formatMinutes(entry.minutes), color: Color.Blue } });
							return (
								<List.Item
									key={entry.id}
									title={entry.clientName}
									subtitle={[clockTime(entry.time), entry.description].filter(Boolean).join(" · ")}
									keywords={[entry.date, String(entry.clientId), entry.description]}
									accessories={accessories}
									actions={
										<ActionPanel>
											<Action.Push
												title="Edit Entry"
												icon={Icon.Pencil}
												target={<EditEntryForm entry={entry} onSaved={revalidate} />}
											/>
											<Action
												title="Delete Entry"
												icon={Icon.Trash}
												style={Action.Style.Destructive}
												shortcut={{ modifiers: ["ctrl"], key: "x" }}
												onAction={() => onDelete(entry)}
											/>
											<ActionPanel.Section>
												<Action
													title="Refresh"
													icon={Icon.RotateClockwise}
													shortcut={{ modifiers: ["cmd"], key: "r" }}
													onAction={revalidate}
												/>
												<Action
													title="Sync with Biz"
													icon={Icon.ArrowClockwise}
													shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
													onAction={onSync}
												/>
												<Action
													title="Open Time File"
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

function EditEntryForm(props: { entry: HourEntry; onSaved: () => void }) {
	const { entry } = props;
	const { pop } = useNavigation();
	const { handleSubmit, itemProps } = useForm<{ duration: string; date: Date | null; description: string }>({
		async onSubmit(values) {
			try {
				await editEntry(entry.id, {
					duration: `${parseDuration(values.duration)}m`,
					date: moment(values.date ?? moment(entry.date, "YYYY-MM-DD").toDate()).format("YYYY-MM-DD"),
					description: values.description.trim(),
				});
				await showToast({ style: Toast.Style.Success, title: "Entry updated" });
				props.onSaved();
				pop();
			} catch (error) {
				await showToast({ style: Toast.Style.Failure, title: "Couldn't update entry", message: bizErrorMessage(error) });
			}
		},
		initialValues: {
			duration: `${entry.minutes}m`,
			date: moment(entry.date, "YYYY-MM-DD").toDate(),
			description: entry.description,
		},
		validation: {
			duration: (value) => {
				if (!value || parseDuration(value) === null) {
					return "Use minutes (90) or something like 1h30m, 1.5h or 1:30. At most 24 hours.";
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
			<Form.Description title="Client" text={entry.clientName} />
			<Form.Description title="Logged At" text={`${entry.date} ${clockTime(entry.time)}`.trim()} />
			<Form.Separator />
			<Form.TextField title="Duration" autoFocus {...itemProps.duration} />
			<Form.DatePicker title="Date" type={Form.DatePicker.Type.Date} {...itemProps.date} />
			<Form.TextField title="Description" {...itemProps.description} />
		</Form>
	);
}
