# AIに質問するWebアプリ

更新教材「20261104 AIに質問するWebアプリ (2).docx」に沿って進める制作物です。
現在はSTEP 6のローカル模擬回答と保存確認が完了し、STEP 7への移行確認待ちです。各Stepはユーザーの確認を受けて1Stepずつ進めます。新規V2資料も確認済みで、V1の実Gemini接続が開始条件です。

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
- 画面・実AI接続・V2実装は後続。SDK追加、Gemini呼び出し、push、公開設定変更は未実施です。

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

無効時はPOST `/api/ai/ask` とGET `/api/ai/history` が503／DEMO_DISABLEDです。ローカルで履歴を確認する場合だけ、起動前に同じPowerShellで `$env:AI_DEMO_ENABLED = 'true'` とします。履歴GETは200／success:true／itemsを返します。通常起動の質問POSTは不正入力400、妥当な入力も生成未接続のため503／AI_NOT_CONFIGUREDです。終了後はfalseへ戻してください。`/ai` の画面はSTEP 8で追加予定です。

試験用サーバー3105／3106は確認後に終了済み。ここに記載した起動手順は常駐起動済みという意味ではありません。DBのapplyは適用済みで、繰り返す必要はありません。検証コマンドと適用履歴は検証結果を参照してください。

## STEP 6の模擬保存確認

次のコマンドは架空の質問1件を実DBへ保存し、サーバー再起動後も取得できることを確認して、その試験用1件だけを削除します。実AIは呼びません。

```powershell
node --import tsx AI_Question/tests/ai-mock.integration.ts
```

手動でAPIを確認する場合の専用ランナーは次のとおりです。画面はなく、127.0.0.1:3107のAPIだけを提供します。通常のindex.tsには模擬回答を接続していません。

```powershell
$env:AI_DEMO_ENABLED = 'true'
$env:PORT = '3107'
node --import tsx AI_Question/scripts/ai-local-mock.ts
```

終了はCtrl+C。模擬保存の手動操作は実DBに残るため架空の入力だけを使用し、保存したIDを記録してください。Vercel環境またはNODE_ENV=productionでは起動・模擬生成を拒否します。模擬実装のある状態でpush・公開・main統合はしません。
