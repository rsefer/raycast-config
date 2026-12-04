#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Flush DNS
# @raycast.mode silent

# Optional parameters:
# @raycast.icon 🌐

# Documentation:
# @raycast.author rsefer
# @raycast.authorURL https://raycast.com/rsefer

# Restarting mDNSResponder needs root. Preferred path is passwordless sudo via
# /etc/sudoers.d/flush-dns (exact commands only):
#   rsefer ALL=(root) NOPASSWD: /usr/bin/dscacheutil -flushcache, /usr/bin/killall -HUP mDNSResponder
# If that rule isn't installed, fall back to the standard macOS admin prompt.
if sudo -n /usr/bin/dscacheutil -flushcache 2>/dev/null && sudo -n /usr/bin/killall -HUP mDNSResponder 2>/dev/null; then
  echo "DNS cache flushed"
  exit 0
fi

if ! output=$(osascript -e 'do shell script "dscacheutil -flushcache; killall -HUP mDNSResponder" with administrator privileges' 2>&1); then
  if [[ "$output" == *"User canceled"* ]]; then
    echo "Canceled"
  else
    echo "Error: ${output:-could not flush the DNS cache}"
  fi
  exit 1
fi

echo "DNS cache flushed"
