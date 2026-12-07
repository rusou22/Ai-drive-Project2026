import express, { Request, Response } from 'express';
import path from 'path';
import { createServer } from 'node:http';
import { attachChat } from './src/apps/chat_v2/server';
import { pool, logDatabaseError } from './db';
import { todoRouter } from './src/apps/todo/todoRouter';
import { createAiRouter } from './AI_Question/src/apps/ai/aiRouter';
import { createHistoryReader, createHistoryWriter } from './AI_Question/src/apps/ai/aiModel';
import { createGeminiAnswer } from './AI_Question/src/apps/ai/aiService';
import { conversationRouter } from './AI_Question/src/apps/ai/v2/conversations';
import { loadAiLocalEnvironment } from './AI_Question/src/apps/ai/aiConfig';

loadAiLocalEnvironment();
const app = express();
const server = createServer(app);
attachChat(app, server);
const port: number = Number(process.env.PORT) || 3000;

app.use('/api/ai/v2', conversationRouter());
app.use('/api/ai', createAiRouter({
  listHistory: createHistoryReader(() => pool.connect()),
  saveHistory: createHistoryWriter(() => pool.connect()),
  generateAnswer: createGeminiAnswer(),
}));
app.use(express.urlencoded({ extended: true }));
app.use('/ai', express.static(path.join(process.cwd(), 'AI_Question/public/ai')));
app.get('/chat', (_req,res)=>res.render('chat/index'));
app.use('/chat', express.static(path.join(process.cwd(), 'public/chat')));
app.use(express.static(path.join(process.cwd(), 'public'), { redirect: false }));
app.set('view engine', 'ejs');
app.set('views', path.join(process.cwd(), 'views'));
app.get('/todo', (_req, res) => { res.render('todo/index'); });
app.use('/api/v1/todos', todoRouter);

app.get('/', (_req: Request, res: Response): void => {
  res.render('index');
});

app.get('/api/db-check', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<{ connection_test: number }>(
      'SELECT 1 AS connection_test'
    );
    if (result.rows[0]?.connection_test !== 1) {
      res.status(503).json({ status: 'error', database: 'unavailable' });
      return;
    }
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    logDatabaseError('DB接続確認に失敗しました', error);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

type Product = { id: number; name: string; price: number };

app.get('/db-sample', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<Product>(
      'SELECT id, name, price FROM products ORDER BY id'
    );
    res.render('db-sample', { products: result.rows });
  } catch (error) {
    logDatabaseError('商品一覧の取得に失敗しました', error);
    res.status(503).send('商品一覧を表示できません');
  }
});

export default server;

if (!process.env.VERCEL) server.listen(port, (): void => {
  console.log(`Server started: http://localhost:${port}`);
});
