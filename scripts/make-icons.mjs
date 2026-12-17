// Generates the application icon placeholder (build/icon.png, 512x512) using the app's navy/teal palette.
// Run with: npm run icons. The PNG is used by electron-builder for the installer, portable build and window.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas } from "@napi-rs/canvas";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "build", "icon.png");
const S = 512;
const c = createCanvas(S, S);
const ctx = c.getContext("2d");
const grad = ctx.createLinearGradient(0, 0, S, S);
grad.addColorStop(0, "#0f2a4a");
grad.addColorStop(1, "#0b5f6b");
ctx.fillStyle = grad;
roundRect(ctx, 24, 24, S - 48, S - 48, 96);
ctx.fill();
// document sheet
ctx.fillStyle = "#f7fbff";
roundRect(ctx, 128, 96, 256, 320, 28);
ctx.fill();
ctx.fillStyle = "#9fb8cc";
for (let i = 0; i < 4; i++) ctx.fillRect(168, 170 + i * 46, 176 - (i === 3 ? 60 : 0), 14);
// check badge
ctx.beginPath();
ctx.arc(352, 352, 84, 0, Math.PI * 2);
ctx.fillStyle = "#14b8a6";
ctx.fill();
ctx.strokeStyle = "#ffffff";
ctx.lineWidth = 24;
ctx.lineCap = "round";
ctx.lineJoin = "round";
ctx.beginPath();
ctx.moveTo(316, 352);
ctx.lineTo(344, 380);
ctx.lineTo(392, 326);
ctx.stroke();
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, c.toBuffer("image/png"));
console.log(`Wrote ${path.relative(root, out)} (${S}x${S})`);

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
