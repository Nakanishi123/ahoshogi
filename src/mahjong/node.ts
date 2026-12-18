import { Worker } from "node:worker_threads";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import type { WorkerTransport } from "./sdk/index.js";

export async function localModel(url: URL, digest: string): Promise<Uint8Array | undefined> {
  if (url.protocol !== "file:") return undefined;
  const data = await readFile(url);
  if (createHash("sha256").update(data).digest("hex") !== digest) {
    throw new Error("麻雀モデルのSHA-256が一致しません");
  }
  return data;
}

export function createTransport(override?: URL): WorkerTransport {
  const worker = new Worker(override ?? new URL("./node-worker.js", import.meta.url), {
    // A worker is always a file URL, even when the caller was run with --input-type.
    execArgv: [],
  });
  return {
    postMessage: (message) => worker.postMessage(message),
    onMessage: (handler) => {
      worker.on("message", handler);
    },
    onError: (handler) => {
      worker.on("error", handler);
      worker.on("messageerror", handler);
      worker.on("exit", (code) => handler(new Error("麻雀Workerが終了しました: " + code)));
    },
    terminate: () => {
      void worker.terminate();
    },
  };
}
