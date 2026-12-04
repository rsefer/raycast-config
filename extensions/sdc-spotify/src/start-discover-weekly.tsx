import { getPreferenceValues } from "@raycast/api";
import { startPlaylist } from "./helpers/start-playlist";

const DISCOVER_WEEKLY_ID = "37i9dQZEVXcVtTQ6a45WtP";

export default async function StartDiscoverWeeklyCommand() {
  const preferences = getPreferenceValues<Preferences.StartDiscoverWeekly>();

  await startPlaylist(preferences.playlistId || DISCOVER_WEEKLY_ID, {
    starting: "Starting playlist...",
    started: "Playlist started",
    failed: "Failed to start playlist",
  });
}
