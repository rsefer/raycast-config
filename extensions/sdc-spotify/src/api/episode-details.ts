import { spotifyRequest } from "../helpers/spotify-client";
import { SimplifiedEpisode } from "./show-episodes";

type EpisodeDetail = SimplifiedEpisode & {
  resume_point?: { fully_played?: boolean; resume_position_ms?: number };
};

// Requests currently in flight, so two parts of one load that want the same episode share one request.
// Entries are dropped as soon as they settle, so nothing here is ever stale.
const inFlight = new Map<string, Promise<EpisodeDetail | null>>();

function fetchEpisodeDetail(episodeId: string): Promise<EpisodeDetail | null> {
  const existing = inFlight.get(episodeId);
  if (existing) {
    return existing;
  }

  const request = spotifyRequest<EpisodeDetail>(`episodes/${encodeURIComponent(episodeId)}`)
    // Resume points are a nice-to-have; one bad episode shouldn't fail the whole list.
    .catch(() => null)
    .finally(() => inFlight.delete(episodeId));
  inFlight.set(episodeId, request);
  return request;
}

/**
 * Looks up episodes one by one (Spotify removed the batch endpoint). Concurrency is bounded by the
 * request queue in spotify-client, so all ids can be requested at once.
 */
export async function getEpisodesDetails(episodeIds: string[]): Promise<Map<string, EpisodeDetail>> {
  const uniqueIds = [...new Set(episodeIds)];
  const episodes = await Promise.all(uniqueIds.map(fetchEpisodeDetail));
  const results = new Map<string, EpisodeDetail>();

  for (const episode of episodes) {
    if (episode?.id) {
      results.set(episode.id, episode);
    }
  }

  return results;
}
