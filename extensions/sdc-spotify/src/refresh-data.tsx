import { LaunchType, environment, showHUD } from "@raycast/api";
import { setCacheEntry } from "./api/cache";
import { EPISODES_CACHE_KEY, SHOWS_CACHE_KEY, loadPodcastData } from "./api/podcast-data";

function isWithinActiveHours(): boolean {
  const now = new Date();
  const hour = now.getHours();
  return hour >= 7 && hour < 19; // 7am to 7pm
}

async function refreshData() {
  // Only refresh during active hours
  if (!isWithinActiveHours()) {
    return;
  }

  try {
    const { shows, savedEpisodes, recentEpisodes } = await loadPodcastData();

    await setCacheEntry(SHOWS_CACHE_KEY, shows);
    await setCacheEntry(EPISODES_CACHE_KEY, { savedEpisodes, recentEpisodes });

    if (environment.launchType === LaunchType.UserInitiated) {
      await showHUD("✓ Spotify data refreshed");
    }
  } catch (error) {
    console.error("Background refresh failed:", error);
    if (environment.launchType === LaunchType.UserInitiated) {
      await showHUD("✗ Failed to refresh Spotify data");
    }
  }
}

export default async function Command() {
  await refreshData();
}
