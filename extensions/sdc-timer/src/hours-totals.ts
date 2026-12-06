import moment from "moment";
import { BizClient, HourEntry } from "./types";

export const periods = {
	thisWeek: "This Week",
	lastWeek: "Last Week",
	thisMonth: "This Month",
	lastMonth: "Last Month",
	unbilled: "Unbilled",
} as const;

export type Period = keyof typeof periods;

export type ClientTotal = {
	clientId: number;
	name: string;
	minutes: number;
	/** The client's hourly rate, if known. */
	rate: number | null;
	/** minutes at the client's rate, if the rate is known. */
	amount: number | null;
};

export type Summary = {
	totals: ClientTotal[];
	totalMinutes: number;
	totalAmount: number;
};

/** [start, end) of a calendar period; weeks start on Monday. Null for periods that aren't date ranges. */
export function periodRange(period: Period, now: moment.Moment = moment()): [Date, Date] | null {
	switch (period) {
		case "thisWeek":
			return [now.clone().startOf("isoWeek").toDate(), now.clone().endOf("isoWeek").add(1, "ms").toDate()];
		case "lastWeek": {
			const week = now.clone().subtract(1, "week");
			return [week.clone().startOf("isoWeek").toDate(), week.clone().endOf("isoWeek").add(1, "ms").toDate()];
		}
		case "thisMonth":
			return [now.clone().startOf("month").toDate(), now.clone().endOf("month").add(1, "ms").toDate()];
		case "lastMonth": {
			const month = now.clone().subtract(1, "month");
			return [month.clone().startOf("month").toDate(), month.clone().endOf("month").add(1, "ms").toDate()];
		}
		default:
			return null;
	}
}

/** When an entry was logged, in local time (midnight when it has no time of day). */
export function entryDateTime(entry: HourEntry): Date {
	return moment(`${entry.date} ${entry.time || "00:00"}`, "YYYY-MM-DD HH:mm").toDate();
}

/** Time that still needs billing: billable and not yet archived on an invoice. */
export function isUnbilled(entry: HourEntry): boolean {
	return entry.billable && !entry.archived;
}

/**
 * Totals per client for a period. "Unbilled" counts billable time no invoice has archived yet. Clients with
 * no time in the period are left out.
 */
export function summarize(entries: HourEntry[], clients: BizClient[], period: Period, now: moment.Moment = moment()): Summary {
	const range = periodRange(period, now);
	const clientsById = new Map(clients.map((client) => [+client.id, client]));
	const minutesByClient = new Map<number, number>();
	const names = new Map<number, string>();

	for (const entry of entries) {
		const when = entryDateTime(entry);
		const include = range ? when >= range[0] && when < range[1] : isUnbilled(entry);
		if (include) {
			minutesByClient.set(entry.clientId, (minutesByClient.get(entry.clientId) ?? 0) + entry.minutes);
			names.set(entry.clientId, entry.clientName);
		}
	}

	const totals: ClientTotal[] = [...minutesByClient]
		.filter(([, minutes]) => minutes > 0)
		.map(([clientId, minutes]) => {
			const client = clientsById.get(clientId);
			const rate = client?.rate ? +client.rate : null;
			return {
				clientId,
				name: client?.name ?? names.get(clientId) ?? `Client ${clientId}`,
				minutes,
				rate,
				amount: rate === null ? null : (minutes / 60) * rate,
			};
		})
		.sort((a, b) => b.minutes - a.minutes);

	return {
		totals,
		totalMinutes: totals.reduce((sum, total) => sum + total.minutes, 0),
		totalAmount: totals.reduce((sum, total) => sum + (total.amount ?? 0), 0),
	};
}

/** Per client: open minutes (not yet archived on an invoice) and the newest entry's date and time. */
export function timeTotals(entries: HourEntry[]): Map<number, { minutes: number; lastEntry: string }> {
	const totals = new Map<number, { minutes: number; lastEntry: string }>();
	for (const entry of entries) {
		const stamp = `${entry.date} ${entry.time}`.trim();
		const total = totals.get(entry.clientId) ?? { minutes: 0, lastEntry: stamp };
		if (!entry.archived) {
			total.minutes += entry.minutes;
		}
		// "YYYY-MM-DD HH:mm" sorts lexically, so don't rely on order.
		if (stamp > total.lastEntry) {
			total.lastEntry = stamp;
		}
		totals.set(entry.clientId, total);
	}
	return totals;
}
