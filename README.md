# Ai-drive-Project2026

授業用の Express + TypeScript + EJS サイトです。

## 講義提出物（AI・chat）

|課題|操作画面|設計・検証記録|
|---|---|---|
|AI 質問|/ai/|[要件と設計](AI_Question/README.md) · [実Geminiの回答・保存と必須テスト](AI_Question/docs/ai/test-results.md)|
|AI 会話 V2|/ai/v2/|[要件・設計・実装手順・結果](AI_Question/docs/ai/v2/)|
|chat 全体|/chat|[使い方・定員・検証](docs/chat/README.md)|
|chat ルーム V2|/chat/v2/|[要件](docs/chat_v2/01_requirements.md) · [設計](docs/chat_v2/02_design.md) · [実装手順](docs/chat_v2/03_implementation_plan.md) · [実測結果](docs/chat_v2/04_test_results.md)|

ローカルで利用するには、Node 24で npm ci、授業用NeonのDATABASE_URLを設定し、[chat用SQL](sql/chat/040_chat.sql) と [AI V2用SQL](AI_Question/sql/ai/040_create_ai_conversations.sql) を適用して npm run build、npm start を実行する。AI用のキー設定は[AIの手順](AI_Question/README.md)を参照。AI会話V2はローカル評価。chatのPreviewは同じNeon内の専用スキーマ chat_preview に接続する。ProductionのチャットAPIは初期状態で停止。

## 公開サイト

https://ai-drive-project2026-flax.vercel.app/

「クリック」ボタンを押すと「JavaScriptが動作しました！」と表示されます。

## 使用技術

Node.js 24、Express、TypeScript、EJS、HTML / CSS / JavaScript、Vercel Hobby

Neon（PostgreSQL）をデータベースとして利用し、`pg` の接続プールで接続します。

## ローカルで実行

```sh
npm install
```

プロジェクト直下の `.env` に、環境変数 `DATABASE_URL` を設定します。
値にはNeonのConnect画面で取得した通常の接続URLを使います。
接続文字列にはパスワードが含まれるため、GitHub・README・スクリーンショットには記載しません。

```sh
npm run dev
```

http://localhost:3000/ を開きます。

ビルド後の実行も確認できます。

```sh
npm run build
npm start
```

Windows PowerShell で npm.ps1 の実行が制限されている場合は、`npm` を `npm.cmd` に置き換えて実行してください。

## 公開と更新

Vercel の Root Directory はプロジェクト直下、Framework Preset は Express です。
PreviewとProductionの両方に環境変数 `DATABASE_URL` を登録します。
Vercelでは同じNeonブランチ・DBのプール接続URLを使用します。
値の追加・変更は、その後に作成したデプロイで確認します。

変更は機能ブランチで作成し、push後のPreviewで確認してからPull Requestをmainへマージします。mainへの反映でVercelが本番を自動デプロイします。

`node_modules`、`dist`、`.env`、ローカルの作業記録は Git の管理対象から除外しています。

## ファイル構成

- `index.ts`：Express の設定、TOP・接続確認API・商品一覧のルーティング
- `db.ts`：Neonへの接続プール（最大2接続）
- `views/index.ejs`：TOP ページの HTML
- `views/db-sample.ejs`：商品一覧の HTML（EJSのエスケープ付き出力）
- `public/css/style.css`：ページの見た目
- `public/js/script.js`：ボタンクリック時のメッセージ表示
- `tsconfig.json`：TypeScript のビルド設定

公開後は TOP ページの表示、CSS の適用、ボタンのメッセージ表示を確認します。

## DB接続確認

`GET /api/db-check` は `SELECT 1 AS connection_test` を実行します。
成功時は `{"status":"ok","database":"connected"}` を返します。
接続失敗時はHTTP 503と `{"status":"error","database":"unavailable"}` を返し、接続文字列や詳細をブラウザーへ返しません。

`sql/000_check_connection.sql` は接続先のDB・ユーザー、接続成功、DBサーバー日時を確認する読み取り専用SQLです。
NeonのSQL Editorで手動実行し、[SQLの実行記録](sql/README.md)に結果を残します。

## PreviewとProduction

機能ブランチをpushするとPreviewが作成されます。Previewの `/` と `/api/db-check` を確認してから、Pull Requestをmainへマージします。
mainのProduction DeploymentがReadyになった後、本番でも確認します。
PreviewとProductionは別URL・別のコードですが、今回の `DATABASE_URL` は同じNeonブランチ・DBを指すため、DBデータは共有します。

## 商品一覧

`GET /db-sample` はNeonの `products` テーブルを読み取り、ノート（200円）・ペン（120円）・消しゴム（80円）を表示します。トップページのリンクから開けます。
取得失敗時はHTTP 503を返します。商品名はEJSの `<%=` でHTMLエスケープして表示します。

`sql/010_setup_sample_products.sql` は授業用の商品テーブルを作成し、商品3件を登録するSQLです。SQL Editorで手動実行します。GitHubへの保存やPRのマージは、DBへのSQL実行とは別の操作です。

第2回授業のURL・確認結果・エラーと解決方法・提出課題3問への回答は、[確認記録・提出課題](docs/lesson-02.md)にまとめています。

## TODOアプリ V1

[TODOリストを開く](https://ai-drive-project2026-flax.vercel.app/todo)。授業用の共有リストに架空のタスクを追加し、完了を切り替えたり削除したりできます。認証はありません。画面は Fetch で `/api/v1/todos` を利用します。

[要件定義](docs/todo/01_requirements.md) · [設計](docs/todo/02_design.md) · [実装手順](docs/todo/03_implementation_plan.md) · [環境別のテスト結果](docs/todo/04_test_results.md) · [DB作成SQL](sql/todo/020_create_todo_tasks.sql)
