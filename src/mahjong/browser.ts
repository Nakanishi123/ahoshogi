import type { WorkerTransport } from "./sdk/index.js";

export async function localModel(_url: URL, _digest: string): Promise<undefined> {
  return undefined;
}

export function createTransport(override?: URL): WorkerTransport {
  const worker = override
    ? new Worker(override, { type: "module" })
    : new Worker(new URL("./sdk/worker.js", import.meta.url), { type: "module" });
  return {
    postMessage: (message) => worker.postMessage(message),
    onMessage: (handler) => worker.addEventListener("message", (event) => handler(event.data)),
    onError: (handler) => {
      worker.addEventListener("error", (event) =>
        handler(new Error(event.message || "麻雀Workerの読み込みまたは実行に失敗しました")),
      );
      worker.addEventListener("messageerror", () =>
        handler(new Error("麻雀Workerの応答を読み込めません")),
      );
    },
    terminate: () => worker.terminate(),
  };
}
