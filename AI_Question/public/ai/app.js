'use strict';
const byId = id => document.getElementById(id);
const promptField = byId('prompt');
const statusLine = byId('status');
const historyStatus = byId('historyStatus');
let items = [];
let busy = false;
let historyLoaded = false;

function setBusy(value) {
  busy = value;
  promptField.disabled = value;
  byId('send').disabled = value;
}
function updateCount() {
  byId('count').textContent = Array.from(promptField.value.trim()).length + ' / 2,000文字';
}
function validItem(item) {
  return item && Number.isSafeInteger(item.id) && item.id > 0 &&
    typeof item.prompt === 'string' && item.prompt.trim() &&
    typeof item.response === 'string' && item.response.trim() &&
    typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt));
}
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function renderHistory() {
  const rows = items.map(item => {
    const row = document.createElement('li');
    const time = element('time', new Date(item.createdAt).toLocaleString('ja-JP'));
    time.dateTime = item.createdAt;
    row.append(time, element('h3', item.prompt), element('p', item.response));
    return row;
  });
  byId('history').replaceChildren(...rows);
  if (historyLoaded) historyStatus.textContent = items.length ? '' : '履歴がありません。';
}
async function request(path, options, expected) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch('/api/ai/' + path, { ...options, signal: controller.signal, cache: 'no-store' });
    const body = await res.json();
    if (!res.ok || res.status !== expected || body?.success !== true) {
      throw new Error(body?.error?.code || 'UNEXPECTED');
    }
    return body;
  } finally { clearTimeout(timer); }
}
async function loadHistory() {
  setBusy(true);
  try {
    const body = await request('history', {}, 200);
    if (!Array.isArray(body.items) || body.items.length > 20 || !body.items.every(validItem)) throw new Error('UNEXPECTED');
    items = body.items;
    historyLoaded = true;
    renderHistory();
  } catch (error) {
    historyStatus.textContent = error.message === 'DEMO_DISABLED' ? '現在AI機能は停止中です。' : '履歴を取得できませんでした。';
  } finally { setBusy(false); }
}
promptField.addEventListener('input', updateCount);
byId('form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const prompt = promptField.value.trim();
  if (!prompt || Array.from(prompt).length > 2000) {
    statusLine.textContent = '質問は1〜2,000文字で入力してください。';
    promptField.focus();
    return;
  }
  setBusy(true);
  statusLine.textContent = '回答を取得して保存しています。';
  try {
    const body = await request('ask', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }) }, 201);
    if (!validItem(body.item) || body.item.prompt !== prompt) throw new Error('UNEXPECTED');
    items = [body.item, ...items.filter(item => item.id !== body.item.id)].slice(0, 20);
    renderHistory();
    byId('answer').textContent = body.item.response;
    statusLine.textContent = '回答を保存しました。';
    promptField.value = '';
    updateCount();
  } catch (error) {
    const messages = new Map([
      ['DEMO_DISABLED', '現在AI機能は停止中です。'],
      ['INVALID_PROMPT', '質問の内容を確認してください。'],
      ['AI_NOT_CONFIGURED', '現在AI機能を利用できません。'],
      ['AI_FAILED', 'AIの回答を取得できませんでした。'],
      ['AI_TIMEOUT', 'AIの応答が時間内に完了しませんでした。'],
      ['AI_EMPTY_RESPONSE', 'AIから回答が返りませんでした。']
    ]);
    statusLine.textContent = messages.get(error.message) || '保存結果を確認できませんでした。質問を控えてから、ページを再読み込みして履歴を確認してください。';
  } finally {
    setBusy(false);
    promptField.focus();
  }
});
loadHistory();
