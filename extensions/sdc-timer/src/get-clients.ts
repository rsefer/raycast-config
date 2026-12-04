import { Cache, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { Preferences, CacheClients, Client } from "./types";
import { promises as fs, read } from "fs";
import { pipeline } from 'stream/promises';
import { parse } from 'csv-parse';

import { formatDuration, minutesToMilliseconds } from "./Timer";

const cache = new Cache();

const CACHE_KEY = 'sdc-timer-clients';
const CACHE_TTL_MS = 12 * 60 * 60 * 1_000;
const FETCH_TIMEOUT_MS = 15_000;

/** Whatever client list is cached (of any age), without touching the network. For display names only. */
export function getCachedClients(): Client[] {
	try {
		const cachedResponse = cache.get(CACHE_KEY);
		return cachedResponse ? (JSON.parse(cachedResponse) as CacheClients).clients : [];
	} catch {
		return [];
	}
}

export async function getClients(forceRefresh: Boolean = false) {
	const cachedResponse = cache.get(CACHE_KEY);
	const cached: CacheClients | null = cachedResponse ? JSON.parse(cachedResponse) : null;
	// Caches written before latestInvoiceDate existed lack it; refetch rather than report "never invoiced".
	const cacheHasInvoiceDates = cached?.clients.every((client) => "latestInvoiceDate" in client) ?? false;
	if (cached && cacheHasInvoiceDates && !forceRefresh && Date.now() - cached.timestamp <= CACHE_TTL_MS) {
		await assignClientMinutes(cached.clients);
		return cached.clients;
	}

	await showToast({
    style: Toast.Style.Animated,
    title: "Refreshing client list",
  });

	let responseData: any[] = [];
	try {
		const preferences = getPreferenceValues<Preferences>();
		const baseUrl = `${preferences.apiDomain}/${preferences.version}`;
		const url = `${baseUrl}/clients`;
		const invoicesUrl = `${baseUrl}/invoices`;
		const headers = { Authorization: `Bearer ${preferences.accessToken}` };
		const [clientsResponse, invoicesResponse] = await Promise.all([
			fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
			fetch(invoicesUrl, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
		]);
		if (!clientsResponse.ok || !invoicesResponse.ok) {
			throw new Error(`HTTP error! status: ${clientsResponse.status}, ${invoicesResponse.status}`);
		}
		const [clientsPayload, invoicesPayload]: [unknown, unknown] = await Promise.all([
			clientsResponse.json(),
			invoicesResponse.json(),
		]);
		if (!Array.isArray(clientsPayload) || !Array.isArray(invoicesPayload)) {
			throw new Error("Unexpected client list response");
		}
		const latestInvoiceDateByClient = new Map<number, string>();
		for (const invoice of invoicesPayload) {
			if (invoice.client_id && invoice.created_at) {
				const clientId = Number(invoice.client_id);
				const currentDate = latestInvoiceDateByClient.get(clientId);
				if (!currentDate || new Date(invoice.created_at) > new Date(currentDate)) {
					latestInvoiceDateByClient.set(clientId, invoice.created_at);
				}
			}
		}
		responseData = clientsPayload.map((client) => {
			const latestInvoiceDate = latestInvoiceDateByClient.get(Number(client.id));
			const createdAt = client.created_at;
			const mostRecentActivityDate = latestInvoiceDate && (!createdAt || new Date(latestInvoiceDate) > new Date(createdAt))
				? latestInvoiceDate
				: createdAt;
			return { ...client, mostRecentActivityDate, latestInvoiceDate: latestInvoiceDate ?? null };
		});
		cache.set(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), clients: responseData }));
		await showToast({
			title: "Client list updated",
			message: `${responseData.length} clients`
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (cached) {
			// Better a stale list than no list when offline or the API is down.
			await showToast({
				style: Toast.Style.Failure,
				title: "Couldn't refresh clients; using cached list",
				message
			});
			await assignClientMinutes(cached.clients);
			return cached.clients;
		}
		await showToast({
			style: Toast.Style.Failure,
			title: "Failed to refresh client list",
			message
		});
	}
	await assignClientMinutes(responseData);
	return responseData;
}

export async function readCSV(filePath:string) {
	let rows: Array<any> = [];
	await pipeline(
    await fs.readFile(filePath, "utf8"),
    parse({
      skip_empty_lines: true,
      columns: true
    }),
    async function* (source) {
      for await (const chunk of source) {
        rows.push(chunk);
      }
    }
  )
	return rows;
}

export async function assignClientMinutes(clients:Array<Client>) {
	const preferences = getPreferenceValues<Preferences>();
	const rawRows = await readCSV(preferences.hoursFile);
	// Single pass over the hours file: total minutes and the latest entry per client.
	const totals = new Map<number, { minutes: number; lastEntry: string }>();
	for (const row of rawRows) {
		const clientID = +row['client id'];
		const entry = `${row.date} ${row.timestamp}`;
		const total = totals.get(clientID) ?? { minutes: 0, lastEntry: entry };
		total.minutes += +row.minutes;
		// "YYYY-MM-DD HH:mm:ss" sorts lexically, so don't rely on row order.
		if (entry > total.lastEntry) {
			total.lastEntry = entry;
		}
		totals.set(clientID, total);
	}
	for (const client of clients) {
		const total = totals.get(Number(client.id));
		if (total) {
			client.minutes = total.minutes;
			client.timeFormatted = formatDuration(minutesToMilliseconds(total.minutes), 'short');
			client.lastEntryDateTime = total.lastEntry;
		}
	}
	return clients;
}
