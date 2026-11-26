# AIに質問するWebアプリ

更新教材「20261104 AIに質問するWebアプリ (2).docx」に沿って進める制作物です。
現在はSTEP 8の画面制作まで完了し、STEP 9の総合テストへの移行確認待ちです。各Stepはユーザーの確認を受けて1Stepずつ進めます。新規V2資料も確認済みで、V1の実Gemini接続が開始条件です。

## 作業場所

新しい制作物は `AI_WEB/AI_Question/` の中に配置します。
要望書は、このフォルダを基準とした `docs/ai/request.md` で管理します。講師の参考例は原文を保持し、教材の共通条件と照合した制作範囲案を `docs/ai/scope.md` に整理しています。
新規コード・画面・SQL・文書の配置と、既存アプリへの接続案はSTEP 3の設計書に記載しています。親の共通起動・依存管理・ビルドを利用します。
既存のTOP・TODO・商品一覧のファイルは移動しません。

## 現在の状態

- 作業ブランチ：`feature/ai-app`（ローカル。まだpushしていません）
- 親プロジェクト：既存の `rusou22/Ai-drive-Project2026`
- 更新教材に追加された「要望書例」を取得済みです。正式なWISH-AI-001〜014のIDは例に含まれていないため、STEP 1では出典付きの仮IDを用いて共通条件と照合しました。
- 履歴APIと両APIのデモ停止を実装し、Neonにai_qa_logsを追加しました。既存データを維持し、履歴は現在0件です。
- 入力検証と保存処理を実装し、ローカル専用の固定回答で201・保存・再起動後の履歴一致を確認しました。試験用の1件は削除済みです。
- `@google/genai@3.6.1` を導入し、実Geminiの生成処理を接続しました。モデルは教材の `gemini-3.5-flash-lite`。実Geminiから「接続OK」を取得し、201・DB・履歴の一致を確認済みです。試験行は削除しました。
- 質問画面は /ai/ で利用できます。V2実装は後続。push、公開設定変更は未実施です。

[Stepごとの達成チェックリストと準備記録](docs/ai/progress.md)

[更新資料の分析と要望書の扱い](docs/ai/reference-review.md)

[STEP 1の制作範囲と未決事項](docs/ai/scope.md) · [AI活用記録](docs/ai/ai-log.md)

[STEP 2の要件定義書](docs/ai/requirements.md) · [要件の照合結果](docs/ai/requirements-review.md)

[STEP 3の設計書](docs/ai/spec.md) · [設計の照合結果](docs/ai/spec-review.md)

[STEP 4の実装計画・TASKと完了条件](docs/ai/tasks.md)

[STEP 5からの検証結果](docs/ai/test-results.md)

[2026-11-25のV1更新差分・V2開始条件](docs/ai/material-update-20261125.md)

## ローカルでの起動と現在の応答

親のAI_WEBから実行します。既存のDATABASE_URL設定が必要です。キーや接続文字列をチャット・ログへ出力しないでください。

```powershell
$env:AI_DEMO_ENABLED = 'false'
npm.cmd run build
npm.cmd start
```

無効時はPOST `/api/ai/ask` とGET `/api/ai/history` が503／DEMO_DISABLEDです。ローカルで確認する場合だけ、起動前に同じPowerShellで `$env:AI_DEMO_ENABLED = 'true'` とします。履歴GETは200／success:true／itemsを返します。質問POSTは不正入力400、キー・モデル未設定なら503／AI_NOT_CONFIGUREDです。設定済みの場合は実Geminiを呼び、DB保存の完了後に201を返します。終了後はfalseへ戻してください。`/ai` の画面から質問と履歴を確認できます。

試験用サーバー3105／3106は確認後に終了済み。ここに記載した起動手順は常駐起動済みという意味ではありません。DBのapplyは適用済みで、繰り返す必要はありません。検証コマンドと適用履歴は検証結果を参照してください。

## Geminiのローカル設定と実通信確認

親のAI_WEBから次の設定画面を起動し、`http://127.0.0.1:3108` を開きます。AI Studioの無料枠のキーを本人が入力します。キーをチャットや文書へ貼り付けないでください。

```powershell
node AI_Question/scripts/configure-gemini.cjs
```

設定画面は `AI_Question/.env.local` に `GEMINI_API_KEY` と `GEMINI_MODEL` を保存します。Git／Vercelの除外対象で、既存ファイルは上書きしません。通常起動ではローカルだけこのファイルを読み込み、既存の環境変数を優先します。デモ有効化は別操作です。クラウドではVercelの環境変数を使用します。

以下は実Geminiに架空の質問を1回送る試験です。応答201・DB保存・履歴の一致を確認し、UUIDで特定した試験行だけを削除します。実行結果は `docs/ai/test-results.md` に記録します。2026-11-27に1回の実送信で成功し、試験行を削除済みです。不要な再実行は避けてください。

```powershell
node --import tsx AI_Question/tests/ai-real.integration.ts --run-real
```

STEP 6で使用した模擬生成・専用ランナーはSTEP 7で削除しました。当時の実測は検証結果に履歴として残しています。異常系の自動テストは通信を差し替え、実APIの利用枠を消費しません。
