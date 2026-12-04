#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title macOS Timer
# @raycast.mode compact

# Optional parameters:
# @raycast.icon ⏱️
# @raycast.argument1 { "type": "text", "placeholder": "Minutes" }

# Documentation:
# @raycast.author rsefer
# @raycast.authorURL https://raycast.com/rsefer

set -o pipefail

minutes=${1:-}
if [[ ! "$minutes" =~ ^([0-9]+([.][0-9]+)?|[.][0-9]+)$ || ! "$minutes" =~ [1-9] ]]; then
  echo "Error: enter a positive number of minutes."
  exit 1
fi

# --input-path takes a *file*, not the value itself, so hand the minutes over as a text file.
input_file="$(mktemp "${TMPDIR:-/tmp}/mac-timer.XXXXXX")" || { echo "Error: could not create a temp file."; exit 1; }
trap 'rm -f "$input_file"' EXIT
printf '%s' "$minutes" > "$input_file"

if ! shortcuts run "Start Timer" --input-path "$input_file"; then
  echo "Error: failed to run the Start Timer shortcut."
  exit 1
fi

echo "Started ${minutes}-minute timer"
