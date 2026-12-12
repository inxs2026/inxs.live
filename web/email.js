(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const esc = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let accounts = [], account = '', folder = 'INBOX', selected = null, items = [], next = '', page = '', pages = [], search = '', generation = 0, reading = 0, configured = false, sending = false, requestId = '', replyId = '';
 const names = {INBOX:'Inbox', STARRED:'Starred', SENT:'Sent', DRAFT:'Drafts', TRASH:'Trash'};
 function status(message, error=false) { $('email-status').textContent=message; $('email-status').classList.toggle('error',error); }
 async function api(action, data, params) {
  const url='/api/mail/'+action+(params?'?'+new URLSearchParams(params):'');
  const response=await fetch(url,{cache:'no-store',credentials:'same-origin',...(data!==undefined?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
  if(response.status===401){location.assign('/login?next=%2Femail');throw new Error('Please sign in again.');}
  const result=await response.json();if(!response.ok)throw new Error(result.error||'Email is temporarily unavailable.');return result;
 }
 function date(value,full=false){const d=new Date(value);return Number.isNaN(d.valueOf())?'':new Intl.DateTimeFormat('en-CA',{...(full?{dateStyle:'medium',timeStyle:'short'}:{month:'short',day:'numeric'}),timeZone:'America/Toronto'}).format(d);}
 async function init() {
  let connectionError='';
  try {
   const query=new URLSearchParams(location.search);
   if(location.pathname==='/email/oauth/callback'){
    const data={state:query.get('state')||'',code:query.get('code')||'',error:query.get('error')||''};
    history.replaceState(null,'','/email');status('Completing your Google connection…');
    try{const result=await api('callback',data);account=result.connected;status('Connected '+account+'.');}catch(error){connectionError=error.message;status(connectionError,true);}
   }
   const result=await api('status');accounts=result.accounts;configured=result.configured;
   $('email-workspace').hidden=!accounts.length;$('email-setup').hidden=!!accounts.length;$('email-compose').disabled=!accounts.length;$('email-add').disabled=!configured;
   if(!accounts.length){
    $('email-connect').disabled=!configured;
    $('email-setup-title').textContent=configured?'Connect your first Gmail account':'Your Mail page is ready for Google setup';
    $('email-setup-description').textContent=configured?'Connect lexiinxs@gmail.com to read and send email here. Your password is entered only on Google’s sign-in page.':'Your Mail page is ready. Google’s connection settings still need to be completed before lexiinxs@gmail.com can sign in.';
    $('email-setup-note').textContent=configured?'This connection allows reading, sending, and organizing mail. Your existing Gmail app will keep working.':'No mailbox is connected yet. Once Google setup is complete, the Connect with Google button will become available.';
    if(!$('email-status').classList.contains('error'))status(configured?'Ready to connect Gmail.':'Awaiting Google connection setup.');return;
   }
   if(!accounts.some(a=>a.email===account))account=accounts[0].email;
   const options=accounts.map(a=>'<option value="'+esc(a.email)+'">'+esc(a.email)+'</option>').join('');
   $('email-account').innerHTML=options;$('email-account').value=account;$('email-from').innerHTML=options;
   updateGmailLink();await load();if(connectionError)status(connectionError,true);
  }catch(error){status(error.message,true);}
 }
 function updateGmailLink(){ $('email-gmail').href='https://mail.google.com/mail/u/?authuser='+encodeURIComponent(account); }
 const marked=new Set();
 let across=false, stop=false;
 let processing=false, labelAccount='', labels=[], labelsFailed=false;
 function feedback(text){
  $('bulk-feedback').textContent=text;
  $('bulk-feedback').hidden=!text;
 }
 function syncSelection(){
  const count=marked.size;
  $('bulk-tools').hidden=folder==='DRAFT'||!items.length;
  $('bulk-count').textContent=count+' selected'+(across?' across Sent':'');
  $('bulk-entire').hidden=processing||across||folder!=='SENT'||!items.length||count!==items.length||(!next&&!pages.length);
  $('bulk-entire').textContent=search?'Select all matching Sent messages':'Select all Sent messages';
  $('bulk-stop').hidden=!processing;
  $('bulk-stop').disabled=false;
  $('bulk-all').checked=count>0&&items.every(m=>marked.has(m.id));
  $('bulk-all').indeterminate=count>0&&!$('bulk-all').checked;
  $('bulk-clear').hidden=!count;
  $('bulk-actions').hidden=!count;
  $('bulk-trash').hidden=folder==='TRASH';
  $('bulk-apply').disabled=processing||!$('bulk-choice').value;
  $('email-empty-trash').hidden=folder!=='TRASH'||count>0;
  for(const box of $('email-messages').querySelectorAll('[data-check-id]'))box.checked=marked.has(box.dataset.checkId);
 }
 function choices(){
  const el=$('bulk-choice'), prior=el.value;
  const actions=[['','Choose action…']];
  if(folder==='TRASH')actions.push(['restore','Restore to Inbox']);
  else{
   if(folder==='INBOX')actions.push(['archive','Archive']);
   else actions.push(['file:INBOX','Add to Inbox']);
   actions.push(['read','Mark as read'],['unread','Mark as unread'],['star','Star'],['unstar','Remove star']);
  }
  el.innerHTML=actions.map(([id,title])=>'<option value="'+id+'">'+title+'</option>').join('');
  if(!['TRASH','DRAFT'].includes(folder)&&labels.length){
   el.innerHTML+='<optgroup label="'+(folder==='INBOX'?'Move to label':'Add Gmail label')+'">'+labels.map(l=>'<option value="file:'+esc(l.id)+'">'+esc(l.name)+'</option>').join('')+'</optgroup>';
  }
  if(folder==='TRASH')el.value='restore';
  else if(prior&&[...el.options].some(o=>o.value===prior))el.value=prior;
  syncSelection();
 }
 async function loadLabels(){
  if(['TRASH','DRAFT'].includes(folder)||labelAccount===account)return;
  const requested=account,seq=generation;
  try{
   const result=await api('labels',undefined,{account:requested});
   if(requested!==account||seq!==generation)return;
   labels=result.labels||[];labelAccount=requested;labelsFailed=false;choices();
  }catch{
   if(requested===account&&seq===generation){labelsFailed=true;if(marked.size)feedback('Gmail labels unavailable. Refresh to retry.');}
  }
 }
 function rowMarkup(m,button){
  if(folder==='DRAFT')return button;
  return '<div class="bulk-row"><label class="bulk-check"><input type="checkbox" data-check-id="'+esc(m.id)+'" aria-label="Select '+esc(m.subject||'message')+'"'+(marked.has(m.id)?' checked':'')+'></label>'+button+'</div>';
 }
 function resetSelection(){
  items=[];across=false;marked.clear();feedback('');$('bulk-choice').innerHTML='';
  if(labelAccount!==account){labels=[];labelsFailed=false;labelAccount='';}
  syncSelection();
 }
 function changed(){
  feedback(labelsFailed?'Gmail labels unavailable. Refresh to retry.':'');syncSelection();
 }
 $('email-messages').onchange=e=>{
  const id=e.target.dataset.checkId;
  if(!id||processing||!items.some(m=>m.id===id))return;
  if(across){
   across=false;
   marked.clear();
   items.forEach(m=>marked.add(m.id));
  }
  if(e.target.checked)marked.add(id);else marked.delete(id);
  changed();
 };
 $('bulk-all').onchange=e=>{across=false;marked.clear();if(e.target.checked)items.forEach(m=>marked.add(m.id));changed();};
 $('bulk-clear').onclick=()=>{across=false;marked.clear();$('bulk-choice').selectedIndex=folder==='TRASH'?1:0;syncSelection();feedback('Selection cleared. No messages were moved.');};
 $('bulk-stop').onclick=()=>{stop=true;feedback('Stopping after the current request…');};
 $('bulk-entire').onclick=async()=>{
  if(processing||folder!=='SENT'||!items.length||marked.size!==items.length)return;
  const seq=generation,current=account,ids=new Set(),seen=new Set();
  let cursor='';
  stop=false;lockSelection(true);
  try{
   do{
    if(seen.has(cursor))throw new Error('Repeated page. Refresh and try again.');
    seen.add(cursor);
    feedback('Counting messages in Sent… '+ids.size);
    const result=await api('messages',undefined,{account:current,folder:'SENT',selection:'ids',q:search,page:cursor});
    if(seq!==generation||current!==account)return;
    if(stop){feedback('Stopped. Only the visible page is selected.');return;}
    if(!Array.isArray(result.ids)||result.account!==current)throw new Error('Could not verify the selection.');
    result.ids.forEach(id=>ids.add(id));cursor=result.nextPage||'';
   }while(cursor);
   if(!items.every(m=>ids.has(m.id)))throw new Error('Sent changed. Refresh and try again.');
   marked.clear();ids.forEach(id=>marked.add(id));across=true;
   feedback(ids.size+(search?' matching':'')+' Sent messages selected across all pages.');
  }catch(e){feedback(e.message+' Only this page is selected.');}
  finally{lockSelection(false);}
 };
 function confirmSelection(action,quantity,source,current){
  const dialog=$('bulk-confirm'),trash=action==='trash';
  $('bulk-question').textContent=trash?'Move selected messages to Trash?':'Apply to all selected messages?';
  $('bulk-summary').textContent=quantity+' from '+names[source]+(across?' across all pages':' on this page')+' · '+current+(search?' · Search: '+search:'');
  $('bulk-notice').textContent=trash?'You can restore messages from Gmail Trash. This does not recall sent mail.':$('bulk-choice').selectedOptions[0].textContent;
  $('bulk-accept').textContent=trash?'Move to Trash':'Apply';
  return new Promise(resolve=>{
   dialog.returnValue='';
   dialog.onclose=()=>resolve(dialog.returnValue==='yes');
   $('bulk-accept').onclick=()=>dialog.close('yes');
   $('bulk-cancel').onclick=()=>dialog.close('no');
   dialog.showModal();
  });
 }
 $('bulk-choice').onchange=syncSelection;
 function lockSelection(lock){
  processing=lock;
  for(const el of document.querySelectorAll('.email-workspace button,.email-workspace input,.email-workspace select,#email-compose,#email-add')){
   if(lock){if(!el.disabled){el.disabled=true;el.dataset.bulkLock='1';}}
   else if(el.dataset.bulkLock){delete el.dataset.bulkLock;el.disabled=false;}
  }
  syncSelection();
 }
 async function applySelection(choice){
  const ids=across?[...marked]:items.filter(m=>marked.has(m.id)).map(m=>m.id);
  if(processing||!ids.length||!choice||folder==='DRAFT'||emptyingTrash)return;
  if((folder==='TRASH')!==(choice==='restore'))return;
  const current=account,source=folder,seq=generation;
  const [action,label]=choice.split(':');
  const quantity=ids.length+' message'+(ids.length===1?'':'s');
  if((action==='trash'||across)&&!await confirmSelection(action,quantity,source,current)){feedback('Cancelled. No changes made.');return;}
  stop=false;
  if(seq!==generation||current!==account)return;
  const failed=[];let done=0;
  const payload={account:current,action};
  if(action==='file'){payload.label=label;payload.moveFromInbox=source==='INBOX';}
  ++reading;
  lockSelection(true);
  try{
   let firstError='',started=0;
   const worker=async()=>{
    while(!stop&&started<ids.length&&seq===generation&&current===account){
     const id=ids[started++];
     try{
      const result=await api('modify',{...payload,id});
      if(!result.ok)throw new Error('Update not confirmed.');
     }catch(e){failed.push(id);if(!firstError)firstError=e.message;}
     done++;
     feedback('Processed '+done+' of '+ids.length+' · '+(done-failed.length)+' confirmed');
    }
   };
   feedback('Processing '+quantity+'…');
   await Promise.all([worker(),worker()]);
   if(current!==account||source!==folder||seq!==generation)return;
   const phrases={trash:'Moved to Trash',restore:'Restored to Inbox',archive:'Archived',read:'Marked as read',unread:'Marked as unread',star:'Starred',unstar:'Star removed',file:label==='INBOX'?'Added to Inbox':source==='INBOX'?'Moved to label':'Label applied'};
   const msg=phrases[action]+' · '+(done-failed.length)+' of '+ids.length+(done<ids.length?' · Stopped with '+(ids.length-done)+' untouched.':'')+
    (failed.length?' · '+failed.length+' unconfirmed. '+firstError:action==='file'&&source==='SENT'?' · Still listed in Sent.':'');
   if(action==='trash'||action==='archive'||action==='restore'||(action==='file'&&source==='INBOX')||(action==='unstar'&&source==='STARRED')){
    if(across){page='';pages=[];}
    else if(done===ids.length&&!failed.length&&ids.length===items.length&&pages.length)page=pages.pop()||'';
   }
   await load(msg);
   if(current!==account||seq+1!==generation)return;
   for(const id of failed)if(items.some(m=>m.id===id))marked.add(id);
   if(items.length)feedback(msg+(action==='trash'&&done>failed.length?' Showing remaining messages.':''));
   if(failed.length)status(msg,true);
  }finally{lockSelection(false);}
 }
 $('bulk-trash').onclick=()=>applySelection('trash');
 $('bulk-apply').onclick=()=>applySelection($('bulk-choice').value);
 function clearReader(){selected=null;++reading;$('email-message').innerHTML='<div class="email-empty"><h2>Your conversations</h2><p>Select a message to read it.</p></div>';}
 async function load(successMessage=''){resetSelection();$('email-empty-trash').hidden=folder!=='TRASH';const seq=++generation;const requested=account;clearReader();$('email-messages').innerHTML='<div class="email-empty">Loading messages…</div>';$('email-next').hidden=true;$('email-previous').hidden=true;status('Checking '+account+'…');
  try{const result=await api('messages',undefined,{account,folder,q:search,page});if(seq!==generation||requested!==account)return;items=result.messages;next=result.nextPage;renderList();choices();loadLabels();$('email-next').hidden=!next;$('email-previous').hidden=!pages.length;status(successMessage || account+' · '+(items.length?'Latest messages loaded.':'No messages in this view.'));}catch(error){if(seq!==generation)return;$('email-messages').innerHTML='<div class="email-empty">Messages could not be loaded. Use Refresh to try again.</div>';status(error.message,true);}
 }
 function renderList(){ $('email-folder-title').textContent=names[folder];document.querySelectorAll('[data-mail-folder]').forEach(b=>b.classList.toggle('selected',b.dataset.mailFolder===folder));$('email-messages').innerHTML=items.length?items.map(m=>rowMarkup(m,'<button class="email-message-row'+(m.unread?' unread':'')+(selected?.id===m.id?' selected':'')+'" type="button" data-message="'+esc(m.id)+'"><span class="email-row-top"><span class="email-row-sender">'+(m.unread?'<span class="email-unread-dot" aria-label="Unread"></span>':'')+esc(folder==='SENT'?m.to:m.from)+'</span><span class="email-row-date">'+esc(date(m.date))+'</span></span><span class="email-row-subject">'+(m.starred?'★ ':'')+esc(m.subject)+'</span><span class="email-row-snippet">'+esc(m.snippet)+'</span></button>')).join(''):'<div class="email-empty">'+(search?'No messages match your search.':(next?'No visible messages on this page.':'This folder is empty.'))+'</div>'; }
 async function openMessage(id){const seq=++reading, current=account;selected=null;$('email-message').innerHTML='<div class="email-empty">Opening message…</div>';try{const message=await api('message',undefined,{account:current,id});if(seq!==reading||current!==account)return;selected=message;renderList();renderMessage();if(message.unread){await api('modify',{account:current,id,action:'read'});if(seq!==reading||current!==account)return;message.unread=false;const row=items.find(x=>x.id===id);if(row)row.unread=false;renderList();}}catch(error){if(seq!==reading)return;status(error.message,true);$('email-message').innerHTML='<div class="email-empty">This message could not be opened.</div>';}}
 function readableBody(message){
  const input=String(message.body||'');
  let offset=0, result='', linkCount=0;
  for(const match of input.matchAll(/https?:\/\/[^\s<>"'\x00-\x1f]+/gi)){
   if(linkCount>=400)break;
   const raw=match[0].replace(/[.,;!?]+$/,'');
   let url;
   try{url=new URL(raw);}catch{continue;}
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!url.hostname||raw.includes('\\'))continue;
   result+=esc(input.slice(offset,match.index));
   const label=raw.length>64?url.host+' ↗':raw;
   result+='<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer">'+esc(label)+'</a>';
   linkCount++;
   offset=match.index+raw.length;
  }
  result+=esc(input.slice(offset));
  const original=message.originalText||(linkCount?input:'');
  return '<div class="email-body" dir="auto">'+result+'</div>'+
    (original?'<details class="email-original"><summary>Show original text and full links</summary><div class="email-body" dir="auto">'+esc(original)+'</div></details>':'');
 }
 function renderMessage(){const m=selected;$('email-message').innerHTML='<div class="email-reader-top"><span class="email-note">'+esc(names[folder])+'</span><button class="email-text-button" type="button" data-mail-action="'+(m.starred?'unstar':'star')+'">'+(m.starred?'★ Starred':'☆ Star')+'</button></div><h2>'+esc(m.subject)+'</h2><div class="email-reader-meta"><strong>'+esc(m.from)+'</strong><br>To: '+esc(m.to)+'<br>'+esc(date(m.date,true))+'</div>'+readableBody(m)+(m.attachments.length?'<div class="email-attachments">'+m.attachments.map(a=>'<button class="email-button email-attachment" type="button" data-attachment="'+esc(a.id)+'">↓ '+esc(a.name)+' · '+Math.ceil(a.size/1024)+' KB</button>').join('')+'</div>':'')+'<div class="email-reader-actions">'+(folder==='TRASH'?'<button class="email-button primary" type="button" data-mail-action="restore">Restore to Inbox</button>':folder!=='DRAFT'?'<button class="email-button primary" type="button" data-mail-action="reply">Reply</button><button class="email-button danger" type="button" data-mail-action="trash" aria-label="Delete message (move to Gmail Trash)">Delete</button>':'<span class="email-note">Edit this draft in Gmail.</span>')+(folder==='INBOX'?'<button class="email-button" type="button" data-mail-action="archive">Archive</button>':'')+'</div>';}
 async function connect(email){try{status('Preparing Google sign-in…');const result=await api('connect',{email});const url=new URL(result.url);if(url.origin!=='https://accounts.google.com')throw new Error('Invalid Google connection link.');location.assign(url.href);}catch(error){status(error.message,true);}}
 function compose(reply){requestId=crypto.randomUUID();replyId=reply?.id||'';$('email-from').value=account;$('email-from').disabled=!!reply;$('email-to').value=reply?(reply.replyTo||reply.from):'';$('email-subject').value=reply?(/^re:/i.test(reply.subject)?reply.subject:'Re: '+reply.subject):'';$('email-body').value='';$('email-files').value='';$('email-send-status').textContent='';$('email-send').disabled=false;$('email-compose-title').textContent=reply?'Reply':'New message';$('email-compose-dialog').showModal();}
 $('email-compose').onclick=()=>compose();$('email-connect').onclick=()=>connect('lexiinxs@gmail.com');$('email-add').onclick=()=>$('email-add-dialog').showModal();
 $('email-add-form').onsubmit=e=>{e.preventDefault();$('email-add-dialog').close();connect($('email-new-account').value.trim());};
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{if(b.dataset.close==='email-compose-dialog'&&sending)return;$(b.dataset.close).close();});
 $('email-compose-dialog').addEventListener('cancel',e=>{if(sending)e.preventDefault();});
 $('email-account').onchange=()=>{account=$('email-account').value;page='';pages=[];updateGmailLink();load();};
 document.querySelectorAll('[data-mail-folder]').forEach(b=>b.onclick=()=>{folder=b.dataset.mailFolder;page='';pages=[];load();});
 let emptyingTrash=false;
 $('email-empty-trash').onclick=async()=>{
  if(emptyingTrash||processing||marked.size)return;
  const current=account;emptyingTrash=true;$('email-empty-trash').disabled=true;
  status('Emptying Trash…');
  try{
   let cursor='';const seen=new Set();
   do{
    if(seen.has(cursor))throw new Error('Trash could not be fully cleared. Refresh and try again.');
    seen.add(cursor);
    const result=await api('empty-trash',{account:current,page:cursor});cursor=result.nextPage||'';
   }while(cursor);
   if(current===account&&folder==='TRASH'){page='';pages=[];await load('Trash emptied.');}
  }catch(error){
   if(current===account&&folder==='TRASH'){page='';pages=[];await load();if(current===account&&folder==='TRASH')status(error.message,true);}
  }finally{emptyingTrash=false;$('email-empty-trash').disabled=false;}
 };
 $('email-refresh').onclick=()=>load();$('email-search-form').onsubmit=e=>{e.preventDefault();search=$('email-search').value.trim();page='';pages=[];load();};
 $('email-next').onclick=()=>{pages.push(page);page=next;load();};$('email-previous').onclick=()=>{page=pages.pop()||'';load();};
 $('email-messages').onclick=e=>{const b=e.target.closest('[data-message]');if(b&&!processing)openMessage(b.dataset.message);};
 $('email-message').onclick=async e=>{const action=e.target.closest('[data-mail-action]'), attachment=e.target.closest('[data-attachment]');if(!selected||processing)return;const current=account,m=selected;
  try{if(attachment){attachment.disabled=true;const result=await api('attachment',undefined,{account:current,id:m.id,attachment:attachment.dataset.attachment});const bytes=Uint8Array.from(atob(result.data.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=result.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);attachment.disabled=false;return;}
   if(!action)return;const value=action.dataset.mailAction;if(value==='reply'){compose(m);return;}action.disabled=true;await api('modify',{account:current,id:m.id,action:value});if(current!==account||selected?.id!==m.id)return;if(value==='trash'){await load('Moved to Trash. Open Trash to restore it.');return;}if(value==='restore'){await load('Restored to Inbox.');return;}if(value==='archive'){load();return;}m.starred=value==='star';const row=items.find(x=>x.id===m.id);if(row)row.starred=m.starred;renderList();renderMessage();
  }catch(error){status(error.message,true);if(action)action.disabled=false;if(attachment)attachment.disabled=false;}
 };
 $('email-disconnect').onclick=()=>{$('email-disconnect-address').textContent=account;$('email-disconnect-dialog').showModal();};
 $('email-disconnect-confirm').onclick=async()=>{const email=account;try{await api('disconnect',{account:email});$('email-disconnect-dialog').close();account='';await init();status('Disconnected '+email+'.');}catch(error){status(error.message,true);}};
 async function files(){const chosen=Array.from($('email-files').files);if(chosen.length>10||chosen.reduce((s,f)=>s+f.size,0)>2000000)throw new Error('Choose at most 10 files, totalling less than 2 MB.');return Promise.all(chosen.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,data:String(reader.result).split(',')[1]});reader.onerror=()=>reject(new Error('Could not read an attachment.'));reader.readAsDataURL(file);})))}
 $('email-send-form').onsubmit=async e=>{e.preventDefault();if(sending)return;sending=true;$('email-send').disabled=true;$('email-send-status').className='';$('email-send-status').textContent='Sending…';try{const attachments=await files();const sender=$('email-from').value;await api('send',{account:sender,to:$('email-to').value,subject:$('email-subject').value,body:$('email-body').value,attachments,replyId,requestId});$('email-compose-dialog').close();if(account===sender){folder='SENT';page='';pages=[];await load();}status('Email sent from '+sender+'.');}catch(error){$('email-send-status').className='error';$('email-send-status').textContent=error.message;}finally{sending=false;$('email-send').disabled=false;}};
 init();
})();
