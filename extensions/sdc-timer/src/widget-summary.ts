import type { ClientStatus } from "./client-status";

export type StatusSummary = {
	/** Clients the dashboard would list; zero means there is nothing to show. */
	clientCount: number;
	/** Minutes logged this month across every client. */
	monthMinutes: number;
	/** Minutes this month for clients that have a monthly budget, and the minutes those budgets add up to. */
	budgetedMinutes: number;
	budgetMinutes: number;
	/** budgetedMinutes / budgetMinutes (can pass 1); null when no client has a budget. */
	budgetUsed: number | null;
	unbilledMinutes: number;
	/** How many clients have unbilled time. */
	unbilledClients: number;
	/** The worth of unbilled time at clients with a rate; null when none of them has one. */
	unbilledAmount: number | null;
	/** Clients whose unbilled time has hit a reminder threshold, in the dashboard's order. */
	dueNames: string[];
};

/** Rolls the per-client dashboard rows up into the few numbers a small card can show. */
export function summarizeStatuses(statuses: ClientStatus[]): StatusSummary {
	const summary: StatusSummary = {
		clientCount: statuses.length,
		monthMinutes: 0,
		budgetedMinutes: 0,
		budgetMinutes: 0,
		budgetUsed: null,
		unbilledMinutes: 0,
		unbilledClients: 0,
		unbilledAmount: null,
		dueNames: [],
	};

	for (const status of statuses) {
		summary.monthMinutes += status.monthMinutes;
		if (status.budgetHours !== null) {
			summary.budgetedMinutes += status.monthMinutes;
			summary.budgetMinutes += status.budgetHours * 60;
		}
		if (status.unbilledMinutes > 0) {
			summary.unbilledMinutes += status.unbilledMinutes;
			summary.unbilledClients++;
			if (status.unbilledAmount !== null) {
				summary.unbilledAmount = (summary.unbilledAmount ?? 0) + status.unbilledAmount;
			}
		}
		if (status.needsInvoice) {
			summary.dueNames.push(status.name);
		}
	}

	summary.budgetUsed = summary.budgetMinutes > 0 ? summary.budgetedMinutes / summary.budgetMinutes : null;
	return summary;
}
