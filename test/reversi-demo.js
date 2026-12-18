import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const base = "/ahoshogi/";
const server = await preview({
  base,
  configFile: false,
  logLevel: "error",
  build: { outDir: resolve(".work/pages") },
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  const executablePath = process.env.CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => requests.push(request.url()));
    await page.addInitScript(() => {
      globalThis.reversiTraffic = { init: [], searches: 0, delayNextSearch: false };
      const NativeWorker = globalThis.Worker;
      globalThis.Worker = class extends NativeWorker {
        postMessage(message, ...options) {
          if (message.type === "init") {
            globalThis.reversiTraffic.init.push({
              hasWasm: String(message.wasm.slice(0, 4)) === "0,97,115,109",
              modelBytes: message.model.byteLength,
            });
          }
          if (message.type === "search") {
            globalThis.reversiTraffic.searches++;
            if (globalThis.reversiTraffic.delayNextSearch) {
              globalThis.reversiTraffic.delayNextSearch = false;
              setTimeout(() => super.postMessage(message, ...options), 150);
              return;
            }
          }
          return super.postMessage(message, ...options);
        }
      };
    });

    await page.goto(server.resolvedUrls.local[0]);
    assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
    assert.equal(
      await page.getByRole("link", { name: "将棋", exact: true }).getAttribute("href"),
      "./shogi/",
    );
    const tiles = page.locator(".cell");
    const legal = page.locator('.cell[data-legal="true"]');
    const black = page.locator('#board .cell[data-stone="black"]');
    const white = page.locator('#board .cell[data-stone="white"]');
    const status = page.locator("#status");
    const waitForPhase = (...values) =>
      page.waitForFunction(
        (phases) => phases.includes(document.querySelector("#status").dataset.phase),
        values,
      );
    await waitForPhase("human");
    assert.equal(await tiles.count(), 64);
    assert.equal(await legal.count(), 4);
    assert.equal(await black.count(), 2);
    assert.equal(await white.count(), 2);
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const size = await page.locator("#board").boundingBox();
      assert.ok(size.width <= width && Math.abs(size.width - size.height) <= 1);
    }

    // Keyboard navigation and an ordinary put/reply go through the real UI and worker.
    const a1 = page.locator('[data-move="0"]');
    const b1 = page.locator('[data-move="1"]');
    await a1.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await b1.evaluate((el) => el === document.activeElement), true);
    await legal.first().focus();
    await page.keyboard.press("Enter");
    await waitForPhase("human");
    assert.equal((await black.count()) + (await white.count()), 6);
    assert.equal(await page.locator('.cell[data-last="true"]').count(), 1);

    // Hold the real worker call in the transport to force a reset with a search in flight.
    const previousSearches = await page.evaluate(() => {
      globalThis.reversiTraffic.delayNextSearch = true;
      return globalThis.reversiTraffic.searches;
    });
    await legal.first().click();
    await waitForPhase("thinking");
    await page.waitForFunction(
      (previous) => globalThis.reversiTraffic.searches > previous,
      previousSearches,
    );
    await page.locator("#reset").click();
    await waitForPhase("human");
    assert.equal(await black.count(), 2);
    assert.equal(await white.count(), 2);
    assert.equal(await legal.count(), 4);
    assert.equal(await page.locator('.cell[data-last="true"]').count(), 0);
    await legal.first().click();
    await waitForPhase("human");
    assert.equal((await black.count()) + (await white.count()), 6);

    // Continue a game through to its terminal state, respecting any forced passes.
    for (let turn = 0; turn < 65; turn++) {
      const phase = await status.getAttribute("data-phase");
      if (phase === "ended") break;
      if (phase === "pass") await page.locator("#pass").click();
      else await legal.first().click();
      await waitForPhase("human", "pass", "ended");
    }
    assert.equal(await status.getAttribute("data-phase"), "ended");
    assert.match(await status.textContent(), /対局終了/);
    assert.equal(await legal.count(), 0);
    assert.deepEqual(errors, []);

    const traffic = await page.evaluate(() => globalThis.reversiTraffic);
    assert.equal(traffic.init.length, 1, "all games use the same worker");
    assert.equal(traffic.init[0].hasWasm, true);
    assert.ok(traffic.init[0].modelBytes > 0 && traffic.init[0].modelBytes < 192 * 1024);
    assert.ok(traffic.searches > 2);
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    for (const request of requests) {
      const url = new URL(request);
      if (url.protocol === "blob:") continue;
      assert.equal(url.origin, origin, request);
      assert.ok(url.pathname.startsWith(base), request);
      assert.doesNotMatch(url.pathname, /mikiri/i, request);
      assert.doesNotMatch(
        url.pathname,
        /chinpansy|yaneuraou|tsshogi|shogi-(?:wasm|model)/i,
        request,
      );
    }
    console.log(
      `Reversi Pages smoke: subpath, keyboard/pointer play, reset, game over, ${traffic.init[0].modelBytes} model bytes, ${traffic.searches} WASM searches`,
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
