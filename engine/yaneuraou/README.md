# やねうら王

やねうら王は `ahoshogi` に同梱されています。[使い方とブラウザの設定](../../README.md#やねうら王に切り替える) は本体のREADMEを参照してください。[USI接続コード](../../src/yaneuraou/) も同じリポジトリにあります。

## ソースと再ビルド

[やねうら王のコミット `178e1ea`](https://github.com/yaneurao/YaneuraOu/tree/178e1ea8898d953973ea574c90b93b21903ea87f) から、`source/` とビルドに必要な `tools/build/` を同梱しています。
著作権表示は各ファイル、許諾条件は [LICENSE](LICENSE) を参照してください。
2026-12-16 に有限時間の go が終了するまで待機する処理、スレッドプール数変更、
Closureの無効化を加えた版です。元ソースへの変更は全て `build.sh` で適用します。

WASMを再ビルドする場合は、LinuxでGNU Make、Python 3、[emsdk](https://github.com/emscripten-core/emsdk) を用意し、リポジトリのルートで対象に合わせて実行します。

- ブラウザ用は emsdk 3.1.43 を有効にして `just wasm browser`
- Node.js用は emsdk 4.0.23 を有効にして `just wasm node`
