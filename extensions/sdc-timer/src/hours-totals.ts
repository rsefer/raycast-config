import moment from "moment";
import { Client, HourEntry } from "./types";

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
	/** Unbilled only: some clients have no invoice data (e.g. offline), so their hours are all counted. */
	invoiceDatesMissing: boolean;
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

/** When an entry was logged, in local time. */
export function entryDateTime(entry: HourEntry): Date {
	return moment(`${entry.date} ${entry.time}`, "YYYY-MM-DD HH:mm:ss").toDate();
}

/**
 * Totals per client for a period. "Unbilled" counts hours logged after the client's latest invoice
 * (all hours if never invoiced). Corrections (negative minutes) net out; clients that net to zero or
 * less are left out.
 */
export function summarize(entries: HourEntry[], clients: Client[], period: Period, now: moment.Moment = moment()): Summary {
	const range = periodRange(period, now);
	const clientsById = new Map(clients.map((client) => [+client.id, client]));
	const minutesByClient = new Map<number, number>();
	const names = new Map<number, string>();
	let invoiceDatesMissing = false;

	for (const entry of entries) {
		const when = entryDateTime(entry);
		const client = clientsById.get(entry.clientId);
		let include: boolean;
		if (range) {
			include = when >= range[0] && when < range[1];
		} else {
			if (client && client.latestInvoiceDate === undefined) {
				invoiceDatesMissing = true;
			}
			const invoicedAt = client?.latestInvoiceDate ? new Date(client.latestInvoiceDate) : null;
			include = !invoicedAt || when > invoicedAt;
		}
		if (include) {
			minutesByClient.set(entry.clientId, (minutesByClient.get(entry.clientId) ?? 0) + entry.minutes);
			names.set(entry.clientId, entry.clientName);
		}
	}

	const totals: ClientTotal[] = [...minutesByClient]
		.filter(([, minutes]) => minutes > 0)
		.map(([clientId, minutes]) => {
			const client = clientsById.get(clientId);
			const rate = client?.currentrate ? +client.currentrate : null;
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
		invoiceDatesMissing,
	};
}
