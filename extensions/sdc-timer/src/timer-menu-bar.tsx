import { Icon, Color, MenuBarExtra, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { runningTimer, stopTimer, formatDuration, isTimerStale, notifyIfStale, checkIdle, pendingIdle, keepIdleTime, discardIdleTime, stopTimerAtIdleStart } from "./Timer";

export default function Command() {
	const { data: currentTimer, isLoading, revalidate } = usePromise(runningTimer, []);
	// Looking for idle time may flag a stretch, so read the pending one after the check has run.
	const { data: idle, revalidate: revalidateIdle } = usePromise(
		async (timer) => {
			if (!timer) { return null; }
			await checkIdle(timer);
			return pendingIdle(timer);
		},
		[currentTimer],
	);
	const refreshAll = () => { revalidate(); revalidateIdle(); };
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
			title={currentTimer ? `${idle ? "💤 " : ""}${isStale ? "⚠ " : ""}${currentTimer.name?.substring(0, 3)} ${elapsed}` : undefined}
			tooltip="Timer"
		>
			{ currentTimer ?
				<>
				<MenuBarExtra.Item
					title={currentTimer.name||""}
				/>
				{idle && (
					<>
					<MenuBarExtra.Item title={`💤 Idle for ${formatDuration(idle.durationMs, "long")}`} />
					<MenuBarExtra.Item
						title={`Discard ${formatDuration(idle.durationMs, "short")} of Idle Time`}
						icon={{ source: Icon.Trash, tintColor: Color.Orange }}
						onAction={async () => { await discardIdleTime(); refreshAll(); }}
					/>
					<MenuBarExtra.Item
						title="Stop Timer Where I Left Off"
						icon={{ source: Icon.Stop, tintColor: Color.Red }}
						onAction={async () => { await stopTimerAtIdleStart(); refreshAll(); }}
					/>
					<MenuBarExtra.Item
						title="Keep Idle Time"
						icon={{ source: Icon.Check, tintColor: Color.Green }}
						onAction={async () => { await keepIdleTime(); refreshAll(); }}
					/>
					</>
				)}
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
