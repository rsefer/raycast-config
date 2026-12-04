import { chunkArray } from "../helpers/chunk-array";
import { getEpisodesDetails } from "./episode-details";
import { getShowEpisodes, SimplifiedEpisode } from "./show-episodes";
import { getAllUserEpisodes } from "./user-episodes";
import { getAllUserShows, SimplifiedShow } from "./user-shows";

export const SHOWS_CACHE_KEY = "spotify-podcasts-user-shows";
export const EPISODES_CACHE_KEY = "spotify-podcasts-recent-episodes";

const SHOW_BATCH_SIZE = 5;
const EPISODES_PER_SHOW = 3;

export type EpisodeListItem = {
  episode: SimplifiedEpisode;
  showName?: string;
  showUrl?: string;
  showUri?: string;
  isSaved?: boolean;
};

export type EpisodesCache = {
  savedEpisodes: EpisodeListItem[];
  recentEpisodes: EpisodeListItem[];
};

export function isValidEpisodeItem(item: EpisodeListItem | null | undefined): item is EpisodeListItem {
  return Boolean(item?.episode && item.episode.id && item.episode.name);
}

/** Drops finished episodes older than a month, then lists unfinished first and newest first. */
export function sortEpisodeItems(items: EpisodeListItem[]): EpisodeListItem[] {
  const oneMonthAgo = new Date();
  oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);

  return [...items]
    .filter(isValidEpisodeItem)
    .filter((item) => {
      const isFullyPlayed = item.episode.resume_point?.fully_played;
      const releaseDate = item.episode.release_date ? new Date(item.episode.release_date) : null;
      const isOlderThanMonth = releaseDate ? releaseDate < oneMonthAgo : false;

      return !(isFullyPlayed && isOlderThanMonth);
    })
    .sort((a, b) => {
      const aFinished = a.episode.resume_point?.fully_played ?? false;
      const bFinished = b.episode.resume_point?.fully_played ?? false;
      if (aFinished !== bFinished) {
        return aFinished ? 1 : -1;
      }

      const aDate = a.episode.release_date ? new Date(a.episode.release_date).getTime() : 0;
      const bDate = b.episode.release_date ? new Date(b.episode.release_date).getTime() : 0;
      return bDate - aDate;
    });
}

/**
 * Fetches saved shows, saved episodes and each show's latest episodes from Spotify,
 * merging in resume points. Shared by the Recent Episodes command and the background refresh.
 */
export async function loadPodcastData(): Promise<EpisodesCache & { shows: SimplifiedShow[] }> {
  const [{ items: shows }, { items: savedEpisodes }] = await Promise.all([getAllUserShows(), getAllUserEpisodes()]);

  const cleanedSavedEpisodes = savedEpisodes.filter((episode) => episode.id && episode.name);
  const savedEpisodeItems: EpisodeListItem[] = cleanedSavedEpisodes.map((episode) => ({
    episode,
    showName: episode.show?.name,
    showUrl: episode.show?.external_urls?.spotify,
    showUri: episode.show?.uri,
    isSaved: true,
  }));
  const savedIds = new Set(cleanedSavedEpisodes.map((episode) => episode.id));

  const recentEpisodeItems: EpisodeListItem[] = [];
  for (const batch of chunkArray(shows, SHOW_BATCH_SIZE)) {
    const batchResults = await Promise.all(
      batch.map(async (show) => {
        try {
          const response = await getShowEpisodes({ showId: show.id, limit: EPISODES_PER_SHOW });
          return (response.items ?? []).map((episode) => ({ show, episode }));
        } catch {
          return [];
        }
      }),
    );

    for (const result of batchResults) {
      for (const entry of result) {
        if (entry.episode?.id && entry.episode.name) {
          recentEpisodeItems.push({
            episode: entry.episode,
            showName: entry.show.name,
            showUrl: entry.show.external_urls?.spotify,
            showUri: entry.show.uri,
            isSaved: savedIds.has(entry.episode.id),
          });
        }
      }
    }
  }

  // Fetch episode details to get resume_point data
  const episodeDetailsMap = await getEpisodesDetails([
    ...cleanedSavedEpisodes.map((episode) => episode.id),
    ...recentEpisodeItems.map((item) => item.episode.id),
  ]);

  const withResumePoint = (item: EpisodeListItem): EpisodeListItem => {
    const details = episodeDetailsMap.get(item.episode.id);
    return details ? { ...item, episode: { ...item.episode, resume_point: details.resume_point } } : item;
  };

  return {
    shows,
    savedEpisodes: savedEpisodeItems.map(withResumePoint),
    recentEpisodes: recentEpisodeItems.map(withResumePoint),
  };
}
