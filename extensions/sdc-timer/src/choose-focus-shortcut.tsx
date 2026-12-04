import { Action, ActionPanel, Form, LocalStorage, popToRoot, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { listShortcuts, getFocusModeShortcut, storageKeys } from "./Timer";

async function load() {
	const [shortcuts, current] = await Promise.all([listShortcuts(), getFocusModeShortcut()]);
	// Keep a previously chosen shortcut selectable even if it no longer exists.
	if (current && !shortcuts.includes(current)) {
		shortcuts.unshift(current);
	}
	return { shortcuts, current };
}

export default function Command() {
	const { data, isLoading } = usePromise(load);

	async function onSubmit(values: { shortcut: string }) {
		await LocalStorage.setItem(storageKeys.focusModeShortcut, values.shortcut);
		await showToast({ style: Toast.Style.Success, title: "Focus mode shortcut saved", message: values.shortcut });
		await popToRoot();
	}

	return (
		<Form
			isLoading={isLoading}
			actions={
				<ActionPanel>
					<Action.SubmitForm title="Save" onSubmit={onSubmit} />
				</ActionPanel>
			}
		>
			{data && (
				<Form.Dropdown id="shortcut" title="Focus Mode Shortcut" defaultValue={data.current}>
					{data.shortcuts.map((name) => (
						<Form.Dropdown.Item key={name} value={name} title={name} />
					))}
				</Form.Dropdown>
			)}
		</Form>
	);
}
