import { getClients } from "../get-clients";
import { readHourEntries } from "../hours-file";
import { invoiceUrl, trackedMinutesByClient } from "../invoice-url";

type Input = {
	query: string;
};

export default async function (input: Input) {
	const clients = await getClients();
	const tracked = trackedMinutesByClient(await readHourEntries().catch(() => []));
	return clients.map(client => {
		return {
			name: client.name,
			// Prefilled with the client's tracked hours.
			url: invoiceUrl(client.id, tracked.get(+client.id)),
			time: client.timeFormatted,
			lastEntryDateTime: client.lastEntryDateTime
		};
	});
}
