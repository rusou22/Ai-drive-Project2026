import type { PoolClient } from 'pg';
import type { AiHistoryItem } from './aiTypes';

interface HistoryRow {
  id: number;
  prompt: string;
  response_text: string;
  created_at: Date;
}

function toItem(row: HistoryRow): AiHistoryItem {
  return { id: row.id, prompt: row.prompt, response: row.response_text, createdAt: row.created_at.toISOString() };
}

// SQLとDTO変換を実DBのロールバック試験でも共用する。
export async function readHistoryRows(client: Pick<PoolClient, 'query'>): Promise<AiHistoryItem[]> {
  const query = {
    text: `SELECT id, prompt, response_text, created_at
      FROM public.ai_qa_logs ORDER BY created_at DESC, id DESC LIMIT 20`,
    query_timeout: 6_000,
  };
  const result = await client.query<HistoryRow>(query);
  return result.rows.map(toItem);
}

async function withAiTransaction<T>(acquire: () => Promise<PoolClient>, readOnly: boolean,
  operation: (client: PoolClient) => Promise<T>): Promise<T> {
    // 親Poolの接続待ちは既存設定の10秒。設定値を他アプリへ持ち越さない。
    const client = await acquire();
    let complete = false;
    const query = (text: string) => {
      // pgの実装が受け付けるquery_timeoutは現行QueryConfig型では省略されている。
      const config = { text, query_timeout: 6_000 };
      return client.query(config);
    };
    try {
      await query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN');
      await query("SET LOCAL statement_timeout = '5s'");
      await query("SET LOCAL idle_in_transaction_session_timeout = '5s'");
      const result = await operation(client);
      await query('COMMIT');
      complete = true;
      return result;
    } finally {
      // タイムアウト・例外後は接続を破棄。未完了のトランザクションを再利用しない。
      client.release(!complete);
    }
}

export function createHistoryReader(acquire: () => Promise<PoolClient>) {
  return () => withAiTransaction(acquire, true, readHistoryRows);
}

export function createHistoryWriter(acquire: () => Promise<PoolClient>) {
  return (prompt: string, response: string): Promise<AiHistoryItem> => withAiTransaction(acquire, false, async (client) => {
    const query = {
      text: `INSERT INTO public.ai_qa_logs (prompt, response_text) VALUES ($1, $2)
        RETURNING id, prompt, response_text, created_at`,
      values: [prompt, response],
      query_timeout: 6_000,
    };
    const result = await client.query<HistoryRow>(query);
    if (result.rows.length !== 1) throw new Error('Unexpected saved row count');
    return toItem(result.rows[0]);
  });
}
