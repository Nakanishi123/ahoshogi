import { decode } from "../decode.js";
import { legalMask, mover } from "./board.js";
import type { ReversiEngine, ReversiSearchResult, WorkerInput, WorkerTransport } from "./types.js";

export { initialReversiPosition, playReversi, reversiLegalMoves } from "./board.js";
export type { ReversiPosition } from "./board.js";
export type { ReversiEngine, ReversiSearchOptions, ReversiSearchResult } from "./types.js";

type Pending = {
  resolve: (value: ReversiSearchResult | null) => void;
  reject: (error: Error) => void;
};
type Command =
  | Omit<Extract<WorkerInput, { type: "init" }>, "id">
  | Omit<Extract<WorkerInput, { type: "search" }>, "id">;

export async function createReversiEngine(): Promise<ReversiEngine> {
  const [{ spawn }, wasmAsset, modelAsset] = await Promise.all([
    import("#reversi-worker"),
    import("../assets/reversi-wasm.asset.js"),
    import("../assets/reversi-model.asset.js"),
  ]);
  let nextId = 1;
  let stopped: Error | undefined;
  let transport: WorkerTransport | undefined;
  const pending = new Map<number, Pending>();

  function stop(error: Error): void {
    if (stopped) return;
    stopped = error;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    transport?.terminate();
  }

  transport = spawn((result) => {
    const request = pending.get(result.id);
    if (!request) return;
    pending.delete(result.id);
    if (result.ok) request.resolve(result.value);
    else request.reject(new Error(result.error));
  }, stop);

  const send = (command: Command, transfer?: ArrayBuffer[]) =>
    new Promise<ReversiSearchResult | null>((resolve, reject) => {
      if (stopped) {
        reject(stopped);
        return;
      }
      const id = nextId++;
      pending.set(id, { resolve, reject });
      try {
        transport?.send({ ...command, id }, transfer);
      } catch (error) {
        stop(error instanceof Error ? error : new Error(String(error)));
      }
    });

  try {
    const wasm = decode(wasmAsset);
    const model = decode(modelAsset);
    await send({ type: "init", wasm, model }, [wasm.buffer, model.buffer]);
  } catch (error) {
    stop(error instanceof Error ? error : new Error(String(error)));
    throw error;
  }

  return {
    async search({ position, depth, timeMs, nodeLimit = 0 }) {
      if (stopped) throw stopped;
      const [player, opponent] = mover(position);
      const maxDepth = depth ?? (timeMs === undefined ? 5 : 64);
      if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 64) {
        throw new RangeError("Reversi depth must be an integer from 1 to 64");
      }
      if (timeMs !== undefined && (!Number.isFinite(timeMs) || timeMs <= 0)) {
        throw new RangeError("Reversi timeMs must be finite and positive");
      }
      if (!Number.isInteger(nodeLimit) || nodeLimit < 0 || nodeLimit > 0xffffffff) {
        throw new RangeError("Reversi nodeLimit must be an unsigned 32-bit integer");
      }
      const result = await send({
        type: "search",
        player,
        opponent,
        depth: maxDepth,
        timeMs,
        nodeLimit,
      });
      const moves = legalMask(player, opponent);
      if (
        !result ||
        !Number.isFinite(result.score) ||
        (result.move === null
          ? moves !== 0n
          : !Number.isInteger(result.move) ||
            result.move < 0 ||
            result.move >= 64 ||
            (moves & (1n << BigInt(result.move))) === 0n)
      ) {
        throw new Error("Invalid move returned by Reversi engine");
      }
      return result;
    },
    dispose() {
      stop(new Error("Reversi engine disposed"));
    },
  };
}
