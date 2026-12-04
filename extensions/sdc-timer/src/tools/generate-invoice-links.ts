import { getClients } from "../get-clients";
import { readHourEntries } from "../hours-file";
import { invoiceUrl, unbilledMinutesByClient } from "../invoice-url";

type Input = {
	query: string;
};

export default async function (input: Input) {
	const clients = await getClients();
	const unbilled = unbilledMinutesByClient(await readHourEntries().catch(() => []), clients);
	return clients.map(client => {
		return {
			name: client.name,
			// Prefilled with the hours logged since the client's last invoice.
			url: invoiceUrl(client.id, unbilled.get(+client.id)),
			time: client.timeFormatted,
			lastEntryDateTime: client.lastEntryDateTime
		};
	});
}
