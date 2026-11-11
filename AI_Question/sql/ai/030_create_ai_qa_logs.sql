-- STEP 5: public.ai_qa_logsが存在しないことを確認してから適用する。
-- 既存表の置換・初期化・自動削除は行わない。
CREATE TABLE public.ai_qa_logs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  prompt text NOT NULL
    CONSTRAINT ai_qa_logs_prompt_length CHECK (char_length(prompt) BETWEEN 1 AND 2000)
    CONSTRAINT ai_qa_logs_prompt_not_blank CHECK (char_length(btrim(prompt)) > 0),
  response_text text NOT NULL
    CONSTRAINT ai_qa_logs_response_not_blank CHECK (char_length(btrim(response_text)) > 0),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX ai_qa_logs_created_at_id_idx
  ON public.ai_qa_logs (created_at DESC, id DESC);
