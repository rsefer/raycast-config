// Idle detection for the running timer. Kept free of @raycast/api imports so it can be unit-tested.

export const DEFAULT_IDLE_MINUTES = 15;

/** What we remember between menu bar ticks (the command re-runs every 10s). */
export type IdleState = {
	/** When the current idle spell began (the last input before it); null when the user is active. */
	idleSince: number | null;
	/** When we last ran, to spot gaps where nothing ran (the Mac was asleep). */
	lastTick: number | null;
};

/** A finished stretch of inactivity that's waiting for the user to keep or discard it. */
export type IdlePeriod = {
	/** When the user stopped working (ms epoch). */
	startedAt: number;
	durationMs: number;
};

export const emptyIdleState: IdleState = { idleSince: null, lastTick: null };

/** The idle threshold in ms from the preference text; null when off (0 or invalid), the default when blank. */
export function idleThresholdMs(raw: string | undefined): number | null {
	const minutes = raw === undefined || raw.trim() === "" ? DEFAULT_IDLE_MINUTES : Number(raw);
	return Number.isFinite(minutes) && minutes > 0 ? minutes * 60 * 1000 : null;
}

/** Seconds since the last keyboard or mouse input, from `ioreg -c IOHIDSystem` output; null if not found. */
export function parseHidIdleSeconds(ioregOutput: string): number | null {
	const match = /"HIDIdleTime"\s*=\s*(\d+)/.exec(ioregOutput);
	return match ? Number(match[1]) / 1e9 : null;
}

/**
 * Advances the idle state by one tick. `idlePeriod` is set on the tick the user comes back from
 * (or the Mac wakes after) an idle stretch at least `thresholdMs` long.
 */
export function evaluateIdle(args: {
	now: number;
	/** Seconds since the last input. */
	idleSeconds: number;
	thresholdMs: number | null;
	state: IdleState;
}): { state: IdleState; idlePeriod: IdlePeriod | null } {
	const { now, idleSeconds, thresholdMs, state } = args;
	if (thresholdMs === null) {
		return { state: { idleSince: null, lastTick: now }, idlePeriod: null };
	}

	const idleMs = idleSeconds * 1000;
	const lastInput = now - idleMs;

	if (state.idleSince !== null) {
		if (idleMs >= thresholdMs) {
			// Still idle.
			return { state: { idleSince: state.idleSince, lastTick: now }, idlePeriod: null };
		}
		// Input since the last tick: the spell ended when that input happened.
		const durationMs = lastInput - state.idleSince;
		return {
			state: { idleSince: null, lastTick: now },
			idlePeriod: durationMs >= thresholdMs ? { startedAt: state.idleSince, durationMs } : null,
		};
	}

	if (idleMs >= thresholdMs) {
		return { state: { idleSince: lastInput, lastTick: now }, idlePeriod: null };
	}

	// Nothing ran for a long time, e.g. the Mac slept. Waking counts as input, so the idle counter
	// can't see it; treat the gap itself as idle.
	if (state.lastTick !== null) {
		const gap = now - state.lastTick - idleMs;
		if (gap >= thresholdMs) {
			return { state: { idleSince: null, lastTick: now }, idlePeriod: { startedAt: state.lastTick, durationMs: gap } };
		}
	}

	return { state: { idleSince: null, lastTick: now }, idlePeriod: null };
}

/** Keeps only the part of an idle period that falls within a timer that started at `timerStart`. */
export function clipIdlePeriod(period: IdlePeriod, timerStart: number): IdlePeriod | null {
	const startedAt = Math.max(period.startedAt, timerStart);
	const durationMs = period.durationMs - (startedAt - period.startedAt);
	return durationMs > 0 ? { startedAt, durationMs } : null;
}
