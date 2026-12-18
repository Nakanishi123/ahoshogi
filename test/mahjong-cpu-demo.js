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
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
try {
  for (const level of ["beginner", "normal", "strong"]) {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true });
    const paths = [];
    const errors = [];
    page.context().on("request", (req) => {
      const url = new URL(req.url());
      if (url.origin !== new URL(base).origin) errors.push(req.url());
      paths.push(url.pathname);
    });
    page.on("pageerror", (err) => errors.push(err.message));
    await page.addInitScript(() => {
      let seed = 3;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
      const timer = window.setTimeout;
      window.setTimeout = (fn, ms, ...args) => timer(fn, ms === 260 ? 5 : ms, ...args);
    });
    await page.goto(base + "mahjong/");
    await page.getByRole("link", { name: "CPU対戦" }).click();
    assert.ok(page.url().endsWith("/ahoshogi/mahjong/cpu/"));
    await page.check('[value="' + level + '"]');
    assert.ok(!paths.some((p) => p.endsWith(".mikiriq")));
    const action = async (selector) => {
      await page
        .locator(selector + ", #error:not(:empty)")
        .first()
        .waitFor({ timeout: 90000 });
      assert.equal(await page.locator("#error").textContent(), "");
    };
    await page.click("#start");
    await action("#hand button:enabled");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    assert.equal(await page.locator("#hand button").count(), 14);
    await page.locator("#hand button:enabled").first().tap();
    await action("#seat1 .river .tile");
    await action("#moves button, #hand button:enabled");
    assert.equal(await page.locator("#seat0 .river .tile").count(), 1);
    if (level === "beginner") {
      const rounds = await page.evaluate(async () => {
        let count = 0;
        const button = (text) =>
          [...document.querySelectorAll("#moves button")].find((b) =>
            b.textContent.startsWith(text),
          );
        for (let i = 0; i < 4000; i++) {
          if (document.querySelector("#error").textContent)
            throw Error(document.querySelector("#error").textContent);
          if (document.querySelector("#result").open) {
            if (document.querySelector("#continue").textContent === "再対局") return count;
            count++;
            document.querySelector("#continue").click();
          } else {
            (
              button("ロン") ??
              button("ツモ") ??
              button("見送り") ??
              document.querySelector("#hand button:enabled")
            )?.click();
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw Error("終局しませんでした");
      });
      assert.ok(rounds >= 4);
      assert.equal(await page.locator("#scores li").count(), 4);
      await page.getByRole("button", { name: "再対局" }).click();
      await page.click("#start");
      await action("#hand button:enabled");
      assert.equal(await page.locator("#seat0 .river .tile").count(), 0);
      assert.ok(!paths.some((p) => p.includes("mikiri")));
    } else {
      assert.deepEqual(
        paths.filter((p) => p.endsWith(".mikiriq")),
        ["/ahoshogi/models/mahjong/v2612/four-q4.mikiriq"],
      );
      assert.equal(paths.filter((p) => p.endsWith(".wasm")).length, 1);
    }
    assert.deepEqual(errors, []);
    console.log(level, "/ahoshogi/ 打牌・CPU応手・モデル取得を確認");
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
