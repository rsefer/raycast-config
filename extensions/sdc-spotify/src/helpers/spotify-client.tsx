import { getSpotifyAccessToken } from "../api/oauth";

export const apiBase = "https://api.spotify.com/v1/";

export class SpotifyApiError extends Error {
	status: number;

	constructor(status: number, statusText: string) {
		super(`Spotify API request failed with status ${status}: ${statusText}`);
		this.name = "SpotifyApiError";
		this.status = status;
	}
}

const MAX_RETRIES = 2;
// Don't hang the UI on a long ban; surface the 429 instead.
const MAX_RETRY_WAIT_MS = 10_000;
// Enough parallelism to load a whole library in a couple of seconds without tripping Spotify's rate limit.
const MAX_CONCURRENT_REQUESTS = 12;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Every request goes through this queue, so callers can fire as many as they like with Promise.all
// and there are never more than MAX_CONCURRENT_REQUESTS in flight (no per-batch waiting on the slowest one).
let activeRequests = 0;
const waitingRequests: (() => void)[] = [];

async function acquireSlot() {
	if (activeRequests < MAX_CONCURRENT_REQUESTS) {
		activeRequests++;
		return;
	}
	// The releasing request hands its slot straight to us, so the count stays the same.
	await new Promise<void>((resolve) => waitingRequests.push(resolve));
}

function releaseSlot() {
	const next = waitingRequests.shift();
	if (next) {
		next();
	} else {
		activeRequests--;
	}
}

// When one request is rate limited, hold back all the others until the ban lifts instead of
// letting each of them run into the same 429.
let blockedUntil = 0;

// fetch() that waits out HTTP 429 using Retry-After (seconds), and retries transient 5xx / network failures.
async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
	await acquireSlot();
	try {
		for (let attempt = 0; ; attempt++) {
			const gateWait = blockedUntil - Date.now();
			if (gateWait > 0) {
				await sleep(gateWait);
			}

			let response: Response;
			try {
				response = await fetch(url, init);
			} catch (error) {
				if (attempt >= MAX_RETRIES) {
					throw error;
				}
				await sleep(500 * (attempt + 1));
				continue;
			}

			if (response.status === 429 && attempt < MAX_RETRIES) {
				const retryAfterSeconds = Number(response.headers.get("Retry-After"));
				const waitMs = (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : 1) * 1000;
				if (waitMs > MAX_RETRY_WAIT_MS) {
					return response;
				}
				blockedUntil = Math.max(blockedUntil, Date.now() + waitMs);
				continue;
			}

			if ([502, 503, 504].includes(response.status) && attempt < MAX_RETRIES) {
				await sleep(500 * (attempt + 1));
				continue;
			}

			return response;
		}
	} finally {
		releaseSlot();
	}
}

// Throws SpotifyApiError on any non-200 so callers can't mistake a failure for data
// (an Error object has no `items`, which used to read as "an empty list" and got cached).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function spotifyRequest<T = any>(path: string): Promise<T> {
	if (!path) {
		throw new Error("Path is required for spotifyRequest");
	}
	const accessToken = await getSpotifyAccessToken();
	const response = await fetchWithRetry(`${apiBase}${path}`, {
		headers: {
			Authorization: `Bearer ${accessToken}`,
		}
	});
	if (response.status !== 200) {
		throw new SpotifyApiError(response.status, response.statusText);
	}
	return (await response.json()) as T;
}

export async function spotifyPost(path: string, body?: Record<string, unknown>) {
	const accessToken = await getSpotifyAccessToken();
	const response = await fetchWithRetry(`${apiBase}${path}`, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
		},
		body: body ? JSON.stringify(body) : undefined,
	});
	if (response.status === 204 || response.status === 200) {
		return;
	}
	throw new SpotifyApiError(response.status, response.statusText);
}
