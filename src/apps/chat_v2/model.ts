import { chatPool as pool } from '../chat/chatPool';
import type { PoolClient } from 'pg';
import { randomUUID, randomBytes, createHash } from 'node:crypto';

export class ChatError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const denied = () => new ChatError(403, '入室情報または開催時間を確認してください。');
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
async function transaction<T>(fn: (c: PoolClient) => Promise<T>) {
  const c = await pool.connect();
  let complete = false;
  try {
    await c.query('BEGIN');
    await c.query("SET LOCAL statement_timeout = '8s'");
    const value = await fn(c);
    await c.query('COMMIT');
    complete = true;
    return value;
  } finally { c.release(!complete); }
}
export async function rooms() {
  return (await pool.query('SELECT r.id, r.name, r.expires_at, (SELECT count(*)::int FROM chat_seats s WHERE s.room_id=r.id) AS seats FROM chat_rooms r WHERE expires_at>clock_timestamp() ORDER BY expires_at,id')).rows;
}
export function createRoom(name: string, verifier: string, minutes: number) {
  return transaction(async c => {
    await c.query('SELECT pg_advisory_xact_lock(20261202,1)');
    await c.query('DELETE FROM chat_rooms WHERE expires_at<=clock_timestamp()');
    if ((await c.query('SELECT count(*)::int AS n FROM chat_rooms')).rows[0].n >= 5) throw new ChatError(409,'開催中は最大5部屋です。');
    const id=randomUUID();
    await c.query("INSERT INTO chat_rooms VALUES ($1,$2,$3,clock_timestamp()+$4::int*interval '1 minute')",[id,name,verifier,minutes]);
    return {id};
  });
}
export async function verifier(id: string) {
  return (await pool.query('SELECT verifier FROM chat_rooms WHERE id=$1 AND expires_at>clock_timestamp()',[id])).rows[0]?.verifier;
}
export function reserve(id: string) {
  return transaction(async c=>{
    if (!(await c.query('SELECT id FROM chat_rooms WHERE id=$1 AND expires_at>clock_timestamp() FOR UPDATE',[id])).rowCount) throw denied();
    if ((await c.query('SELECT count(*)::int AS n FROM chat_seats WHERE room_id=$1',[id])).rows[0].n>=5) throw new ChatError(409,'満席です。');
    const token=randomBytes(32).toString('hex');
    await c.query('INSERT INTO chat_seats VALUES ($1,$2)',[hash(token),id]);
    return {token};
  });
}
export async function leave(token:string) {await pool.query('DELETE FROM chat_seats WHERE token_hash=$1',[hash(token)]);}
type Access = {token:string} | {globalOwner:string};
async function resolveRoom(c:PoolClient,access:Access,write:boolean) {
  if ('globalOwner' in access) {
    const live=await c.query("UPDATE chat_global_seats SET until_at=clock_timestamp()+interval '45 seconds' WHERE owner=$1 AND until_at>clock_timestamp()", [access.globalOwner]);
    if(!live.rowCount)throw denied();
    if(write) await c.query('SELECT pg_advisory_xact_lock(20261202,2)');
    return null;
  }
  const lock=write?'FOR UPDATE OF r FOR SHARE OF s':'FOR SHARE OF r,s';
  const row=await c.query('SELECT r.id FROM chat_seats s JOIN chat_rooms r ON r.id=s.room_id WHERE s.token_hash=$1 AND r.expires_at>clock_timestamp() '+lock,[hash(access.token)]);
  if (!row.rowCount) throw denied();
  return row.rows[0].id as string;
}
export function history(access:Access,after?:string) {
  return transaction(async c=>{
    const id=await resolveRoom(c,access,false);
    const cols='SELECT id::text AS id,body,author,created_at FROM chat_messages WHERE room_id IS NOT DISTINCT FROM $1::uuid';
    if(after!==undefined) return (await c.query(cols+' AND chat_messages.id>$2 ORDER BY chat_messages.id LIMIT 100',[id,after])).rows;
    return (await c.query(cols+' ORDER BY chat_messages.id DESC LIMIT 20',[id])).rows.reverse();
  });
}
export function post(access:Access,body:string,author?:string) {
  return transaction(async c=>{
    const id=await resolveRoom(c,access,true);
    await c.query('INSERT INTO chat_messages(room_id,body,author) VALUES ($1,$2,$3)',[id,body,author??null]);
  });
}
