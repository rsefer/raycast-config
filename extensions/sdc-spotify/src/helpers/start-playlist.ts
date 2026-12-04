import { Toast, showToast } from "@raycast/api";
import { playSpotifyUri } from "./spotify-applescript";

/** Plays a playlist in Spotify with progress/success/failure toasts, surfacing the real error. */
export async function startPlaylist(playlistId: string, labels: { starting: string; started: string; failed: string }) {
  try {
    await showToast({ style: Toast.Style.Animated, title: labels.starting });
    await playSpotifyUri(`spotify:playlist:${playlistId}`);
    await showToast({ style: Toast.Style.Success, title: labels.started });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(labels.failed, error);
    await showToast({ style: Toast.Style.Failure, title: labels.failed, message });
  }
}
