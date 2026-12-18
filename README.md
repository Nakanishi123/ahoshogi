# ahoshogi

ブラウザとNode.js 22以上で動く、将棋・オセロ・麻雀のWASMエンジンです。ひとつのnpmパッケージから使えます。

```sh
npm install ahoshogi
```

## 使う

将棋で初手▲7六歩への応手を調べます。

```ts
import { createEngine } from "ahoshogi";

const engine = await createEngine({ level: 5 });
try {
  const { bestMove } = await engine.search({ moves: ["7g7f"] });
  console.log(bestMove);
} finally {
  engine.dispose();
}
```

将棋の強さはレベル1〜10で指定できます。やねうら王を使う場合は `yaneuraou` を読み込み、
`createEngine({ backend: yaneuraou })` とします。ブラウザでやねうら王を動かす場合だけ、
`Cross-Origin-Opener-Policy: same-origin` と
`Cross-Origin-Embedder-Policy: require-corp` が必要です。

オセロだけなら `ahoshogi/reversi` を使います。将棋のデータは読み込みません。

```ts
import { createReversiEngine, initialReversiPosition } from "ahoshogi/reversi";

const engine = await createReversiEngine();
try {
  const { move } = await engine.search({ position: initialReversiPosition(), depth: 5 });
  console.log(move); // a1が0。打てないときはnull
} finally {
  engine.dispose();
}
```

## 麻雀

`ahoshogi/mahjong` は、指定した座席のMJAIイベントから着手候補を返します。牌譜の解析や対局システムへの組み込み用で、点数管理や対局進行は呼び出し側で行います。

```ts
import { createMahjongEngine, type MjaiEvent } from "ahoshogi/mahjong";

async function analyze(events: MjaiEvent[]) {
  const engine = await createMahjongEngine({ variant: "four", bits: 4, seat: 0 });
  try {
    return await engine.feed(events, { withOutcome: true });
  } finally {
    await engine.close();
  }
}
```

三麻は `three`、四麻は `four`、四麻Hは `fourH`。4ビット版（約14 MB/種）は同梱し、使用する1種だけ読み込みます。2・8ビット版はPagesから取得します。自前配信やNode.jsのローカルファイルを使う場合は、モデルを置いたディレクトリを `modelBaseUrl` に指定できます。ブラウザは既定で単一スレッドのWASMを使います。Viteで組み込む場合は `worker.format: "es"` を指定してください。

## 対局・解析デモ

オセロと将棋の両方で、ブラウザ内のAIと対局できます。麻雀はサンプルまたはMJAIを貼って着手候補を調べられます。いずれも特別な配信ヘッダーを必要としません。

PRの「対局デモ（GitHub Pages）」は動作をテストし、`games-preview` を保存します。公開する場合は、
マージ後にリポジトリの「Settings → Pages」で公開元を「GitHub Actions」にし、同じワークフローを
`main` から手動実行します。npm公開とは別です。

## 開発

```sh
git submodule update --init
npm ci --ignore-scripts
bash scripts/install-engine-tools.sh
npm run build:engines
npm test
```

デモだけなら、`engine/mini/upstream` と `engine/mahjong/upstream` を初期化し、指定のRustの
`wasm32-unknown-unknown` ターゲットを用意して `npm run build:pages` を実行します。
出力先は `.work/pages/`。手元では `npx vite preview --config demo/vite.config.js` で開けます。

[オセロの評価器](engine/reversi/README.md) · [やねうら王の再ビルド](engine/yaneuraou/README.md) · [npm公開手順](.github/RELEASING.md)

## ライセンス

標準エンジンと共通APIは [MIT](LICENSE)。やねうら王の本体と接続コードは
[GPLv3](engine/yaneuraou/LICENSE) です。モデルなどのライセンスは [licenses](licenses/) を参照してください。

麻雀エンジン [Mikiri](https://github.com/nanomena/mikiri/tree/v2612) は [MIT](licenses/MIKIRI-MIT-LICENSE.txt)。
**Miai Mahjong by nanomena**（https://riichi.miai.moe/）。麻雀の重みは公式v2612からグループ単位で2・4・8ビットに量子化した派生物（蒸留なし）で、[Miai Model License 1.0](licenses/MIAI-MODEL-LICENSE.txt) です。
