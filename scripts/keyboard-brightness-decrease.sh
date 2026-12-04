#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Keyboard Brightness - Decrease
# @raycast.mode silent

# Optional parameters:
# @raycast.icon 🔆

# Documentation:
# @raycast.author rsefer
# @raycast.authorURL https://raycast.com/rsefer

source "$(dirname "${BASH_SOURCE[0]}")/.keyboard-brightness-lib.sh"
keyboard_brightness down
