// 実アプリを専用ポートで起動する。TODO検証は自分で作った1件だけを更新・削除する。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

async function withApp(enabled: boolean, run: (base: string) => Promise<void>) {
  const port = enabled ? 3106 : 3105;
  const child = spawn(process.execPath, ['dist/index.js'], {
    cwd: process.cwd(), windowsHide: true,
    // 回帰試験で課金対象の実AIを呼ばない。空文字はローカル設定ファイルより優先される。
    env: { ...process.env, PORT: String(port), AI_DEMO_ENABLED: String(enabled), GEMINI_API_KEY: '', GEMINI_MODEL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += String(chunk); });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('APP_START_TIMEOUT')), 15_000);
      child.stdout.on('data', (chunk) => {
        if (String(chunk).includes(`Server started: http://localhost:${port}`)) { clearTimeout(timer); resolve(); }
      });
      child.once('error', () => { clearTimeout(timer); reject(new Error('APP_START_FAILED')); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('APP_EXITED')); });
    });
    await run(`http://127.0.0.1:${port}`);
    assert.equal(stderr.includes('AI API error'), false);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
}

async function main() {
  await withApp(false, async (base) => {
    for (const route of ['/', '/todo', '/db-sample', '/css/style.css', '/js/script.js', '/todo/style.css', '/todo/todo.js']) {
      const response = await fetch(base + route);
      assert.equal(response.status, 200, route);
      assert.ok((await response.text()).length > 0);
    }
    const dbCheck = await fetch(base + '/api/db-check');
    assert.equal(dbCheck.status, 200);
    assert.deepEqual(await dbCheck.json(), { status: 'ok', database: 'connected' });
    for (const [route, options] of [
      ['/history', {}], ['/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' }],
    ] as [string, RequestInit][]) {
      const response = await fetch(base + '/api/ai' + route, options);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error.code, 'DEMO_DISABLED');
    }
    const before = (await (await fetch(base + '/api/v1/todos')).json()).data;
    let createdId: number | undefined;
    try {
      const created = await fetch(base + '/api/v1/todos', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: `AI STEP5回帰 ${randomUUID()}` }) });
      assert.equal(created.status, 201);
      const body = await created.json();
      createdId = body.data.id;
      assert.ok(Number.isInteger(createdId));
      const updated = await fetch(`${base}/api/v1/todos/${createdId}`, { method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isCompleted: true }) });
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).data.isCompleted, true);
      const listed = (await (await fetch(base + '/api/v1/todos')).json()).data;
      assert.ok(listed.some((item: any) => item.id === createdId && item.isCompleted));
    } finally {
      if (createdId !== undefined) {
        const deleted = await fetch(`${base}/api/v1/todos/${createdId}`, { method: 'DELETE' });
        assert.equal(deleted.status, 204);
      }
    }
    const after = (await (await fetch(base + '/api/v1/todos')).json()).data;
    assert.deepEqual(after, before);
    console.log(JSON.stringify({ test: 'disabled app + existing HTTP/assets/DB/TODO CRUD', passed: true,
      existingTodosUnchanged: true, temporaryTodoRemoved: true }));
  });
  await withApp(true, async (base) => {
    const history = await fetch(base + '/api/ai/history');
    assert.equal(history.status, 200);
    assert.equal(history.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await history.json(), { success: true, items: [] });
    const ask = await fetch(base + '/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"prompt":"合成質問"}' });
    assert.equal(ask.status, 503);
    assert.equal((await ask.json()).error.code, 'AI_NOT_CONFIGURED');
    console.log(JSON.stringify({ test: 'enabled app reads real empty DB; ask remains unavailable', passed: true }));
  });
}

main().catch(() => {
  console.error('Application integration check failed (response bodies and raw errors omitted).');
  process.exitCode = 1;
});
