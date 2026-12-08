import moment from "moment";
import { Client } from "./types";

// Which clients count as "active" in the client list. Kept free of @raycast/api imports so it can be unit-tested.

/** How recent a client's newest invoice or its creation has to be for it to count as active. */
export const ACTIVE_WITHIN_MONTHS = 24;

function newest(...dates: Array<string | null | undefined>): moment.Moment | null {
	const parsed = dates.filter(Boolean).map((date) => moment(date));
	const valid = parsed.filter((date) => date.isValid());
	return valid.length ? moment.max(valid) : null;
}

/**
 * A client is active when its newest invoice or its creation is within the last two years, or when any time has ever
 * been logged for it.
 */
export function isActiveClient(client: Client, now: moment.Moment = moment()): boolean {
	if (client.lastEntryDateTime) {
		return true;
	}
	const activity = newest(client.latestInvoiceAt, client.createdAt);
	return activity !== null && activity.isAfter(now.clone().subtract(ACTIVE_WITHIN_MONTHS, "months"));
}

/**
 * Whether biz told us anything to judge activity by. When it didn't (a biz that predates the created and invoice
 * dates, or a fresh install), calling every client inactive would leave the list empty, so everyone counts.
 */
export function canJudgeActivity(clients: Client[]): boolean {
	return clients.some((client) => client.createdAt || client.latestInvoiceAt || client.lastEntryDateTime);
}
