import { getPreferenceValues } from "@raycast/api";
import { readHourEntries } from "./hours-file";
import { summarize } from "./hours-totals";
import { Client, HourEntry, Preferences } from "./types";

/** Decimal hours for the invoice form (135 minutes -> "2.25"); null when there's nothing to bill. */
export function formatInvoiceHours(minutes: number | null | undefined): string | null {
	if (!minutes || !Number.isFinite(minutes) || minutes <= 0) {
		return null;
	}
	const hours = Math.round((minutes / 60) * 100) / 100;
	return hours > 0 ? String(hours) : null;
}

/** The new-invoice page for a client, prefilled with their unbilled hours when there are any. */
export function invoiceUrl(clientId: number | string, unbilledMinutes?: number | null): string {
	const { domain_frontend } = getPreferenceValues<Preferences>();
	const hours = formatInvoiceHours(unbilledMinutes);
	return `${domain_frontend}/invoices/new?client_id=${clientId}${hours ? `&hours=${hours}` : ""}`;
}

/** Unbilled minutes (logged since each client's latest invoice) by client id. */
export function unbilledMinutesByClient(entries: HourEntry[], clients: Client[]): Map<number, number> {
	return new Map(summarize(entries, clients, "unbilled").totals.map((total) => [total.clientId, total.minutes]));
}

/** Reads the hours file and returns the invoice URL for one client. Falls back to a plain URL if the file can't be read. */
export async function invoiceUrlFor(client: Client): Promise<string> {
	try {
		const minutes = unbilledMinutesByClient(await readHourEntries(), [client]).get(+client.id);
		return invoiceUrl(client.id, minutes);
	} catch {
		return invoiceUrl(client.id);
	}
}
