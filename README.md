# Realtime Avatar × Webfuse — the avatar with hands

<a href="https://webfuse.com"><img src="https://img.shields.io/badge/Webfuse-Extension-3b82f6"></a>
<a href="https://realtimeavatar.ai"><img src="https://img.shields.io/badge/Powered%20by-Realtime%20Avatar-c99bff?colorB=0d1220"></a>

A live AI avatar **inside a Webfuse co-browsing session** — she talks with the
customer and **drives the shared browser**. The demo scenario is a travel
assistant on Booking.com: she asks for destination and dates, then takes the
session wherever the trip needs, with every participant watching the page
move while she narrates.

![Realtime Avatar × Webfuse — the demo](site/assets/realtime-avatar-demo.mp4)

1. **Demo site** (`site/`, served from GitHub Pages) — the landing page (the
   "avatar with hands" pitch) and a standalone demo page: one click opens a
   real avatar call whose tool plane is wired up, so *"open wikipedia.org"*
   visibly becomes a tool call.
2. **Session-mint server** (`server.js`) — zero-dependency, holds the
   Realtime Avatar API key, mints calls with `capabilities: ["client_tools"]`,
   relays the connection payload **verbatim**, frees slots on release, and
   carries the character's prompt (the travel persona is server-side, as it
   must be).
3. **Webfuse extension** (`extension/`, v0.2.1) — the same avatar as a
   floating panel on **every page** of every session in a Space: her client
   tools call `browser.webfuseSession.relocate()`, so the co-browsed page
   moves **for every participant** while she confirms where she went.
4. **Ops layer** — `start-demo.sh` + two systemd user services (server +
   ngrok tunnel) that survive reboots; bind a free ngrok **static domain**
   and the tunnel URL never changes.

## Run locally (zero dependencies)

```bash
cp .env.example .env        # put your REALTIME_AVATAR_API_KEY in it
node server.js
# → http://localhost:3338   (demo at /demo.html, mint endpoint at /api/session)
```

Press **Call** on the demo page and talk to her. Try: *"open wikipedia.org"* —
the tool plane logs the call. On GitHub Pages (no backend), open
`demo.html?api=https://your-host/api/session` pointing at a hosted server.js.

## Deploy for the Space

The full deployment story is in [GUIDE.md §6](GUIDE.md) — the short version:

1. **A public https URL for the mint server** (the session popup is https,
   so it can't call `http://localhost`). Two ways:
   - **Host it — the real-world path**: `server.js` is one zero-dependency
     file; put it on any HTTPS host (VM, container, Render/Railway/Fly,
     the customer's infra) with the key in its environment.
   - **ngrok from your laptop — demos only**: claim a free static domain
     ([dashboard.ngrok.com/domains](https://dashboard.ngrok.com/domains)),
     put `NGROK_DOMAIN=yourname.ngrok-free.app` in `.env`, then install the
     systemd services from GUIDE.md §6.2 (or run `./start-demo.sh` — it
     prints the `SESSION_API_URL` to set). A tunnel is a demo shortcut,
     never part of a real deployment.
2. **Space** — Webfuse Studio → meeting Space (start page: booking.com) →
   install the extension from this repository's `extension` branch (the
   importer needs a public repo + `manifest.json` at the ref's root — a
   workflow mirrors it on every push), or zip `extension/` and upload.
3. **Settings** — `SESSION_API_URL` (the tunnel's `/api/session`),
   `AVATAR_ID`, and that avatar's `IDLE_VIDEO_URL` + `POSTER_URL` pair
   (filenames are not a scheme — copy per avatar). Settings are read at
   **session start**: start a fresh session after changing them.
4. Open the space link → the panel floats → **Call** → allow the mic →
   *"take me to the flight deals page"*.

## How credentials work

- The Realtime Avatar API key **never reaches a browser** — it lives only in
  `server.js`'s environment (`.env`, gitignored). The mint endpoint is where
  "who may call" and "what the character knows" are decided — the popup only
  ever knows that URL.
- `max_session_seconds` (server-side, default 180) is the cost control: one
  credit is one second on air; the sandbox balance is one-time.
- No LiveKit account or keys — the call runs on Realtime Avatar's own
  LiveKit Cloud infrastructure, inside their per-second rate.

## Repository layout

```
webfuse-realtimeavatar/
├── site/index.html            landing page — the avatar-with-hands pitch
├── site/demo.html             standalone demo page (tool plane wired locally)
├── server.js                  zero-dep server: static + /api/session (mint,
│                              verbatim relay) + /api/release + avatars + credits
├── extension/                 Webfuse extension (floating avatar panel)
│   ├── manifest.json          env: SESSION_API_URL, AVATAR_ID, IDLE_VIDEO_URL, POSTER_URL
│   ├── background.js          floats the detached popup
│   ├── popup.html/js          mint → room → mic → explicit audio → tools → webfuseSession
│   └── vendor/avatar-sdk.mjs  vendored livekit-client + realtime-avatar SDK
├── start-demo.sh              restart server + tunnel, print SESSION_API_URL
├── repro-session.mjs          headless test harness (full call + audio probe)
├── repro-final.mjs            headless test harness (relocate proof)
├── vendor-entry.mjs           SDK import surface (npm run build:vendor)
├── .github/workflows/         pages.yml (publishes site/), extension-branch.yml
├── .env.example               REALTIME_AVATAR_API_KEY & policy
└── GUIDE.md                   the complete guide
```

**Everything else — architecture, flows, the nine bugs we hit while building
this, troubleshooting, the click/type roadmap — is in [GUIDE.md](GUIDE.md).**
