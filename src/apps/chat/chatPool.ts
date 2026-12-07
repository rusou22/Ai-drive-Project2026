import {Pool} from 'pg';
import {pool} from '../../../db';

// Previewのチャットだけを専用スキーマへ向ける。TOP・TODOの接続先は変えない。
function previewPool(){
  const url=new URL(process.env.DATABASE_URL!);
  url.hostname=url.hostname.replace('-pooler.','.');
  url.searchParams.set('options','-c search_path=chat_preview');
  return new Pool({connectionString:url.href,max:2,connectionTimeoutMillis:10000,idleTimeoutMillis:30000});
}
export const chatPool=process.env.VERCEL_ENV==='preview'?previewPool():pool;
