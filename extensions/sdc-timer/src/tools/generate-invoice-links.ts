import { getClients } from "../get-clients";
import { invoiceUrl } from "../invoice-url";

type Input = {
	query: string;
};

export default async function (input: Input) {
	const clients = await getClients();
	return clients.map(client => {
		return {
			name: client.name,
			url: invoiceUrl(client.id),
			// Open time (not yet archived on an invoice).
			time: client.timeFormatted,
			lastEntryDateTime: client.lastEntryDateTime
		};
	});
}
