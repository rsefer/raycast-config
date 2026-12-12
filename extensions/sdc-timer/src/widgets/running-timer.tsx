import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { isTimerStale, runningTimer } from "../Timer";

// Raycast ticks the clock itself, so this only picks up a timer started or stopped from somewhere else. It must
// not run the menu bar's idle and long-running checks: they send notifications, and a widget refresh may not.
const POLL_MS = 10_000;

export default function RunningTimerWidget() {
	const { data: timer, isLoading, revalidate } = usePromise(runningTimer, [], { onError: () => {} });

	useEffect(() => {
		const poll = setInterval(revalidate, POLL_MS);
		return () => clearInterval(poll);
	}, [revalidate]);

	const stale = timer ? isTimerStale(timer) : false;

	// The actions open the existing commands rather than stopping or starting here, so they behave exactly as
	// they do from the menu bar and Root Search.
	const actions = timer ? (
		<ActionPanel>
			<Action
				title="Stop Timer"
				icon={{ source: Icon.Stop, tintColor: Color.Red }}
				onAction={() => launchCommand({ name: "toggle-timer", type: LaunchType.UserInitiated })}
			/>
		</ActionPanel>
	) : (
		<ActionPanel>
			<Action
				title="Start Timer"
				icon={{ source: Icon.Stopwatch, tintColor: Color.Green }}
				onAction={() => launchCommand({ name: "choose-client", type: LaunchType.UserInitiated })}
			/>
			<Action
				title="Enter Time"
				icon={{ source: Icon.Pencil, tintColor: Color.Blue }}
				onAction={() => launchCommand({ name: "enter-timer", type: LaunchType.UserInitiated })}
			/>
		</ActionPanel>
	);

	return (
		<Widget.Timer
			isLoading={isLoading}
			title={timer?.name || "Timer"}
			subtitle={stale ? "Running a long time. Still working?" : undefined}
			startedAt={timer?.start}
			color={timer ? (stale ? Color.Orange : Color.Green) : undefined}
			actions={actions}
		>
			<Widget.EmptyState title="No timer running" subtitle="Start one to track client time" />
		</Widget.Timer>
	);
}
