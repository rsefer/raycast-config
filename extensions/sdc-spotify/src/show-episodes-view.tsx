import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getEpisodesDetails } from "./api/episode-details";
import { getShowEpisodes } from "./api/show-episodes";
import { SimplifiedShow } from "./api/user-shows";
import { AddToQueueAction } from "./components/add-to-queue-action";
import { episodeAccessories } from "./helpers/episode-ui";
import { queueUnplayedEpisodes } from "./helpers/queue-unplayed";
import { openSpotifyUri, playSpotifyUri } from "./helpers/spotify-applescript";

const PAGE_SIZE = 20;

/** A saved show's episodes (newest first, loaded a page at a time) with Play and Add to Queue. */
export function ShowEpisodesView({ show }: { show: SimplifiedShow }) {
  const { data, isLoading, pagination, revalidate } = usePromise(
    (showId: string) =>
      async ({ page }: { page: number }) => {
        const response = await getShowEpisodes({ showId, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
        const episodes = (response.items ?? []).filter((episode) => episode?.id && episode.name);
        // Played state comes from GET /episodes/{id}, which matches the Spotify app (the list endpoint's can be off).
        const details = await getEpisodesDetails(episodes.map((episode) => episode.id));
        return {
          data: episodes.map((episode) => {
            const resume_point = details.get(episode.id)?.resume_point;
            return resume_point ? { ...episode, resume_point } : episode;
          }),
          hasMore: Boolean(response.next),
        };
      },
    [show.id],
  );

  return (
    <List
      navigationTitle={show.name}
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder={`Search ${show.name} episodes`}
    >
      {(data ?? []).map((episode) => (
        <List.Item
          key={episode.id}
          title={episode.name.trim() || "Untitled Episode"}
          icon={
            episode.images?.[0]?.url
              ? { source: episode.images[0].url }
              : show.images?.[0]?.url
                ? { source: show.images[0].url }
                : Icon.Microphone
          }
          accessories={episodeAccessories(episode)}
          actions={
            <ActionPanel>
              {episode.uri ? (
                <Action title="Play in Spotify" icon={Icon.Play} onAction={() => void playSpotifyUri(episode.uri!)} />
              ) : null}
              {episode.uri ? <AddToQueueAction uri={episode.uri} /> : null}
              <Action
                title="Queue Unplayed Episodes"
                icon={Icon.List}
                shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                onAction={() => void queueUnplayedEpisodes(show)}
              />
              {episode.uri ? (
                <Action
                  title="Open in Spotify"
                  icon={Icon.Music}
                  shortcut={{ modifiers: ["cmd"], key: "s" }}
                  onAction={() => void openSpotifyUri(episode.uri!)}
                />
              ) : null}
              {episode.external_urls?.spotify ? (
                <Action.OpenInBrowser
                  title="Open in Web Browser"
                  url={episode.external_urls.spotify}
                  shortcut={{ modifiers: ["cmd"], key: "o" }}
                />
              ) : null}
              <Action.CopyToClipboard
                title="Copy Episode Name"
                content={episode.name}
                shortcut={{ modifiers: ["cmd"], key: "c" }}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={() => void revalidate()}
              />
            </ActionPanel>
          }
        />
      ))}
      <List.EmptyView title="No episodes" description={`${show.name} has no episodes to show.`} />
    </List>
  );
}
