# AI質問アプリ 段階的な実装計画

作成日：2026-11-11。更新日：2026-11-27。版：STEP 4採用版。TASK-AI-01〜04完了、05も実通信・保存確認まで完了。STEP 9の総合テストまで完了。
根拠：[要件定義](requirements.md)、[採用済み設計](spec.md)、更新教材第8節と既存コードの調査結果。

## 1 進め方と変更範囲

ユーザー指定のStep単位で進める。承認されたStep内の小作業を以下のTASKに分け、各TASKの変更・検証・差分を確認してから後続へ進む。確認せず複数TASKを一括実装しない。Stepが終わったら達成チェック、実測、未完了、次のStepを報告し、次Stepへの返答を待つ。今回の計画採用は後続Stepすべての実行を意味しない。

以下のファイル名は、特記がなければ `AI_WEB/AI_Question/` 基準。ソースは `src/apps/ai/`、画面は `public/ai/` に置く。`親:` はAI_WEB直下の既存ファイル。新規制作物を親へ分散させず、親の起動・既存Pool・依存管理を利用する。各TASKで `docs/ai/progress.md` と `docs/ai/ai-log.md` を更新し、実測を `docs/ai/test-results.md` に追記する。未実施の試験は合格にしない。

各TASK開始時に変更対象・理由・確認方法を短く示す。秘密ファイルの値を読み出したり表示したりせず、必要な設定は名前と手順だけを示す。アプリが既存環境変数を利用して接続することと、秘密値を出力することは区別する。DB実行・環境登録・公開変更は対象と具体的な手順を実行前に説明し、既存のユーザー承認範囲に沿って進める。

検証後は差分とGit対象を確認する。教材のコミット区切りを作業単位の目安とするが、push・PR・デプロイはSTEP 11まで実施しない。講師リポジトリは参照のみで、反映先はユーザーのリポジトリ。模擬回答がアプリ実行経路に残る状態ではpushしない。

## 2 実行順とStep対応

| 順 | TASK | Step | 標準課題・完了の要点 | 状態 |
| --- | --- | --- | --- | --- |
| 1 | TASK-AI-01 | 5 | 共通受付、両APIのデモ停止、既存動作維持 | 完了 |
| 2 | TASK-AI-02 | 5 | SQLとDB構造、対象を確認して追加 | 完了 |
| 3 | TASK-AI-03 | 5 | 履歴APIの200・空配列・順序・障害応答 | 完了 |
| 4 | TASK-AI-04 | 6 | ローカル模擬回答で検証→保存→201 | 完了 |
| 5 | TASK-AI-05 | 7 | 確認したSDKとモデルで実AI接続・保存 | 完了 |
| 6 | TASK-AI-06 | 8 | 初期履歴・0件・取得失敗の画面 | 完了 |
| 7 | TASK-AI-07 | 8 | 非同期送信・待機・安全な描画・復帰 | 完了 |
| 8 | TASK-AI-08 | 9 | 必須テスト、境界・異常系、既存回帰 | 完了 |
| 9 | TASK-AI-09 | 10 | 観測した不具合の修正と関連再検証 | 未着手 |
| 10 | TASK-AI-10 | 11 | 初回push前停止、保護したPreviewの確認 | 未着手 |
| 11 | TASK-AI-11 | 11 | main統合後のProduction停止・既存回帰 | 未着手 |
| 12 | TASK-AI-12 | 12 | README・報告・提出情報の整備 | 未着手 |

TASK番号はこの制作内の番号。教材の分割例や講師GitHubの同番号と同一内容とは限らない。実装順は教材の指定を保ち、DBと履歴、履歴UIと送信UI、PreviewとProductionを別作業にした。

## 3 各TASKの計画

### TASK-AI-01 共通受付とデモ停止（STEP 5）

- 対応REQ：REQ-AI-F010、REQ-AI-N001、REQ-AI-N006、REQ-AI-N007。
- 対応DES：DES-AI-001、DES-AI-002、DES-AI-007、DES-AI-008、DES-AI-009。
- 変更対象ファイル：`src/apps/ai/aiRouter.ts`、`aiController.ts`、`aiError.ts`、`aiMiddleware.ts`、`aiTypes.ts`、`tests/ai-api.test.ts`、親:`index.ts`。
- 作業内容：問い合わせID・no-store・デモ判定・AI専用JSON解析とエラー変換を設置。AI Routerは既存解析より前に登録する。実AI・DB機能が未接続の処理は固定の利用不可応答とし、仮の成功を返さない。Gemini SDKはまだ導入しない。
- 確認方法：親からbuild、起動。未設定／false／誤表記の両APIを直接呼び、壊れたJSONでも先に停止することを確認。差し替えた後段の呼出数を観測。trueでは解析エラー、405・404を確認し、既存TOP・TODO一覧・DB確認・商品一覧を検証する。
- 期待結果・次へ進む条件：両API503／DEMO_DISABLED、AI・AI用DBクエリ0回。既存ルートに影響せずbuild成功。未接続の有効時応答は後続で置換する暫定処理として記録する。

### TASK-AI-02 DB構造と適用（STEP 5）

- 対応REQ：REQ-AI-D001、REQ-AI-D003、REQ-AI-D004、REQ-AI-N002、REQ-AI-N004、REQ-AI-N006。
- 対応DES：DES-AI-001、DES-AI-004、DES-AI-005、DES-AI-008。
- 変更対象ファイル：`sql/ai/030_create_ai_qa_logs.sql`、`src/apps/ai/aiModel.ts`、必要なDB検証用ファイルを `tests/` 配下。親:`db.ts`は共有参照し、設定を一括変更しない。
- 作業内容：設計のid／prompt／response_text／created_at、CHECK、複合降順インデックスをSQL化。接続先DB・スキーマ・同名表を秘密値なしで確認し、適用手順を示してから新規表を追加する。既存表と衝突した場合は定義を比較し、DROPや再作成を自動実行しない。AI用クエリの有限待機と接続解放方法を確認する。
- 確認方法：適用前後のスキーマとインデックスを読み取り照合。制約・境界は識別可能な合成データを使った隔離試験で確認し、テスト後の残存を記録する。既存products・TODOの取得を確認する。
- 期待結果・次へ進む条件：対象DBに設計どおりの表・制約・インデックスが存在し、既存表を保持。共有表TRUNCATE・無断削除・保存期間の自動設定なし。接続・クエリ期限の実現方法と確認結果を記録する。

### TASK-AI-03 履歴API（STEP 5）

- 対応REQ：REQ-AI-F005、REQ-AI-F006、REQ-AI-F010、REQ-AI-D002、REQ-AI-D003、REQ-AI-N007。
- 対応DES：DES-AI-002、DES-AI-005、DES-AI-007。
- 変更対象ファイル：`src/apps/ai/aiModel.ts`、`aiController.ts`、`aiRouter.ts`、`aiTypes.ts`、`tests/ai-api.test.ts`とDB検証ファイル。
- 作業内容：created_at DESC、id DESC、LIMIT 20の取得とDTO変換を実装。デモ有効のローカルで履歴GETを接続し、クエリ失敗は500／DB_READ_FAILEDへ変換する。
- 確認方法：実DBでGETを確認。0件、21件以上、同日時、取得障害は既存データを消さず隔離して検証し、実DB試験とModel差し替え試験を区別して記録する。停止時のDBクエリ0回も確認する。
- 期待結果・次へ進む条件：200／success:true／items、空ならitems:[]。順序・最大20件・公開フィールドが正しい。失敗は空配列に化けない。ここでSTEP 5の結果を報告し、STEP 6の返答を待つ。

### TASK-AI-04 模擬回答の保存（STEP 6）

- 対応REQ：REQ-AI-F002、REQ-AI-F004、REQ-AI-D001、REQ-AI-D002、REQ-AI-N002、REQ-AI-N007。
- 対応DES：DES-AI-002、DES-AI-003、DES-AI-005、DES-AI-007、DES-AI-008。
- 変更対象ファイル：`src/apps/ai/aiController.ts`、`aiService.ts`、`aiModel.ts`、`aiRouter.ts`、`tests/ai-api.test.ts`。
- 作業内容：trim・型・コードポイント・本文バイト数の検証後、ローカル限定の固定回答を保存する。INSERT RETURNINGの成功後だけ201。テスト質問は合成値を使い、実APIは呼ばない。
- 確認方法：POSTのitemとDB・GETの値を照合。空白／型違い／欠落／2,001文字／不正JSON／超過本文を送信し、400・413等と生成・保存0回を確認。AI成功相当の後の保存失敗も差し替えで確認する。
- 期待結果・次へ進む条件：合成質問・模擬回答・日時が対応し、201と再取得が一致。不正入力・保存失敗は成功にしない。模擬試験であることを明記し、実AIのT01合格とは扱わない。模擬状態でpush・公開・main統合をしない。

### TASK-AI-05 実AI接続（STEP 7）

- 対応REQ：REQ-AI-F003、REQ-AI-F004、REQ-AI-N001、REQ-AI-N003、REQ-AI-N004、REQ-AI-N007、REQ-AI-D001、REQ-AI-D004。
- 対応DES：DES-AI-004、DES-AI-005、DES-AI-007、DES-AI-008、DES-AI-009。
- 変更対象ファイル：`src/apps/ai/aiService.ts`、必要な`aiController.ts`／`aiError.ts`、`tests/ai-service.test.ts`、親:`package.json`／`package-lock.json`。
- 作業内容：Q1でモデル・SDK、Q2でアカウント・利用条件、Q3で実データの保存運用を確認する。ユーザーに秘密値をチャットへ送らず設定する手順を示す。採用版の公式資料と型を確認してSDKを導入し、模擬生成を実処理へ置換。現在の質問のみ送り、有限待機・再試行なし・空回答拒否を実装する。
- 確認方法：実APIを少数の正常試験で呼び、最初の1回で回答・201・DB・GETを照合する。期限・空回答・429・失敗・通信回数は隔離した通信差し替えでも確認。採用版・モデル・期限・出力予算を値の秘密性に配慮して記録する。
- 期待結果・次へ進む条件：実回答と保存・再取得が一致。秘密値の露出なし、AI失敗や空回答は未保存、再試行なし。設定不足でも既存アプリは起動。Q1〜Q3未解決や実API未確認なら「実AI接続完了」としない。

### TASK-AI-06 初期履歴UI（STEP 8 前半）

- 対応REQ：REQ-AI-F001、REQ-AI-F005、REQ-AI-F006、REQ-AI-F008、REQ-AI-F009、REQ-AI-N002、REQ-AI-N006、REQ-AI-D002、REQ-AI-D003。
- 対応DES：DES-AI-001、DES-AI-002、DES-AI-006、DES-AI-008。
- 変更対象ファイル：`public/ai/index.html`、`app.js`、`style.css`、親:`index.ts`／`views/index.ejs`。必要なUI検証を`tests/`配下に置く。
- 作業内容：AI静的ファイルだけを/aiで配信し、TOPから導線を追加。初期GET、待機中の操作制限、DTO検証、履歴・0件・失敗表示を実装。textContent、label、aria-liveを使用する。
- 確認方法：/aiと/ai/、アセット、TOP導線をブラウザーで確認。T02再読込、T03空、取得失敗、503、非JSONで表示と操作復帰を確認し、HTML文字列が実行されないことを見る。
- 期待結果・次へ進む条件：履歴はAPI順で最大20件。0件と障害を区別し、初期取得終了後は操作へ戻る。ソース・SQL・文書を静的配信しない。送信機能は次TASKで接続する。

### TASK-AI-07 送信UI（STEP 8 後半）

- 対応REQ：REQ-AI-F002、REQ-AI-F007、REQ-AI-F008、REQ-AI-F009、REQ-AI-N002、REQ-AI-N003、REQ-AI-N004。
- 対応DES：DES-AI-003、DES-AI-004、DES-AI-006、DES-AI-007、DES-AI-008。
- 変更対象ファイル：`public/ai/app.js`、必要な`index.html`／`style.css`、必要なUI検証ファイル。
- 作業内容：ブラウザー検証、POST、busy、待機表示、AbortController、res.okと201／item確認、成功時の入力消去と履歴先頭追加を実装。失敗時は入力保持しfinallyで復帰する。
- 確認方法：正常送信、連打、オフライン、期限切れ、AI／DB失敗、HTML、不正JSON、200だが想定外DTOを確認。模擬応答は検証側で差し替え、公開アプリに模擬生成の分岐を復活させない。
- 期待結果・次へ進む条件：画面遷移なしで保存済み回答が表示され、1画面で同時POSTは1件まで。成功時だけ入力を消し、表示は最大20件。失敗後に復帰し、自動再送しない。結果不明を未保存と断定しない。

### TASK-AI-08 異常系と回帰の総合確認（STEP 9）

- 対応REQ：第4節の全21件。
- 対応DES：DES-AI-001、DES-AI-002、DES-AI-003、DES-AI-004、DES-AI-005、DES-AI-006、DES-AI-007、DES-AI-008、DES-AI-009。
- 変更対象ファイル：`tests/`内の必要な検証、`docs/ai/test-results.md`。プロダクトの不具合修正はSTEP 10で対象を明示する。
- 作業内容：必須T01・T02・T03・T04・T10・T12・T13・T14・T16・T20、設計の追加境界を実行し、期待・実測・証拠・合否を整理する。既に取得した有効な証拠は利用し、実AIを不要に繰り返さない。
- 確認方法：API・DB・画面・Network・限定ログ・Git対象を照合。既存TODOは試験用タスクだけで作成→更新／完了→削除を検証し、TOP、DB接続確認、商品一覧も確認する。
- 期待結果・次へ進む条件：必須項目に結果または具体的な未実施理由がある。失敗は問題IDと再現条件を付けSTEP 10へ渡す。公開が未実施なら公開検証は未実施とし、ローカル結果で代用しない。

### TASK-AI-09 不具合の修正（STEP 10）

- 対応REQ：TASK-AI-08で失敗したREQ。範囲は第4節から特定する。
- 対応DES：当該REQに対応するDES。修正前に特定する。
- 変更対象ファイル：再現と原因調査で特定したAIファイル、必要な回帰テスト、`docs/ai/test-results.md`。既存共通ファイルが原因なら変更理由を明示する。
- 作業内容：Console→Network→限定ログ→設定の順で原因を絞り、必要な変更だけを行う。問題がなければ修正なしと記録する。
- 確認方法：失敗項目と関連する正常系を再実行し、変更によって必要になった回帰のみ追加する。
- 期待結果・次へ進む条件：公開を妨げる失敗が解消し、要件・安全条件を弱めていない。未解決なら理由を示して公開工程を止め、未完成を隠さない。

### TASK-AI-10 保護したPreview（STEP 11 前半）

- 対応REQ：REQ-AI-F010、REQ-AI-N001、REQ-AI-N005、REQ-AI-N006、REQ-AI-N007。
- 対応DES：DES-AI-001、DES-AI-002、DES-AI-007、DES-AI-008、DES-AI-009。
- 変更対象ファイル：通常は`docs/ai/test-results.md`と記録文書。外部対象はユーザーのGitHubブランチ／PR、VercelのPreview設定。必要な同梱設定修正が判明した場合だけ差分を限定する。
- 作業内容：build、差分、秘密情報、模擬実行経路の不在を確認。初回push前にPreview・Productionともデモ無効を確認し、ユーザーのリポジトリへpushしてPreviewを作る。Q4を確認し、未ログインで画面とAPIの遮断を実測後だけPreviewを有効にする。
- 確認方法：実際のデプロイ・コミットを記録。未認証アクセス、許可された閲覧者、両API、/aiと静的ファイルの同梱、期限、既存ルートを確認する。環境変数の変更は対象環境と再デプロイを確認する。
- 期待結果・次へ進む条件：保護したPreviewで実測し、PRにURL・コミット・アクセス条件・結果がある。無料で保護条件を満たせない場合は有効化せずローカル評価と理由を記録し、Preview成功とは記載しない。

### TASK-AI-11 Production停止の確認（STEP 11 後半）

- 対応REQ：REQ-AI-F010、REQ-AI-N005、REQ-AI-N006。
- 対応DES：DES-AI-001、DES-AI-002、DES-AI-009。
- 変更対象ファイル：`docs/ai/test-results.md`と記録文書。外部対象はユーザーのPR／mainとVercel Production。
- 作業内容：レビュー可能なPR差分と結果を整え、STEP 11で承認された範囲に従ってmain統合・Production反映を行う。Productionはデモ無効を維持する。
- 確認方法：反映コミットとデプロイの対応、POST askとGET historyの503／DEMO_DISABLED、TOP・TODO主要CRUD・DB確認・商品一覧を実測する。
- 期待結果・次へ進む条件：本番の両AI APIは停止、既存機能は正常。デモ有効化や失敗が見つかった場合は原因を解決するまで完了扱いにしない。

### TASK-AI-12 提出準備（STEP 12）

- 対応REQ：REQ-AI-N001、REQ-AI-N005、REQ-AI-D004、および第4節の全要件の説明と検証結果。
- 対応DES：DES-AI-001〜DES-AI-009の説明・追跡。
- 変更対象ファイル：`README.md`、`working_report.md`、`docs/ai/ai-log.md`、`progress.md`、`test-results.md`、必要な要件・設計・計画の実態との同期。
- 作業内容：リポジトリ／PR／確認URL・アクセス条件、実行方法、設定名、保存順、0件と失敗、textContentとfinallyの理由、AI提案の修正判断、未完成事項をまとめる。正式WISHがなければ未照合と明記し、ユーザーが提出に使う回答をチャットへ提示する。
- 確認方法：リンク、採用したREQ→DES→TASK→試験結果、実測の根拠、秘密値の非混入、未実施と合格の区別を照合する。
- 期待結果・完了条件：ユーザーが実際の成果と残る制約を説明・提出できる。提出操作自体はユーザーが行う。

## 4 要件から実装TASKへの対応

TASK-AI-08で全体を検証し、失敗項目だけTASK-AI-09で修正する。以下は主な実装・運用担当。

| 要件 | TASK |
| --- | --- |
| REQ-AI-F001 | TASK-AI-06 |
| REQ-AI-F002 | TASK-AI-04、TASK-AI-07 |
| REQ-AI-F003 | TASK-AI-05 |
| REQ-AI-F004 | TASK-AI-04、TASK-AI-05 |
| REQ-AI-F005 | TASK-AI-03、TASK-AI-06 |
| REQ-AI-F006 | TASK-AI-03、TASK-AI-06 |
| REQ-AI-F007 | TASK-AI-07 |
| REQ-AI-F008 | TASK-AI-06、TASK-AI-07 |
| REQ-AI-F009 | TASK-AI-06、TASK-AI-07 |
| REQ-AI-F010 | TASK-AI-01、TASK-AI-03、TASK-AI-10、TASK-AI-11 |
| REQ-AI-N001 | TASK-AI-01、TASK-AI-05、TASK-AI-10、TASK-AI-12 |
| REQ-AI-N002 | TASK-AI-02、TASK-AI-04、TASK-AI-06、TASK-AI-07 |
| REQ-AI-N003 | TASK-AI-05、TASK-AI-07 |
| REQ-AI-N004 | TASK-AI-02、TASK-AI-05、TASK-AI-07 |
| REQ-AI-N005 | TASK-AI-10、TASK-AI-11、TASK-AI-12 |
| REQ-AI-N006 | TASK-AI-01、TASK-AI-02、TASK-AI-06、TASK-AI-10、TASK-AI-11 |
| REQ-AI-N007 | TASK-AI-01、TASK-AI-03、TASK-AI-04、TASK-AI-05、TASK-AI-10 |
| REQ-AI-D001 | TASK-AI-02、TASK-AI-04、TASK-AI-05 |
| REQ-AI-D002 | TASK-AI-03、TASK-AI-04、TASK-AI-06 |
| REQ-AI-D003 | TASK-AI-02、TASK-AI-03、TASK-AI-06 |
| REQ-AI-D004 | TASK-AI-02、TASK-AI-05、TASK-AI-12 |

## 5 検証結果の記録方法

試験にはID、対象REQ／DES／TASK、日時、コミットまたは未コミット状態、環境、前提、操作、期待、実測、合否、根拠、未実施理由を記載する。動作試験は今後の作業であり、本計画に書かれた期待結果を実測欄へ転記しない。

| 教材の必須試験 | 主な実施場所 |
| --- | --- |
| T01 実AI成功・201・保存 | TASK-AI-05、画面は07、総合08 |
| T02 再読込・履歴 | TASK-AI-06、08 |
| T03 履歴0件 | TASK-AI-03、06、08 |
| T04 空白入力・400・未保存 | TASK-AI-04、08 |
| T10 AI失敗・502・未保存 | TASK-AI-05、07、08 |
| T12 オフライン・入力保持・復帰 | TASK-AI-07、08 |
| T13 連打・多重送信抑止 | TASK-AI-07、08 |
| T14 HTML文字列の非実行 | TASK-AI-06、07、08 |
| T16 秘密情報・直接Gemini通信なし | TASK-AI-05、08、公開時10 |
| T20 既存機能の回帰 | TASK-AI-01、08、10、11 |

追加観点はコードポイント・16,384バイト・不正JSON・形式415・同日時の順序・DB保存／取得障害・空回答・期限・SDK再試行・初期取得失敗・非JSON応答・両API停止。必要な振る舞いを検証するテストに絞り、実装をそのまま写すだけのテストを増やさない。

0件・21件以上・障害再現は、試験用の隔離対象や差し替えを使う。実DB・実Geminiの試験と模擬試験を区別し、共有データを消して期待状態を作らない。合成データの残存や片付け対象を記録する。

## 6 未決事項と実行前の条件

| 条件 | 決める時期と、未決の場合の扱い |
| --- | --- |
| Q1 モデル・SDK | TASK-AI-05の依存導入前。指定を確認するまで版やモデルを推測しない。STEP 5はSDK不要。 |
| Q2 APIアカウント・枠・費用 | 実AI呼び出し前にユーザーが確認。キーをチャットに貼らない。Vercel無料とは別条件。 |
| Q3 保存期間・削除日・担当 | 実際の質問・回答を保存する前。STEP 5〜6の合成試験と区別し、自動削除は実装しない。 |
| Q4 Preview対象と保護 | TASK-AI-10の有効化前。遮断を実測できなければローカル評価。 |
| Q5 正式WISH | 入手時と提出前。仮IDで進め、正式資料未照合を隠さない。 |
| AI／ブラウザー期限・出力予算 | 30秒／45秒／1024トークンは参考。採用SDKと環境に合わせてTASK-AI-05・10で確認。 |
| DB実行対象 | TASK-AI-02で接続先・スキーマ・既存表を確認。同名衝突や想定外状態は先に調査。 |

## 7 標準課題と発展課題

TASK-AI-01〜12が今回の標準範囲。API失敗時の復帰・安全な描画・デモ停止は標準であり、後回しの発展項目にはしない。

発展候補はストリーミング、会話記憶、ユーザー別履歴、履歴検索・編集・削除画面、Markdown表示、完全な冪等性等。今回の要件・設計には含めず、実装予定のTASKも作らない。追加依頼があった場合に要件と安全性を別途見直す。運用上の保存期限の確認は、削除UIの追加とは別。

## 8 今回の照合と次の判断

教材第8節の指定項目を各TASKに記載し、共通準備→DB→履歴API→模擬保存→実AI→履歴UI→送信UI→異常系→Previewの順を確認した。設計の全21REQと9DESに対応する作業があり、未決事項は実行前条件として残した。

[講師の計画例](https://github.com/hanari-teacher/Ai-drive-Project2026/blob/main/docs/ai/tasks.md)は閲覧のみで比較した。参考例の列名answer、履歴data、POSTだけの停止はコピーせず、承認済みのresponse_text、items、両API停止を維持した。参考例で後段にある停止処理は、設計に沿って最初のTASKへ置いた。既存の全体エラーハンドラーがあるという前提も採用しない。

STEP 6までの実測は[検証結果](test-results.md)へ記録した。次の範囲は**STEP 7：TASK-AI-05（実Gemini接続）**。更新教材のSDK・モデル候補とV2開始条件は[更新資料の確認](material-update-20261125.md)を参照。Step単位のユーザー確認を維持する。
