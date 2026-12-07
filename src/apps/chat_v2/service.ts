import { randomBytes,scrypt,timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import * as db from './model';
const derive=promisify(scrypt);
export function field(value:unknown,max:number) {
  if(typeof value!=='string'||!value.trim()||Array.from(value).length>max||value.includes('\0')) throw new db.ChatError(400,'入力内容を確認してください。');
  return value.trim();
}
export async function create(data:any) {
  const name=field(data?.name,60), pass=field(data?.password,128), minutes=data?.minutes;
  if(!Number.isInteger(minutes)||minutes<1||minutes>60) throw new db.ChatError(400,'開催時間は1〜60分の整数です。');
  const salt=randomBytes(16).toString('hex');
  return db.createRoom(name,salt+':'+((await derive(pass,salt,32)) as Buffer).toString('hex'),minutes);
}
export async function join(data:any) {
  const pass=field(data?.password,128);
  if(typeof data?.id!=='string'||!/^\w{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(data.id)) throw db.denied();
  const stored=await db.verifier(data.id);
  if(!stored) throw db.denied();
  const [salt,digest]=stored.split(':');
  if(!timingSafeEqual(await derive(pass,salt,32) as Buffer,Buffer.from(digest,'hex'))) throw db.denied();
  return db.reserve(data.id);
}
