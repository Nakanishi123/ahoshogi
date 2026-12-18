# ahoshogi

ブラウザとNode.js 22以上で動く将棋エンジンです。`ahoshogi` ひとつに標準エンジンとやねうら王、4つの評価モデル、TypeScriptの型定義を同梱しています。

```sh
npm install ahoshogi
```

## 標準エンジンで一手読む

`backend` を省略すると、Rust製の [rsshogi-nnue-mini](https://github.com/nyoki-mtl/rsshogi-nnue-mini) をKA2とMultiPVに対応させた版が動きます。次の例では、初手▲7六歩に対する後手の応手を調べます。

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

## やねうら王に切り替える

同じ `ahoshogi` から `yaneuraou` を読み込み、`backend` に渡します。追加のインストールは不要です。

```ts
import { createEngine, yaneuraou } from "ahoshogi";

const engine = await createEngine({ backend: yaneuraou, model: "chinpansy3", level: 5 });
try {
  const result = await engine.search({ moves: ["7g7f"] });
  console.log(result.bestMove, result.score, result.pv);
} finally {
  engine.dispose();
}
```

ブラウザでは選んだエンジンのWASMと、指定したモデルに必要なデータを遅延読み込みします。やねうら王を使うページに限り、次のレスポンスヘッダーが必要です。

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

## 設定

- `model` は `chinpansy3`（既定）、`chinpansy1.3`、`11mini`、`11micro`。KA2の重みを `Uint8Array` でも渡せます。
- `level` は 1〜10。従来の `easy`（1）、`normal`（5）、`hard`（8）、`max`（10、既定、約10秒）も使えます。`search({ level: 7, timeMs: 500 })` のように一手ごとにも変更できます。
- `position` は `"startpos"` またはSFEN、`moves` はそこからのUSI指し手。中断は `engine.stop()` または `AbortSignal` で行い、探索中のPromiseは `AbortError` で終了します。

## 強さの調整

1〜9は [Stockfish の Skill Level](https://official-stockfish.github.io/docs/stockfish-wiki/Stockfish-FAQ.html#how-do-skill-level-and-uci-elo-work) を参考に、同じ深さで読んだ上位候補から評価差に応じて抽選します。低いレベルほど次善手を選びやすく、一手詰めと入玉宣言は優先します。相手の一手詰めや宣言勝ちも回避できる場合は防ぎます。10は抽選せずエンジンの最善手を返します。段級位との対応は未測定です。

各段階の設定は `skillLevels[5]` などで参照できます。`onInfo` の `multiPV` は候補の順位です。結果の `pv`、`score` は選んだ手に対応し、評価がないときは `score` が `null` になります。外部エンジンが MultiPV 非対応の場合は候補の抽選を省きます。

## 開発用ビルド

npmから利用するだけならRust、emsdk、サブモジュールは不要です。
開発・公開用のWASMは、固定された上流ソースからビルドします（Linux）。

```sh
git submodule update --init
npm ci --ignore-scripts
bash scripts/install-engine-tools.sh
npm run build:engines
npm test
npm run test:pack
```

- `engine/mini/`: rsshogi-nnue-miniの上流ソース、MultiPVパッチ、KA2アダプタ。
- `engine/yaneuraou/`: やねうら王の上流ソース、WASM向けパッチとビルドスクリプト。
- `engine/toolchains.env`: Rustと、ブラウザ用・Node用のEmscriptenの固定バージョン。
- `assets/`: 学習済み将棋モデル。WASM・JSの生成物は `.work/engines/` と `dist/` に出力し、Gitには入れません。

各パッチは上流のスナップショットにだけ適用され、サブモジュールは変更しません。
ブラウザテストは、`npx playwright install --with-deps chromium webkit` の後、
`npm run test:browser` で実行します。
[やねうら王の対応ソースと再ビルド](engine/yaneuraou/README.md) · [公開手順](.github/RELEASING.md)

## License

標準エンジンと共通APIは [MIT](LICENSE)。やねうら王の [本体・WASM](engine/yaneuraou/) と [接続コード](src/yaneuraou/) は [GPLv3](engine/yaneuraou/LICENSE) です。モデルなどの表示は [licenses](licenses/) にあります。

## オセロ（Reversi）

同じ `ahoshogi` パッケージにオセロ用のWASMエンジンが入っています。オセロだけなら
`ahoshogi/reversi` を使うと、将棋側のWASM・モデルは読み込みません。

```ts
import { createReversiEngine, initialReversiPosition } from "ahoshogi/reversi";

const engine = await createReversiEngine();
try {
  const { move } = await engine.search({ position: initialReversiPosition(), depth: 5 });
  console.log(move); // a1 = 0、h8 = 63。打てないときは null
} finally {
  engine.dispose();
}
```

評価には、Edaxの手候補のスコアで追加学習した131,370バイトの試作重みを使います。
Edax本体やその重みを利用時に読み込むことはありません。
試作の探索と評価器のWASM移植で、kuroobi本体を含むわけではありません。

### GitHub Pagesのオセロデモ

`npm ci` と `wasm32-unknown-unknown` を入れた固定Rustツールチェーンで
`npm run build:pages` を実行すると、オセロのみの静的サイトが `.work/pages/` にできます。
既存の将棋用エンジン、Emscripten、サーバー、クロスオリジン隔離ヘッダーは不要です。

- PRの `Reversi demo (GitHub Pages)` は実ブラウザで1局面を試し、`reversi-preview` を保存します。PRから公開はしません。
- 公開する場合は、マージ後に **Settings → Pages → Build and deployment → Source → GitHub Actions** を選び、**Actions → Reversi demo (GitHub Pages) → Run workflow** を `main` で実行してください。npm公開とは別の操作です。
- 手元では `npx vite preview demo --outDir ../.work/pages` でも試せます。
