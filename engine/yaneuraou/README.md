# やねうら王を再ビルドする

やねうら王のWASMは `ahoshogi` に同梱しています。上流のコミットは
リポジトリの `engine/yaneuraou/upstream` サブモジュールで固定し、ローカル差分は
`engine/yaneuraou/patches/` で管理しています。

npmパッケージの `dist/yaneuraou/corresponding-source/` には、両WASMビルドに
使ったパッチ適用済みソース、補助スクリプト、上流コミット、ライセンスを
まとめています。このディレクトリをコピーすれば、Gitやサブモジュールなしで
単体ビルドできます。GNU Make、Python 3、[emsdk](https://github.com/emscripten-core/emsdk)
を用意してください。Emscriptenのバージョンは同梱の `toolchains.env` を参照してください。

```sh
# ブラウザ用のemsdk 3.1.43を有効にして実行
bash build.sh browser
# Node用のemsdk 4.0.23を有効にして実行
bash build.sh node
```

一つのemsdkディレクトリで両バージョンを並行利用せず、
個別に用意して `EMSDK_BROWSER_ROOT` / `EMSDK_NODE_ROOT` を指定できます。
各コマンドは `wasm/<対象>/{2048,4096}/` に出力します。第2引数で出力先を指定でき、
SDKと出力先の相対パスはコマンドを実行したディレクトリを基準にします。
