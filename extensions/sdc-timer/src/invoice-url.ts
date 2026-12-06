import { getPreferenceValues } from "@raycast/api";
import { Preferences } from "./types";

/** The new-invoice page for a client. Biz fills in the first line from the client's open billable time itself. */
export function invoiceUrl(clientId: number | string): string {
	const { domain_frontend } = getPreferenceValues<Preferences>();
	return `${domain_frontend}/invoices/new?client_id=${clientId}`;
}
