import type { ReversiPosition } from "./board.js";

export interface ReversiSearchOptions {
  position: ReversiPosition;
  /** Search ceiling in placements; passes do not consume depth. Default 5, or all remaining placements when timeMs is supplied. */
  depth?: number;
  /** Optional search time budget in milliseconds, not including worker/asset load. */
  timeMs?: number;
  /** Optional search node cap; without a cap the search may use the full depth or time budget. */
  nodeLimit?: number;
}

export interface ReversiSearchResult {
  /** Move index, or null for a forced pass or finished game. */
  move: number | null;
  /** Disc difference from the mover's perspective (estimated unless exact is true). */
  score: number;
  /** Actual fully completed placement depth; can be zero when using a very short budget. */
  depth: number;
  nodes: number;
  /** True if the returned value is a full-depth result. */
  exact: boolean;
}

export interface ReversiEngine {
  search(options: ReversiSearchOptions): Promise<ReversiSearchResult>;
  dispose(): void;
}

export type WorkerInput =
  | { type: "init"; id: number; wasm: Uint8Array<ArrayBuffer>; model: Uint8Array<ArrayBuffer> }
  | {
      type: "search";
      id: number;
      player: bigint;
      opponent: bigint;
      depth: number;
      timeMs: number | undefined;
      nodeLimit: number;
    };

export type WorkerOutput =
  | { id: number; ok: true; value: ReversiSearchResult | null }
  | { id: number; ok: false; error: string };

export interface WorkerTransport {
  send(message: WorkerInput, transfer?: ArrayBuffer[]): void;
  terminate(): void;
}
