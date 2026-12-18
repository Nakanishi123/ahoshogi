import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { installWorker } from "../dist/worker.js";
import { bridge } from "../dist/yaneuraou/bridge.js";
import { createHash } from "node:crypto";

// Lazy ESM chunks keep workers and models usable with zero public-directory setup.
mkdirSync("dist/assets", { recursive: true });
const read = (path) => readFileSync("assets/" + path);
const engineRoot = ".work/engines";
const miniRoot = engineRoot + "/mini";
const yaneRoot = engineRoot + "/yaneuraou";
const emit = (name, data) =>
  writeFileSync(
    "dist/assets/" + name + ".asset.js",
    "export default " + JSON.stringify(data) + ";\n",
  );
const emitBinary = (name, data) => emit(name, data.toString("base64"));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const micro = read("micro.ka2");
const mini = read("mini.ka2");
const head = read("chinpansy1.3.bin");
const soft = read("chinpansy3.bin");
const student = Buffer.from(micro);
student.set(soft, 3714274);
if (digest(student) !== "dbd2aded4686f35c45a49764bfddd4e6c685ab0686e0426292a7a85a1d6bfc40")
  throw Error("chinpansy3 checksum mismatch");
const model = Buffer.from(micro);
model.set(head, 3714274);
if (
  digest(model) !== "dc8f7d4709463f78941731e14de0f65f73941efb2985ab888a5380902dd8672a" ||
  digest(micro) !== "69f2a03347882bd375340e3382c1178b1824524134daaa56eb037849c12a3e9a" ||
  digest(mini) !== "304a5a2b0eaeea740033d3ac166df7f824f68482f035b5a0ed92387e6a4fda87"
) {
  throw Error("KA2 checksum mismatch");
}
for (const [key, bytes] of Object.entries({
  micro,
  mini,
  head,
  soft,
  engine: readFileSync(miniRoot + "/engine.wasm"),
  scaled: readFileSync(miniRoot + "/scaled.wasm"),
})) {
  emitBinary(key, bytes);
}
const sdk = readFileSync(miniRoot + "/mini.js", "utf8").replace(
  "export class MiniEngine",
  "class MiniEngine",
);
emit("worker", sdk + "\n" + ";(" + installWorker.toString() + ")()");

if (!process.argv.includes("--pages")) {
  // Browser builds share the Emscripten glue. Node loads its .cjs and WASM directly.
  const yaneuraou = yaneRoot + "/wasm/browser/";
  for (const width of [2048, 4096]) {
    const base = yaneuraou + width + "/yaneuraou.";
    emitBinary(String(width), readFileSync(base + "wasm"));
    for (const file of ["js", "worker.js"]) {
      const code = readFileSync(base + file, "utf8");
      if (width === 2048) emit(file === "js" ? "glue" : "pthread", code);
      else if (code !== readFileSync(yaneuraou + "2048/yaneuraou." + file, "utf8"))
        throw Error("Unexpected glue difference");
    }
  }
  emit("bridge-code", bridge.toString());

  // Keep native runtime artifacts and the exact patched GPL source with the npm distribution.
  for (const [name, source] of [
    ["native", yaneRoot + "/wasm/node"],
    ["corresponding-source", yaneRoot + "/source-bundle"],
  ]) {
    const dest = "dist/yaneuraou/" + name;
    rmSync(dest, { recursive: true, force: true });
    cpSync(source, dest, { recursive: true });
  }
}

await import("./build-reversi.js");
await import("./build-mahjong.js");
