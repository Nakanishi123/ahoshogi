# ahoshogi

ブラウザとNode.js 22以上で動く将棋エンジン。ESMとTypeScriptの型定義を同梱しています。

```sh
just pack
# 利用側のプロジェクトで実行
npm install /path/to/ahoshogi/artifacts/ahoshogi-0.1.0.tgz
```

```ts
import { createEngine } from "ahoshogi";

const engine = await createEngine({ model: "chinpansy3", level: 5 });
try {
  const result = await engine.search({ moves: ["7g7f"] });
  console.log(result.bestMove, result.score, result.pv);
} finally {
  engine.dispose();
}
```

- `model` は `chinpansy3`（既定）、`chinpansy1.3`、`11mini`、`11micro`。KA2の重みを `Uint8Array` でも渡せます。
- `level` は 1〜10。従来の `easy`（1）、`normal`（5）、`hard`（8）、`max`（10、既定、約10秒）も使えます。`search({ level: 7, timeMs: 500 })` のように一手ごとにも変更できます。
- `position` は `"startpos"` またはSFEN、`moves` はそこからのUSI指し手。中断は `engine.stop()` または `AbortSignal` で行い、探索中のPromiseは `AbortError` で終了します。

やねうら王を使う場合は `ahoshogi-yaneuraou-0.1.0.tgz` もインストールし、`import { yaneuraou } from "ahoshogi-yaneuraou"` して `createEngine({ backend: yaneuraou })` に渡します。ブラウザでは `Cross-Origin-Opener-Policy: same-origin` と `Cross-Origin-Embedder-Policy: require-corp` が必要です。

## 強さの調整

1〜9は [Stockfish の Skill Level](https://official-stockfish.github.io/docs/stockfish-wiki/Stockfish-FAQ.html#how-do-skill-level-and-uci-elo-work) を参考に、同じ深さで読んだ上位候補から評価差に応じて抽選します。低いレベルほど次善手を選びやすく、一手詰めと入玉宣言は優先します。相手の一手詰めや宣言勝ちも回避できる場合は防ぎます。10は抽選せずエンジンの最善手を返します。段級位との対応は未測定です。

各段階の設定は `skillLevels[5]` などで参照できます。`onInfo` の `multiPV` は候補の順位です。結果の `pv`、`score` は選んだ手に対応し、評価がないときは `score` が `null` になります。外部エンジンが MultiPV 非対応の場合は候補の抽選を省きます。

## License

`ahoshogi` は [MIT](LICENSE)。同梱物の表示は [licenses](licenses/) にあります。別パッケージの `ahoshogi-yaneuraou` はやねうら王本体、WASM、接続コードを含め GPLv3（同パッケージの `LICENSE`） です。
