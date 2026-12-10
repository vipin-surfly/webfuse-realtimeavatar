// Realtime Avatar × Webfuse — the avatar with hands.
//
// The visitor opens a Webfuse session (the Space link). This extension puts
// a floating panel with a LIVE AVATAR on every page of that session. One
// click mints a realtime call (through server.js — the API key never reaches
// this browser), the room connects over LiveKit, and the page registers the
// avatar's client tools: functions SHE can call mid-conversation that act on
// the co-browsed session —
//
//   navigate_to_website → browser.webfuseSession.relocate(url)
//   get_current_page    → last-known URL + title of the shared page
//
// so the character can drive the browser every participant is watching,
// while narrating what she does. Voice and video run participant-local; the
// co-browsed page moves for everyone.
//
// The SDK is vendored at ./vendor/avatar-sdk.mjs (livekit-client +
// realtime-avatar /tools + /browser, esbuild-bundled) — no CDN at runtime.
// Loaded dynamically so a load failure is VISIBLE in the panel, not a dead
// button, and any page-level error surfaces the same way.
const surface = (msg) => {
  const el = document.getElementById("err");
  if (el) { el.style.display = "block"; el.textContent = msg; }
};
window.addEventListener("error", (e) => surface(`Script error: ${e.message}`));
window.addEventListener("unhandledrejection", (e) => surface(`Unhandled error: ${e.reason?.message || e.reason}`));

let SDK;
try {
  SDK = await import("./vendor/avatar-sdk.mjs");
} catch (e) {
  surface(`The vendored SDK failed to load: ${e.message}`);
  throw e;
}
const {
  Room,
  RoomEvent,
  Track,
  attachAvatarTools,
  ToolRegistrationError,
  prepareAvatarRoom,
  attachBoomerangPlayback,
  checkVideoSupport,
  enableMicrophone,
} = SDK;

/* ------------------------------ elements ------------------------------ */

const dot = document.getElementById("dot");
const titleEl = document.getElementById("title");
const statusEl = document.getElementById("status");
const overlay = document.getElementById("overlay");
const callBtn = document.getElementById("call");
const callLabel = document.getElementById("callLabel");
const hintEl = document.getElementById("hint");
const errBox = document.getElementById("err");
const posterEl = document.getElementById("poster");
const idleEl = document.getElementById("idleTrack");
const liveEl = document.getElementById("liveTrack");
const statsEl = document.getElementById("stats");
const toolsNote = document.getElementById("toolsNote");
const stopBtn = document.getElementById("stop");
const remoteAudio = document.getElementById("remoteAudio");

// Her voice: an explicit <audio> element we control. livekit-client's
// hidden auto-attached elements can be silently killed by autoplay policy
// in a popup context; attaching ourselves + play() with a caught rejection
// turns "she is silent" into a visible, actionable message.
function attachRemoteAudio(track) {
  try {
    track.attach(remoteAudio);
  } catch (e) {
    console.warn("[avatar] audio attach failed", e);
  }
  const p = remoteAudio.play();
  if (p && p.catch) {
    p.catch((e) => {
      showError(
        "Her audio was blocked by the browser. Click anywhere inside this panel once, then speak — audio should start.",
      );
    });
  }
}
// a click inside the panel is a user gesture: retry a blocked play
document.body.addEventListener("click", () => {
  if (remoteAudio.paused && remoteAudio.srcObject) {
    remoteAudio.play().catch(() => {});
  }
});

/* --------------------------- extension env ---------------------------- */

// Extension settings (Webfuse Studio → Space → Extensions → settings):
//   SESSION_API_URL — the mint server (server.js). Required.
//   AVATAR_ID       — which avatar to call. Default seed-rin-ashfall.
//   IDLE_VIDEO_URL / POSTER_URL — the avatar's idle clip + portrait.
function extEnv() {
  return (typeof browser !== "undefined" && browser.webfuseSession && browser.webfuseSession.env) || {};
}
const ENV = extEnv();
const SESSION_API_URL = (ENV.SESSION_API_URL || "").trim();
const AVATAR_ID = (ENV.AVATAR_ID || "seed-rin-ashfall").trim();
const IDLE_VIDEO_URL = (ENV.IDLE_VIDEO_URL || "").trim();
const POSTER_URL = (ENV.POSTER_URL || "").trim();

// The release endpoint is the mint endpoint with the last path segment
// swapped: /api/session → /api/release (how server.js routes them).
const RELEASE_API_URL = SESSION_API_URL.replace(/\/api\/session\/?$/, "/api/release");

/* ------------------------------- state -------------------------------- */

let running = false;
let room = null;
let prepared = null;
let boomerang = null;
let registration = null;
let sessionId = null;
let maxSeconds = null;
let startedAt = 0;
let statsTimer = null;
let wfSessionId = null;

// Last-known page of the co-browsed session. The URL comes from our own
// relocate() results; the title from the page_info session event.
const pageCache = { url: null, title: null };

function setStatus(text, cls) {
  statusEl.textContent = text;
  dot.className = "dot" + (cls ? " " + cls : "");
}

function showError(msg) {
  errBox.style.display = "block";
  errBox.textContent = msg;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------ the mint ------------------------------ */

// Mint through server.js, handling the queue: a 429 whose body carries
// queue_ticket_id is a PLACE IN LINE, not an error — retry WITH the ticket
// (a retry without it mints a fresh ticket and the position never advances).
async function mintCall() {
  const body = { avatarId: AVATAR_ID };
  for (let attempt = 0; attempt < 30; attempt++) {
    const res = await fetch(SESSION_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let j = {};
    try { j = JSON.parse(text); } catch {}
    if (res.status === 429 && j.queue_ticket_id) {
      body.queueTicketId = j.queue_ticket_id;
      setStatus(`In line — position ${j.queue_position ?? "…"}`);
      await sleep(Math.min(Number(j.recommended_retry_ms) || 3000, 10000));
      continue;
    }
    if (!res.ok) {
      const why = j.error || j.message || `HTTP ${res.status}`;
      throw new Error(`The mint endpoint said no: ${why}`);
    }
    // The grant must reach the room byte-for-byte — a wrapped grant never
    // connects (it sits in "connecting" with no error). Validate the two
    // fields we need and hand the rest through untouched.
    if (!j.livekit_url || !j.participant_token) {
      throw new Error(
        "The mint endpoint returned no LiveKit grant (livekit_url / participant_token missing). " +
          "Make sure server.js relays the platform response VERBATIM.",
      );
    }
    return j;
  }
  throw new Error("Still in line after many tries — try again later.");
}

async function releaseCall(reason) {
  if (!sessionId || !RELEASE_API_URL || !/\/api\/release$/.test(RELEASE_API_URL)) return;
  try {
    await fetch(RELEASE_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, reason: reason || "manual" }),
    });
  } catch { /* best-effort: the idle timeout frees the slot anyway */ }
}

/* ------------------------- the avatar's hands -------------------------- */

// Client tools: declared in this page AFTER the room connects, called by
// the character mid-conversation. Executed here, in the participant's
// browser, against the live co-browsed session. Every tool has 2.5 s to
// return (TOOL_DEADLINE_MS) — relocate() is fast, so it fits.
const TOOLS = {
  navigate_to_website: {
    description:
      "Navigate the shared co-browsing session browser to a URL. Use whenever the user asks to go to, open or visit a website or page.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "The URL to open; https:// is added automatically if missing" },
      },
      required: ["url"],
    },
    execute: async ({ url }) => {
      let target = String(url || "").trim();
      if (!target) return { ok: false, error: "no url given" };
      // LLMs pass scheme-less URLs ("google.com") — relocate() needs a real one
      if (!/^https?:\/\//i.test(target)) target = "https://" + target;
      if (typeof browser === "undefined" || !browser.webfuseSession?.relocate) {
        return { ok: false, error: "not running inside a Webfuse session" };
      }
      const r = await browser.webfuseSession.relocate(target).catch((e) => {
        // a tab-less session (no start page) fails with a misleading
        // "relocate with no params" error — translate it for the character
        throw new Error(
          String(e).includes("no params")
            ? "the shared browser has no page open yet — the user should open the session's start page first"
            : String(e),
        );
      });
      pageCache.url = (r && r.url) || target;
      return { ok: true, url: pageCache.url };
    },
  },
  get_current_page: {
    description: "Get the URL and title of the page currently open in the shared session browser.",
    parameters: { type: "object", properties: {} },
    execute: async () => {
      const info = { url: pageCache.url, title: pageCache.title };
      try {
        if (typeof browser !== "undefined" && typeof browser.webfuseSession.getTabs === "function") {
          const tabs = await browser.webfuseSession.getTabs();
          const active = (tabs || []).find((t) => t && (t.active || t.isActive)) || (tabs || [])[0];
          if (active) {
            if (active.url) info.url = active.url;
            if (active.title) info.title = active.title;
          }
        }
      } catch { /* fall back to the cache */ }
      return info;
    },
  },
};

async function registerTools() {
  const opts = {
    onInvoke: (name, args) => {
      setStatus(`Acting: ${name}…`, "live");
      console.log("[avatar tool]", name, args);
    },
    onResult: (ev) => {
      setStatus(ev.ok ? "Live" : "Live (tool failed)", "live");
      console.log("[avatar tool result]", ev);
    },
  };
  try {
    return await attachAvatarTools(room, TOOLS, opts);
  } catch (e) {
    if (e instanceof ToolRegistrationError && e.retryable) {
      // The agent may still be arming its side (or the mint lacked
      // client_tools) — indistinguishable from one attempt. Retry once.
      await sleep(2000);
      return await attachAvatarTools(room, TOOLS, opts);
    }
    throw e;
  }
}

/* -------------------------------- start -------------------------------- */

async function start() {
  callBtn.disabled = true;
  callLabel.textContent = "…";
  errBox.style.display = "none";
  try {
    if (!SESSION_API_URL) {
      showError(
        "No SESSION_API_URL configured. Set it in this extension's settings (Webfuse Studio → Space → Extensions → Realtime Avatar → settings) to your server.js URL.",
      );
      setStatus("Not configured", "err");
      return;
    }

    // Billed video — check before minting.
    const vs = checkVideoSupport();
    if (!vs.supported) {
      showError(`Video will not play here: ${vs.message}`);
      setStatus("No video", "err");
      return;
    }

    setStatus("Minting session…");
    const grant = await mintCall();
    sessionId = grant.session_id || null;
    maxSeconds = Number(grant.max_session_seconds) || null;

    setStatus("Connecting…");
    room = new Room();
    // receiver cushion for the avatar's streams (the SDK's own direct-drive
    // recommendation: ~0.5 s buys smooth 25 fps over the public internet)
    prepared = prepareAvatarRoom(room);

    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Video) {
        boomerang?.stop();
        posterEl.style.display = "none";
        idleEl.style.display = "none";
        liveEl.style.visibility = "visible";
        track.attach(liveEl);
      } else if (track.kind === Track.Kind.Audio) {
        attachRemoteAudio(track);
      }
    });
    room.on(RoomEvent.Disconnected, () => {
      if (running) onEnded("disconnected");
    });
    room.on(RoomEvent.MediaDevicesError, (e) => {
      console.warn("[avatar] media device error", e);
    });

    await room.connect(grant.livekit_url, grant.participant_token);

    // Microphone: the mic runs in the participant's own browser; only the
    // co-browsed PAGE is shared (the avatar call itself is not).
    setStatus("Mic… — allow the microphone when the browser asks");
    const mic = await enableMicrophone(room);
    if (!mic.ok) {
      showError(`${mic.message} — ${mic.hint}`);
      setStatus("Mic blocked", "err");
      await teardown("manual");
      return;
    }

    // The tool plane: registered over RPC after connect. attachAvatarTools
    // waits for the agent itself, so no timing guess is needed here.
    setStatus("Arming tools…");
    try {
      registration = await registerTools();
      if (registration.rejected.length) {
        toolsNote.style.display = "inline-block";
        toolsNote.textContent = `tools rejected: ${registration.rejected.map((r) => r.name).join(", ")}`;
      }
    } catch (e) {
      toolsNote.style.display = "inline-block";
      toolsNote.textContent = e?.retryable === false ? "tool plane refused — check client_tools on the mint" : "tools: " + (e.message || e);
    }

    running = true;
    startedAt = Date.now();
    overlay.hidden = true;
    stopBtn.style.display = "inline-block";
    setStatus("Live", "live");
    statsTimer = setInterval(updateStats, 1000);
    updateStats();
  } catch (e) {
    showError(e.message || String(e));
    await teardown("failed");
    setStatus("Failed", "err");
  } finally {
    // the button ALWAYS comes back — a stuck-disabled Call button reads
    // as "nothing happens" on the next click
    callBtn.disabled = false;
    callLabel.textContent = "Call";
  }
}

/* --------------------------- teardown / stats -------------------------- */

async function teardown(reason) {
  running = false;
  if (statsTimer) clearInterval(statsTimer);
  registration?.dispose();
  registration = null;
  prepared?.detach();
  prepared = null;
  try { await room?.disconnect(); } catch {}
  room = null;
  // free the slot — capacity nobody else can use while we hold it
  releaseCall(reason);
  onEndedUI();
}

function onEnded(reason) {
  running = false;
  if (statsTimer) clearInterval(statsTimer);
  registration?.dispose();
  registration = null;
  prepared?.detach();
  prepared = null;
  room = null;
  releaseCall(reason === "disconnected" ? "disconnected" : "manual");
  onEndedUI();
}

function onEndedUI() {
  overlay.hidden = false;
  stopBtn.style.display = "none";
  liveEl.style.visibility = "hidden";
  liveEl.srcObject = null;
  posterEl.style.display = "";
  idleEl.style.display = "";
  if (IDLE_VIDEO_URL) boomerang = attachBoomerangPlayback(idleEl);
  setStatus("Ended");
  updateStats();
}

function updateStats() {
  const parts = [];
  if (running) {
    const s = Math.floor((Date.now() - startedAt) / 1000);
    const mm = Math.floor(s / 60), ss = String(s % 60).padStart(2, "0");
    parts.push(`${mm}:${ss}`);
    if (maxSeconds) parts.push(`${Math.max(0, maxSeconds - s)}s left`);
  }
  if (sessionId) parts.push(`call ${String(sessionId).slice(0, 8)}…`);
  if (wfSessionId) parts.push(`wf ${String(wfSessionId).slice(0, 8)}…`);
  statsEl.textContent = parts.join(" · ");
}

// If the popup goes away mid-call, release the slot from beyond the grave.
window.addEventListener("pagehide", () => {
  if (running && sessionId && /\/api\/release$/.test(RELEASE_API_URL)) {
    navigator.sendBeacon(
      RELEASE_API_URL,
      new Blob([JSON.stringify({ sessionId, reason: "page_hide" })], { type: "application/json" }),
    );
  }
});

/* ------------------------------- wiring -------------------------------- */

callBtn.addEventListener("click", () => { if (!running) start(); });
stopBtn.addEventListener("click", () => teardown("manual"));

// Idle presentation: poster first, then the idle clip in a seamless
// forward-then-reverse loop (idle generations don't wrap seamlessly
// themselves — the boomerang drive is what makes ANY clip loop).
if (POSTER_URL) posterEl.src = POSTER_URL;
if (IDLE_VIDEO_URL) {
  idleEl.src = IDLE_VIDEO_URL;
  boomerang = attachBoomerangPlayback(idleEl);
} else {
  idleEl.style.display = "none";
}

// Which Webfuse session are we floating in? (Display only.) Also track the
// co-browsed page's title — the URL is cached on relocate().
(async () => {
  try {
    if (typeof browser !== "undefined" && browser.webfuseSession?.getSessionInfo) {
      const info = await browser.webfuseSession.getSessionInfo();
      wfSessionId = info.sessionId || info.session_id || null;
      updateStats();
    }
    if (typeof browser !== "undefined" && browser.webfuseSession?.on) {
      browser.webfuseSession.on("page_info", (a, b) => {
        const ev = b && typeof b === "object" ? b : a;
        if (ev && ev.title) pageCache.title = ev.title;
      });
    }
  } catch { /* session info is cosmetic — ignore failures */ }
})();
