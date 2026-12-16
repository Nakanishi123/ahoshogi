import type { Model, BackendOptions } from "./types.js";
import { spawn } from "#worker";

function decode({ default: text }: { default: string }) {
  const native = (Uint8Array as { fromBase64?: (input: string) => Uint8Array }).fromBase64;
  if (native) return native(text);
  const binary = atob(text);
  const result = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) result[i] = binary.charCodeAt(i);
  return result;
}

export const models: readonly Model[] = Object.freeze([
  "chinpansy3",
  "chinpansy1.3",
  "11mini",
  "11micro",
]);

export async function loadModel(name: Model | Uint8Array = "chinpansy3") {
  if (name instanceof Uint8Array) {
    if (![4867714, 8714476].includes(name.byteLength))
      throw new RangeError("Expected KA2 2048 or 4096 bytes");
    // Always make an owned copy. Worker transfer must not detach the caller's data.
    return new Uint8Array(name);
  }
  if (!models.includes(name)) throw new RangeError("Unknown model: " + name);
  if (name === "11mini") return decode(await import("../dist/assets/mini.asset.js"));
  const data = decode(await import("../dist/assets/micro.asset.js"));
  if (name === "chinpansy1.3")
    data.set(decode(await import("../dist/assets/head.asset.js")), 3714274);
  if (name === "chinpansy3")
    data.set(decode(await import("../dist/assets/soft.asset.js")), 3714274);
  return data;
}

export async function builtin(args: BackendOptions, scaled: boolean) {
  const wasm = decode(
    await (scaled
      ? import("../dist/assets/scaled.asset.js")
      : import("../dist/assets/engine.asset.js")),
  );
  return spawn({ ...args, wasm });
}
