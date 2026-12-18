import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));
export default defineConfig({
  root: at("."),
  base: "./",
  worker: { format: "es" },
  plugins: [
    {
      name: "mahjong-models",
      apply: "build",
      closeBundle() {
        const target = at("../.work/pages/models/mahjong/v2612/");
        mkdirSync(target, { recursive: true });
        const models = JSON.parse(readFileSync(at("../src/mahjong/models.json"), "utf8"));
        for (const key of Object.keys(models)) {
          const name = key + ".mikiriq";
          cpSync(at("../.work/engines/mahjong/models/" + name), target + name);
        }
        cpSync(
          at("../node_modules/@kobalab/majiang-core/LICENSE"),
          at("../.work/pages/mahjong/cpu/LICENSE.txt"),
        );
        cpSync(at("../licenses/MIAI-MODEL-LICENSE.txt"), target + "MODEL-LICENSE.txt");
        writeFileSync(
          target + "NOTICE.txt",
          "Miai Mahjong by nanomena — https://riichi.miai.moe/\n" +
            "Mikiri v2612 weights, modified by groupwise 2/4/8-bit quantization; no distillation.\n",
        );
      },
    },
  ],
  resolve: {
    // 対局ページは標準エンジン＋11microだけを使い、他の重みを配布しない。
    alias: [
      { find: "ahoshogi/mahjong", replacement: at("../dist/mahjong/index.js") },
      { find: /^\.\/bundled-model\.js$/, replacement: at("./mahjong-model-source.js") },
      { find: "#yaneuraou", replacement: at("./optional-engine-disabled.js") },
      {
        find: /^\.\/assets\/(?:mini|head|soft|scaled)\.asset\.js$/,
        replacement: at("./optional-engine-disabled.js"),
      },
    ],
  },
  build: {
    outDir: at("../.work/pages"),
    emptyOutDir: true,
    manifest: "asset-map.json",
    rolldownOptions: {
      input: {
        reversi: at("./index.html"),
        shogi: at("./shogi/index.html"),
        mahjong: at("./mahjong/index.html"),
        mahjongCpu: at("./mahjong/cpu/index.html"),
      },
    },
  },
});
