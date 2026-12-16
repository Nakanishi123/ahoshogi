# npm への公開

GitHub の Settings → Secrets and variables → Actions で Repository secret **`NPM_TOKEN`** を登録します。[npm の Granular Access Token](https://docs.npmjs.com/creating-and-viewing-access-tokens/) は Packages and scopes で `Read and write (publish and stage)` を選び、`Bypass two-factor authentication` を有効にします。初回は未作成のパッケージを両方作成できる権限が必要です。公開後は対象を `ahoshogi` と `ahoshogi-yaneuraou` に限定できます。

公開するコミットにバージョンタグを付けて Push します。次の例では **両パッケージが npm に一般公開されます**。タグを作成できる人は GitHub の Rulesets で制限できます。

```sh
git tag v0.1.0
git push origin v0.1.0
```

- `v0.1.0` は npm の `latest`、`v0.2.0-rc.1` は `next` へ公開されます。先頭の `v` は省略できます。
- バージョンは CI 内だけで両方の package.json に反映されます。リポジトリへの自動コミットはありません。
- `just ci` が検証した2つの tarball を公開します。片方だけ失敗したときは GitHub Actions で `Re-run failed jobs` を選んでください。
- 手元で公開せず試す場合は `just pack` で `artifacts/` に生成したファイルを利用側で `npm install /path/to/package.tgz` します。
