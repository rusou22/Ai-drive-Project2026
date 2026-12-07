// 本人がキーを入力する一度だけの設定画面。キーを応答・ログへ出さない。
const express = require('express');
const { randomUUID } = require('node:crypto');
const { writeFile, access } = require('node:fs/promises');
const path = require('node:path');
const target = path.resolve(__dirname, '..', '.env.local');
const nonce = randomUUID();
const origin = 'http://127.0.0.1:3108';
let completed = false;
const app = express();
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'`);
  next();
});
app.get('/', (_req, res) => {
  if (completed) return res.send('<!doctype html><meta charset="utf-8"><h1>設定を保存しました</h1><p>キーは表示しません。「キー設定完了」と返信してください。</p>');
  res.type('html').send(`<!doctype html><html lang="ja"><meta charset="utf-8"><title>Gemini ローカル設定</title>
  <style nonce="${nonce}">body{font-family:system-ui,sans-serif;max-width:640px;margin:60px auto;padding:24px;line-height:1.8}input{width:95%;padding:12px;font-size:16px}button{margin-top:18px;padding:12px 24px}small{display:block}</style>
  <h1>Gemini APIキーのローカル設定</h1><p>AI Studioの無料枠プロジェクトにあるキーを、ご本人がここへ貼り付けてください。</p>
  <p>保存先：AI_Question/.env.local<br>モデル：gemini-3.5-flash-lite</p>
  <form id="setup"><label for="key">APIキー</label><input id="key" type="password" autocomplete="off" required maxlength="4096"><small>このPCにだけ保存します。チャット、GitHub、Vercelへは送りません。</small><button>このPCに保存</button></form>
  <small>設定画面 v2：ドット等を含むキーにも対応</small>
  <p id="status" role="status"></p>
  <script nonce="${nonce}">const form=document.getElementById('setup');form.addEventListener('submit',async(event)=>{event.preventDefault();const key=document.getElementById('key');const button=form.querySelector('button');button.disabled=true;try{const res=await fetch('/save',{method:'POST',headers:{'Content-Type':'application/json','X-Setup-Token':'${nonce}'},body:JSON.stringify({key:key.value})});key.value='';const result=await res.json();document.getElementById('status').textContent=result.message;if(res.ok){form.remove();document.title='Gemini キー設定完了';}else{button.disabled=false;}}catch{key.value='';button.disabled=false;document.getElementById('status').textContent='保存を確認できませんでした。';}});</script></html>`);
});
app.post('/save', (req, res, next) => {
  if (req.get('Origin') !== origin || req.get('X-Setup-Token') !== nonce || completed) {
    return res.status(403).json({ message: 'この画面から操作してください。' });
  }
  next();
}, express.json({ limit: 8192 }), async (req, res) => {
  const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
  // 形式の有効性はGoogleとの疎通で確認する。保存時は改行や環境設定の注入を防ぐ。
  if (!/^[A-Za-z0-9._~+\/=:~-]{20,4096}$/.test(key)) return res.status(400).json({ message: '保存できませんでした。空白・改行・引用符などが混ざっていないか確認してください。キーの値を送る必要はありません。' });
  try {
    await writeFile(target, `GEMINI_API_KEY=${key}\nGEMINI_MODEL=gemini-3.5-flash-lite\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    completed = true;
    res.json({ message: '設定を保存しました。「キー設定完了」と返信してください。' });
    console.log('LOCAL_GEMINI_CONFIGURATION_SAVED');
  } catch {
    res.status(409).json({ message: '保存できませんでした。既存の設定は上書きしていません。' });
  }
});
app.use((_error, _req, res, _next) => res.status(400).json({ message: '入力を確認してください。' }));
access(target).then(() => {
  console.error('Local Gemini settings already exist; not overwriting.');
  process.exitCode = 1;
}, () => {
  const server = app.listen(3108, '127.0.0.1', () => console.log(`LOCAL_GEMINI_SETUP_READY ${origin}`));
  server.on('error', () => { console.error('Local setup could not start.'); process.exitCode = 1; });
});
