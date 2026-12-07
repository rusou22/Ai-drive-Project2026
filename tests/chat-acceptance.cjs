// npm run build 後に実行。使い捨てスキーマだけで同時操作を検証する。
require('dotenv/config');
const {Client}=require('pg');
const {io}=require('socket.io-client');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const schema='chat_test_'+randomUUID().replaceAll('-','');
const admin=new Client({connectionString:process.env.DATABASE_URL});
const children=[],sockets=[];
const url=new URL(process.env.DATABASE_URL);
url.hostname=url.hostname.replace('-pooler.','.');
url.searchParams.set('options','-c search_path='+schema);
const ports=[3187,3188], base=i=>'http://127.0.0.1:'+ports[i];
const pass=randomUUID();
async function http(i,route,data){
 const r=await fetch(base(i)+'/api/chat/'+route,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
 return {status:r.status,data:r.status===204?null:await r.json()};
}
function connect(i,room,token){
 const s=io(base(i)+room,{auth:{token},transports:['websocket'],reconnection:false,forceNew:true});
 sockets.push(s);return s;
}
function event(s,e){return once(s,e,{signal:AbortSignal.timeout(12000)}).then(x=>x[0]);}
const create=(i,name,minutes=60)=>http(i,'rooms',{name,password:pass,minutes});
const join=(i,id,password=pass)=>http(i,'join',{id,password});
async function main(){
 await admin.connect();
 await admin.query('CREATE SCHEMA '+schema);
 try{
 await admin.query('SET search_path TO '+schema);
 await admin.query(readFileSync('sql/chat/040_chat.sql','utf8'));
 for(const port of ports){
 const child=spawn(process.execPath,['dist/index.js'],{env:{...process.env,PORT:String(port),DATABASE_URL:url.href,AI_DEMO_ENABLED:'false'},stdio:['ignore','pipe','ignore'],windowsHide:true});
 children.push(child);await once(child.stdout,'data',{signal:AbortSignal.timeout(10000)});
 }
 for(const path of ['/chat','/chat/v2/','/','/todo','/ai/','/missing-test']){
 assert.equal((await fetch(base(0)+path)).status,path.includes('missing')?404:200);
 }
 const global=connect(0,'/global');assert.deepEqual(await event(global,'history'),[]);
 const fresh=event(global,'messages');assert((await global.timeout(5000).emitWithAck('post',{author:'試験',body:'global'})).ok);assert.equal((await fresh)[0].body,'global');global.disconnect();
 const g2=connect(1,'/global');assert.equal((await event(g2,'history'))[0].body,'global');g2.disconnect();await wait(700);
 const globalSeats=[];for(let i=0;i<5;i++){const socket=connect(i%2,'/global');await event(socket,'history');globalSeats.push(socket);}
 const sixth=connect(1,'/global');assert.equal((await event(sixth,'connect_error')).message,'満席です。');for(const seat of globalSeats)seat.disconnect();
 console.log('PASS 008 V1 history and existing routes');
 for(const minutes of [undefined,0,61,1.5])assert.equal((await create(0,'x',minutes===undefined?null:minutes)).status,400);
 assert.equal((await create(0,' ')).status,400);
 assert.equal((await http(0,'rooms',{name:'x',password:' ',minutes:1})).status,400);
 const ids=[];for(let i=0;i<4;i++){let r=await create(0,'room'+i,i===0?1:60);assert.equal(r.status,201);ids.push(r.data.id);}
 const race=await Promise.all([create(0,'A'),create(1,'B')]);assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
 const listing=await http(1,'rooms');assert.equal(listing.data.length,5);assert(!JSON.stringify(listing).includes(pass));
 const room=ids[1];assert.equal((await join(0,room,'wrong')).status,403);assert.equal((await join(0,room,' ')).status,400);
 const no=connect(0,'/rooms','invalid');assert((await event(no,'fault')).ended);
 const seats=[];for(let i=0;i<4;i++)seats.push((await join(0,room)).data.token);
 assert.deepEqual((await Promise.all([join(0,room),join(1,room)])).map(r=>r.status).sort(),[200,409]);
 const other=(await join(1,ids[2])).data.token;
 console.log('PASS 001-004 shared room/seat limits and admission');
 const a=connect(0,'/rooms',seats[0]);await event(a,'history');
 const b=connect(1,'/rooms',seats[1]);await event(b,'history');
 const c=connect(1,'/rooms',other);await event(c,'history');
 const seen=[[],[],[]];[a,b,c].forEach((s,i)=>s.on('messages',rows=>seen[i].push(...rows.map(x=>x.body))));
 for(let i=0;i<22;i++)assert((await a.timeout(8000).emitWithAck('post','m'+i)).ok);
 await wait(2600);assert.deepEqual(seen[0],seen[1]);assert.equal(seen[0].length,22);assert.deepEqual(seen[2],[]);
 b.disconnect();assert.equal((await join(1,room)).status,409);
 assert((await a.timeout(8000).emitWithAck('post','offline')).ok);
 const resumed=connect(0,'/rooms',seats[1]);const rows=await event(resumed,'history');assert.equal(rows.length,20);assert.equal(rows[0].body,'m3');assert.equal(rows.at(-1).body,'offline');
 assert.equal((await http(1,'leave',{token:seats[1]})).status,204);assert.equal((await join(0,room)).status,200);
 await admin.query("UPDATE chat_rooms SET expires_at=clock_timestamp() WHERE id=ANY($1::uuid[])",[[ids[0],room]]);
 assert.equal((await http(1,'rooms')).data.length,3);
 const expired=connect(1,'/rooms',seats[0]);assert((await event(expired,'fault')).ended);
 assert.equal((await join(0,room)).status,403);assert.equal((await create(1,'replacement')).status,201);
 console.log('PASS 005-007 scoped messages, reconnect, expiry, two independent Node processes');
 }finally{for(const s of sockets)s.disconnect();for(const c of children)c.kill();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();}
}
main().catch(e=>{console.error('Chat verification failed:',e.name,e.code??'',e.stack?.split('\n').find(l=>l.includes('chat-acceptance.cjs:'))?.trim());process.exitCode=1;});
