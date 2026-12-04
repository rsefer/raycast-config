import { Color, Icon, List } from "@raycast/api";
import { SimplifiedEpisode } from "../api/show-episodes";

function formatEpisodeTime(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  return `${hours ? `${hours}h` : ""}${minutes}m`;
}

/** Release date, duration or time remaining, and played / in-progress markers for an episode row. */
export function episodeAccessories(episode: SimplifiedEpisode): List.Item.Accessory[] {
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

  return accessories;
}
