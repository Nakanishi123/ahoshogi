import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));
export default defineConfig({
  root: at("."),
  base: "./",
  resolve: {
    // 対局ページは標準エンジン＋11microだけを使い、他の重みを配布しない。
    alias: [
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
      input: { reversi: at("./index.html"), shogi: at("./shogi/index.html") },
    },
  },
});
