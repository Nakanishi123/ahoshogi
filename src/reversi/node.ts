import { Worker } from "node:worker_threads";
import source from "../assets/reversi-worker.asset.js";
import type { WorkerOutput, WorkerTransport } from "./types.js";

export function spawn(
  onMessage: (result: WorkerOutput) => void,
  onError: (error: Error) => void,
): WorkerTransport {
  const worker = new Worker(
    `
    const { parentPort } = require('node:worker_threads')
    globalThis.postMessage = data => parentPort.postMessage(data)
    ${source}
    parentPort.on('message', data => globalThis.onmessage({ data }))
    `,
    { eval: true, execArgv: [] },
  );
  worker.on("message", onMessage);
  worker.on("messageerror", onError);
  worker.on("error", onError);
  worker.on("exit", (code) => onError(new Error(`Reversi worker exited with code ${code}`)));
  return {
    send: (message, transfer = []) => worker.postMessage(message, transfer),
    terminate: () => {
      void worker.terminate();
    },
  };
}
