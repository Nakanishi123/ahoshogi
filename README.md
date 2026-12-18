# ahoshogi

ブラウザとNode.js 22以上で動く、将棋・オセロのWASMエンジンです。どちらも同じnpmパッケージに入っています。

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

## 対局デモ

オセロと将棋の両方で、ブラウザ内のAIと対局できます。デモの将棋には標準エンジンを使うため、特別な配信ヘッダーは不要です。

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

デモだけなら、`engine/mini/upstream` と `engine/toolchains.env` に指定されたRustの
`wasm32-unknown-unknown` ターゲットを用意し、`npm run build:pages` を実行します。
出力先は `.work/pages/`。手元では `npx vite preview --config demo/vite.config.js` で開けます。

[オセロの評価器](engine/reversi/README.md) · [やねうら王の再ビルド](engine/yaneuraou/README.md) · [npm公開手順](.github/RELEASING.md)

## ライセンス

標準エンジンと共通APIは [MIT](LICENSE)。やねうら王の本体と接続コードは
[GPLv3](engine/yaneuraou/LICENSE) です。モデルなどのライセンスは [licenses](licenses/) を参照してください。
