# 会話と往復の設計

GET/POST /api/ai/v2/conversations で一覧・作成、同配下 /:id/turns で履歴・送信。conversations.ts は入力と会話存在を確認してから外部AIを呼ぶ。往復テーブルは会話IDを外部キーに持つ。ID降順に5件取得して逆順に戻し、質問user・回答modelの後に今回のuserを追加。履歴表示は別クエリで20件。失敗時は入力を残し、保存成功後に返したitemだけを描画する。
