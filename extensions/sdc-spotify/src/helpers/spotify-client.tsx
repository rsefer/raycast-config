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

// Throws SpotifyApiError on any non-200 so callers can't mistake a failure for data
// (an Error object has no `items`, which used to read as "an empty list" and got cached).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function spotifyRequest<T = any>(path: string): Promise<T> {
	if (!path) {
		throw new Error("Path is required for spotifyRequest");
	}
	const accessToken = await getSpotifyAccessToken();
	const response = await fetch(`${apiBase}${path}`, {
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
	const response = await fetch(`${apiBase}${path}`, {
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
	throw new Error(`Spotify API request failed with status ${response.status}: ${response.statusText}`);
}
