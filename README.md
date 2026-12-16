# ahoshogi

ブラウザとNode.js 22以上で動く将棋エンジン。ESMとTypeScriptの型定義を同梱しています。

局面を採点する評価モデル（`model`）、先の手順を読む探索エンジン（`backend`）、対局の強さ（`level`）を個別に指定できます。どちらのエンジンもWASMで動きます。

```sh
npm install ahoshogi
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

## 探索エンジン

`backend` を省略すると、本体に同梱したRust製の [rsshogi-nnue-mini](https://github.com/nyoki-mtl/rsshogi-nnue-mini) をKA2とMultiPVに対応させた版が動きます。ブラウザで専用のレスポンスヘッダーは不要です。

C++製のやねうら王も同梱しています。`backend: yaneuraou` で切り替えられます。ブラウザでは選んだエンジンとモデルに必要なデータを遅延読み込みします。

```ts
import { createEngine, yaneuraou } from "ahoshogi";

const engine = await createEngine({ backend: yaneuraou, model: "11mini", level: 5 });
```

ブラウザでやねうら王を使うページには `Cross-Origin-Opener-Policy: same-origin` と `Cross-Origin-Embedder-Policy: require-corp` が必要です。

## 強さの調整

1〜9は [Stockfish の Skill Level](https://official-stockfish.github.io/docs/stockfish-wiki/Stockfish-FAQ.html#how-do-skill-level-and-uci-elo-work) を参考に、同じ深さで読んだ上位候補から評価差に応じて抽選します。低いレベルほど次善手を選びやすく、一手詰めと入玉宣言は優先します。相手の一手詰めや宣言勝ちも回避できる場合は防ぎます。10は抽選せずエンジンの最善手を返します。段級位との対応は未測定です。

各段階の設定は `skillLevels[5]` などで参照できます。`onInfo` の `multiPV` は候補の順位です。結果の `pv`、`score` は選んだ手に対応し、評価がないときは `score` が `null` になります。外部エンジンが MultiPV 非対応の場合は候補の抽選を省きます。

## License

標準エンジンと共通APIは [MIT](LICENSE)。やねうら王の [本体・WASM](engine/yaneuraou/) と [接続コード](src/yaneuraou/) は [GPLv3](engine/yaneuraou/LICENSE) です。モデルなどの表示は [licenses](licenses/) にあります。
