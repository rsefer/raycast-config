import moment from "moment";
import { describe, expect, it } from "vitest";
import { periodRange, summarize, timeTotals } from "../src/hours-totals";
import { BizClient, HourEntry } from "../src/types";

// Wednesday 2026-03-18, midday.
const NOW = moment("2026-03-18 12:00:00", "YYYY-MM-DD HH:mm:ss");

let id = 0;
function entry(clientId: number, minutes: number, date: string, time = "10:00", extra: Partial<HourEntry> = {}): HourEntry {
	return {
		id: `e${id++}`,
		clientId,
		clientName: `c${clientId}`,
		minutes,
		date,
		time,
		billable: true,
		archived: false,
		invoice: null,
		description: "",
		...extra,
	};
}

function client(id: number, extra: Partial<BizClient> = {}): BizClient {
	return { id, name: `Client ${id}`, rate: 100, timeBillable: true, ...extra };
}

describe("periodRange", () => {
	it("starts weeks on Monday", () => {
		const [start, end] = periodRange("thisWeek", NOW)!;
		expect(moment(start).format("YYYY-MM-DD")).toBe("2026-03-16");
		expect(moment(end).format("YYYY-MM-DD")).toBe("2026-03-23");
	});

	it("covers last week and last month", () => {
		const [ws, we] = periodRange("lastWeek", NOW)!;
		expect([moment(ws).format("YYYY-MM-DD"), moment(we).format("YYYY-MM-DD")]).toEqual(["2026-03-09", "2026-03-16"]);
		const [ms, me] = periodRange("lastMonth", NOW)!;
		expect([moment(ms).format("YYYY-MM-DD"), moment(me).format("YYYY-MM-DD")]).toEqual(["2026-02-01", "2026-03-01"]);
	});

	it("has no range for unbilled", () => {
		expect(periodRange("unbilled", NOW)).toBeNull();
	});
});

describe("summarize", () => {
	it("totals minutes per client for the period and sorts biggest first", () => {
		const entries = [
			entry(1, 60, "2026-03-16"),
			entry(2, 120, "2026-03-17"),
			entry(1, 30, "2026-03-18"),
			entry(2, 999, "2026-03-09"), // last week
		];
		const result = summarize(entries, [client(1), client(2)], "thisWeek", NOW);
		expect(result.totals.map((t) => [t.clientId, t.minutes])).toEqual([[2, 120], [1, 90]]);
		expect(result.totalMinutes).toBe(210);
	});

	it("prices time at the client's rate", () => {
		const result = summarize([entry(1, 90, "2026-03-16")], [client(1, { rate: 80 })], "thisWeek", NOW);
		expect(result.totals[0].amount).toBeCloseTo(120);
		expect(result.totalAmount).toBeCloseTo(120);
	});

	it("leaves the amount null without a rate", () => {
		const result = summarize([entry(1, 60, "2026-03-16")], [client(1, { rate: null })], "thisWeek", NOW);
		expect(result.totals[0].rate).toBeNull();
		expect(result.totals[0].amount).toBeNull();
	});

	it("falls back to the logged name for unknown clients", () => {
		const result = summarize([entry(9, 30, "2026-03-16", "10:00", { clientName: "Gone" })], [], "thisWeek", NOW);
		expect(result.totals[0].name).toBe("Gone");
	});

	it("places an entry with no time of day at midnight", () => {
		const result = summarize([entry(1, 30, "2026-03-16", "")], [client(1)], "thisWeek", NOW);
		expect(result.totalMinutes).toBe(30);
	});

	describe("unbilled", () => {
		it("counts billable time no invoice has archived", () => {
			const entries = [
				entry(1, 60, "2026-03-01", "09:00", { archived: true, invoice: 7 }),
				entry(1, 45, "2026-03-10"),
				entry(1, 15, "2026-01-02"), // old but still open
			];
			expect(summarize(entries, [client(1)], "unbilled", NOW).totals[0].minutes).toBe(60);
		});

		it("leaves out unbillable time", () => {
			const entries = [entry(1, 60, "2026-03-10", "10:00", { billable: false }), entry(2, 30, "2026-03-10")];
			const result = summarize(entries, [client(1), client(2)], "unbilled", NOW);
			expect(result.totals.map((t) => t.clientId)).toEqual([2]);
		});
	});
});

describe("timeTotals", () => {
	it("totals open minutes and finds the newest entry per client", () => {
		const entries = [
			entry(1, 60, "2026-03-01", "09:00", { archived: true, invoice: 3 }),
			entry(1, 45, "2026-03-10", "08:30"),
			entry(1, 15, "2026-03-09", "17:00"),
			entry(2, 20, "2026-03-02", "11:00", { billable: false }),
		];
		const totals = timeTotals(entries);
		expect(totals.get(1)).toEqual({ minutes: 60, lastEntry: "2026-03-10 08:30" });
		expect(totals.get(2)).toEqual({ minutes: 20, lastEntry: "2026-03-02 11:00" });
	});
});
