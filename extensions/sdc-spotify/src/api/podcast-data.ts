import { setCacheEntry } from "./cache";
import { getEpisodesDetails } from "./episode-details";
import { getShowEpisodes, SimplifiedEpisode } from "./show-episodes";
import { getAllUserEpisodes } from "./user-episodes";
import { getAllUserShows, SimplifiedShow } from "./user-shows";

export const SHOWS_CACHE_KEY = "spotify-podcasts-user-shows";
export const EPISODES_CACHE_KEY = "spotify-podcasts-recent-episodes";
// show id -> latest episode release date, so the Saved Shows list can sort and show dates instantly.
export const DATES_CACHE_KEY = "spotify-podcasts-latest-episode-dates";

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

export type PodcastData = EpisodesCache & {
  shows: SimplifiedShow[];
  latestEpisodeDates: Record<string, string>;
};

type EpisodeDetails = Awaited<ReturnType<typeof getEpisodesDetails>>;

/**
 * Fetches saved shows, saved episodes and each show's latest episodes from Spotify,
 * merging in resume points. Shared by the Recent Episodes command and the background refresh.
 *
 * Everything runs as one pipeline (the request queue in spotify-client bounds the parallelism): each
 * show's episode details are requested as soon as its episode list arrives, and saved-episode details
 * start while the shows are still loading. `previous` is the last cached result; where a request fails
 * its data is kept rather than silently dropped or replaced by a less reliable value.
 */
export async function loadPodcastData(previous?: EpisodesCache): Promise<PodcastData> {
  const previousItems = [...(previous?.savedEpisodes ?? []), ...(previous?.recentEpisodes ?? [])].filter(
    isValidEpisodeItem,
  );
  const previousResumePoints = new Map(previousItems.map((item) => [item.episode.id, item.episode.resume_point]));
  const previousRecentByShow = new Map<string, EpisodeListItem[]>();
  for (const item of (previous?.recentEpisodes ?? []).filter(isValidEpisodeItem)) {
    if (item.showUri) {
      previousRecentByShow.set(item.showUri, [...(previousRecentByShow.get(item.showUri) ?? []), item]);
    }
  }

  const withResumePoint = (item: EpisodeListItem, details: EpisodeDetails): EpisodeListItem => {
    const detail = details.get(item.episode.id);
    const resume_point = detail ? detail.resume_point : (previousResumePoints.get(item.episode.id) ?? item.episode.resume_point);
    return resume_point ? { ...item, episode: { ...item.episode, resume_point } } : item;
  };

  const savedPromise = getAllUserEpisodes().then(async ({ items }) => {
    const episodes = items.filter((episode) => episode.id && episode.name);
    const details = await getEpisodesDetails(episodes.map((episode) => episode.id));
    return { episodes, details };
  });

  const showsPromise = getAllUserShows().then(async ({ items: shows }) => {
    const perShow = await Promise.all(
      shows.map(async (show) => {
        let episodes: SimplifiedEpisode[];
        try {
          const response = await getShowEpisodes({ showId: show.id, limit: EPISODES_PER_SHOW });
          episodes = (response.items ?? []).filter((episode) => episode?.id && episode.name);
        } catch {
          // Keep what we last knew about this show rather than making its episodes vanish.
          return { items: previousRecentByShow.get(show.uri ?? "") ?? [], details: new Map() as EpisodeDetails };
        }

        const details = await getEpisodesDetails(episodes.map((episode) => episode.id));
        const items: EpisodeListItem[] = episodes.map((episode) => ({
          episode,
          showName: show.name,
          showUrl: show.external_urls?.spotify,
          showUri: show.uri,
        }));
        return { items, details };
      }),
    );
    return { shows, perShow };
  });

  const [saved, { shows, perShow }] = await Promise.all([savedPromise, showsPromise]);

  const savedIds = new Set(saved.episodes.map((episode) => episode.id));
  const savedEpisodes: EpisodeListItem[] = saved.episodes.map((episode) =>
    withResumePoint(
      {
        episode,
        showName: episode.show?.name,
        showUrl: episode.show?.external_urls?.spotify,
        showUri: episode.show?.uri,
        isSaved: true,
      },
      saved.details,
    ),
  );
  const recentEpisodes: EpisodeListItem[] = perShow.flatMap(({ items, details }) =>
    items.map((item) => withResumePoint({ ...item, isSaved: savedIds.has(item.episode.id) }, details)),
  );

  const latestEpisodeDates: Record<string, string> = {};
  shows.forEach((show, index) => {
    for (const { episode } of perShow[index].items) {
      if (episode.release_date && episode.release_date > (latestEpisodeDates[show.id] ?? "")) {
        latestEpisodeDates[show.id] = episode.release_date;
      }
    }
  });

  return { shows, savedEpisodes, recentEpisodes, latestEpisodeDates };
}

/** Stores a load's result in the caches that the Recent Episodes and Saved Shows commands read. */
export async function cachePodcastData({ shows, savedEpisodes, recentEpisodes, latestEpisodeDates }: PodcastData) {
  await Promise.all([
    setCacheEntry(SHOWS_CACHE_KEY, shows),
    setCacheEntry(EPISODES_CACHE_KEY, { savedEpisodes, recentEpisodes }),
    setCacheEntry(DATES_CACHE_KEY, latestEpisodeDates),
  ]);
}
