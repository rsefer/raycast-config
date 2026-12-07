import { fetchAllPages } from "../helpers/paginate";
import { spotifyRequest } from "../helpers/spotify-client";
import { SimplifiedShow } from "./user-shows";

const DEFAULT_LIMIT = 50;

type EpisodeShow = Pick<SimplifiedShow, "id" | "name" | "external_urls" | "images" | "uri">;

export type SimplifiedEpisode = {
  id: string;
  name: string;
  description?: string;
  html_description?: string;
  release_date?: string;
  duration_ms?: number;
  explicit?: boolean;
  resume_point?: { fully_played?: boolean; resume_position_ms?: number };
  images?: { url: string; height?: number; width?: number }[];
  external_urls?: { spotify?: string };
  uri?: string;
  type?: "episode";
  show?: EpisodeShow;
};

type SavedEpisodeItem = {
  added_at?: string;
  episode?: SimplifiedEpisode | null;
};

type SavedEpisodesResponse = {
  href?: string;
  items?: SavedEpisodeItem[];
  limit?: number;
  next?: string | null;
  offset?: number;
  previous?: string | null;
  total?: number;
};

type GetUserEpisodesOptions = {
  limit?: number;
  offset?: number;
  market?: string;
};

type GetAllUserEpisodesOptions = {
  limit?: number;
  market?: string;
};

type SavedEpisodesPage = Omit<SavedEpisodesResponse, "items"> & { items: SimplifiedEpisode[] };

type FetchPageOptions = {
  limit?: number;
  offset?: number;
  market?: string;
};

async function fetchEpisodesPage({
  limit = DEFAULT_LIMIT,
  offset = 0,
  market,
}: FetchPageOptions = {}): Promise<SavedEpisodesPage> {
  const params = new URLSearchParams();
  params.set("limit", String(limit));
  if (offset > 0) {
    params.set("offset", String(offset));
  }
  if (market) {
    params.set("market", market);
  }

  const data = (await spotifyRequest(`me/episodes?${params.toString()}`)) as SavedEpisodesResponse;

  // Normalize to just the episode objects, since the endpoint returns saved episode items.
  const episodes = (data.items ?? [])
    .map((item) => item.episode ?? null)
    .filter((episode): episode is SimplifiedEpisode => Boolean(episode && episode.id && episode.name));

  return {
    ...data,
    items: episodes,
  } as SavedEpisodesPage;
}

export async function getUserEpisodes({ limit = DEFAULT_LIMIT, offset = 0, market }: GetUserEpisodesOptions = {}) {
  return fetchEpisodesPage({ limit, offset, market });
}

export async function getAllUserEpisodes({ limit = DEFAULT_LIMIT, market }: GetAllUserEpisodesOptions = {}) {
  return fetchAllPages((offset) => fetchEpisodesPage({ limit, offset, market }), limit);
}
