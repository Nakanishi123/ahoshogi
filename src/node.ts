import type { BackendOptions, UsiWorker } from "./types.js";
import { Worker } from "node:worker_threads";
import source from "../dist/assets/worker.asset.js";

export function spawn({
  model,
  wasm,
  onLine,
  onError,
}: BackendOptions & { wasm: Uint8Array }): UsiWorker {
  const worker = new Worker(
    `
    const { parentPort } = require('node:worker_threads')
    globalThis.postMessage = data => parentPort.postMessage(data)
    parentPort.on('message', data => onmessage({data}))
    ${source}`,
    { eval: true, execArgv: [] },
  );
  worker.on("message", (data) => (data.error ? onError(new Error(data.error)) : onLine(data)));
  worker.on("error", onError);
  worker.postMessage({ wasm, model }, [wasm.buffer as ArrayBuffer, model.buffer as ArrayBuffer]);
  return { send: (line) => worker.postMessage(line), terminate: () => worker.terminate() };
}
