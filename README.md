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

三麻は `three`、四麻は `four`、四麻Hは `fourH`。2・4・8ビット版の全9モデル（合計約143 MB）をnpmパッケージに同梱します。Node.jsではローカルファイルから、ブラウザではアプリと一緒に配信したアセットから、指定した1種だけを読み込みます。自前配信やNode.jsのローカルファイルを使う場合は、モデルを置いたディレクトリを `modelBaseUrl` に指定できます。ブラウザは既定で単一スレッドのWASMを使います。Viteで組み込む場合は `worker.format: "es"` を指定してください。

## 対局・解析デモ

オセロ・将棋・麻雀をブラウザで遊べます。麻雀は局面解析ページの「CPU対戦」から、1人とCPU 3人で東風戦を始められます。手牌を押して打牌し、リーチは宣言後に切る牌を選びます。25,000点持ち、赤各1枚、テンパイ連荘、南入なしです。

- 入門はシャンテン数と受け入れ枚数を重視する門前型で、モデルを取得しません。
- ふつうは四麻Q4の上位の合法手から選び、和了や明確な一位を優先します。
- 強いは同じ四麻Q4の合法候補の一位を選びます。

ふつう・強いは約14 MBの重みとWASMを3席で共有します。各席の推論には自分の手牌と公開情報だけを渡し、進行・合法手・精算は [majiang-core](https://github.com/kobalab/majiang-core)（MIT）が担当します。いずれのデモも特別な配信ヘッダーは不要です。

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

Pagesビルド後に `node --test test/mahjong-cpu.test.js` で対局を、Chromiumを用意して `node test/mahjong-cpu-demo.js` でスマホ幅の操作を検証できます。`node test/mahjong-strength.js 1 3` はシード1から3種類の山を使い、入門2人・ふつう1人・強い1人で席を入れ替えて計12戦の順位を集計します。Q4を使うため時間がかかります。

[オセロの評価器](engine/reversi/README.md) · [やねうら王の再ビルド](engine/yaneuraou/README.md) · [npm公開手順](.github/RELEASING.md)

## ライセンス

標準エンジンと共通APIは [MIT](LICENSE)。やねうら王の本体と接続コードは
[GPLv3](engine/yaneuraou/LICENSE) です。モデルなどのライセンスは [licenses](licenses/) を参照してください。

麻雀エンジン [Mikiri](https://github.com/nanomena/mikiri/tree/v2612) は [MIT](licenses/MIKIRI-MIT-LICENSE.txt)。
**Miai Mahjong by nanomena**（https://riichi.miai.moe/）。麻雀の重みは公式v2612からグループ単位で2・4・8ビットに量子化した派生物（蒸留なし）で、[Miai Model License 1.0](licenses/MIAI-MODEL-LICENSE.txt) です。
