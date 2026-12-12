import { describe, expect, it } from "vitest";
import type { ClientStatus } from "../src/client-status";
import { summarizeStatuses } from "../src/widget-summary";

function status(clientId: number, extra: Partial<ClientStatus> = {}): ClientStatus {
	return {
		clientId,
		name: `Client ${clientId}`,
		rate: 100,
		monthMinutes: 0,
		budgetHours: null,
		unbilledMinutes: 0,
		unbilledAmount: null,
		oldestUnbilled: null,
		unbilledDays: null,
		needsInvoice: false,
		overBudget: false,
		...extra,
	};
}

describe("summarizeStatuses", () => {
	it("is empty for no clients", () => {
		expect(summarizeStatuses([])).toEqual({
			clientCount: 0,
			monthMinutes: 0,
			budgetedMinutes: 0,
			budgetMinutes: 0,
			budgetUsed: null,
			unbilledMinutes: 0,
			unbilledClients: 0,
			unbilledAmount: null,
			dueNames: [],
		});
	});

	it("adds up the month and the unbilled time", () => {
		const summary = summarizeStatuses([
			status(1, { monthMinutes: 120, unbilledMinutes: 90, unbilledAmount: 150 }),
			status(2, { monthMinutes: 30, unbilledMinutes: 60, unbilledAmount: 100 }),
			status(3, { monthMinutes: 45 }),
		]);
		expect(summary.clientCount).toBe(3);
		expect(summary.monthMinutes).toBe(195);
		expect(summary.unbilledMinutes).toBe(150);
		expect(summary.unbilledClients).toBe(2);
		expect(summary.unbilledAmount).toBe(250);
	});

	it("leaves the amount null when no client with unbilled time has a rate", () => {
		const summary = summarizeStatuses([status(1, { rate: null, unbilledMinutes: 60, unbilledAmount: null })]);
		expect(summary.unbilledMinutes).toBe(60);
		expect(summary.unbilledAmount).toBeNull();
	});

	it("counts only the amounts it knows when some clients have no rate", () => {
		const summary = summarizeStatuses([
			status(1, { unbilledMinutes: 60, unbilledAmount: 100 }),
			status(2, { rate: null, unbilledMinutes: 60, unbilledAmount: null }),
		]);
		expect(summary.unbilledMinutes).toBe(120);
		expect(summary.unbilledAmount).toBe(100);
	});

	it("measures the budget against budgeted clients only", () => {
		const summary = summarizeStatuses([
			status(1, { monthMinutes: 600, budgetHours: 20 }),
			status(2, { monthMinutes: 300, budgetHours: 10 }),
			// No budget, so its hours count toward the month but not toward the budget.
			status(3, { monthMinutes: 1200 }),
		]);
		expect(summary.monthMinutes).toBe(2100);
		expect(summary.budgetedMinutes).toBe(900);
		expect(summary.budgetMinutes).toBe(1800);
		expect(summary.budgetUsed).toBe(0.5);
	});

	it("lets budget use pass 1", () => {
		const summary = summarizeStatuses([status(1, { monthMinutes: 1500, budgetHours: 20, overBudget: true })]);
		expect(summary.budgetUsed).toBe(1.25);
	});

	it("has no budget use when nobody has a budget", () => {
		expect(summarizeStatuses([status(1, { monthMinutes: 60 })]).budgetUsed).toBeNull();
	});

	it("keeps the dashboard's order for the clients due an invoice", () => {
		const summary = summarizeStatuses([
			status(1, { name: "Acme", needsInvoice: true, unbilledMinutes: 60 }),
			status(2, { name: "Globex", needsInvoice: true, unbilledMinutes: 30 }),
			status(3, { name: "Initech", unbilledMinutes: 30 }),
		]);
		expect(summary.dueNames).toEqual(["Acme", "Globex"]);
	});
});
