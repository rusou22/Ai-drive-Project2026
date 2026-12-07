# 実装と再現手順

1. sql/ai/040_create_ai_conversations.sql を授業用DBに適用する。
2. V1のSDKに任意の履歴引数を追加し、V2ルートをV1より前に登録する。
3. /ai/v2/ で会話を作成・切替し、再読込時はタブに保持したIDで再取得する。
4. 親で npm run build、node AI_Question/tests/ai-v2.integration.cjs を実行。ローカル利用時はV1と同じGemini設定とAI_DEMO_ENABLED=trueを使う。
