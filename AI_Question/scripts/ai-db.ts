import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pool } from '../../db';

async function main() {
  const mode = process.argv[2];
  if (!['inspect', 'apply', 'verify'].includes(mode ?? '')) throw new Error('INVALID_MODE');
  const client = await pool.connect();
  let complete = false;
  const query = (text: string, values?: unknown[]) => {
    const config = { text, values, query_timeout: 10_000 };
    return client.query(config);
  };
  try {
    await query('BEGIN');
    await query("SET LOCAL statement_timeout = '8s'");
    await query("SET LOCAL lock_timeout = '3s'");
    const identity = (await query(`SELECT current_database() AS database, current_schema() AS schema,
      current_setting('server_version') AS postgres_version`)).rows[0];
    if (identity.database !== 'neondb' || identity.schema !== 'public') throw new Error('UNEXPECTED_TARGET');
    const before = (await query(`SELECT table_schema, table_name FROM information_schema.tables
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_type = 'BASE TABLE'
      ORDER BY table_schema, table_name`)).rows;
    const matches = before.filter((row) => row.table_name === 'ai_qa_logs');
    if (mode === 'apply') {
      if (matches.length) throw new Error('TABLE_ALREADY_EXISTS_REVIEW_REQUIRED');
      const sql = await readFile(path.join(process.cwd(), 'AI_Question/sql/ai/030_create_ai_qa_logs.sql'), 'utf8');
      await query(sql);
    }
    const columns = (await query(`SELECT column_name, data_type, is_nullable, is_identity, datetime_precision
      FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_qa_logs'
      ORDER BY ordinal_position`)).rows;
    const constraints = (await query(`SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid = to_regclass('public.ai_qa_logs') AND contype IN ('p', 'c') ORDER BY conname`)).rows;
    const indexes = (await query(`SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'ai_qa_logs' ORDER BY indexname`)).rows;
    const counts = (await query(`SELECT (SELECT count(*)::int FROM public.products) AS products,
      (SELECT count(*)::int FROM public.todo_tasks) AS todo_tasks`)).rows[0];
    const historyCount = columns.length ? (await query('SELECT count(*)::int AS count FROM public.ai_qa_logs')).rows[0].count : null;
    if (mode !== 'inspect') {
      if (columns.map((row) => row.column_name).join(',') !== 'id,prompt,response_text,created_at' ||
          columns.some((row) => row.is_nullable !== 'NO') ||
          columns[0].data_type !== 'integer' || columns[0].is_identity !== 'YES' ||
          columns[3].datetime_precision !== 3 || constraints.length !== 4 || indexes.length !== 2) {
        throw new Error('SCHEMA_VERIFICATION_FAILED');
      }
    }
    await query('COMMIT');
    complete = true;
    console.log(JSON.stringify({ mode, identity, tablesBefore: before, columns, constraints, indexes, counts, historyCount }, null, 2));
  } finally {
    // エラー時は接続を破棄し、未完了トランザクションをDB側で中断させる。
    client.release(!complete);
  }
}

main().catch((error: unknown) => {
  const known = ['INVALID_MODE', 'UNEXPECTED_TARGET', 'TABLE_ALREADY_EXISTS_REVIEW_REQUIRED', 'SCHEMA_VERIFICATION_FAILED'];
  const reason = error instanceof Error && known.includes(error.message) ? error.message : 'DB_OPERATION_FAILED';
  console.error('AI DB operation failed', { reason });
  process.exitCode = 1;
}).finally(() => pool.end());
