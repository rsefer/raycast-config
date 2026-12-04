import { getPreferenceValues } from "@raycast/api";
import { parseSkipSeconds, skipPlayback } from "./helpers/spotify-applescript";

export default async () => {
  const preferences = getPreferenceValues<Preferences.SkipForward>();
  await skipPlayback(parseSkipSeconds(preferences.skipForwardSeconds));
};
