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

if ! shortcuts run "Start Timer" --input-path "$minutes"; then
  echo "Error: failed to run the Start Timer shortcut."
  exit 1
fi
