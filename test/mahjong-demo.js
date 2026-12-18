import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({
  base: "/ahoshogi/",
  configFile: false,
  logLevel: "error",
  build: { outDir: resolve(".work/pages") },
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  const executablePath = process.env.CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 840 } });
    const paths = [];
    const errors = [];
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    page.context().on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin !== origin) errors.push(request.url());
      paths.push(url.pathname);
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByRole("link", { name: "麻雀", exact: true }).click();
    assert.ok(page.url().endsWith("/ahoshogi/mahjong/"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    assert.equal(await page.evaluate(() => crossOriginIsolated), false);
    assert.ok(!paths.some((path) => path.endsWith(".mikiriq")));
    for (const variant of ["three", "four", "fourH"]) {
      for (const bits of ["2", "4", "8"]) {
        const start = paths.length;
        await page.selectOption("#mahjong-model", variant);
        await page.selectOption("#mahjong-bits", bits);
        await page.locator("#mahjong-run").click();
        const status = page.locator("#mahjong-status");
        await page
          .locator('#mahjong-status:is([data-phase="done"],[data-phase="error"])')
          .waitFor();
        assert.equal(await status.getAttribute("data-phase"), "done", await status.textContent());
        const out = JSON.parse(await page.locator("#mahjong-result").textContent());
        assert.ok(out.acted && out.reply.type === "dahai");
        assert.equal(out.value_probs.length, 64);
        assert.deepEqual(
          paths.slice(start).filter((path) => path.endsWith(".mikiriq")),
          [`/ahoshogi/models/mahjong/v2612/${variant}-q${bits}.mikiriq`],
        );
      }
    }
    await page.locator("#mahjong-events").fill("{ invalid");
    await page.locator("#mahjong-run").click();
    await page.locator('#mahjong-status[data-phase="error"]').waitFor();
    assert.deepEqual(errors, []);
    console.log("Pages麻雀: 全9モデルのWASM、選択モデルだけ取得、不正入力の拒否");
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
