---
name: update
description: Project Rito の各パッケージ（backend / frontend / extension）のパッケージ更新、pnpm audit（脆弱性・deprecations）・pnpm peers check・GitHub (gh) アラートの全件対応、および lint・型チェック・ビルド・単体テスト・E2E テストの正常終了までを柔軟に管理します。パッケージ更新、脆弱性・非推奨・peer 警告修正、pnpm audit / gh アラート対応、または /update が指示されたときに使用します。
---

# Update & Security Skill

このスキルは、Project Rito の各パッケージ（`backend` / `frontend` / `extension`）におけるパッケージ更新、脆弱性・GitHub アラートの全件対応、および各種テスト・ビルド・E2E の正常終了までを、状況に応じて柔軟に実行・管理します。

> [!IMPORTANT]
> **スキル編集 vs スキル実行の判別**:
> ユーザーが「スキルを作って / 更新して / 改善して」と依頼した場合は、このドキュメント（または関連スクリプト）の編集のみを行い、パッケージ更新コマンドを実行しないでください。実際に更新・アラート対応・検証を行う依頼（例: `/update`、パッケージ更新の実行指示）を受けた場合のみ、以下のワークフローを実行してください。

## 実行方針（融通を利かせるための原則）

1. **スコープの柔軟性**:
   - 指示に応じて、全3ディレクトリ（`backend` / `frontend` / `extension`）または特定ディレクトリ（例: `frontend` のみ、`backend` のみ、`extension` のみ）を対象とする。
   - Project Rito にはルート単一の `pnpm-workspace.yaml` / `pnpm-lock.yaml` は存在せず、`backend/`・`frontend/`・`extension/` がそれぞれ独立した `package.json`・`pnpm-workspace.yaml`・`pnpm-lock.yaml` を持つ構成である。実行時に各配下の構成を動的に確認する。
2. **未コミット変更の保護**:
   - 未コミットの変更があっても**自動では中断しない**。先に `git status` / `git diff --stat` で既存の差分を把握し、それを上書き・破棄せず維持したまま作業する。
   - ユーザーの明示的な指示がない限り、`git commit` や `git push` は行わない。
3. **自力復旧を優先した継続**:
   - 依存関係の更新に伴う軽微な破壊的変更（型エラー、Lint エラー、古い `pnpm-workspace.yaml` の `overrides` 残存、テスト修正、Playwright ブラウザ未導入等）で即停止せず、原因を調査してプロジェクト規約（既存 UI・スタイルの維持、`any` 禁止等）の範囲内で修正し、再検証する。
   - 大きな設計変更・UI 変更が必要な場合、または認証・シークレット操作・環境制約で自力解消できない場合のみ停止してユーザーに報告する。
4. **実行環境・ツール規約への配慮**:
   - シェルコマンドはプロジェクト規約（`.agents/skills/rtk/SKILL.md`）に従い、`rtk` プレフィックスを付与する（例: `rtk pnpm --dir frontend test`）。
   - ネットワークやホーム設定（`~/.config/gh`、`~/.npmrc`、`pnpm` 設定・ストア、Next.js ビルド等）へのアクセスがサンドボックスで制限される場合は、環境の実行ルールに従って必要最小限のコマンドのみ権限付きで実行する。

---

## ワークフロー

### 1. 事前確認と対象検出（自動実行）
プロジェクトルートで以下を確認し、作業範囲と現状を把握します。

1. **変更状態の記録**:
   - `git status` および `git diff --stat` を実行し、開始時点の未コミット変更を把握する（以降、既存差分は保持する）。
2. **対象ディレクトリとスクリプトの検出**:
   - `backend/`・`frontend/`・`extension/` の各 `package.json` と `pnpm-workspace.yaml` を確認する。
   - 各ディレクトリの `scripts.update` 内容、ビルド / Lint / 型チェック / テスト / E2E スクリプト、および `minimumReleaseAge`・`minimumReleaseAgeExclude`・`overrides` を把握する。
3. **現状のベースライン確認（推奨）**:
   対象ディレクトリ（`<dir>`: `backend` / `frontend` / `extension`）ごとに以下を実行する:
   - `pnpm --dir <dir> outdated`（更新候補）
   - `pnpm --dir <dir> audit`（脆弱性）
   - `pnpm --dir <dir> audit deprecations`（非推奨パッケージ。1件以上あると終了コード 1 になるため、新規増分の切り分けに使う）
   - `pnpm --dir <dir> peers check`（peer dependency 不整合。1件以上あると終了コード 1 になるため、出力や `--json` で中身を確認する）

---

### 2. パッケージのアップデート（`backend` / `frontend` / `extension` 対応）
対象範囲に応じて、各ディレクトリを順次更新します。

1. **更新コマンドの実行**:
   各ディレクトリ（`<dir>`）は独立したロックファイルを持つため、対象ごとに順次実行する:
   - `pnpm --dir <dir> run update`
     - `backend`: `pnpm up -L && pnpm install`
     - `frontend`: `pnpm dlx npm-check-updates -u && pnpm install && pnpm update`
     - `extension`: `pnpm dlx npm-check-updates --cooldown 1 -u && pnpm install && pnpm update`
   - 必要に応じて `pnpm --dir <dir> update` を実行し、マイナー / パッチ更新および推移的依存も最新化する。
   - セマンティックバージョニング範囲内のみで更新したい場合は、`pnpm --dir <dir> update` のみを実行する。
2. **`pnpm-workspace.yaml` と除外設定・セキュリティ制約の調整**:
   - 意図的なバージョン固定（例: `frontend` の `typescript` `~6.0.3` や `vitest` / `@vitest/coverage-v8` のバージョン整合等）を尊重する。
   - 更新後、`pnpm --dir <dir> outdated` を確認する:
     - `pnpm-workspace.yaml` の `overrides` に残った**古いピン留め**が更新を妨げている場合は、依存元を `pnpm --dir <dir> why <pkg>` で確認した上で古い override の削除・引き上げを行う。
     - 脆弱性対応や互換性のために指定された意図的な `overrides` は整合検証付きで維持する。
   - 全ディレクトリ共通の `minimumReleaseAge: 1440`（24時間カットオフ）を厳守する:
     - 公開から24時間未満のバージョンはサプライチェーンリスクを考慮して更新対象外とする。
     - `minimumReleaseAgeExclude` への安易な追加や、`minimumReleaseAge` 自体の緩和は行わない。直近リリースのセキュリティ修正が必要な場合でも、妥当性を確認しユーザー承認なしに例外追加しない（見送る場合は理由を報告に明記する）。
   - `@atproto/*` 等の推移的依存（例: `zod@3`、`jose@5`、`@noble/curves@1`）のようにメジャーバージョン変更が実行時破壊を引き起こすパッケージには、無理な `overrides` を行わない。
3. **Rito 固有の整合性確認（必要時）**:
   - **Prisma**: `backend` または `frontend` で `@prisma/orm-postgres` や `prisma` を更新した場合は、`pnpm --dir <dir> run prisma:generate`（`prisma contract emit`）の正常終了を確認する。スキーマは `backend/prisma/schema.prisma` が正本であり、`frontend` へ反映が必要な場合は `prisma:copy` を意識する。
   - **AT Protocol / Lexicon**: `@atcute/*` や `@atproto/*` を更新した場合は、`frontend/lex.config.js`・`extension/lex.config.js`（`lex-gen`）の生成物型整合や、`HandleOauthClientNode.ts` 等の OAuth フロー実装との互換性を確認する。
   - **WXT（ブラウザ拡張機能）**: `extension` で `wxt` 等を更新した場合は、`postinstall`（`wxt prepare`）、`compile`（`tsc --noEmit`）、および Chrome / Firefox 両ビルド（`build`）に問題がないか確認する。

---

### 3. `pnpm audit`・`deprecations`・`peers check` と GitHub (`gh`) アラートの全件対応

#### 3-1. `pnpm audit` の解消
1. 対象ディレクトリごとに `pnpm --dir <dir> audit` を実行し、脆弱性を確認する（詳細調査時は `pnpm --dir <dir> audit --json`）。
2. 脆弱性が検出された場合、以下の順で解消を試みる:
   - **`pnpm audit --fix` は安易に使用しない**（`minimumReleaseAgeExclude` への自動追加や破壊的な `overrides` 挿入を避けるため）。
   - 原因パッケージ・親パッケージの個別更新（`pnpm --dir <dir> update <pkg>`）を優先して試行する。
   - `pnpm --dir <dir> why <pkg>` で依存経路と互換性を確認し、親更新で直らない推移的依存のみ `pnpm-workspace.yaml` の `overrides` を手動調整して修正済みバージョン以上（かつ公開から24時間以上経過したバージョン）へ引き上げ、`pnpm --dir <dir> install` を再実行する。
   - 既存のバージョン範囲付き override は維持し、破壊的なメジャーバージョン override は行わない。
3. `pnpm --dir <dir> audit` を再実行し、`No known vulnerabilities found` を確認する（`@atproto/*` 等のメジャー制約や上流パッチ未提供・開発専用等で解消不能な場合のみ、影響範囲と残留理由を完了報告に明記する）。

#### 3-2. 非推奨パッケージ（`deprecations`）と Peer Dependency（`peers check`）の解消
`pnpm install` 時に `deprecated` や `peer dependency has issues` の警告が出る場合、対象ディレクトリごとに以下で検知・解消する。

1. **非推奨パッケージ対応（`pnpm --dir <dir> audit deprecations`）**:
   - `pnpm --dir <dir> audit deprecations`（詳細確認時は `--json`、影響区分確認時は `--prod` / `--dev`）を実行し、警告対象のパッケージとバージョンを確認する（検出時は終了コード 1）。
   - `pnpm --dir <dir> why <pkg>` で依存元を特定し、以下の順で解消を試みる:
     1. 直接依存が原因なら、推奨代替または非推奨解消済みの新しい版へ更新する。
     2. 推移的依存が原因なら、親パッケージを更新して新しい依存へ切り替わるか試す。
     3. 親更新で解消せず安全に置換可能なもののみ、`pnpm-workspace.yaml` の `overrides` 調整を検討する（内部パス非互換等で安全に置き換えられない場合は、破壊的な override や削除を無理に行わず、`--prod` / `--dev` の影響区分と残留理由を完了報告に明記する）。
   - 対応後に `pnpm --dir <dir> audit deprecations` を再実行し、`No deprecated packages found`（またはベースラインからの新規悪化なし＋残留理由の確定）を確認する。
2. **Peer Dependency 不整合対応（`pnpm --dir <dir> peers check`）**:
   - `pnpm --dir <dir> peers check`（詳細確認時は `--json`）を実行し、未充足・競合している peer 依存を特定する（検出時は終了コード 1）。
   - 以下の順で原因を確認・解消する（同一パッケージの更新→不整合→戻しの往復は 1 サイクルまでとし、無限ループを避ける）:
     1. `pnpm-workspace.yaml` の古い `overrides` が更新を阻害して不整合を起こしていないか確認し、不要なピン留めを削除・引き上げする（例: `react` / `@types/react` / `vite` / `vitest` / `typescript` の組み合わせ）。
     2. 親パッケージと要求先パッケージのバージョンを、双方の互換範囲に収まるよう揃える。親側が未対応の先行メジャー更新で衝突する場合は、無理な `overrides` ではなく該当パッケージの更新を見送る。
     3. プラグイン側が新メジャー未宣言なだけで実行互換がある場合は、影響範囲を限定した `overrides` と実動作検証（lint / build / test）の両立を維持する。互換性のないバージョンを無理に override して警告だけを消してはならない。
   - `pnpm --dir <dir> install` 後に `pnpm --dir <dir> peers check` を再実行し、`No peer dependency issues found` を確認する。

#### 3-3. GitHub (`gh`) アラートの全件確認・対応
`gh api` を用い、デフォルトの 30 件上限で見落とさないよう**必ず `?state=open` と `--paginate` を併用**して全件を確認する。

1. **アラートと関連 PR の一括取得**:
   - **Dependabot alerts**:
     `gh api --paginate "repos/:owner/:repo/dependabot/alerts?state=open"`
   - **Code scanning (CodeQL / Semgrep / zizmor) alerts**:
     `gh api --paginate "repos/:owner/:repo/code-scanning/alerts?state=open"`
   - **Secret scanning alerts**:
     `gh api --paginate "repos/:owner/:repo/secret-scanning/alerts?state=open"`
   - **オープンな Dependabot PR / セキュリティ PR**:
     `gh pr list --state open`
2. **種別ごとの対応**:
   - **Dependabot alerts**: 対象マニフェスト（`backend/pnpm-lock.yaml`、`frontend/pnpm-lock.yaml`、`extension/pnpm-lock.yaml`、各 `package.json`、`.github/workflows/*.yml` 等）と `first_patched_version` を確認し、パッケージ更新・安全な `overrides`・Actions バージョン更新等で修正済みバージョン以上へ更新する。なお `.github/workflows/*.yml` を更新する際は、`.github/zizmor.yml` の規約に従いコミット SHA によるハッシュピン留め（`# vX.Y.Z` コメント併記）を維持する。
   - **Code scanning alerts**: 指摘ファイル・行・ルールを確認し、プロジェクト規約（既存 UI の維持、`any` 回避等）を守って修正する（現ブランチで既に解消済みの場合はその旨を確認）。
   - **Secret scanning alerts**: キーのローテーションや履歴改変は破壊的・環境依存のため自動実行せず、ただちに詳細をユーザーへ報告して対応を仰ぐ。
3. **再確認**:
   - ローカルで解消可能なすべてのアラートに対応したことを確認する（デフォルトブランチへの push / マージ後の再スキャンで GitHub 上のステータスがクローズされるものについては、ローカル修正済みである旨を明記する）。
   - 環境上 `gh` の認証やネットワークアクセスが利用できない場合は、「確認済み（0件）」と誤認させず**「未確認」と理由を明記**し、他のローカル確認を完遂する。

---

### 4. Lint・型チェック・ビルド・テスト・E2E の全件検証（正常終了まで対応）

更新およびアラート修正が完了したら、CI（`.github/workflows/lint.yml` 等）と同等の検証を**対象範囲および影響範囲（全体更新時はすべて）**に対して実行し、すべて正常終了させます。

#### 検証コマンド一覧（ルートから実行）
- **Backend (`backend/`)**:
  - `pnpm --dir backend peers check`
  - `pnpm --dir backend run prisma:generate`
  - `pnpm --dir backend run test`
  - `pnpm --dir backend run build`
- **Frontend (`frontend/`)**:
  - `pnpm --dir frontend peers check`
  - `pnpm --dir frontend run prisma:generate`
  - `pnpm --dir frontend run lint`
  - `pnpm --dir frontend exec tsc --noEmit`
  - `pnpm --dir frontend run test`（カバレッジしきい値 80% の確認時は `pnpm --dir frontend run test:coverage`）
  - `pnpm --dir frontend run build`（ローカル環境制約でビルドできない場合は権限設定・環境変数を確認して実行）
  - **E2E テスト（必要時・Docker 等でテスト用 PostgreSQL を起動可能な環境）**:
    - `frontend/playwright.config.ts` は `webServer` で `http://localhost:4601` と専用 DB（`postgresql://postgres:test@localhost:5433/rito_test`）を起動する。
    - 主要確認:
      - `pnpm --dir frontend run test:e2e -- --project=chromium`
      - `pnpm --dir frontend run test:e2e -- --project="Mobile Safari"`
    - 全体更新時や必要に応じた全プロジェクト網羅（`firefox` / `webkit` / `Mobile Chrome` を含む）:
      - `pnpm --dir frontend run test:e2e`
    - 完了後、必要に応じて `pnpm --dir frontend run test:e2e:db:stop` でテスト用 DB を停止する。
- **Extension (`extension/`)**:
  - `pnpm --dir extension peers check`
  - `pnpm --dir extension run compile`
  - `pnpm --dir extension run test`
  - `pnpm --dir extension run build`

#### 失敗時の柔軟な対処
- Lint・型・テスト・ビルドエラーが発生した場合、即座に諦めずエラー内容を確認し、API 変更への追従、互換性のある `overrides` 調整、Playwright ブラウザ未導入時の `pnpm --dir frontend exec playwright install chromium webkit` 等で解決してから再実行する。
- UI / デザインの変更や仕様判断を伴う修正が必要な場合のみ、変更前にユーザーへ確認する。

---

### 5. 完了報告
すべての処理が正常終了した後、以下を簡潔に報告します。
- 更新されたパッケージ・ファイルの一覧（`git diff --stat` や各マニフェストの変更点、見送った更新とその理由）
- 各ディレクトリ（`backend` / `frontend` / `extension`）の `pnpm audit`・`pnpm audit deprecations`・`pnpm peers check` および `gh` 各アラート（Dependabot / Code Scanning / Secret Scanning / Open PR）の確認・対応結果
- 実行したすべての検証（lint / typecheck / build / unit test / E2E 等）の結果と正常終了した範囲
