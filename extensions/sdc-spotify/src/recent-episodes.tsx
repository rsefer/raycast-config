import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getCacheEntry, isCacheFresh, setCacheEntry } from "./api/cache";
import { addToQueue } from "./api/queue";
import {
  EPISODES_CACHE_KEY as CACHE_KEY,
  EpisodeListItem,
  EpisodesCache,
  isValidEpisodeItem,
  loadPodcastData,
  sortEpisodeItems,
} from "./api/podcast-data";
import { openSpotifyUri, playSpotifyUri } from "./helpers/spotify-applescript";

type ViewState = {
  isLoading: boolean;
  savedEpisodes: EpisodeListItem[];
  recentEpisodes: EpisodeListItem[];
  error?: string;
};

const filters = {
  all: "All",
  subscribed: "Subscribed Episodes",
  saved: "Saved Episodes",
} as const;

type FilterValue = keyof typeof filters;

const CACHE_TTL_MS = 5 * 60 * 1000;

export default function RecentEpisodesCommand() {
  const [state, setState] = useState<ViewState>({
    isLoading: true,
    savedEpisodes: [],
    recentEpisodes: [],
  });
  const [searchFilter, setSearchFilter] = useState<FilterValue>("all");

  const loadEpisodes = useCallback(async (forceRefresh = false) => {
    let cachedValue: EpisodesCache | null = null;
    const cachedEntry = await getCacheEntry<EpisodesCache>(CACHE_KEY);
    const cacheIsFresh = cachedEntry ? isCacheFresh(cachedEntry, CACHE_TTL_MS) : false;

    if (cachedEntry) {
      cachedValue = cachedEntry.value ?? { savedEpisodes: [], recentEpisodes: [] };
      const cachedSavedEpisodes = (cachedValue.savedEpisodes ?? []).filter(isValidEpisodeItem);
      const cachedRecentEpisodes = (cachedValue.recentEpisodes ?? []).filter(isValidEpisodeItem);
      setState((previous) => ({
        ...previous,
        isLoading: !cacheIsFresh,
        savedEpisodes: cachedSavedEpisodes,
        recentEpisodes: cachedRecentEpisodes,
        error: undefined,
      }));
    }

    if (cacheIsFresh && !forceRefresh) {
      return;
    }

    setState((previous) => ({ ...previous, isLoading: true }));

    try {
      const { savedEpisodes, recentEpisodes } = await loadPodcastData();

      setState({ isLoading: false, savedEpisodes, recentEpisodes });
      await setCacheEntry(CACHE_KEY, { savedEpisodes, recentEpisodes });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      setState((previous) => ({
        ...previous,
        isLoading: false,
        error: message,
        savedEpisodes: cachedValue?.savedEpisodes ?? previous.savedEpisodes,
        recentEpisodes: cachedValue?.recentEpisodes ?? previous.recentEpisodes,
      }));

      await showToast({ style: Toast.Style.Failure, title: "Failed to load episodes", message });
    }
  }, []);

  useEffect(() => {
    void loadEpisodes();
  }, []);

  const sortedSavedEpisodes = useMemo(() => sortEpisodeItems(state.savedEpisodes), [state.savedEpisodes]);
  const sortedRecentEpisodes = useMemo(() => sortEpisodeItems(state.recentEpisodes), [state.recentEpisodes]);

  const emptyTitle = state.error ? "Unable to load episodes" : "No recent episodes";
  const emptyDescription = state.error
    ? "Check your Spotify connection and try again."
    : "Save shows in Spotify to see their latest episodes.";

  const renderEpisodeItem = ({ episode, showName, showUrl, showUri, isSaved }: EpisodeListItem) => {
    const title = episode.name?.trim() || "Untitled Episode";

    const accessories: List.Item.Accessory[] = [];

    // Add release date first with calendar icon
    if (episode.release_date) {
      accessories.push({
        date: new Date(episode.release_date),
        tooltip: `Released ${episode.release_date}`
      });
    }

    // Add duration or remaining time
    if (!episode.resume_point?.fully_played && episode.duration_ms) {
      accessories.push({ text: formatEpisodeTime(episode.duration_ms) });
    }

    if (episode.resume_point) {
      if (episode.resume_point.fully_played) {
        accessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Played" });
      } else if ((episode.resume_point.resume_position_ms ?? 0) > 0) {
        if (episode.duration_ms && accessories.length > 1) {
          const remaining = Math.max(0, episode.duration_ms - (episode.resume_point.resume_position_ms || 0));
          accessories[1] = { text: `${formatEpisodeTime(remaining)} remaining` };
        }
        accessories.push({ icon: { source: Icon.CircleProgress50, tintColor: Color.Blue }, tooltip: "In-progress" });
      }
    }

    return (
      <List.Item
        key={episode.id}
        title={title}
        subtitle={showName}
        icon={episode.images?.[0]?.url ? { source: episode.images[0].url } : Icon.Microphone}
        accessories={accessories}
        actions={
          <ActionPanel>
            {episode.uri ? (
              <Action
                title="Play in Spotify"
                icon={Icon.Play}
                onAction={() => void playSpotifyUri(episode.uri!)}
              />
            ) : null}
            {episode.uri ? (
              <Action
                title="Add to Queue"
                icon={Icon.Plus}
                shortcut={{ modifiers: ["cmd"], key: "." }}
                onAction={async () => {
                  try {
                    await addToQueue(episode.uri!);
                    await showToast({ style: Toast.Style.Success, title: "Added to queue" });
                  } catch {
                    await showToast({ style: Toast.Style.Failure, title: "Failed to add to queue", message: "Make sure Spotify is playing on a device" });
                  }
                }}
              />
            ) : null}
						{episode.uri ? (
							<Action
								title="Open in Spotify"
								icon={Icon.Music}
								onAction={() => void openSpotifyUri(episode.uri!)}
								shortcut={{ modifiers: ["cmd"], key: "s" }}
							/>
						) : null}
            {showUri ? (
              <Action
                title="Open Show in Spotify"
                icon={Icon.Microphone}
                shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
                onAction={() => void openSpotifyUri(showUri)}
              />
            ) : null}
            {episode.external_urls?.spotify ? (
              <Action.OpenInBrowser
								title="Open in Web Browser"
								url={episode.external_urls.spotify}
								shortcut={{ modifiers: ["cmd"], key: "o" }}
							/>
            ) : null}
            {showUrl ? (
              <Action.OpenInBrowser
								title="Open Show in Web Browser"
								url={showUrl}
							/>
            ) : null}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
							shortcut={{ modifiers: ["cmd"], key: "r" }}
              onAction={() => void loadEpisodes(true)}
            />
            <Action.CopyToClipboard
							title="Copy Episode Name"
							content={title}
							shortcut={{ modifiers: ["cmd"], key: "c" }}
						/>
          </ActionPanel>
        }
      />
    );
  };

  // In the combined view, a saved episode already appears under "Saved Episodes",
  // so don't list it a second time under its show.
  const visibleRecentEpisodes =
    searchFilter === "all" ? sortedRecentEpisodes.filter((item) => !item.isSaved) : sortedRecentEpisodes;
  const showSavedSection = (searchFilter === "all" || searchFilter === "saved") && sortedSavedEpisodes.length > 0;
  const showRecentSection =
    (searchFilter === "all" || searchFilter === "subscribed") && visibleRecentEpisodes.length > 0;
  const showEmptyView = !state.isLoading && !showSavedSection && !showRecentSection;

  return (
    <List
      isLoading={state.isLoading}
      searchBarPlaceholder="Search recent episodes"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter episodes"
          value={searchFilter}
          onChange={(newValue) => setSearchFilter(newValue as FilterValue)}
        >
          {Object.entries(filters).map(([value, label]) => (
            <List.Dropdown.Item key={value} title={label} value={value} />
          ))}
        </List.Dropdown>
      }
    >
			{showSavedSection ? (
				<List.Section title="Saved Episodes">
					{sortedSavedEpisodes.map((item) => renderEpisodeItem(item))}
				</List.Section>
			) : null}
      {showRecentSection ? (
        <List.Section title="Subscribed Episodes">
          {visibleRecentEpisodes.map((item) => renderEpisodeItem(item))}
        </List.Section>
      ) : null}
      {showEmptyView ? (
        <List.EmptyView
          title={emptyTitle}
          description={emptyDescription}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void loadEpisodes(true)} />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}

function formatEpisodeTime(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  return `${hours ? `${hours}h` : ""}${minutes}m`;
}
