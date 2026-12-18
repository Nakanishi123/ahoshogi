import type { MahjongEngine } from "../types.js";

export interface WorkerTransport {
  postMessage(message: unknown): void;
  onMessage(handler: (message: unknown) => void): void;
  onError(handler: (error: Error) => void): void;
  terminate(): void;
}

export const MikiriClient: {
  create(options: Record<string, unknown>): Promise<MahjongEngine>;
};
