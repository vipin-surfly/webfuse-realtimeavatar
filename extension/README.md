# Realtime Avatar for Webfuse — extension

A floating panel with a **live AI avatar** on every page of every session in a
Webfuse Space. The character talks with the participant **and drives the
co-browsed page**: mid-conversation she calls client tools registered by this
popup (`navigate_to_website`, `get_current_page`) that act on the session via
`browser.webfuseSession` — every participant watches the page move while she
narrates.

## Install

**From this repository** (Webfuse's GitHub importer needs a public repo and
`manifest.json` at the ref's root — the repo's `extension` branch mirrors the
`extension/` folder for exactly that):

> Webfuse Studio → Space → Extensions → install from repository
> `vipin-surfly/webfuse-realtimeavatar`, ref `extension`

**Or as a zip**: zip this folder (with `vendor/avatar-sdk.mjs`) and upload it
in Webfuse Studio → Space → Extensions.

## Configure (Space → Extensions → Realtime Avatar → settings)

| Setting | What it is |
|---|---|
| `SESSION_API_URL` | **Required.** Your instance of `server.js` (the repo root) — the mint endpoint that holds the Realtime Avatar API key. Must send `Access-Control-Allow-Origin: *`. |
| `AVATAR_ID` | The avatar to call (`ava_…`, or a public example like `seed-rin-ashfall`). Ignored when server.js locks `AVATAR_ID` in its environment. |
| `IDLE_VIDEO_URL` / `POSTER_URL` | That avatar's idle clip and portrait — copy the pair belonging to your avatar; the filenames are not a scheme. |

## How it works

1. **Call** → the popup POSTs `{avatarId}` to `SESSION_API_URL`; server.js
   mints the call (`capabilities: ["client_tools"]`, `max_session_seconds`)
   and relays the grant **verbatim**.
2. The popup connects the LiveKit room (`grant.livekit_url` +
   `grant.participant_token`), enables the participant's microphone, and
   registers the tools with `attachAvatarTools(room, …)` from the SDK's
   browser tool plane.
3. She speaks first (`initial_say`), listens, takes turns — and whenever the
   user asks to go somewhere, she calls `navigate_to_website`, which runs
   `browser.webfuseSession.relocate(url)` **in this popup**: the shared page
   moves for every participant.
4. **End** disconnects and releases the slot (also on popup unload, via
   `sendBeacon`).

Credentials: no API key ever reaches this popup — only the mint endpoint URL,
which is safe to expose. Participants' mic and video run locally in their own
browser; only the co-browsed page is shared.

Everything else — architecture, flows, bugs, troubleshooting — is in
[GUIDE.md](../GUIDE.md) at the repo root.
