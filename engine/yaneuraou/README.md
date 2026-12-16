# やねうら王

`ahoshogi` に同梱するやねうら王のC++ソースとWASMです。USI接続コードは `src/yaneuraou/` にあります。
ブラウザでは `Cross-Origin-Opener-Policy: same-origin` と
`Cross-Origin-Embedder-Policy: require-corp` が必要です。

[やねうら王](https://github.com/yaneurao/YaneuraOu/tree/178e1ea8898d953973ea574c90b93b21903ea87f)
の同版の `source/` とビルドに必要な `tools/build/` を同梱しています。
著作権表示は各ファイル、許諾条件は [LICENSE](LICENSE) を参照してください。
2026-12-16 に有限時間の go が終了するまで待機する処理、スレッドプール数変更、
Closureの無効化を加えた版です。元ソースへの変更は全て `build.sh` で適用します。

LinuxでGNU Make、Python 3、[emsdk](https://github.com/emscripten-core/emsdk) を用意し、
3.1.43 を有効にして `bash build.sh browser`、4.0.23 を有効にして
`bash build.sh node` を実行します。その後リポジトリのルートで `npm run build` を実行してください。
