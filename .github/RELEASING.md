# npm への公開

GitHub の Settings → Secrets and variables → Actions で Repository secret **`NPM_TOKEN`** を登録します。[npm の Granular Access Token](https://docs.npmjs.com/creating-and-viewing-access-tokens/) は Packages and scopes で `Read and write (publish and stage)` を選び、`Bypass two-factor authentication` を有効にします。初回はパッケージを新規作成できる権限が必要です。公開後は対象を `ahoshogi` に限定できます。

公開するコミットにバージョンタグを付けて Push します。次の例では **やねうら王を含む `ahoshogi` が npm に一般公開されます**。タグを作成できる人は GitHub の Rulesets で制限できます。

```sh
git tag v0.1.0
git push origin v0.1.0
```

- `v0.1.0` は npm の `latest`、`v0.2.0-rc.1` は `next` へ公開されます。先頭の `v` は省略できます。
- CI がタグのバージョンを作業用の `package.json` に反映します。リポジトリへの自動コミットはありません。
- CI が `ahoshogi` を1つの圧縮ファイル（`.tgz`）にまとめ、別のプロジェクトにインストールしてテストします。テストに通ったファイルをそのまま npm に公開します。
- 公開時に手元で `.tgz` を作成したり Git に登録したりする必要はありません。公開前にインストールを試す場合のみ、`just pack` で `artifacts/` に生成できます。
