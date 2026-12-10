#!/usr/bin/env bash
# Start (or restart) the Realtime Avatar x Webfuse demo stack:
#   1. server.js    - the session-mint server (key lives in .env)
#   2. ngrok tunnel - the public HTTPS URL for SESSION_API_URL
#
# One-time setup to stop URL churn forever: claim your free static domain at
# https://dashboard.ngrok.com/domains and add it to .env as
#   NGROK_DOMAIN=yourname.ngrok-free.app
# After that the tunnel always answers at the same URL, on any reboot.
#
# Usage:  ./start-demo.sh
set -euo pipefail
cd "$(dirname "$0")"

# 1. the mint server
if curl -s -o /dev/null --max-time 2 http://localhost:3338/; then
  echo "OK: mint server already running (http://localhost:3338)"
else
  nohup node server.js > /tmp/rta-server.log 2>&1 &
  sleep 1.5
  if curl -s -o /dev/null --max-time 2 http://localhost:3338/; then
    echo "OK: mint server started (http://localhost:3338)"
  else
    echo "FAIL: server did not start - see /tmp/rta-server.log"; exit 1
  fi
fi

# 2. the tunnel (reuse the agent if it is already up)
if curl -s --max-time 2 http://127.0.0.1:4040/api/tunnels 2>/dev/null | grep -q public_url; then
  echo "OK: ngrok already running"
else
  DOMAIN=""
  [ -f .env ] && DOMAIN=$(awk -F= '/^NGROK_DOMAIN=/{print $2}' .env | tr -d ' "')
  if [ -n "$DOMAIN" ]; then
    nohup ngrok http 3338 --domain "$DOMAIN" --log stdout > /tmp/rta-ngrok.log 2>&1 &
    echo "OK: starting ngrok bound to static domain: $DOMAIN"
  else
    nohup ngrok http 3338 --log stdout > /tmp/rta-ngrok.log 2>&1 &
    echo "NOTE: random URL (no NGROK_DOMAIN in .env) - claim a free static domain"
    echo "      at dashboard.ngrok.com/domains to make it permanent"
  fi
  sleep 4
fi

URL=$(curl -s --max-time 3 http://127.0.0.1:4040/api/tunnels | grep -o '"public_url":"https://[^"]*"' | head -1 | cut -d'"' -f4)
if [ -z "$URL" ]; then echo "FAIL: no tunnel URL - see /tmp/rta-ngrok.log"; exit 1; fi
echo ""
echo "Set this in Webfuse Studio -> Space -> Extensions -> Realtime Avatar -> settings:"
echo "  SESSION_API_URL = ${URL}/api/session"
