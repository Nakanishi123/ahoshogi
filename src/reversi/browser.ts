import source from "../assets/reversi-worker.asset.js";
import type { WorkerOutput, WorkerTransport } from "./types.js";

export function spawn(
  onMessage: (result: WorkerOutput) => void,
  onError: (error: Error) => void,
): WorkerTransport {
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    const worker = new Worker(url);
    worker.onmessage = ({ data }) => onMessage(data);
    worker.onmessageerror = () => onError(new Error("Invalid response from Reversi worker"));
    worker.onerror = (event) => onError(new Error(event.message || "Reversi worker failed"));
    return {
      send: (message, transfer = []) => worker.postMessage(message, transfer),
      terminate: () => worker.terminate(),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
