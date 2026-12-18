# オセロエンジン

合法手の生成、盤面の評価、探索を行う依存なしのRustエンジンです。Edaxやkuroobi本体は同梱していません。

```sh
bash engine/reversi/build.sh
node engine/reversi/check-wasm.mjs
```

WASMの出力先は `.work/engines/reversi/engine.wasm`。既定の探索は読みの深さを一段ずつ増やします。
パスでは深さを消費せず、両者が打てなければ実際の石数差で終局します。時間やノードの上限に達した場合は、
最後まで読めた深さの結果を返します。

## 評価モデル

`model.bin` は131,370バイト。回転・反転したパターンで重みを共有し、Edax 4.7の候補手の評価を教師に
追加学習した版です。Edaxの実行ファイルや重みは使いません。

- 元のファイル名：`matched-131kb-edaxwarm.bin`
- SHA-256：`2816aa354dc3621aa73e8fc05771845efef82a7848c0d3719c8b0f8e026e6326`

## WASMとの接続

盤面は手番側・相手側のビット盤で渡します。a1が0、h8が63です。
`model_ptr()` が返す位置へ重みをコピーします。先に `model_len()` と重みのバイト数が一致することを確認してください。
コピー後に`model_load(サイズ)` で初期化します。
`search(手番側, 相手側, 深さ, ノード上限)` は着手位置を返し、打てない場合は `-1` を返します。
探索の詳細は `last_score()`、`last_depth()`、`last_nodes()`、`last_exact()` で取得できます。
