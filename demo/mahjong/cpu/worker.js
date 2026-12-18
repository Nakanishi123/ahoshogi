import { loadModelBytesWithCache } from "../../../dist/mahjong/sdk/opfs_cache.js";
import { createSessions, model } from "./sessions.js";

let sessions;
self.onmessage = async ({ data }) => {
  try {
    if (data.url) {
      const bytes = await loadModelBytesWithCache({
        url: data.url,
        expectedSha256: model.sha256,
        cacheKey: "ahoshogi-mikiri-v2612-four-q4-" + model.sha256,
      });
      sessions = await createSessions(bytes, [1, 2, 3]);
      self.postMessage({ ready: true });
    } else {
      self.postMessage({ candidates: sessions.feed(data.id, data.events) });
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
