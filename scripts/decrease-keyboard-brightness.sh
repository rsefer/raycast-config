#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Decrease Keyboard Brightness
# @raycast.mode silent

# Optional parameters:
# @raycast.icon 🔆

# Documentation:
# @raycast.author rsefer
# @raycast.authorURL https://raycast.com/rsefer

# Raycast doesn't load your shell profile, so make sure Homebrew tools (mac-brightnessctl) are findable.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

script="$HOME/dotfiles/bin/keyboard-brightness"
if [[ ! -x "$script" ]]; then
  echo "Error: $script not found or not executable"
  exit 1
fi

# Show the helper's own message (success bar or the real error) rather than a generic failure.
if ! output=$("$script" down 2>&1); then
  echo "Error: ${output:-keyboard-brightness failed}"
  exit 1
fi

echo "$output"
