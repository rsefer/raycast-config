import moment from "moment";
import { describe, expect, it } from "vitest";
import { periodRange, summarize } from "../src/hours-totals";
import { Client, HourEntry } from "../src/types";

// Wednesday 2026-03-18, midday.
const NOW = moment("2026-03-18 12:00:00", "YYYY-MM-DD HH:mm:ss");

let line = 0;
function entry(clientId: number, minutes: number, date: string, time = "10:00:00", clientName = `c${clientId}`): HourEntry {
	return { clientId, clientName, minutes, date, time, raw: `${clientId},${clientName},${minutes},${time},${date}`, lineIndex: line++ };
}

function client(id: number, extra: Partial<Client> = {}): Client {
	return {
		id,
		name: `Client ${id}`,
		contact: "",
		logo: "",
		currentrate: 100,
		site_url: "",
		minutes: 0,
		timeFormatted: "",
		mostRecentActivityDate: "",
		lastEntryDateTime: "",
		...extra,
	};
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
		const result = summarize([entry(1, 90, "2026-03-16")], [client(1, { currentrate: 80 })], "thisWeek", NOW);
		expect(result.totals[0].amount).toBeCloseTo(120);
		expect(result.totalAmount).toBeCloseTo(120);
	});

	it("leaves the amount null without a rate", () => {
		const result = summarize([entry(1, 60, "2026-03-16")], [client(1, { currentrate: 0 })], "thisWeek", NOW);
		expect(result.totals[0].rate).toBeNull();
		expect(result.totals[0].amount).toBeNull();
	});

	it("nets corrections and drops clients that net to zero or less", () => {
		const entries = [
			entry(1, 60, "2026-03-16"),
			entry(1, -60, "2026-03-17"),
			entry(2, 60, "2026-03-16"),
			entry(2, -15, "2026-03-17"),
		];
		const result = summarize(entries, [client(1), client(2)], "thisWeek", NOW);
		expect(result.totals.map((t) => [t.clientId, t.minutes])).toEqual([[2, 45]]);
	});

	it("falls back to the logged name for unknown clients", () => {
		const result = summarize([entry(9, 30, "2026-03-16", "10:00:00", "Gone")], [], "thisWeek", NOW);
		expect(result.totals[0].name).toBe("Gone");
	});

	describe("unbilled", () => {
		it("counts only time after the latest invoice", () => {
			const entries = [entry(1, 60, "2026-03-01", "09:00:00"), entry(1, 45, "2026-03-10", "09:00:00")];
			const clients = [client(1, { latestInvoiceDate: "2026-03-05T00:00:00" })];
			expect(summarize(entries, clients, "unbilled", NOW).totals[0].minutes).toBe(45);
		});

		it("counts everything for a client that was never invoiced", () => {
			const entries = [entry(1, 60, "2026-01-01"), entry(1, 45, "2026-03-10")];
			const clients = [client(1, { latestInvoiceDate: null })];
			const result = summarize(entries, clients, "unbilled", NOW);
			expect(result.totals[0].minutes).toBe(105);
			expect(result.invoiceDatesMissing).toBe(false);
		});

		it("flags clients whose invoice dates aren't loaded", () => {
			const result = summarize([entry(1, 60, "2026-03-10")], [client(1)], "unbilled", NOW);
			expect(result.invoiceDatesMissing).toBe(true);
		});
	});
});
