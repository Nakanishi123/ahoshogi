import { bundledQ4 } from "./bundled-model.js";
import { createTransport, localModel } from "#mahjong-transport";
import { MikiriClient } from "./sdk/index.js";
import models from "./models.json" with { type: "json" };
import type { MahjongEngine, MahjongOptions } from "./types.js";
export type {
  MahjongAnalysis,
  MahjongBackend,
  MahjongBits,
  MahjongCandidate,
  MahjongEngine,
  MahjongOptions,
  MahjongVariant,
  MjaiEvent,
} from "./types.js";

const remoteModelBase = "https://nakanishi123.github.io/ahoshogi/models/mahjong/v2612/";

/** 座席ごとのMJAIイベント列を解析する、独立した麻雀Workerを起動します。 */
export async function createMahjongEngine(options: MahjongOptions = {}): Promise<MahjongEngine> {
  const { variant = "four", bits = 4, seat = 0, topK = 3, backend = "wasm" } = options;
  const key = `${variant}-q${bits}` as keyof typeof models;
  if (!Object.hasOwn(models, key)) throw new RangeError("未対応の麻雀モデルです");
  const model = models[key];
  if (!Number.isInteger(seat) || seat < 0 || seat >= model.players) {
    throw new RangeError("麻雀の座席番号が範囲外です");
  }
  if (!Number.isInteger(topK) || topK < 1 || topK > 100) {
    throw new RangeError("候補数は1〜100で指定してください");
  }
  let modelUrl: URL;
  if (options.modelBaseUrl !== undefined) {
    const base = new URL(options.modelBaseUrl);
    if (base.search || base.hash)
      throw new TypeError("モデルのベースURLにクエリやフラグメントは使えません");
    if (!base.pathname.endsWith("/")) base.pathname += "/";
    modelUrl = new URL(key + ".mikiriq", base);
  } else {
    modelUrl = bits === 4 ? bundledQ4(variant) : new URL(key + ".mikiriq", remoteModelBase);
  }
  const bytes = await localModel(modelUrl, model.sha256);
  const workerUrl = options.workerUrl === undefined ? undefined : new URL(options.workerUrl);
  return MikiriClient.create({
    modelUrl: bytes ? undefined : modelUrl.href,
    modelBytes: bytes,
    wasmUrl: options.wasmUrl === undefined ? undefined : new URL(options.wasmUrl).href,
    expectedSha256: model.sha256,
    cacheKey: "ahoshogi-mikiri-v2612-" + key + "-" + model.sha256,
    seat,
    bot: options.bot ?? model.bot,
    topK,
    eastOnly: options.eastOnly,
    backend,
    onDownloadProgress: options.onDownloadProgress,
    transport: createTransport(workerUrl),
  });
}
