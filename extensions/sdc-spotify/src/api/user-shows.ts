import { apiBase, spotifyRequest, SpotifyApiError } from "../helpers/spotify-client";
import { getCacheEntry, setCacheEntry } from "./cache";

const DEFAULT_LIMIT = 50;

export type SimplifiedShow = {
	id: string;
	name: string;
	description?: string;
	html_description?: string;
	total_episodes?: number;
	explicit?: boolean;
	media_type?: string;
	is_externally_hosted?: boolean;
	languages?: string[];
	images?: { url: string; height?: number; width?: number }[];
	external_urls?: { spotify?: string };
	uri?: string;
	type?: "show";
	publisher?: string;
};

type SavedShowItem = {
	added_at?: string;
	show: SimplifiedShow;
};

type SavedShowsResponse = {
	href?: string;
	items?: SavedShowItem[];
	limit?: number;
	next?: string | null;
	offset?: number;
	previous?: string | null;
	total?: number;
};

type GetUserShowsOptions = {
	limit?: number;
	offset?: number;
	market?: string;
};

type GetAllUserShowsOptions = {
	limit?: number;
	market?: string;
};

type SavedShowsPage = Omit<SavedShowsResponse, "items"> & { items: SimplifiedShow[] };

type FetchPageOptions = {
	limit?: number;
	offset?: number;
	market?: string;
	url?: string;
};

function chunkArray<T>(items: T[], size: number) {
	const chunks: T[][] = [];

	for (let index = 0; index < items.length; index += size) {
		chunks.push(items.slice(index, index + size));
	}

	return chunks;
}

// Whether an ID is an audiobook never changes, so remember each answer permanently
// instead of re-probing every saved show on every (15-minute) refresh.
const AUDIOBOOK_PROBE_CACHE_KEY = "spotify-audiobook-probe";
type AudiobookProbeCache = Record<string, boolean>;

async function getAudiobookIds(ids: string[]) {
	const known = (await getCacheEntry<AudiobookProbeCache>(AUDIOBOOK_PROBE_CACHE_KEY))?.value ?? {};
	const unknownIds = ids.filter((id) => !(id in known));
	const chunks = chunkArray(unknownIds, DEFAULT_LIMIT);

	for (const chunk of chunks) {
		const promises = chunk.map(async (audiobookId) => {
			try {
				await spotifyRequest<{ id: string }>(`audiobooks/${encodeURIComponent(audiobookId)}`);
				return [audiobookId, true] as const;
			} catch (error) {
				// A 404 means "not an audiobook" (it's a podcast). Anything else is a real failure.
				if (error instanceof SpotifyApiError && error.status === 404) {
					return [audiobookId, false] as const;
				}
				throw error;
			}
		});

		const results = await Promise.all(promises);
		for (const [id, isAudiobook] of results) {
			known[id] = isAudiobook;
		}
		// Save per chunk so a later failure doesn't throw away what we've learned.
		await setCacheEntry(AUDIOBOOK_PROBE_CACHE_KEY, known);
	}

	return new Set(ids.filter((id) => known[id]));
}

async function excludeAudiobooks(shows: SimplifiedShow[]) {
	if (shows.length === 0) {
		return shows;
	}

	const ids = [...new Set(shows.map((show) => show.id))];
	const audiobookIds = await getAudiobookIds(ids);

	return shows.filter((show) => !audiobookIds.has(show.id));
}

async function fetchShowsPage(
	{ limit = DEFAULT_LIMIT, offset = 0, market, url }: FetchPageOptions = {},
): Promise<SavedShowsPage> {
	let requestUrl = url;

	if (requestUrl) {
		if (requestUrl.startsWith(apiBase)) {
			requestUrl = requestUrl.replace(apiBase, "");
		}
	} else {
		const params = new URLSearchParams();
		params.set("limit", String(limit));
		if (offset > 0) {
			params.set("offset", String(offset));
		}
		if (market) {
			params.set("market", market);
		}

		const query = params.toString();
		requestUrl = `me/shows${query ? `?${query}` : ""}`;
	}

	const response = await spotifyRequest(requestUrl);

	const data = response as SavedShowsResponse;

	// Normalize to just the show objects, since the endpoint returns saved show items.
	const shows = (data.items ?? []).map((item) => item.show);

	return {
		...data,
		items: shows,
	} as SavedShowsPage;
}

export async function getUserShows({ limit = 50, offset = 0, market }: GetUserShowsOptions = {}) {
	const page = await fetchShowsPage({ limit, offset, market });
	const items = await excludeAudiobooks(page.items);

	return {
		...page,
		items,
	};
}

export async function getAllUserShows({ limit = DEFAULT_LIMIT, market }: GetAllUserShowsOptions = {}) {
	let page = await fetchShowsPage({ limit, offset: 0, market });
	const items = [...page.items];
	let nextUrl = page.next ?? null;

	while (nextUrl) {
		page = await fetchShowsPage({ url: nextUrl });
		if (page.items.length > 0) {
			items.push(...page.items);
		}
		nextUrl = page.next ?? null;
	}

	const filteredItems = await excludeAudiobooks(items);

	return {
		items: filteredItems,
		total: filteredItems.length,
	};
}
