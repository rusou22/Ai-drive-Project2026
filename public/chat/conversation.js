const el=id=>document.getElementById(id);
const notice=text=>{el('notice').textContent=text;};
let current=null;
function closeConversation(){
  if(current){current.removeAllListeners();current.disconnect();current=null;}
  el('post').querySelector('button').disabled=true;
  el('messages').replaceChildren();
}
function openConversation(namespace,auth,ended){
  closeConversation();
  const socket=io(namespace,{auth,transports:['websocket'],forceNew:true});
  current=socket;
  const button=el('post').querySelector('button'),input=el('post').querySelector('textarea');
  let ready=false;
  function show(rows,reset){
    if(reset)el('messages').replaceChildren();
    for(const row of rows){
      if([...el('messages').children].some(n=>n.dataset.id===row.id))continue;
      const li=document.createElement('li');li.dataset.id=row.id;li.textContent=[new Date(row.created_at).toLocaleTimeString('ja-JP'),row.author,row.body].filter(Boolean).join('　');el('messages').append(li);
      if(el('messages').children.length>20)el('messages').firstChild.remove();
    }
  }
  socket.on('history',rows=>{show(rows,true);ready=true;button.disabled=false;notice('接続しました。');});
  socket.on('messages',rows=>show(rows,false));
  socket.on('disconnect',()=>{ready=false;button.disabled=true;notice('切断中です。');});
  socket.on('connect_error',e=>notice(e.message==='満席です。'?'満席です。時間をおいて再読み込みしてください。':'接続できません。チャットの利用設定を確認してください。'));
  socket.on('fault',e=>{if(e.ended)ended();notice(e.message);});
  el('post').onsubmit=async e=>{
    e.preventDefault();if(!ready||button.disabled||!socket.connected||!input.value.trim())return;
    const value=input.value;button.disabled=true;
    try{const result=await socket.timeout(10000).emitWithAck('post',namespace==='/global'?{author:el('author').value,body:value}:value);if(current!==socket)return;
      if(result.ok){if(input.value===value)input.value='';notice('送信しました。');}else notice(result.error);
    }catch{if(current===socket)notice('送信結果を確認できませんでした。');}
    finally{if(current===socket)button.disabled=!ready;}
  };
}
