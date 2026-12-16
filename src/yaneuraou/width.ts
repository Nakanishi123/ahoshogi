// SPDX-License-Identifier: GPL-3.0-only
export function widthOf(bytes: Uint8Array) {
  if (bytes.length === 4867714) return 2048;
  if (bytes.length === 8714476) return 4096;
  throw Error("Expected a KA2 2048 or 4096 model");
}
