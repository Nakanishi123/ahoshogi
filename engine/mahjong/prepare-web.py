"""Adapt the pinned upstream browser SDK for local npm assets and Node workers."""
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
web = root / "bindings/web/src"

def replace(path, before, after):
    content = path.read_text()
    if content.count(before) != 1:
        raise ValueError(f"expected one replacement in {path}: {before!r}")
    path.write_text(content.replace(before, after))

# Bundle the tiny bot catalog so the WASM loader works offline and in Node,
# without relying on a file: fetch (unsupported by Node's fetch).
config = json.dumps((root / "mikiri.json").read_text())
(web / "config.js").write_text(
    "Module['preRun'] = [() => FS.writeFile('/mikiri.json', " + config + ")];\n"
)
(web / "decode.d.mts").write_text(
    "export function decodeMikiriQuantized(input: Uint8Array | ArrayBuffer): Uint8Array<ArrayBuffer>;\n"
    "export function isMikiriQuantized(input: Uint8Array): boolean;\n"
)
(web / "mikiri.d.mts").write_text(
    "export default function factory(options?: {locateFile?: (path: string, prefix: string) => string}): Promise<unknown>;\n"
)
worker = web / "worker.ts"
worker.write_text(
    'import {decodeMikiriQuantized, isMikiriQuantized} from "./decode.mjs";\n'
    'import wasmFactory from "./mikiri.mjs";\n'
    + worker.read_text()
)
replace(worker, "const rawBytes = options.modelBytes ?? (", "let rawBytes = options.modelBytes ?? (")
replace(worker, "    const pkg = parseMikiriPackage(rawBytes);",
        "    if (isMikiriQuantized(rawBytes)) rawBytes = decodeMikiriQuantized(rawBytes);\n"
        "    const pkg = parseMikiriPackage(rawBytes);")
replace(worker,
        "    if (options.wasmUrl) {\n"
        "      const modFactory = (await import(options.wasmUrl)).default as () => Promise<WasmModuleLike>;\n"
        "      const wasm = await modFactory();",
        "    {\n"
        "      const wasm = (options.wasmUrl\n"
        "        ? await (await import(/* @vite-ignore */ options.wasmUrl)).default()\n"
        "        : await wasmFactory({ locateFile: (path, prefix) => path === 'mikiri.wasm'\n"
        "          ? new URL('./mikiri.wasm', import.meta.url).href : prefix + path })) as WasmModuleLike;")
replace(worker, 'new URL("../wgsl/mikiri_v1.wgsl", import.meta.url)',
        'new URL("./mikiri_v1.wgsl", import.meta.url)')
# Keep only the compiled Worker entry; Vite resolves even unused branches.
sdk = web / "index.ts"
src = sdk.read_text()
# The public wrapper uses only MikiriClient; do not pull worker/WASM internals
# (or WebGPU kernels) into the caller's main JS bundle via re-export side effects.
src = "\n".join(
    line for line in src.split("\n")
    if not line.startswith("export * from ") and not line.startswith("export { MikiriWorkerController,")
)
start = src.index('    } else if (import.meta.url.endsWith(".js")')
end = src.index('\n    }', src.index('this.worker = new Worker(new URL("./worker.ts"', start))
sdk.write_text(src[:start] + '    } else {\n      this.worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });' + src[end:])
