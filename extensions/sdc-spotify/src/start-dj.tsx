import { startPlaylist } from "./helpers/start-playlist";

const DJ_PLAYLIST_ID = "37i9dQZF1EYkqdzj48dyYq";

export default async function StartDJCommand() {
  await startPlaylist(DJ_PLAYLIST_ID, {
    starting: "Starting DJ...",
    started: "DJ playlist started",
    failed: "Failed to start DJ playlist",
  });
}
