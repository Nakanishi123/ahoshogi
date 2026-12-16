import type { BackendOptions, UsiWorker } from "./types.js";
import source from "../dist/assets/worker.asset.js";

export function spawn({
  model,
  wasm,
  onLine,
  onError,
}: BackendOptions & { wasm: Uint8Array }): UsiWorker {
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    const worker = new Worker(url);
    worker.onmessage = ({ data }) => (data.error ? onError(new Error(data.error)) : onLine(data));
    worker.onerror = (e) => onError(new Error(e.message || "Worker failed"));
    worker.postMessage({ wasm, model }, [wasm.buffer, model.buffer]);
    return { send: (line) => worker.postMessage(line), terminate: () => worker.terminate() };
  } finally {
    URL.revokeObjectURL(url);
  }
}
