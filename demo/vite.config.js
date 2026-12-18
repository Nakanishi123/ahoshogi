import { cpSync, mkdirSync, writeFileSync } from "node:fs";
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
      output: {
        // パッケージのアセットをそのまま使い、公開済みの相対パスを維持する。
        assetFileNames: ({ names }) =>
          names.some((name) => name.endsWith(".mikiriq"))
            ? "models/mahjong/v2612/[name][extname]"
            : "assets/[name]-[hash][extname]",
      },
      input: {
        reversi: at("./index.html"),
        shogi: at("./shogi/index.html"),
        mahjong: at("./mahjong/index.html"),
        mahjongCpu: at("./mahjong/cpu/index.html"),
      },
    },
  },
});
