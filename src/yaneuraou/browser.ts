// SPDX-License-Identifier: GPL-3.0-only
import type { BackendOptions, UsiWorker } from "../types.js";
import { widthOf } from "./width.js";
import { decode } from "../decode.js";
import glue from "../assets/glue.asset.js";
import thread from "../assets/pthread.asset.js";
import bridge from "../assets/bridge-code.asset.js";

export async function yaneuraou({ model, onLine, onError }: BackendOptions): Promise<UsiWorker> {
  if (!globalThis.crossOriginIsolated) {
    throw Error(
      "YaneuraOu needs Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp",
    );
  }
  const width = widthOf(model);
  const wasmBinary = decode(
    await (width === 2048 ? import("../assets/2048.asset.js") : import("../assets/4096.asset.js")),
  );
  const source =
    bridge +
    `
    const run = bridge(({wasmBinary,main,pthread}) => {
      importScripts(main)
      return self.YaneuraOu({
        mainScriptUrlOrBlob: main, wasmBinary,
        locateFile: path => path.endsWith('.worker.js') ? pthread : path
      })
    }, data => postMessage(data))
    onmessage = event => run(event.data)
  `;
  const [main, pthread, entry] = [glue, thread, source].map((js) =>
    URL.createObjectURL(new Blob([js], { type: "text/javascript" })),
  );
  function release() {
    for (const url of [main, pthread, entry]) URL.revokeObjectURL(url);
  }
  let worker: Worker | undefined;
  try {
    const running = new Worker(entry);
    worker = running;
    worker.onmessage = ({ data }) => (data.error ? onError(Error(data.error)) : onLine(data));
    worker.onerror = (event) => onError(Error(event.message || "YaneuraOu worker failed"));
    worker.postMessage({ model, wasmBinary, main, pthread }, [model.buffer, wasmBinary.buffer]);
    return {
      send: (line) => running.postMessage(line),
      terminate() {
        running.terminate();
        release();
      },
    };
  } catch (err) {
    worker?.terminate();
    release();
    throw err;
  }
}
