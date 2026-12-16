// SPDX-License-Identifier: GPL-3.0-only
import { widthOf, type Options, type UsiWorker } from "./width.js";
import glue from "../dist/assets/glue.asset.js";
import thread from "../dist/assets/pthread.asset.js";
import bridge from "../dist/assets/bridge-code.asset.js";

export async function yaneuraou({ model, onLine, onError }: Options): Promise<UsiWorker> {
  if (!globalThis.crossOriginIsolated) {
    throw Error(
      "YaneuraOu needs Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp",
    );
  }
  const width = widthOf(model);
  const { default: text } = await (width === 2048
    ? import("../dist/assets/2048.asset.js")
    : import("../dist/assets/4096.asset.js"));
  const wasmBinary = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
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
