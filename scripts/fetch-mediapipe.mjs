// Self-hosts MediaPipe Tasks Vision for the quick preview: copies the WASM runtime from node_modules and downloads the two model files
// into public/mediapipe (served from our own origin, so the shopper's browser never calls a third party). Run once after `npm install`:
//   node scripts/fetch-mediapipe.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "public", "mediapipe");
fs.mkdirSync(path.join(out, "wasm"), { recursive: true });
fs.mkdirSync(path.join(out, "models"), { recursive: true });

const wasmSrc = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
for (const f of fs.readdirSync(wasmSrc)) fs.copyFileSync(path.join(wasmSrc, f), path.join(out, "wasm", f));

const models = {
  "face_landmarker.task": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
  "hand_landmarker.task": "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
};
for (const [name, url] of Object.entries(models)) {
  const dest = path.join(out, "models", name);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1e6) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  console.log("downloaded", name);
}
console.log("MediaPipe files ready in public/mediapipe");
