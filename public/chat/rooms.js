const key='chat-room-seat';
let token=sessionStorage.getItem(key);
async function api(path,data){
  const res=await fetch('/api/chat/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
  if(res.status===204)return;
  const result=await res.json();if(!res.ok)throw Error(result.error);return result;
}
async function list(){
  try{const rooms=await api('rooms');const select=el('join').elements.id,selected=select.value;
    select.replaceChildren(...rooms.map(r=>new Option(r.name+' ('+r.seats+'/5) · '+new Date(r.expires_at).toLocaleTimeString('ja-JP'),r.id)));
    if(rooms.some(r=>r.id===selected))select.value=selected;
    if(!rooms.length)select.add(new Option('開催中の部屋はありません',''));
  }catch(e){notice(e.message);}
}
function state(){
  el('lobby').hidden=!!token;el('talk').hidden=!token;el('leave').hidden=!token;
  if(token)openConversation('/rooms',{token},clearSeat);else{closeConversation();void list();}
}
function clearSeat(){sessionStorage.removeItem(key);token=null;state();}
for(const action of ['join','create']){
  const form=el(action);form.onsubmit=async e=>{
    e.preventDefault();const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;
    try{const data=Object.fromEntries(new FormData(form));if(action==='create')data.minutes=Number(data.minutes);
      const result=await api(action==='create'?'rooms':'join',data);form.elements.password.value='';
      if(action==='join'){token=result.token;sessionStorage.setItem(key,token);state();}
      else{await list();form.reset();notice('作成しました。合言葉を入力して入室できます。');}
    }catch(err){notice(err.message);}finally{button.disabled=false;}
  };
}
el('leave').onclick=async()=>{try{await api('leave',{token});clearSeat();notice('退出しました。');}catch(e){notice(e.message);}};
state();setInterval(()=>{if(!token&&!document.hidden)void list();},5000);
