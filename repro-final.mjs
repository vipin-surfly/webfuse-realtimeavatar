// THE decisive test: in a session that HAS a co-browsed tab, does the
// popup's relocate() (the avatar's navigate_to_website hand) move it?
import { chromium } from "playwright-core";

const JOIN_URL = process.env.JOIN_URL || "https://webfu.se/s20Ih68a07kpSTu0aVVTdqjgNQ?url=https%3A%2F%2Fexample.com";

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(JOIN_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(12000);

let frame = null;
for (const p of context.pages()) {
  for (const f of p.frames()) {
    if (await f.locator("#call").count().catch(() => 0)) { frame = f; break; }
  }
  if (frame) break;
}
if (!frame) { console.log("popup not found"); await browser.close(); process.exit(0); }

const result = await frame.evaluate(async () => {
  const ws = browser.webfuseSession;
  const out = {};
  const j = (v) => { try { return JSON.parse(JSON.stringify(v)); } catch { return String(v); } };
  try { out.tabsBefore = j(await ws.getTabs()); } catch (e) { out.tabsBefore = "ERR " + String(e).slice(0, 100); }

  // exactly what her navigate_to_website tool does:
  let target = "https://www.iana.org/help/example-domains";
  if (!/^https?:\/\//i.test(target)) target = "https://" + target;
  try {
    const r = await ws.relocate(target);
    out.relocateResult = j(r);
  } catch (e) {
    out.relocateError = String(e).slice(0, 250);
  }
  await new Promise((r) => setTimeout(r, 6000));
  try { out.tabsAfter = j(await ws.getTabs()); } catch (e) { out.tabsAfter = "ERR " + String(e).slice(0, 100); }
  return out;
});
console.log(JSON.stringify(result, null, 2));
console.log("--- frames:", page.frames().map((f) => f.url().slice(0, 85)));
await browser.close();
