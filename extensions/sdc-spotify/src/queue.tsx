import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { QueueItem, getQueue, skipToQueueIndex } from "./api/queue";
import { describeQueueError } from "./components/add-to-queue-action";
import { openSpotifyUri } from "./helpers/spotify-applescript";

const REFRESH_MS = 10_000;
// Spotify takes a moment to reflect a skip in the queue.
const SETTLE_MS = 600;

function formatDuration(milliseconds?: number): string | undefined {
  if (!milliseconds) {
    return undefined;
  }
  const totalMinutes = Math.round(milliseconds / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  return hours ? `${hours}h${totalMinutes % 60}m` : `${Math.max(1, totalMinutes)}m`;
}

function itemIcon(item: QueueItem) {
  return item.image ? { source: item.image } : item.type === "episode" ? Icon.Microphone : Icon.Music;
}

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(getQueue);

  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  const skipTo = async (index: number) => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: index === 0 ? "Skipping to next" : `Skipping ${index + 1} items`,
    });
    try {
      await skipToQueueIndex(index, (done, total) => {
        if (total > 1) {
          toast.title = `Skipping ${done} of ${total}`;
        }
      });
      toast.style = Toast.Style.Success;
      toast.title = "Skipped";
    } catch (skipError) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't skip";
      toast.message = describeQueueError(skipError);
    }
    setTimeout(revalidate, SETTLE_MS);
  };

  const common = (item: QueueItem) => (
    <ActionPanel.Section>
      <Action title="Open in Spotify" icon={Icon.Window} shortcut={{ modifiers: ["cmd"], key: "o" }} onAction={() => openSpotifyUri(item.uri)} />
      {item.url && <Action.CopyToClipboard title="Copy Link" content={item.url} shortcut={{ modifiers: ["cmd"], key: "c" }} />}
      <Action title="Refresh" icon={Icon.RotateClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={revalidate} />
    </ActionPanel.Section>
  );

  const failure = error ? describeQueueError(error) : undefined;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search the queue">
      {data?.nowPlaying && (
        <List.Section title="Now Playing">
          <List.Item
            title={data.nowPlaying.title}
            subtitle={data.nowPlaying.subtitle}
            icon={itemIcon(data.nowPlaying)}
            accessories={[{ icon: { source: Icon.SpeakerOn, tintColor: Color.Green }, tooltip: "Playing" }]}
            actions={
              <ActionPanel>
                <Action title="Skip to Next" icon={Icon.Forward} onAction={() => skipTo(0)} />
                {common(data.nowPlaying)}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {data && data.upNext.length > 0 && (
        <List.Section title="Up Next" subtitle={`${data.upNext.length}`}>
          {data.upNext.map((item, index) => (
            <List.Item
              key={`${item.uri}-${index}`}
              title={item.title}
              subtitle={item.subtitle}
              icon={itemIcon(item)}
              accessories={[{ text: formatDuration(item.durationMs) }]}
              actions={
                <ActionPanel>
                  <Action
                    title={index === 0 ? "Skip to Next" : `Skip Ahead to Here (${index + 1} Skips)`}
                    icon={Icon.Forward}
                    onAction={() => skipTo(index)}
                  />
                  {common(item)}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.EmptyView
        icon={failure ? Icon.Warning : Icon.Music}
        title={failure ? "Couldn't load the queue" : "Nothing playing"}
        description={failure ?? "Start playback in Spotify and the queue will show up here."}
      />
    </List>
  );
}
