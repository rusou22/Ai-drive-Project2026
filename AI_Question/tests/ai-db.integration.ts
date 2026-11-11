// 明示的に実行する実DB試験。合成データは必ずROLLBACKし、共有表を初期化しない。
import assert from 'node:assert/strict';
import { pool } from '../../db';
import { readHistoryRows, createHistoryReader } from '../src/apps/ai/aiModel';

async function main() {
  const client = await pool.connect();
  let reusable = false;
  const query = (text: string, values?: unknown[]) => {
    const config = { text, values, query_timeout: 8_000 };
    return client.query(config);
  };
  try {
    const before = Number((await query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count);
    await query('BEGIN');
    await query("SET LOCAL statement_timeout = '5s'");
    const base = (await query("SELECT (COALESCE(max(created_at), now()) + interval '1 second') AS time FROM public.ai_qa_logs")).rows[0].time;
    const ids: number[] = [];
    for (let i = 0; i < 22; i++) {
      const time = new Date(base.getTime() + (i === 0 ? 1_000 : 0));
      const row = (await query(`INSERT INTO public.ai_qa_logs (prompt, response_text, created_at)
        VALUES ($1, $2, $3) RETURNING id`, [`step5-synthetic-${i}`, '合成回答（ロールバック試験）', time])).rows[0];
      ids.push(row.id);
    }
    const items = await readHistoryRows(client);
    assert.equal(items.length, 20);
    assert.deepEqual(items.map((item) => item.id), [ids[0], ...ids.slice(1).reverse().slice(0, 19)]);
    assert.equal(items[0].prompt, 'step5-synthetic-0');
    assert.equal(items[0].response, '合成回答（ロールバック試験）');
    assert.equal(items[0].createdAt, new Date(base.getTime() + 1_000).toISOString());
    assert.equal(Number((await query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count), before + 22);
    const invalid: [unknown, unknown, string][] = [
      ['', 'a', '23514'], ['   ', 'a', '23514'], ['x'.repeat(2001), 'a', '23514'],
      ['q', '', '23514'], ['q', '   ', '23514'], [null, 'a', '23502'], ['q', null, '23502'],
    ];
    for (const [prompt, response, code] of invalid) {
      await query('SAVEPOINT invalid_row');
      await assert.rejects(query('INSERT INTO public.ai_qa_logs (prompt, response_text) VALUES ($1, $2)', [prompt, response]),
        (error: any) => error.code === code);
      await query('ROLLBACK TO SAVEPOINT invalid_row');
      await query('RELEASE SAVEPOINT invalid_row');
    }
    await query('INSERT INTO public.ai_qa_logs (prompt, response_text) VALUES ($1, $2)', ['😀'.repeat(2000), '文字数境界']);
    await query('ROLLBACK');
    assert.equal(Number((await query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count), before);
    // PostgreSQL側の期限が実際にクエリを中断することを短い隔離トランザクションで確認。
    await query('BEGIN');
    await query("SET LOCAL statement_timeout = '100ms'");
    await assert.rejects(query('SELECT pg_sleep(1)'), (error: any) => error.code === '57014');
    await query('ROLLBACK');
    reusable = true;
    console.log(JSON.stringify({ test: 'real DB constraints/order/limit/DTO/timeout', passed: true,
      rowsBefore: before, rowsAfterRollback: before, fixtureRows: 22, invalidCases: invalid.length,
      note: 'Identity sequence values can advance even after rollback.' }));
  } finally { client.release(!reusable); }

  const items = await createHistoryReader(() => pool.connect())();
  assert.ok(items.length <= 20);
  console.log(JSON.stringify({ test: 'production history reader against real DB', passed: true, returned: items.length }));
}

main().catch(() => {
  console.error('AI DB integration check failed (raw DB details omitted).');
  process.exitCode = 1;
}).finally(() => pool.end());
