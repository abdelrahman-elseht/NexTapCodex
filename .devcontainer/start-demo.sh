#!/usr/bin/env bash
# Runs the local NexTap demo (npm run dev:staff) in the codespace's attach terminal.
# Customer page: <forwarded 5173 link>/local/preview/site  (add ?lang=ar for Arabic). Log: /tmp/nextap-demo.log
# Published test page with the same demo content (pager, offline): <forwarded 5173 link>/local/live/b/synthetic-profile
# Runs in the foreground on purpose: Codespaces stops background processes that a lifecycle command leaves behind.
cd "$(dirname "$0")/.." || exit 1
if curl -s -o /dev/null --max-time 2 http://127.0.0.1:5173/; then
  echo "NexTap demo is already running on port 5173."
  exit 0
fi
echo "Starting the NexTap demo on port 5173. Keep this terminal open. Log: /tmp/nextap-demo.log"
npm run dev:staff 2>&1 | tee /tmp/nextap-demo.log
