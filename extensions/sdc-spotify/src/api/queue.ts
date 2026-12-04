import { spotifyPost, spotifyRequest } from "../helpers/spotify-client";

export async function addToQueue(uri: string) {
  await spotifyPost(`me/player/queue?uri=${encodeURIComponent(uri)}`);
}

type QueueApiItem = {
  uri?: string;
  name?: string;
  type?: string;
  duration_ms?: number;
  external_urls?: { spotify?: string };
  artists?: { name: string }[];
  album?: { name?: string; images?: { url: string }[] };
  show?: { name?: string; publisher?: string; images?: { url: string }[] };
  images?: { url: string }[];
};

type QueueResponse = {
  currently_playing?: QueueApiItem | null;
  queue?: QueueApiItem[];
};

export type QueueItem = {
  uri: string;
  title: string;
  /** Artists for a track, the show for an episode. */
  subtitle: string;
  image?: string;
  durationMs?: number;
  type: "track" | "episode";
  url?: string;
};

export type PlayerQueue = {
  nowPlaying: QueueItem | null;
  upNext: QueueItem[];
};

/** Flattens a track or episode from the queue endpoint; null for anything that can't be shown (ads, empty slots). */
export function toQueueItem(item: QueueApiItem | null | undefined): QueueItem | null {
  if (!item || !item.uri || !item.name) {
    return null;
  }
  const isEpisode = item.type === "episode";
  const images = isEpisode ? (item.images ?? item.show?.images) : (item.album?.images ?? item.images);
  const subtitle = isEpisode ? (item.show?.name ?? "") : (item.artists ?? []).map((artist) => artist.name).join(", ");
  return {
    uri: item.uri,
    title: item.name,
    subtitle,
    // Images come largest first; the middle size is plenty for a list icon.
    image: images?.[Math.min(1, images.length - 1)]?.url,
    durationMs: item.duration_ms,
    type: isEpisode ? "episode" : "track",
    url: item.external_urls?.spotify,
  };
}

/** What's playing now and what's coming up. Spotify only shows the next ~20 items. */
export async function getQueue(): Promise<PlayerQueue> {
  const response = await spotifyRequest<QueueResponse>("me/player/queue");
  return {
    nowPlaying: toQueueItem(response.currently_playing),
    upNext: (response.queue ?? []).map(toQueueItem).filter((item): item is QueueItem => item !== null),
  };
}

const SKIP_GAP_MS = 250;

/**
 * Spotify has no endpoint to remove or reorder queue items, so the way to reach an item is to skip forward
 * through everything before it. `index` is the position in `upNext` (0 is the very next item), so it takes
 * index + 1 skips.
 */
export async function skipToQueueIndex(index: number, onSkip?: (done: number, total: number) => void) {
  const total = index + 1;
  for (let done = 0; done < total; done++) {
    await spotifyPost("me/player/next");
    onSkip?.(done + 1, total);
    if (done < total - 1) {
      await new Promise((resolve) => setTimeout(resolve, SKIP_GAP_MS));
    }
  }
}
