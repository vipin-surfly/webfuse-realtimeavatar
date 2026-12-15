// Render GUIDE.md → site/guide.html so the whole guide is browsable on
// GitHub Pages (the Pages site has no backend, so the HTML is committed).
// Regenerate after every GUIDE.md change:  npm run build:guide
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { marked } from "marked";

const ROOT = dirname(fileURLToPath(import.meta.url));
const md = readFileSync(join(ROOT, "GUIDE.md"), "utf8");
marked.setOptions({ gfm: true });
let body = marked.parse(md);

// markdown images of .mp4 render as <img> — swap for a real player
body = body.replace(
  /<img[^>]*src="([^"]*\.mp4)"[^>]*>/g,
  (m, src) =>
    `<video controls muted playsinline preload="metadata" src="${src}" style="width:100%;border:1px solid var(--border);border-radius:14px;background:#000;"></video>`,
);

// GUIDE.md paths are repo-root-relative ("site/assets/…") for GitHub's
// renderer — but Pages serves the *contents of site/* as its root, so
// strip the prefix: /site/assets/x.mp4 would 404 ("no video with
// supported format" in Firefox), /assets/x.mp4 is the real URL.
body = body.replace(/(src|href)="site\//g, '$1="');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>The complete guide — Webfuse × Realtime Avatar</title>
  <meta name="description" content="The complete FDE guide: Realtime Avatar portal setup, Webfuse Space configuration, the extension, the ops layer, bugs and troubleshooting.">
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='%230d1220'/><circle cx='16' cy='12' r='5' fill='%23e8b4ff'/><path d='M7 26c2-5 6-7 9-7s7 2 9 7' fill='%234da3ff'/></svg>">
  <style>
    :root {
      --bg: #0b0f1a; --card: #0f1626; --border: #1e2a3f;
      --text: #e8edf5; --soft: #8b96a8;
      --purple: #c99bff; --blue: #4da3ff; --green: #2ee6a8;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", Roboto, Helvetica, Arial, sans-serif;
      background: radial-gradient(1100px 500px at 85% -10%, rgba(201,155,255,0.06), transparent 60%),
                  radial-gradient(900px 500px at -10% 10%, rgba(77,163,255,0.06), transparent 60%),
                  var(--bg);
      color: var(--text); line-height: 1.65; min-height: 100vh;
    }
    nav {
      display: flex; align-items: center; gap: 12px;
      max-width: 900px; margin: 0 auto; padding: 20px 22px 0;
    }
    nav .brand { font-weight: 800; }
    nav .brand .x { color: var(--soft); font-weight: 500; }
    nav .spacer { flex: 1; }
    nav a { color: var(--soft); text-decoration: none; font-size: 13.5px; font-weight: 600; }
    nav a:hover { color: var(--text); }
    main { max-width: 900px; margin: 0 auto; padding: 18px 22px 80px; }
    article { background: var(--card); border: 1px solid var(--border); border-radius: 18px; padding: 34px 38px; }
    @media (max-width: 720px) { article { padding: 20px 18px; } }

    h1 { font-size: clamp(24px, 4vw, 34px); letter-spacing: -0.02em; line-height: 1.2; margin-bottom: 10px; }
    h2 { font-size: 21px; letter-spacing: -0.01em; margin: 42px 0 12px; padding-top: 18px; border-top: 1px solid var(--border); }
    h2:first-of-type { border-top: none; }
    h3 { font-size: 16.5px; color: var(--purple); margin: 26px 0 8px; }
    h4 { font-size: 14.5px; margin: 20px 0 6px; }
    p { margin: 10px 0; color: #cdd6e4; font-size: 15px; }
    a { color: var(--blue); }
    strong { color: var(--text); }
    em { color: var(--soft); }
    ul, ol { margin: 10px 0 10px 24px; }
    li { margin: 6px 0; color: #cdd6e4; font-size: 15px; }
    li > ul, li > ol { margin: 6px 0 0 18px; }
    code {
      font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12.5px;
      background: rgba(77,163,255,0.1); color: #a9cdf3;
      padding: 1.5px 6px; border-radius: 6px; word-break: break-word;
    }
    pre {
      background: #05070c; border: 1px solid var(--border); border-radius: 12px;
      padding: 16px 18px; overflow-x: auto; margin: 14px 0;
    }
    pre code { background: none; color: #b9c7da; padding: 0; font-size: 12px; line-height: 1.55; }
    table { border-collapse: collapse; width: 100%; margin: 14px 0; font-size: 13.5px; display: block; overflow-x: auto; }
    th, td { border: 1px solid var(--border); padding: 8px 12px; text-align: left; vertical-align: top; }
    th { background: rgba(232,237,245,0.04); color: var(--text); white-space: nowrap; }
    td { color: #cdd6e4; }
    td code { white-space: nowrap; }
    blockquote { border-left: 3px solid var(--purple); padding: 2px 0 2px 16px; margin: 14px 0; color: var(--soft); }
    hr { border: none; border-top: 1px solid var(--border); margin: 30px 0; }
    footer { text-align: center; color: var(--soft); font-size: 12.5px; padding: 0 22px 40px; }
    footer a { color: var(--soft); }
  </style>
</head>
<body>
  <nav>
    <span class="brand">Webfuse <span class="x">×</span> Realtime Avatar</span>
    <span class="spacer"></span>
    <a href="index.html">← landing</a>
    <a href="demo.html">Live demo</a>
    <a href="https://github.com/vipin-surfly/webfuse-realtimeavatar">GitHub</a>
  </nav>
  <main><article>${body}</article></main>
  <footer>
    Rendered from <a href="https://github.com/vipin-surfly/webfuse-realtimeavatar/blob/main/GUIDE.md">GUIDE.md</a> —
    regenerate with <code>npm run build:guide</code> ·
    <a href="https://realtimeavatar.ai">realtimeavatar.ai</a> ·
    <a href="https://webfuse.com">webfuse.com</a>
  </footer>
</body>
</html>
`;

writeFileSync(join(ROOT, "site", "guide.html"), html);
console.log(`site/guide.html written (${(html.length / 1024).toFixed(0)} KB)`);
