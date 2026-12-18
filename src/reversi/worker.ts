import type { WorkerInput, WorkerOutput } from "./types.js";

interface EngineExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  model_len(): number;
  model_ptr(): number;
  model_load(length: number): number;
  search(player: bigint, opponent: bigint, depth: number, nodeLimit: number): number;
  last_score(): number;
  last_depth(): number;
  last_nodes(): number;
  last_exact(): number;
}

// The compiled source of this function is also the complete classic worker script.
export function installReversiWorker(): void {
  const scope = globalThis as typeof globalThis & {
    onmessage: ((event: { data: WorkerInput }) => void) | null;
    postMessage: (result: WorkerOutput) => void;
  };
  let engine: EngineExports | undefined;
  let deadline = Infinity;
  scope.onmessage = ({ data }) => {
    void (async () => {
      try {
        if (data.type === "init") {
          if (engine) throw new Error("Reversi engine already initialized");
          const { instance } = await WebAssembly.instantiate(data.wasm, {
            env: {
              reversi_should_stop: () =>
                deadline !== Infinity && performance.now() >= deadline ? 1 : 0,
            },
          });
          const exports = instance.exports as EngineExports;
          const length = exports.model_len() >>> 0;
          if (data.model.byteLength !== length) throw new Error("Invalid Reversi model length");
          const pointer = exports.model_ptr() >>> 0;
          if (!pointer) throw new Error("Reversi model buffer unavailable");
          const destination = new Uint8Array(exports.memory.buffer, pointer, length);
          destination.set(data.model);
          if (!exports.model_load(length)) throw new Error("Invalid Reversi weights");
          engine = exports;
          scope.postMessage({ id: data.id, ok: true, value: null });
          return;
        }
        if (!engine) throw new Error("Reversi engine not initialized");
        let move: number;
        deadline = data.timeMs === undefined ? Infinity : performance.now() + data.timeMs;
        try {
          move = engine.search(data.player, data.opponent, data.depth, data.nodeLimit);
        } finally {
          deadline = Infinity;
        }
        scope.postMessage({
          id: data.id,
          ok: true,
          value: {
            move: move === -1 ? null : move,
            score: engine.last_score(),
            depth: engine.last_depth() >>> 0,
            nodes: engine.last_nodes() >>> 0,
            exact: engine.last_exact() !== 0,
          },
        });
      } catch (error) {
        scope.postMessage({
          id: data.id,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })();
  };
}
