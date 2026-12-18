import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const root = ".work/pages";
const project = "https://preview.invalid/ahoshogi/";
const manifestPath = join(root, "asset-map.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const bytes = (files) =>
  [...files].reduce((size, path) => size + statSync(join(root, path)).size, 0);
function entryFiles(htmlPath) {
  const html = readFileSync(join(root, htmlPath), "utf8");
  const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  assert.ok(
    assets.some((path) => path.endsWith(".js")),
    htmlPath + " にスクリプトがありません",
  );
  const files = new Set([htmlPath]);
  for (const path of assets) {
    const target = new URL(path, project + htmlPath).href;
    assert.ok(!path.startsWith("/") && target.startsWith(project), "Pages外へのアセット参照");
    files.add(target.slice(project.length));
  }
  const seen = new Set();
  function visit(key) {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    assert.ok(chunk, "マニフェストにない参照: " + key);
    files.add(chunk.file);
    for (const path of [...(chunk.css ?? []), ...(chunk.assets ?? [])]) files.add(path);
    for (const next of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])]) visit(next);
  }
  visit(htmlPath);
  return files;
}
const reversi = entryFiles("index.html");
const shogi = entryFiles("shogi/index.html");
const mahjong = entryFiles("mahjong/index.html");
const cpu = entryFiles("mahjong/cpu/index.html");
for (const files of [shogi, reversi]) {
  assert.ok(
    ![...files].some((file) => /mikiri|mahjong|\.mikiriq/i.test(file)),
    "他のゲームに麻雀アセットが混ざっています",
  );
}
assert.ok(
  ![...mahjong, ...cpu].some((file) => /reversi-(?:model|wasm)|micro\.asset/.test(file)),
  "麻雀に将棋・オセロの重みが混ざっています",
);
const models = JSON.parse(readFileSync("src/mahjong/models.json", "utf8"));
for (const [name, item] of Object.entries(models)) {
  assert.equal(statSync(join(root, "models/mahjong/v2612", name + ".mikiriq")).size, item.bytes);
}
assert.ok(
  [...reversi].some((file) => /reversi-model/.test(file)),
  "オセロ重みがありません",
);
assert.ok(
  ![...reversi].some((file) =>
    /(?:^|\/)(?:engine|scaled|micro|mini|head|soft|yaneuraou)[.-]/i.test(file),
  ),
  "オセロの入口に将棋アセットが混ざっています",
);
assert.ok(
  ![...shogi].some((file) => /reversi-(?:model|wasm)/.test(file)),
  "将棋の入口にオセロ重みが混ざっています",
);
assert.ok(
  [...shogi].some((file) => /(?:^|\/)micro\.asset[.-]/.test(file)),
  "将棋デモ用の軽量モデルがありません",
);
assert.ok(bytes(reversi) < 320 * 1024, "オセロ用ファイルが320 KiBを超えました");
rmSync(manifestPath);
// 大きな重みを誤って追加しても、公開ファイルが過大にならないようにする。
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
for (const file of files)
  assert.ok(statSync(join(file.parentPath, file.name)).size < 25 * 1024 * 1024, file.name);
console.log(
  "Pages: オセロ " +
    bytes(reversi) +
    " バイト、将棋 " +
    bytes(shogi) +
    " バイト（各入口の関連ファイル合計）",
);
