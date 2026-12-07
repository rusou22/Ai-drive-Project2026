const el=id=>document.getElementById(id),topics=el('topics');
const root='/api/ai/v2/conversations';
async function request(url,data){
  const r=await fetch(url,{signal:AbortSignal.timeout(45000),...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
  if(!r.ok)throw Error(r.status===503?'現在AI機能は停止中です。':'処理結果を確認できません。会話を読み直してください。');
  return r.json();
}
function append(turn){
  const li=document.createElement('li');li.textContent=turn.prompt+'\n'+turn.response;li.style.whiteSpace='pre-wrap';
  el('turns').append(li);if(el('turns').children.length>20)el('turns').firstChild.remove();
}
async function history(){
  el('turns').replaceChildren();if(!topics.value)return;
  sessionStorage.setItem('ai-conversation',topics.value);
  for(const turn of (await request(root+'/'+topics.value+'/turns')).items)append(turn);
}
let busy=false;
async function run(action){
  if(busy)return;busy=true;const controls=document.querySelectorAll('button,input,select,textarea');
  controls.forEach(c=>c.disabled=true);el('status').textContent='処理中です。';
  try{await action();el('status').textContent='';}catch(e){el('status').textContent=e.message;}
  finally{busy=false;controls.forEach(c=>c.disabled=false);el('ask').querySelector('button').disabled=!topics.value;}
}
topics.onchange=()=>run(history);
el('create').onsubmit=e=>{e.preventDefault();const input=el('create').elements.title;run(async()=>{const {item}=await request(root,{title:input.value});topics.add(new Option(item.title,item.id),0);topics.value=item.id;input.value='';await history();});};
el('ask').onsubmit=e=>{e.preventDefault();const input=el('ask').elements.prompt;run(async()=>{const {item}=await request(root+'/'+topics.value+'/turns',{prompt:input.value});append(item);input.value='';});};
run(async()=>{const {items}=await request(root);for(const t of items)topics.add(new Option(t.title,t.id));const last=sessionStorage.getItem('ai-conversation');if(items.some(t=>String(t.id)===last))topics.value=last;await history();});
