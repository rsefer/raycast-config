import moment from "moment";
import { describe, expect, it } from "vitest";
import { canJudgeActivity, isActiveClient } from "../src/client-activity";
import { Client } from "../src/types";

const NOW = moment("2026-12-07T12:00:00");

function client(extra: Partial<Client> = {}): Client {
	return { id: 1, name: "Client", rate: 100, timeBillable: true, minutes: 0, timeFormatted: "", lastEntryDateTime: "", ...extra };
}

describe("isActiveClient", () => {
	it("counts a client created within two years", () => {
		expect(isActiveClient(client({ createdAt: "2025-03-01 09:00:00" }), NOW)).toBe(true);
	});

	it("counts a client invoiced within two years, however long ago it was created", () => {
		expect(isActiveClient(client({ createdAt: "2014-12-12 17:13:10", latestInvoiceAt: "2025-08-15 13:04:53" }), NOW)).toBe(true);
	});

	it("counts a client with any time logged, however old", () => {
		expect(isActiveClient(client({ createdAt: "2014-12-12 17:13:10", lastEntryDateTime: "2016-01-04 10:00" }), NOW)).toBe(true);
	});

	it("does not count a client created, invoiced and logged long ago", () => {
		expect(isActiveClient(client({ createdAt: "2014-12-12 17:13:10", latestInvoiceAt: "2022-05-01 08:00:00" }), NOW)).toBe(false);
	});

	it("turns inactive just past two years", () => {
		expect(isActiveClient(client({ createdAt: "2024-12-08 00:00:00" }), NOW)).toBe(true);
		expect(isActiveClient(client({ createdAt: "2024-12-06 00:00:00" }), NOW)).toBe(false);
	});

	it("reads ISO timestamps with a zone", () => {
		expect(isActiveClient(client({ latestInvoiceAt: "2026-01-02T03:04:05.000Z" }), NOW)).toBe(true);
	});

	it("is inactive when nothing is known, and ignores junk dates", () => {
		expect(isActiveClient(client(), NOW)).toBe(false);
		expect(isActiveClient(client({ createdAt: "not a date", latestInvoiceAt: null }), NOW)).toBe(false);
	});
});

describe("canJudgeActivity", () => {
	it("is false when no client has a date or any time logged", () => {
		expect(canJudgeActivity([])).toBe(false);
		expect(canJudgeActivity([client({ id: 1 }), client({ id: 2, createdAt: null, latestInvoiceAt: null })])).toBe(false);
	});

	it("is true as soon as one client has a date or time logged", () => {
		expect(canJudgeActivity([client({ id: 1 }), client({ id: 2, createdAt: "2020-01-01 00:00:00" })])).toBe(true);
		expect(canJudgeActivity([client({ lastEntryDateTime: "2026-01-02 09:00" })])).toBe(true);
	});
});
