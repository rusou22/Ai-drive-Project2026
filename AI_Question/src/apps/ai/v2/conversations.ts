import express from 'express';
import { pool } from '../../../../../db';
import { AiError } from '../aiError';
import { validatedPrompt } from '../aiController';
import { aiErrorHandler, demoGate, requestContext, requireJson } from '../aiMiddleware';
import { createGeminiAnswer } from '../aiService';

export function conversationRouter(generate = createGeminiAnswer()) {
  const router=express.Router();
  router.use(requestContext,demoGate(()=>process.env.AI_DEMO_ENABLED==='true' && !process.env.VERCEL && process.env.NODE_ENV!=='production'));
  const json=[requireJson,express.json({limit:16384,inflate:false})];
  router.get('/conversations',async (_req,res)=>{
    const result=await pool.query('SELECT id,title,created_at AS "createdAt" FROM ai_conversations ORDER BY id DESC');
    res.json({success:true,items:result.rows});
  });
  router.post('/conversations',...json,async(req,res)=>{
    const title=validatedPrompt({prompt:req.body?.title});
    if(Array.from(title).length>50)throw new AiError('INVALID_TITLE');
    const result=await pool.query('INSERT INTO ai_conversations(title) VALUES ($1) RETURNING id,title,created_at AS "createdAt"',[title]);
    res.status(201).json({success:true,item:result.rows[0]});
  });
  const path='/conversations/:id/turns';
  async function read(id:string,limit:number){
    if(!/^[1-9]\d{0,9}$/.test(id)||Number(id)>2147483647)throw new AiError('INVALID_ID');
    if(!(await pool.query('SELECT id FROM ai_conversations WHERE id=$1',[id])).rowCount)throw new AiError('NOT_FOUND');
    const rows=await pool.query('SELECT id,prompt,response_text AS response,created_at AS "createdAt" FROM ai_conversation_turns WHERE conversation_id=$1 ORDER BY id DESC LIMIT $2',[id,limit]);
    return rows.rows.reverse();
  }
  router.get(path,async(req,res)=>{res.json({success:true,items:await read(req.params.id,20)});});
  router.post(path,...json,async(req,res)=>{
    const prompt=validatedPrompt(req.body);
    const id=req.params.id as string;
    const response=await generate(prompt,await read(id,5));
    if(!response?.trim())throw new AiError('AI_EMPTY_RESPONSE','ai');
    const result=await pool.query('INSERT INTO ai_conversation_turns(conversation_id,prompt,response_text) VALUES ($1,$2,$3) RETURNING id,prompt,response_text AS response,created_at AS "createdAt"',[id,prompt,response]);
    res.status(201).json({success:true,item:result.rows[0]});
  });
  router.use(aiErrorHandler(entry=>console.error('AI V2',entry)));
  return router;
}
