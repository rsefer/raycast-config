import { closeMainWindow } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

export function buildScriptEnsuringSpotifyIsRunning(commandsToRunAfterSpotifyIsRunning: string): string {
  return `
    tell application "Spotify"
      if not application "Spotify" is running then
        activate

        set _maxOpenWaitTimeInSeconds to 5
        set _openCounter to 1
        repeat until application "Spotify" is running
          delay 1
          set _openCounter to _openCounter + 1
          if _openCounter > _maxOpenWaitTimeInSeconds then exit repeat
        end repeat
      end if
      ${commandsToRunAfterSpotifyIsRunning}
    end tell`;
}

export async function runAppleScriptSilently(appleScript: string) {
  await closeMainWindow();
  await runAppleScript(appleScript);
}

export async function openSpotifyUri(uri: string) {
  const script = buildScriptEnsuringSpotifyIsRunning(`open location "${uri}"`);
  await runAppleScriptSilently(script);
}

export async function playSpotifyUri(uri: string) {
  const script = buildScriptEnsuringSpotifyIsRunning(`
    delay 1
    play track "${uri}"`);
  await runAppleScriptSilently(script);
}

const DEFAULT_SKIP_SECONDS = 15;

/** Parses a "seconds" preference, falling back to the default for blank, zero or negative input. */
export function parseSkipSeconds(raw: string | undefined) {
  const seconds = parseInt(raw ?? "", 10);
  return seconds > 0 ? seconds : DEFAULT_SKIP_SECONDS;
}

/** Moves the playhead by `deltaSeconds` (negative to go back), never before the start of the track. */
export async function skipPlayback(deltaSeconds: number) {
  const script = buildScriptEnsuringSpotifyIsRunning(`
    if player state is playing then
      set playPos to player position + (${Math.trunc(deltaSeconds)})
      if playPos < 0 then set playPos to 0
      set player position to playPos
    end if
  `);
  await runAppleScriptSilently(script);
}
