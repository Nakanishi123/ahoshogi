import assert from "node:assert/strict";
import test from "node:test";
import { createTransport } from "../dist/mahjong/browser.js";

test("Worker起動エラーが空でも説明し、既存のメッセージは保持する", (t) => {
  let worker;
  class FakeWorker extends EventTarget {
    constructor() {
      super();
      worker = this;
    }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: FakeWorker });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "Worker", previous);
    else delete globalThis.Worker;
  });
  const transport = createTransport(new URL("https://example.invalid/worker.js"));
  const messages = [];
  transport.onError((error) => messages.push(error.message));
  worker.dispatchEvent(new Event("error"));
  const error = new Event("error");
  Object.defineProperty(error, "message", { value: "wasm initialization failed" });
  worker.dispatchEvent(error);
  worker.dispatchEvent(new Event("messageerror"));
  assert.deepEqual(messages, [
    "麻雀Workerの読み込みまたは実行に失敗しました",
    "wasm initialization failed",
    "麻雀Workerの応答を読み込めません",
  ]);
});
