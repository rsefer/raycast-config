import { Toast, showToast } from "@raycast/api";
import { bizErrorMessage, listClients, listEntries, syncBiz } from "./biz";
import { timeTotals } from "./hours-totals";
import { formatDuration, minutesToMilliseconds } from "./Timer";
import { Client } from "./types";

/**
 * Every client biz knows about, with the open time logged for each. Reads biz's local copy, so it's quick and
 * works offline; pass `forceRefresh` to sync with the server first.
 */
export async function getClients(forceRefresh: boolean = false): Promise<Client[]> {
	if (forceRefresh) {
		await showToast({ style: Toast.Style.Animated, title: "Syncing with Biz" });
		try {
			await syncBiz();
		} catch (error) {
			// Offline or signed out: carry on with what's on this computer.
			await showToast({ style: Toast.Style.Failure, title: "Couldn't sync; using local data", message: bizErrorMessage(error) });
			return load();
		}
		const clients = await load();
		await showToast({ title: "Client list updated", message: `${clients.length} clients` });
		return clients;
	}
	try {
		return await load();
	} catch (error) {
		await showToast({ style: Toast.Style.Failure, title: "Couldn't load clients", message: bizErrorMessage(error) });
		return [];
	}
}

async function load(): Promise<Client[]> {
	const [clients, entries] = await Promise.all([listClients(), listEntries()]);
	const totals = timeTotals(entries);
	return clients.map((client) => {
		const total = totals.get(client.id);
		const minutes = total?.minutes ?? 0;
		return {
			...client,
			minutes,
			timeFormatted: formatDuration(minutesToMilliseconds(minutes), "short"),
			lastEntryDateTime: total?.lastEntry ?? "",
		};
	});
}
