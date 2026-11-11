# AI質問アプリ 検証結果

## STEP 5 — 2026-11-11 15:31 JSTまでの確認

対象：TASK-AI-01〜03。ローカルの `feature/ai-app` 作業内容（STEP 5終了時にコミット）。Windows、Node 24系、既存Express／pg。DBは既存接続設定のneondb／public、PostgreSQL 18.6。秘密値は記載しない。

### 実行と結果

| ID | REQ／DES | 操作・期待結果 | 実測・判定 |
| --- | --- | --- | --- |
| S5-BUILD | N006／001 | 親でnpm run build、追加TSを含め型検査が通る | 合格。build成功。scripts/testsも含む別のnoEmit型検査も成功。 |
| S5-GATE | F010／002・009 | 未設定、false、TRUE、1、前後空白で両API503。壊れたJSON・超過本文も解析前に拒否 | 合格。DEMO_DISABLED、history呼出0回。no-storeと問い合わせIDも一致。 |
| S5-HTTP | N007／002・007 | trueで不正JSON400、16,384バイト超過413、非JSON・非UTF8・圧縮415。HEAD等405、未知パス404 | 合格。上限ちょうどはパーサーを通過し、未実装askの503へ到達。HEADもDB取得なし。 |
| S5-DB-CREATE | D001・D003・D004／005 | 新規表と制約・索引を追加し、既存表を保持 | 合格。4列NOT NULL、integer identity PK、3CHECK、PKと複合降順の計2索引。適用後の独立verifyも成功。 |
| S5-HISTORY-EMPTY | F005・F006・D002／002・005 | 実アプリの有効時GETは200、success:true、items:[] | 合格。実DBの0件と一致。教材T03のAPI部分のみ確認済み。画面部分は未実施。 |
| S5-HISTORY-ORDER | F005・D002・D003／005 | 合成22件、同日時と異なる日時でcreated_at DESC/id DESC、最大20件。DTOとデータ一致 | 合格。実DBトランザクション内で同じModelのSELECT・変換を利用。最大日時の小さいidが先頭、同日時はid降順。表示外を含む22件は取得前後とも残存。 |
| S5-CONSTRAINTS | D001／005 | 空・空白質問、2,001文字、空・空白回答、NULL質問／回答の7例を拒否。絵文字2,000文字は可 | 合格。7例で23514／23502、絵文字境界成功。アプリ入力検証全体のT04ではなくDB制約試験。 |
| S5-DB-FAIL | F006・N007／005・007 | Model失敗は500／DB_READ_FAILED。空配列・生例外・秘密の混入なし | 合格。差し替えた失敗で応答と限定ログを検査。ログはrequestId/stage/codeのみ。実DBの障害は起こしていない。 |
| S5-DB-BOUND | N004／004・005 | 有限のSQL期限、成功時解放、失敗時破棄、接続再試行なし | 合格。DBの100ms期限とpg_sleep(1)で57014を実測。Modelは5秒statement_timeout/idle期限、6秒query_timeoutを設定。失敗各段階の接続破棄と非再試行は差し替えで確認。 |
| S5-REGRESSION | N006／001・002 | TOP・TODO・商品一覧・DB確認・関連CSS/JSが正常。TODO主要CRUDを維持 | 合格。HTTP200、DB connected。合成TODO1件の作成201→完了更新200→一覧→削除204。既存一覧は前後で完全一致。T20のHTTP/API部分。ブラウザーのクリック操作は今回未実施。 |
| S5-PENDING-ASK | F003・F004／004 | STEP 6前の質問処理が偽の成功を返さない | 確認済み。trueでも503／AI_NOT_CONFIGURED。質問の業務検証・生成・保存はまだ接続していない。 |

REQとDESの表内接頭辞はREQ-AI-、DES-AI-を省略。必須試験のうちT01・T02・T04・T10・T12・T13・T14・T16全体と、T03の画面・T20のブラウザー操作／公開後は未実施。STEP 9以降の総合合格ではない。

### 実行したコマンド

親 `AI_WEB` から実行。DBスクリプトは既存環境をアプリとして利用し、秘密ファイルの内容を表示しない。

```powershell
npm.cmd run build
node --import tsx --test AI_Question/tests/ai-api.test.ts AI_Question/tests/ai-model.test.ts
node --import tsx AI_Question/scripts/ai-db.ts inspect
node --import tsx AI_Question/scripts/ai-db.ts apply
node --import tsx AI_Question/tests/ai-db.integration.ts
node --import tsx AI_Question/tests/ai-app.integration.ts
node --import tsx AI_Question/scripts/ai-db.ts verify
```

自動テストは8件成功／0件失敗。実DB試験スクリプトの制約・順序・DTO・期限と実Model取得、および実アプリ試験スクリプトの無効／有効2環境が成功。型検査には `tsc --noEmit --target ES2022 --module commonjs --esModuleInterop --strict --skipLibCheck` とAI_Question内の全TSを使用した。

`apply`は今回適用済みのため再実行不要。同名表がある場合は上書きせず停止する。将来の検証では既存データの増減を考慮すること。`ai-app.integration.ts` の空配列確認はSTEP 5の空DB状態向けであり、保存機能追加後は前提を更新する。

### データと実行環境の後片付け

- 適用前：products 3件、todo_tasks 1件、ai_qa_logsなし。
- 最終確認：products 3件、todo_tasks 1件、ai_qa_logs 0件。
- AI試験データは合成値のみ。INSERTを含む実DB試験をROLLBACKし、残存0件。identity採番はロールバックされないため、IDの欠番は生じる。既存データの初期化・シーケンスの巻き戻しはしていない。
- TODOの試験用1件のみ削除し、既存1件の内容は変更していない。
- 実アプリは専用ポート3105（無効）／3106（有効）で起動し、試験後に両プロセスを終了した。環境変数は子プロセス内だけで指定し、.envやVercel設定を書き換えていない。

### 途中の修正と残る制約

1. 初回DDL適用は定義検証で停止し、表が残っていないことをinspectで確認した。PostgreSQLの制約数の検証を主キーとCHECKに限定し、NOT NULLは列属性で別確認するよう直して再適用・verifyが成功した。
2. pgの実装はquery_timeoutを受け付けるが、現行QueryConfig型には含まれない。設定オブジェクトを変数にし、実装で受け付ける形を保って型検査を通した。期限を削除して回避していない。
3. 既存pg接続設定についてSSLモードの将来バージョン向け警告が出た。今回の通信は成功し、接続設定やSSL検証を弱める変更はしていない。
4. AI画面、質問の業務入力検証、模擬／実AI回答生成、保存APIは未実装。Gemini呼び出し・追加SDK・GitHubへのpush・Vercel公開変更も未実施。
5. 全工程を通した最大待機時間の実測は後続Stepに残る。今回確認したのはDB側の期限の動作と、接続失敗の伝播・破棄。実DB接続障害や本番負荷を発生させた試験ではない。
