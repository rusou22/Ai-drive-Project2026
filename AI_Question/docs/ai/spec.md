# AI質問アプリ 設計書

作成日：2026-11-11。更新日：2026-11-25。版：STEP 3採用版、STEP 6までの実装注記あり。共通処理・履歴・ローカル模擬保存を実装／検証済み。画面・実AI・公開は後続Step。
根拠：[承認済み要件](requirements.md)、[現状調査](progress.md)、更新教材第7節。正式WISHとの対応は未確認のまま、採用済みREQを基準とする。

## 1 構成と責務（DES-AI-001）

ブラウザー → 同一オリジンのExpress API → Geminiによる回答生成 → PostgreSQLへの保存 → 保存済みデータをブラウザーへ返す。履歴取得はExpressからDBへ問い合わせるだけで、Geminiを呼ばない。

| 担当 | 責務 |
| --- | --- |
| ブラウザー | 入力検証、Fetch、待機と失敗の表示、文字列としての描画。秘密値は保持しない。 |
| Router／Middleware | パスとメソッドの受付、問い合わせID、デモ制御、JSON解析、AI範囲の404と例外処理。 |
| Controller | 入力検証 → Service → Model → 201の順序を管理。HTTP応答の形を統一する。 |
| Service | サーバーから今回の質問のみGeminiへ送る。有限の待機、再試行なし、空回答の拒否。 |
| Model | 共有Poolを利用し、パラメーター化したSQLで保存・取得。DB行を公開DTOに変換する。 |
| DB | 質問・回答・作成日時を1件として保持する。表示20件を理由に削除しない。 |

### 新規ファイルの配置案

以下は全体の配置設計。STEP 5時点で作成した範囲は末尾の実装注記を参照。

```text
AI_WEB/
  AI_Question/
    README.md
    docs/ai/                 要望・要件・設計・計画・検証記録
    src/apps/ai/
      aiRouter.ts            APIルートと登録順
      aiController.ts        入力検証・呼出順・HTTP応答
      aiService.ts           Gemini接続
      aiModel.ts             SQL・DTO変換
      aiError.ts             公開可能な例外と固定コード
      aiMiddleware.ts        デモ制御・問い合わせID・例外変換
      aiTypes.ts             公開DTO等の型
    public/ai/
      index.html             質問画面
      app.js                 Fetch・状態管理・文字列描画
      style.css              AI画面だけの装飾
    sql/ai/
      030_create_ai_qa_logs.sql
    tests/                   後続Stepで必要な境界・異常系の検証
```

新規ソース・画面・SQL・文書はすべてAI_Question内。親の既存ファイルへの接続変更は次に限定する設計とする。

| 親側の対象 | 将来の変更・利用理由 |
| --- | --- |
| `index.ts` | AI Routerと静的画面を登録。既存TOP・TODO・商品一覧のルートを保持。 |
| `views/index.ejs` | `/ai` へのリンクを追加。AI画面からTOP・TODOへ戻れるようにする。 |
| `package.json`／`package-lock.json` | Q1確定後に必要なSDKを既存依存管理へ追加。二重のプロジェクトを作らない。 |
| `db.ts` | 既存Poolをそのまま共有。AI用に別Poolを増やさず、既存のDB設定を変更しない。 |
| `tsconfig.json` | 既存index.tsからのimportで新規TSを取り込む方針。実装時にビルド出力を確認する。 |

起動・ビルド・VercelのRoot Directoryは現在のAI_WEBを維持する。現行ビルドの生成物は親の管理対象外 `dist/` に出るため、新規ソースの格納場所とは区別する。既存のindex.tsはlistenも担当しており、教材の構成例だけを理由にlocal.tsを新設しない。設定は既存のサーバー環境変数を利用し、秘密ファイルを複製しない。

`/ai` と `/ai/` でAI用index.htmlを配信し、アセットURLは `/ai/app.js`、`/ai/style.css` とする。静的配信の対象はAI_Question/public/aiのみ。AI_Question全体やdocs・SQL・ソースを公開ディレクトリとして登録しない。既存のprocess.cwd()基準に合わせ、ビルド後も親から起動する。

## 2 HTTP契約と処理順（DES-AI-002）

### 公開DTO

| フィールド | 型・意味 |
| --- | --- |
| id | 正の整数。DBのintegerをJSON numberにする。 |
| prompt | trim後の質問文字列。 |
| response | 空でない回答文字列。DBのresponse_textを変換。 |
| createdAt | UTCのISO 8601文字列。DBのcreated_atを変換。 |

成功応答に秘密設定や内部エラーを混在させない。以下は形を示す例で、実行結果ではない。

| API | 入力 | 成功応答 |
| --- | --- | --- |
| POST `/api/ai/ask` | Content-Type: application/json、`{"prompt":"質問"}` | **201**、`{"success":true,"item":{"id":1,"prompt":"質問","response":"回答","createdAt":"2026-11-11T00:00:00.000Z"}}` |
| GET `/api/ai/history` | 本文不要。検索・ページング指定は設けない。 | **200**、`{"success":true,"items":[履歴DTO...]}`。0件は `{"success":true,"items":[]}`。 |

全AI API応答に `Cache-Control: no-store` とサーバー生成の `X-Request-Id` を付ける。エラー本文は `{"success":false,"error":{"code":"固定コード","message":"固定の日本語案内"},"requestId":"サーバー生成ID"}`。クライアントは未知の本文をそのまま表示せず、安全な案内へ置き換える。

### 登録順

1. 親index.tsで `/api/ai` を**既存のurlencoded解析・静的配信・既存ルートより前**に登録する。
2. AI Router内で問い合わせID発行、キャッシュ禁止、デモ判定を行う。`AI_DEMO_ENABLED === 'true'` の場合のみ後段へ進む。それ以外は未設定も含め503／DEMO_DISABLED。質問と履歴の両方に適用する。
3. 有効時、対応パスとメソッドを振り分ける。質問POSTのみ媒体・文字コードの確認と `express.json({limit:16384, strict:true, inflate:false})` 相当の解析を通す。圧縮本文は受け付けない。履歴GETはJSON本文を解析しない。
4. Controllerで業務入力を検証し、質問はService→Model→201、履歴はModel→200へ進む。
5. AI範囲内で既知パスの非対応メソッドは405とAllow、未知パスは404のJSON。HEADをGETの暗黙実行としてDB取得へ流さないよう、許可メソッドを明示する。
6. AI Routerの最後に4引数の例外ハンドラー。JSON解析エラーと非同期例外を固定エラーへ変換する。処理はawaitし、未処理Promiseを残さない。
7. 親の既存解析・静的配信・EJS・TODO・TOP・DB関連ルートを維持する。AI画面の静的ルートを追加する。

全体の404・全体共通例外ハンドラーは現状存在しないため、今回一括導入しない。AI専用404と例外変換は既存ルートを巻き込まない。デモ停止時は不正JSONや本文超過も解析する前に503とし、AI機能によるDBクエリ・Geminiクライアント初期化・呼び出しを行わない。既存db.tsのimportとPool生成は既存アプリの起動に必要であり、デモ停止をDB接続設定不要という意味にはしない。

## 3 入力検証（DES-AI-003）

受信オブジェクトのpromptが文字列であることを確認し、JavaScriptのtrim後、`Array.from(prompt).length` 相当で1〜2,000コードポイントを数える。配列、null、欠落、数値、空白のみ、2,001以上は400。余分なプロパティは利用せず、クライアントがモデルや保存日時を指定できないようにする。

ブラウザーも同じtrimと数え方を用いる。HTMLのmaxlengthだけではUTF-16とコードポイントの差が出るため、それだけに依存しない。JSON本文の16,384バイト制限は文字数とは別にサーバーで判定する。UTF-8のapplication/jsonを受け付け、非対応媒体・圧縮・文字コードは415。DBで表現できないNULや不正なサロゲートを含む質問も400として外部AIの前に拒否する。

無効入力ではServiceと保存Modelが0回であることを隔離試験で観測する。絵文字、全角空白、1文字、2,000文字、2,001文字、本文上限前後、不正JSONを試験対象にする。

## 4 Gemini通信と待機（DES-AI-004）

Serviceはサーバー環境からGEMINI_API_KEYとGEMINI_MODELを参照する。デモが有効で質問検証が済むまでクライアントを作らない。API設定不足は503／AI_NOT_CONFIGUREDとし、キー不足で既存TOP・TODOの起動まで止めない。

送信するのは今回の正規化済み質問だけ。過去のDB履歴を会話コンテキストへ連結しない。空・空白のみの回答や文字列として利用できない結果は502で保存しない。回答は外側の空白を除去して空判定・保存し、SDKの生レスポンスは公開しない。

ブラウザー、Service、SDKとも自動再試行なし。STEP 7で `@google/genai@3.6.1` を採用し、`httpOptions.retryOptions.attempts:1` と `automaticContinuation:false` を設定した。429・サーバー障害・通信障害・出力上限でも追加送信がないことを実SDKの通信差し替えで確認した。実APIの成功は別に検証する。

参考の設定候補はAI30秒・ブラウザー45秒・出力1024トークン。SDKのtimeoutは有限に設定し、ブラウザーはAbortControllerとタイマーで応答本文の読み取りまで制限し、finallyでタイマーを解除する。採用版とVercel環境の実行期限、DB待機を含む処理時間との整合をSTEP 7／11で確かめ、設定値を記録する。DB取得・保存にもAI処理内で有限の接続・クエリ期限を設ける方針とし、共有Pool全体の設定を変更せず実現方法をSTEP 5で確認する。

ブラウザーの中断は、サーバー・Gemini・DBが停止した証拠ではない。AI呼び出しをSQLトランザクションで巻き戻すこともできない。保存結果が不明なときは、履歴を確認してから必要な場合だけ利用者が再操作する。完全な冪等性、タブ間の排他、費用の取消保証は対象外。

参照：Google公式 [HttpRetryOptions](https://googleapis.github.io/js-genai/release_docs/interfaces/types.HttpRetryOptions.html)、[HttpOptions](https://googleapis.github.io/js-genai/release_docs/interfaces/types.HttpOptions.html)。参照日2026-11-11。公開資料と将来採用する固定バージョンが同じとは限らない。

## 5 DB設計（DES-AI-005）

既存Neonの共有Poolを利用する。STEP 5で実行先DB・スキーマ・同名表の有無を確認した。下記は**設計用SQL**。テーブルと索引は実行版 `sql/ai/030_create_ai_qa_logs.sql` でpublicに適用済み。INSERTは保存APIの設計で、実装はSTEP 6以降。既存TODO・productsの定義を変更しない。

```sql
CREATE TABLE ai_qa_logs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  prompt text NOT NULL
    CHECK (char_length(prompt) BETWEEN 1 AND 2000)
    CHECK (char_length(btrim(prompt)) > 0),
  response_text text NOT NULL
    CHECK (char_length(btrim(response_text)) > 0),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_qa_logs_created_at_id_idx
  ON ai_qa_logs (created_at DESC, id DESC);

INSERT INTO ai_qa_logs (prompt, response_text)
VALUES ($1, $2)
RETURNING id, prompt, response_text, created_at;

SELECT id, prompt, response_text, created_at
FROM ai_qa_logs
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

integerはJavaScript numberで正確に表せる。作成日時はミリ秒精度に統一し、同時刻はid降順で確定する。アプリのUnicode trimとDBのbtrimは同義ではないため、DBのCHECKだけで業務入力検証を代替しない。response_textにもサーバー側でtrim後の非空チェックを行う。

AI成功後の単一INSERTが完了し、RETURNINGの1行をDTOへ変換できた場合のみ201。外部AIの待機中にDB接続を占有しない。単一INSERTに不要な長時間トランザクションを追加しない。INSERT失敗は201にせず、保存済み回答として描画しない。接続断などでコミット結果が不明な場合があるため「必ず未保存」「Geminiの処理も取り消した」とは案内しない。自動INSERT再試行も行わない。

履歴の0行は正常な空配列、クエリ失敗はエラー。既存データをTRUNCATEして空状態を作らず、隔離したDB・トランザクション内の試験やModelの差し替えを使う。本人から保存期間の授業指定はないと回答を受けた。今回の試験データは本人の指示に従い確認後、UUIDで識別する対象だけを削除する。通常履歴の自動保存期限は追加しない。

## 6 画面と状態（DES-AI-006）

画面は見出し、TOP・TODOへのリンク、質問欄、文字数案内、送信ボタン、状態表示、最新回答、最新20件の履歴を持つ。質問と回答は共有デモの履歴になる旨と、個人情報・秘密を入力しない案内を表示する。状態表示はaria-live、入力欄はlabelと対応させる。内容の改行はCSSで保持する。

| 状態 | 表示 | 操作・入力・履歴 |
| --- | --- | --- |
| 初期取得中 | 「履歴を読み込んでいます」 | 質問欄と送信を無効化。GETを1回実行。 |
| 取得成功・0件 | 「履歴がありません」 | 操作可能。0件は正常。 |
| 取得成功・あり | 質問・回答・日時をAPIの順に表示 | 最大20件。初期履歴で最新回答欄を新規成功と誤表示しない。 |
| 送信中 | 「回答を取得して保存しています」 | busyを同期的に立て、質問欄・送信を無効化。busy中のsubmitを拒否。既存履歴は保持。 |
| 201成功 | 保存済み回答・成功案内 | itemを先頭へ追加、同じidを重ねず20件まで表示。この場合だけ質問欄を空にする。 |
| 入力不正 | 入力の修正案内 | 入力を保持。通信しない。 |
| 取得失敗 | 「履歴を取得できませんでした」 | 0件に置き換えない。既存表示があれば古い表示と分かるよう保持。操作へ復帰。 |
| 送信失敗・期限切れ | 安全な理由／結果が確認できない案内 | 入力・既存履歴を保持。成功回答は更新しない。操作へ復帰。 |
| デモ停止503 | 「現在AI機能は停止中です」 | 静的画面と戻るリンクは利用可能。busyを解除。自動再通信しない。サーバーが両APIを遮断。 |

FetchはHTTPステータス、res.ok、JSON解析、success、DTOのフィールド型を確認する。POSTは201と妥当なitemを成功条件とし、GETは200と最大20件のitems配列を確認する。HTML、不正JSON、想定外の形は失敗とする。外部由来本文をそのままエラー欄へ流さない。

初期取得・送信ともtry/catch/finallyでbusyと操作制限を解除する。通信前に入力を消さない。自動再送・ポーリング・失敗時の自動ページ再読込は実装しない。結果不明時は、質問を控えて通常の再読込で履歴を確認する案内を出す。複数利用者が同時操作した結果は再読込時にDBの最新順へ同期する。

## 7 エラーと限定ログ（DES-AI-007）

| HTTP | 固定コード | 案内の意味 |
| --- | --- | --- |
| 400 | INVALID_PROMPT | 質問の形式・文字数を修正してください。 |
| 400 | INVALID_JSON | 送信データを読み取れませんでした。 |
| 413 | PAYLOAD_TOO_LARGE | 送信データが大きすぎます。 |
| 415 | UNSUPPORTED_MEDIA_TYPE | 対応していない送信形式です（媒体・圧縮・文字コード）。 |
| 503 | DEMO_DISABLED | 現在AI機能は停止中です。 |
| 503 | AI_NOT_CONFIGURED | 現在AI機能を利用できません。 |
| 502 | AI_FAILED / AI_EMPTY_RESPONSE | AIの回答を取得できませんでした。保存は行っていません。 |
| 504 | AI_TIMEOUT | AIの応答が時間内に完了しませんでした。保存は行っていません。 |
| 500 | DB_SAVE_FAILED | 保存結果を確認できませんでした。履歴を確認してください。 |
| 500 | DB_READ_FAILED | 履歴を取得できませんでした。 |
| 404 / 405 | NOT_FOUND / METHOD_NOT_ALLOWED | 対応するAPIがありません／操作方法が異なります。 |
| 500 | INTERNAL_ERROR | 処理結果を確認できませんでした。 |

AI_TIMEOUTはServiceが期限切れを検知し、ControllerがINSERTへ進まない場合の応答。ブラウザーのタイムアウトには「未保存」を流用しない。DB失敗時に取得済みの回答を成功DTOとして返さない。Geminiの429等も内部の診断区分に変換し、生のエラーを返さない。

問い合わせIDはサーバーが生成し、受信した任意文字列をログに使わない。ログはrequestId、stage（validate/ai/db/read等）、許可したcodeを構造化して記録する。プロンプト・回答全文、キー、接続文字列、SQL本文、SDK生例外、headers、bodyをconsoleへ渡さない。未知の例外コードはUNKNOWNとして扱う。

## 8 秘密情報と文字列の安全性（DES-AI-008）

環境変数名はDATABASE_URL、PORT、AI_DEMO_ENABLED、GEMINI_API_KEY、GEMINI_MODEL。値はサーバー側にのみ置く。既存の.env除外を維持し、.env.example等を作る場合も値をコピーしない。画面へ環境変数を埋め込まない。

質問・回答・エラー・履歴はDOM作成とtextContentで表示する。innerHTML、Markdownレンダリング、eval、回答のリンク化をしない。HTMLに見える回答も文字列。SQL値は$1等のパラメーターで渡し、ユーザー入力をSQLや識別子へ連結しない。

APIは同一オリジンから利用し、広いCORS許可を追加しない。認証・個人別の履歴分離は未実装の共有デモであり、秘密情報の非露出だけで公開利用を安全と判断しない。アクセス制限は次節の条件を満たす必要がある。

## 9 環境と公開（DES-AI-009）

| 環境 | デモ | 実行条件 |
| --- | --- | --- |
| ローカル | 初期は無効。検証時のみ有効 | STEP 6の模擬処理はここだけ。実APIはQ1・Q2、実データ保存はQ3確認後。 |
| Preview | 初回push前は無効 | Q4で閲覧対象を確認。未ログインの画面とAPI両方が遮断されることを実測後、有効化して新しいデプロイを確認する。 |
| Production | 無効を維持 | 質問・履歴とも503／DEMO_DISABLED。TOP・TODO・商品一覧は維持。 |

Vercelは無料Hobbyの範囲で扱い、有料機能を自動契約しない。利用可能な保護方法を実際のアカウントで確認し、必要な保護が無料で満たせない場合はローカル評価へ切り替える。Preview名だけでは保護済みと判断しない。

模擬回答を残した状態でpush・公開・main統合しない。初回push前に環境別デモ停止を確認し、Preview・Productionの設定を混同しない。公開後は画面だけでなく両APIと既存ルートを再検証する。実AIの料金・利用条件はVercel無料プランとは別で、Q2の判断を待つ。

## 10 要件・設計・確認方法の対応

以下は**検証計画**。合格済みの一覧ではない。教材の既定T番号はその意味を保ち、追加観点は名称で示す。

| 要件 | 設計 | 後続Stepでの確認 |
| --- | --- | --- |
| REQ-AI-F001 | DES-AI-001、DES-AI-006 | TOP→/ai、入力・回答・履歴・状態の表示。 |
| REQ-AI-F002 | DES-AI-002、DES-AI-003 | T04、型・文字数・絵文字・バイト上限・不正JSONでAI／保存0回。 |
| REQ-AI-F003 | DES-AI-004 | T01の実通信、T10失敗、空回答、現在の質問だけを送る。 |
| REQ-AI-F004 | DES-AI-002、DES-AI-005、DES-AI-007 | T01の201→保存→再取得、AI成功後のDB失敗で成功にしない。 |
| REQ-AI-F005 | DES-AI-005、DES-AI-006 | T02、21件以上・同日時の順序。 |
| REQ-AI-F006 | DES-AI-002、DES-AI-005、DES-AI-006 | T03、隔離した空状態とDB取得障害を区別。 |
| REQ-AI-F007 | DES-AI-002、DES-AI-006 | T01・T02、201時だけ入力消去、最大20件、想定外DTO拒否。 |
| REQ-AI-F008 | DES-AI-006 | T13、初期取得中と送信中の操作制限、1画面の同時POST数。 |
| REQ-AI-F009 | DES-AI-006、DES-AI-007 | T10・T12、初期失敗・HTML・不正JSON・期限切れで入力保持／復帰。 |
| REQ-AI-F010 | DES-AI-002、DES-AI-009 | 未設定／false／誤表記時の両API503とAI・DBクエリ0回。 |
| REQ-AI-N001 | DES-AI-001、DES-AI-008 | T16、配信物・Network・Git対象・エラーに秘密値がない。 |
| REQ-AI-N002 | DES-AI-005、DES-AI-008 | T14、HTMLが実行されずSQL記号は値として保存。 |
| REQ-AI-N003 | DES-AI-004、DES-AI-006 | SDK採用版の設定、失敗・429・期限切れ時も自動通信1回まで。 |
| REQ-AI-N004 | DES-AI-004、DES-AI-006 | AI／ブラウザーの期限とfinally復帰、結果不明の案内。 |
| REQ-AI-N005 | DES-AI-009 | 未ログインPreview遮断、Production両API503、模擬処理なし。 |
| REQ-AI-N006 | DES-AI-001、DES-AI-002 | T20、配置・役割、build、TOP・TODO CRUD・db-check・商品一覧。 |
| REQ-AI-N007 | DES-AI-007、DES-AI-008 | 各失敗応答とログの固定コード・問い合わせID・非露出。 |
| REQ-AI-D001 | DES-AI-005 | T01・T02、制約・保存行とDTOの一致。 |
| REQ-AI-D002 | DES-AI-002、DES-AI-005 | id／prompt／response／createdAtの型と日時変換。 |
| REQ-AI-D003 | DES-AI-005、DES-AI-006 | 21件・同日時で降順最大20件、表示外データが残る。 |
| REQ-AI-D004 | DES-AI-005、DES-AI-009 | Q3の記録、SQLに無断削除・共有表初期化がない。 |

## 11 未決事項と次のStep

Q1（モデル・SDK）、Q2（API利用条件）、Q3（保存期間・削除担当）、Q4（Preview閲覧と保護）、Q5（正式WISH）は[要件定義の未決事項](requirements.md)を引き継ぐ。待機時間・出力予算は参考値のまま、採用版と実行環境で確認する。これらの未決を、設計採用だけで解決済みにしない。

STEP 4の[実装計画](tasks.md)に、変更対象、REQ／DES、実施内容、期待結果、検証と実行前条件をまとめた。設計段階のレビューは[設計照合結果](spec-review.md)、実装後の実測は[検証結果](test-results.md)を参照。

## 12 STEP 5の実装注記

共通受付と履歴取得を実装。公開テーブルはpublic.ai_qa_logsとしてSQLを適用した。質問側はデモ有効でもAI_NOT_CONFIGUREDの暫定応答で、STEP 6の業務検証・生成・保存を先取りしていない。静的画面はSTEP 8で接続する。

DB取得は親Poolの接続待ち10秒を維持し、短いREAD ONLYトランザクション内でstatement_timeout／idle_in_transaction_session_timeoutを各5秒に限定、各クエリのクライアント待機は6秒とした。成功時COMMITして解放し、失敗時は接続を破棄する。SET LOCALのため他アプリへ設定を持ち越さない。外部AIをこのトランザクション内で呼ぶ構成ではない。保存側の期限と全体時間は後続Stepで検証する。

適用・確認用のscripts/ai-db.ts、API／Modelテスト、ロールバックする実DB試験、専用プロセスの実アプリ試験をAI_Question内に追加。親の変更はindex.tsのimport2行とRouter登録1行のみ。SDK・共有DB設定・既存画面は変更していない。

期限の確認には、インストール済みpgの実装と[公式Client資料](https://node-postgres.com/apis/client)、[PostgreSQLの接続設定](https://www.postgresql.org/docs/current/runtime-config-client.html)を参照した。現在の型定義にないquery_timeoutは設定オブジェクトで渡し、期限を省略して型エラーを避ける方法は採用しなかった。

## 13 STEP 6の実装注記と更新資料

入力検証→生成→保存→201をControllerへ実装。保存ModelはAI処理が終わってから接続を取得し、短い書込トランザクションでSET LOCALによる期限、パラメーター化INSERT、RETURNING、COMMITを行う。COMMIT確認前に成功を返さず、失敗時は接続を破棄する。DB保存の結果が不明な場合もDB_SAVE_FAILEDの案内を使い、未保存を断定しない。

模擬Serviceはscripts/ai-local-mock.tsからのみ注入する。この専用起動は127.0.0.1にbindし、VERCEL環境やNODE_ENV=productionを拒否する。通常index.tsには模擬生成を接続せず、STEP 7で実Serviceへ切り替える際に模擬の実行経路を取り除く。模擬状態でpush・公開・main統合は行わない。

更新V1資料でSDK名@google/genaiとモデル候補gemini-3.5-flash-liteが判明した。実際の利用可否と採用SDK版はSTEP 7で確認する。V2資料と講師サイトは参考として[更新教材の記録](material-update-20261125.md)へ整理し、現在のV1機能・画面設計を参考例に合わせて変更しない。

## 14 STEP 7の実装注記（2026-11-26、実通信待ち）

前節の模擬生成・専用ランナーは削除し、通常index.tsから実Serviceと保存Modelを接続した。教材のgemini-3.5-flash-liteを採用し、AI待機30秒・出力1024トークン・候補1件を設定。SDKの期限に加えてAbortControllerとPromise.raceで待機を制限し、504／AI_TIMEOUTへ変換する。空回答・生例外は従来の安全なエラーへ変換する。

ローカルだけ `AI_Question/.env.local` を読み込む。既存環境変数は上書きせず、VERCEL設定がある場合はファイルを読み込まない。親のDATABASE_URL設定は変更しない。キー入力用のscripts/configure-gemini.cjsは127.0.0.1:3108限定で、Origin・一時トークンを確認して既存ファイルを上書きせず保存する。キーをログ・応答へ出さず、Git／Vercelの除外対象とする。

2026-11-26時点で本人キーは未設定。実通信試験tests/ai-real.integration.tsは明示フラグが必要で、1回の架空質問→201→DB照合→履歴照合→試験行削除を行う。今回は本人が試験後削除を指定済み。UI・Vercel実行期限の検証・V2は後続Step。


### 2026-11-27 STEP 7完了時の更新

2026-11-27 02:31 JST、実Gemini送信1回。providerStatus=200、appStatus=201、応答3751ms、回答「接続OK」。保存ID32・UTC作成日時2026-11-26T17:31:27.130ZのDTOとDB・履歴GETが完全一致。UUIDで特定した試験行1件を削除し、履歴件数0→0を確認。キー値の出力なし。

本文中のキー設定待ち・実通信未実施は当時の状況。Q1の実接続、Q2の今回の無料枠利用、Q3の試験後削除を確認済み。V2の実Gemini前提を達成したが、次は承認を受けてV1 STEP 8の既存計画の画面を制作する。
