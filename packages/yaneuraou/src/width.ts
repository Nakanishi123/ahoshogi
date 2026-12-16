// SPDX-License-Identifier: GPL-3.0-only
export type Options = {
  model: Uint8Array;
  onLine: (line: string) => void;
  onError: (error: Error) => void;
};
export interface UsiWorker {
  send(line: string): void;
  terminate(): void;
}
export function widthOf(bytes: Uint8Array) {
  if (bytes.length === 4867714) return 2048;
  if (bytes.length === 8714476) return 4096;
  throw Error("Expected a KA2 2048 or 4096 model");
}
