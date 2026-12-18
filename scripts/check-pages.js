import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = ".work/pages";
const html = readFileSync(join(root, "index.html"), "utf8");
const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
assert.ok(
  assets.some((path) => path.endsWith(".js")),
  "missing Pages JavaScript",
);
assert.ok(
  assets.every((path) => path.startsWith("./")),
  "assets must work below /ahoshogi/",
);
for (const path of assets) assert.ok(statSync(join(root, path)).isFile());
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
assert.ok(!files.some((e) => /yaneuraou|chinpansy|chobo|mini\.asset/i.test(e.name)));
const bytes = files.reduce((sum, e) => sum + statSync(join(e.parentPath, e.name)).size, 0);
assert.ok(bytes < 320 * 1024, "Othello-only Pages output exceeded 320 KiB");
console.log("GitHub Pages: " + files.length + " files, " + bytes + " bytes (uncompressed)");
