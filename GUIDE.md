# Webfuse × Realtime Avatar — The Complete Guide

This guide explains everything in this project: what it does, how every piece
works, how to run, deploy and demo it, the bugs we hit while building it
(each one cost real time — that section is why FDEs can trust this guide),
and how to troubleshoot it.

---

## 1. What this is

A POC that puts **a live AI avatar with hands inside a Webfuse co-browsing
session**. The character (Realtime Avatar: a face and voice created from one
portrait, full-duplex, metered by the second) talks with the customer **and
drives the shared browser** — when she navigates, the page moves for every
participant while she narrates.

The demo scenario is a travel assistant on Booking.com: she opens by asking
for destination and dates, then takes the session wherever the trip needs —
stays, flights, deals — with the customer (and a human agent, if one joins)
watching every move live.

Three deliverables, plus an ops layer:

1. **The pages** (GitHub Pages):
   - `site/index.html` — the landing page: the "avatar with hands" pitch —
     Realtime Avatar gives the face and voice, Webfuse gives the eyes and
     hands, around the conversation your product already owns.
   - `site/demo.html` — the standalone live demo: one click, a real avatar
     call (voice + video), with the client tool plane wired so
     *"open wikipedia.org"* visibly becomes a tool call. No Webfuse needed.
2. **The session-mint server** (`server.js`) — zero-dependency, holds the
   Realtime Avatar API key, mints calls with the client-tool capability,
   relays the grant verbatim, releases slots, and carries the character's
   prompt (the travel persona lives here, server-side, as it must).
3. **The Webfuse extension** (`extension/`) — the same avatar as a floating
   panel on **every page of every session** of a Space. Her client tools
   call `browser.webfuseSession.*`, so she navigates the co-browsed page.
4. **The ops layer** — `start-demo.sh` + two systemd user services
   (mint server + ngrok tunnel) that survive reboots, and an ngrok
   (static) domain that gives the tunnel a permanent URL.

## 2. The moving parts

```
   Participant's browser (extension popup, floating over every session page)
   ├── POST SESSION_API_URL {avatarId}            (server.js, via tunnel)
   │     └── POST realtimeavatar.ai/api/v1/realtime/livekit/session
   │           avatar_id, mode: "avatar", instructions (travel persona),
   │           max_session_seconds: 180, capabilities: ["client_tools"]
   │           └── grant relayed VERBATIM: livekit_url, participant_token,
   │               session_id, room_name, …  (429 + queue_ticket_id = queue)
   ├── Room.connect(livekit_url, participant_token)   (vendored livekit-client)
   ├── enableMicrophone(room)                    (participant-local mic)
   ├── attachAvatarTools(room, { navigate_to_website, get_current_page })
   │     └── she calls them mid-conversation (2.5 s deadline each)
   └── navigate_to_website → browser.webfuseSession.relocate(url)
         └── the co-browsed page moves for EVERY participant

   Your machine (the FDE's laptop is fine)
   ├── systemd --user: rta-server.service   (node server.js, port 3338)
   ├── systemd --user: rta-ngrok.service     (ngrok http 3338)
   │     └── public https URL → localhost:3338   (a tunnel is REQUIRED:
   │         the session popup is https; Firefox blocks http://localhost
   │         as mixed content. Bind a static domain — see §6.)
   └── .env: REALTIME_AVATAR_API_KEY (never leaves this machine)

   GitHub
   ├── repo  vipin-surfly/webfuse-realtimeavatar (public — Webfuse imports
   │         from it, Pages serves the site)
   ├── Pages publishes site/ on every push to main
   └── extension/ folder → mirrored to the `extension` branch → installed
       on the Space (manifest.json must sit at the ref's root)

   Webfuse
   ├── Space       "Realtime Avatar POC" (meeting) — start page: booking.com
   ├── Extension   "Realtime Avatar for Webfuse" — floats the popup
   │               settings: SESSION_API_URL, AVATAR_ID, IDLE_VIDEO_URL,
   │               POSTER_URL (read at session START, not live)
   └── Session     any website, co-browsed by N participants
```

| Piece | Lives | What it does |
|---|---|---|
| `site/` | GitHub Pages | Landing page + standalone demo; one vendored SDK file, no frameworks |
| `server.js` | your machine (systemd) | Mint + verbatim relay + release + avatars/credits relays + static; the ONLY place the API key lives |
| `extension/` | Webfuse Space | Floating avatar panel; tool plane → `webfuseSession` |
| `extension/vendor/avatar-sdk.mjs` | the extension | livekit-client 2.22.3 + realtime-avatar 0.40.0 `/tools` + `/browser`, esbuild-bundled with browser-safety defines |
| `start-demo.sh` + systemd units | your machine | One-command / automatic restart of server + tunnel |
| Realtime Avatar | cloud | The call: STT → LLM → voice → video over LiveKit, metered by the second |
| Webfuse | cloud | Spaces, sessions, extensions, the co-browsed page she drives |

## 3. Key concepts

### 3.1 The two halves of a Realtime Avatar app

Your server decides **who may call and what the character knows** (the mint:
`instructions`, `max_session_seconds`, `capabilities`); the browser renders
(the vendored SDK: connect, mic, video surface, tool registration). The API
key never reaches the browser — the popup only ever knows the mint URL.

### 3.2 The grant is sacred

The mint's response is handed to the LiveKit room **byte-for-byte** — the SDK
hands the body through unvalidated, so a wrapped or reshaped grant never
connects (it sits in `connecting` with no error). `server.js` relays the
upstream body verbatim; the popup validates only that `livekit_url` and
`participant_token` exist before connecting.

### 3.3 The wire is snake_case and strict (on this route)

`POST /v1/realtime/livekit/session` takes snake_case and rejects unknown or
mis-cased keys (422). SDK names ≠ wire names: `clientTools` →
`capabilities: ["client_tools"]`, `context` → `initial_context`, `maxSeconds`
→ `max_session_seconds`, `metadata` → `client_metadata`. The REST resource
endpoints (avatars, credits) are camelCase instead. Note: `capabilities` is
documented in the Tool calling doc and is not (yet) in the published
openapi.json — the doc is the authority.

### 3.4 The queue is not an error

A mint 429 whose body carries `queue_ticket_id` is a place in line. Relay it
verbatim, show `queue_position`, and retry WITH the ticket after
`recommended_retry_ms` — a retry without the ticket mints a fresh ticket and
the position never advances. A 429 without a ticket (plan ceiling, rate
limit) is forwarded as 503 so no client mistakes it for the queue.

### 3.5 Client tools: the hands

Opt in at mint (`capabilities: ["client_tools"]` — server policy), then
declare tools in the page **after** the room connects:
`attachAvatarTools(room, {name: {description, parameters, execute}})`. The
manifest is registered over RPC; the name is the record key. Limits: ≤32
tools, 12 KB manifest, **2.5 s per call** (TOOL_DEADLINE_MS), 8 KB results.
Read `{accepted, rejected}` — a rejected schema is a tool she silently does
not have. `ToolRegistrationError.retryable` covers the race where the agent
has not armed its side yet (indistinguishable from an ungranted session — the
reason a retry exists at all). Today's hands are navigation-only
(`navigate_to_website`, `get_current_page`); click/type is the roadmap (§9).

### 3.6 Why LiveKit is in the bundle (and who pays for it)

`livekit.cloud` is **LiveKit Cloud** — Realtime Avatar's own media
infrastructure, not ours. The grant points at their project
(`realtimeavatar-….livekit.cloud`, we were served from Frankfurt); her audio
and video stream from it, your mic streams to it, and the tool RPC rides its
data channels. We have no LiveKit account or keys — the `participant_token`
is scoped to that one call, and it's inside their per-second rate. Our code
imports `livekit-client` only because speaking WebRTC to their server
requires a WebRTC client. Mental model: *Realtime Avatar = the character +
brain + transport (LiveKit inside); Webfuse = eyes + hands.*

### 3.7 The popup context (what the Webfuse extension API gives you)

The popup runs on Webfuse's **extensions origin**, in an iframe. Outbound
fetch/WebSocket needs `host_permissions` (ours: `<all_urls>` — covers
realtimeavatar.ai, whatever LiveKit host the grant points at, and your
tunnel). Fetches to the mint server need CORS `*` from it. The
`browser.webfuseSession` surface (probed live — see `repro-*.mjs` harnesses)
includes tabs, control transfer, participants, `takeScreenshot`, chat, and
`relocate(url, newTab=false)` (positional string — unchanged since the
deepgram guide). `registerTool` & co. are deprecated in favor of
`webfuseSession.tools.*`.

### 3.8 Version discipline on the extension zip

Bump `extension/manifest.json` `version` on **every** change. Studio does
not show you what's inside an uploaded zip, and a settings change bumps the
extension's `updated_at` — which once masked a stale pre-fix zip for a whole
debugging session (§7, bug 7). The version string is the only way to tell
old from new; check it in Studio before debugging anything else.

## 4. How the flows work

### 4.1 A call, start to finish (popup or demo)

1. **Call** → `checkVideoSupport()` (billed video; check before minting).
2. `POST /api/session {avatarId}` → queue loop if 429+ticket → grant.
3. `new Room()` + `prepareAvatarRoom(room)` (the SDK's receiver cushion —
   ~0.5 s playout delay buys smooth 25 fps over the public internet).
4. `room.connect(grant.livekit_url, grant.participant_token)`.
5. `enableMicrophone(room)` — the mic runs in the participant's own browser;
   on failure it returns `{ok:false, reason, message, hint}` — show the
   hint, it is written for the person.
6. **Audio, explicitly**: the remote audio track is attached to *our own*
   `<audio>` element with an explicit `play()` (v0.2.0+). livekit-client's
   hidden auto-attached elements can be silently killed by autoplay policy
   in a popup context — never rely on them there. A blocked play shows a
   red message ("click inside the panel once"); a click is the gesture that
   unlocks it.
7. `attachAvatarTools(room, TOOLS)` — waits for the agent itself (8 s
   default), so no timing guess; retry once on a retryable error.
8. She speaks first (`initial_say` from the mint — the travel greeting),
   listens, takes turns; when the user asks to go somewhere she calls
   `navigate_to_website` → `webfuseSession.relocate(url)` — the page moves
   for every participant.
9. **End** → `room.disconnect()` + `POST /api/release {sessionId}`; on popup
   unload, a `sendBeacon` release (a held slot is capacity nobody else can
   use; the idle timeout is the backstop).

### 4.2 The idle presentation

Poster → idle clip in a forward-then-reverse ("boomerang") loop: idle
generations do not wrap seamlessly themselves, and the SDK's
`attachBoomerangPlayback` makes any clip loop. The **filenames are not a
scheme** — copy the idle + poster pair that belongs to your avatar
(`ada-kinetic`'s live at `…/api/assets/public/characters/ada-kinetic/…`;
`seed-…` ids are platform examples, not tenant avatars, so their assets
must be probed, not derived). When the live track arrives it covers the
idle video; on disconnect the idle loop returns.

### 4.3 The customer demo (60 seconds)

1. Open the Space link → the session starts on the start page (Booking.com)
   with the avatar panel floating bottom-right.
2. **Call** → allow the mic → she greets and asks: destination and dates?
3. Answer her — she summarizes the trip back.
4. *"Take me to the flight deals page"* — status flashes
   `Acting: navigate_to_website…`, the page moves for every participant,
   she confirms where you went.
5. Open the session link in a second window first — both views move
   together while she narrates. That co-browsing moment is the pitch.

## 5. Repository layout

```
webfuse-realtimeavatar/
├── site/index.html            landing page — the avatar-with-hands pitch
├── site/demo.html             standalone live demo (tool plane wired locally)
├── site/vendor/avatar-sdk.mjs vendored SDK bundle (no CDN at runtime)
├── server.js                  zero-dep mint server: /api/session (verbatim relay),
│                              /api/release, /api/avatars, /api/credits + static;
│                              the travel persona lives here (AVATAR_INSTRUCTIONS
│                              / AVATAR_INITIAL_SAY env overrides)
├── extension/                 the Webfuse extension (v0.2.1)
│   ├── manifest.json          env: SESSION_API_URL, AVATAR_ID, IDLE_VIDEO_URL, POSTER_URL
│   ├── background.js          floats the detached popup over every page
│   ├── popup.html/js          mint → room → mic → explicit audio → tools → webfuseSession
│   ├── vendor/avatar-sdk.mjs  the same vendored SDK bundle
│   └── README.md
├── start-demo.sh              one command: restart server + tunnel, print SESSION_API_URL
├── rta-server.service / rta-ngrok.service (docs §6.2; installed under
│                              ~/.config/systemd/user/ — not in this repo)
├── vendor-entry.mjs           the SDK import surface (npm run build:vendor)
├── repro-session.mjs          headless harness: full call, audio pipeline probe
├── repro-final.mjs            headless harness: relocate proof in a live session
├── .github/workflows/         pages.yml (publishes site/), extension-branch.yml
│                              (mirrors extension/ → extension branch)
├── .env.example               REALTIME_AVATAR_API_KEY & policy
└── GUIDE.md                   this file
```

Credentials: `.env`/environment (`REALTIME_AVATAR_API_KEY`, server only;
optionally `NGROK_DOMAIN`, `AVATAR_ID` to lock the avatar, `MAX_SESSION_SECONDS`)
· extension settings in Studio (`SESSION_API_URL`, `AVATAR_ID`, `IDLE_VIDEO_URL`,
`POSTER_URL`) · nothing secret ever in the browser.

## 6. Running and deploying

### 6.1 Local, first run

```bash
cp .env.example .env     # paste your key (sandbox: ~480 credits once; one
                         # credit = one second on air; an avatar is ~$3 extra)
npm install --legacy-peer-deps
node server.js           # → http://localhost:3338 (demo at /demo.html)
```

`localhost` is a secure context, so getUserMedia works. Test the mint:
`curl -X POST localhost:3338/api/session -H 'content-type: application/json' -d '{}'`
(that mints a real call — see §7 bug 4 before scripting it).

### 6.2 The ops layer: tunnel + services (do this once)

The Space's popup is https, so the mint server needs a **public https URL**:
Firefox blocks `http://localhost` as mixed content (Chrome tolerates it —
don't rely on that). ngrok with a **static domain** is the FDE demo path:

1. Claim your free static domain (once):
   [dashboard.ngrok.com/domains](https://dashboard.ngrok.com/domains)
2. Put it in `.env`: `NGROK_DOMAIN=yourname.ngrok-free.app`
3. Install the systemd user services (survive reboots; `Restart=always`):

```bash
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/rta-server.service <<'EOF'
[Unit]
Description=Realtime Avatar x Webfuse - mint server (server.js)
After=network.target
[Service]
WorkingDirectory=<repo path>
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
[Install]
WantedBy=default.target
EOF
cat > ~/.config/systemd/user/rta-ngrok.service <<'EOF'
[Unit]
Description=Realtime Avatar x Webfuse - ngrok tunnel
After=network-online.target rta-server.service
Wants=network-online.target rta-server.service
[Service]
ExecStart=/usr/local/bin/ngrok http 3338
Restart=always
RestartSec=5
[Install]
WantedBy=default.target
EOF
loginctl enable-linger $USER   # start at boot, before login (may need sudo)
systemctl --user daemon-reload
systemctl --user enable --now rta-server rta-ngrok
```

(Once `NGROK_DOMAIN` is set, put `--domain "$DOMAIN"` on the ngrok unit's
ExecStart — or just run `./start-demo.sh`, which binds it automatically.)
`./start-demo.sh` on its own restarts anything not running and prints the
SESSION_API_URL to set in Studio.

**Without the static domain**, every reboot mints a new random tunnel URL
and the Studio setting goes stale — the single most recurring failure of
this whole POC (§7, bug 8).

### 6.3 The Webfuse Space (once)

1. Studio → create a meeting Space (e.g. "Realtime Avatar POC"), set its
   start page (we used booking.com; any real customer site works).
2. Extensions → install **from this repository**, ref `extension` (the
   workflow mirrors `extension/` to that branch on every push — the
   importer needs `manifest.json` at the ref's root and a **public**
   repo), or zip `extension/` and upload.
3. Settings: `SESSION_API_URL` = your tunnel's `/api/session`;
   `AVATAR_ID` (a public seed like `seed-ada-kinetic`, or your own `ava_…`);
   `IDLE_VIDEO_URL` + `POSTER_URL` = that avatar's pair (probe, don't
   derive — §4.2).
4. Open the space link → the panel floats on every page. **Settings are
   read at session start** — a session opened before a settings change
   keeps the old values; start a fresh session after changing them.

### 6.4 The pages

Push to `main` → Pages publishes `site/`. On Pages there is no backend, so
`demo.html` needs a hosted mint server: `demo.html?api=https://your-host/api/session`.

### 6.5 Production hardening (beyond the POC)

Host `server.js` on any HTTPS host with the key in its environment (the
tunnel is a demo tool); tighten CORS from `*` to your site + the Webfuse
extensions origin; add per-IP rate limiting on the mint; lock `AVATAR_ID`
in the server env; check credits before minting (402 → top-up screen);
register the transcript webhook for an auditable record of what she said
and did.

## 7. Bugs we hit and what they taught

1. **`capabilities` is in the docs, not (yet) in openapi.json.** If the mint
   422s on it, check here first — the Tool calling doc is the authority
   for the wire name.
2. **The stuck-disabled Call button (read: "nothing happens").** `start()`
   had early `return`s (mic denied, video unsupported) that skipped
   `callBtn.disabled = false` — the FIRST click ran and failed, and every
   later click did literally nothing. Fix: wrap the whole start flow in
   `try/finally` so the button always comes back, and surface SDK-load and
   unhandledrejection errors as red text — a silent page is the worst
   failure mode a POC can have.
3. **livekit-client references bare `global`** (its React-Native detector:
   `if(global&&global.LiveKitReactNativeGlobal)`). Fine under webpack/vite
   (they shim `global`), fatal in a plain esbuild ESM bundle on strict
   browsers. Fix: build the vendored SDK with `--define:global=globalThis
   --define:process.env={}`. Lesson: vendoring the way the webfuse-livekit
   guide did needs browser-safety defines — the dependency's own bundler
   assumptions don't come along.
4. **Headless smoke tests spend real credits.** The mint is a real billed
   call — pointing a test harness at the live server connects a real
   session (~seconds each run). Test UI failures against a keyless scratch
   instance instead: `REALTIME_AVATAR_API_KEY= PORT=3339 node server.js` —
   the mint fails fast with the labeled error and costs nothing.
5. **`relocate()` needs a tab to exist.** In a fresh session with no start
   page (bare space link, no startup URL), `getTabs()` is empty and
   relocate fails with the misleading *"Unable to receive response for
   relocate with no params"* — which reads like an argument-shape bug but
   means "nothing to relocate". Proven working the moment a tab exists
   (probe harness `repro-final.mjs`: example.com → iana.org, tab id 1000,
   every participant's view moves). Fix: give sessions a start page; the
   tool now translates the error so the character can tell the user.
6. **The `webfuseSession` surface has moved on since the deepgram guide.**
   `registerTool` & co. are deprecated wrappers pointing at
   `webfuseSession.tools.*`; the full surface now includes tab management
   (`openTab`, `getActiveTab`, …), control transfer
   (`requestTabControl`/`transferTabControl`), participants,
   `takeScreenshot`, and chat. `relocate(url, newTab=false)` still takes a
   positional string — the deepgram pattern survives. Probe scripts
   `repro-*.mjs` in the repo root document how we verified all of this.
7. **A settings change masks a stale extension zip.** Studio bumps the
   extension's `updated_at` when you edit its *settings* — so a freshly
   edited extension can LOOK freshly installed while still running the
   pre-fix code (this hid the audio fix for a whole session: the running
   popup had no `#remoteAudio` element at all). Fix: bump
   `manifest.json` `version` on every change and check it in Studio before
   debugging anything (§3.8). The headless harness (`repro-session.mjs`)
   settles "is the new zip actually live" in one run.
8. **Her voice was silent in the session (video fine, mic fine).** Two
   stacked causes: the popup relied on livekit-client's hidden auto-audio
   elements (autoplay policy in the extensions-origin iframe can kill them
   silently), AND bug 7 meant the fix wasn't actually deployed. Fix: an
   explicit `<audio>` element + `play()` with a caught rejection + a
   click-to-retry handler (v0.2.0), plus version discipline. The moment
   audio breaks again: does the red "click inside the panel" message
   appear? That splits "blocked play" from "no track".
9. **The tunnel URL churn.** Every reboot/restart of a free ngrok tunnel
   mints a new random URL → the Studio setting goes stale → the panel
   mints against a dead endpoint. Firefox reports it as a bare
   `NetworkError`, Chrome as "Failed to fetch". Fix, in order of
   durability: `start-demo.sh` (one command, prints the URL), systemd
   services (auto-restart, survive reboots — both in §6.2), and the
   **static ngrok domain** (same URL forever; without it, budget one
   Studio edit per reboot).

## 8. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "No SESSION_API_URL configured" | extension settings empty | Studio → Space → Extensions → settings |
| Clicking Call does nothing at all | script/module failed to load, or button stuck disabled (pre-0.2.0) | hard-refresh; check the red error text; verify version in Studio |
| Mint endpoint said no: HTTP 401/403 | bad API key on server.js | check `.env` / key scopes (`realtime:write` needed) |
| Mint 402 | out of credits / spend limit | `GET /api/credits`; sandbox = one-time credits |
| Mint 409 `avatar_not_ready` | avatar still preprocessing | poll `GET /api/avatars` until `status: "ready"` |
| Mint 409 `avatar_not_callable` | stream-only host (no idle loop) | call an avatar whose row has an idle loop |
| Sits in "connecting" forever | grant was wrapped/reshaped in transit | server must relay the platform body VERBATIM |
| Stuck "In line" forever | retrying without the ticket | the queue loop must resend `queueTicketId` every attempt |
| `NetworkError` / "Failed to fetch" on mint | tunnel URL is stale (reboot) or server down | `./start-demo.sh`; set SESSION_API_URL to the URL it prints; bind a static domain |
| Firefox: "Cross-Origin Request Blocked" | mint URL is `http://` (mixed content) | use the https tunnel URL |
| Panel says "No SESSION_API_URL configured" after a settings edit | settings are read at session start | close the session, start a fresh one |
| She is silent (video fine) | autoplay blocked the audio element | click once inside the panel; if a red message appears, follow it; verify v0.2.0+ in Studio |
| Mic never prompts / "Mic blocked" | permission denied for the extensions origin | allow the mic for the session origin, reload the session |
| She says the tool failed / "no params" error | session has no open tab (no start page) | give the Space a start page or open a page first; relocate only moves an existing tab |
| She never calls the tools | mint lacked `client_tools` | server.js must send `capabilities: ["client_tools"]` |
| Changed avatar, panel shows the wrong idle clip | the idle/poster pair wasn't updated | slugs don't derive from ids — probe the pair per avatar (§4.2) |
| Extension imports fail from GitHub | repo private | the importer needs a public repo |
| Pages site stale | workflow didn't run | Actions → re-run |

## 9. Where to go next

- **Clicks and typing — the Session MCP bridge.** The headline upgrade:
  give her `click`/`type`/`read_page` tools backed by the Webfuse Session
  MCP (`see_domSnapshot` → pick a target → `act_click`/`act_type`). The
  `ak_` automation key stays server-side (same rule as the avatar key):
  her tool calls go popup → your server → Session MCP → the session, and
  the round-trip must fit the 2.5 s tool deadline (feasible — budget it).
  That turns the Booking.com demo from "she navigates and narrates" into
  *"she fills in your dates herself while you watch."*
- **Transcript webhook** — HMAC-signed POST after each call with the
  two-sided transcript and the tool calls she made; the audit trail for
  "she did what she said she did". `server.js` gets an `/api/rta/transcript`
  receiver (verify over RAW bytes, dedupe on `session_id`, answer < 5 s).
- **`sendTurn` server steering** — for lookups slower than 2.5 s: ack
  fast, resolve server-side, hand her the answer to speak.
- **A character of your own** — one portrait in, ~$3 and a minute of
  preprocessing, `ava_…` id out; nothing else changes. `voice` overrides
  per call are cheaper than a new avatar if only her sound is wrong.
- **Screenshot tool** — `webfuseSession.takeScreenshot` exists on the
  probed surface; *"show me what you see"* is a compelling demo beat.
- **Human escalation** — a human agent joins the same session and takes
  over exactly where she stopped (same session, same visibility).

---

*Built and debugged live against the platform in Nov–Dec 2026; every claim
in §7 is reproducible with the `repro-*.mjs` harnesses in the repo root
(`npm i --legacy-peer-deps && node repro-session.mjs`).*
