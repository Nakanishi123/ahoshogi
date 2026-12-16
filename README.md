# ahoshogi

ブラウザとNode.js 22以上で動く将棋エンジン。ESMとTypeScriptの型定義を同梱しています。

```sh
just pack
# 利用側のプロジェクトで実行
npm install /path/to/ahoshogi/artifacts/ahoshogi-0.1.0.tgz
```

```ts
import { createEngine } from "ahoshogi";

const engine = await createEngine({ model: "chinpansy3", level: "normal" });
try {
  const result = await engine.search({ moves: ["7g7f"] });
  console.log(result.bestMove, result.score, result.pv);
} finally {
  engine.dispose();
}
```

- `model` は `chinpansy3`（既定）、`chinpansy1.3`、`11mini`、`11micro`。KA2の重みを `Uint8Array` でも渡せます。
- `level` は `easy`、`normal`、`hard`、`max`（既定、約10秒）。`search({ level: "hard", timeMs: 500 })` のように一手ごとにも変更できます。深さ上限に達すると早く返ります。
- `position` は `"startpos"` またはSFEN、`moves` はそこからのUSI指し手。中断は `engine.stop()` または `AbortSignal` で行い、探索中のPromiseは `AbortError` で終了します。

やねうら王を使う場合は `ahoshogi-yaneuraou-0.1.0.tgz` もインストールし、`import { yaneuraou } from "ahoshogi-yaneuraou"` して `createEngine({ backend: yaneuraou })` に渡します。ブラウザでは `Cross-Origin-Opener-Policy: same-origin` と `Cross-Origin-Embedder-Policy: require-corp` が必要です。

## License

`ahoshogi` は [MIT](LICENSE)。同梱物の表示は [licenses](licenses/) にあります。別パッケージの `ahoshogi-yaneuraou` はやねうら王本体、WASM、接続コードを含め GPLv3（同パッケージの `LICENSE`） です。
