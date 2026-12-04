import { Icon, Color, MenuBarExtra, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { runningTimer, stopTimer, formatDuration, isTimerStale, notifyIfStale } from "./Timer";

export default function Command() {
	const { data: currentTimer, isLoading, revalidate } = usePromise(runningTimer, []);
	// Derive elapsed time from the start timestamp rather than the stored (and
	// previously one-tick-stale) diff; the 10s command interval refreshes it.
	const elapsed = currentTimer ? formatDuration(Date.now() - currentTimer.start, "short") : "";
	const isStale = currentTimer ? isTimerStale(currentTimer) : false;

	// The menu bar runs every 10s, so this is what delivers the one-time "still running?" reminder.
	useEffect(() => {
		if (currentTimer) {
			void notifyIfStale(currentTimer);
		}
	}, [currentTimer]);
  return (
    <MenuBarExtra
			isLoading={isLoading}
			icon={{ source: Icon.Stopwatch, tintColor: currentTimer ? (isStale ? Color.Orange : Color.Green) : null }}
			title={currentTimer ? `${isStale ? "⚠ " : ""}${currentTimer.name?.substring(0, 3)} ${elapsed}` : undefined}
			tooltip="Timer"
		>
			{ currentTimer ?
				<>
				<MenuBarExtra.Item
					title={currentTimer.name||""}
				/>
				{isStale && (
					<MenuBarExtra.Item
						title={`⚠️ Running ${formatDuration(Date.now() - currentTimer.start, "long")} — still working?`}
					/>
				)}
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
