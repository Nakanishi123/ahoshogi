import { bundledModel } from "../../../dist/mahjong/bundled-model.js";

// Game は席順に await するので、Worker の未完了リクエストは常に一つ。
export async function openTable() {
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  function request(message) {
    return new Promise((resolve, reject) => {
      worker.onerror = worker.onmessageerror = () =>
        reject(new Error("麻雀Workerに接続できません"));
      worker.onmessage = ({ data }) =>
        data.error ? reject(new Error(data.error)) : resolve(data.candidates);
      worker.postMessage(message);
    });
  }
  try {
    await request({
      url: bundledModel("four-q4").href,
    });
    return { feed: (id, events) => request({ id, events }), close: () => worker.terminate() };
  } catch (error) {
    worker.terminate();
    throw error;
  }
}
