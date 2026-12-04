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

const MAX_RATE_LIMIT_RETRIES = 2;
// Don't hang the UI on a long ban; surface the 429 instead.
const MAX_RETRY_WAIT_MS = 10_000;

// fetch() that waits out HTTP 429 using Retry-After (seconds) and tries again.
async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
	for (let attempt = 0; ; attempt++) {
		const response = await fetch(url, init);
		if (response.status !== 429 || attempt >= MAX_RATE_LIMIT_RETRIES) {
			return response;
		}
		const retryAfterSeconds = Number(response.headers.get("Retry-After"));
		const waitMs = (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : 1) * 1000;
		if (waitMs > MAX_RETRY_WAIT_MS) {
			return response;
		}
		await new Promise((resolve) => setTimeout(resolve, waitMs));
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
