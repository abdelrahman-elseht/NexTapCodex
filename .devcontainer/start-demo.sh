#!/usr/bin/env bash
# Starts the local NexTap demo (npm run dev:staff) in the background when a codespace starts.
# Customer page: <forwarded 5173 link>/local/preview/site  (add ?lang=ar for Arabic). Log: /tmp/nextap-demo.log
cd "$(dirname "$0")/.." || exit 1
if curl -s -o /dev/null --max-time 2 http://127.0.0.1:5173/; then
  echo "NexTap demo is already running on port 5173."
  exit 0
fi
setsid nohup npm run dev:staff > /tmp/nextap-demo.log 2>&1 < /dev/null &
echo "NexTap demo is starting on port 5173. Log: /tmp/nextap-demo.log"
