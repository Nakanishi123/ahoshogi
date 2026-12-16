export type Model = "chinpansy3" | "chinpansy1.3" | "11mini" | "11micro";
export type SkillLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type Level = SkillLevel | "easy" | "normal" | "hard" | "max";
export interface SearchInfo {
  /** One-based rank in a MultiPV search. */
  multiPV?: number;
  /** Side-to-move USI evaluation. Null for mate scores or no score yet. */
  score: number | null;
  mate: number | "+" | "-" | null;
  depth: number;
  nodes: number;
  nps: number;
  elapsedMs: number;
  pv: string[];
}
export interface SearchResult extends SearchInfo {
  /** USI move, win or resign. */
  bestMove: string;
  ponder?: string;
}
export interface SearchOptions {
  /** startpos or a complete SFEN, optionally prefixed with sfen. */
  position?: string;
  moves?: readonly string[];
  level?: Level;
  timeMs?: number;
  signal?: AbortSignal;
  onInfo?: (info: SearchInfo) => void;
}

export interface UsiWorker {
  send(line: string): void;
  terminate(): void;
}
export interface BackendOptions {
  model: Uint8Array;
  onLine: (line: string) => void;
  onError: (error: Error) => void;
}
export type Backend = (options: BackendOptions) => UsiWorker | Promise<UsiWorker>;

export interface Engine {
  search(options?: SearchOptions): Promise<SearchResult>;
  /** Cancel the current search with AbortError. Next search starts a fresh worker. */
  stop(): void;
  dispose(): void;
}
export interface EngineOptions {
  model?: Model | Uint8Array;
  level?: Level;
  backend?: Backend;
  /** Optional source of random samples in [0, 1) for weaker levels. */
  random?: () => number;
}
