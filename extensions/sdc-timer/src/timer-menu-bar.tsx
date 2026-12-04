import { Icon, Color, MenuBarExtra, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { runningTimer, stopTimer, formatDuration } from "./Timer";

export default function Command() {
	const { data: currentTimer, isLoading, revalidate } = usePromise(runningTimer, []);
	// Derive elapsed time from the start timestamp rather than the stored (and
	// previously one-tick-stale) diff; the 10s command interval refreshes it.
	const elapsed = currentTimer ? formatDuration(Date.now() - currentTimer.start, "short") : "";
  return (
    <MenuBarExtra
			isLoading={isLoading}
			icon={{ source: Icon.Stopwatch, tintColor: currentTimer ? Color.Green : null }}
			title={currentTimer ? `${currentTimer.name?.substring(0, 3)} ${elapsed}` : undefined}
			tooltip="Timer"
		>
			{ currentTimer ?
				<>
				<MenuBarExtra.Item
					title={currentTimer.name||""}
				/>
				<MenuBarExtra.Item
					title="Stop Timer"
					icon={{ source: Icon.Stop, tintColor: Color.Red }}
					onAction={async () => {
						await stopTimer();
						revalidate();
					}}
				/>
				</>
			:
				<>
				<MenuBarExtra.Item
					title="Start Timer"
					icon={{ source: Icon.Stopwatch, tintColor: Color.Green }}
					onAction={() => launchCommand({ name: "choose-client", type: LaunchType.UserInitiated }) }
				/>
				<MenuBarExtra.Item
					title="Enter Time"
					icon={{ source: Icon.Pencil, tintColor: Color.Blue }}
					onAction={() => launchCommand({ name: "enter-timer", type: LaunchType.UserInitiated }) }
				/>
				<MenuBarExtra.Item
					title="Invoice"
					icon={{ source: Icon.BankNote, tintColor: Color.Yellow }}
					onAction={() => launchCommand({ name: "invoice", type: LaunchType.UserInitiated }) }
				/>
				</>
			}
    </MenuBarExtra>
  );
}
