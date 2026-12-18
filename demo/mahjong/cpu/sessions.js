import factory from "../../../dist/mahjong/sdk/mikiri.mjs";
import { decodeMikiriQuantized } from "../../../dist/mahjong/sdk/decode.mjs";
import models from "../../../src/mahjong/models.json" with { type: "json" };

export const model = models["four-q4"];

// Mikiri の C API では各セッションが同じ読み取り専用モデルを参照できる。
export async function createSessions(bytes, seats) {
  const wasm = await factory();
  const sessions = new Map();
  let weights;
  function check(ptr) {
    if (!ptr)
      throw new Error(
        wasm.UTF8ToString(wasm._mikiri_last_error()) || "Mikiri の処理に失敗しました",
      );
    return ptr;
  }
  function withBytes(data, fn) {
    const ptr = check(wasm._malloc(data.length));
    try {
      wasm.HEAPU8.set(data, ptr);
      return fn(ptr);
    } finally {
      wasm._free(ptr);
    }
  }
  const string = (text) => new TextEncoder().encode(text + "\0");
  function close() {
    for (const session of sessions.values()) wasm._mikiri_session_destroy(session);
    sessions.clear();
    if (weights) wasm._mikiri_model_destroy(weights);
    weights = 0;
  }
  try {
    const raw = decodeMikiriQuantized(bytes);
    weights = withBytes(raw, (p) => check(wasm._mikiri_model_load_bytes(p, raw.length)));
    withBytes(string(model.bot), (bot) => {
      for (const id of seats) {
        sessions.set(id, check(wasm._mikiri_session_create_v2(weights, id, 1, bot, 64)));
      }
    });
  } catch (error) {
    close();
    throw error;
  }
  return {
    close,
    feed(id, events) {
      const session = sessions.get(id);
      if (!session) throw new Error("座席がありません");
      return withBytes(string(JSON.stringify(events)), (p) => {
        const result = check(wasm._mikiri_session_feed_json(session, p, 0));
        return JSON.parse(wasm.UTF8ToString(result)).top_k;
      });
    },
  };
}
