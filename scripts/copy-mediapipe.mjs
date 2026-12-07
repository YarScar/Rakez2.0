// Copies the MediaPipe hand-tracking runtime into public/ so the camera games load it
// from this app instead of a third-party CDN. Runs after `npm install`.
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const from = join("node_modules", "@mediapipe", "hands");
const to = join("public", "mediapipe");
if (!existsSync(from)) process.exit(0);
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from)) {
  if (/\.(js|wasm|data|binarypb|tflite)$/.test(f) && f !== "index.d.ts") cpSync(join(from, f), join(to, f));
}
