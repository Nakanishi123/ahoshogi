import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { Position } from "tsshogi";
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
    const consoleErrors = [];
    const requests = [];
    const badResponses = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("request", (request) => requests.push(request.url()));
    page.on("response", (response) => {
      if (response.status() >= 400 && !new URL(response.url()).pathname.endsWith("/favicon.ico")) {
        badResponses.push(`${response.status()} ${response.url()}`);
      }
    });
    await page.addInitScript(() => {
      const traffic = { init: [], commands: [], replies: [], delayNextGo: false, delayedSends: 0 };
      globalThis.shogiTraffic = traffic;
      const NativeWorker = globalThis.Worker;
      globalThis.Worker = class extends NativeWorker {
        constructor(...options) {
          super(...options);
          this.addEventListener("message", ({ data }) => {
            if (typeof data === "string") traffic.replies.push(data);
          });
        }
        postMessage(message, ...options) {
          if (typeof message === "string") {
            traffic.commands.push(message);
            if (message.startsWith("go ") && traffic.delayNextGo) {
              traffic.delayNextGo = false;
              setTimeout(() => {
                traffic.delayedSends++;
                super.postMessage(message, ...options);
              }, 350);
              return;
            }
          } else if (message?.wasm && message?.model) {
            traffic.init.push({
              hasWasm: String(message.wasm.slice(0, 4)) === "0,97,115,109",
              modelBytes: message.model.byteLength,
            });
          }
          return super.postMessage(message, ...options);
        }
      };
    });

    const origin = new URL(server.resolvedUrls.local[0]).origin;
    await page.goto(new URL("shogi/", new URL(base, origin)).href);
    const navigation = page.locator(".top > nav");
    assert.equal(await navigation.getAttribute("aria-label"), "ほかのデモ");
    assert.equal(
      await navigation.getByRole("link", { name: "オセロへ" }).getAttribute("href"),
      "../",
    );
    assert.equal(
      await navigation.getByRole("link", { name: "麻雀へ" }).getAttribute("href"),
      "../mahjong/",
    );
    assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
    const board = page.locator("#shogi-board");
    const squares = board.locator(".shogi-square");
    const reset = page.locator("#shogi-reset");
    const last = page.locator("#shogi-last");
    const waitForPosition = async (phase, ply) => {
      try {
        await page.waitForFunction(
          ({ phase, ply }) => {
            const status = document.querySelector("#shogi-status");
            if (status?.dataset.phase === "error") throw new Error(status.textContent);
            return (
              status?.dataset.phase === phase &&
              document.querySelector("#shogi-ply")?.textContent.trim() === String(ply)
            );
          },
          { phase, ply },
        );
      } catch (error) {
        const diagnostic = [...errors, ...consoleErrors, ...badResponses].join("; ");
        throw new Error(`Shogi demo did not reach ${phase} at ply ${ply}: ${diagnostic}`, {
          cause: error,
        });
      }
    };
    const initial = new Position();
    await waitForPosition("human", 0);
    assert.equal(await squares.count(), 81);
    assert.equal(await board.locator(".shogi-square[data-piece]").count(), 40);
    assert.equal(await board.getAttribute("data-sfen"), initial.sfen);
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const box = await board.boundingBox();
      assert.ok(box && box.width <= width && box.height > width / 2);
    }

    const from = board.locator('.shogi-square[data-square="7g"]');
    const destination = board.locator('.shogi-square[data-square="7f"]');
    async function playPawn() {
      await from.click();
      assert.equal(await destination.getAttribute("data-legal"), "true");
      await destination.click();
    }
    const expected = new Position();
    assert.ok(expected.doMove(expected.createMoveByUSI("7g7f")));
    await playPawn();
    await waitForPosition("human", 2);

    const traffic = await page.evaluate(() => globalThis.shogiTraffic);
    assert.equal(traffic.init.length, 1);
    assert.deepEqual(traffic.init[0], { hasWasm: true, modelBytes: 4867714 });
    assert.ok(
      traffic.commands.some((line) => line.startsWith("position ") && line.includes("7g7f")) ||
        traffic.commands.some((line) => line.includes(expected.sfen)),
    );
    assert.ok(traffic.commands.some((line) => line.startsWith("go ")));
    assert.ok(traffic.replies.some((line) => line.startsWith("bestmove ")));
    const reply = await last.getAttribute("data-usi");
    assert.match(reply ?? "", /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/);
    const workerMoves = traffic.replies.flatMap((line) => {
      const match = /(?:^bestmove |\bpv )(\S+)/.exec(line);
      return match ? [match[1]] : [];
    });
    assert.ok(workerMoves.includes(reply), "the displayed AI move came from the real WASM worker");
    const aiMove = expected.createMoveByUSI(reply);
    assert.ok(aiMove && expected.isValidMove(aiMove) && expected.doMove(aiMove));
    assert.equal(await board.getAttribute("data-sfen"), expected.sfen);
    const to = reply.replace(/\+$/, "").slice(-2);
    assert.equal(await board.locator(`[data-square="${to}"]`).getAttribute("data-last"), "true");

    await reset.click();
    await waitForPosition("human", 0);
    assert.equal(await board.getAttribute("data-sfen"), initial.sfen);
    assert.equal(await board.locator('[data-last="true"]').count(), 0);

    // Delay only the next real worker search to exercise reset while that search is pending.
    const before = await page.evaluate(() => {
      globalThis.shogiTraffic.delayNextGo = true;
      return globalThis.shogiTraffic.commands.length;
    });
    await playPawn();
    await waitForPosition("thinking", 1);
    await page.waitForFunction(
      (count) =>
        globalThis.shogiTraffic.commands.slice(count).some((line) => line.startsWith("go ")),
      before,
    );
    await reset.click();
    await waitForPosition("human", 0);
    await page.waitForFunction(() => globalThis.shogiTraffic.delayedSends === 1);
    await waitForPosition("human", 0);
    assert.equal(await board.getAttribute("data-sfen"), initial.sfen);
    assert.equal(await board.locator('[data-last="true"]').count(), 0);
    await playPawn();
    await waitForPosition("human", 2);

    assert.deepEqual(errors, []);
    assert.deepEqual(badResponses, []);
    for (const request of requests) {
      const url = new URL(request);
      if (url.protocol === "blob:") continue;
      assert.equal(url.origin, origin, request);
      assert.ok(url.pathname.startsWith(base), request);
      assert.doesNotMatch(url.pathname, /mikiri/i, request);
      assert.doesNotMatch(
        url.pathname,
        /yaneuraou|pthread\.asset|glue\.asset|(?:2048|4096)\.asset|reversi-(?:wasm|model|worker)/i,
        request,
      );
    }
    console.log(
      `Shogi Pages smoke: subpath, non-isolated phone layout, legal 7g7f + AI ${reply}, reset and replay, ${traffic.init[0].modelBytes} model bytes`,
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
