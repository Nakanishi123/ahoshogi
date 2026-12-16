import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { rmSync, readdirSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const artifacts = resolve("artifacts");
mkdirSync(artifacts, { recursive: true });

function pack(cwd, name) {
  const [pkg] = JSON.parse(
    execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", artifacts], {
      cwd,
      encoding: "utf8",
    }),
  );
  assert.equal(pkg.name, name);
  const files = new Set(pkg.files.map((file) => file.path));
  assert.ok(files.has("LICENSE"));
  assert.ok(files.has("dist/browser.d.ts"));
  assert.ok(pkg.unpackedSize < 25 * 1024 * 1024, "package too large");
  if (name === "ahoshogi") {
    assert.ok(files.has("dist/index.d.ts"));
    assert.ok(files.has("licenses/MODEL-LICENSE.txt"));
    assert.ok(files.has("licenses/ENGINE-LICENSE"));
    for (const file of files)
      assert.match(file, /^(?:dist\/|licenses\/|README.md$|LICENSE$|package.json$)/);
  } else {
    for (const path of readdirSync(resolve(cwd, "source"), {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!path.isFile()) continue;
      const name = resolve(path.parentPath, path.name).slice(resolve(cwd).length + 1);
      assert.ok(files.has(name), name);
    }
    for (const f of [
      "build.sh",
      "source/Makefile",
      "source/usi.cpp",
      "tools/build/nnue_arch_gen.py",
      "bin/node/package.json",
      "src/bridge.ts",
    ])
      assert.ok(files.has(f), f);
  }
  console.log(pkg.filename, pkg.size, "bytes, unpacked", pkg.unpackedSize);
  return resolve(artifacts, pkg.filename);
}
const packages = [pack(".", "ahoshogi"), pack("packages/yaneuraou", "ahoshogi-yaneuraou")];
// Test outside the checkout so undeclared dependencies cannot resolve from the repo.
const target = mkdtempSync(resolve(tmpdir(), "ahoshogi-test-"));
try {
  writeFileSync(
    target + "/package.json",
    JSON.stringify({ name: "test-consumer", private: true, type: "module" }),
  );
  execFileSync("npm", ["install", "--no-audit", "--no-fund", "--prefer-offline", ...packages], {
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
