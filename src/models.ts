import type { Model, BackendOptions } from "./types.js";
import { decode } from "./decode.js";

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
  if (name === "11mini") return decode(await import("./assets/mini.asset.js"));
  const data = decode(await import("./assets/micro.asset.js"));
  if (name === "chinpansy1.3") data.set(decode(await import("./assets/head.asset.js")), 3714274);
  if (name === "chinpansy3") data.set(decode(await import("./assets/soft.asset.js")), 3714274);
  return data;
}

export async function builtin(args: BackendOptions, scaled: boolean) {
  const { spawn } = await import("#worker");
  const wasm = decode(
    await (scaled ? import("./assets/scaled.asset.js") : import("./assets/engine.asset.js")),
  );
  return spawn({ ...args, wasm });
}
