// The one import surface for the extension popup and the demo page.
//
// realtime-avatar's browser-safe entries (`/tools`, `/browser`) plus the
// livekit-client version they are pinned against, bundled by esbuild into a
// single local file — the same "no CDN at runtime" approach as the other
// Webfuse FDE guides (webfuse-livekit vendored livekit-client the same way).
// Regenerate with:  npm install && npm run build:vendor
export * from "livekit-client";
export * from "realtime-avatar/tools";
export * from "realtime-avatar/browser";
