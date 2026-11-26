# AI質問アプリ 検証結果

## STEP 9 ローカル総合テスト

対象は feature/ai-app の cdc4894。Windows、Chrome、Express、既存Neonで検証。表のF・N・DはREQ-AI、設計番号はDES-AIを指す。

| 必須ID | 要件／設計 | 操作・合格条件 | 実測と判定 |
| --- | --- | --- | --- |
| T01 | F003・004・007、D001／004〜006 | 質問に対して201、回答を表示し同じ記録を保存 | 分割確認で合格。STEP 7の実Gemini「接続OK」、201、DB・GETの一致と、STEP 8のChromeで201から回答表示・履歴追加を確認。ブラウザーから実Geminiまで一続きの再送は行っていない。 |
| T02 | F005、D002・003／005・006 | 保存履歴を再読み込みして表示 | 合格。UUID付き合成行を実DBへ保存し、Chrome再読込で同一の質問・回答を表示。試験行だけを削除。 |
| T03 | F006／005・006 | 空DBでGET 200、空配列と0件案内 | 合格。実アプリ試験で200・items:[]、Chromeで「履歴がありません。」。500・非JSONの初期取得失敗は別の案内になり入力可能。 |
| T04 | F002／003 | 空白を直接POSTし400、生成・保存0回 | 合格。API自動テストで400・INVALID_PROMPTと両呼出0回を確認。 |
| T10 | F004・009、N007／004・007 | AI失敗は502、未保存、入力操作へ復帰 | 合格。生成失敗を注入したAPI試験で502・保存0回。Chromeに502を返して固定の案内とボタン復帰、生エラー非表示を確認。 |
| T12 | F009／006・007 | オフライン送信で質問を保持し、案内後に再操作可能 | 合格。Chromeをオフラインにして送信。保存結果確認の案内、入力値保持、ボタン有効を確認。 |
| T13 | F008／006 | 待機中の連続送信でも同一画面からPOST1回 | 合格。STEP 8のChrome連続submit試験で通信1回。 |
| T14 | N002／006 | HTML風の質問・回答を文字列表示 | 合格。実DBのem・bタグを含む合成質問・回答が履歴の文字列と一致し、該当DOM要素0件。最新回答はSTEP 8で確認。 |
| T16 | N001／008 | 配信ソース・通信・Gitを点検 | 合格。配信するHTML・JS・CSSとmainからのブランチ差分に設定済みの秘密値の一致なし。環境ファイル追跡なし。Chromeで質問画面のGETとPOSTを含む通信先はローカル同一オリジンのみ。 |
| T20 | N006／001・002 | TOP操作・TODO主要操作を維持 | 合格。TOPボタンの表示変化、TODO追加→完了→再読込で完了維持→削除をChromeで確認。API回帰でも既存一覧が前後で一致。 |

親ディレクトリで npm.cmd run build、node --import tsx --test AI_Question/tests/ai-api.test.ts AI_Question/tests/ai-model.test.ts AI_Question/tests/ai-service.test.ts、node --import tsx AI_Question/tests/ai-app.integration.ts が成功。自動テスト21件で型・文字数・JSONサイズの境界、不正JSON、生成／DB障害、待機期限、再試行抑止も確認。ブラウザー試験はローカルのビルドを専用ポート3149で起動し、PlaywrightからChromeを操作した。

TODOの初回試験はチェック直後の状態を要求して中断。通常のクリック後にサーバーから再取得した結果を待つ試験で成功し、再読込後も完了状態だった。試験データを片付け、試験サーバーを終了した。pgからSSL設定の将来版に関する既知の警告が出た。公開環境はSTEP 11で検証する。


## STEP 7完了 — 2026-11-27

2026-11-27 02:31 JST、実Gemini送信1回。providerStatus=200、appStatus=201、応答3751ms、回答「接続OK」。保存ID32・UTC作成日時2026-11-26T17:31:27.130ZのDTOとDB・履歴GETが完全一致。UUIDで特定した試験行1件を削除し、履歴件数0→0を確認。キー値の出力なし。

`node --import tsx AI_Question/tests/ai-real.integration.ts --run-real` は終了コード0。実回答→保存成功後201→履歴の受入条件を達成。画面・V2・公開は未実施。以下の未完了記録は修正前の経過として保持する。

## STEP 7 — 2026-11-27時点（実通信未完了）

対象：TASK-AI-05。`@google/genai@3.6.1`、教材モデル `gemini-3.5-flash-lite` を採用。通常index.tsへ実Serviceと保存Modelを接続し、STEP 6の模擬生成と専用起動スクリプトを削除した。以下の差し替え試験は実Gemini成功の証拠とは区別する。

| ID | 操作・期待 | 実測・判定 |
| --- | --- | --- |
| S7-BUILD | 実SDK追加後のbuildと追加TSの型検査 | 合格。2026-11-26にbuild、scripts/testsを含むnoEmit型検査成功。 |
| S7-UNIT | API・Model・実SDKの通信差し替え試験 | 合格。21件成功、0件失敗。2026-11-26に再確認。 |
| S7-REQUEST | 現在の質問のみ、出力1024トークン、候補1件 | 合格。実SDKの送信本文を差し替えFetchで検証。キーをURLへ入れないことも確認。 |
| S7-RETRY | 429・500・503・通信失敗でも再送しない | 合格。attempts:1を指定、各例の通信は1回。automaticContinuation:falseにより出力上限でも追加送信なし。 |
| S7-TIMEOUT | 期限到達で中断し、空回答・ブロック・未設定を成功にしない | 合格。試験用短縮期限40msで中断確認。実設定30秒。未設定では通信0回。 |
| S7-SAVE-ORDER | AI失敗・空回答は未保存、保存完了後だけ201 | 合格。API／Modelの差し替えテストで確認。実GeminiとDBを通した確認は未実施。 |
| S7-REAL | 実回答→201→DB→履歴の一致、試験行だけ削除 | 未実施。2026-11-27に設定完了の連絡後もAI_Question/.env.localが存在せず、事前チェックで停止。Geminiへの送信0回、試験行作成なし。設定画面を再起動し本人へ再保存を依頼。 |

SDK導入時の既存依存監査で検出したbody-parserとqsを互換範囲で更新（現在body-parser 2.4.0、qs 6.17.1）。導入時のproduction依存監査は0件。導入時に既存HTTP・TODO CRUDの回帰試験も成功した。SDK/APIの実通信・画面・公開・V2は未確認であり、STEP 7全体を完了扱いしない。

本人はAI Studioログインを完了し、無料枠表示を確認済み。保存期間は授業指定なし、今回の試験データは確認後削除との指示を受けた。再開時は次のコマンドで実Geminiへの送信を1回だけ実施し、結果を追記する。

```powershell
node --import tsx AI_Question/tests/ai-real.integration.ts --run-real
```

秘密値は出力せず、ローカル設定ファイルはGit/Vercel除外対象。以下のSTEP 6記録に出る模擬スクリプトは当時の実行記録であり、STEP 7で削除済み。

## STEP 6 — 2026-11-25の確認

対象：TASK-AI-04。V1 (2)版とV2資料の受領後、進行中の模擬保存を完了。実行先はローカルの127.0.0.1専用ランナーと既存neondb/public。最終verifyでPostgreSQL 18.7を確認。実Gemini・ブラウザー画面・V2実装の成功を意味しない。

| ID | 対象REQ／DES | 期待と操作 | 実測・判定 |
| --- | --- | --- | --- |
| S6-VALIDATION | F002／003 | trim後1〜2,000コードポイント。不正12例では生成・保存0回 | 合格。欠落、null、数値、配列、空、各種空白、2,001文字、絵文字超過、NUL、単独サロゲートを400／INVALID_PROMPT。 |
| S6-BOUNDARY | F002・D001／003・005 | 1文字・日本語2,000文字・絵文字2,000文字を受理しtrimする | 合格。ServiceとModelへ正規化した値が渡り、余分なmodel／createdAt指定は使われない。差し替えによるAPI試験。 |
| S6-ORDER | F004／002・005 | 生成→保存完了→201、保存待ち中は応答しない | 合格。保存Promiseが未完了の間は応答なし。ModelはINSERT後COMMITしてからDTOを返す。 |
| S6-FAIL | F004・N007／007 | 空回答・生成失敗・保存失敗は成功にせず、生例外を公開しない | 合格。502／AI_EMPTY_RESPONSE、502／AI_FAILED、500／DB_SAVE_FAILED。空・失敗生成の保存0回、保存失敗は1回のみで再試行なし。応答・ログに試験用秘密マーカーなし。 |
| S6-PARAMETERS | N002・D001／005・008 | INSERTの質問と回答はSQLパラメーター | 合格。SQL記号・HTMLに見える合成質問が文字列として保存・再取得できた。画面でのXSS確認は未実施。 |
| S6-REAL-DB | F004・D001・D002／002・005 | 模擬回答を実DBへ保存後201、DB行と履歴DTOが一致 | 合格。合成質問1件で201。id・trim後prompt・固定response・UTC日時がDBとGETで一致。 |
| S6-RESTART | F005／005 | ランナーを停止・再起動しても同じ履歴を取得できる | 合格。新しいプロセスのGETで同じDTOを取得。ブラウザー再読み込みのT02とは別のAPI試験。 |
| T04-API | F002／003 | 空白入力400、生成・保存なし | 合格。差し替え試験で両呼出0回、実DB試験で空白POST後の件数に変化なし。 |
| S6-LOCAL | F010・N005／002・009 | 模擬処理はローカル限定、デモ停止時は生成・保存なし | 合格。専用ランナーは127.0.0.1にbind。VERCEL設定あり／NODE_ENV=productionで模擬生成を拒否。通常index.tsには模擬Serviceを注入していない。 |
| S6-REGRESSION | N006／001・002 | 既存HTTP・アセット・DB確認・TODO主要CRUDが正常 | 合格。無効／有効の実アプリ検証を再実行。既存TODO一覧は前後で一致。通常アプリの妥当な質問は生成未接続の503。 |

表内REQ／DESの接頭辞はREQ-AI-／DES-AI-を省略。T01（実Gemini成功）は未実施。模擬生成の失敗試験は実SDKの失敗・再試行検証を代替しない。

実行した検証：

```powershell
npm.cmd run build
node --import tsx --test AI_Question/tests/ai-api.test.ts AI_Question/tests/ai-model.test.ts AI_Question/tests/ai-service.test.ts
node --import tsx AI_Question/tests/ai-mock.integration.ts
node --import tsx AI_Question/tests/ai-app.integration.ts
node --import tsx AI_Question/scripts/ai-db.ts verify
```

build成功、追加TS全体のnoEmit型検査成功、自動テスト16件成功／0件失敗。実DBコミット→GET→再起動→GETも成功。UUIDを含む合成質問と固定回答で試験行を特定し、その1件だけを削除した。最終件数はai_qa_logs 0、products 3、todo_tasks 1。試験用TODOも削除し、既存一覧の一致を確認。試験サーバーはすべて終了済み。

DBスキーマ変更、SDK追加、キー登録、実AI呼び出し、GitHubへのpush、Vercel変更、main統合は今回行っていない。更新資料の差分とV2の未達開始条件は[更新教材の記録](material-update-20261125.md)を参照。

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

## STEP 8 質問・回答・履歴画面

親アプリのTOPから /ai/ を開き、Chromeで実DBの空履歴、幅390pxで横スクロールがないことを確認。通信差し替えで20件表示、空入力の送信0回、連続submitでPOST1回、保存後の入力消去、HTML風回答の文字列表示、500・非JSON時の入力保持と操作復帰、503デモ停止の表示を確認した。build成功。実Geminiの保存試験はSTEP 7の記録を使用。
