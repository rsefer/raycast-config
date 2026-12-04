import { Action, ActionPanel, Icon, List, Toast, showToast } from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getCacheEntry, isCacheFresh, setCacheEntry } from "./api/cache";
import { getShowEpisodes } from "./api/show-episodes";
import { getAllUserShows, SimplifiedShow } from "./api/user-shows";
import { queueUnplayedEpisodes } from "./helpers/queue-unplayed";
import { openSpotifyUri } from "./helpers/spotify-applescript";
import { ShowEpisodesView } from "./show-episodes-view";
import { chunkArray } from "./helpers/chunk-array";

type ViewState = {
  isLoading: boolean;
  shows: SimplifiedShow[];
  latestEpisodeDates: Map<string, string>;
  error?: string;
};

type LoadOptions = {
  forceRefresh?: boolean;
};

const CACHE_KEY = "spotify-podcasts-user-shows";
// show id -> latest episode release date; kept so dates show instantly and survive reloads.
const DATES_CACHE_KEY = "spotify-podcasts-latest-episode-dates";
const CACHE_TTL_MS = 5 * 60 * 1000;
const SHOW_BATCH_SIZE = 10;

export default function UserShowsCommand() {
  const [state, setState] = useState<ViewState>({ isLoading: true, shows: [], latestEpisodeDates: new Map() });

  const loadShows = useCallback(async ({ forceRefresh = false }: LoadOptions = {}) => {
    const [cachedEntry, cachedDatesEntry] = await Promise.all([
      getCacheEntry<SimplifiedShow[]>(CACHE_KEY),
      getCacheEntry<Record<string, string>>(DATES_CACHE_KEY),
    ]);
    const cachedShows: SimplifiedShow[] | null = cachedEntry ? (cachedEntry.value ?? []) : null;
    const showsAreFresh = cachedEntry ? isCacheFresh(cachedEntry, CACHE_TTL_MS) : false;
    const datesAreFresh = cachedDatesEntry ? isCacheFresh(cachedDatesEntry, CACHE_TTL_MS) : false;
    const latestEpisodeDates = new Map<string, string>(Object.entries(cachedDatesEntry?.value ?? {}));

    if (cachedShows || cachedDatesEntry) {
      setState((previous) => ({
        ...previous,
        isLoading: !(showsAreFresh && datesAreFresh),
        shows: cachedShows ?? previous.shows,
        latestEpisodeDates: new Map(latestEpisodeDates),
        error: undefined,
      }));
    }

    if (showsAreFresh && datesAreFresh && !forceRefresh) {
      return;
    }

    try {
      let shows = cachedShows ?? [];
      if (forceRefresh || !showsAreFresh) {
        const { items } = await getAllUserShows();
        shows = items;
        setState((previous) => ({ ...previous, isLoading: true, shows }));
        await setCacheEntry(CACHE_KEY, shows);
      }

      // Batch-fetch the latest episode for each show to get release dates. Cached dates
      // stay in place if a show's lookup fails, so one bad request doesn't blank a date.
      const batches = chunkArray(shows, SHOW_BATCH_SIZE);
      for (const batch of batches) {
        await Promise.all(
          batch.map(async (show) => {
            try {
              const response = await getShowEpisodes({ showId: show.id, limit: 1 });
              const latestEpisode = response.items?.[0];
              if (latestEpisode?.release_date) {
                latestEpisodeDates.set(show.id, latestEpisode.release_date);
              }
            } catch {
              // Silently skip shows that fail
            }
          }),
        );
        setState((previous) => ({ ...previous, latestEpisodeDates: new Map(latestEpisodeDates) }));
      }
      await setCacheEntry(DATES_CACHE_KEY, Object.fromEntries(latestEpisodeDates));

      setState((previous) => ({ ...previous, isLoading: false }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      setState((previous) => ({
        ...previous,
        isLoading: false,
        error: message,
        shows: cachedShows ?? previous.shows,
      }));

      await showToast({ style: Toast.Style.Failure, title: "Failed to load shows", message });
    }
  }, []);

  useEffect(() => {
    void loadShows();
  }, []);

  // Most recently updated shows first; shows without a known date keep their original order after them.
  const sortedShows = useMemo(
    () =>
      [...state.shows].sort((a, b) => {
        const aDate = state.latestEpisodeDates.get(a.id) ?? "";
        const bDate = state.latestEpisodeDates.get(b.id) ?? "";
        return aDate < bDate ? 1 : aDate > bDate ? -1 : 0;
      }),
    [state.shows, state.latestEpisodeDates],
  );

  const emptyTitle = state.error ? "Unable to load shows" : "No saved shows";
  const emptyDescription = state.error
    ? "Check your Spotify connection and try again."
    : "Save podcasts in Spotify to see them here.";

  return (
    <List isLoading={state.isLoading} searchBarPlaceholder="Search saved shows">
      {sortedShows.map((show) => {
        const latestDate = state.latestEpisodeDates.get(show.id);
        const accessories: List.Item.Accessory[] = [];
        if (latestDate) {
          accessories.push({ date: new Date(latestDate), tooltip: `Latest episode: ${latestDate}` });
        }
        if (show.total_episodes) {
          accessories.push({ text: `${show.total_episodes} eps` });
        }
        return (
          <List.Item
            key={show.id}
            title={show.name}
            subtitle={show.publisher}
            accessories={accessories.length > 0 ? accessories : undefined}
            icon={show.images?.[0]?.url ? { source: show.images[0].url } : Icon.Microphone}
            actions={
              <ActionPanel>
                <Action.Push title="View Episodes" icon={Icon.List} target={<ShowEpisodesView show={show} />} />
                <Action
                  title="Queue Unplayed Episodes"
                  icon={Icon.Plus}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                  onAction={() => void queueUnplayedEpisodes(show)}
                />
                {show.uri ? (
                  <Action
                    title="Open in Spotify"
                    icon={Icon.Music}
                    onAction={() => void openSpotifyUri(show.uri!)}
                  />
                ) : null}
                {show.external_urls?.spotify ? (
                  <Action.OpenInBrowser title="Open in Web Browser" url={show.external_urls.spotify} />
                ) : null}
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void loadShows({ forceRefresh: true })} />
                <Action.CopyToClipboard title="Copy Show Name" content={show.name} />
              </ActionPanel>
            }
          />
        );
      })}
      <List.EmptyView
        title={emptyTitle}
        description={emptyDescription}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void loadShows({ forceRefresh: true })} />
          </ActionPanel>
        }
      />
    </List>
  );
}
