export type MahjongVariant = "three" | "four" | "fourH";
export type MahjongBits = 2 | 4 | 8;
export type MahjongBackend = "wasm" | "webgpu" | "auto";

export interface MjaiEvent {
  type: string;
  [field: string]: unknown;
}

export interface MahjongCandidate {
  action_id: number;
  label: string;
  prob: number;
  logit: number;
  mjai: MjaiEvent | null;
  outcome?: number[];
}

export interface MahjongAnalysis {
  acted: boolean;
  frames_consumed: number;
  chosen_action: number;
  top_k: MahjongCandidate[];
  reply: MjaiEvent | null;
  value_probs?: number[];
  tile_danger?: {
    physical_tiles: number;
    opponents: number;
    classes: number;
    probs: number[];
  };
  temperature?: number;
}

export interface MahjongOptions {
  variant?: MahjongVariant;
  bits?: MahjongBits;
  seat?: number;
  bot?: string;
  topK?: number;
  eastOnly?: boolean;
  backend?: MahjongBackend;
  modelBaseUrl?: string | URL;
  wasmUrl?: string | URL;
  workerUrl?: string | URL;
  onDownloadProgress?: (loadedBytes: number, totalBytes: number | null) => void;
}

export interface MahjongEngine {
  readonly backend: "wasm" | "webgpu";
  feed(
    events: MjaiEvent | MjaiEvent[],
    options?: { withOutcome?: boolean },
  ): Promise<MahjongAnalysis>;
  probe(
    events: MjaiEvent | MjaiEvent[],
    options?: { withOutcome?: boolean },
  ): Promise<MahjongAnalysis>;
  resetHand(): Promise<void>;
  close(): Promise<void>;
}
