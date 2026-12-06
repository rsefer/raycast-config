import { Alert, LocalStorage, closeMainWindow, confirmAlert, Toast, showToast, getPreferenceValues, popToRoot } from "@raycast/api";
import { execFile } from "child_process";
import { promisify } from "util";
import { Timer, Preferences } from "./types";
import { MAX_ENTRY_MINUTES, bizErrorMessage, logEntry } from "./biz";
import { getClients } from "./get-clients";
import { IdlePeriod, IdleState, clipIdlePeriod, emptyIdleState, evaluateIdle, idleThresholdMs, parseHidIdleSeconds } from "./idle";
import moment from "moment";

export const storageKeys = {
	timer: "timer",
	notifications: "notifications",
	focusModeShortcut: "focusModeShortcut",
	// The start time of the timer we've already sent a long-running reminder for.
	staleNotified: "staleNotified",
	// Idle detection: the tick-to-tick state, and an idle stretch waiting for the user to keep or discard it.
	idleState: "idleState",
	idlePending: "idlePending"
}

const DEFAULT_FOCUS_MODE_SHORTCUT = "Toggle Work Focus Mode";

const DEFAULT_STALE_TIMER_HOURS = 4;

/** How long a timer may run before it's flagged as probably forgotten; null when the guard is off (0). */
export function staleTimerThresholdMs(): number | null {
	const raw = getPreferenceValues<Preferences>().staleTimerHours;
	const hours = raw === undefined || raw.trim() === "" ? DEFAULT_STALE_TIMER_HOURS : Number(raw);
	return Number.isFinite(hours) && hours > 0 ? hours * 60 * 60 * 1000 : null;
}

export function isTimerStale(timer: Timer, now: number = Date.now()): boolean {
	const threshold = staleTimerThresholdMs();
	return threshold !== null && now - timer.start >= threshold;
}

/** Sends a one-time "still running?" reminder per timer once it passes the threshold. */
export async function notifyIfStale(timer: Timer) {
	if (!isTimerStale(timer)) { return; }
	if ((await LocalStorage.getItem<string>(storageKeys.staleNotified)) === String(timer.start)) { return; }
	await LocalStorage.setItem(storageKeys.staleNotified, String(timer.start));
	await notify(`⚠️ ${timer.name} has been running for ${formatDuration(Date.now() - timer.start, "long")}`);
}

/** How long the Mac may sit untouched before a running timer asks about it; null when the guard is off (0). */
export function idleTimerThresholdMs(): number | null {
	return idleThresholdMs(getPreferenceValues<Preferences>().idleTimerMinutes);
}

async function getIdleSeconds(): Promise<number | null> {
	try {
		const { stdout } = await promisify(execFile)("ioreg", ["-c", "IOHIDSystem"], { maxBuffer: 10 * 1024 * 1024 });
		return parseHidIdleSeconds(stdout);
	} catch (error) {
		console.error("Failed to read idle time:", error);
		return null;
	}
}

export type PendingIdle = IdlePeriod & {
	/** The timer (by start time) this idle stretch belongs to. */
	timerStart: number;
};

async function clearIdle() {
	await LocalStorage.removeItem(storageKeys.idleState);
	await LocalStorage.removeItem(storageKeys.idlePending);
}

/** The idle stretch waiting for a decision, if it belongs to the timer that's running now. */
export async function pendingIdle(timer: Timer | null): Promise<PendingIdle | null> {
	const raw = await LocalStorage.getItem<string>(storageKeys.idlePending);
	if (!raw || !timer) { return null; }
	const pending: PendingIdle = JSON.parse(raw);
	return pending.timerStart === timer.start ? pending : null;
}

/**
 * Called every menu bar tick. Watches for the Mac sitting untouched (or asleep) while a timer runs, and
 * when you're back, flags that stretch so you can discard it or stop the timer where you left off.
 */
export async function checkIdle(timer: Timer): Promise<void> {
	const threshold = idleTimerThresholdMs();
	const stateRaw = await LocalStorage.getItem<string>(storageKeys.idleState);
	const state: IdleState = stateRaw ? JSON.parse(stateRaw) : emptyIdleState;
	const idleSeconds = await getIdleSeconds();
	if (idleSeconds === null) { return; }

	const now = Date.now();
	const result = evaluateIdle({ now, idleSeconds, thresholdMs: threshold, state });
	await LocalStorage.setItem(storageKeys.idleState, JSON.stringify(result.state));
	if (!result.idlePeriod) { return; }

	// Don't count idle time from before this timer started.
	const idlePeriod = clipIdlePeriod(result.idlePeriod, timer.start);
	if (!idlePeriod) { return; }
	const pending: PendingIdle = { ...idlePeriod, timerStart: timer.start };
	await LocalStorage.setItem(storageKeys.idlePending, JSON.stringify(pending));
	await notify(`💤 ${timer.name} was idle for ${formatDuration(idlePeriod.durationMs, "long")}`);
}

/** Keep the idle time as worked time. */
export async function keepIdleTime() {
	await LocalStorage.removeItem(storageKeys.idlePending);
}

/** Take the idle stretch off the running timer, as if it had started that much later. */
export async function discardIdleTime(): Promise<void> {
	const timer = await runningTimer();
	const pending = await pendingIdle(timer);
	if (!timer || !pending) { return; }
	const oldStart = timer.start;
	timer.start = Math.min(timer.start + pending.durationMs, Date.now());
	await LocalStorage.setItem(storageKeys.timer, JSON.stringify(timer));
	// The long-running reminder is keyed by start time, so move it along rather than re-sending it.
	if ((await LocalStorage.getItem<string>(storageKeys.staleNotified)) === String(oldStart)) {
		await LocalStorage.setItem(storageKeys.staleNotified, String(timer.start));
	}
	await LocalStorage.removeItem(storageKeys.idlePending);
	await notify(`🕐 Removed ${formatDuration(pending.durationMs, "long")} of idle time from ${timer.name}`);
}

/** Stop the timer and log it only up to the moment you went idle. */
export async function stopTimerAtIdleStart(): Promise<void> {
	const timer = await runningTimer();
	const pending = await pendingIdle(timer);
	if (!timer || !pending) { return; }
	const minutes = Math.max(0, Math.floor((pending.startedAt - timer.start) / 60000));
	if (minutes > 0) {
		// If biz can't take the entry, leave the timer running rather than lose the time.
		if (!(await logTime(timer.id, timer.name, minutes, { startedAt: timer.start }))) { return; }
	} else {
		await notify(`Stopped ${timer.name}: nothing to log before you went idle`);
	}
	await LocalStorage.removeItem(storageKeys.timer);
	await LocalStorage.removeItem(storageKeys.notifications);
	await LocalStorage.removeItem(storageKeys.staleNotified);
	await clearIdle();
	await toggleASFocusMode();
}

export async function getFocusModeShortcut(): Promise<string> {
	return (await LocalStorage.getItem<string>(storageKeys.focusModeShortcut)) || DEFAULT_FOCUS_MODE_SHORTCUT;
}

export async function listShortcuts(): Promise<string[]> {
	try {
		const { stdout } = await promisify(execFile)("shortcuts", ["list"]);
		return stdout.split("\n").map((l) => l.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b));
	} catch (error) {
		console.error("Failed to list shortcuts:", error);
		return [];
	}
}

/** Starts a timer, stopping (and logging) any running one first. Null if the user declined to log a long-running one. */
export async function startTimer(id: number | string, name: string | null = null): Promise<Timer | null> {
	// Switching timers shouldn't touch focus mode: it's a toggle, so off-then-on
	// would just race two shortcut runs against each other.
	const wasRunning = (await runningTimer()) !== null;
	if (wasRunning && !(await stopTimer({ toggleFocusMode: false }))) {
		return null;
	}
	const timer: Timer = {
		id: +id,
		name: name,
		start: new Date().getTime(),
		end: null,
		diff: 0,
		diffMinutes: 0,
		diffFormatted: {
			short: formatDuration(0, 'short'),
			long: formatDuration(0, 'long')
		}
	};
	await LocalStorage.setItem(storageKeys.timer, JSON.stringify(timer));
	await LocalStorage.setItem(storageKeys.notifications, JSON.stringify([]));
	await clearIdle();
	await closeMainWindow();
	await notify(`🕐 Started ${timer.name}`);
	if (!wasRunning) {
		await toggleASFocusMode();
	}
	return timer;
}

export async function updateTimer(): Promise<Timer | null> {
	let timer = await runningTimer();
	if (!timer) { return null; }
	let shouldNotify = false;
	timer.diff = await getDuration();
	timer.diffMinutes = Math.floor(timer.diff / 1000 / 60);
	timer.diffFormatted.short = formatDuration(timer.diff || 0, 'short');
	timer.diffFormatted.long = formatDuration(timer.diff || 0, 'long');
	if (timer.diffMinutes % 15 == 0) {
		let spentNotifications = [];
		const spentNotificationsRaw = await LocalStorage.getItem<string>(storageKeys.notifications);
		if (spentNotificationsRaw) {
			spentNotifications = JSON.parse(spentNotificationsRaw);
		}
		if (!spentNotifications.includes(timer.diffMinutes)) {
			// shouldNotify = true;
			spentNotifications.push(timer.diffMinutes);
			await LocalStorage.setItem(storageKeys.notifications, JSON.stringify(spentNotifications));
		}
	}
	await LocalStorage.setItem(storageKeys.timer, JSON.stringify(timer));
	if (shouldNotify) {
		await notify(`🕐 ${timer.name}: ${timer.diffFormatted.long}`);
	}
	return timer;
}

/**
 * Stops and logs the running timer. Null if none was running, or if it had run past the
 * long-running threshold and the user chose to keep it running rather than log it.
 */
export async function stopTimer({ toggleFocusMode = true }: { toggleFocusMode?: boolean } = {}): Promise<Timer | null> {
	if (!(await confirmLongRunningStop())) {
		return null;
	}
	const timer = await updateTimer();
	if (!timer) {
		return null;
	}
	timer.end = new Date().getTime();
	// If biz can't take the entry, leave the timer running rather than lose the time.
	if (!(await logTime(timer.id, timer.name, timer.diffMinutes || 0, { startedAt: timer.start }))) {
		return null;
	}
	await LocalStorage.removeItem(storageKeys.timer);
	await LocalStorage.removeItem(storageKeys.notifications);
	await LocalStorage.removeItem(storageKeys.staleNotified);
	await clearIdle();
	if (toggleFocusMode) {
		await toggleASFocusMode();
	}
	return timer;
}

// A timer left running overnight would log a huge entry, so check before logging one that's past the threshold.
async function confirmLongRunningStop(): Promise<boolean> {
	const running = await runningTimer();
	if (!running || !isTimerStale(running)) {
		return true;
	}
	const long = formatDuration(Date.now() - running.start, "long");
	try {
		return await confirmAlert({
			title: `${running.name} has been running for ${long}`,
			message: "Log all of it? If that's more than you worked, log it and then fix the entry in Recent Entries.",
			primaryAction: { title: `Log ${formatDuration(Date.now() - running.start, "short")}` },
			dismissAction: { title: "Keep Running", style: Alert.ActionStyle.Cancel },
		});
	} catch {
		// No way to show a dialog from here; behave as before and log it.
		return true;
	}
}

export async function toggleASFocusMode(): Promise<null> {
	const preferences = getPreferenceValues<Preferences>();
	if (!preferences.focusModeEnabled) {
		return null;
	}
	// Awaited so the run completes before a no-view command exits.
	const shortcut = await getFocusModeShortcut();
	await new Promise<void>((resolve) => {
		execFile("shortcuts", ["run", shortcut], () => resolve());
	});
	return null;
}

/**
 * Logs time to a client through `biz log`. `startedAt` dates the entry from when a timer began; otherwise it's
 * logged as of now. False when biz refused it (the reason is shown), so a timer can stay running.
 */
export async function logTime(
	id: number,
	name: string | null,
	durationMinutes: number,
	options: { startedAt?: number; description?: string } = {},
): Promise<boolean> {
	const minutes = Math.round(durationMinutes);
	if (!(minutes >= 1)) {
		await notify(`Nothing to log for ${name}: under a minute`);
		return true;
	}
	// Biz won't take more than a day in one entry; log the day and let the user fix the entry in Recent Entries.
	const capped = minutes > MAX_ENTRY_MINUTES;
	const logged = Math.min(minutes, MAX_ENTRY_MINUTES);
	const when = options.startedAt === undefined ? undefined : moment(options.startedAt);
	try {
		await logEntry({
			clientId: id,
			minutes: logged,
			description: options.description,
			date: when?.format("YYYY-MM-DD"),
			time: when?.format("HH:mm"),
		});
	} catch (error) {
		await notify(`Couldn't log time for ${name}: ${bizErrorMessage(error)}`, Toast.Style.Failure);
		return false;
	}
	const thisClient = (await getClients()).find((client) => client.id == id);
	await closeMainWindow();
	await notify(
		`✏️ Logged ${name}: ${formatDuration(minutesToMilliseconds(logged), "short")}${capped ? " (the most Biz takes in one entry)" : ""}. Open Time: ${formatDuration(minutesToMilliseconds(thisClient?.minutes || 0), "short")}.`,
	);
	return true;
}

export async function runningTimer(): Promise<Timer | null> {
	const timerRaw = await LocalStorage.getItem<string>(storageKeys.timer);
	if (!timerRaw) {
		return null;
	}
	const timer = JSON.parse(timerRaw);
	return timer;
}

export async function getDuration(): Promise<number>{
	const timer = await runningTimer();
	if (!timer) { return 0; }
	const end = timer.end || new Date().getTime();
	return end - timer.start;
}

export function minutesToMilliseconds(minutes: number) {
	return minutes * 60 * 1000;
}

export function formatDuration(duration: number, format: string = 'long'): string {
	if (!duration) { duration = 0; }
	const seconds = Math.floor(duration / 1000);
	let minutesWorking = Math.floor(seconds / 60);
	let hours = Math.floor(minutesWorking / 60);
	const minutes = minutesWorking - (hours * 60);
	let hoursString = `${hours > 0 ? `${hours} hour${hours != 1 ? "s" : ""} ` : ""}`;
	let minutesString = `${minutes} minute${minutes != 1 ? "s" : ""}`;
	if (format == 'short') {
		hoursString = `${hours > 0 ? `${hours}h` : ""}`;
		minutesString = `${minutes}m`;
	}
	return `${hoursString}${minutesString}`;
}

export async function notify(message: string, style: Toast.Style = Toast.Style.Success) {
	try {
		await showToast({
			style,
			title: message
		});
	} catch {
		// Toasts are unavailable for background-launched Raycast commands.
		await notifyMacOS(message);
	}
}

async function notifyMacOS(message: string): Promise<void> {
	// Pass the script as an argv entry (no shell) so quotes in names can't break or inject.
	const script = `display notification "${escapeAppleScriptString(message)}" with title "SDC Timer"`;
	await new Promise<void>((resolve) => {
		execFile("osascript", ["-e", script], () => resolve());
	});
}

function escapeAppleScriptString(value: string): string {
	return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
