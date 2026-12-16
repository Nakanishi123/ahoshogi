import { bridge } from "./dist/bridge.js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("dist/assets", { recursive: true });
function emit(name, data) {
  writeFileSync(
    "dist/assets/" + name + ".asset.js",
    "export default " + JSON.stringify(data) + ";\n",
  );
}
for (const width of [2048, 4096]) {
  const base = "bin/browser/" + width + "/yaneuraou.";
  emit(String(width), readFileSync(base + "wasm").toString("base64"));
  for (const file of ["js", "worker.js"]) {
    const code = readFileSync(base + file, "utf8");
    if (width === 2048) emit(file === "js" ? "glue" : "pthread", code);
    else if (code !== readFileSync("bin/browser/2048/yaneuraou." + file, "utf8"))
      throw Error("Unexpected glue difference");
  }
}
emit("bridge-code", bridge.toString());
