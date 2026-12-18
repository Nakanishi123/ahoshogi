import type models from "./models.json";

type ModelKey = keyof typeof models;

// Vite が各重みを独立したアセットとして検出できるよう、相対パスをリテラルで記述する。
const bundled = {
  "four-q2": () => new URL("./models/four-q2.mikiriq", import.meta.url),
  "four-q4": () => new URL("./models/four-q4.mikiriq", import.meta.url),
  "four-q8": () => new URL("./models/four-q8.mikiriq", import.meta.url),
  "fourH-q2": () => new URL("./models/fourH-q2.mikiriq", import.meta.url),
  "fourH-q4": () => new URL("./models/fourH-q4.mikiriq", import.meta.url),
  "fourH-q8": () => new URL("./models/fourH-q8.mikiriq", import.meta.url),
  "three-q2": () => new URL("./models/three-q2.mikiriq", import.meta.url),
  "three-q4": () => new URL("./models/three-q4.mikiriq", import.meta.url),
  "three-q8": () => new URL("./models/three-q8.mikiriq", import.meta.url),
} satisfies Record<ModelKey, () => URL>;

export function bundledModel(key: ModelKey): URL {
  return bundled[key]();
}
