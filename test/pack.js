// Inspect exactly what a root-directory publish would include, without another install or prepack.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import models from "../src/mahjong/models.json" with { type: "json" };

const [pkg] = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8" }),
);
assert.equal(pkg.name, "ahoshogi");
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
assert.equal(pkg.version, process.argv[2] ?? manifest.version);
const files = new Set(pkg.files.map((file) => file.path));
for (const file of [
  "LICENSE",
  "dist/index.js",
  "dist/index.d.ts",
  "dist/reversi/index.js",
  "dist/mahjong/index.js",
  "dist/mahjong/index.d.ts",
  "dist/mahjong/sdk/mikiri.wasm",
  ...Object.keys(models).map((key) => `dist/mahjong/models/${key}.mikiriq`),
  "licenses/MIAI-MODEL-LICENSE.txt",
  "dist/reversi/index.d.ts",
  "dist/reversi/browser.js",
  "dist/reversi/node.js",
  "dist/assets/reversi-wasm.asset.js",
  "dist/assets/reversi-model.asset.js",
  "dist/assets/reversi-worker.asset.js",
  "dist/assets/worker.asset.js",
  "dist/assets/engine.asset.js",
  "dist/assets/scaled.asset.js",
  "dist/assets/2048.asset.js",
  "dist/assets/4096.asset.js",
  "dist/assets/glue.asset.js",
  "dist/assets/pthread.asset.js",
  "dist/yaneuraou/browser.js",
  "dist/yaneuraou/node-worker.js",
  ...[2048, 4096].flatMap((width) => [
    `dist/yaneuraou/native/${width}/yaneuraou.cjs`,
    `dist/yaneuraou/native/${width}/yaneuraou.wasm`,
  ]),
  ...[
    "LICENSE",
    "README.md",
    "build.sh",
    "toolchains.env",
    "upstream-revision.txt",
    "source/Makefile",
    "source/usi.cpp",
    "tools/build/nnue_arch_gen.py",
  ].map((file) => "dist/yaneuraou/corresponding-source/" + file),
  "src/yaneuraou/bridge.ts",
  "licenses/MODEL-LICENSE.txt",
  "licenses/ENGINE-LICENSE",
  "licenses/THIRD-PARTY.txt",
])
  assert.ok(files.has(file), file);

const source = ".work/engines/yaneuraou/source-bundle";
const staged = "dist/yaneuraou/corresponding-source";
for (const entry of readdirSync(source, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name).slice(source.length + 1);
  assert.ok(files.has(join(staged, path)), path);
  assert.deepEqual(readFileSync(join(source, path)), readFileSync(join(staged, path)), path);
}

for (const file of files) {
  assert.match(
    file,
    /^(?:dist\/|licenses\/|src\/|scripts\/build(?:-reversi|-mahjong)?\.js$|tsconfig\.json$|README\.md$|LICENSE$|package\.json$)/,
  );
  assert.ok(!file.endsWith("/package.json"), file);
}
console.log(pkg.filename, pkg.entryCount, "files, unpacked", pkg.unpackedSize, "bytes (dry run)");
