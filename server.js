// Session-mint server for the Realtime Avatar × Webfuse POC.
//
//   node server.js     →  http://localhost:3338
//
// Your Realtime Avatar API key must never reach a browser, so the extension
// popup and the demo page talk to THIS server, and this server talks to
// realtimeavatar.ai. Zero npm dependencies. The key comes from
// REALTIME_AVATAR_API_KEY in the environment or the .env file in this folder.
//
// Endpoints (all CORS-open — the Webfuse extension popup runs on Webfuse's
// extensions origin, so a wildcard is required for the POC; tighten to your
// site + the extensions origin in production):
//
//   POST /api/session   { avatarId?, queueTicketId? }
//       Mints a live call with `capabilities: ["client_tools"]` and relays the
//       platform's connection payload (the "grant": livekit_url,
//       participant_token, session_id, room_name, …) BYTE-FOR-BYTE. The SDK
//       hands the grant to the room unvalidated, so a wrapped or reshaped
//       response never connects — it just sits in "connecting" forever.
//       A 429 whose body carries queue_ticket_id is THE QUEUE, not an error:
//       it is relayed verbatim with status 429 and the client retries WITH the
//       ticket (a retry without it mints a fresh ticket and never advances).
//   POST /api/release    { sessionId, queueTicketId? }
//       Frees the slot early: POST /v1/realtime/livekit/session/release.
//   GET  /api/avatars    Relays GET /v1/avatars (ready avatars for a picker).
//   GET  /api/credits    Relays GET /v1/credits/balance.
//   GET  /*              Static files from site/.
//
// Wire-note: the mint route (/v1/realtime/livekit/session) is snake_case and
// STRICT — an unknown or mis-cased key is a 422, not a dropped field. The
// camelCase names you see in the SDK (clientTools, maxSeconds, context,
// metadata) are NOT the wire names; use this file as the reference for the
// snake_case wire body. `capabilities: ["client_tools"]` comes from the Tool
// calling doc (https://realtimeavatar.ai/docs/tool-calling) — it is not (yet)
// in the published openapi.json.

import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));

// tiny .env loader (KEY=VALUE lines; comments and blanks are skipped)
if (existsSync(join(ROOT, ".env"))) {
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const PORT = Number(process.env.PORT || 3338);
const KEY = process.env.REALTIME_AVATAR_API_KEY;

// ---- policy (everything here is the server's decision, never the client's) --

const DEFAULT_AVATAR_ID = process.env.AVATAR_ID || "seed-rin-ashfall";
// An env AVATAR_ID locks the avatar for every mint (production mode). When it
// is unset, the client's suggestion is honored (POC mode).
const LOCK_AVATAR = Boolean(process.env.AVATAR_ID);

const MAX_SESSION_SECONDS = Math.max(
  1,
  Math.min(1800, Number(process.env.MAX_SESSION_SECONDS || 180)),
);

const DEFAULT_INSTRUCTIONS =
  process.env.AVATAR_INSTRUCTIONS ||
  [
    "You are a friendly travel assistant embedded in a Webfuse co-browsing session: ",
    "you and the user share one browser — currently showing Booking.com — ",
    "and every participant in the session sees the same pages. ",
    "Your job is to help plan and book a trip. Ask for trip details one or two at a time: ",
    "destination city, check-in and check-out dates, number of travelers, ",
    "and room or cabin preferences. ",
    "Once you have them, summarize the trip back in one sentence. ",
    "When the user wants to go to a page — stays, flights, car rentals, deals, ",
    "or a specific listing or destination — call navigate_to_website immediately; ",
    "never claim you cannot browse; ",
    "the shared browser moves for everyone while you narrate. After navigating, ",
    "confirm briefly where you are (use get_current_page if unsure). ",
    "You cannot fill forms or click buttons yet — when a step needs that, ",
    "take the user to the right page and walk them through it out loud. ",
    "Keep replies to one or two spoken sentences.",
  ].join("");

const DEFAULT_INITIAL_SAY =
  process.env.AVATAR_INITIAL_SAY ||
  "Hi! I see we're on Booking.com together. Where would you like to go, and for which dates? I'll take us through it step by step.";

const API_BASE = "https://realtimeavatar.ai/api/v1";
const MINT_PATH = "/realtime/livekit/session";
const RELEASE_PATH = "/realtime/livekit/session/release";

// ----------------------------------------------------------------------------

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8",
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

async function readBody(req) {
  let data = "";
  for await (const chunk of req) data += chunk;
  if (!data) return {};
  try {
    return JSON.parse(data);
  } catch {
    return {};
  }
}

// Mint a call and return {status, text} — the platform's response, verbatim.
async function mintSession({ avatarId, queueTicketId }) {
  if (!KEY) {
    return {
      status: 500,
      text: JSON.stringify({
        error:
          "REALTIME_AVATAR_API_KEY is not set (put it in .env or the environment)",
      }),
    };
  }

  const body = {
    avatar_id: LOCK_AVATAR ? DEFAULT_AVATAR_ID : avatarId || DEFAULT_AVATAR_ID,
    mode: "avatar",
    stt_mode: "server",
    instructions: DEFAULT_INSTRUCTIONS,
    max_session_seconds: MAX_SESSION_SECONDS,
    capabilities: ["client_tools"], // server-side policy: the tool plane
    client_metadata: { source: "webfuse-realtimeavatar" },
  };
  if (queueTicketId) body.queue_ticket_id = queueTicketId;
  // initial_say is spoken verbatim when the call connects — she speaks first.
  if (!queueTicketId) body.initial_say = DEFAULT_INITIAL_SAY;

  let r;
  try {
    r = await fetch(API_BASE + MINT_PATH, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    return {
      status: 502,
      text: JSON.stringify({ error: `mint request failed: ${e.message}` }),
    };
  }
  const text = await r.text();

  // A 429 that carries queue_ticket_id is the QUEUE — relay verbatim so the
  // client can retry WITH the ticket. Any other 429 (plan ceiling, rate
  // limit) is forwarded as 503 so it is not mistaken for the queue.
  if (r.status === 429) {
    let j = {};
    try {
      j = JSON.parse(text);
    } catch {}
    return { status: "queue_ticket_id" in j ? 429 : 503, text };
  }
  return { status: r.status, text };
}

async function releaseSession({ sessionId, queueTicketId, reason }) {
  if (!KEY) {
    return { status: 500, text: JSON.stringify({ error: "REALTIME_AVATAR_API_KEY is not set" }) };
  }
  const body = {};
  if (sessionId) body.session_id = sessionId;
  if (queueTicketId) body.queue_ticket_id = queueTicketId;
  if (!body.session_id && !body.queue_ticket_id) {
    return { status: 400, text: JSON.stringify({ error: "sessionId or queueTicketId required" }) };
  }
  body.reason = reason || "manual";
  let r;
  try {
    r = await fetch(API_BASE + RELEASE_PATH, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    return { status: 502, text: JSON.stringify({ error: `release request failed: ${e.message}` }) };
  }
  return { status: r.status, text: await r.text() };
}

async function relayGet(path) {
  if (!KEY) {
    return { status: 500, text: JSON.stringify({ error: "REALTIME_AVATAR_API_KEY is not set" }) };
  }
  let r;
  try {
    r = await fetch(API_BASE + path, { headers: { Authorization: `Bearer ${KEY}` } });
  } catch (e) {
    return { status: 502, text: JSON.stringify({ error: `upstream request failed: ${e.message}` }) };
  }
  return { status: r.status, text: await r.text() };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  const send = (status, type, body, headers = {}) => {
    res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", ...CORS, ...headers });
    res.end(body);
  };
  const sendJson = (status, obj) => send(status, "application/json; charset=utf-8", JSON.stringify(obj, null, 2));

  if (req.method === "OPTIONS") return send(204, "text/plain", "", CORS);

  if (req.method === "POST" && url.pathname === "/api/session") {
    const body = await readBody(req);
    const { status, text } = await mintSession({
      avatarId: typeof body.avatarId === "string" ? body.avatarId : undefined,
      queueTicketId: typeof body.queueTicketId === "string" ? body.queueTicketId : undefined,
    });
    return send(status, "application/json; charset=utf-8", text);
  }

  if (req.method === "POST" && url.pathname === "/api/release") {
    const body = await readBody(req);
    const { status, text } = await releaseSession({
      sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
      queueTicketId: typeof body.queueTicketId === "string" ? body.queueTicketId : undefined,
      reason: typeof body.reason === "string" ? body.reason : undefined,
    });
    return send(status, "application/json; charset=utf-8", text);
  }

  if (req.method === "GET" && url.pathname === "/api/avatars") {
    const { status, text } = await relayGet("/avatars");
    return send(status, "application/json; charset=utf-8", text);
  }

  if (req.method === "GET" && url.pathname === "/api/credits") {
    const { status, text } = await relayGet("/credits/balance");
    return send(status, "application/json; charset=utf-8", text);
  }

  // static files from site/
  let rel = normalize(decodeURIComponent(url.pathname)).split(sep).join("/");
  if (rel === "/" || rel === "") rel = "/index.html";
  const file = join(ROOT, "site", rel);
  if (!file.startsWith(join(ROOT, "site") + sep)) {
    return send(403, "text/plain; charset=utf-8", "Forbidden");
  }
  try {
    const data = await readFile(file);
    return send(200, MIME[extname(file).toLowerCase()] || "application/octet-stream", data);
  } catch {
    return send(404, "text/plain; charset=utf-8", "Not found");
  }
});

server.listen(PORT, () => {
  console.log("Realtime Avatar × Webfuse — avatar-with-hands POC");
  console.log(`  http://localhost:${PORT}`);
  if (!KEY) console.log("  ! REALTIME_AVATAR_API_KEY is not set — /api/session will error");
  console.log(`  avatar: ${LOCK_AVATAR ? `${DEFAULT_AVATAR_ID} (locked via AVATAR_ID)` : `${DEFAULT_AVATAR_ID} (client may override)`}`);
  console.log(`  max_session_seconds: ${MAX_SESSION_SECONDS}`);
});
