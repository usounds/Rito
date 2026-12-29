---
name: update
description: モノレポ全体（ルートおよび packages/* 配下）のパッケージ更新、pnpm audit（脆弱性・deprecations）・pnpm peers check・GitHub (gh) アラートの全件対応、および lint・型チェック・ビルド・単体テスト・E2E テストの正常終了までを柔軟に管理します。パッケージ更新、脆弱性・非推奨・peer 警告修正、pnpm audit / gh アラート対応、または /update が指示されたときに使用します。
---

# Update & Security Skill

このスキルは、Project Rito モノレポ全体（ルートおよび `packages/*` 配下: `packages/backend` (`backend`)、`packages/frontend` (`rito`)、`packages/extension` (`rito-extension`)）のパッケージ更新、脆弱性・GitHub アラートの全件対応、および各種テスト・ビルド・E2E の正常終了までを、状況に応じて柔軟に実行・管理します。

> [!IMPORTANT]
> **スキル編集 vs スキル実行の判別**:
> ユーザーが「スキルを作って / 更新して / 改善して」と依頼した場合は、このドキュメント（または関連スクリプト）の編集のみを行い、パッケージ更新コマンドを実行しないでください。実際に更新・アラート対応・検証を行う依頼（例: `/update`、パッケージ更新の実行指示）を受けた場合のみ、以下のワークフローを実行してください。

## 実行方針（融通を利かせるための原則）

1. **スコープの柔軟性**:
   - 指示に応じて、モノレポ全体（ルート + `packages/*` すべて）または特定パッケージ（例: `packages/frontend` (`rito`)、`packages/backend` (`backend`)、`packages/extension` (`rito-extension`)、ルートのみ）を対象とする。
   - `packages/*` の構成は実行時にルートの `package.json`・`pnpm-workspace.yaml`・各パッケージ配下の `package.json` を動的に確認する。
2. **未コミット変更の保護**:
   - 未コミットの変更があっても**自動では中断しない**。先に `git status` / `git diff --stat` で既存の差分を把握し、それを上書き・破棄せず維持したまま作業する。
   - ユーザーの明示的な指示がない限り、`git commit` や `git push` は行わない。
3. **自力復旧を優先した継続**:
   - 依存関係の更新に伴う軽微な破壊的変更（型エラー、Lint エラー、古い `pnpm-workspace.yaml` の `overrides` 残存、テスト修正、Playwright ブラウザ未導入等）で即停止せず、原因を調査してプロジェクト規約（既存 UI・スタイルの維持、`any` 禁止等）の範囲内で修正し、再検証する。
   - 大きな設計変更・UI 変更が必要な場合、または認証・シークレット操作・環境制約で自力解消できない場合のみ停止してユーザーに報告する。
4. **実行環境・ツール規約への配慮**:
   - シェルコマンドはプロジェクト規約（`.agents/skills/rtk/SKILL.md`）に従い、`rtk` プレフィックスを付与する（例: `rtk pnpm --filter rito test`）。
   - ネットワークやホーム設定（`~/.config/gh`、`~/.npmrc`、`pnpm` 設定・ストア、Next.js ビルド等）へのアクセスがサンドボックスで制限される場合は、環境の実行ルールに従って必要最小限のコマンドのみ権限付きで実行する。

---

## ワークフロー

### 1. 事前確認と対象検出（自動実行）
プロジェクトルートで以下を確認し、作業範囲と現状を把握します。

1. **変更状態の記録**:
   - `git status` および `git diff --stat` を実行し、開始時点の未コミット変更を把握する（以降、既存差分は保持する）。
2. **ワークスペースとパッケージの検出**:
   - ルートの `package.json`、`pnpm-workspace.yaml`、および `packages/*` 配下を確認する。
   - 各 `packages/*` について、`package.json` の `scripts.update` 内容、ビルド / Lint / 型チェック / テスト / E2E スクリプトを把握する。
3. **現状のベースライン確認（推奨）**:
   - `pnpm -r outdated`（更新候補）
   - `pnpm audit`（脆弱性）
   - `pnpm audit deprecations`（非推奨パッケージ。1件以上あると終了コード 1 になるため、新規増分の切り分けに使う）
   - `pnpm peers check`（peer dependency 不整合。1件以上あると終了コード 1 になるため、出力や `--json` で中身を確認する）

---

### 2. パッケージのアップデート（ルート / 各 `packages/*` 対応）
対象範囲に応じて、ルートおよび各 `packages/*` の更新を実行します。

1. **pnpm ワークスペースの更新**:
   - **モノレポ全体を更新する場合**:
     1. 各パッケージの `update` スクリプトをロックファイル競合を避けて順次実行する:
        - `pnpm -r --workspace-concurrency=1 run update`（ルートの `pnpm run update` でも可）
        - 各スクリプト内容:
          - `packages/backend` (`backend`): `pnpm up -L && pnpm install`
          - `packages/frontend` (`rito`): `pnpm dlx npm-check-updates -u && pnpm install && pnpm update`
          - `packages/extension` (`rito-extension`): `pnpm dlx npm-check-updates --cooldown 1 -u && pnpm install && pnpm update`
     2. 続けて、推移的依存も含めて最新化するため、ルートで `pnpm update` および `pnpm -r update` を実行する。
   - **特定パッケージのみ更新する場合**:
     - `pnpm --filter <package_name> run update`（またはセマンティックバージョニング範囲内のみなら `pnpm --filter <package_name> update`）
2. **`pnpm-workspace.yaml` と除外設定・セキュリティ制約の調整**:
   - 意図的なバージョン固定（例: `packages/frontend` の `typescript` `~6.0.3` や `vitest` / `@vitest/coverage-v8` のバージョン整合等）を尊重する。
   - `pnpm-lock.yaml` はルート単一管理のため、特定パッケージのみを更新した場合もワークスペース全体への影響（型・ビルド・テスト）を意識する。
   - 更新後、`pnpm -r outdated` を確認する:
     - `pnpm-workspace.yaml` の `overrides` に残った**古いピン留め**が更新を妨げている場合は、依存元を `pnpm why <pkg>` で確認した上で古い override の削除・引き上げを行う。
     - 脆弱性対応や互換性のために指定された意図的な `overrides` は整合検証付きで維持する。
   - ルートの `minimumReleaseAge: 1440`（24時間カットオフ）を厳守する:
     - 公開から24時間未満のバージョンはサプライチェーンリスクを考慮して更新対象外とする。
     - `minimumReleaseAgeExclude` への安易な追加や、`minimumReleaseAge` 自体の緩和は行わない。
   - `@atproto/*` 等の推移的依存（例: `zod@3`、`jose@5`、`@noble/curves@1`）のようにメジャーバージョン変更が実行時破壊を引き起こすパッケージには、無理な `overrides` を行わない。
3. **Rito 固有の整合性確認（必要時）**:
   - **Prisma**: `@prisma/orm-postgres` や `prisma` を更新した場合は、`pnpm --filter backend run prisma:generate`・`pnpm --filter rito run prisma:generate`（`prisma contract emit`）の正常終了を確認する。スキーマは `packages/backend/prisma/schema.prisma` が正本であり、`packages/frontend` へ反映が必要な場合は `prisma:copy` を意識する。
   - **AT Protocol / Lexicon**: `@atcute/*` や `@atproto/*` を更新した場合は、`packages/frontend/lex.config.js`・`packages/extension/lex.config.js`（`lex-gen`）の生成物型整合や、`HandleOauthClientNode.ts` 等の OAuth フロー実装との互換性を確認する。
   - **WXT（ブラウザ拡張機能）**: `wxt` 等を更新した場合は、`packages/extension` の `postinstall`（`wxt prepare`）、`compile`（`tsc --noEmit`）、および Chrome / Firefox 両ビルド（`build`）に問題がないか確認する。

---

### 3. `pnpm audit`・`deprecations`・`peers check` と GitHub (`gh`) アラートの全件対応

#### 3-1. `pnpm audit` の解消
1. ルートで `pnpm audit` を実行し、モノレポ全体の脆弱性を確認する（詳細調査時は `pnpm audit --json`）。
2. 脆弱性が検出された場合、以下の順で解消を試みる:
   - **`pnpm audit --fix` は安易に使用しない**（`minimumReleaseAgeExclude` への自動追加や破壊的な `overrides` 挿入を避けるため）。
   - 原因パッケージ・親パッケージの個別更新（`pnpm update <pkg>` / `pnpm --filter <scope> update <pkg>`）を優先して試行する。
   - `pnpm why <pkg>` で依存経路と互換性を確認し、親更新で直らない推移的依存のみルート `pnpm-workspace.yaml` の `overrides` を手動調整して修正済みバージョン以上（かつ公開から24時間以上経過したバージョン）へ引き上げ、`pnpm install` を再実行する。
3. `pnpm audit` を再実行し、`No known vulnerabilities found` を確認する（`@atproto/*` 等のメジャー制約や上流パッチ未提供・開発専用等で解消不能な場合のみ、影響範囲と残留理由を完了報告に明記する）。

#### 3-2. 非推奨パッケージ（`deprecations`）と Peer Dependency（`peers check`）の解消
1. **非推奨パッケージ対応（`pnpm audit deprecations`）**:
   - `pnpm audit deprecations`（詳細確認時は `--json`、影響区分確認時は `--prod` / `--dev`）を実行する。
   - `pnpm why <pkg>` で依存元を特定し、直接依存更新 → 親パッケージ更新 → 安全に置換可能な場合のみ `overrides` 調整の順で対応する。
2. **Peer Dependency 不整合対応（`pnpm peers check`）**:
   - `pnpm peers check`（詳細確認時は `--json`）を実行し、未充足・競合している peer 依存を特定する。
   - 古い `overrides` の整理、互換範囲の調整、未対応メジャー更新の見送りで解消し、再実行して確認する。

#### 3-3. GitHub (`gh`) アラートの全件確認・対応
`gh api` を用い、必ず `?state=open` と `--paginate` を併用して全件を確認する。

1. **アラートと関連 PR の一括取得**:
   - `gh api --paginate "repos/:owner/:repo/dependabot/alerts?state=open"`
   - `gh api --paginate "repos/:owner/:repo/code-scanning/alerts?state=open"`
   - `gh api --paginate "repos/:owner/:repo/secret-scanning/alerts?state=open"`
   - `gh pr list --state open`
2. **種別ごとの対応**:
   - **Dependabot alerts**: 対象マニフェスト（ルート `pnpm-lock.yaml`、各 `packages/*/package.json`、`.github/workflows/*.yml` 等）と `first_patched_version` を確認して対応する。`.github/workflows/*.yml` 更新時は `.github/zizmor.yml` の規約に従いコミット SHA によるハッシュピン留め（`# vX.Y.Z` コメント併記）を維持する。
   - **Code scanning alerts**: プロジェクト規約を守って修正する。
   - **Secret scanning alerts**: 自動実行せず、ただちに詳細をユーザーへ報告して対応を仰ぐ。
3. **再確認**:
   - `gh` が利用できない場合は「未確認」と理由を明記する。

---

### 4. Lint・型チェック・ビルド・テスト・E2E の全件検証（正常終了まで対応）

#### 検証コマンド一覧（ルートから実行）
- **共通**:
  - `pnpm peers check`
- **Backend (`packages/backend` / `backend`)**:
  - `pnpm --filter backend run prisma:generate`
  - `pnpm --filter backend run test`
  - `pnpm --filter backend run build`
- **Frontend (`packages/frontend` / `rito`)**:
  - `pnpm --filter rito run prisma:generate`
  - `pnpm --filter rito run lint`
  - `pnpm --filter rito exec tsc --noEmit`
  - `pnpm --filter rito run test`（カバレッジしきい値 80% 確認時は `pnpm --filter rito run test:coverage`）
  - `pnpm --filter rito run build`
  - **E2E テスト（必要時・Docker 等でテスト用 PostgreSQL を起動可能な環境）**:
    - `packages/frontend/playwright.config.ts` は `http://localhost:4601` と専用 DB（`localhost:5433/rito_test`）を起動する。
    - `pnpm --filter rito run test:e2e -- --project=chromium`
    - `pnpm --filter rito run test:e2e -- --project="Mobile Safari"`
    - 全体網羅時は `pnpm --filter rito run test:e2e`（終了後に必要に応じて `pnpm --filter rito run test:e2e:db:stop`）
- **Extension (`packages/extension` / `rito-extension`)**:
  - `pnpm --filter rito-extension run compile`
  - `pnpm --filter rito-extension run test`
  - `pnpm --filter rito-extension run build`

---

### 5. 完了報告
すべての処理が正常終了した後、以下を簡潔に報告します。
- 更新されたパッケージ・ファイルの一覧（`git diff --stat`、見送った更新とその理由）
- ルートの `pnpm audit`・`pnpm audit deprecations`・`pnpm peers check` および `gh` 各アラートの確認・対応結果
- 実行したすべての検証（lint / typecheck / build / unit test / E2E 等）の結果と正常終了した範囲
