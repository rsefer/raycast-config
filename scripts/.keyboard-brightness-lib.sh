# Shared by increase-/decrease-keyboard-brightness.sh. Not a Raycast command (no headers, dot-prefixed).
# Usage: source this file, then call: keyboard_brightness up|down

keyboard_brightness() {
  # Raycast doesn't load your shell profile, so make sure Homebrew tools (mac-brightnessctl) are findable.
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

  local script="$HOME/dotfiles/bin/keyboard-brightness"
  if [[ ! -x "$script" ]]; then
    echo "Error: $script not found or not executable"
    return 1
  fi

  # Show the helper's own message (success bar or the real error) rather than a generic failure.
  local output
  if ! output=$("$script" "$1" 2>&1); then
    echo "Error: ${output:-keyboard-brightness failed}"
    return 1
  fi

  echo "$output"
}
