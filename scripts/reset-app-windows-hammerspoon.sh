#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Reset App Windows (via Hammerspoon)
# @raycast.mode silent

# Optional parameters:
# @raycast.icon 🖥️

# Documentation:
# @raycast.author rsefer
# @raycast.authorURL https://raycast.com/rsefer

if ! open "hammerspoon2://reset_all_apps"; then
  echo "Error: could not reach Hammerspoon (is it installed?)"
  exit 1
fi

echo "Resetting Windows in Hammerspoon"
