import { statSync, writeFileSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { build, preview, createServer } from "vite";
import assert from "node:assert/strict";

export async function testBrowser(root, only) {
  const browsers =
    only === "webkit" ? [webkit] : only === "chromium" ? [chromium] : [chromium, webkit];
  writeFileSync(
    root + "/index.html",
    '<meta charset="utf-8"><title>ahoshogi</title><script type="module" src="./client.js"></script>',
  );
  writeFileSync(
    root + "/client.js",
    `
import {createEngine,yaneuraou} from 'ahoshogi'
window.search = async (name,useYaneuraOu) => {
 const backend = useYaneuraOu ? yaneuraou : undefined
 const engine=await createEngine({model:name,backend,random:()=>0.9999})
 try {
   const r=await engine.search({level:5,moves:['7g7f']})
   let width=0
   const s=await engine.search({level:'easy',timeMs:2000,moves:['7g7f',r.bestMove],onInfo:i=>{width=Math.max(width,i.multiPV??1)}})
   return [r.bestMove,r.depth,s.bestMove,s.depth,width,s.pv[0]]
 } finally {engine.dispose()}
}
`,
  );

  const headers = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
  };
  const config = { root, base: "/games/shogi/", logLevel: "error", configFile: false };
  const options = { host: "127.0.0.1", port: 0 };
  const yaneuraouAssets = new Set();
  async function inspect(server, browsers, isolated) {
    try {
      const url = server.resolvedUrls.local[0];
      for (const type of browsers) {
        const executablePath =
          type === chromium ? process.env.CHROMIUM_EXECUTABLE : process.env.WEBKIT_EXECUTABLE;
        const browser = await type.launch(executablePath ? { executablePath } : {});
        try {
          const page = await browser.newPage({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
          });
          const errors = [];
          const requested = new Set();
          page.on("request", (req) => requested.add(new URL(req.url()).pathname));
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("console", (msg) => {
            if (msg.type() === "error") console.error(msg.text().slice(0, 400));
          });
          await page.goto(url);
          await page.waitForFunction(() => typeof window.search === "function");
          assert.equal(await page.evaluate(() => crossOriginIsolated), isolated);
          const trials = isolated
            ? [
                ["chinpansy3", false],
                ["11mini", false],
                ["11micro", true],
                ["11mini", true],
              ]
            : [["chinpansy1.3", false]];
          for (const [model, useYaneuraOu] of trials) {
            const result = await page.evaluate(
              ([model, useYaneuraOu]) => window.search(model, useYaneuraOu),
              [model, useYaneuraOu],
            );
            console.log(type.name(), model, useYaneuraOu ? "GPL" : "MIT", result.join(" "));
            assert.ok(result[0] && result[1] > 0 && result[1] <= 6 && result[2] && result[3] === 3);
            assert.equal(result[4], 8);
            assert.equal(result[2], result[5]);
            if (isolated) {
              const loaded = [...yaneuraouAssets].filter((path) => requested.has(path));
              assert.equal(loaded.length, useYaneuraOu ? (model === "11mini" ? 2 : 1) : 0);
            }
          }
          if (!isolated)
            await assert.rejects(
              page.evaluate(() => window.search("11mini", true)),
              /Cross-Origin/,
            );
          assert.deepEqual(errors, []);
        } finally {
          await browser.close();
        }
      }
    } finally {
      await server.close();
    }
  }

  const dev = await createServer({ ...config, server: options });
  await dev.listen();
  await inspect(dev, [browsers[0]], false);
  const built = await build(config);
  // Workers Static Assets limits each deployed file independently.
  let largest = 0;
  for (const chunk of built.output) {
    if (chunk.type === "chunk")
      assert.ok(
        !chunk.moduleIds.some((id) => /\/dist\/(?:reversi\/|assets\/reversi-)/.test(id)),
        "a shogi-only consumer must not bundle the Reversi engine",
      );
    const { size } = statSync(root + "/dist/" + chunk.fileName);
    assert.ok(size <= 25 * 1024 * 1024, chunk.fileName + " exceeds 25 MiB");
    largest = Math.max(largest, size);
    if (
      chunk.type === "chunk" &&
      chunk.moduleIds.some((id) => /\/dist\/assets\/(2048|4096)\.asset\.js$/.test(id))
    ) {
      yaneuraouAssets.add(config.base + chunk.fileName);
    }
  }
  console.log("Largest static asset:", largest, "bytes");
  assert.equal(yaneuraouAssets.size, 2, "different YaneuraOu widths must load separately");
  await inspect(await preview({ ...config, preview: { ...options, headers } }), browsers, true);
}
