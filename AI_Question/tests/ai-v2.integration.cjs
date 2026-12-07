require('dotenv/config');
const {Client}=require('pg'),{randomUUID}=require('node:crypto'),{readFileSync}=require('node:fs');
const {once}=require('node:events'),assert=require('node:assert/strict');
const express=require('express');
const schema='ai_test_'+randomUUID().replaceAll('-',''),url=new URL(process.env.DATABASE_URL);
const admin=new Client({connectionString:url.href});url.hostname=url.hostname.replace('-pooler.','.');
url.searchParams.set('options','-c search_path='+schema);process.env.DATABASE_URL=url.href;
process.env.AI_DEMO_ENABLED='true';
const {conversationRouter}=require('../../dist/AI_Question/src/apps/ai/v2/conversations');
const {createGeminiAnswer}=require('../../dist/AI_Question/src/apps/ai/aiService');
const {pool}=require('../../dist/db');
async function main(){
 await admin.connect();await admin.query('CREATE SCHEMA '+schema);let server;
 try{await admin.query('SET search_path TO '+schema);await admin.query(readFileSync('AI_Question/sql/ai/040_create_ai_conversations.sql','utf8'));
 let sent;
 const generate=createGeminiAnswer({getConfig:()=>({apiKey:'synthetic-test',model:'gemini-3.5-flash-lite'}),fetch:async(_url,init)=>{
 sent=JSON.parse(init.body).contents;
 return Response.json({candidates:[{content:{role:'model',parts:[{text:'合成回答'}]},finishReason:'STOP'}]});
 }});
 const app=express();app.use('/api/ai/v2',conversationRouter(generate));server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port+'/api/ai/v2/conversations';
 async function call(suffix='',data){const r=await fetch(root+suffix,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});return [r.status,await r.json()];}
 assert.equal((await call('',{title:'x'.repeat(51)}))[0],400);
 const [,a]=await call('',{title:'練習A'}),[,b]=await call('',{title:'練習B'});
 const turns='/'+a.item.id+'/turns',other='/'+b.item.id+'/turns';
 for(let i=0;i<22;i++)assert.equal((await call(turns,{prompt:'質問'+i}))[0],201);
 assert.equal(sent.length,11);assert.equal(sent[0].parts[0].text,'質問16');assert.equal(sent.at(-1).parts[0].text,'質問21');
 assert.deepEqual(sent.map(x=>x.role),['user','model','user','model','user','model','user','model','user','model','user']);
 const list=(await call(turns))[1].items;assert.equal(list.length,20);assert.equal(list[0].prompt,'質問2');assert.equal(list.at(-1).prompt,'質問21');
 assert.deepEqual((await call(other))[1].items,[]);await call(other,{prompt:'別会話'});assert.equal(sent.length,1);
 assert.equal((await call('/999999/turns',{prompt:'確認'}))[0],404);assert.equal((await call('/abc/turns'))[0],400);
 process.env.VERCEL='1';assert.equal((await call())[0],503);assert.equal((await call(turns,{prompt:'確認'}))[0],503);
 console.log('PASS AI V2: 201, scoped context 5 pairs, reload 20 turns, isolation, validation, cloud gate');
 }finally{server?.close();await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();}
}
main().catch(e=>{console.error('AI V2 check failed',e.name,e.code??'');process.exitCode=1;});
