// Join the real Webfuse session in Chromium (fake mic, autoplay allowed),
// click Call in the floating popup, and inspect the audio pipeline:
// does the remote audio track subscribe, attach, and actually PLAY?
import { chromium } from "playwright-core";

const SESSION_URL = process.env.SESSION_URL || "https://webfu.se/+realtime-avatar-poc/";

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const context = await browser.newContext();
const page = await context.newPage();
const logs = [];
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`));
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));

await page.goto(SESSION_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(9000); // session boots, popup floats

// the detached popup lives somewhere: find #call across all pages/frames
async function findPopup() {
  const pages = context.pages();
  for (const p of pages) {
    for (const f of p.frames()) {
      const n = await f.locator("#call").count().catch(() => 0);
      if (n) return f;
    }
  }
  return null;
}

const audioProbe = (frame) => frame.evaluate(() => {
  const a = document.getElementById("remoteAudio");
  if (!a) return { exists: false };
  const tracks = a.srcObject ? a.srcObject.getAudioTracks().map((t) => ({
    muted: t.muted, ready: t.readyState, label: t.label,
  })) : null;
  return {
    exists: true, hasSrcObject: !!a.srcObject, paused: a.paused, mutedEl: a.muted,
    volume: a.volume, currentTime: Number(a.currentTime.toFixed(1)),
    readyState: a.readyState, tracks,
  };
}).catch((e) => ({ evalError: String(e).slice(0, 200) }));

let frame = await findPopup();
if (!frame) {
  console.log("POPUP NOT FOUND. pages:", context.pages().map((p) => p.url()));
  const main = context.pages()[0];
  console.log("main page frames:", main.frames().map((f) => f.url()));
  console.log("body snippet:", (await main.locator("body").innerText().catch(() => "?")).slice(0, 500));
  await browser.close();
  process.exit(0);
}

console.log("popup frame:", frame.url().slice(0, 100));
console.log("initial status:", await frame.locator("#status").textContent().catch(() => "?"));

await frame.locator("#call").click().catch((e) => console.log("click failed:", e.message));

let live = false, lastAudio = null;
for (let i = 0; i < 15; i++) {
  await page.waitForTimeout(2000);
  const st = await frame.locator("#status").textContent().catch(() => "?");
  lastAudio = await audioProbe(frame);
  const errText = await frame.locator("#err").textContent().catch(() => "");
  const errVisible = await frame.locator("#err").isVisible().catch(() => false);
  console.log(`t=${(i + 1) * 2}s status="${st}" audio=${JSON.stringify(lastAudio)}${errVisible ? ` ERR="${errText}"` : ""}`);
  if (st.startsWith("Live")) { live = true; break; }
}

if (live) {
  // let her speak (initial_say), watch audio element actually advance
  const a1 = await audioProbe(frame);
  await page.waitForTimeout(4000);
  const a2 = await audioProbe(frame);
  console.log("audio after 4s more:", JSON.stringify(a2));
  console.log("currentTime advanced:", a1.currentTime, "->", a2.currentTime, "(advancing = playing)");
  await frame.locator("#stop").click().catch(() => {});
  await page.waitForTimeout(1500);
}
console.log("final status:", await frame.locator("#status").textContent().catch(() => "?"));
console.log("--- console tail ---");
for (const l of logs.slice(-30)) console.log(l);
await browser.close();
