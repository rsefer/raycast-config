import { LocalStorage } from "@raycast/api";
import moment from "moment";
import { entryDateTime, periodRange } from "./hours-totals";
import { Client, HourEntry } from "./types";

const BUDGETS_KEY = "clientMonthlyBudgets";

/** Monthly hour budgets by client id, kept on this machine (the Biz API has no field for them). */
export async function readBudgets(): Promise<Record<string, number>> {
	try {
		const raw = await LocalStorage.getItem<string>(BUDGETS_KEY);
		const parsed = raw ? JSON.parse(raw) : {};
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
}

/** Sets a client's monthly budget in hours; null (or 0) removes it. */
export async function setBudget(clientId: number, hours: number | null) {
	const budgets = await readBudgets();
	if (hours && hours > 0) {
		budgets[String(clientId)] = hours;
	} else {
		delete budgets[String(clientId)];
	}
	await LocalStorage.setItem(BUDGETS_KEY, JSON.stringify(budgets));
}

export type Thresholds = {
	/** Flag a client once their unbilled time is this old. Null: off. */
	days: number | null;
	/** Flag a client once their unbilled amount reaches this. Null: off. */
	amount: number | null;
};

export type ClientStatus = {
	clientId: number;
	name: string;
	rate: number | null;
	/** This calendar month's minutes. */
	monthMinutes: number;
	/** Monthly budget in hours, if one is set. */
	budgetHours: number | null;
	unbilledMinutes: number;
	unbilledAmount: number | null;
	/** When the oldest unbilled time was logged. */
	oldestUnbilled: Date | null;
	/** Whole days since the oldest unbilled time, null if nothing is unbilled. */
	unbilledDays: number | null;
	latestInvoiceDate: string | null;
	/** Unbilled time has hit a threshold. */
	needsInvoice: boolean;
	/** At least the budget has been used this month. */
	overBudget: boolean;
	archived: boolean;
};

/** Reads a threshold preference: blank, zero or junk means off. */
export function parseThreshold(raw: string | undefined): number | null {
	if (raw === undefined || raw.trim() === "") {
		return null;
	}
	const value = Number(raw);
	return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * One row per client that has hours this month, unbilled time, or a budget. "Unbilled" is time logged after
 * the client's latest invoice (everything if never invoiced), as in the Hours Summary. Corrections net out.
 */
export function buildDashboard(
	entries: HourEntry[],
	clients: Client[],
	budgets: Record<string, number>,
	thresholds: Thresholds,
	now: moment.Moment = moment(),
): ClientStatus[] {
	const month = periodRange("thisMonth", now);
	const clientsById = new Map(clients.map((client) => [+client.id, client]));
	const stats = new Map<number, { name: string; month: number; unbilled: number; oldest: Date | null }>();

	for (const entry of entries) {
		const stat = stats.get(entry.clientId) ?? { name: entry.clientName, month: 0, unbilled: 0, oldest: null };
		const when = entryDateTime(entry);
		const invoicedAt = clientsById.get(entry.clientId)?.latestInvoiceDate;
		if (month && when >= month[0] && when < month[1]) {
			stat.month += entry.minutes;
		}
		if (!invoicedAt || when > new Date(invoicedAt)) {
			stat.unbilled += entry.minutes;
			if (entry.minutes > 0 && (!stat.oldest || when < stat.oldest)) {
				stat.oldest = when;
			}
		}
		stat.name = entry.clientName;
		stats.set(entry.clientId, stat);
	}
	for (const id of Object.keys(budgets)) {
		if (!stats.has(+id)) {
			stats.set(+id, { name: clientsById.get(+id)?.name ?? `Client ${id}`, month: 0, unbilled: 0, oldest: null });
		}
	}

	const statuses: ClientStatus[] = [];
	for (const [clientId, stat] of stats) {
		const client = clientsById.get(clientId);
		const unbilledMinutes = Math.max(0, stat.unbilled);
		const monthMinutes = Math.max(0, stat.month);
		const budgetHours = budgets[String(clientId)] ?? null;
		if (!monthMinutes && !unbilledMinutes && budgetHours === null) {
			continue;
		}
		const rate = client?.currentrate ? +client.currentrate : null;
		const unbilledAmount = rate === null ? null : (unbilledMinutes / 60) * rate;
		const oldest = unbilledMinutes > 0 ? stat.oldest : null;
		const unbilledDays = oldest ? Math.max(0, now.clone().startOf("day").diff(moment(oldest).startOf("day"), "days")) : null;
		const byAge = thresholds.days !== null && unbilledDays !== null && unbilledDays >= thresholds.days;
		const byAmount = thresholds.amount !== null && unbilledAmount !== null && unbilledAmount >= thresholds.amount;
		statuses.push({
			clientId,
			name: client?.name ?? stat.name ?? `Client ${clientId}`,
			rate,
			monthMinutes,
			budgetHours,
			unbilledMinutes,
			unbilledAmount,
			oldestUnbilled: oldest,
			unbilledDays,
			latestInvoiceDate: client?.latestInvoiceDate ?? null,
			needsInvoice: unbilledMinutes > 0 && (byAge || byAmount),
			overBudget: budgetHours !== null && monthMinutes >= budgetHours * 60,
			archived: !!client?.archived,
		});
	}

	// Needs an invoice first, then the most unbilled time, then the busiest month.
	return statuses.sort(
		(a, b) =>
			Number(b.needsInvoice) - Number(a.needsInvoice) ||
			b.unbilledMinutes - a.unbilledMinutes ||
			b.monthMinutes - a.monthMinutes ||
			a.name.localeCompare(b.name),
	);
}
