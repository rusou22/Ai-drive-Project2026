import express,{Express} from 'express';
import {Server as HttpServer} from 'node:http';
import {Server} from 'socket.io';
import {acquireGlobalSeat,releaseGlobalSeat} from '../chat/globalSeats';
import * as db from './model';
import * as service from './service';
const enabled=()=>!process.env.VERCEL || process.env.VERCEL_ENV==='preview' || process.env.CHAT_DEMO_ENABLED==='true';
const errorText=(e:unknown)=>e instanceof db.ChatError?e.message:'通信または保存の結果を確認できませんでした。';
export function attachChat(app:Express,server:HttpServer) {
  const router=express.Router();
  router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(!enabled())return void res.status(503).json({error:'チャットは停止中です。'});next();});
  router.use(express.json({limit:'8kb'}));
  router.get('/rooms',async (_req,res)=>{res.json(await db.rooms());});
  router.post('/rooms',async(req,res)=>{res.status(201).json(await service.create(req.body));});
  const attempts=new Map<string,number>();
  const reset=setInterval(()=>attempts.clear(),60000);reset.unref();
  router.post('/join',async(req,res)=>{
    const source=req.ip??'unknown',n=(attempts.get(source)??0)+1;attempts.set(source,n);
    if(n>30)throw new db.ChatError(429,'少し待って再度お試しください。');
    res.json(await service.join(req.body));
  });
  router.post('/leave',async(req,res)=>{await db.leave(service.field(req.body?.token,64));res.sendStatus(204);});
  router.use(((err,req,res,next)=>{res.status(err instanceof db.ChatError?err.status:500).json({error:errorText(err)});}) as express.ErrorRequestHandler);
  app.use('/api/chat',router);
  const io=new Server(server,{transports:['websocket'],maxHttpBufferSize:8192});
  for(const name of ['/global','/rooms']){
    const ns=io.of(name);
    ns.use(async(s,next)=>{
      if(!enabled())return next(new Error('チャットは停止中です。'));
      try{
        if(name==='/global' && !(await acquireGlobalSeat(s.id)))return next(new Error('満席です。'));
        next();
      }catch{next(new Error('チャットを利用できません。'));}
    });
    ns.on('connection',s=>{
      const access=name==='/global'?{globalOwner:s.id}:{token:typeof s.handshake.auth.token==='string'?s.handshake.auth.token:''};
      let cursor:string|undefined;
      let timer:NodeJS.Timeout;
      async function sync(){
        try{
          const initial=cursor===undefined;
          const rows=await db.history(access,cursor);
          if(!s.connected)return;
          if(initial||rows.length)s.emit(initial?'history':'messages',rows);
          cursor=rows.at(-1)?.id??cursor??'0';
          timer=setTimeout(sync,1200);
        }catch(e){if(s.connected){s.emit('fault',{ended:e instanceof db.ChatError,message:errorText(e)});s.disconnect(true);}}
      }
      s.on('disconnect',()=>{clearTimeout(timer);if(name==='/global')void releaseGlobalSeat(s.id).catch(()=>{});});
      s.on('post',async(value,ack)=>{
        if(typeof ack!=='function')return;
        try{const global=name==='/global';await db.post(access,service.field(global?value?.body:value,1000),global?service.field(value?.author,40):undefined);ack({ok:true});}
        catch(e){ack({error:errorText(e)});}
      });
      void sync();
    });
  }
}
