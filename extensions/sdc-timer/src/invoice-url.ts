import { getPreferenceValues } from "@raycast/api";
import { readHourEntries } from "./hours-file";
import { HourEntry, Preferences } from "./types";

/** Decimal hours for the invoice form (135 minutes -> "2.25"); null when there's nothing to bill. */
export function formatInvoiceHours(minutes: number | null | undefined): string | null {
	if (!minutes || !Number.isFinite(minutes) || minutes <= 0) {
		return null;
	}
	const hours = Math.round((minutes / 60) * 100) / 100;
	return hours > 0 ? String(hours) : null;
}

/** The new-invoice page for a client, prefilled with their tracked hours when there are any. */
export function invoiceUrl(clientId: number | string, trackedMinutes?: number | null): string {
	const { domain_frontend } = getPreferenceValues<Preferences>();
	const hours = formatInvoiceHours(trackedMinutes);
	return `${domain_frontend}/invoices/new?client_id=${clientId}${hours ? `&hours=${hours}` : ""}`;
}

/** All tracked minutes by client id, regardless of past invoices. Corrections (negative entries) net out. */
export function trackedMinutesByClient(entries: HourEntry[]): Map<number, number> {
	const totals = new Map<number, number>();
	for (const entry of entries) {
		totals.set(entry.clientId, (totals.get(entry.clientId) ?? 0) + entry.minutes);
	}
	return totals;
}

/** Reads the hours file and returns the invoice URL for one client. Falls back to a plain URL if the file can't be read. */
export async function invoiceUrlFor(client: { id: number | string }): Promise<string> {
	try {
		const minutes = trackedMinutesByClient(await readHourEntries()).get(+client.id);
		return invoiceUrl(client.id, minutes);
	} catch {
		return invoiceUrl(client.id);
	}
}
