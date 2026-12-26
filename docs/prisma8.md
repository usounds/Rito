# Prisma 8 移行

1. 既存の15テーブル、複合キー、配列、日時精度、外部キー、独自関数を確認する。検索の除外条件、集計順、OAuth の更新時刻も比較対象とする。
2. PostgreSQL 17 の一時 DB に旧スキーマを適用し、ネイティブ契約を生成する。既存 DB への差分を検査する。
3. Backend の取り込みと OAuth を移行し、Docker E2E を実施する。
4. Frontend の検索、集計、認証、テストデータ生成を移行する。
5. 新規 DB 構築と既存 DB の移行手順を分け、Docker と CI の設定を更新する。
6. 旧 Client、アダプター、生成コマンドを撤去する。
7. ビルド、単体テスト、DB 結合テスト、Docker、性能検証を実施する。

本番 DB は変更しない。旧マイグレーションは履歴として保管する。

## 実装と検証

Prisma 8.0.1 の PostgreSQL ランタイムに移行した。両アプリの契約は `prisma/schema.prisma` に置く。Backend 側を編集し、Frontend で `pnpm run prisma:copy` を実行する。CI は両ファイルの一致を検査する。各アプリで `pnpm run prisma:generate` を実行すると、型と JSON が `src/generated` に生成される。

旧 Client とアダプターは撤去済み。主キー以外の一意制約で競合する Tag と Comment は PostgreSQL の ON CONFLICT を使う。OAuth セッションの更新時刻は書き込み時に明示する。旧 SQL 関数は Verified タグを参照し、従来の timestamp 戻り値に合わせて UTC に変換する。

## リリース手順

以下は Backend ディレクトリで、対象の DATABASE_URL を確認して実行する。アプリの起動時には DB を変更しない。契約に対応する DB を準備してから両アプリを切り替える。

```sh
pnpm install --frozen-lockfile
pnpm run prisma:generate
pnpm exec prisma migration check
```

### 旧スキーマがある DB の初回移行

事前にバックアップを確保する。まず `pnpm exec prisma db verify --schema-only` で既存の構造を照合する。不一致なら作業を止めて差分を確認する。一致した場合に限り次を実行する。署名は DB に Prisma の管理情報を書き込む。既存のテーブルにベースラインを再適用しない。

```sh
pnpm exec prisma db sign --no-advance-ref
pnpm exec prisma db verify
```

### 空の DB と以降のマイグレーション

```sh
pnpm exec prisma db migrate --dry-run
pnpm run prisma:migrate
pnpm exec prisma db verify
```

Prisma 8 のベースラインは `backend/migrations` にある。旧履歴は `backend/prisma/migrations` に保存した。ローカル開発専用の `prisma:apply` は db update を使う。SQL 関数を利用する環境では、既存の rito、web_anon ロールと公開範囲を確認し、必要に応じて `backend/functions` の両 SQL を別途適用する。アプリ本体はこの関数に依存しない。

### 検証記録

- 一時 PostgreSQL 17 で旧スキーマからの署名と空 DB からのマイグレーションを個別に検証した。両 DB で db verify が成功した。本番 DB は未変更。
- Docker で Backend のイベント処理と OAuth、Frontend の日本語・英語トップ、検索、プロフィール、ステータス、API を確認した。
- シード2件に500人・1万件を追加した一時 DB で、ウォームアップ後に各20回測定した。投稿者ごとの新着12件は中央値約4.1 ms、Tech タグ検索は約1.0 ms。ローカルのクエリ単体の参考値で、HTTP や本番負荷は含まない。
- Playwright は Chromium、Firefox、WebKit、Mobile Chrome、Mobile Safari の5構成で137件合格、3件スキップ。スキップはモバイル専用のドロワーをデスクトップで除外した分。新設の DB 結合テストは全構成で合格した。
- Backend 180件、Frontend 341件の単体テストと両方の型検査が成功。Backend Docker E2E の関数カバレッジは 96.4%。
