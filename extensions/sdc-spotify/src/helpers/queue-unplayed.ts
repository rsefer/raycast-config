import { Alert, Toast, confirmAlert, showToast } from "@raycast/api";
import { getEpisodesDetails } from "../api/episode-details";
import { addToQueue } from "../api/queue";
import { getShowEpisodes } from "../api/show-episodes";
import { describeQueueError } from "../components/add-to-queue-action";

// Only the newest episodes are considered, and only the newest few unplayed ones are queued, so a
// long back catalogue can't flood the queue with hundreds of episodes.
const LOOKBACK_EPISODES = 50;
const MAX_QUEUED = 20;

/** Adds a show's unplayed (not fully played) episodes to the queue, oldest first, after confirming. */
export async function queueUnplayedEpisodes(show: { id: string; name: string }) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking for unplayed episodes…", message: show.name });

  try {
    const page = await getShowEpisodes({ showId: show.id, limit: LOOKBACK_EPISODES });
    const episodes = (page.items ?? []).filter((episode) => episode?.id && episode.uri);
    // The list endpoint's resume_point is reported as unreliable; GET /episodes/{id} matches the app.
    const details = await getEpisodesDetails(episodes.map((episode) => episode.id));
    const unplayed = episodes.filter((episode) => !(details.get(episode.id)?.resume_point ?? episode.resume_point)?.fully_played);

    if (unplayed.length === 0) {
      toast.style = Toast.Style.Success;
      toast.title = "No unplayed episodes";
      toast.message = show.name;
      return;
    }

    // The API lists newest first: keep the newest MAX_QUEUED, then queue them oldest to newest.
    const chosen = unplayed.slice(0, MAX_QUEUED).reverse();
    await toast.hide();
    const capNote = unplayed.length > chosen.length ? ` (the ${chosen.length} most recent of ${unplayed.length} unplayed)` : "";
    const confirmed = await confirmAlert({
      title: `Queue ${chosen.length} unplayed episode${chosen.length === 1 ? "" : "s"}?`,
      message: `${show.name}, oldest first${capNote}.`,
      primaryAction: { title: `Queue ${chosen.length}` },
      dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
    });
    if (!confirmed) {
      return;
    }

    // One at a time: the queue keeps the order requests arrive in.
    const progress = await showToast({ style: Toast.Style.Animated, title: "Adding to queue…", message: show.name });
    let added = 0;
    try {
      for (const episode of chosen) {
        await addToQueue(episode.uri!);
        added++;
        progress.message = `${added} of ${chosen.length}`;
      }
    } catch (error) {
      progress.style = Toast.Style.Failure;
      progress.title = `Queued ${added} of ${chosen.length}`;
      progress.message = describeQueueError(error);
      return;
    }
    progress.style = Toast.Style.Success;
    progress.title = `Queued ${added} episode${added === 1 ? "" : "s"}`;
    progress.message = show.name;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't check for unplayed episodes";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
