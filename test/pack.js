import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { rmSync, readdirSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const artifacts = resolve("artifacts");
mkdirSync(artifacts, { recursive: true });

const [pkg] = JSON.parse(
  execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", artifacts], {
    encoding: "utf8",
  }),
);
assert.equal(pkg.name, "ahoshogi");
const files = new Set(pkg.files.map((file) => file.path));
for (const file of [
  "LICENSE",
  "dist/index.d.ts",
  "dist/yaneuraou/browser.js",
  "dist/yaneuraou/node-worker.js",
  "dist/assets/2048.asset.js",
  "dist/assets/4096.asset.js",
  "licenses/MODEL-LICENSE.txt",
  "licenses/ENGINE-LICENSE",
  "engine/yaneuraou/LICENSE",
  "engine/yaneuraou/README.md",
  "engine/yaneuraou/build.sh",
  "engine/yaneuraou/source/Makefile",
  "engine/yaneuraou/source/usi.cpp",
  "engine/yaneuraou/tools/build/nnue_arch_gen.py",
  "src/yaneuraou/bridge.ts",
])
  assert.ok(files.has(file), file);
for (const folder of [
  "engine/yaneuraou/source",
  "engine/yaneuraou/tools/build",
  "engine/yaneuraou/bin/node",
  "src/yaneuraou",
]) {
  for (const path of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!path.isFile()) continue;
    const name = resolve(path.parentPath, path.name).slice(process.cwd().length + 1);
    assert.ok(files.has(name), name);
  }
}
for (const file of files) {
  assert.match(
    file,
    /^(?:dist\/|licenses\/|engine\/|src\/|scripts\/|assets\/mini\.js$|tsconfig\.json$|README\.md$|LICENSE$|package\.json$)/,
  );
  assert.ok(!file.endsWith("/package.json"), file);
}
console.log(pkg.filename, pkg.size, "bytes, unpacked", pkg.unpackedSize);
const tarball = resolve(artifacts, pkg.filename);
// Test outside the checkout so undeclared dependencies cannot resolve from the repo.
const target = mkdtempSync(resolve(tmpdir(), "ahoshogi-test-"));
try {
  writeFileSync(
    target + "/package.json",
    JSON.stringify({ name: "test-consumer", private: true, type: "module" }),
  );
  execFileSync("npm", ["install", "--no-audit", "--no-fund", "--prefer-offline", tarball], {
    cwd: target,
    stdio: "inherit",
  });
  copyFileSync("test/consumer.ts", target + "/consumer.ts");
  execFileSync(
    resolve("node_modules/.bin/tsc"),
    [
      "--ignoreConfig",
      "--strict",
      "--module",
      "NodeNext",
      "--target",
      "ES2022",
      "--outDir",
      "app",
      "consumer.ts",
    ],
    { cwd: target, stdio: "inherit" },
  );
  execFileSync(process.execPath, ["app/consumer.js"], { cwd: target, stdio: "inherit" });
  if (process.argv.includes("--browser")) {
    const { testBrowser } = await import("./browser.js");
    await testBrowser(target);
  }
} finally {
  rmSync(target, { recursive: true, force: true });
}
