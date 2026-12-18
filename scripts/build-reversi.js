import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { installReversiWorker } from "../dist/reversi/worker.js";

const model = readFileSync("engine/reversi/model.bin");
const expected = "2816aa354dc3621aa73e8fc05771845efef82a7848c0d3719c8b0f8e026e6326";
if (model.length !== 131370 || createHash("sha256").update(model).digest("hex") !== expected) {
  throw Error("Reversi model does not match the verified 131 KB evaluation weights");
}
const wasm = readFileSync(".work/engines/reversi/engine.wasm");
if (!WebAssembly.validate(wasm)) throw Error("Invalid Reversi WebAssembly module");
const out = "dist/assets";
mkdirSync(out, { recursive: true });
for (const [name, data] of Object.entries({
  "reversi-model": model.toString("base64"),
  "reversi-wasm": wasm.toString("base64"),
  "reversi-worker": ";(" + installReversiWorker.toString() + ")()",
})) {
  writeFileSync(out + "/" + name + ".asset.js", "export default " + JSON.stringify(data) + ";\n");
}
