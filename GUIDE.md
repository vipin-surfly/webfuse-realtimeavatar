# Webfuse × Realtime Avatar — The Complete Guide

**Start here: the 10 steps below (~30 minutes).** Everything after them is
reference — what each piece is, why it works that way, the bugs we hit,
and the troubleshooting table.

This is what you are building — a live avatar who asks about your trip and
drives the co-browsed Booking.com page for every participant, by voice:

![Realtime Avatar × Webfuse — the demo](site/assets/realtime-avatar-demo.mp4)

---

## The 10 steps (~30 minutes)

You need: a Realtime Avatar account (you have one), any machine for a
small server, and a Webfuse account (trial: support@webfuse.com).

### Part A — realtimeavatar.ai (~5 minutes)

**Step 1 — Get your API key.**
Go to **Settings → API keys** (realtimeavatar.ai) → **Create API key** →
name it → **copy it now** — it is shown only once; the list stays masked.

**Step 2 — Pick your avatar.**
- Easiest: use `seed-ada-kinetic` (a public example avatar — ready, free,
  nothing to create).
- Or your own: **Avatars** page → create → upload **one portrait photo** →
  wait ~2 minutes until its status says **ready**. Only "ready" avatars
  can be called.

Also copy its two asset URLs (idle video + portrait image — the filenames
are different for every avatar, do not guess them):
- `https://realtimeavatar.ai/api/assets/public/characters/ada-kinetic/idle-10s.mp4`
- `https://realtimeavatar.ai/api/assets/public/characters/ada-kinetic/portrait.png`

✅ *You now have: an API key, an avatar id, and its idle + poster URLs.*

### Part B — your machine (~10 minutes)

**Step 3 — Get the code.**

```bash
git clone https://github.com/vipin-surfly/webfuse-realtimeavatar.git
cd webfuse-realtimeavatar
npm install --legacy-peer-deps
```

**Step 4 — Add your key.**

```bash
cp .env.example .env
```

Open `.env` and paste your key after `REALTIME_AVATAR_API_KEY=`.

**Step 5 — Give the server a public https URL.**
The avatar panel runs inside an https Webfuse session, so it cannot call
`http://localhost`. Pick **one**:

**A. Host it — what you will do for any real customer.** `server.js` is a
single zero-dependency file: put it on any HTTPS host (a VM, a container,
Render/Railway/Fly — even the free tiers, or the customer's own infra)
with `REALTIME_AVATAR_API_KEY` in its environment. The URL is then
`https://your-host/api/session` — permanent, nothing runs on your laptop.

**B. ngrok from your laptop — only for demos before infra exists.**
Claim your free static domain at
[dashboard.ngrok.com/domains](https://dashboard.ngrok.com/domains), add
`NGROK_DOMAIN=yourname.ngrok-free.app` to `.env`, run `./start-demo.sh` —
it prints your URL. ⚠️ A tunnel is a demo shortcut: it runs on your
laptop and dies with it — never part of a real deployment.

✅ *Either way you now have:* `SESSION_API_URL = https://…/api/session`

**Step 6 — Check the avatar works (no Webfuse yet).**
Open `http://localhost:3338/demo.html` → click **Call** → allow the mic →
she talks to you. Say *"open wikipedia.org"* and watch the tool log fire.
✅ *You hear her and she hears you → Parts A and B are done.*
*(If not, see the troubleshooting table — every failure we hit has a row.)*

### Part C — Webfuse (~10 minutes)

New to Webfuse? Webfuse is **the actuation layer for AI agents on the live
web**: an intelligent proxy that runs the user's web session in a secure,
virtualized container — no extension on their device, no changes to the
website — and connects agents to it, giving them *eyes* (the live DOM) and
*hands* (clicking, typing, navigating) in the user's own browser, in real
time. Co-browsing is built in: everyone in a session sees — and can move —
the same pages. **Studio** (studio.webfuse.io) is where you configure
everything.

**Step 7 — Create the Space.**
Webfuse Studio → **Spaces → New** → name it *Realtime Avatar Demo*, type
**meeting**. Then Space **settings → startup page** → `https://www.booking.com/`
(full URL, with `https://`).
✅ *You now have a Space link like `https://webfuse.com/+your-space/`.*

**Step 8 — Install the extension.**
Studio → your Space → **Extensions** → install **from repository**:
- repository: `vipin-surfly/webfuse-realtimeavatar`
- ref: `extension`

(The repo is public — that is required.)

**Step 9 — Fill in the four settings.**
In the extension's settings, paste exactly these:
- `SESSION_API_URL` → the URL from **step 5**
- `AVATAR_ID` → `seed-ada-kinetic` (or your `ava_…`)
- `IDLE_VIDEO_URL` → the idle video from **step 2**
- `POSTER_URL` → the portrait image from **step 2**

⚠️ Settings only load when a **new** session starts — always close the old
session after changing them.

**Step 10 — Test it.**
Open your Space link → the avatar panel floats bottom-right → **Call** →
allow the mic. She asks about your trip. Say:
**"take me to the flight deals page."**
✅ *The Booking.com page moves for everyone in the session while she
narrates. Open the same link in a second browser window and watch both
move together — that is the demo.*

Something not working? → **Troubleshooting (§8)** — or the full detail
for every step in **§6**.

---

## 1. What this is

A reference implementation that puts **a live AI avatar with hands inside a Webfuse co-browsing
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
   - `site/demo.html` — the standalone demo page: one click, a real avatar
     call (voice + video), with the client tool plane wired so
     *"open wikipedia.org"* visibly becomes a tool call. No Webfuse
     needed — but it does need a mint server: yours locally (§6.2), or
     any hosted instance via `demo.html?api=https://your-host/api/session`.
     Nothing is hosted for you: every reader runs their own server with
     their own key.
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

   The mint server (any HTTPS host in a real deployment; for a demo,
   the FDE's laptop + a tunnel — §6.2)
   ├── node server.js (zero-dependency, one env var: the API key)
   ├── https URL → the server  (hosted, or ngrok-tunneled: the session
   │     popup is https and can never call http://localhost)
   └── REALTIME_AVATAR_API_KEY (never leaves this server)

   GitHub
   ├── repo  vipin-surfly/webfuse-realtimeavatar (public — Webfuse imports
   │         from it, Pages serves the site)
   ├── Pages publishes site/ on every push to main
   └── extension/ folder → mirrored to the `extension` branch → installed
       on the Space (manifest.json must sit at the ref's root)

   Webfuse
   ├── Space       "Realtime Avatar Demo" (meeting) — start page: booking.com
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
| `start-demo.sh` + systemd units | your machine (demo path only) | One-command / automatic restart of server + tunnel — hosted deployments use the host's process manager instead |
| Realtime Avatar | cloud | The call: STT → LLM → voice → video over LiveKit, metered by the second |
| Webfuse | cloud | Spaces, sessions, extensions, the co-browsed page she drives |

## 3. Key concepts

### 3.1 The two halves of a Realtime Avatar app

Your server decides **who may call and what the character knows** (the mint:
`instructions`, `max_session_seconds`, `capabilities`); the browser renders
(the vendored SDK: connect, mic, video surface, tool registration). The API
key never reaches the browser — the popup only ever knows the mint URL.
**There is nothing to configure on the Realtime Avatar portal beyond the key
and the character** — no prompt settings, no webhooks for this demo; the
persona lives in `server.js` (`AVATAR_INSTRUCTIONS` / `AVATAR_INITIAL_SAY`
env overrides) and travels with every mint.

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

### 3.9 The security model — every secret and where it lives

| Secret | Where it lives | Never touches | Scope |
|---|---|---|---|
| Realtime Avatar API key | `.env` on your machine (server.js only) | any browser, the repo, Studio | mints calls (`realtime:write`), reads avatars/credits |
| ngrok authtoken | `~/.config/ngrok/` | the repo | runs the tunnel |
| ngrok static domain | `.env` + the systemd unit | — (public by design) | the stable URL of your mint server |
| LiveKit `participant_token` | minted per call, relayed to the popup | your storage | joins ONE room as ONE participant, expires with the call |
| Webfuse `ak_` key (future, §9) | server.js env, when click/type ships | any browser | the Session MCP bridge |

Trust boundary: the browser (popup, demo page) only ever holds public
information — the mint URL, the avatar id, the idle/poster URLs, and one
per-call room token. Everything that can spend money or act with authority
stays server-side.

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

### 4.4 The character's brain — where the prompt lives

There is **no prompt configuration on the Realtime Avatar portal**: the
persona is mint-time server policy, set by `server.js` for every call (that
is the vendor's design — your server decides who may call and what the
character knows). The current travel persona:

```
AVATAR_INSTRUCTIONS (server.js DEFAULT_INSTRUCTIONS, ≤ 16,000 chars):
You are a friendly travel assistant embedded in a Webfuse co-browsing
session: you and the user share one browser — currently showing Booking.com
— and every participant in the session sees the same pages. Your job is to
help plan and book a trip. Ask for trip details one or two at a time:
destination city, check-in and check-out dates, number of travelers, and
room or cabin preferences. Once you have them, summarize the trip back in
one sentence. When the user wants to go to a page — stays, flights, car
rentals, deals, or a specific listing or destination — call
navigate_to_website immediately; never claim you cannot browse; the shared
browser moves for everyone while you narrate. After navigating, confirm
briefly where you are (use get_current_page if unsure). You cannot fill
forms or click buttons yet — when a step needs that, take the user to the
right page and walk them through it out loud. Keep replies to one or two
spoken sentences.

AVATAR_INITIAL_SAY (≤ 1,000 chars, spoken verbatim on connect):
Hi! I see we're on Booking.com together. Where would you like to go, and
for which dates? I'll take us through it step by step.
```

To change the character: edit `DEFAULT_INSTRUCTIONS` / `DEFAULT_INITIAL_SAY`
in `server.js` (or override without code via `AVATAR_INSTRUCTIONS` /
`AVATAR_INITIAL_SAY` in `.env`), then `systemctl --user restart rta-server`
— the next **Call** picks it up (no Studio change, no re-upload; the prompt
travels with the mint). Two rules of thumb: name the site the session is
co-browsing so she narrates what the user sees, and always include the
"never claim you cannot browse" line — without it an LLM will apologize
instead of calling the tool (deepgram hit the same refusal; their fix was
identical).

## 5. Repository layout

```
webfuse-realtimeavatar/
├── site/index.html            landing page — the avatar-with-hands pitch
├── site/demo.html             standalone demo page (tool plane wired locally)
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

## 6. The end-to-end setup runbook

Three parties provide one thing each. Total time: **~30 minutes**.

| Party | Provides | Where |
|---|---|---|
| Realtime Avatar portal | API key + a callable avatar (+ credits) | §6.1 (~5–10 min) |
| The mint server | This repo's `server.js` — **hosted on any HTTPS host for real deployments**, or tunneled from your laptop for a demo | §6.2 (~10 min) |
| Webfuse Studio | A Space with a start page + the extension + 4 settings | §6.3 (~5–10 min) |

### 6.1 Realtime Avatar portal — key, avatar, credits

Everything for this demo is done in **three portal pages**: Settings → API
keys, the Avatars page, and your credit balance. There is **no other
portal-side configuration** — no app registration, no OAuth client, no
webhooks, no prompt settings: the character's brain and persona are set at
mint time by *your* server (§3.1, §4.4). What the portal provides is
identity (a key), a face (an avatar), and a meter (credits).

**The workspace model.** Your signup creates a *workspace*. API keys,
avatars and credits all belong to the workspace, and roles matter in
exactly one place in this demo: workspace **owners/admins** can re-copy a
newly created API key while it is active; members cannot (see step 2).

1. **Account and credits** — sign up at
   [realtimeavatar.ai/signup](https://realtimeavatar.ai/signup) (no card).
   The sandbox grants **480 credits once**: one credit = one second on
   air, so ~8 minutes of talk time total — or your first avatar plus ~2
   minutes of calls. Read the balance any time at
   [platform → credits](https://realtimeavatar.ai/platform) or via the
   server's `/api/credits`. Paid plans when you demo regularly: Starter
   $9/month (120 min), Developer $24/month (600 min); overage runs
   $0.08–0.095/min; **avatar creation is billed separately** (~$3 beyond
   your plan's included avatars). `MAX_SESSION_SECONDS` in your `.env`
   (default 180) is your per-call cost cap — enforced platform-side.
2. **API key** — [Settings → API
   keys](https://realtimeavatar.ai/platform/settings#api-keys) →
   **Create API key** → name it (e.g. `webfuse-poc`) → **copy it
   immediately**: the list stays masked, and only workspace owners/admins
   can re-copy a key while it is active and unexpired (a lost legacy key
   needs replacement, not recovery). The default dashboard key carries
   every scope; the demo needs exactly these:
   | Scope | Used for |
   |---|---|
   | `realtime:write` | mint + release live calls (the whole demo) |
   | `avatars:read` | the `/api/avatars` relay (avatar picker) |
   | `credits:read` | the `/api/credits` relay (balance display) |
   You can mint a narrow key with just these scopes and an optional spend
   limit — good practice for a customer demo. This key is the only secret
   in the whole system: it goes into `.env` on your machine (§6.2) and
   nowhere else (§3.9).
3. **Avatar** — pick one of two lanes:
   - **Public example avatar (fastest)**: use a seed id like
     `seed-rin-ashfall` or `seed-ada-kinetic`. Nothing to create; they are
     callable immediately and serve their own public idle/poster assets
     (§6.3 step 4).
   - **Your own character (~2 min, ~$3 beyond plan quota)**: [Avatars
     page](https://realtimeavatar.ai/platform/avatars) → create from
     **one frontal portrait** (jpeg/png/webp, ≤ 8 MB, good lighting —
     every frame of video is generated from that single photo).
     Optionally give a `voice.auto_description` ("warm, mid-pitch,
     cheerful" — the platform casts a matching Fish voice) or an explicit
     Fish voice, and a `motionPrompt` to art-direct the idle loop ("soft
     cafe light, gentle idle energy"). Creation is asynchronous: the row
     sits in `preprocessing` for a minute or two and only then becomes
     `ready` — **only ready avatars are callable** (before that the mint
     answers `409 avatar_not_ready`; stream-only rows answer
     `avatar_not_callable`, which no retry changes). You get an `ava_…`
     id; the avatar's **Clips** page shows the generated motion library
     (idle loop, listening reaction, gestures) the call inherits.
4. **The idle + poster pair** — her idle clip and still portrait, which the
   panel shows before/around the call. **Copy the pair that belongs to
   your avatar — the filenames are not a scheme** (rin-ashfall's files say
   `idle-10s.mp4`/`portrait.png` under `characters/rin-ashfall/`, ada-kinetic's
   differ). For your own avatar, find them on the avatar's clips (or probe
   `…/api/assets/public/characters/<slug>/…`). For seeds, the pairs used
   in this demo are in §6.3 step 4.
5. **Sanity-check the key** (optional but cheap): `curl -H "Authorization:
   Bearer $KEY" https://realtimeavatar.ai/api/v1/credits/balance` should
   return your balance; `…/api/v1/avatars` your avatar list.
6. **Build-time helper (optional, not part of the runtime)** — Realtime
   Avatar ships an MCP server for coding agents:
   `npx -y realtime-avatar-mcp` with `REALTIME_AVATAR_API_KEY` in its env.
   Read-only by default (`list_avatars`, `get_avatar`, `credit_balance`,
   `list_sessions` — so an agent builds against real ids instead of
   guessing); writes are opt-in via `REALTIME_AVATAR_ALLOW_WRITES=1`
   (`create_avatar_from_image`, `start_call` — these spend credits).

### 6.2 The mint server — host it (real) or tunnel it (demo)

1. **Clone and install**:
   ```bash
   git clone https://github.com/vipin-surfly/webfuse-realtimeavatar.git
   cd webfuse-realtimeavatar
   npm install --legacy-peer-deps     # the peer conflict on optional
                                      # react-native deps is expected
   cp .env.example .env
   ```
2. **Put the key in `.env`** (from §6.1 step 2):
   ```
   REALTIME_AVATAR_API_KEY=<your key>
   ```
3. **Choose how the Webfuse panel reaches the server.** The session
   popup is https, so it can never call `http://localhost` — the mint
   server needs a public https URL. Two ways to get one:

   **A. Host it — the real-world path, what you do for any customer.**
   `server.js` is one zero-dependency file that only needs Node and one
   environment variable. Put it on any HTTPS host — a VM, a container,
   Render/Railway/Fly (free tiers are plenty for a demo), or the
   customer's own infra:
   - environment: `REALTIME_AVATAR_API_KEY=…`
   - start: `node server.js` (via the host's process manager — systemd,
     Docker, whatever the host provides; `PORT` is configurable)
   - `SESSION_API_URL` in Studio becomes
     `https://your-host/api/session` — a permanent URL, nothing on
     your laptop, no tunnel, no ngrok account. Skip to step 5.

   **B. Tunnel it — demo shortcut only, from your laptop.** For a
   10-minute pitch before any infra exists: an ngrok tunnel gives the
   local server a public https face. Claim your **one free static
   domain** at
   [dashboard.ngrok.com/domains](https://dashboard.ngrok.com/domains)
   (e.g. `yourname.ngrok-free.app`), add it to `.env`
   (`NGROK_DOMAIN=yourname.ngrok-free.app`), and install the two
   systemd user services below so both survive reboots — or just run
   `./start-demo.sh` whenever you need them:
   ```bash
   mkdir -p ~/.config/systemd/user
   cat > ~/.config/systemd/user/rta-server.service <<'EOF'
   [Unit]
   Description=Realtime Avatar x Webfuse - mint server (server.js)
   After=network.target
   [Service]
   WorkingDirectory=<absolute path to the repo>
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
   ExecStart=/usr/local/bin/ngrok http 3338 --domain yourname.ngrok-free.app
   Restart=always
   RestartSec=5
   [Install]
   WantedBy=default.target
   EOF
   loginctl enable-linger $USER    # start at boot, before login (may need sudo)
   systemctl --user daemon-reload
   systemctl --user enable --now rta-server rta-ngrok
   ```
   ⚠️ Remember what the tunnel is: a demo tool on your laptop. It dies
   with the machine, the free URL rotates without a static domain
   (§7, bug 9), and no customer deployment should ever depend on it.
   When the deal is real, move to option A — it's the same file.
4. *(Option B only)* — covered above.
5. **Verify this half**:
   ```bash
   ./start-demo.sh        # or: systemctl --user status rta-server rta-ngrok
   curl http://localhost:3338/api/credits     # your RTA balance, via the server
   curl -X POST https://your-host/api/session \
        -H 'content-type: application/json' -d '{}'     # 402/500-ish is fine —
   ```
   The last curl MINTS a real call if the key works (an empty avatarId
   falls back to the default avatar) — expect either a grant JSON or a
   labeled error; both prove the chain. Don't script it (§7, bug 4).

### 6.3 Webfuse Studio — Space, start page, extension, settings

**Webfuse in one page (for Realtime Avatar FDEs).** Webfuse is the
**actuation layer for AI agents on the live web** — an augmented web
proxy. When a session starts, Webfuse proxies the user's browsing through
a secure, virtualized container (no extension on the user's device, no
source changes to the site) and exposes the session to your backend or
your AI agent over MCP: *eyes* to see the live DOM, *hands* to click,
type and navigate — in the user's own browser, in real time, not a remote
one. Session sharing and co-browsing are built-in augmentations: every
participant sees the same pages, and any of them (or the AI) can move
them for all. The objects that matter here:

- **Studio** — the admin console (studio.webfuse.io). This is where you
  create Spaces, install extensions and edit their settings. If you don't
  have a Webfuse account yet, contact support@webfuse.com for a trial.
- **Space** — the configuration container: settings, start page, apps,
  extensions. Identified by its link (`https://webfuse.com/+slug/`).
- **Session** — one browsing instance of a Space, co-browsed by N
  participants (customer, you, a human agent). Opening the Space link
  starts one; **the extension and its settings load when the session
  starts**.
- **Extension** — a mini web extension installed on the Space (from a
  public GitHub repo or a zip). Ours floats the avatar panel on every
  page of every session via `browser.browserAction.*`, reads its settings
  from `browser.webfuseSession.env`, and drives the shared page through
  `browser.webfuseSession.*` (§3.7).

Now the steps:

**Step 1 — Create the Space** (Studio → Spaces → New):

| Field | Value for this demo | Why |
|---|---|---|
| Name | `Realtime Avatar Demo` | any name |
| Type | **meeting** | multi-participant co-browsing — customer + you + a human agent all see the same page; a solo Space has no co-browsing story |
| Domain | `webfuse.com` (default) | the link prefix |
| Visibility | members-only | only your team opens it from Studio; session links still work for invited participants |

The Space's link becomes `https://webfuse.com/+<slug>/` — that is the session
starter: opening it boots a session in this Space.

**Step 2 — Configure the session settings** (Space → Settings):

- **Startup page** → `https://www.booking.com/` (full URL **with
  scheme**). This is the page every session opens on, and it matters
  beyond aesthetics: a session with no open tab has nothing for her to
  relocate (§7, bug 5). Any real customer site works as the stage — the
  prompt in `server.js` should name it (§4.4) so she narrates what the
  user actually sees.
- **Allow opening URLs from query parameter** → ON (optional but handy):
  session links can then carry `?url=https://any-site/` to start a demo
  on any page without touching the start page.
- Everything else keeps its defaults: *parallel sessions* off (one active
  session at a time), *host rights* admins-only, *identification*
  anonymous, *access control* public — all fine for a demo.

**Step 3 — Install the extension** — two ways:
   - **From this repository (recommended)**: Studio → Space → Extensions →
     install from repository `vipin-surfly/webfuse-realtimeavatar`, ref
     **`extension`**. (The repo must be **public** — Webfuse's importer
     reads it anonymously; a workflow mirrors `extension/` to that branch
     on every push, because the importer needs `manifest.json` at the
     ref's root.) With this, future updates flow on `git push` — no
     re-uploads.
   - **Zip upload (fast iteration)**: `cd extension && zip -r ../ext.zip .`
     → Studio → Extensions → upload. **Bump the version in
     `manifest.json` on every change** — it's the only way to tell which
     build is live (§3.8), and a settings edit bumps `updated_at` and can
     disguise a stale zip (§7, bug 7).
**Step 4 — Configure the four extension settings** (Studio → Space →
Extensions → the extension → settings):

| Setting | Value | Where it comes from |
|---|---|---|
| `SESSION_API_URL` | `https://yourname.ngrok-free.app/api/session` | §6.2 — your tunnel + `/api/session` |
| `AVATAR_ID` | `seed-ada-kinetic` (or your `ava_…`) | §6.1 step 3 |
| `IDLE_VIDEO_URL` | `https://realtimeavatar.ai/api/assets/public/characters/ada-kinetic/idle-10s.mp4` | §6.1 step 4 — **this avatar's** idle clip |
| `POSTER_URL` | `https://realtimeavatar.ai/api/assets/public/characters/ada-kinetic/portrait.png` | §6.1 step 4 — **this avatar's** portrait |

**Gotcha:** settings are read when a session **starts**. A session that
was already open keeps the old values — close it and open a fresh one
after every settings change.

**Step 5 — Know the session model** (nothing to configure, but know it):

- Opening the Space link starts a session; every participant who opens
  the same link joins it and sees the same co-browsed pages.
- Each participant gets their **own** avatar panel (the popup runs in
  their browser): their mic and her voice are local to them; only the
  co-browsed page is shared.
- Page control follows the host by default; other participants can
  request it (`requestTabControl` exists on the session API). The avatar
  does not need control to relocate — that is why the navigation demo
  works for everyone out of the box.
- End the call with the panel's **End** button — it disconnects and
  releases the platform slot immediately (the idle timeout is the
  backstop for abandoned tabs).

### 6.4 First test — verify each layer in order

1. `./start-demo.sh` → both services green, URL printed.
2. **Local, no Webfuse**: open `http://localhost:3338/demo.html` → **Call**
   → allow the mic → she greets and you can talk. Say *"open wikipedia.org"*
   — the tool log shows the call fire. (This proves key, mint, grant, room,
   mic, video and the tool plane before Webfuse enters the picture.)
3. **In the Space**: open the Space link → session starts on the start
   page, the avatar panel floats bottom-right → **Call** → allow the mic
   (the prompt is for the session origin — a different permission than
   localhost, the browser will ask again) → she greets with the travel
   opener.
4. Say *"take me to the flight deals page"* → the status flashes
   `Acting: navigate_to_website…`, the page moves, she confirms aloud.
5. **The money shot**: open the same session link in a second window and
   repeat — both views move together while she narrates.
6. **End** the call when done (frees the slot; credits stop).

If any step fails, find the symptom in §8 — every failure we hit during
this build has a row.

### 6.5 The pages (optional)

Push to `main` → Pages publishes `site/`. On Pages there is no backend, so
`demo.html` needs a hosted mint server: `demo.html?api=https://your-host/api/session`.

### 6.6 Production hardening (beyond the demo)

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
   failure mode a demo can have.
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
   services (auto-restart, survive reboots — §6.2), and the
   **static ngrok domain** (same URL forever; without it, budget one
   Studio edit per reboot).

## 8. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "No SESSION_API_URL configured" | extension settings empty | Studio → Space → Extensions → settings (§6.3 step 4) |
| Clicking Call does nothing at all | script/module failed to load, or button stuck disabled (pre-0.2.0) | hard-refresh; check the red error text; verify version in Studio |
| Mint endpoint said no: HTTP 401/403 | bad API key on server.js | check `.env` / key scopes (`realtime:write` needed) |
| Mint 402 | out of credits / spend limit | `GET /api/credits`; sandbox = one-time credits |
| Mint 409 `avatar_not_ready` | avatar still preprocessing | poll `GET /api/avatars` until `status: "ready"` (§6.1 step 3) |
| Mint 409 `avatar_not_callable` | stream-only host (no idle loop) | call an avatar whose row has an idle loop |
| Sits in "connecting" forever | grant was wrapped/reshaped in transit | server must relay the platform body VERBATIM |
| Stuck "In line" forever | retrying without the ticket | the queue loop must resend `queueTicketId` every attempt |
| `NetworkError` / "Failed to fetch" on mint | tunnel URL is stale (reboot) or server down — demo path only | `./start-demo.sh`; set SESSION_API_URL to the URL it prints; bind a static domain (§6.2B) — or host the server (§6.2A) and this row never applies |
| Firefox: "Cross-Origin Request Blocked" | mint URL is `http://` (mixed content) | use the https tunnel URL |
| Panel says "No SESSION_API_URL configured" after a settings edit | settings are read at session start | close the session, start a fresh one |
| She is silent (video fine) | autoplay blocked the audio element | click once inside the panel; if a red message appears, follow it; verify v0.2.0+ in Studio |
| Mic never prompts / "Mic blocked" | permission denied for the extensions origin | allow the mic for the session origin, reload the session |
| She says the tool failed / "no params" error | session has no open tab (no start page) | give the Space a start page (§6.3 step 2); relocate only moves an existing tab |
| She never calls the tools | mint lacked `client_tools` | server.js must send `capabilities: ["client_tools"]` |
| Changed avatar, panel shows the wrong idle clip | the idle/poster pair wasn't updated | slugs don't derive from ids — copy the pair per avatar (§6.1 step 4) |
| Extension imports fail from GitHub | repo private | the importer needs a public repo |
| Pages site stale / 404 | workflow or Pages enablement | Actions → re-run; `configure-pages` needs `enablement: true` on a fresh repo |
| Mint fails "after a while" in the Space | the mint server and/or tunnel died | `systemctl --user status rta-server rta-ngrok`; restart with `./start-demo.sh` |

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

## Support, and what this guide does not include

- **Support**: support@webfuse.com for anything Webfuse (accounts,
  Spaces, extensions, the session API); [realtimeavatar.ai/docs](https://realtimeavatar.ai/docs) for
  anything on their side (keys, avatars, billing — their MCP server
  `npx -y realtime-avatar-mcp` is the fastest way for an agent to inspect
  your account).
- **Screenshots**: deliberately not faked — capture them on site when
  you run the runbook (Studio → Space → extension settings; the popup in
  a live session; the page moving on a navigation command). Blur every
  key, session id and tunnel URL.
- The guide assumes the repo as-is; if you fork it, change the Space,
  avatar or prompt, re-read §3.8 (version discipline) first.

*Built and debugged live against the platform in Nov–Dec 2026; every claim
in §7 is reproducible with the `repro-*.mjs` harnesses in the repo root
(`npm i --legacy-peer-deps && node repro-session.mjs`).*
