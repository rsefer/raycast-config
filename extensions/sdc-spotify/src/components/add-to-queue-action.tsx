import { Action, Icon, Keyboard, Toast, showToast } from "@raycast/api";
import { addToQueue } from "../api/queue";
import { SpotifyApiError } from "../helpers/spotify-client";

// Cmd+A isn't used elsewhere in this extension or among Raycast's Keyboard.Shortcut.Common shortcuts.
export const ADD_TO_QUEUE_SHORTCUT: Keyboard.Shortcut = { modifiers: ["cmd"], key: "a" };

/** Why a queue request failed, in terms of what the user can do about it. */
export function describeQueueError(error: unknown): string {
  if (error instanceof SpotifyApiError) {
    if (error.status === 404) {
      return "No active Spotify device. Start playback somewhere first.";
    }
    if (error.status === 403) {
      return "Spotify Premium is required to add to the queue.";
    }
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * "Add to Queue" for anything the queue API accepts. Spotify only takes track and episode URIs, so
 * render this for those and not for albums, playlists, artists or shows.
 */
export function AddToQueueAction(props: { uri: string; title?: string }) {
  return (
    <Action
      title={props.title ?? "Add to Queue"}
      icon={Icon.Plus}
      shortcut={ADD_TO_QUEUE_SHORTCUT}
      onAction={async () => {
        try {
          await addToQueue(props.uri);
          await showToast({ style: Toast.Style.Success, title: "Added to queue" });
        } catch (error) {
          await showToast({ style: Toast.Style.Failure, title: "Failed to add to queue", message: describeQueueError(error) });
        }
      }}
    />
  );
}
