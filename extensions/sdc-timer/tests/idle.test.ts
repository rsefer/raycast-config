import { describe, expect, it } from "vitest";
import { IdleState, clipIdlePeriod, emptyIdleState, evaluateIdle, idleThresholdMs, parseHidIdleSeconds } from "../src/idle";

const MIN = 60 * 1000;
const THRESHOLD = 15 * MIN;
const T0 = Date.UTC(2026, 0, 5, 9, 0, 0);

/** Runs ticks of [seconds after T0, idle seconds] and collects the idle periods reported. */
function run(ticks: Array<[number, number]>, thresholdMs: number | null = THRESHOLD, start: IdleState = emptyIdleState) {
	let state = start;
	const periods = [];
	for (const [at, idleSeconds] of ticks) {
		const result = evaluateIdle({ now: T0 + at * 1000, idleSeconds, thresholdMs, state });
		state = result.state;
		if (result.idlePeriod) {
			periods.push(result.idlePeriod);
		}
	}
	return { state, periods };
}

describe("idleThresholdMs", () => {
	it("defaults to 15 minutes when blank or unset", () => {
		expect(idleThresholdMs(undefined)).toBe(15 * MIN);
		expect(idleThresholdMs("")).toBe(15 * MIN);
		expect(idleThresholdMs("  ")).toBe(15 * MIN);
	});

	it("reads minutes, including fractions", () => {
		expect(idleThresholdMs("10")).toBe(10 * MIN);
		expect(idleThresholdMs("2.5")).toBe(2.5 * MIN);
	});

	it("is off for 0, negatives, and junk", () => {
		expect(idleThresholdMs("0")).toBeNull();
		expect(idleThresholdMs("-5")).toBeNull();
		expect(idleThresholdMs("soon")).toBeNull();
	});
});

describe("parseHidIdleSeconds", () => {
	it("converts HIDIdleTime nanoseconds to seconds", () => {
		const output = `    | {\n    |   "HIDIdleTime" = 2500000000\n    | }`;
		expect(parseHidIdleSeconds(output)).toBe(2.5);
	});

	it("returns null when the key is missing", () => {
		expect(parseHidIdleSeconds("nothing here")).toBeNull();
	});
});

describe("evaluateIdle", () => {
	it("reports nothing while the user stays active", () => {
		const { periods, state } = run([[0, 1], [10, 2], [20, 0]]);
		expect(periods).toEqual([]);
		expect(state.idleSince).toBeNull();
	});

	it("reports nothing when idle is below the threshold, even if the user returns", () => {
		const { periods } = run([[0, 1], [10, 5 * 60], [20, 5 * 60 + 10], [30, 1]]);
		expect(periods).toEqual([]);
	});

	it("starts an idle spell when idle crosses the threshold, dated to the last input", () => {
		const { state, periods } = run([[0, 1], [10, 15 * 60]]);
		expect(periods).toEqual([]);
		// Last input was 15 minutes before the tick at +10s.
		expect(state.idleSince).toBe(T0 + 10 * 1000 - 15 * MIN);
	});

	it("reports the whole stretch when the user returns", () => {
		// Last input at T0; the user comes back 30 minutes later.
		const { periods, state } = run([
			[0, 0],
			[10, 10],
			[16 * 60, 16 * 60], // idle spell begins being detected
			[20 * 60, 20 * 60],
			[30 * 60, 0], // back: input just now
		]);
		expect(periods).toEqual([{ startedAt: T0, durationMs: 30 * MIN }]);
		expect(state.idleSince).toBeNull();
	});

	it("does not report a spell that ended just past the threshold's start", () => {
		// idleSince set at ~T0, user returns 20 min later: reported as exactly the idle length.
		const { periods } = run([[0, 0], [15 * 60 + 1, 15 * 60 + 1], [20 * 60, 0]]);
		expect(periods).toHaveLength(1);
		expect(periods[0].durationMs).toBe(20 * MIN);
	});

	it("ends the spell at the user's last input, not at the tick that noticed them back", () => {
		// Back and typing 8 seconds before the tick: that's when the idle stretch actually ended.
		const { periods } = run([[0, 0], [16 * 60, 16 * 60], [20 * 60, 8]]);
		expect(periods).toEqual([{ startedAt: T0, durationMs: 20 * MIN - 8 * 1000 }]);
	});

	it("keeps the original start across ticks of one spell", () => {
		const { state } = run([[0, 0], [16 * 60, 16 * 60], [17 * 60, 17 * 60], [18 * 60, 18 * 60]]);
		expect(state.idleSince).toBe(T0);
	});

	it("can report a second spell after the first", () => {
		const { periods } = run([
			[0, 0],
			[16 * 60, 16 * 60],
			[20 * 60, 0], // back after 20 min
			[21 * 60, 30],
			[40 * 60, 19 * 60], // idle again since 21 min
			[50 * 60, 0],
		]);
		expect(periods).toHaveLength(2);
		expect(periods[0]).toEqual({ startedAt: T0, durationMs: 20 * MIN });
		expect(periods[1].startedAt).toBe(T0 + 40 * 60 * 1000 - 19 * MIN);
		expect(periods[1].durationMs).toBe(50 * MIN - 21 * MIN);
	});

	it("treats a long gap between ticks (Mac asleep) as idle", () => {
		const { periods } = run([[0, 0], [10, 0], [2 * 60 * 60, 1]]);
		expect(periods).toHaveLength(1);
		expect(periods[0].startedAt).toBe(T0 + 10 * 1000);
		// 2h minus the 10s already ticked, minus the 1s of fresh input.
		expect(periods[0].durationMs).toBe((2 * 60 * 60 - 10 - 1) * 1000);
	});

	it("ignores gaps shorter than the threshold", () => {
		const { periods } = run([[0, 0], [10 * 60, 1]]);
		expect(periods).toEqual([]);
	});

	it("does nothing and clears the spell when turned off", () => {
		const { periods, state } = run([[0, 0], [16 * 60, 16 * 60], [30 * 60, 0]], null, { idleSince: T0, lastTick: T0 });
		expect(periods).toEqual([]);
		expect(state.idleSince).toBeNull();
	});
});

describe("clipIdlePeriod", () => {
	it("leaves a period inside the timer untouched", () => {
		const period = { startedAt: T0 + 10 * MIN, durationMs: 20 * MIN };
		expect(clipIdlePeriod(period, T0)).toEqual(period);
	});

	it("trims the part before the timer started", () => {
		const period = { startedAt: T0, durationMs: 30 * MIN };
		expect(clipIdlePeriod(period, T0 + 10 * MIN)).toEqual({ startedAt: T0 + 10 * MIN, durationMs: 20 * MIN });
	});

	it("drops a period that ended before the timer started", () => {
		expect(clipIdlePeriod({ startedAt: T0, durationMs: 5 * MIN }, T0 + 10 * MIN)).toBeNull();
	});
});
