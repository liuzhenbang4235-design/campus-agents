'use strict';
const icons={grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',chat:'<path d="M21 11a9 9 0 0 1-9 9H4l-3 2 2-6a9 9 0 1 1 18-5Z"/><path d="M7 10h10M7 14h6"/>',upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/>',team:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v2"/>',shield:'<path d="m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',book:'<path d="M12 5v16M3 3c4-1 7 0 9 2 2-2 5-3 9-2v16c-4-1-7 0-9 2-2-2-5-3-9-2V3Z"/>',home:'<path d="m3 10 9-7 9 7v11h-7v-7h-4v7H3Z"/>',brief:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12h18m-9-2v4"/>',search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',plus:'<path d="M12 4v16M4 12h16"/>',file:'<path d="M14 2H5v20h14V7l-5-5Zm0 0v6h5M8 12h8m-8 4h6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',check:'<path d="m4 12 5 5L20 6"/>',lock:'<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v3"/>',spark:'<path d="m12 3 2.8 6.2L21 12l-6.2 2.8L12 21l-2.8-6.2L3 12l6.2-2.8Z"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',board:'<path d="M8 4h8v4H8zM5 8h14v12H5z"/><path d="M9 12h6M9 16h4"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.9 2.2c-.8.5-1.4 1.1-1.4 2.3"/><path d="M12 17h.01"/>',menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',chev:'<path d="m15 6-6 6 6 6"/>',trash:'<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/>',panelCollapse:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m16 9-3 3 3 3"/>',panelExpand:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m12 9 3 3-3 3"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>'};
const icon=n=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[n]||icons.spark}</svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BOARD_TYPE_OPTIONS=['快递','闲置书','二手物品','陪诊','代办','摄影','其他'];
const BOARD_IMAGE_NOTE='可上传多张，不限张数，JPEG / PNG / WebP / GIF 等，每张 4 MB 以内。不要上传证件、人脸特写等敏感个人信息。';
const BOARD_IMAGE_MAX=4*1024*1024;
function safeHttpUrl(value){
 try{
  const raw=String(value??'').trim().replace(/^<|>$/g,'');
  if(!raw)return '';
  const u=new URL(raw);
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';
  return u.href;
 }catch{return ''}
}
function splitUrlTail(url){
 const text=String(url?? '');
 let end=text.length;
 const punctuation='.,;:!?，。；：！？、）】》」』';
 while(end>0){
  const ch=text[end-1];
  if(punctuation.includes(ch)){end--;continue}
  if(')]}'.includes(ch)){
   const open=ch===')'?'(':ch===']'?'[':'{';
   const part=text.slice(0,end);
   if(part.split(ch).length>part.split(open).length){end--;continue}
  }
  break;
 }
 return [text.slice(0,end),text.slice(end)];
}
function escapeWithLinks(text){
 const raw=String(text?? '');
 let out='',last=0,m;
 const re=/https?:\/\/[^\s<>"']+/g;
 while((m=re.exec(raw))){
  out+=esc(raw.slice(last,m.index));
  const [body,tail]=splitUrlTail(m[0]),href=safeHttpUrl(body);
  out+=href?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(body)+'</a>':esc(body);
  out+=esc(tail);last=m.index+m[0].length;
 }
 return out+esc(raw.slice(last));
}
function parseMarkdownLink(text,start){
 const close=text.indexOf(']',start+1);
 if(close<0||text[close+1]!=='(')return null;
 let depth=1,i=close+2;
 for(;i<text.length;i++){
  if(text[i]==='\n')return null;
  if(text[i]==='(')depth++;
  else if(text[i]===')'&&--depth===0)break;
 }
 if(depth!==0)return null;
 const label=text.slice(start+1,close),target=text.slice(close+2,i).trim().replace(/^<|>$/g,'');
 if(!label||!target)return null;
 const href=safeHttpUrl(target.split(/\s+/)[0]);
 if(!href)return null;
 return {text:label,href,end:i+1};
}
function formatInline(text,opts={}){
 const s=String(text?? ''),allowLinks=opts.links!==false,allowBold=opts.bold!==false,allowItalic=opts.italic!==false;
 let out='',plain='';
 const flush=()=>{if(!plain)return;out+=allowLinks?escapeWithLinks(plain):esc(plain);plain=''};
 for(let i=0;i<s.length;){
  if(s[i]==='`'){
   const end=s.indexOf('`',i+1);
   if(end>i+1){flush();out+='<code class="answer-inline-code">'+esc(s.slice(i+1,end))+'</code>';i=end+1;continue}
  }
  if(s[i]==='['&&allowLinks){
   const link=parseMarkdownLink(s,i);
   if(link){flush();out+='<a href="'+esc(link.href)+'" target="_blank" rel="noopener noreferrer">'+formatInline(link.text,{links:false,bold:allowBold,italic:allowItalic})+'</a>';i=link.end;continue}
  }
  if(s[i]==='*'&&allowBold&&s[i+1]==='*'){
   const end=s.indexOf('**',i+2);
   if(end>i+2){flush();out+='<strong>'+formatInline(s.slice(i+2,end),{links:allowLinks,bold:false,italic:allowItalic})+'</strong>';i=end+2;continue}
  }
  if(s[i]==='*'&&allowItalic&&s[i+1]!=='*'&&!/\s/.test(s[i+1]||'')){
   let end=-1;
   for(let j=i+2;j<s.length;j++)if(s[j]==='*'&&s[j+1]!=='*'&&s[j-1]!=='*'&&!/\s/.test(s[j-1]||'')){end=j;break}
   if(end>i+1){flush();out+='<em>'+formatInline(s.slice(i+1,end),{links:allowLinks,bold:allowBold,italic:false})+'</em>';i=end+1;continue}
  }
  plain+=s[i];i++;
 }
 flush();return out;
}
function parseTableRow(line){
 let text=String(line?? '').trim();
 if(text.startsWith('|'))text=text.slice(1);
 if(text.endsWith('|'))text=text.slice(0,-1);
 return text.split('|').map(cell=>cell.trim());
}
function isTableSeparator(line){
 const cells=parseTableRow(line);
 return cells.length>1&&cells.every(cell=>/^:?-{3,}:?$/.test(cell));
}
function tableMarkup(header,rows){
 const head='<thead><tr>'+header.map(cell=>'<th>'+formatInline(cell)+'</th>').join('')+'</tr></thead>';
 const body=rows.length?'<tbody>'+rows.map(row=>'<tr>'+header.map((_,i)=>'<td>'+formatInline(row[i]||'')+'</td>').join('')+'</tr>').join('')+'</tbody>':'';
 return '<div class="answer-table"><table>'+head+body+'</table></div>';
}
function formatBubble(text){
 const lines=String(text?? '').replace(/\r\n?/g,'\n').split('\n');
 const out=[];
 let paragraph=[],list=null;
 const flushParagraph=()=>{if(!paragraph.length)return;out.push(paragraph.map(line=>formatInline(line)).join('<br>'));paragraph=[]};
 const flushList=()=>{
  if(!list)return;
  const tag=list.ordered?'ol':'ul',start=list.ordered&&list.start!==1?' start="'+list.start+'"':'';
  out.push('<'+tag+' class="answer-list'+(list.ordered?' answer-list-ordered':'')+'"'+start+'>'+list.items.map(item=>'<li>'+formatInline(item)+'</li>').join('')+'</'+tag+'>');
  list=null;
 };
 const flush=()=>{flushParagraph();flushList()};
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  const fence=line.match(/^\s*(`{3,}|~{3,})\s*([\w#.+-]*)\s*$/);
  if(fence){
   flush();
   const marker=fence[1][0],length=fence[1].length,code=[];
   let j=i+1;
   for(;j<lines.length;j++){
    const close=lines[j].match(/^\s*(`{3,}|~{3,})\s*$/);
    if(close&&close[1][0]===marker&&close[1].length>=length)break;
    code.push(lines[j]);
   }
   out.push('<pre class="answer-code"><code>'+esc(code.join('\n'))+'</code></pre>');
   i=j;continue;
  }
  if(!line.trim()){flush();out.push('<br>');continue}
  const heading=line.match(/^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/);
  if(heading){
   flush();
   const level=heading[1].length<=3?3:4;
   out.push('<h'+level+' class="answer-h'+level+'">'+formatInline(heading[2])+'</h'+level+'>');
   continue;
  }
  if(/^\s{0,3}((?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)){flush();out.push('<hr class="answer-hr">');continue}
  const quote=line.match(/^\s{0,3}>\s?(.*)$/);
  if(quote){
   flush();
   const parts=[quote[1]];
   let j=i+1;
   for(;j<lines.length;j++){
    const next=lines[j].match(/^\s{0,3}>\s?(.*)$/);
    if(!next)break;
    parts.push(next[1]);
   }
   out.push('<blockquote class="answer-quote">'+parts.map(part=>formatInline(part)).join('<br>')+'</blockquote>');
   i=j-1;continue;
  }
  const ordered=line.match(/^\s*(\d+)[.)、]\s+(.+)$/),bullet=line.match(/^\s*[•\-–+]\s+(.+)$/);
  if(ordered||bullet){
   const isOrdered=Boolean(ordered);
   if(!list||list.ordered!==isOrdered){flushParagraph();flushList();list={ordered:isOrdered,items:[],start:isOrdered?Number(ordered[1]):0}}
   list.items.push(isOrdered?ordered[2]:bullet[1]);
   continue;
  }
  if(line.includes('|')&&i+1<lines.length&&isTableSeparator(lines[i+1])){
   const header=parseTableRow(line),separator=parseTableRow(lines[i+1]);
   if(header.length>1&&header.length===separator.length){
    flush();
    const rows=[];
    let j=i+2;
    for(;j<lines.length&&lines[j].trim()&&lines[j].includes('|');j++)rows.push(parseTableRow(lines[j]));
    out.push(tableMarkup(header,rows));
    i=j-1;continue;
   }
  }
  flushList();
  paragraph.push(line);
 }
 flush();
 return out.join('').replace(/(?:<br>)+$/,'');
}
// 聊天回答只展示文字，正文链接、引用编号和来源卡片都不在界面展示。
function stripUrlText(text){
 return String(text??'')
  .replace(/\[([^\]\n]+)\]\(\s*https?:\/\/[^\s)]*\s*\)/g,'$1')
  .replace(/https?:\/\/[^\s<>"'，。；：！？、）】》]+/g,'')
  .replace(/[ \t]+\n/g,'\n')
  .replace(/\n{3,}/g,'\n\n')
  .replace(/[ \t]{2,}/g,' ')
  .trim();
}
function stripCitationText(text){
 return String(text??'')
  .replace(/[\[【]\s*\d+\s*[\]】]/g,'')
  .replace(/^\s*参考资料\s*[:：].*$/gm,'')
  .replace(/[ \t]{2,}/g,' ')
  .replace(/[ \t]+\n/g,'\n')
  .replace(/\n{3,}/g,'\n\n')
  .trim();
}
function displayAnswer(m){
 return stripCitationText(stripUrlText(String(m&&m.text||'')));
}
const KEY='xiaoji-prototype-v1';
const profiles={student:{name:'林同学',label:'普通学生 · 林同学',role:'student',team:null},team:{name:'陈同学',label:'校集团队 · 陈同学',role:'team',team:'t1'},admin:{name:'管理员',label:'平台管理员',role:'admin',team:null}};
const AI_PROVIDER_SHORT={qwen:'千问',deepseek:'DeepSeek',doubao:'豆包'};
const providerShort=()=>AI_PROVIDER_SHORT[ai.provider]||'千问';
function aiStatusNote(){const s=providerShort();return ai.configIssue?'模型 ID 需修正':ai.verified?s+'已连接':ai.ready?s+'已配置':'模型未配置（.env）'}

let state={version:2,agents:[],docs:[],audit:[],users:[],chats:{},account:null,boardReports:[]},demoIdentities=true,selfRegister=true;
let account=null,boardListings=[],boardExpired=[],boardMine=[],boardInbox=[],boardReviewMode=false,boardBusy=false,boardNeedsRefresh=true,dmListingId=null,boardDateFilter='all',boardDateCustom='';
let ai={ready:false,hasKey:false,model:'',usedToday:0},busy=false,pendingChat=null,chatErrors={},chatDrafts={},chatScrollEnd=false,conversations=[],activeConversationId=null;
let conversationMessages=[],conversationLoading=false,conversationLoadingId='',conversationLoadFailedId='',historyOpen=false,historyCollapsed=true,newChatIntent=false,pinnedConversation=false,loadedConversationId='',conversationSeq=0,lastChatRouteKey='';
// 四个入口的会话消息缓存与后台预取，避免切换助手时反复出现「正在加载对话…」和二次整页重绘。
const conversationCache=new Map(),conversationWarmPending=new Set(),conversationWarmDone=new Set();
const CHAT_TAB_SCOPES=[['affairs',''],['life','gallery'],['study','gallery'],['affairs','gallery']];
let historyQuery='',boardCategoryFilter='全部',boardSearchQuery='',boardExpiredExpanded=false;
function identityKey(){return currentProfile+':'+(account?.studentId||'guest')}
const HISTORY_NARROW_QUERY='(max-width:1080px)';
function historyNarrow(){try{return !!(window.matchMedia&&window.matchMedia(HISTORY_NARROW_QUERY).matches)}catch{return false}}
function syncAiSidebarDom(){
 const narrow=historyNarrow();
 const open=narrow?historyOpen:!historyCollapsed;
 const shellEl=document.querySelector?.('.td-shell');
 if(shellEl)shellEl.classList.toggle('sb-open',open);
 const aside=document.getElementById('chat-history');
 if(aside)aside.classList.toggle('open',open);
 const backdrop=document.querySelector?.('.chat-history-backdrop');
 if(backdrop)backdrop.classList.toggle('open',narrow&&historyOpen);
 const toggle=document.querySelector?.('.td-sb-toggle');
 if(toggle){
  toggle.setAttribute('aria-expanded',open?'true':'false');
  toggle.setAttribute('aria-label',open?'收起历史对话':'展开历史对话');
  const tip=toggle.querySelector?.('.tip');
  if(tip)tip.textContent=open?'收起历史对话':'展开历史对话';
 }
}
function setHistoryOpen(open){
 historyOpen=!!open;
 syncAiSidebarDom();
}
function setHistoryCollapsed(collapsed){
 historyCollapsed=!!collapsed;
 if(historyCollapsed)historyOpen=false;
 syncAiSidebarDom();
}
const CHAT_V2_AGENTS=new Set(['life','study','affairs']);
const chatV2Agent=id=>CHAT_V2_AGENTS.has(id);
// 直连的 affairs 是通达AI；带 gallery 的 affairs 才是助手团的校园办事助手。
const chatDisplayName=(a,source)=>a&&a.id==='affairs'&&source!=='gallery'?'通达AI':(a?a.name:'');
function activeConversationStorageKey(agentId,scope){return 'chat:'+agentId+':'+(scope||'')+':active:'+identityKey()}
function storedActiveConversation(agentId,scope){
 const aid=agentId||route().id,sc=scope===undefined?(route().source||''):scope;
 try{return typeof sessionStorage==='undefined'?'':sessionStorage.getItem(activeConversationStorageKey(aid,sc))||''}catch{return ''}
}
function storeActiveConversation(id,agentId,scope){
 const aid=agentId||route().id,sc=scope===undefined?(route().source||''):scope;
 try{if(typeof sessionStorage==='undefined')return;const key=activeConversationStorageKey(aid,sc);if(id)sessionStorage.setItem(key,id);else sessionStorage.removeItem(key)}catch{}
}
function conversationGroupIndex(iso){
 const t=Date.parse(iso||'');if(!Number.isFinite(t))return 2;
 const now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
 if(t>=start)return 0;
 if(t>=start-6*86400000)return 1;
 return 2;
}
function formatConversationTime(iso){
 const d=new Date(iso||'');if(!Number.isFinite(d.getTime()))return '';
 const now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),now.getDate()),day=new Date(d.getFullYear(),d.getMonth(),d.getDate());
 const diff=Math.round((start-day)/86400000),pad=n=>String(n).padStart(2,'0');
 if(diff<=0)return pad(d.getHours())+':'+pad(d.getMinutes());
 if(diff===1)return '昨天';
 return pad(d.getMonth()+1)+'-'+pad(d.getDate());
}
// 有会话元数据时按会话隔离草稿；旧数据/旧响应没有 conversations 时沿用按入口的草稿键。
function chatDraftKey(scopeKey){
 const r=route();
 if(!chatV2Agent(r.id))return scopeKey;
 if(activeConversationId)return activeConversationId;
 const scope=r.source==='gallery'?'gallery':'',fresh='new:'+scopeKey;
 const hasFresh=Object.prototype.hasOwnProperty.call(chatDrafts,fresh)||Object.prototype.hasOwnProperty.call(chatErrors,fresh);
 return hasFresh||conversations.some(c=>c.agentId===r.id&&(c.scope||'')===scope)?fresh:scopeKey;
}
function conversationScopeToken(scopeKey){
 if(activeConversationId)return activeConversationId;
 const r=route(),scope=r.source==='gallery'?'gallery':'';
 return conversations.some(c=>c.agentId===r.id&&(c.scope||'')===scope)?'new':currentProfile+':'+scopeKey;
}
const docOwnerKey=()=>state.docOwner||currentProfile;
function resetUserScopedState(){
 clearStreamPaint();conversations=[];activeConversationId=null;chatDrafts={};chatErrors={};pendingChat=null;chatScrollEnd=false;
 conversationCache.clear();conversationWarmPending.clear();conversationWarmDone.clear();
 conversationMessages=[];conversationLoading=false;conversationLoadingId='';conversationLoadFailedId='';historyOpen=false;newChatIntent=false;pinnedConversation=false;loadedConversationId='';conversationSeq++;
 boardInbox=[];boardMine=[];boardNeedsRefresh=true;dmListingId=null;
 if(typeof resetPlaces==='function')resetPlaces();
 try{for(const aid of CHAT_V2_AGENTS)for(const sc of ['','gallery'])sessionStorage.removeItem(activeConversationStorageKey(aid,sc))}catch{}
 if(document.getElementById('modal')?.open)closeModal();
}
// 当前路由入口（侧栏/助手团）对应的最新会话；避免把 A 助手/入口的 conversationId 带到 B。
function ensureActiveConversation(){
 const r=route();if(r.page!=='chat')return;
 if(newChatIntent)return;
 const scope=r.source==='gallery'?'gallery':'';
 const active=activeConversationId?conversations.find(c=>c.id===activeConversationId&&c.agentId===r.id&&(chatV2Agent(r.id)?(c.scope||'')===scope:true)):null;
 if(active&&(r.id!=='affairs'||chatV2Agent(r.id)&&pinnedConversation||(active.scope||'')===scope))return;
 if(!chatV2Agent(r.id)){
  const list=conversations.filter(c=>c.agentId===r.id&&(c.scope||'')===scope);
  activeConversationId=list[0]?.id||null;
  return;
 }
 const saved=storedActiveConversation(r.id,scope),savedConv=saved?conversations.find(c=>c.id===saved&&c.agentId===r.id&&(c.scope||'')===scope):null;
 if(savedConv){activeConversationId=saved;return}
 const list=conversations.filter(c=>c.agentId===r.id&&(c.scope||'')===scope);
 activeConversationId=list[0]?.id||null;
 if(activeConversationId)storeActiveConversation(activeConversationId,r.id,scope);else storeActiveConversation('',r.id,scope);
}
function conversationMetaOf(id){return conversations.find(c=>c.id===id)||null}
function cachedConversationMessages(id){
 const entry=conversationCache.get(id),meta=conversationMetaOf(id);
 if(!entry||!meta)return null;
 if(meta.updatedAt&&entry.updatedAt&&meta.updatedAt!==entry.updatedAt)return null;
 return entry.messages.slice();
}
function rememberConversation(id,messages,updatedAt){
 if(!id||!Array.isArray(messages))return;
 const meta=conversationMetaOf(id);
 conversationCache.set(id,{updatedAt:(meta&&meta.updatedAt)||updatedAt||'',messages:messages.slice()});
}
function warmChatConversationCache(){
 const r=route();
 if(r.page!=='chat'||!chatV2Agent(r.id))return;
 const profileAtStart=currentProfile,ownerAtStart=account?.studentId||'guest';
 for(const [aid,scope] of CHAT_TAB_SCOPES){
  const latest=conversations.find(c=>c.agentId===aid&&(c.scope||'')===scope);
  if(!latest||latest.id===activeConversationId)continue;
  if(cachedConversationMessages(latest.id))continue;
  const token=ownerAtStart+':'+latest.id+':'+(latest.updatedAt||'');
  if(conversationWarmPending.has(token)||conversationWarmDone.has(token))continue;
  conversationWarmPending.add(token);
  api('chat/conversation?id='+encodeURIComponent(latest.id)).then(data=>{
   conversationWarmPending.delete(token);
   if(currentProfile!==profileAtStart||(account?.studentId||'guest')!==ownerAtStart)return;
   if(!conversationMetaOf(latest.id))return;
   rememberConversation(latest.id,Array.isArray(data.conversation?.messages)?data.conversation.messages:[],data.conversation?.updatedAt);
  }).catch(()=>{conversationWarmPending.delete(token);conversationWarmDone.add(token)});
 }
}
async function api(path,body){
 const response=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{},body:body?JSON.stringify(body):undefined});
 let data;try{data=await response.json()}catch{throw new Error('当前运行的仍是旧版预览，请关闭旧预览并重新启动。')}
 if(!response.ok)throw new Error(data.error||'请求失败，请重试。');return data;
}
// 流式接口：服务端开启 SSE 时逐 token 回调；本地模式或早退错误仍返回普通 JSON。
async function apiStream(path,body,handlers={}){
 const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Campus-Client':'1'},body:JSON.stringify(body)});
 const type=String(response.headers&&response.headers.get?response.headers.get('content-type')||'':'');
 if(!response.ok){
  let data=null;try{data=await response.json()}catch{}
  throw new Error(data&&data.error?data.error:'请求失败，请重试。');
 }
 if(!type.includes('text/event-stream')){
  let data;try{data=await response.json()}catch{throw new Error('当前运行的仍是旧版预览，请关闭旧预览并重新启动。')}
  return data;
 }
 const reader=response.body&&response.body.getReader?response.body.getReader():null;
 if(!reader)throw new Error('当前浏览器不支持流式读取，请更换浏览器。');
 const decoder=new TextDecoder();
 let buffer='',doneData=null;
 const handle=event=>{
  if(typeof event.token==='string'&&handlers.onToken)handlers.onToken(event.token);
  if(event.reset&&handlers.onReset)handlers.onReset();
  if(event.done)doneData=event;
  if(event.error)throw new Error(event.error);
 };
 const consume=text=>{
  for(const line of text.split('\n')){
   const trimmed=line.trim();
   if(!trimmed.startsWith('data:'))continue;
   const payload=trimmed.slice(5).trim();
   if(!payload)continue;
   let event;try{event=JSON.parse(payload)}catch{continue}
   handle(event);
   if(doneData)return true;
  }
  return false;
 };
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   buffer+=decoder.decode(value,{stream:true});
   let index;
   while((index=buffer.indexOf('\n\n'))>=0){
    const block=buffer.slice(0,index);buffer=buffer.slice(index+2);
    if(consume(block))return doneData;
   }
  }
  buffer+=decoder.decode();
  if(buffer.trim()&&consume(buffer))return doneData;
 }finally{
  try{reader.releaseLock&&reader.releaseLock()}catch{}
 }
 if(doneData)return doneData;
 throw new Error('连接提前中断，请重试。');
}
function applyResult(data){
 const nextAccount='account' in data?data.account:(data.state&&'account' in data.state?data.state.account:account);
 const nextProfile=data.profile||currentProfile;
 if(nextProfile+':'+((nextAccount&&nextAccount.studentId)||'guest')!==identityKey())resetUserScopedState();
 if(data.state)state=data.state;
 if(data.ai)ai=data.ai;
 if(typeof data.demoIdentities==='boolean')demoIdentities=data.demoIdentities;else if(data.ai&&typeof data.ai.demoIdentities==='boolean')demoIdentities=data.ai.demoIdentities;
 if(typeof data.selfRegister==='boolean')selfRegister=data.selfRegister;
 if(data.profile)currentProfile=data.profile;
 if('account' in data)account=data.account;else if(data.state&&'account' in data.state)account=data.state.account;
 if(Array.isArray(data.state?.conversations)){
  conversations=data.state.conversations;
  if(activeConversationId&&!conversations.some(c=>c.id===activeConversationId)){
   activeConversationId=null;conversationMessages=[];loadedConversationId='';conversationLoading=false;conversationLoadingId='';
  }
 }
 if(Array.isArray(data.conversations)){
  conversations=data.conversations;
  if(activeConversationId&&!conversations.some(c=>c.id===activeConversationId)){
   activeConversationId=null;conversationMessages=[];loadedConversationId='';conversationLoading=false;conversationLoadingId='';
  }
 }
 if(data.conversation&&Array.isArray(data.conversation.messages)){
  conversationMessages=data.conversation.messages;
  activeConversationId=data.conversation.id;loadedConversationId=data.conversation.id;conversationLoading=false;conversationLoadingId='';conversationLoadFailedId='';
  rememberConversation(data.conversation.id,conversationMessages,data.conversation.updatedAt);
  const convAgent=data.conversation.agentId||route().id,convScope=data.conversation.scope!==undefined?data.conversation.scope:(route().source||'');
  if(chatV2Agent(convAgent))storeActiveConversation(activeConversationId,convAgent,convScope);
 }
 if(data.conversationId){
  activeConversationId=data.conversationId;
  const convAgent=data.conversation?.agentId||route().id,convScope=data.conversation?.scope!==undefined?data.conversation.scope:(route().source||'');
  if(chatV2Agent(convAgent))storeActiveConversation(activeConversationId,convAgent,convScope);
 }
 ensureActiveConversation();
 if('inbox' in data)boardInbox=Array.isArray(data.inbox)?data.inbox:[];
 if('mine' in data)boardMine=Array.isArray(data.mine)?data.mine:[];
 if('reviewMode' in data)boardReviewMode=data.reviewMode===true;else if(data.state&&'boardReviewMode' in data.state)boardReviewMode=data.state.boardReviewMode===true
}
async function perform(body,message){if(busy)return;busy=true;try{const data=await api('action',body);applyResult(data);closeModal();render();toast(message)}catch(e){const notice=document.getElementById('review-reason-error');if(notice){notice.textContent=e.message;notice.classList.remove('hidden')}toast(e.message)}finally{busy=false;updateBusy()}}
function updateBusy(){
 const lock=busy||conversationLoading;
 document.querySelectorAll('#profile,#chat-form button,#chat-form textarea,.suggestions button,#chat-history button,.chat-history-toggle,#places-form input,#places-form select,#places-form button').forEach(el=>el.disabled=lock||(el.closest('#places-form')&&el.tagName==='BUTTON'&&!(placesUi.provider==='local'?ai.places?.localReady:ai.places?.ready)))
}async function switchProfile(value){if(!demoIdentities){toast('当前为公开访问，不能切换演示身份。');return}if(busy)return;try{resetUserScopedState();applyResult(await api('session',{profile:value}));closeModal();render();toast('已切换至'+me().label)}catch(e){toast(e.message);render()}}
async function boot(){try{const params=new URLSearchParams(location.search),wanted=params.get('profile'),page=params.get('page');applyResult(await api('state'));if(demoIdentities&&wanted&&Object.hasOwn(profiles,wanted))applyResult(await api('session',{profile:wanted}));if(wanted||page){if(page&&['home','gallery','board','help','mine','chat','upload','team','kb','admin'].includes(page))history.replaceState(null,'',location.pathname+'#'+page);else history.replaceState(null,'',location.pathname+(location.hash||''))}if(!location.hash||location.hash==='#')history.replaceState(null,'','#home');menuOpen=defaultMenuOpen();startBoardPolling();render()}catch(e){document.getElementById('app').innerHTML='<main class="panel lock-page"><h1>请启动第二步本地服务</h1><p>'+(/Mac/i.test(navigator.platform||navigator.userAgent)?'在终端进入项目文件夹运行 <code>node server.cjs</code>，或双击“打开原型.command”':'双击项目文件夹内的“打开原型.cmd”')+'，再访问 '+esc(location.origin)+'。</p><p>'+esc(e.message)+'</p></main>'}}

let currentProfile='student',category='全部',query='',reviewTab='docs',teamTab='agents',docSourceFilter='全部',docAgeFilter='全部',publishedFoldOpen=false;
let kbTab='pending',kbAgentFilter='全部',kbCategoryFilter='全部',kbQuery='';
const me=()=>profiles[currentProfile];
const accountRole=()=>account&&['super_admin','reviewer','user'].includes(account.role)?account.role:'user';
const isSuperAdminUI=()=>me().role==='admin'||accountRole()==='super_admin';
const isReviewerUI=()=>isSuperAdminUI()||accountRole()==='reviewer';
const isStudent=()=>me().role==='student'&&!isReviewerUI();
const canKbUI=()=>isReviewerUI()||me().role==='team';
const homePage=()=>isStudent()?'chat':'gallery';
const teamProfile={name:'校集团队',lens:'校园助手',blurb:'生活、办事和学习都在这个工作台。打开已上线助手，或到「知识库审核」上传资料。',home:'校集团队一个入口，负责生活、办事和学习。',heroEye:'校集团队',heroTitle:'生活、办事和学习，在同一工作台',heroBody:'已上线的助手可以直接打开。草稿集中在这里提交审核。',emptyAgents:'还没有助手。创建一个，覆盖校园生活、办事或学习。',emptyDocs:'暂时没有关联资料。到「知识库审核」上传并整理资料。',emptySearch:'没有找到相关助手。草稿在团队工作台，也可以换个分类。',guideEye:'一个入口',guideTitle:'生活、办事和学习',guide:'同一支校集团队维护这三类助手。下面可以直接打开、处理草稿，或到「知识库审核」上传和整理资料。',contribute:'知识库审核',contributeHint:'生活、办事和学习助手都可以提交。',prompts:[{id:'life',q:'图书馆几点开放？'},{id:'affairs',q:'校园一卡通丢了怎么办？'},{id:'study',q:'课程复习怎么安排？'}]};
const ours=a=>a&&(a.team==='t1'||a.team==='t2');
const teamPack=()=>me().role==='team'?teamProfile:null;
const teamName=id=>id?'校集团队':'';
const productCrumb=()=>me().role==='team'?teamProfile.name:'TDHub';
const statusLabel={draft:'草稿',pending:'待审核',published:'已上线',approved:'已入库',rejected:'已驳回',offline:'已下架'};
const sourceKindLabel={official:'官方信息',experience:'个人信息',unknown:'未确认'};
const DOC_SOURCE_FILTERS=[['official','官方信息'],['experience','个人信息'],['unknown','未确认'],['','来源未填写']];
const docAgeOptions=[['全部','全部'],['3','超过 3 个月未更新'],['6','超过 6 个月未更新'],['missing','未填采集日期']];
const badge=s=>`<span class="tag ${['published','approved'].includes(s)?'green':s==='pending'?'amber':s==='rejected'?'red':''}">${statusLabel[s]||s}</span>`;
function toast(t){const el=document.getElementById('toast');el.textContent=t;el.classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('visible'),3500)}
function route(){const parts=location.hash.slice(1).split('/');if(parts[0]==='collect'){history.replaceState(null,'','#upload');parts[0]='upload'}return {page:['home','gallery','board','help','mine','chat','upload','team','kb','admin','login'].includes(parts[0])?parts[0]:homePage(),id:parts[1]||'affairs',source:parts[2]==='gallery'?'gallery':'',fromAi:parts[3]==='ai'}}
function go(page,id,source,fromAi){const hash='#'+page+(id?'/'+id:'')+(source?'/'+source:'')+(fromAi?'/ai':'');if(location.hash===hash)render();else location.hash=hash}
const titles={home:'TDHub',gallery:'找助手',board:'互助通达',help:'求助通达',mine:'我的求助',chat:'校园助手',upload:'资料贡献',team:'团队工作台',kb:'知识库审核',admin:'审核管理',login:'登录'};
function pageTitle(r){
 if(r.page==='chat'){const a=state.agents.find(a=>a.id===r.id&&a.status==='published');return a?chatDisplayName(a,r.source):'校园助手'}
 return titles[r.page]||'TDHub';
}
function profileSelect(){if(!demoIdentities)return '';return `<select id="profile" aria-label="切换演示身份">${Object.entries(profiles).map(([k,p])=>`<option value="${k}" ${currentProfile===k?'selected':''}>${p.label}</option>`).join('')}</select>`}
function accountControls(){return account?`<span class="tag blue">${esc(account.displayName||'同学')}</span>`:`<button class="btn small" type="button" data-action="auth-open">登录</button>`}
function navLinks(page,id,source){
 const items=[['chat','chat','通达AI',false],['board','board','互助通达',false],['help','help','求助通达',false],['mine','file','我的求助',false],['gallery','grid','助手团',true]];
 if(isStudent())items.push(['upload','upload','资料贡献',true]);
 if(!isStudent())items.push(['team','team','团队工作台',false]);
 if(canKbUI())items.push(['kb','book','知识库审核',false]);
 if(isReviewerUI())items.push(['admin','shield','审核管理',false]);
 return items.map(([p,i,l,quiet])=>{
  const extra=isStudent()&&quiet?' quiet':'';
  const active=(p===page&&(p!=='chat'||(id==='affairs'&&source!=='gallery')))||(p==='gallery'&&page==='chat'&&(id!=='affairs'||source==='gallery'));
  const href=p==='chat'?'#chat/affairs':'#'+p;
  return `<a class="nav-link${active?' active':''}${extra}" href="${href}" ${active?'aria-current="page"':''}>${icon(i)}${l}</a>`;
 }).join('');
}
const THEME_KEY='campus-theme';
const THEMES=[{id:'light',name:'浅色主题',hint:'目前的默认外观'},{id:'deepblue',name:'深蓝主题',hint:'深蓝底，适合长时间浏览'}];
let theme='light',themePanelOpen=false;
function storedTheme(){
 try{return typeof localStorage!=='undefined'&&localStorage.getItem(THEME_KEY)==='deepblue'?'deepblue':'light'}catch{return 'light'}
}
function applyTheme(){
 const root=document.documentElement;
 if(!root||!root.setAttribute)return;
 root.setAttribute('data-theme',theme);
}
function themeName(id){return (THEMES.find(t=>t.id===id)||THEMES[0]).name}
function setTheme(id){
 theme=id==='deepblue'?'deepblue':'light';
 try{if(typeof localStorage!=='undefined')localStorage.setItem(THEME_KEY,theme)}catch{}
 applyTheme();
}
theme=storedTheme();applyTheme();
/* 新手引导：登录后首次进入平台时逐项介绍主要功能，可跳过；「通用 → 新手引导」随时重看。 */
const TOUR_KEY='campus-tour-v1';
const TOUR_PAGES=['gallery','board','help','mine','upload','team','kb','admin','chat'];
let tour={active:false,index:0,steps:[],forcedMenu:false,root:null,pageHops:0};
function tourStored(){
 try{return typeof localStorage!=='undefined'&&localStorage.getItem(TOUR_KEY)==='done'}catch{return false}
}
function tourMark(){try{if(typeof localStorage!=='undefined')localStorage.setItem(TOUR_KEY,'done')}catch{}}
function tourTarget(sel){
 try{return typeof document.querySelector==='function'?document.querySelector(sel):null}catch{return null}
}
function tourSteps(){
 const list=[
  {title:'欢迎来到TDHub',text:'花 1 分钟带你认识平台的主要功能。随时可以点「跳过引导」，以后也能在顶栏右侧「通用 → 新手引导」里重看。'},
  {title:'通达AI',text:'你的智能校园助手：校园生活、学习、办事的问题都能直接问。它会先查学校本地知识库，找不到再联网搜索。',target:'.td-seg-btn[href="#chat/affairs"]'},
  {title:'直接提问',text:'在底部输入框写问题，按 Enter 或点右侧箭头发送。回答仅供参考，重要事项请以学校最新通知为准。',target:'#chat-form textarea',page:'chat'},
  {title:'对话历史',text:'点顶栏左侧的「历史」按钮可以展开或收起对话历史，翻看以前的对话，也能新建对话、删除旧对话。',target:'.td-sb-toggle',page:'chat'},
  {title:'助手团',text:'点右上角头像打开菜单，进入「全部助手团」：校园生活、校园学习、校园办事三个专项助手，只依据各自领域已审核的资料回答。',target:'summary.td-me'},
  {title:'互助通达',text:'看看同学们发布了哪些求助，点开一条就能了解情况、回应帮忙。',target:'.td-seg-btn[href="#board"]'},
  {title:'求助通达',text:'点顶栏「求助通达」进入求助页面，也可以点右上角「发布求助」弹出登记表单。可以设置生效时段，发布后在顶栏「我的求助」查看进展和同学私信。',target:'.td-seg-btn[href="#help"]'}
 ];
 if(isStudent())list.push({title:'资料贡献',text:'提交一份校园资料，经校集团队或管理员审核通过后加入知识库，帮到更多同学。',target:'.td-seg-btn[href="#upload"]'});
 else{
  list.push({title:'团队工作台',text:'在团队工作台创建和维护自己的 Agent，查看关联资料与审核进度。',target:'.td-seg-btn[href="#team"]'});
  list.push({title:'知识库审核',text:'审核同学提交的资料，通过后进入知识库，供助手检索和引用。',target:'.td-seg-btn[href="#kb"]'});
 }
 if(isReviewerUI())list.push({title:'审核管理',text:'在审核管理里处理助手上线、资料复审和账号事务。',target:'.td-seg-btn[href="#admin"]'});
 list.push({title:'通用与头像',text:'顶栏右侧「通用」可以切换浅色/深蓝主题、重新查看新手引导、退出登录；右上角头像可以修改昵称和头像，也能进入全部助手团。',target:'.sidebar-general-title'});
 return list;
}
function tourRoot(){
 if(tour.root)return tour.root;
 const body=typeof document!=='undefined'?document.body:null;
 if(!body||typeof document.createElement!=='function'||typeof body.appendChild!=='function')return null;
 let el=typeof document.getElementById==='function'?document.getElementById('tour-root'):null;
 if(!el){el=document.createElement('div');el.id='tour-root';el.className='tour-root is-hidden';body.appendChild(el)}
 tour.root=el;
 return el;
}
function tourPlace(){
 const st=tour.steps[tour.index];
 if(!st||typeof document.getElementById!=='function')return;
 const spot=document.getElementById('tour-spot'),card=document.getElementById('tour-card');
 if(!spot||!card||!spot.style||!card.style)return;
 const vw=Number(window.innerWidth)||0,vh=Number(window.innerHeight)||0;
 const target=st.target?tourTarget(st.target):null;
 const rect=target&&typeof target.getBoundingClientRect==='function'?target.getBoundingClientRect():null;
 if(!rect||!vw||!vh||(!rect.width&&!rect.height)){
  spot.className='tour-spot is-static';spot.style.cssText='';
  card.className='tour-card is-center';card.style.cssText='';
  return;
 }
 const pad=6;
 spot.className='tour-spot';
 spot.style.left=Math.max(4,rect.left-pad)+'px';
 spot.style.top=Math.max(4,rect.top-pad)+'px';
 spot.style.width=Math.max(0,rect.width+pad*2)+'px';
 spot.style.height=Math.max(0,rect.height+pad*2)+'px';
 if(vw<900){card.className='tour-card is-bottom';card.style.cssText='';return}
 const w=Math.min(320,Math.max(200,vw-28));
 card.className='tour-card';
 card.style.cssText='';
 card.style.width=w+'px';
 const h=Number(card.offsetHeight)||190;
 let left=st.aside?rect.right+16:Math.min(rect.left,vw-w-14);
 left=Math.min(Math.max(14,left),Math.max(14,vw-w-14));
 let top=rect.top-8;
 if(st.aside){if(top+h>vh-14)top=Math.max(14,vh-h-14)}
 else{
  const below=rect.bottom+16,above=rect.top-h-16;
  top=below+h<=vh-14?below:(above>=14?above:Math.max(14,vh-h-14));
 }
 card.style.left=left+'px';
 card.style.top=Math.max(14,top)+'px';
}
function tourPaint(){
 const root=tourRoot(),st=tour.steps[tour.index];
 if(!root||!st)return;
 const total=tour.steps.length,last=tour.index>=total-1;
 root.className='tour-root';
 root.setAttribute('role','dialog');
 root.setAttribute('aria-modal','true');
 root.setAttribute('aria-label','新手引导');
 root.innerHTML='<div class="tour-spot is-static" id="tour-spot" aria-hidden="true"></div><section class="tour-card is-center" id="tour-card"><button type="button" class="tour-skip" data-action="tour-skip">跳过引导</button><p class="tour-count">'+(tour.index+1)+' / '+total+'</p><h2 class="tour-title">'+esc(st.title)+'</h2><p class="tour-text">'+esc(st.text)+'</p><div class="tour-actions">'+(tour.index>0?'<button type="button" class="btn small" data-action="tour-prev">上一步</button>':'')+'<button type="button" class="btn primary small" data-action="tour-next">'+(last?'完成':'下一步')+'</button></div></section>';
 const app=typeof document.getElementById==='function'?document.getElementById('app'):null;
 if(app&&typeof app.setAttribute==='function')app.setAttribute('inert','');
 tourPlace();
}
function tourApply(){
 if(!tour.active)return;
 const st=tour.steps[tour.index];
 if(!st)return tourFinish(true);
 if(st.page&&route().page!==st.page&&tour.pageHops<3){tour.pageHops++;go(st.page,'affairs');return}
 tour.pageHops=0;
 if(st.target&&!tourTarget(st.target)){
  tour.index++;
  if(tour.index>=tour.steps.length)return tourFinish(true);
  return tourApply();
 }
 const wantMenu=!!st.aside&&!navDocked();
 if(wantMenu&&!menuOpen){tour.forcedMenu=true;setMenu(true);if(typeof setTimeout==='function')setTimeout(()=>{if(tour.active)tourPlace()},380)}
 else if(!wantMenu&&tour.forcedMenu){tour.forcedMenu=false;setMenu(false);if(typeof setTimeout==='function')setTimeout(()=>{if(tour.active)tourPlace()},380)}
 tourPaint();
}
function tourMove(dir){
 if(!tour.active)return;
 const total=tour.steps.length;
 let i=tour.index+dir;
 while(i>=0&&i<total){
  const st=tour.steps[i];
  if(!st.target||(st.page&&route().page!==st.page)||tourTarget(st.target)){tour.index=i;return tourApply()}
  i+=dir;
 }
 if(i<0){tour.index=0;return tourApply()}
 return tourFinish(true);
}
function tourFinish(done){
 if(done)tourMark();
 tour.active=false;tour.index=0;tour.steps=[];tour.pageHops=0;
 const root=tour.root;
 if(root){
  root.innerHTML='';
  root.className='tour-root is-hidden';
  if(typeof root.removeAttribute==='function'){root.removeAttribute('role');root.removeAttribute('aria-modal');root.removeAttribute('aria-label')}
 }
 const app=typeof document.getElementById==='function'?document.getElementById('app'):null;
 if(app&&typeof app.removeAttribute==='function')app.removeAttribute('inert');
 if(tour.forcedMenu){tour.forcedMenu=false;setMenu(false)}
}
function tourStart(){
 if(tour.active)return;
 if(!account||account.mustChangePwd)return;
 if(!TOUR_PAGES.includes(route().page))return;
 if(!tourRoot())return;
 tour.active=true;tour.index=0;tour.steps=tourSteps();tour.pageHops=0;tour.forcedMenu=false;
 tourApply();
}
function tourAfterRender(){
 if(tour.active){
  if(!TOUR_PAGES.includes(route().page))return tourFinish(false);
  return tourApply();
 }
 if(tourStored())return;
 tourStart();
}
function sidebarGeneral(){
 const options=THEMES.map(t=>{
  const current=theme===t.id;
  return `<button type="button" class="theme-option${current?' is-current':''}" data-action="theme-set" data-value="${t.id}" aria-pressed="${current?'true':'false'}"><span class="theme-swatch swatch-${t.id}" aria-hidden="true"></span><span class="theme-option-text"><strong>${t.name}</strong><small>${t.hint}</small></span>${current?icon('check'):''}</button>`;
 }).join('');
 const panel=themePanelOpen?`<div class="theme-panel" id="theme-panel"><p class="theme-panel-label">主题外观</p>${options}</div>`:'';
 const logout=account?`<button type="button" class="nav-link sidebar-logout" data-action="auth-logout">${icon('logout')}<span>退出登录</span></button>`:'';
 const tourBtn=`<button type="button" class="nav-link sidebar-tour" data-action="tour-start">${icon('help')}<span>新手引导</span></button>`;
 return `<div class="sidebar-general"><button type="button" class="nav-title sidebar-general-title" data-action="theme-panel" aria-expanded="${themePanelOpen?'true':'false'}" aria-controls="theme-panel">${icon('gear')}<span>通用</span><span class="sidebar-general-caret" aria-hidden="true">${icon('chev')}</span></button><div class="sidebar-general-pop">${panel}<nav class="nav sidebar-general-list" aria-label="通用">${tourBtn}${logout}</nav></div></div>`;
}
function sidebarFoot(){
 if(isStudent())return `<div class="sidebar-bottom"><p class="sidebar-note">南邮通达学院</p></div>`;
 return '';
}
function avatarContent(){
 const src=listingImageUrl(account?.avatar||'');
 if(src)return `<img class="avatar-img" src="${esc(src)}" alt="">`;
 const name=String(account?.displayName||me().name||'同学').trim();
 return esc(name.slice(0,1)||'同');
}
function avatarButton(){
 const label=account?'修改昵称和头像':'登录';
 return `<button type="button" class="avatar avatar-button" data-action="open-profile" aria-label="${label}" title="${label}">${avatarContent()}</button>`;
}
function identityBar(){
 const cls='identity'+(account?' has-account':'');
 const avatar=avatarButton();
 if(isStudent()){
  const demo=demoIdentities?`<details class="more-menu"><summary>更多</summary><div class="more-panel"><p class="more-label">演示身份</p>${profileSelect()}</div></details>`:'';
  return `<div class="${cls} student-identity">${accountControls()}${demo}${avatar}</div>`;
 }
 if(!demoIdentities)return `<div class="${cls}">${accountControls()}${avatar}</div>`;
 return `<div class="${cls}">${accountControls()}<label for="profile">演示身份</label>${profileSelect()}${avatar}</div>`;
}
let menuOpen=false,enteringPlatform=false;
const NAV_DOCKED_QUERY='(min-width:1280px)';
function navDocked(){
 try{return !window.matchMedia||window.matchMedia(NAV_DOCKED_QUERY).matches}catch{return true}
}
function defaultMenuOpen(){return !!account&&navDocked()}
function setMenu(open){
 const was=menuOpen;
 menuOpen=!!open;
 const shellEl=document.querySelector?.('.shell');
 const aside=document.getElementById('site-menu');
 const btn=document.querySelector?.('.menu-square');
 if(shellEl)shellEl.classList.toggle('menu-open',menuOpen);
 if(aside){aside.classList.toggle('is-open',menuOpen);aside.setAttribute('aria-hidden',menuOpen?'false':'true')}
 if(btn){btn.setAttribute('aria-expanded',menuOpen?'true':'false');btn.setAttribute('aria-label',menuOpen?'收起菜单':'打开菜单')}
 if(!menuOpen&&was&&btn?.focus)btn.focus();
 syncPosterAutoplay(false);
}
function menuButton(){
 return `<button type="button" class="menu-square" data-action="menu" aria-expanded="${menuOpen?'true':'false'}" aria-controls="site-menu" aria-label="${menuOpen?'收起菜单':'打开菜单'}">${icon('panelExpand')}</button>`;
}
// Homepage photographs are not shipped with the app. Operators place licensed
// images in data/homepage-posters/ (gitignored). A manifest may list any count.
// Optional fields, omitted values keep the quiet per-photo default:
//   align:   left | right | center          (default rotates by photo)
//   place:   bottom | middle | top          (default bottom; narrow screens pin middle/top down)
//   measure: narrow | regular | wide        (default regular)
//   focus:   center | left | right | top | bottom
// Example, do not replace an existing manifest's text, order, or credits:
// { "posters": [
//   { "file": "01.jpg", "title": "…", "line": "…", "credit": "", "align": "left", "place": "bottom", "measure": "regular", "focus": "center" },
//   { "file": "02.jpg", "title": "…", "line": "…", "credit": "", "align": "right", "place": "bottom", "measure": "narrow", "focus": "right" },
//   { "file": "03.jpg", "title": "…", "line": "…", "credit": "", "align": "left", "place": "bottom", "measure": "wide", "focus": "left" },
//   { "file": "04.jpg", "title": "…", "line": "…", "credit": "", "align": "center", "place": "bottom", "measure": "narrow", "focus": "center" },
//   { "file": "05.jpg", "title": "…", "line": "…", "credit": "", "align": "left", "place": "middle", "measure": "regular", "focus": "center" },
//   { "file": "06.jpg", "title": "…", "line": "…", "credit": "", "align": "right", "place": "bottom", "measure": "regular", "focus": "right" }
// ] }
// Leave credit blank when the photographer is unknown. Missing files use the
// gradient frames below. Do not commit contest photographs.
const POSTER_LAYOUTS=[
 {align:'left',place:'bottom',measure:'regular',focus:'center'},
 {align:'right',place:'bottom',measure:'regular',focus:'right'},
 {align:'left',place:'bottom',measure:'wide',focus:'left'},
 {align:'center',place:'bottom',measure:'narrow',focus:'center'},
 {align:'left',place:'middle',measure:'regular',focus:'center'},
 {align:'right',place:'bottom',measure:'regular',focus:'right'}
];
const POSTER_ALIGN=new Set(['left','right','center']);
const POSTER_PLACE=new Set(['top','middle','bottom']);
const POSTER_MEASURE=new Set(['narrow','regular','wide']);
const POSTER_FOCUS=new Set(['center','left','right','top','bottom']);
function posterLayout(item,index){
 const base=POSTER_LAYOUTS[index%POSTER_LAYOUTS.length];
 const pick=(key,allowed)=>allowed.has(item?.[key])?item[key]:base[key];
 return {align:pick('align',POSTER_ALIGN),place:pick('place',POSTER_PLACE),measure:pick('measure',POSTER_MEASURE),focus:pick('focus',POSTER_FOCUS)};
}
const POSTER_FALLBACK=[
 {file:'01.jpg',title:'你的难题不必独自面对',line:'在校园里，让一次举手之劳，成为彼此的光。',tone:'dawn'},
 {file:'02.jpg',title:'身边有人，就不算独自',line:'一道身影，一次停留，都是校园里给彼此的光。',tone:'river'}
];
let posterCatalog=null,posterIndex=0,posterToken=0,posterAutoplayTimer=0;
const POSTER_AUTOPLAY_MS=5000;
function posterFileUrl(file){
 const name=String(file||'').trim();
 if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(name)||name.includes('..')||!/\.(jpe?g|png|webp|gif)$/i.test(name))return '';
 return '/homepage-posters/'+name;
}
function normalizePoster(item,index){
 const base=POSTER_FALLBACK[index]||{file:'',title:'在校园里，善意会相遇',line:'一次举手之劳，就是给彼此的光。',tone:index%2?'river':'dawn'};
 const title=String(item?.title??'').trim().slice(0,80)||base.title;
 const line=String(item?.line??'').trim().slice(0,160)||base.line;
 const credit=String(item?.credit??'').trim().slice(0,120);
 const tone=item?.tone==='river'||item?.tone==='dawn'?item.tone:base.tone;
 return {title,line,credit,image:posterFileUrl(item?.file||base.file),tone:tone==='river'?'river':'dawn',...posterLayout(item,index)};
}
function activePosters(){return posterCatalog?.length?posterCatalog:POSTER_FALLBACK.map(normalizePoster)}
function posterSlot(index,delta,length){if(!length)return 0;return ((index+delta)%length+length)%length}
async function ensurePosters(){
 if(posterCatalog)return posterCatalog;
 let items=POSTER_FALLBACK;
 try{
  const res=await fetch('/homepage-posters/manifest.json',{cache:'no-store'});
  if(res.ok){
   const data=await res.json();
   if(data&&Array.isArray(data.posters)&&data.posters.length)items=data.posters;
  }
 }catch{}
 posterCatalog=items.map(normalizePoster).filter(item=>item.title);
 if(!posterCatalog.length)posterCatalog=POSTER_FALLBACK.map(normalizePoster);
 if(posterIndex>=posterCatalog.length)posterIndex=0;
 if(typeof Image!=='undefined')for(const item of posterCatalog)if(item.image){const preload=new Image();preload.src=item.image}
 return posterCatalog;
}
function pad2(n){return String(n).padStart(2,'0')}
function motionReduced(){try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch{return false}}
function watchPosterImage(img,frame,src){
 const miss=()=>{frame.classList.add('is-fallback');frame.classList.remove('is-ready')};
 const hit=()=>{frame.classList.remove('is-fallback');frame.classList.add('is-ready')};
 img.onload=()=>{if(img.getAttribute('src')===src)hit()};
 img.onerror=()=>{if(!src||img.getAttribute('src')===src)miss()};
 if(!src){img.removeAttribute('src');miss();return}
 if(img.getAttribute('src')!==src)img.src=src;
 else if(img.complete){if(img.naturalWidth>0)hit();else miss()}
}
function paintPoster(){
 const stage=document.querySelector?.('.poster-stage');
 if(!stage)return;
 const list=activePosters();
 if(!list.length)return;
 if(posterIndex>=list.length)posterIndex=0;
 const item=list[posterIndex];
 const frame=stage.querySelector('.poster-frame');
 if(!frame)return;
 const fading=frame.classList.contains('is-fading');
 frame.className='poster-frame tone-'+item.tone+' focus-'+item.focus+(fading?' is-fading':'');
 const copy=stage.querySelector('.poster-copy');
 if(copy)copy.className='poster-copy align-'+item.align+' place-'+item.place+' measure-'+item.measure;
 const veil=stage.querySelector('.poster-veil');
 if(veil)veil.className='poster-veil place-'+item.place+' align-'+item.align;
 const title=stage.querySelector('.poster-title');
 const line=stage.querySelector('.poster-line');
 if(title)title.textContent=item.title;
 if(line)line.textContent=item.line;
 let credit=stage.querySelector('.poster-credit');
 if(item.credit){
  if(!credit){credit=document.createElement('p');credit.className='poster-credit';stage.querySelector('.poster-copy')?.appendChild(credit)}
  credit.textContent=item.credit;
 }else if(credit)credit.remove();
 const count=stage.querySelector('.poster-count');
 if(count)count.textContent=pad2(posterIndex+1)+' / '+pad2(list.length);
 stage.querySelectorAll('.poster-dot').forEach((dot,i)=>{
  const on=i===posterIndex;
  dot.classList.toggle('is-current',on);
  if(on)dot.setAttribute('aria-current','true');else dot.removeAttribute('aria-current');
 });
 const img=stage.querySelector('.poster-photo');
 if(img)watchPosterImage(img,frame,item.image);
}
function posterAutoplayHeld(){
 if(route().page!=='home')return true;
 if(document.hidden||document.visibilityState==='hidden')return true;
 return activePosters().length<2;
}
function stopPosterAutoplay(){
 if(!posterAutoplayTimer)return;
 clearTimeout(posterAutoplayTimer);
 posterAutoplayTimer=0;
}
function syncPosterAutoplay(restart){
 if(route().page!=='home'){posterToken++;stopPosterAutoplay();return}
 if(posterAutoplayHeld()){stopPosterAutoplay();return}
 if(posterAutoplayTimer&&!restart)return;
 stopPosterAutoplay();
 posterAutoplayTimer=setTimeout(()=>{
  posterAutoplayTimer=0;
  if(posterAutoplayHeld())return;
  shiftPoster(1);
 },POSTER_AUTOPLAY_MS);
}
function shiftPoster(delta){
 const list=activePosters();
 if(!list.length)return;
 posterIndex=posterSlot(posterIndex,delta,list.length);
 const frame=document.getElementById('poster-frame');
 if(!frame||motionReduced()){paintPoster();syncPosterAutoplay(true);return}
 const token=++posterToken;
 frame.classList.add('is-fading');
 setTimeout(()=>{
  if(token!==posterToken)return;
  paintPoster();
  const next=document.getElementById('poster-frame');
  if(!next)return;
  requestAnimationFrame(()=>requestAnimationFrame(()=>next.classList.remove('is-fading')));
 },220);
 syncPosterAutoplay(true);
}
function coarsePointer(){
 try{return !!(window.matchMedia&&window.matchMedia('(hover: none) and (pointer: coarse)').matches)}catch{return false}
}
function entrySplash(){
 const list=activePosters();
 const item=list[posterIndex]||list[0];
 // 触屏没有「任意键」这一概念，提示只提轻触；其余设备同时提示点击与键盘。
 const prompt=coarsePointer()?'轻触屏幕进入平台':'点击任意处，或按任意键进入平台';
 return `<section class="poster-stage entry-stage" aria-roledescription="轮播" aria-label="平台入口"><div class="poster-frame tone-${item.tone} focus-${item.focus}" id="poster-frame"><img class="poster-photo" alt="" draggable="false" ${item.image?`src="${esc(item.image)}"`:''}><div class="poster-veil place-bottom align-center" aria-hidden="true"></div><button type="button" class="poster-hit" data-action="enter-platform" aria-label="进入平台"></button><p class="entry-prompt">${prompt}</p></div></section>`;
}
function tdBrandSvg(){
 return '<svg width="20" height="20" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><g fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round"><path d="M16 16 16 7.4M16 16 8.5 20.5M16 16 23.5 20.5"/></g><circle cx="16" cy="16" r="3.4" fill="white"/><circle cx="16" cy="6.8" r="2.6" fill="white"/><circle cx="8" cy="21" r="2.6" fill="white"/><circle cx="24" cy="21" r="2.6" fill="white"/><circle cx="16" cy="16" r="1.4" fill="var(--fin-brand-500)"/></svg>';
}
function tdTopbar(r){
 const galleryEntry=r.page==='gallery'||(r.page==='chat'&&(r.id!=='affairs'||r.source==='gallery'));
 const onAi=r.page==='chat'&&!galleryEntry;
 const onBoard=r.page==='board',onHelp=r.page==='help',onMine=r.page==='mine';
 const onContrib=r.page==='upload';
 const onTeam=r.page==='team';
 const onKb=r.page==='kb';
 const onAdmin=r.page==='admin';
 const sbOpen=chatV2On(r)&&(historyNarrow()?historyOpen:!historyCollapsed);
 const sbBtn=chatV2On(r)?`<button type="button" class="td-sb-toggle" data-action="toggle-ai-sidebar" aria-expanded="${sbOpen?'true':'false'}" aria-label="${sbOpen?'收起历史对话':'展开历史对话'}"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/></svg><span class="tip">${sbOpen?'收起历史对话':'展开历史对话'}</span></button>`:'';
 const segItems=[
  {href:'#chat/affairs',active:onAi,label:'问 AI',svg:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/></svg>'},
  {href:'#board',active:onBoard,label:'互助通达',svg:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'},
  {href:'#help',active:onHelp,label:'求助通达',svg:icon('board')},
  {href:'#mine',active:onMine,label:'我的求助',svg:icon('file')}
 ];
 if(isStudent()){
  segItems.push({href:'#upload',active:onContrib,label:'资料贡献',svg:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="m9 15 3-3 3 3"/></svg>'});
 }else{
  segItems.push({href:'#team',active:onTeam,label:'团队工作台',svg:icon('team')});
  if(canKbUI())segItems.push({href:'#kb',active:onKb,label:'知识库审核',svg:icon('book')});
  if(isReviewerUI())segItems.push({href:'#admin',active:onAdmin,label:'审核管理',svg:icon('shield')});
 }
 const seg=`<nav class="td-seg${segItems.length>=4?' compact':''}" role="tablist" aria-label="主导航">${segItems.map(it=>`<a class="td-seg-btn${it.active?' active':''}" href="${it.href}" ${it.active?'aria-current="page"':''}>${it.svg}<span>${it.label}</span></a>`).join('')}</nav>`;
 const displayName=account?.displayName||me().name||'同学';
 const roleBadge=isSuperAdminUI()?'管理员':me().role==='team'?'团队':account?'同学':'演示';
 const roleLinks=[];
 roleLinks.push(`<a class="td-me-link${galleryEntry?' active':''}" href="#gallery"${galleryEntry?' aria-current="page"':''}>${icon('grid')}<span>全部助手团</span></a>`);
 if(!isStudent())roleLinks.push(`<a class="td-me-link${r.page==='team'?' active':''}" href="#team">${icon('team')}<span>团队工作台</span></a>`);
 if(canKbUI())roleLinks.push(`<a class="td-me-link${r.page==='kb'?' active':''}" href="#kb">${icon('book')}<span>知识库审核</span></a>`);
 if(isReviewerUI())roleLinks.push(`<a class="td-me-link${r.page==='admin'?' active':''}" href="#admin">${icon('shield')}<span>审核管理</span></a>`);
 const accountActs=account
  ?`<button type="button" class="td-me-link" data-action="open-profile">${icon('gear')}<span>修改昵称和头像</span></button><button type="button" class="td-me-link danger" data-action="auth-logout">${icon('logout')}<span>退出登录</span></button>`
  :`<button type="button" class="td-me-link" data-action="auth-open">登录</button>`;
 const demoBlock=demoIdentities?`<div class="td-me-demo"><label for="profile">切换演示身份</label>${profileSelect()}</div>`:'';
 const meMenu=`<details class="td-me-menu"><summary class="td-me" aria-label="账号与菜单"><span class="td-avatar">${avatarContent()}</span><span class="td-me-name">${esc(displayName)}</span><span class="td-me-tag">${esc(roleBadge)}</span></summary><div class="td-me-panel"><div class="td-me-head"><strong>${esc(displayName)}</strong><small>${account?'已登录账号':(demoIdentities?esc(me().label):'未登录')}</small></div><div class="td-me-group">${roleLinks.join('')}</div><div class="td-me-group">${accountActs}</div>${demoBlock}</div></details>`;
 const general=sidebarGeneral();
 const postBtn=`<button type="button" class="td-btn td-btn-primary" data-action="open-publish-help"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>发布求助</span></button>`;
 return `<header class="td-topbar"><div class="td-brand-cluster">${sbBtn}<a class="td-brand" href="#home" aria-label="TDHub 首页"><span class="td-brand-mark" aria-hidden="true">${tdBrandSvg()}</span><span class="td-brand-name">TDHub</span><span class="td-brand-sub">同学互助</span></a></div>${seg}<div class="td-top-actions">${general}${postBtn}${meMenu}</div></header>`;
}
function shell(content){
 const r=route();
 const entry=r.page==='home';
 const plain=r.page==='login';
 const chrome=!entry&&!plain;
 const v2=chatV2On(r);
 const sbOpen=v2&&(historyNarrow()?historyOpen:!historyCollapsed);
 if(!chrome)return `<div class="shell${entry?' shell-home':''}${plain?' shell-plain':''}"><div class="main"><main class="content" id="main-content">${content}</main></div></div>`;
 return `<div class="td-shell${v2?' on-ai':''}${sbOpen?' sb-open':''}">${tdTopbar(r)}<main class="td-main${v2?' td-main-ai':''}" id="main-content">${content}</main></div>`;
}
function heading(eye,title,sub,action=''){return `<div class="page-heading"><div>${eye?`<div class="eyebrow">${eye}</div>`:''}<h1>${title}</h1><p>${sub}</p></div>${action}</div>`}
function gallery(){const pack=teamPack();const items=state.agents.filter(a=>a.status==='published'&&(category==='全部'||a.category===category)&&(!query||[a.name,a.description,teamName(a.team)].some(v=>v.includes(query))));return `${heading('','你的校园问题，从这里开始',pack?`${esc(pack.home)} 也可以先挑一个已上线助手。`:'挑一个校园助手，直接问就行。',`<button class="btn" data-action="nav" data-page="${isStudent()?'upload':'kb'}">${icon('plus')}${isStudent()?'贡献一份资料':'知识库审核'}</button>`)}<div class="toolbar"><div class="chips" role="group" aria-label="助手分类">${['全部','校园生活','学习资料','学校事务'].map(c=>`<button class="chip ${category===c?'active':''}" data-action="category" data-value="${c}">${c==='全部'?'全部助手':c}</button>`).join('')}</div><label class="search">${icon('search')}<input id="search" aria-label="搜索助手或团队" placeholder="搜索助手或团队" value="${esc(query)}"></label></div><div class="section-heading"><h2>发现校园助手</h2><span>${items.length} 个已上线助手</span></div><div class="cards">${items.map(a=>`<article class="agent-card"><div class="card-top"><div class="agent-icon ${a.color}">${icon(a.icon)}</div><span class="tag green">已审核上线</span></div><h3>${esc(a.name)}</h3><p>${esc(a.description)}</p><div><span class="tag">${a.category}</span></div><div class="team-line">${icon('team')}${teamName(a.team)}</div><div class="card-foot"><small>${state.docs.filter(d=>d.agent===a.id&&d.status==='approved').length} 份已审核资料</small><button class="btn text small" data-action="chat" data-id="${a.id}" data-source="gallery">开始对话 ${icon('arrow')}</button></div></article>`).join('')}</div>${!items.length?`<div class="empty"><p>${pack?esc(pack.emptySearch):'没有找到相关助手，试试其他分类或关键词。'}</p></div>`:''}<div class="bottom-note"><span>${icon('shield')} 回答仅供参考</span><span>${isStudent()?'重要事项请以学校最新通知为准':'公开资料与演示资料均经审核 · '+aiStatusNote()}</span></div>`}
function shanghaiParts(ms){
 try{
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
  return {year:parts.year,month:parts.month,day:parts.day,hour:parts.hour,minute:parts.minute};
 }catch(e){
  const d=new Date(ms+8*3600000),p=n=>String(n).padStart(2,'0');
  return {year:String(d.getUTCFullYear()),month:p(d.getUTCMonth()+1),day:p(d.getUTCDate()),hour:p(d.getUTCHours()),minute:p(d.getUTCMinutes())};
 }
}
function clockInputValue(ms){const p=shanghaiParts(ms);return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute}
function dateKeyPlus(key,days){
 const [y,m,d]=String(key||'').split('-').map(Number);
 const dt=new Date(Date.UTC(y,m-1,d)+days*86400000),p=n=>String(n).padStart(2,'0');
 return dt.getUTCFullYear()+'-'+p(dt.getUTCMonth()+1)+'-'+p(dt.getUTCDate());
}
const LISTING_IMAGE_RE=/^\/api\/board\/images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|gif|webp|bmp|ico|avif)$/;
const BOARD_IMAGE_DIB=new Set([12,16,40,52,56,64,108,124]);
let boardPreviewUrls=[];
function listingImageUrl(value){
 const url=String(value&&typeof value==='object'?(value.url||value.image||''):value||'');
 return LISTING_IMAGE_RE.test(url)?url:'';
}
function listingImageUrls(value){
 const urls=[];
 const push=raw=>{
  const url=listingImageUrl(typeof raw==='string'?raw:'');
  if(url&&!urls.includes(url))urls.push(url);
 };
 if(Array.isArray(value)){for(const item of value)push(item);return urls}
 if(value&&typeof value==='object'){
  if(Array.isArray(value.images))for(const item of value.images)push(typeof item==='string'?item:String(item&&item.url||''));
  push(value.image||value.url||'');
  return urls;
 }
 push(value);
 return urls;
}
function listingThumb(value){
 const urls=listingImageUrls(value);
 if(!urls.length)return '';
 return '<div class="listing-shots">'+urls.map(url=>'<a class="listing-shot" href="'+esc(url)+'" target="_blank" rel="noopener"><img class="listing-thumb" src="'+esc(url)+'" alt="登记图片"></a>').join('')+'</div>';
}
function boardAscii(bytes,start,end){
 let text='';
 for(let i=start;i<end&&i<bytes.length;i++)text+=String.fromCharCode(bytes[i]);
 return text;
}
function boardU32(bytes,offset){return bytes[offset]+bytes[offset+1]*256+bytes[offset+2]*65536+bytes[offset+3]*16777216}
function boardU32be(bytes,offset){return bytes[offset]*16777216+bytes[offset+1]*65536+bytes[offset+2]*256+bytes[offset+3]}
function sniffBoardImage(bytes,fileSize){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]);
 const size=Number.isFinite(fileSize)?fileSize:b.length;
 if(b.length<12||size<12)return '';
 if(b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF)return 'image/jpeg';
 if(b.length>=8&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47&&b[4]===0x0D&&b[5]===0x0A&&b[6]===0x1A&&b[7]===0x0A)return 'image/png';
 const head=boardAscii(b,0,6);
 if(head==='GIF87a'||head==='GIF89a')return 'image/gif';
 if(boardAscii(b,0,4)==='RIFF'&&boardAscii(b,8,12)==='WEBP')return 'image/webp';
 if(b.length>=12&&b[0]===0x00&&b[1]===0x00&&b[2]===0x01&&b[3]===0x00)return 'image/x-icon';
 if(b.length>=26&&boardAscii(b,0,2)==='BM'){
  const offset=boardU32(b,10),dib=boardU32(b,14);
  if(offset>=14&&offset<=size&&BOARD_IMAGE_DIB.has(dib)&&size>=14+dib)return 'image/bmp';
 }
 if(b.length>=16&&boardAscii(b,4,8)==='ftyp'){
  const box=boardU32be(b,0);
  if(box>=16){
   const end=Math.min(b.length,box);
   for(let i=8;i+4<=end;i+=4){
    const brand=boardAscii(b,i,i+4);
    if(brand==='avif'||brand==='avis')return 'image/avif';
   }
  }
 }
 return '';
}
async function readFileHead(file,count){
 const n=Math.min(file.size||0,count);
 if(file&&typeof file.slice==='function'){
  const blob=file.slice(0,n);
  if(blob&&typeof blob.arrayBuffer==='function')return new Uint8Array(await blob.arrayBuffer());
 }
 if(file&&typeof file.arrayBuffer==='function')return new Uint8Array(await file.arrayBuffer()).slice(0,n);
 return new Uint8Array();
}
async function classifyBoardFile(file){
 if(!file||typeof file.size!=='number'||file.size<12||file.size>BOARD_IMAGE_MAX)return '';
 return sniffBoardImage(await readFileHead(file,256),file.size);
}
function clearBoardImagePreview(){
 for(const url of boardPreviewUrls){try{URL.revokeObjectURL(url)}catch{}}
 boardPreviewUrls=[];
 const box=document.getElementById('board-image-preview');
 if(!box)return;
 if(typeof box.replaceChildren==='function')box.replaceChildren();
 else box.textContent='';
}
function renderBoardImagePreview(files){
 const box=document.getElementById('board-image-preview');
 clearBoardImagePreview();
 if(!box||typeof URL==='undefined'||typeof URL.createObjectURL!=='function')return;
 for(const file of files){
  let url='';
  try{url=URL.createObjectURL(file)}catch{url=''}
  if(!url)continue;
  boardPreviewUrls.push(url);
  const img=document.createElement('img');
  img.className='listing-thumb';
  img.alt='图片预览';
  img.src=url;
  box.appendChild(img);
 }
}
function setBoardDay(value){
 const hidden=document.getElementById('board-window-day');
 if(hidden)hidden.value=value;
 document.querySelectorAll('[data-action="board-day"]').forEach(btn=>btn.classList.toggle('active',btn.dataset.value===value));
 const date=document.getElementById('board-date');
 if(date)date.value=(value==='today'||value==='tomorrow')?'':value;
 if(value!=='today')setBoardHoursActive(null);computeWindowPreview();
}
function setBoardMode(mode){
 const long=mode==='long';
 const span=document.getElementById('board-span');
 if(span)span.classList.toggle('hidden',long);
 const longNote=document.getElementById('board-long-note');
 if(longNote)longNote.classList.toggle('hidden',!long);
 ['board-start-time','board-end-time'].forEach(id=>{
  const el=document.getElementById(id);
  if(!el)return;
  el.required=!long;
  el.disabled=long;
 });
}
function setBoardHoursActive(hours){
 document.querySelectorAll('[data-action="board-hours"]').forEach(btn=>btn.classList.toggle('active',Number(btn.dataset.value)===hours));
}
function updateBoardHoursNote(text){
 const note=document.getElementById('board-hours-note');
 if(note)note.textContent=text;
}
function applyBoardHours(n){
 const hours=+n;
 if(![2,4,8,24].includes(hours))return;
 setBoardMode('span');
 const radio=document.querySelector('#board-form input[name="windowMode"][value="span"]');
 if(radio)radio.checked=true;
 const start=Date.now(),end=start+hours*3600000;
 const s=shanghaiParts(start),e=shanghaiParts(end);
 const startEl=document.getElementById('board-start-time'),endEl=document.getElementById('board-end-time');
 if(startEl)startEl.value=s.hour+':'+s.minute;
 if(endEl)endEl.value=e.hour+':'+e.minute;
 setBoardDay('today');
 setBoardHoursActive(hours);
 if(startEl&&endEl)updateBoardHoursNote('已设为 '+hours+' 小时：'+startEl.value+'—'+endEl.value+(hours===24?'（次日）':''));
}
function boardDateKeyOf(ms){
 const p=shanghaiParts(ms);
 return p.year+'-'+p.month+'-'+p.day;
}
function boardDateKey(l){
 const ms=Date.parse(l&&l.createdAt||'');
 return Number.isFinite(ms)?boardDateKeyOf(ms):'';
}
function boardTodayKey(){return boardDateKeyOf(Date.now())}
function boardDateLabel(key){
 const today=boardTodayKey();
 if(key===today)return '今天';
 if(key===dateKeyPlus(today,-1))return '昨天';
 const parts=String(key||'').split('-');
 if(parts.length!==3)return '日期未知';
 const y=parts[0],m=Number(parts[1]),d=Number(parts[2]);
 return (y===today.slice(0,4)?'':y+'年')+m+'月'+d+'日';
}
function boardCreatedLabel(l){
 const ms=Date.parse(l&&l.createdAt||'');
 if(!Number.isFinite(ms))return '';
 const p=shanghaiParts(ms);
 return p.month+'-'+p.day+' '+p.hour+':'+p.minute;
}
function boardFilteredListings(list){
 const rows=Array.isArray(list)?list:[];
 if(boardDateFilter==='today'){const today=boardTodayKey();return rows.filter(l=>boardDateKey(l)===today)}
 if(boardDateFilter==='week'){const cutoff=dateKeyPlus(boardTodayKey(),-6);return rows.filter(l=>{const key=boardDateKey(l);return key&&key>=cutoff})}
 if(boardDateFilter==='custom'&&boardDateCustom)return rows.filter(l=>boardDateKey(l)===boardDateCustom);
 return rows;
}
function boardDateGroups(list){
 const keys=[],map=new Map();
 for(const l of list){
  const key=boardDateKey(l)||'unknown';
  if(!map.has(key)){map.set(key,[]);keys.push(key)}
  map.get(key).push(l);
 }
 keys.sort((a,b)=>a==='unknown'?1:b==='unknown'?-1:b.localeCompare(a));
 return keys.map(key=>({
  key,label:key==='unknown'?'日期未知':boardDateLabel(key),
  rows:map.get(key).slice().sort((a,b)=>(a.resolution==='solved'?1:0)-(b.resolution==='solved'?1:0))
 }));
}
function boardDateFilterBar(){
 const chips=[['all','全部日期'],['today','今天'],['week','近 7 天']];
 return '<div class="board-date-bar" role="group" aria-label="按发布日期筛选">'+
  '<span class="board-date-label" style="font-size:12.5px;color:var(--td-muted,var(--muted,#64748b));white-space:nowrap">发布日期筛选：</span>'+
  chips.map(([value,label])=>'<button type="button" class="chip '+(boardDateFilter===value?'active':'')+'" data-action="board-date-filter" data-value="'+value+'">'+label+'</button>').join('')+
  '<label class="board-date-pick" for="board-date-filter">按指定日期筛选<input id="board-date-filter" type="date" value="'+esc(boardDateCustom)+'"></label>'+
  (boardDateFilter==='custom'&&boardDateCustom?'<button type="button" class="chip" data-action="board-date-filter" data-value="all">清除</button>':'')+
  '</div>';
}
function boardHelpState(l){
 const st=l.status||'active';
 if(st==='pending')return {label:'待审核',tone:'amber',icon:''};
 if(st==='rejected')return {label:'已驳回',tone:'red',icon:''};
 if(st==='taken_down')return {label:'已下架',tone:'',icon:''};
 if(l.resolution==='solved')return {label:'已解决',tone:'green',icon:'check'};
 const count=Number(l.helpCount)||0;
 if(count>0)return {label:'目前有 '+count+' 人帮助',tone:'green',icon:'team'};
 return {label:'待帮助',tone:'amber',icon:''};
}
function boardHelpBadge(l){
 const s=boardHelpState(l);
 return '<span class="tag '+s.tone+' board-help-state">'+(s.icon?icon(s.icon):'')+esc(s.label)+'</span>';
}
function boardDetailButton(l,context='board'){
 return '<button class="btn small" type="button" data-action="board-detail" data-id="'+esc(l.id)+'" data-context="'+esc(context)+'">查看详情</button>';
}
function boardHelperList(l){
 const rows=Array.isArray(l.helpers)?l.helpers:[];
 if(!rows.length)return '';
 return '<div class="board-helpers"><p class="board-helpers-title">来帮忙的同学 <span class="count">'+rows.length+'</span></p>'+rows.map(h=>'<div class="board-helper"><div class="board-helper-head"><strong>'+esc(h.displayName||'同学')+'</strong><span class="board-when">'+esc(String(h.createdAt||'').replace('T',' ').slice(0,16))+'</span></div><p>'+esc(h.message||'')+'</p>'+(h.contact?'<p class="small muted">联系方式：'+esc(h.contact)+'</p>':'')+'</div>').join('')+'</div>';
}
function listingCard(l,mode){
 const when=esc(listingWhen(l));
 const type=esc(l.type||'互助');
 const headline=esc(listingHeadline(l));
 const text=esc(listingDescription(l));
 if(mode==='mine'){
  const st=l.status||'active';
  const tag=st==='active'?boardHelpBadge(l):st==='pending'?'<span class="tag amber">待审核</span>':st==='rejected'?'<span class="tag red">已驳回</span>':'<span class="tag">已下架</span>';
  const actions=[boardDetailButton(l,'mine'),'<button class="btn danger small" type="button" data-action="board-delete" data-id="'+esc(l.id)+'">删除</button>'];
  if(st!=='taken_down')actions.push('<button class="btn danger small" type="button" data-action="board-takedown" data-id="'+esc(l.id)+'">'+(st==='active'?'下架':'撤回')+'</button>');
  const reason=l.reason?'<p class="reason">审核意见：'+esc(l.reason)+'</p>':'';
  return '<article class="record board-card"><div class="board-card-copy"><div class="board-card-kicker">'+tag+'<span class="tag blue">'+type+'</span><span class="board-when">'+when+'</span></div><h3 class="board-card-title">'+headline+'</h3>'+(text?'<p class="board-card-text">'+text+'</p>':'')+reason+'<div class="board-card-actions">'+actions.join('')+'</div></div></article>';
 }
 const role=roleTag(l.role);
 if(mode==='expired'){
  return '<article class="record board-card board-card-expired">'+listingThumb(l)+'<div class="board-card-copy"><div class="board-card-kicker"><span class="tag">已过期</span><span class="tag blue">'+type+'</span>'+(role?'<span class="tag">'+esc(role)+'</span>':'')+'<span class="board-when">'+when+'</span></div><h3 class="board-card-title">'+headline+'</h3>'+(text?'<p class="board-card-text">'+text+'</p>':'')+'<div class="board-card-foot"><span class="board-created">'+(boardCreatedLabel(l)?'发布于 '+esc(boardCreatedLabel(l)):'')+'</span></div></div></article>';
 }
 return '<article class="record board-card">'+listingThumb(l)+'<div class="board-card-copy"><div class="board-card-kicker"><span class="tag blue">'+type+'</span>'+(role?'<span class="tag">'+esc(role)+'</span>':'')+boardHelpBadge(l)+'<span class="board-when">'+when+'</span></div><h3 class="board-card-title">'+headline+'</h3>'+(text?'<p class="board-card-text">'+text+'</p>':'')+'<p class="board-card-who">'+esc(l.ownerName||'同学')+'</p><div class="board-card-foot"><span class="board-created">'+(boardCreatedLabel(l)?'发布于 '+esc(boardCreatedLabel(l)):'')+'</span>'+boardDetailButton(l,'board')+'</div></div></article>';
}
function listingHeadline(l){return l.display||[l.type,l.title].filter(Boolean).join(' · ')||l.type||'同学登记'}
function listingDescription(l){
 const text=String(l&&l.description||'').trim();
 return text&&!listingHeadline(l).includes(text)?text:'';
}
function listingWhen(l){return l.windowText||(l.longTerm?'长期':(l.expiresAt?'有效至 '+String(l.expiresAt).slice(0,16).replace('T',' '):''))}
function roleTag(role){return role==='offer'?'我来帮忙':role==='need'?'我需要':''}
let authMode='login',authForgot=false,authShowPassword=false;
function safeAuthReturn(value){
 const hash=String(value||'');
 if(!/^#(gallery|board|help|mine|chat|upload|team|admin)(\/[A-Za-z0-9_-]{1,40})?(\/gallery\/ai)?$/.test(hash))return '';
 return hash;
}
function rememberAuthReturn(){
 try{
  const next=safeAuthReturn(location.hash);
  if(next)sessionStorage.setItem('campus-auth-next',next);
 }catch{}
}
function takeAuthReturn(){
 try{
  const next=safeAuthReturn(sessionStorage.getItem('campus-auth-next')||'');
  sessionStorage.removeItem('campus-auth-next');
  return next;
 }catch{return ''}
}
function goLogin(){
 rememberAuthReturn();
 if(route().page==='login')return render();
 go('login');
}
function enterPlatform(){
 if(enteringPlatform||route().page!=='home')return;
 enteringPlatform=true;
 stopPosterAutoplay();
 if(account){menuOpen=defaultMenuOpen();go(homePage())}else go('login');
 enteringPlatform=false;
}
function authNote(){
 return '<div class="auth-note"><span class="auth-note-mark" aria-hidden="true">i</span><div><strong>用账号登录，用昵称认识彼此</strong><p>昵称可以修改，不影响登录账号</p></div></div>';
}
function loginPage(){
 if(account){
  if(account.mustChangePwd)return '<div class="auth-page"><section class="auth-card"><p class="auth-kicker">首次登录</p><h1>请修改初始密码</h1><p class="hint">管理员发放的初始密码只能使用一次。修改后才能继续使用平台。</p><form id="pwd-form"><div class="field"><label for="pwd-old">原密码</label><input id="pwd-old" name="oldPassword" type="password" required maxlength="72" autocomplete="current-password"></div><div class="field"><label for="pwd-new">新密码</label><input id="pwd-new" name="newPassword" type="password" required minlength="8" maxlength="72" autocomplete="new-password" placeholder="至少 8 位，不能是常见弱口令"></div><div class="modal-actions"><button class="btn primary auth-submit" type="submit">保存新密码</button><button class="btn" type="button" data-action="auth-logout">退出登录</button></div></form></section></div>';
  return '<div class="auth-page"><section class="auth-card"><p class="auth-kicker">账号</p><h1>已登录</h1><p class="hint">当前昵称是别人看到的名字。登录账号不会因此改变。</p><form id="nick-form"><div class="field"><label for="nick-name">昵称</label><input id="nick-name" name="displayName" maxlength="20" value="'+esc(account.displayName||'')+'" placeholder="例如：小陈"></div><button class="btn primary auth-submit" type="submit">保存昵称</button></form>'+authNote()+'</section></div>';
 }
 const register=authMode==='register'&&selfRegister;
 const type=authShowPassword?'text':'password';
 const nick=register?'<div class="field"><label for="auth-name">昵称（可选）</label><input id="auth-name" name="displayName" maxlength="20" placeholder="不填也会有一个不暴露账号的昵称" autocomplete="nickname"></div>':'';
 const forgot=authForgot?'<p class="small" role="status">暂时不能自助找回密码。这里没有短信或邮箱验证，也不会只凭登录账号重置密码。</p>':'';
 const tabs=selfRegister?'<div class="auth-tabs" role="tablist"><button type="button" class="auth-tab'+(register?'':' is-current')+'" data-action="auth-tab" data-value="login" role="tab" aria-selected="'+(register?'false':'true')+'">登录</button><button type="button" class="auth-tab'+(register?' is-current':'')+'" data-action="auth-tab" data-value="register" role="tab" aria-selected="'+(register?'true':'false')+'">注册</button></div>':'';
 const foot=selfRegister?(register?'已有账号？ <button type="button" class="btn text small" data-action="auth-tab" data-value="login">去登录</button>':'还没有账号？ <button type="button" class="btn text small" data-action="auth-tab" data-value="register">去注册</button>'):'账号由管理员发放；忘记密码请联系管理员。';
 return '<div class="auth-page"><section class="auth-card"><p class="auth-kicker">'+(register?'注册':'登录')+'</p><h1>'+(register?'创建账号':'欢迎回来')+'</h1>'+tabs+'<form id="auth-page-form" data-mode="'+(register?'register':'login')+'"><div class="field"><label for="auth-user">登录账号</label><input id="auth-user" name="username" required minlength="3" maxlength="20" autocomplete="username" placeholder="'+(register?'字母、数字或下划线':'请输入登录账号')+'" autofocus></div>'+nick+'<div class="field auth-pass"><label for="auth-pass">密码</label><div class="auth-pass-line"><input id="auth-pass" name="password" type="'+type+'" required minlength="6" maxlength="72" autocomplete="'+(register?'new-password':'current-password')+'" placeholder="请输入密码"><button type="button" class="auth-peek" data-action="auth-peek" aria-pressed="'+(authShowPassword?'true':'false')+'">'+(authShowPassword?'隐藏':'显示')+'</button></div></div><div class="auth-row"><label class="check auth-keep"><input name="remember" type="checkbox" checked><span>保持登录<small>公共电脑请取消勾选</small></span></label>'+(register?'':'<button type="button" class="btn text small" data-action="auth-forgot">忘记密码？</button>')+'</div>'+forgot+'<button class="btn primary auth-submit" type="submit">'+(register?'注册':'登录')+'</button></form>'+authNote()+'<p class="auth-foot">'+foot+'</p></section></div>';
}
function helpRegisterSection(logged){
 const nowParts=shanghaiParts(Date.now()),laterParts=shanghaiParts(Date.now()+2*3600000);
 const startClock=nowParts.hour+':'+nowParts.minute,endClock=laterParts.hour+':'+laterParts.minute;
 if(!logged)return '<section class="panel board-register" id="board-register"><h2>发布求助</h2><p class="board-quiet">登录后登记求助。提问和浏览不用登录。</p><p><button class="btn primary" type="button" data-action="auth-open">去登录</button></p></section>';
 return '<section class="panel board-register" id="board-register"><h2>发布求助</h2>'+
  '<p class="muted small" style="margin:12px 0">当前昵称：'+esc(account.displayName||'同学')+'</p>'+
  '<form id="board-form"><div class="field"><label for="board-type">类型 <span class="required">*</span></label><select id="board-type" name="type" required><option value="" disabled selected>请选择类型</option>'+BOARD_TYPE_OPTIONS.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></div>'+
  '<fieldset class="alarm-window"><legend>'+icon('clock')+' 生效时段</legend>'+
  '<div class="window-mode" role="radiogroup" aria-label="生效时段"><label class="window-choice"><input type="radio" name="windowMode" value="long"><span>长期有效</span></label><label class="window-choice"><input type="radio" name="windowMode" value="span" checked><span>指定时段</span></label></div>'+
  '<div id="board-span"><div class="window-days" role="group" aria-label="哪一天"><button type="button" class="chip active" data-action="board-day" data-value="today">今天</button><button type="button" class="chip" data-action="board-day" data-value="tomorrow">明天</button><label class="chip window-pick" for="board-date">选一天</label></div>'+
  '<input id="board-date" name="windowDate" type="date" aria-label="选一天"><input type="hidden" id="board-window-day" name="windowDay" value="today">'+
  '<div class="form-grid window-clocks"><div class="field"><label for="board-start-time">开始</label><input id="board-start-time" name="windowStartTime" type="time" required value="'+esc(startClock)+'"></div><div class="field"><label for="board-end-time">结束</label><input id="board-end-time" name="windowEndTime" type="time" required value="'+esc(endClock)+'"></div></div>'+
  '<p class="small muted alarm-note">时间为北京时间。结束不晚于开始时，算到第二天。超过 90 天请改选长期有效。</p>'+
  '<div class="window-hours"><span class="small muted">从现在起</span>'+[2,4,8,24].map(h=>'<button type="button" class="'+(h===2?'active':'')+'" data-action="board-hours" data-value="'+h+'">'+h+' 小时</button>').join('')+'</div>'+
  '<p id="board-hours-note" class="small muted" aria-live="polite">当前时段：'+startClock+'—'+endClock+'（2 小时）</p></div></fieldset>'+
  '<div class="field"><label for="board-desc">说明 <span class="required">*</span></label><textarea id="board-desc" name="description" required maxlength="800" rows="4" placeholder="表明你的需求"></textarea></div><div class="field"><label for="board-contact">联系方式（自愿公开，可选）</label><input id="board-contact" name="contact" maxlength="80" placeholder="例如 QQ / 微信 / 手机号"></div><div class="field"><label for="board-image">放图片（可选）</label><input id="board-image" name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,image/x-icon,.bmp,.avif,.ico" multiple><div id="board-image-preview" class="listing-shots"></div><small id="board-image-note">'+BOARD_IMAGE_NOTE+'</small></div><button class="btn primary" type="submit">'+icon('plus')+'提交登记</button></form>'+
  '</section>';
}
function helpInboxSection(){
 if(!account||!Array.isArray(boardInbox)||!boardInbox.length)return '';
 return '<section class="panel board-inbox"><h2>别人发来的消息 <span class="count">'+boardUnreadTotal()+' 条未读</span></h2><p class="hint">同学通过「同意开聊」发来的私聊，只有你和对方能看到。<button class="btn text small" type="button" data-action="board-refresh">刷新</button></p>'+boardInbox.map(t=>'<article class="record board-thread"><div class="board-card-copy"><div class="board-card-kicker"><span class="tag blue">'+esc(t.listing?.type||'互助')+'</span> '+esc(t.listing?.display||'同学登记')+(t.unread>0?' <span class="tag amber">'+t.unread+' 条未读</span>':'')+'<span class="board-when">'+esc(String(t.last?.time||'').replace('T',' ').slice(0,16))+'</span></div><p class="board-card-text">'+esc(t.peer?.displayName||'同学')+' · '+esc(t.last?.text||'')+'</p></div><button class="btn small" type="button" data-action="board-thread" data-thread="'+esc(t.threadId)+'">打开对话</button></article>').join('')+'</section>';
}
function computeWindowPreview(){
 const sEl=document.getElementById('board-start-time'),eEl=document.getElementById('board-end-time');
 if(!sEl||!eEl||!sEl.value||!eEl.value)return;
 const [sh,sm]=sEl.value.split(':').map(Number),[eh,em]=eEl.value.split(':').map(Number);
 if(![sh,sm,eh,em].every(Number.isFinite))return;
 let diff=(eh*60+em)-(sh*60+sm);
 const nextDay=diff<=0;
 if(nextDay)diff+=24*60;
 const h=Math.floor(diff/60),m=diff%60;
 const dur=(h?h+' 小时':'')+(m?(h?' ':'')+m+' 分钟':'');
 const day=document.getElementById('board-window-day')?.value||'today';
 const dayTag=day==='today'?'今天':day==='tomorrow'?'明天':day;
 updateBoardHoursNote('当前时段：'+dayTag+' '+sEl.value+'—'+(nextDay?'次日 ':'')+eEl.value+'（'+dur+'）');
}
function boardFormBodyHtml(logged){
 const nowParts=shanghaiParts(Date.now()),laterParts=shanghaiParts(Date.now()+2*3600000);
 const startClock=nowParts.hour+':'+nowParts.minute,endClock=laterParts.hour+':'+laterParts.minute;
 if(!logged)return '<div class="td-modal-body"><p class="board-quiet" style="margin:8px 0 18px">登录后即可发布求助。提问和浏览广场不用登录。</p><div class="modal-actions"><button class="btn" type="button" data-action="close">先逛逛</button><button class="btn primary" type="button" data-action="board-help-login">去登录</button></div></div>';
 return '<form id="board-form" class="td-board-form"><div class="td-m-body">'+
  '<div class="field"><label for="board-type">类型 <span class="required">*</span></label><select id="board-type" name="type" required><option value="" disabled selected>请选择类型</option>'+BOARD_TYPE_OPTIONS.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></div>'+
  '<fieldset class="alarm-window td-period-box"><legend>'+icon('clock')+' 生效时段</legend>'+
  '<div class="window-mode" role="radiogroup" aria-label="生效时段"><label class="window-choice"><input type="radio" name="windowMode" value="long"><span>长期有效</span></label><label class="window-choice"><input type="radio" name="windowMode" value="span" checked><span>指定时段</span></label></div>'+
  '<p id="board-long-note" class="td-long-note hidden">该求助将长期展示在广场中，直到你手动标记已解决或下架。</p>'+
  '<div id="board-span"><div class="window-days" role="group" aria-label="哪一天"><button type="button" class="chip active" data-action="board-day" data-value="today">今天</button><button type="button" class="chip" data-action="board-day" data-value="tomorrow">明天</button><label class="chip window-pick" for="board-date">选一天</label><input id="board-date" name="windowDate" type="date" aria-label="选一天"></div>'+
  '<input type="hidden" id="board-window-day" name="windowDay" value="today">'+
  '<div class="form-grid window-clocks"><div class="field"><label for="board-start-time">开始</label><input id="board-start-time" name="windowStartTime" type="time" required value="'+esc(startClock)+'"></div><div class="field"><label for="board-end-time">结束</label><input id="board-end-time" name="windowEndTime" type="time" required value="'+esc(endClock)+'"></div></div>'+
  '<p class="small muted alarm-note">时间为北京时间。结束不晚于开始时，算到第二天。超过 90 天请改选长期有效。</p>'+
  '<div class="window-hours"><span class="small muted">从现在起</span>'+[2,4,8,24].map(h=>'<button type="button" class="'+(h===2?'active':'')+'" data-action="board-hours" data-value="'+h+'">'+h+' 小时</button>').join('')+'</div>'+
  '<p id="board-hours-note" class="td-period-preview" aria-live="polite">当前时段：今天 '+startClock+'—'+endClock+'（2 小时）</p></div></fieldset>'+
  '<div class="field"><label for="board-desc">说明 <span class="required">*</span></label><textarea id="board-desc" name="description" required maxlength="800" rows="4" placeholder="说清楚时间、地点或具体需求，方便同学直接来帮你"></textarea></div>'+
  '<div class="field"><label for="board-contact">联系方式（自愿公开，可选）</label><input id="board-contact" name="contact" maxlength="80" placeholder="例如 QQ / 微信 / 手机号，不填也能站内互动"></div>'+
  '<div class="field"><label for="board-image">放图片（可选）</label><input id="board-image" name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,image/x-icon,.bmp,.avif,.ico" multiple><div id="board-image-preview" class="listing-shots"></div><small id="board-image-note">'+BOARD_IMAGE_NOTE+'</small></div>'+
  '</div><div class="td-m-foot"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">'+icon('plus')+'提交登记</button></div></form>';
}
function openPublishHelpModal(){
 const logged=!!account;
 const sub=logged?'<p class="td-nick-line">当前昵称：<b>'+esc(account.displayName||'同学')+'</b></p>':'';
 const d=document.getElementById('modal');
 d.classList.add('modal-v2');
 d.innerHTML='<div class="modal-inner modal-v2-inner"><div class="modal-head"><div><h2 id="dialog-title">发布求助</h2>'+sub+'</div><button class="close" aria-label="关闭弹窗" data-action="close">'+icon('close')+'</button></div>'+boardFormBodyHtml(logged)+'</div>';
 d.setAttribute('aria-labelledby','dialog-title');
 if(!d.open)d.showModal();
}
function boardTypeClass(type){
 const map={'快递':'express','闲置书':'book','二手物品':'second','陪诊':'clinic','代办':'errand','摄影':'photo'};
 return map[type]||'other';
}
function tdListingThumbs(l){
 const urls=listingImageUrls(l);
 if(!urls.length)return '';
 const cls=urls.length===1?' one':urls.length>3?' many':'';
 return '<div class="td-thumbs'+cls+'">'+urls.map(u=>'<div class="td-th"><img class="listing-thumb" src="'+esc(u)+'" alt="求助配图" loading="lazy"></div>').join('')+'</div>';
}
function tdHelpCard(l){
 const when=esc(listingWhen(l));
 const type=esc(l.type||'其他');
 const tcls=boardTypeClass(l.type);
 const headline=esc(listingHeadline(l));
 const text=esc(listingDescription(l));
 const who=String(l.ownerName||'同学').trim();
 const init=esc(who.slice(0,1)||'同');
 const created=boardCreatedLabel(l);
 return '<article class="td-help-card" data-id="'+esc(l.id)+'"><div class="td-help-card-body">'+
  '<div class="td-help-card-top"><span class="td-cat-tag t-'+tcls+'">'+type+'</span>'+boardHelpBadge(l)+'</div>'+
  '<h3>'+headline+'</h3>'+
  (text?'<p class="td-help-desc">'+text+'</p>':'')+
  tdListingThumbs(l)+
  '<div class="td-help-meta"><span>'+icon('clock')+when+'</span>'+(created?'<span>发布于 '+esc(created)+'</span>':'')+'</div>'+
  '<div class="td-help-card-foot"><span class="td-by"><i>'+init+'</i>'+esc(who)+'</span><button class="td-btn td-btn-soft" type="button" data-action="board-detail" data-id="'+esc(l.id)+'" data-context="board">查看详情</button></div>'+
 '</div></article>';
}
function boardExpiredSection(){
 const list=Array.isArray(boardExpired)?boardExpired:[];
 if(!list.length)return '';
 const rows=list.map(l=>{
  const type=esc(l.type||'其他'),tcls=boardTypeClass(l.type);
  return '<div class="td-hitem"><span class="td-cat-tag t-'+tcls+'">'+type+'</span>'+listingThumb(l)+'<div class="td-hitem-main"><strong>'+esc(listingHeadline(l))+'</strong>'+(listingDescription(l)?'<span>'+esc(listingDescription(l))+'</span>':'')+'</div><span class="td-hitem-when">'+esc(boardCreatedLabel(l)||listingWhen(l))+'</span><span class="tag">已过期</span></div>';
 }).join('');
 return '<section class="td-history board-expired" id="board-expired"><div class="td-history-head"><h2>已过期 <span class="count">'+list.length+'</span></h2><p class="board-quiet">这些是同学以前发布、现已过期的求助，仅供查看。</p></div><div class="td-hlist">'+rows+'</div></section>';
}
function tdBoardFiltered(list){
 let rows=boardFilteredListings(list);
 if(boardCategoryFilter&&boardCategoryFilter!=='全部')rows=rows.filter(l=>(l.type||'其他')===boardCategoryFilter);
 const q=boardSearchQuery.trim().toLowerCase();
 if(q)rows=rows.filter(l=>[l.type,l.title,l.display,l.description,l.ownerName].some(v=>String(v||'').toLowerCase().includes(q)));
 return rows;
}
function boardPage(){
 const list=Array.isArray(boardListings)?boardListings:[];
 const exp=Array.isArray(boardExpired)?boardExpired:[];
 const filtered=tdBoardFiltered(list);
 const cats=['全部',...BOARD_TYPE_OPTIONS];
 const unread=boardUnreadTotal();
 const toolbar='<div class="td-help-toolbar"><div class="td-filters" role="group" aria-label="按类型筛选">'+cats.map(c=>'<button type="button" class="'+(boardCategoryFilter===c?'active':'')+'" data-action="board-cat" data-value="'+esc(c)+'">'+esc(c)+'</button>').join('')+'</div><div class="td-help-right-tools"><label class="td-search">'+icon('search')+'<input id="board-search" type="search" aria-label="搜索求助" placeholder="搜索求助关键词…" value="'+esc(boardSearchQuery)+'"></label></div></div>'+
  '<div class="td-date-row">'+boardDateFilterBar()+'</div>';
 const groups=boardDateGroups(filtered);
 const body=groups.length
  ?groups.map(g=>'<div class="board-date-group"><div class="board-date-title"><span>'+esc(g.label)+'</span><span class="count">'+g.rows.length+' 条</span></div><div class="td-card-grid">'+g.rows.map(tdHelpCard).join('')+'</div></div>').join('')
  :(list.length?'<div class="td-empty"><p>当前筛选没有正在生效的求助。</p><button type="button" class="td-btn td-btn-ghost" data-action="board-reset-filters">清除筛选</button></div>':'<div class="td-empty">'+icon('board')+'<p class="board-quiet">眼下没有正在生效的互助。想求助？去「求助通达」发布一条。</p><div class="td-empty-actions"><button type="button" class="td-btn td-btn-primary" data-action="open-publish-help">'+icon('plus')+'发布求助</button><a class="td-btn td-btn-ghost" href="#help">打开求助通达页面</a></div></div>');
 const listSection='<section class="panel board-list" id="board-list"><h2>正在生效'+(filtered.length?' <span class="count">'+filtered.length+'</span>':'')+'</h2>'+toolbar+body+'</section>';
 return '<div class="board-page"><div class="td-help-wrap"><div class="td-help-head"><div><h1>互助通达</h1><p>同学们发布的求助信息。点开一条，了解情况后和同学一起解决。</p></div><div class="td-help-head-right"><div class="td-help-stats"><span><b>'+list.length+'</b> 正在生效</span><span><b>'+exp.length+'</b> 历史求助</span></div><a class="td-btn td-btn-ghost" href="#help">求助通达</a>'+(account?'<a class="td-btn td-btn-ghost" href="#mine">我的求助'+(unread?' <span class="td-dot-count">'+unread+'</span>':'')+'</a>':'')+'</div></div>'+listSection+boardExpiredSection()+'</div></div>';
}
function helpPage(){
 const logged=!!account;
 return '<div class="board-page help-page"><div class="td-help-wrap td-help-narrow"><div class="td-help-head"><div><h1>求助通达</h1><p>把你的问题写下来，同学看到后会来帮你。</p></div><a class="td-btn td-btn-ghost" href="#board">'+icon('board')+'返回互助通达</a></div>'+helpRegisterSection(logged)+helpInboxSection()+'</div></div>';
}
function myRequestsPage(){
 const logged=!!account;
 const mine=Array.isArray(boardMine)?boardMine:[];
 if(!logged)return '<div class="board-page my-page"><div class="td-help-wrap td-help-narrow"><div class="td-help-head"><div><h1>我的求助</h1><p>登录后查看你发布过的求助和解决情况。</p></div><a class="td-btn td-btn-ghost" href="#board">返回互助通达</a></div><section class="panel"><p class="board-quiet">还没有登录。登录后才能查看自己的求助。</p><p style="margin-top:12px"><button class="btn primary" type="button" data-action="auth-open">去登录</button></p></section></div></div>';
 const body=mine.length?mine.map(l=>listingCard(l,'mine')).join(''):'<div class="empty board-empty">'+icon('board')+'<p class="board-quiet">你还没有发布过求助。去「求助通达」发布一条。</p><div class="td-empty-actions"><button type="button" class="btn small" data-action="open-publish-help">'+icon('plus')+'去发布求助</button><a class="btn small" href="#help">打开求助通达页面</a></div></div>';
 return '<div class="board-page my-page"><div class="td-help-wrap td-help-narrow"><div class="td-help-head"><div><h1>我的求助</h1><p>查看你发布过的求助，以及现在有没有同学来帮忙。</p></div><div class="td-help-head-right"><a class="td-btn td-btn-ghost" href="#help">求助通达</a><button type="button" class="td-btn td-btn-primary" data-action="open-publish-help">'+icon('plus')+'发布求助</button></div></div><section class="panel board-list" id="my-list"><h2>我发布的求助'+(mine.length?' <span class="count">'+mine.length+'</span>':'')+'</h2>'+body+'</section>'+helpInboxSection()+'</div></div>';
}
function boardFindListing(listingId){
 const id=String(listingId||'');
 return (Array.isArray(boardMine)?boardMine:[]).find(l=>l.id===id)||(Array.isArray(boardListings)?boardListings:[]).find(l=>l.id===id)||null;
}
function boardDetailModal(listingId,context='board'){
 const l=boardFindListing(listingId);
 if(!l)return toast('求助已不可用。');
 const fromMine=context==='mine';
 const owner=l.mine===true||(Array.isArray(boardMine)&&boardMine.some(x=>x.id===l.id));
 const status=l.status||'active';
 const contact=l.contact?'<p class="small muted">联系方式：'+esc(l.contact)+'</p>':'<p class="small muted">发布者没有公开联系方式，可以在帮助信息里留下你的联系方式。</p>';
 const description=listingDescription(l);
 const helperBlock=owner&&fromMine?'<div class="board-detail-helpers"><h3>帮助情况</h3>'+(Array.isArray(l.helpers)&&l.helpers.length?boardHelperList(l):'<p class="small muted">还没有同学提交帮助。</p>')+'</div>':'';
 const solvedNote=l.resolution==='solved'?'<p class="small muted">这条求助已标记为已解决，不能再提交帮助。</p>':'';
 const actions=[];
 if(!account)actions.push('<button class="btn primary" type="button" data-action="board-help-login" data-id="'+esc(l.id)+'">登录后帮助</button>');
 else if(owner&&fromMine){
  if(status==='active'&&l.resolution!=='solved')actions.push('<button class="btn primary" type="button" data-action="board-resolve" data-id="'+esc(l.id)+'">标记已解决</button>');
 }else if(status==='active'&&l.resolution!=='solved'){
  actions.push('<button class="btn primary" type="button" data-action="board-help" data-id="'+esc(l.id)+'">'+(l.helpedByMe?'修改帮助信息':'帮助该同学')+'</button>');
 }
 actions.push('<button class="btn" type="button" data-action="close">关闭</button>');
 modal('求助详情','<div class="board-detail">'+listingThumb(l)+'<div class="board-card-kicker">'+boardHelpBadge(l)+'<span class="tag blue">'+esc(l.type||'求助')+'</span><span class="board-when">'+esc(listingWhen(l))+'</span></div><h3 class="board-detail-title">'+esc(listingHeadline(l))+'</h3><p class="board-detail-owner">发布者：'+esc(l.ownerName||'同学')+'</p>'+(description?'<p class="board-detail-text">'+esc(description)+'</p>':'')+contact+solvedNote+helperBlock+'<div class="modal-actions">'+actions.join('')+'</div></div>');
}
function boardHelpModal(listingId){
 const l=boardFindListing(listingId);
 if(!l)return toast('求助已不可用。');
 if(!account)return boardDetailModal(listingId,'board');
 const my=l.myHelp&&typeof l.myHelp==='object'?l.myHelp:{};
 const self=l.mine===true;
 modal('帮助该同学','<form id="board-help-form" data-id="'+esc(l.id)+'">'+listingThumb(l)+'<p class="small muted" style="margin:8px 0 14px">关于：'+esc(listingHeadline(l))+' · '+esc(listingWhen(l))+'</p>'+(self?'<p class="small muted">这是你自己的求助，提交后会记录为一条帮助信息。</p>':'')+'<div class="field"><label for="board-help-message">帮助说明 <span class="required">*</span></label><textarea id="board-help-message" name="message" required minlength="2" maxlength="300" rows="4" placeholder="例如：我下午三点后可以帮你从南门取快递。">'+esc(my.message||'')+'</textarea><small>对方会在「我的求助」里看到这段说明；再次提交会保留最后一次内容。</small></div><div class="field"><label for="board-help-contact">联系方式（可选）</label><input id="board-help-contact" name="contact" maxlength="80" value="'+esc(my.contact||'')+'" placeholder="例如 微信 / QQ / 手机号"></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">'+(my.message?'修改帮助信息':'提交帮助')+'</button></div></form>');
}
function boardDeleteModal(listingId){
 const l=boardFindListing(listingId);
 if(!l)return toast('求助已不可用。');
 modal('删除这条求助？','<p>删除后不可恢复</p><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="button" data-action="confirm-board-delete" data-id="'+esc(l.id)+'">确认删除</button></div>');
}
function boardResolveModal(listingId){
 modal('标记为已解决？','<p>标记后，这条求助会在互助通达显示为已解决，不能再提交帮助；帮助记录仍保留在「我的求助」。</p><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="button" data-action="confirm-board-resolve" data-id="'+esc(listingId)+'">确认已解决</button></div>');
}
function boardListSection(){
 const list=Array.isArray(boardListings)?boardListings:[];
 const filtered=boardFilteredListings(list);
 const groups=boardDateGroups(filtered);
 const body=groups.length?groups.map(g=>'<div class="board-date-group"><div class="board-date-title"><span>'+esc(g.label)+'</span><span class="count">'+g.rows.length+' 条</span></div>'+g.rows.map(l=>listingCard(l,'public')).join('')+'</div>').join(''):(list.length?'<p class="board-quiet">当前筛选没有正在生效的求助。<button type="button" class="btn text small" data-action="board-date-filter" data-value="all">查看全部日期</button></p>':'<div class="empty board-empty">'+icon('board')+'<p class="board-quiet">眼下没有正在生效的互助。想求助？去「求助通达」发布一条。</p><button type="button" class="btn small" data-action="nav" data-page="help">'+icon('plus')+'去发布求助</button></div>');
 return '<section class="panel board-list" id="board-list"><h2>正在生效'+(filtered.length?' <span class="count">'+filtered.length+'</span>':'')+'</h2>'+boardDateFilterBar()+body+'</section>';
}
function empty(text){return `<div class="empty">${icon('file')}<p>${text}</p></div>`}
function guard(kind){const admin=kind==='admin';const button=demoIdentities?(admin?'<button class="btn primary" data-action="switch" data-value="admin">切换为管理员</button>':'<button class="btn primary" data-action="switch" data-value="team">切换为校集团队成员</button>'):'<p class="small muted">公开访问不提供演示身份。</p>';const note=demoIdentities?'此处为演示身份切换，不是真实登录认证。':'公开访问不能切换演示身份。';if(admin)return `<div class="panel lock-page"><div class="agent-icon">${icon('lock')}</div><h1>管理员审核空间</h1><p>审核管理仅对管理员演示身份开放。<br>${note}</p>${button}</div>`;return `<div class="panel lock-page"><div class="agent-icon">${icon('lock')}</div><h1>团队创作空间</h1><p>请切换为校集团队成员，统一管理生活、办事和学习助手。<br>${note}</p>${button}</div>`}
function sourceFields(d={},prefix='source-meta',opts={}){const fields=`<div class="field"><label for="${prefix}-url">原文链接</label><input id="${prefix}-url" name="sourceUrl" type="url" maxlength="2000" value="${esc(d.sourceUrl||'')}" placeholder="粘贴抖音、小红书或官网原文链接"><small>仅保存链接，不会自动读取网页。内容摘要仍需填写并审核。</small></div><div class="form-grid"><div class="field"><label for="${prefix}-published">发布时间</label><input id="${prefix}-published" name="publishedAt" type="date" value="${esc(d.publishedAt||'')}"><small>不知道可留空，不要用今天代替。</small></div><div class="field"><label for="${prefix}-collected">采集日</label><input id="${prefix}-collected" name="collectedAt" type="date" value="${esc(d.collectedAt||'')}"></div></div><div class="field"><label for="${prefix}-kind">内容性质</label><select id="${prefix}-kind" name="sourceKind">${Object.entries({unknown:'未确认',official:'官方信息',experience:'个人信息'}).map(([k,v])=>`<option value="${k}" ${(d.sourceKind||'unknown')===k?'selected':''}>${v}</option>`).join('')}</select></div>`;if(!opts.collapsed)return fields;return `<details class="optional-meta"><summary>补充信息（可选）</summary><p class="small muted optional-meta-note">原文链接、发布时间、采集日和内容性质都可以留空。填写后会随资料一起提交。</p>${fields}</details>`}
function contributeStatus(d){const map={pending:['amber','待审'],approved:['green','通过'],rejected:['red','驳回']};const hit=map[d.status];return hit?`<span class="tag ${hit[0]}">${hit[1]}</span>`:badge(d.status)}
function sourceDetails(d){return '<p class="small muted">原文发布：'+esc(d.publishedAt||'未填写')+' · 采集：'+esc(d.collectedAt||'未填写')+' · 入库/提交：'+esc(d.date)+'</p><p class="small muted">内容性质：'+esc(({official:'官方信息（提交者标注）',experience:'个人信息',unknown:'未确认'})[d.sourceKind]||'未确认')+'</p>'}
function docDropzone(inputId,noteId){
 return `<label class="dropzone" for="${inputId}"><span class="dropzone-icon" aria-hidden="true">${icon('upload')}</span><strong class="dropzone-title">点击选择文件，或把文件拖到这里</strong><small class="dropzone-sub">只有 TXT / MD 会自动填入正文；PDF、Word 不会解析。请把摘要粘贴到正文。最大 2 MB。</small><span class="dropzone-file" hidden></span><input id="${inputId}" class="dropzone-input" type="file" accept=".txt,.md,.pdf,.docx" aria-label="选择文件。只有 TXT 和 MD 会自动填入正文"></label><small id="${noteId}">只会保存文件名和文字，不保存原文件。</small>`;
}
function markDocFile(input,file){
 if(input.dataset)input.dataset.fileName=file.name;
 const zone=typeof input.closest==='function'?input.closest('.dropzone'):null;
 if(!zone||!zone.classList)return;
 zone.classList.add('has-file');
 const title=zone.querySelector&&zone.querySelector('.dropzone-title');
 if(title)title.textContent='已选择文件，点击这里可以更换';
 const chip=zone.querySelector&&zone.querySelector('.dropzone-file');
 if(chip){chip.hidden=false;chip.textContent=file.name}
}
async function processDocFile(input,file){
 input._pickedFile=file;
 const note=document.getElementById(input.id==='kb-doc-file'?'kb-file-note':'file-note');
 const ext=file.name.split('.').pop().toLowerCase();
 if(file.size>2*1024*1024||!['txt','md','pdf','docx'].includes(ext)){input.value='';return toast('请选择 2 MB 以内的 TXT、MD、PDF 或 DOCX 文件。')}
 const form=typeof input.closest==='function'?input.closest('form'):null;
 let readText=false;
 if(['txt','md'].includes(ext)){
  try{
   const content=await file.text();
   if(input.isConnected===false||input._pickedFile!==file)return;
   if(content.length>20000){input.value='';return toast('文字超过 20,000 字，请截取后提交。')}
   if(form&&form.elements&&form.elements.content)form.elements.content.value=content;
   if(note)note.textContent='已读取文字，请检查后提交。本机只保存正文和文件名。';
   readText=true;
  }catch{input.value='';toast('文件读取失败，请粘贴文字。');return}
 }
 if(!readText&&note)note.textContent='已选择 '+file.name+'。PDF / Word 不会解析，请把摘要粘贴到正文。';
 markDocFile(input,file);
 if(input.isConnected!==false&&form&&form.elements&&form.elements.title&&!form.elements.title.value)form.elements.title.value=file.name.replace(/\.[^.]+$/,'').slice(0,80);
}
function docFormFileName(form){
 const input=form&&form.querySelector&&form.querySelector('.dropzone-input');
 if(!input)return '';
 return (input.files&&input.files[0]&&input.files[0].name)||(input.dataset&&input.dataset.fileName)||'';
}
function upload(){
 const mine=state.docs.filter(d=>d.owner===docOwnerKey()).slice().reverse();
 const agents=state.agents.filter(a=>a.status==='published');
 const rows=mine.length?mine.map(d=>{
  const agentName=esc(state.agents.find(a=>a.id===d.agent)?.name||'助手');
  const reason=d.status==='rejected'&&d.reason?`<div class="reason">驳回原因：${esc(d.reason)}</div>`:'';
  const resubmit=d.status==='rejected'?`<button class="btn text small" data-action="edit-doc" data-id="${d.id}">修改并重新提交</button>`:'';
  return `<div class="td-ritem"><div class="td-ritem-main"><span class="rt">${esc(d.title)}</span><span class="ra">${esc(d.date)} · ${agentName}</span>${reason}</div><div class="td-ritem-acts"><button class="btn text small" data-action="view-doc" data-id="${d.id}">查看</button>${resubmit}${contributeStatus(d)}</div></div>`;
 }).join(''):'<div class="td-ritem-empty">还没有提交过资料。</div>';
 return `<div class="cv2"><section class="cv2-card" aria-labelledby="cv2Title"><h1 class="cv2-title" id="cv2Title">提交资料</h1><p class="cv2-sub">提交一份有用的知识，由校集团队或管理员审核后加入对应助手。仅使用公开或虚构内容，不要提交真实个人信息。</p><form id="upload-form"><div class="field"><label for="doc-title">标题 <span class="required">*</span></label><input id="doc-title" name="title" required maxlength="80" placeholder="例如：图书馆借阅指南（示例）"></div><div class="cv2-two"><div class="field"><label for="doc-agent">助手 <span class="required">*</span></label><select id="doc-agent" name="agent" required>${agents.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div><div class="field"><label for="doc-source">来源 <span class="required">*</span></label><input id="doc-source" name="source" required maxlength="150" placeholder="例如：学校公开通知 / 虚构示例"></div></div><div class="field"><label for="doc-content">正文 <span class="required">*</span></label>${docDropzone('doc-file','file-note')}<textarea id="doc-content" name="content" required maxlength="20000" rows="5" placeholder="填写需要审核的文字。选择 TXT / MD 后会自动填入；PDF / Word 请把摘要粘贴到这里。"></textarea><small>PDF / Word 不会被解析，请自行粘贴摘要。</small></div>${sourceFields({},'source-meta',{collapsed:true})}<label class="check cv2-consent"><input type="checkbox" name="consent" required><span>我确认资料可公开分享，不含敏感信息；审核后允许把相关片段发送至云端 AI。</span></label><div class="cv2-foot"><button class="btn primary" type="submit">${icon('upload')}提交审核</button></div></form></section><details class="cv2-recent"><summary>我的提交 <span class="count">${mine.length}</span></summary><div class="td-rlist">${rows}</div></details></div>`;
}
function teamQuick(pack,agents){
 const domainOrder=['life','affairs','study'];
 const domainLabel={life:'生活',affairs:'办事',study:'学习'};
 const published=agents.filter(a=>a.status==='published').slice().sort((a,b)=>{
  const ia=domainOrder.indexOf(a.id),ib=domainOrder.indexOf(b.id);
  return (ia<0?domainOrder.length:ia)-(ib<0?domainOrder.length:ib);
 });
 const pending=agents.filter(a=>a.status!=='published');
 const open=published.map(a=>{
  const domain=domainLabel[a.id];
  return `<button class="btn small" data-action="chat" data-id="${a.id}"${domain?' data-source="gallery"':''}>${domain?esc(domain)+' · ':''}打开${esc(a.name)}</button>`;
 }).join('');
 const drafts=pending.length?`<button class="btn small" data-action="team-tab" data-value="agents">待处理草稿 ${pending.length}</button>`:'';
 const prompts=(pack.prompts||[]).filter(p=>published.some(a=>a.id===p.id)).map(p=>`<button class="btn small" data-action="prefill-chat" data-id="${esc(p.id)}" data-value="${esc(p.q)}">${esc(p.q)}</button>`).join('');
 return `<section class="team-guide"><h2>${esc(pack.guideTitle)}</h2><p class="hint">${esc(pack.guide)}</p><div class="actions team-quick">${open}${drafts}${prompts}<button class="btn primary small" data-action="nav" data-page="kb">${icon('plus')}${esc(pack.contribute)}</button></div><p class="small muted contribute-note">${esc(pack.contributeHint)}</p></section>`;
}
function team(){
 if(me().role!=='team'&&me().role!=='admin')return guard('team');
 const pack=teamPack()||teamProfile;
 const agents=state.agents.filter(ours);
 const docs=state.docs.filter(d=>agents.some(a=>a.id===d.agent));
 return `${heading(pack.guideEye,pack.name,pack.blurb,`<button class="btn primary" data-action="new-agent">${icon('plus')}创建 Agent</button>`)}${me().role==='admin'?'<div class="banner">'+icon('shield')+'当前是平台管理员身份，可直接维护团队助手；提交后仍在「审核管理」通过上线。</div>':''}<div class="stats"><div class="stat"><span>${esc(pack.lens)}助手</span><strong>${agents.length}</strong></div><div class="stat"><span>已上线</span><strong>${agents.filter(a=>a.status==='published').length}</strong></div><div class="stat"><span>已审核资料</span><strong>${docs.filter(d=>d.status==='approved').length}</strong></div></div>${teamQuick(pack,agents)}<section class="panel"><div class="review-tabs" role="group" aria-label="团队内容"><button class="${teamTab==='agents'?'active':''}" data-action="team-tab" data-value="agents">团队 Agent</button><button class="${teamTab==='docs'?'active':''}" data-action="team-tab" data-value="docs">关联资料</button></div>${teamTab==='agents'?(agents.length?agents.map(a=>`<article class="workspace-record"><div class="agent-icon ${a.color}">${icon(a.icon)}</div><div class="info"><h3>${esc(a.name)} ${badge(a.status)}</h3><p>${esc(a.description)}</p><small class="muted">${a.category} · ${state.docs.filter(d=>d.agent===a.id&&d.status==='approved').length} 份已审核资料</small>${a.reason?`<div class="reason">审核意见：${esc(a.reason)}</div>`:''}</div><div class="actions">${a.status==='published'?`<button class="btn small" data-action="chat" data-id="${a.id}">打开助手</button>`:''}${a.status!=='pending'?`<button class="btn small" data-action="edit-agent" data-id="${a.id}">编辑</button>`:'<span class="muted small">等待管理员审核</span>'}${['draft','rejected','offline'].includes(a.status)?`<button class="btn primary small" data-action="submit-agent" data-id="${a.id}">提交审核</button>`:''}</div></article>`).join(''):empty(pack.emptyAgents)):(docs.length?'<div class="resource-list">'+docs.map(d=>`<div class="record"><div><p>${esc(d.title)}</p><small>${esc(state.agents.find(a=>a.id===d.agent)?.name)} · ${esc(d.source)}</small><button class="btn text small" data-action="view-doc" data-id="${d.id}">查看资料</button></div>${badge(d.status)}</div>`).join(''):empty(pack.emptyDocs))}</section>`;
}
function chatBanner(){
 if(ai.configIssue)return esc(ai.configIssue);
 if(!ai.ready)return '还没接上云端模型，也可以查已有资料和周边地点。请在 .env 配置 CAMPUS_AI_* 后重启服务。';
 return '';
}
function chatStatusBanner(){
 if(isStudent()||(me().role==='team'&&!ai.configIssue))return '';
 if(me().role==='team')return '<div class="banner">'+esc(ai.configIssue)+'</div>';
 const banner=chatBanner();
 return banner?'<div class="banner">'+icon('shield')+banner+'</div>':'';
}
function chat(){
 const r=route(),id=r.id,source=r.source==='gallery'?'gallery':'',scopeKey=id+(source?':'+source:'');
 const a=state.agents.find(a=>a.id===id&&a.status==='published');
 if(!a)return heading('','助手暂不可用','回到找助手，选一个已经上线的。');
 const knowledgeOnly=id!=='affairs'||source==='gallery';
 const webReady=!knowledgeOnly&&Boolean(ai.search?.ready&&(ai.search.identities||[]).includes(me().role));
 const webFirst=!knowledgeOnly&&webReady&&ai.search?.mode==='web_first';
 const draftKey=chatV2Agent(id)?chatDraftKey(scopeKey):scopeKey;
 const prefill=chatDrafts[draftKey]||'';
 const docs=state.docs.filter(d=>d.agent===id&&d.status==='approved');
 const scopedConversations=conversations.filter(c=>c.agentId===id&&(c.scope||'')===source);
 const messages=chatV2Agent(id)?(scopedConversations.length?conversationMessages:(state.chats[currentProfile+':'+scopeKey]||[])):(state.chats[currentProfile+':'+scopeKey]||[]);
 const suggestions=knowledgeOnly
  ?(id==='life'?['图书馆几点开放？','快递在哪里拿？','宿舍有没有空调和热水？','保卫处报警电话是多少？']
   :id==='study'?['平均学分绩点怎么算？','挂科后是补考还是重修？','体育课怎么选？','英语四级和免修怎么申请？']
   :['学生证补办','校园一卡通丢了怎么办？','转专业需要什么条件？','成绩单怎么申请？'])
  :(id==='life'?['通达附近有什么吃的？','学校附近哪里有快递点？','通达周边周末去哪玩？','图书馆几点开放？']:id==='study'?['课程复习怎么安排？']:id==='affairs'?['学生证补办',webReady?'今天扬州天气怎么样？':'帮我制定一周复习计划']:['有哪些相关资料？']);
 const modeLabel={guard:'安全提示',local:'本地引导',ai_general:'一般建议',ai:'AI回答',web:'',web_general:'联网检索，模型未引用',web_retrieval:'联网搜索',map:'地图结果',weather:'天气实况',retrieval:'资料摘录',format_fallback:'按已有资料整理',no_evidence:'资料不足'};
 const modeTag=m=>{const label=m.mode in modeLabel?modeLabel[m.mode]:'历史回答';return label?'<small>'+esc(label)+'</small>':''};
 const askPlaceholder=knowledgeOnly
  ?(id==='study'?'输入具体问题，例如：平均学分绩点怎么算？':id==='life'?'输入具体问题，例如：图书馆几点开放？':'输入具体问题，例如：校园一卡通丢了怎么办？')
  :(id==='study'?'输入具体问题，例如：课程复习怎么安排？':id==='life'?'输入具体问题，例如：图书馆几点开放？':'输入具体问题，例如：校园一卡通丢了怎么办？');
 if(chatV2Agent(id))return chatV2Page(a,{source,fromAi:r.fromAi,scopeKey,prefill,webReady,webFirst,docs,messages,suggestions,modeLabel,knowledgeOnly,askPlaceholder});
 return ((id==='affairs'&&route().source!=='gallery')?'':`<a class="btn text small chat-back" href="#gallery" aria-label="返回找助手">${icon('chev')}返回找助手</a>`)+
 heading('',esc(a.name),webFirst?'直接联网搜索。':(id==='affairs'&&webReady?'优先查知识库；没有结果会联网搜索。':'直接问就行，回答仅供参考。'))+
 chatStatusBanner()+
 '<div class="chat-layout solo"><section class="chat-box"><div class="chat-head"><div class="agent-icon '+a.color+'">'+icon(a.icon)+'</div><div><h2>'+esc(a.name)+'</h2>'+(isStudent()?'':'<small>'+docs.length+' 份已审核资料</small>')+'</div></div>'+
 '<div class="messages" id="messages" role="log" aria-label="对话记录"><div class="message"><span class="mini-avatar"><svg class="tdhub-logo" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 16 16 7.6M16 16 8.7 20.4M16 16 23.3 20.4"/></g><circle cx="16" cy="16" r="3.3" fill="currentColor"/><circle cx="16" cy="7" r="2.5" fill="currentColor"/><circle cx="8" cy="20.8" r="2.5" fill="currentColor"/><circle cx="24" cy="20.8" r="2.5" fill="currentColor"/><circle cx="16" cy="16" r="1.4" fill="var(--fin-brand-500)"/></svg></span><div class="bubble">你好！可以问知识问题、制定学习计划，或咨询校园事务。'+(webFirst?'我会直接联网搜索。':(id==='affairs'&&webReady?'会结合已有资料和联网搜索回答。':'回答仅供参考。'))+'重要事项请以学校最新通知为准；每条问题独立处理。</div></div>'+
 messages.map(m=>'<div class="message '+(m.role==='user'?'user':'')+'"><span class="mini-avatar">'+(m.role==='user'?'我':'<svg class="tdhub-logo" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 16 16 7.6M16 16 8.7 20.4M16 16 23.3 20.4"/></g><circle cx="16" cy="16" r="3.3" fill="currentColor"/><circle cx="16" cy="7" r="2.5" fill="currentColor"/><circle cx="8" cy="20.8" r="2.5" fill="currentColor"/><circle cx="24" cy="20.8" r="2.5" fill="currentColor"/><circle cx="16" cy="16" r="1.4" fill="var(--fin-brand-500)"/></svg>')+'</span><div class="bubble'+(m.role==='user'?'':' rich')+'">'+(m.role==='user'?'':modeTag(m))+(m.role==='user'?esc(m.text):formatBubble(displayAnswer(m)))+'</div></div>').join('')+
 (pendingChat?.aid===id&&(pendingChat.scope||'')===source?'<div class="message user"><div class="bubble">'+esc(pendingChat.question)+'</div></div><div class="message"><div class="bubble" role="status">'+(ai.ready?(webFirst?'正在联网检索…':'正在查资料或联网检索…'):'正在查找已有资料…')+'</div></div>':'')+'</div>'+
 '<div class="suggestions">'+suggestions.map(s=>'<button data-action="suggest" data-value="'+s+'">'+s+'</button>').join('')+'</div><div class="composer">'+(chatErrors[scopeKey]?'<div class="reason" role="alert">'+esc(chatErrors[scopeKey])+'（没有生成成功回答，可重试）</div>':'')+
 '<form id="chat-form"><textarea name="question" aria-label="输入问题" placeholder="'+askPlaceholder+'" rows="1" required maxlength="500">'+esc(prefill)+'</textarea><button class="btn primary" type="submit">发送 '+icon('arrow')+'</button></form>'+(me().role==='admin'?'<p>Enter 发送，Shift + Enter 换行。</p>':'')+'</div></section></div>';
}
// 三个助手共用通达AI聊天页：白底窄栏、居中欢迎语、底部圆角输入框（参考豆包）。
const chatV2On=r=>r.page==='chat'&&chatV2Agent(r.id)&&state.agents.some(a=>a.id===r.id&&a.status==='published');
function growChatInput(el){
 if(!el||!el.style)return;
 el.style.height='auto';
 el.style.height=Math.min(el.scrollHeight||0,160)+'px';
}
let streamPaintTimer=null;
function clearStreamPaint(){
 if(streamPaintTimer){clearTimeout(streamPaintTimer);streamPaintTimer=null}
}
function streamBubbleMarkup(){
 const text=pendingChat&&pendingChat.streamText;
 if(text)return formatBubble(displayAnswer({text}))+'<span class="stream-cursor" aria-hidden="true"></span>';
 return '<p class="chat-typing" role="status"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>正在整理回答…</p>';
}
// 只更新当前流式气泡，避免每个 token 都整页 render 造成输入框与滚动抖动。
function paintStreamBubble(){
 const bubble=document.getElementById('chat-stream-bubble');
 if(!bubble)return;
 const box=document.getElementById('messages');
 const near=!box||box.scrollHeight-box.scrollTop-box.clientHeight<140;
 bubble.innerHTML=streamBubbleMarkup();
 if(box&&near)box.scrollTop=box.scrollHeight;
}
function scheduleStreamPaint(){
 if(streamPaintTimer)return;
 streamPaintTimer=setTimeout(()=>{streamPaintTimer=null;paintStreamBubble()},50);
}
function chatHistoryPanel(agentId,scope){
 const allItems=conversations.filter(c=>c.agentId===agentId&&(c.scope||'')===scope);
 const q=historyQuery.trim().toLowerCase();
 const items=q?allItems.filter(c=>String(c.title||'新对话').toLowerCase().includes(q)):allItems;
 if(conversationLoading&&!allItems.length)return '<p class="chat-history-empty">正在加载历史…</p>';
 if(!allItems.length)return '<div class="chat-history-empty">还没有对话记录<p>在下方输入问题，发送后会出现在这里。</p></div>';
 if(!items.length)return '<div class="chat-history-empty">没有匹配的对话<p>换个关键词试试。</p></div>';
 const groups=[{label:'今天',items:[]},{label:'最近 7 天',items:[]},{label:'更早',items:[]}];
 items.slice().sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).forEach(c=>groups[conversationGroupIndex(c.updatedAt)].items.push(c));
 return groups.filter(g=>g.items.length).map(g=>'<div class="chat-history-group"><p>'+g.label+'</p>'+g.items.map(c=>{
  const active=c.id===activeConversationId;
  return '<div class="chat-history-item'+(active?' active':'')+'"><button type="button" class="chat-history-open" data-action="conversation-open" data-id="'+esc(c.id)+'"'+(active?' aria-current="true"':'')+'><span class="chat-history-title">'+esc(c.title||'新对话')+'</span><span class="chat-history-time">'+esc(formatConversationTime(c.updatedAt))+'</span></button><button type="button" class="chat-history-delete" data-action="conversation-delete" data-id="'+esc(c.id)+'" aria-label="删除对话：'+esc(c.title||'新对话')+'" title="删除对话">'+icon('trash')+'</button></div>';
 }).join('')+'</div>').join('');
}
async function loadConversation(id,quiet=false){
 if(!id||conversationLoadingId===id)return;
 if(id===loadedConversationId&&conversationLoadFailedId!==id)return;
 conversationLoadFailedId='';conversationLoadingId=id;conversationLoading=true;conversationMessages=[];
 const seq=++conversationSeq;
 if(!quiet)render();
 try{
  const data=await api('chat/conversation?id='+encodeURIComponent(id));
  if(seq!==conversationSeq||activeConversationId!==id)return;
  conversationMessages=Array.isArray(data.conversation?.messages)?data.conversation.messages:[];
  loadedConversationId=id;conversationLoadFailedId='';chatScrollEnd=true;
  rememberConversation(id,conversationMessages,data.conversation?.updatedAt);
 }catch(e){
  if(seq===conversationSeq){loadedConversationId=id;conversationLoadFailedId=id;conversationMessages=[];toast(e.message||'对话加载失败，请重试。')}
 }finally{
  if(seq===conversationSeq){conversationLoading=false;conversationLoadingId='';render()}
 }
}
function newConversationState(agentId,scope){
 newChatIntent=true;pinnedConversation=false;activeConversationId=null;conversationMessages=[];conversationLoading=false;conversationLoadingId='';conversationLoadFailedId='';loadedConversationId='';historyOpen=false;conversationSeq++;storeActiveConversation('',agentId||route().id,scope===undefined?(route().source||''):scope);
}
function openConversation(id){
 if(busy)return toast('正在生成回答，请稍后再试。');
 newChatIntent=false;pinnedConversation=true;historyOpen=false;
 if(id===loadedConversationId&&conversationLoadFailedId!==id){activeConversationId=id;storeActiveConversation(id,route().id,route().source||'');render();return}
 activeConversationId=id;conversationMessages=[];loadedConversationId='';storeActiveConversation(id,route().id,route().source||'');
 loadConversation(id);
}
function startNewConversation(){
 if(busy)return toast('正在生成回答，请稍后再试。');
 newConversationState();render();
 const input=document.querySelector('#chat-form textarea');if(input)input.focus();
}
function conversationDeleteModal(id){
 if(busy)return toast('正在生成回答，请稍后再试。');
 if(!conversations.some(c=>c.id===id))return toast('对话不存在或已删除。');
 modal('删除这个对话？','<p>删除后不可恢复，历史消息都会移除。</p><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="button" data-action="confirm-conversation-delete" data-id="'+esc(id)+'">确认删除</button></div>');
}
async function deleteConversation(id){
 if(busy)return toast('正在生成回答，请稍后再试。');
 const wasActive=activeConversationId===id;
 busy=true;updateBusy();
 try{
  const data=await api('chat/delete',{conversationId:id});
  applyResult(data);
  conversationCache.delete(id);
  if(wasActive)newConversationState();
  closeModal();render();toast('已删除对话');
 }catch(e){toast(e.message)}
 finally{busy=false;updateBusy()}
}
function chatV2Page(a,{source,fromAi,scopeKey,prefill,webReady,webFirst,docs,messages,suggestions,modeLabel,knowledgeOnly,askPlaceholder}){
 const loading=conversationLoading;
 const waiting=Boolean(pendingChat&&pendingChat.aid===a.id&&(('conversationId' in pendingChat)?(pendingChat.conversationId||null)===(activeConversationId||null):(pendingChat.scope||'')===source));
 const errorKey=chatDraftKey(scopeKey);
 const inChat=Boolean(messages.length||waiting||loading);
 const publishedAgent=id=>state.agents.find(x=>x.id===id&&x.status==='published');
 const affairsAgent=publishedAgent('affairs');
 const chatTabs=[];
 if(affairsAgent)chatTabs.push({id:'affairs',name:'通达AI',source:''});
 ['life','study'].forEach(id=>{const ag=publishedAgent(id);if(ag)chatTabs.push({id,name:ag.name,source:'gallery'})});
 if(affairsAgent)chatTabs.push({id:'affairs',name:affairsAgent.name,source:'gallery'});
 const tabActive=it=>a.id===it.id&&(it.id!=='affairs'||(source==='gallery')===(it.source==='gallery'));
 const assistantPills=chatTabs.length>1?'<div class="td-assistants" role="tablist" aria-label="切换助手">'+chatTabs.map(it=>'<button type="button" class="td-pill'+(tabActive(it)?' active':'')+'" data-action="chat" data-id="'+esc(it.id)+'"'+(it.source?' data-source="'+it.source+'"':'')+'><span class="dot"></span>'+esc(it.name)+'</button>').join('')+'</div>':'';
 const suggest=s=>'<button type="button" data-action="suggest" data-value="'+esc(s)+'"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>'+esc(s)+'</button>';
 const hint=knowledgeOnly?'仅依据本地已审核资料回答':webFirst?'联网搜索优先':webReady?'优先查知识库，不足时联网补充':'回答仅供参考';
 const displayName=chatDisplayName(a,source);
 const ask=(m,showAvatar=true)=>{
  const label=m.mode in modeLabel?modeLabel[m.mode]:'历史回答';
  const avatar='<span class="td-bot-avatar'+(showAvatar?'':' ghost')+'" aria-hidden="true">'+(showAvatar?tdBrandSvg():'')+'</span>';
  return '<div class="td-msg bot">'+avatar+'<div class="td-bubble rich"><div class="td-bot-meta"><span>'+esc(displayName)+'</span>'+(label?'<span class="answer-mode mode-'+esc(m.mode)+'">'+esc(label)+'</span>':'')+'</div>'+formatBubble(displayAnswer(m))+'</div></div>';
 };
 const say=text=>'<div class="td-msg user"><div class="td-bubble">'+esc(text)+'</div></div>';
 const sbOpen=historyNarrow()?historyOpen:!historyCollapsed;
 const history='<aside class="td-ai-sidebar'+(sbOpen?' open':'')+'" id="chat-history" aria-label="对话历史"><div class="td-sb-head"><button type="button" class="td-sb-new" data-action="conversation-new">'+icon('plus')+'<span>新对话</span></button><div class="td-sb-search">'+icon('search')+'<input id="history-search" type="search" aria-label="搜索历史对话" placeholder="搜索历史对话…" value="'+esc(historyQuery)+'"></div></div><div class="td-sb-list">'+chatHistoryPanel(a.id,source)+'</div></aside><div class="chat-history-backdrop td-sb-backdrop'+(historyNarrow()&&historyOpen?' open':'')+'" data-action="conversation-close-history" aria-hidden="true"></div>';
 const tip='<p class="composer-tip td-composer-tip">回答仅供参考，重要事项请以学校最新通知为准；追问会结合当前对话理解。'+(me().role==='admin'?'Enter 发送，Shift + Enter 换行。':'')+'</p>';
 const composer='<div class="td-composer-wrap">'+(chatErrors[errorKey]?'<div class="reason td-composer-error" role="alert">'+esc(chatErrors[errorKey])+'（没有生成成功回答，可重试）</div>':'')+'<form id="chat-form"><div class="td-composer"><textarea name="question" aria-label="输入问题" placeholder="'+esc(askPlaceholder||'例如：校园一卡通丢了怎么办？')+'" rows="1" required maxlength="500">'+esc(prefill)+'</textarea><div class="td-composer-bar"><span class="td-composer-hint">'+esc(hint)+'</span><button class="td-send" type="submit" aria-label="发送">'+icon('arrow')+'</button></div></div></form>'+tip+'</div>';
 const back=(!fromAi&&(source==='gallery'||a.id!=='affairs'))?`<a class="btn text small chat-back" href="#gallery" aria-label="返回找助手">${icon('chev')}返回找助手</a>`:'';
 const statusBar='<div class="td-chat-meta"><h2>'+esc(displayName)+'</h2>'+back+'<span class="chat-status'+((!knowledgeOnly&&webReady)?'':' local')+'">'+(knowledgeOnly?'本地知识库':webReady?'联网搜索已开启':'本地资料优先')+'</span>'+(!isStudent()&&docs.length?'<small class="td-doc-count">'+docs.length+' 份已审核资料</small>':'')+'</div>';
 const welcome='<section class="td-ai-hero chat-welcome"><h1 class="chat-greeting">你好，有什么可以帮你？</h1><p class="chat-sub">'+esc(a.description||'')+'</p></section>'+assistantPills+chatStatusBanner()+statusBar+composer+'<div class="chat-recommend"><p class="chat-recommend-title">为你推荐</p><div class="td-quick">'+suggestions.map(suggest).join('')+'</div></div>';
 const thread=assistantPills+chatStatusBanner()+statusBar+(loading
  ?'<div class="td-thread td-thread-loading" role="status">正在加载对话…</div>'
  :'<div class="td-thread" id="messages" role="log" aria-label="对话记录" data-scope="'+esc(conversationScopeToken(scopeKey))+'">'+messages.map((m,i)=>m.role==='user'?say(m.text):ask(m,i===0||messages[i-1].role==='user')).join('')+(waiting?say(pendingChat.question)+'<div class="td-msg bot"><span class="td-bot-avatar" aria-hidden="true">'+tdBrandSvg()+'</span><div class="td-bubble rich" id="chat-stream-bubble">'+(pendingChat.streamText?streamBubbleMarkup():'<p class="chat-typing" role="status"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>'+(knowledgeOnly?'正在查本地资料…':ai.ready?(webFirst?'正在联网检索…':'正在查资料或联网检索…'):'正在查找已有资料…')+'</p>')+'</div></div>':'')+'</div>')+composer;
 return history+'<div class="td-ai-wrap'+(inChat?' in-chat':'')+'">'+(inChat?thread:welcome)+'</div>';
}
function adminUsersPanel(){
 const users=Array.isArray(state.users)?state.users:[];
 const roleLabel={super_admin:'超级管理员',reviewer:'审核员',user:'使用者'};
 const userStatus={0:'待激活',1:'正常',2:'禁用'};
 const rows=users.map(u=>'<article class="record"><div><p><strong>'+esc(u.displayName||'同学')+'</strong> · '+esc(u.username||u.studentId)+' <span class="tag blue">'+esc(roleLabel[u.role]||u.role)+'</span> <span class="tag '+(u.status===1?'green':u.status===2?'red':'amber')+'">'+esc(userStatus[u.status]||u.status)+'</span></p><small>'+(u.mustChangePwd?'等待首次改密':'密码已设置')+' · 创建于 '+esc(String(u.createdAt||'').slice(0,10))+'</small></div><div class="actions">'+(u.status===2?'<button class="btn small" data-action="admin-user-status" data-id="'+esc(u.studentId)+'" data-status="1">启用</button>':'<button class="btn danger small" data-action="admin-user-status" data-id="'+esc(u.studentId)+'" data-status="2">禁用</button>')+'<button class="btn small" data-action="admin-user-reset" data-id="'+esc(u.studentId)+'">重置密码</button><select data-action="admin-user-role" data-id="'+esc(u.studentId)+'" aria-label="修改角色">'+['user','reviewer','super_admin'].map(r=>'<option value="'+r+'" '+(u.role===r?'selected':'')+'>'+roleLabel[r]+'</option>').join('')+'</select></div></article>').join('');
 return '<section class="panel" id="admin-users"><h2>账号管理 <span class="count">'+users.length+'</span></h2><p class="small muted">管理员发放账号。初始密码只显示一次，首次登录必须改密；禁用后旧会话立即失效。</p><form id="admin-user-form"><div class="form-grid"><div class="field"><label for="admin-user-name">登录账号</label><input id="admin-user-name" name="username" minlength="3" maxlength="20" placeholder="3—20 位字母/数字/_.-"></div><div class="field"><label for="admin-user-sid">学号（可选）</label><input id="admin-user-sid" name="studentId" pattern="\\d{8}" maxlength="8" placeholder="8 位数字"></div><div class="field"><label for="admin-user-nick">昵称</label><input id="admin-user-nick" name="displayName" maxlength="20" placeholder="不填自动生成"></div><div class="field"><label for="admin-user-role">角色</label><select id="admin-user-role" name="role"><option value="user">使用者</option><option value="reviewer">审核员</option><option value="super_admin">超级管理员</option></select></div><div class="field"><label for="admin-user-pass">初始密码</label><input id="admin-user-pass" name="password" type="text" minlength="8" maxlength="72" placeholder="留空自动生成"></div></div><button class="btn primary" type="submit">创建账号</button></form><div id="admin-user-result" class="small muted"></div><div class="stack" style="margin-top:14px">'+(rows||'<p class="small muted">还没有账号。</p>')+'</div><details class="admin-import-fold"><summary>CSV 批量导入</summary><p class="small muted fold-note">每行：登录账号,昵称,初始密码,角色（user/reviewer/super_admin）。密码留空会自动生成。</p><textarea id="admin-import-csv" rows="4" placeholder="zhangsan,张三,,user"></textarea><div class="actions"><button class="btn small" type="button" data-action="admin-import">导入账号</button></div></details></section>';
}
function admin(){
 if(!isReviewerUI())return guard('admin');
 const agents=state.agents.filter(a=>a.status==='pending');
 const reports=state.boardReports||[];
 const pendingListings=state.boardPendingListings||[];
 const pendingListingBody=pendingListings.length?pendingListings.map(l=>'<article class="review-card"><div class="review-card-head"><h3>'+esc(l.type)+'</h3><span class="tag amber">待审核</span></div>'+listingThumb(l)+'<p>'+esc(l.description)+'</p><p class="small muted">发布者：'+esc(l.ownerName||'—')+' · '+esc(l.windowText||'')+' · 联系方式：'+esc(l.contact||'—')+'</p><div class="actions"><button class="btn primary small" data-action="board-approve-listing" data-id="'+esc(l.id)+'">通过上线</button><button class="btn danger small" data-action="board-reject-listing" data-id="'+esc(l.id)+'">驳回</button></div></article>').join(''):'<p class="small muted">暂无待审核的互助登记。</p>';
 const reportBody=reports.length?reports.map(r=>'<article class="review-card"><div class="review-card-head"><h3>'+esc(r.listing?.display||'登记已不存在')+'</h3><span class="tag amber">待处理</span></div>'+listingThumb(r.listing)+'<p>举报原因：'+esc(r.reason)+'</p><p class="small muted">登记说明：'+esc(r.listing?.description||'（已不存在）')+'</p><p class="small muted">发布者：'+esc(r.listing?.ownerName||'—')+' · 举报人：'+esc(r.reporter?.displayName||'同学')+' · '+esc(String(r.createdAt||'').replace('T',' ').slice(0,16))+'</p><div class="actions"><button class="btn danger small" data-action="board-report-resolve" data-id="'+esc(r.id)+'" data-decision="take_down">下架登记</button><button class="btn small" data-action="board-report-resolve" data-id="'+esc(r.id)+'" data-decision="dismiss">忽略举报</button></div></article>').join(''):'<p class="small muted">暂无待处理举报。</p>';
 const pendingPanel=(boardReviewMode||pendingListings.length)?'<section class="panel"><h2>互助登记审核 <span class="count">'+pendingListings.length+'</span></h2>'+pendingListingBody+'</section>':'';
 const activeListings=state.boardActiveListings||[];
 const activeListingBody=activeListings.length?activeListings.map(l=>'<article class="review-card"><div class="review-card-head"><h3>'+esc(l.display||l.type||'互助登记')+'</h3>'+(l.resolution==='solved'?'<span class="tag green">已解决</span>':'<span class="tag green">已生效</span>')+'</div>'+listingThumb(l)+(listingDescription(l)?'<p>'+esc(listingDescription(l))+'</p>':'')+'<p class="small muted">发布者：'+esc(l.ownerName||'—')+' · '+esc(l.type||'')+' · '+esc(l.windowText||'')+' · 联系方式：'+esc(l.contact||'—')+'</p><div class="actions"><button class="btn danger small" data-action="board-admin-takedown" data-id="'+esc(l.id)+'">主动下架</button></div></article>').join(''):'<p class="small muted">暂无已生效的互助登记。</p>';
 const activePanel='<section class="panel"><h2>已生效与已解决互助登记 <span class="count">'+activeListings.length+'</span></h2><p class="small muted fold-note">没有待处理举报时也可以主动下架。确认后不再出现在有效列表和匹配里；已解决登记排在后面。</p>'+activeListingBody+'</section>';
 const pendingBody=agents.length?agents.map(a=>`<article class="review-card"><div class="review-card-head"><h3>${esc(a.name)}</h3>${badge(a.status)}</div><p>${teamName(a.team)} · ${a.category}</p><p>${esc(a.description)}</p><div class="actions"><button class="btn small" data-action="review-agent" data-id="${a.id}">查看配置并审核 ${icon('arrow')}</button></div></article>`).join(''):empty('暂无待审核的 Agent。');
 const publishedAgents=state.agents.filter(a=>a.status==='published'||a.status==='offline');
 const publishedBody=publishedAgents.length?publishedAgents.map(a=>`<div class="record"><div><p>${esc(a.name)}</p><small>Agent · ${statusLabel[a.status]}</small></div>${a.status==='offline'?`<button class="btn small" data-action="online" data-kind="agent" data-id="${a.id}">重新上架</button>`:`<button class="btn danger small" data-action="offline" data-kind="agent" data-id="${a.id}">下架</button>`}</div>`).join(''):'<p class="small muted fold-note">暂无已上线或已下架的 Agent。</p>';
 return `${heading('','审核管理','处理待上线 Agent、互助登记和举报；资料审核已移到「知识库审核」。')}${isSuperAdminUI()?adminUsersPanel():''}<div class="stats"><div class="stat"><span>待上线 Agent</span><strong>${agents.length}</strong></div><div class="stat"><span>待审核互助登记</span><strong>${pendingListings.length}</strong></div><div class="stat"><span>待处理举报</span><strong>${reports.length}</strong></div></div><div class="two-col"><section class="panel"><div class="review-tabs" role="group" aria-label="待上线队列"><button data-action="review-tab" data-value="agents" class="active">待审 Agent <span class="count">${agents.length}</span></button></div>${pendingBody}<details class="published-fold"${publishedFoldOpen?' open':''}><summary>查看已上线 Agent（${publishedAgents.length}）</summary><p class="small muted fold-note">已上线和已下架的 Agent 收在这里。下架会先确认，确认后不再出现在广场。</p>${publishedBody}</details></section><aside class="stack">${pendingPanel}${activePanel}<section class="panel"><h2>互助举报 <span class="count">${reports.length}</span></h2>${reportBody}</section></aside></div>`;
}
const kbTabDefs=[['pending','待审核'],['approved','已入库'],['rejected','已驳回'],['offline','已下架'],['trash','回收站']];
const KB_DOC_AUDIT_ACTIONS=new Set(['资料入库','驳回','修改资料','下架','重新上架','删除','恢复','彻底删除']);
function kbCategories(){return state.docCategories&&typeof state.docCategories==='object'?state.docCategories:{}}
function kbCategoryList(agent){
 const all=kbCategories();
 if(agent&&agent!=='全部')return Array.isArray(all[agent])?all[agent]:[];
 const ids=[...new Set([...(state.agents||[]).map(a=>a.id),...Object.keys(all)])];
 return [...new Set(ids.flatMap(id=>Array.isArray(all[id])?all[id]:[]))];
}
function kbTrashList(){return Array.isArray(state.trash)?state.trash:[]}
function kbDocStatusCounts(){
 const list=state.docs||[];
 return {pending:list.filter(d=>d.status==='pending').length,approved:list.filter(d=>d.status==='approved').length,rejected:list.filter(d=>d.status==='rejected').length,offline:list.filter(d=>d.status==='offline').length,trash:kbTrashList().length};
}
function kbFilterDocs(tab,applySource,ignoreCategory){
 const sourceList=tab==='trash'?kbTrashList():(state.docs||[]).filter(d=>d.status===tab);
 const monthsAgo=n=>{const d=new Date();d.setMonth(d.getMonth()-n);return d};
 return sourceList.filter(d=>{
  if(kbAgentFilter!=='全部'&&d.agent!==kbAgentFilter)return false;
  if(!ignoreCategory){
   if(kbCategoryFilter==='__none__'){if(d.category)return false}
   else if(kbCategoryFilter!=='全部'&&d.category!==kbCategoryFilter)return false;
  }
  if(kbQuery&&!String(d.title||'').toLowerCase().includes(kbQuery.toLowerCase()))return false;
  if(applySource){
   if(docSourceFilter!=='全部'&&(d.sourceKind||'')!==docSourceFilter)return false;
   if(docAgeFilter==='missing'){if(d.collectedAt)return false}
   else if(docAgeFilter!=='全部'){if(!d.collectedAt)return true;if(new Date(d.collectedAt+'T00:00:00')<monthsAgo(Number(docAgeFilter)))return true;return false}
  }
  return true;
 });
}
function kbCard(d,tab){
 const agentName=esc((state.agents||[]).find(a=>a.id===d.agent)?.name||'已不可用');
 const category=esc(d.category||'未分类');
 const preview=esc(String(d.content||'').replace(/\s+/g,' ').slice(0,88));
 const statusLine=tab==='trash'?`<span class="tag amber">回收站</span> <span class="small muted">删除前：${esc(statusLabel[d.deletedFrom]||'已入库')}</span>`:badge(d.status);
 const actions=[`<button class="btn small" data-action="view-doc" data-id="${d.id}">${tab==='pending'?'查看内容并审核':'查看内容'}</button>`];
 if(tab!=='trash')actions.push(`<button class="btn small" data-action="kb-edit" data-id="${d.id}">修改</button>`);
 if(tab==='approved')actions.push(`<button class="btn danger small" data-action="offline" data-kind="doc" data-id="${d.id}">下架</button>`);
 if(tab==='offline')actions.push(`<button class="btn small" data-action="online" data-kind="doc" data-id="${d.id}">重新上架</button>`);
 if(tab==='trash')actions.push(`<button class="btn small" data-action="kb-restore" data-id="${d.id}">恢复</button>`,`<button class="btn danger small" data-action="kb-purge" data-id="${d.id}">彻底删除</button>`);
 else actions.push(`<button class="btn danger small" data-action="kb-delete" data-id="${d.id}">删除</button>`);
 return `<article class="review-card kb-card" data-doc-id="${esc(d.id)}"><div class="review-card-head"><h3>${esc(d.title)}</h3>${statusLine}</div><p class="kb-meta"><span class="tag">${category}</span> 提交人：${esc(d.ownerKind||'—')} · 提交：${esc(d.date||'—')} · 来源类型：${esc(sourceKindLabel[d.sourceKind]||'来源未填写')} · 采集：${esc(d.collectedAt||'未填写')}</p><p class="small muted">目标助手：${agentName} · 来源：${esc(d.source||'—')}</p><p class="small muted kb-preview">${preview}</p><div class="actions">${actions.join('')}</div></article>`;
}
function kbPage(){
 if(!canKbUI())return '<div class="panel lock-page"><div class="agent-icon">'+icon('lock')+'</div><h1>知识库审核</h1><p>仅校集团队和平台管理员可以使用。</p></div>';
 const tab=kbTabDefs.some(t=>t[0]===kbTab)?kbTab:'pending';
 const counts=kbDocStatusCounts();
 const agents=(state.agents||[]).filter(a=>a.id==='life'||a.id==='study'||a.id==='affairs'||a.status==='published');
 const chips=[['全部','全部'],...agents.map(a=>[a.id,a.name])];
 const catNames=kbCategoryList(kbAgentFilter);
 const flatDocs=kbFilterDocs(tab,false,true);
 const catCount=name=>flatDocs.filter(d=>name==='__none__'?!d.category:d.category===name).length;
 const docs=kbFilterDocs(tab,tab==='approved');
 const sourceActive=docSourceFilter!=='全部'||docAgeFilter!=='全部';
 const emptyText=tab==='trash'?'回收站是空的。':tab==='pending'?'资料已处理完，暂无待审核内容。':sourceActive?'没有符合筛选条件的资料。':'暂无符合条件的资料。';
 const listBody=docs.length?docs.map(d=>kbCard(d,tab)).join(''):empty(emptyText);
 const filters=tab==='approved'?`<div class="kb-filters"><p class="small muted">${sourceActive?`符合筛选 ${docs.length} 条`:'筛选资料：按来源类型，或按采集日期找出需要复核的资料。'}</p><div class="review-tabs" role="group" aria-label="按来源类型筛选资料">${[['全部','全部'],...DOC_SOURCE_FILTERS].map(([value,label])=>`<button data-action="doc-filter" data-kind="source" data-value="${value}" class="${docSourceFilter===value?'active':''}">${label}</button>`).join('')}</div><div class="review-tabs" role="group" aria-label="按采集日期筛选资料">${docAgeOptions.map(([value,label])=>`<button data-action="doc-filter" data-kind="age" data-value="${value}" class="${docAgeFilter===value?'active':''}">${label}</button>`).join('')}</div></div>`:'';
 const docAudit=Array.isArray(state.docAudit)?state.docAudit:Array.isArray(state.audit)?state.audit.filter(a=>a&&KB_DOC_AUDIT_ACTIONS.has(a.action)&&a.kind!=='agent'):[];
 const audit=docAudit.slice().reverse().slice(0,8);
 const auditBody=audit.length?audit.map(a=>`<div class="audit-line"><strong>${esc(a.action)}</strong> · ${esc(a.title)}${a.reason?`<br>原因：${esc(a.reason)}`:''}<br>${esc(a.time)}</div>`).join(''):'<p class="small muted" style="margin-top:15px">资料的操作记录会显示在这里。</p>';
 return `${heading('','知识库审核','查看、分类、上传、审核和整理知识库里的全部资料；修改、删除会直接影响助手的回答。',`<button class="btn primary" data-action="kb-upload">${icon('plus')}上传资料</button>`)}<div class="stats kb-stats"><div class="stat"><span>待审核</span><strong>${counts.pending}</strong></div><div class="stat"><span>已入库</span><strong>${counts.approved}</strong></div><div class="stat"><span>已驳回</span><strong>${counts.rejected}</strong></div><div class="stat"><span>已下架</span><strong>${counts.offline}</strong></div><div class="stat"><span>回收站</span><strong>${counts.trash}</strong></div></div><div class="two-col"><section class="panel"><div class="kb-toolbar"><div class="kb-filter-row"><span class="small muted">所属助手</span><div class="review-tabs" role="group" aria-label="按所属助手筛选">${chips.map(([value,label])=>`<button data-action="kb-agent" data-value="${esc(value)}" class="${kbAgentFilter===value?'active':''}">${esc(label)}</button>`).join('')}</div></div><div class="kb-filter-row"><span class="small muted">主题分类</span><div class="review-tabs" role="group" aria-label="按主题分类筛选"><button data-action="kb-category" data-value="全部" class="${kbCategoryFilter==='全部'?'active':''}">全部</button>${catNames.map(name=>`<button data-action="kb-category" data-value="${esc(name)}" class="${kbCategoryFilter===name?'active':''}">${esc(name)} ${catCount(name)}</button>`).join('')}<button data-action="kb-category" data-value="__none__" class="${kbCategoryFilter==='__none__'?'active':''}">未分类 ${catCount('__none__')}</button></div><button class="btn small" data-action="kb-categories">管理分类</button></div><label class="search kb-search">${icon('search')}<input id="kb-search" aria-label="搜索资料标题" placeholder="输入标题中的关键词" value="${esc(kbQuery)}"></label></div><div class="review-tabs" role="group" aria-label="资料状态">${kbTabDefs.map(([value,label])=>`<button data-action="kb-tab" data-value="${value}" class="${tab===value?'active':''}">${label} <span class="count">${counts[value]}</span></button>`).join('')}</div>${filters}${listBody}</section><aside class="stack"><section class="panel"><h2>审核要点</h2><ul class="info-list"><li>对照《知识库管理手册》的入库标准：一条只回答一个问题，正文 500 字以内。</li><li>来源是否清楚，是否有分享权限？</li><li>是否包含个人信息或过期内容？</li><li>通过、驳回和修改都要填写原因，原因会写入最近操作。</li><li>修改、下架、删除会直接影响助手的回答，操作前先核对来源。</li></ul><div class="inline-notice">这里演示的是人工审核流程，不代表已经通过真实安全审查。</div></section><section class="panel"><h2>最近操作</h2>${auditBody}</section></aside></div>`;
}
function kbCategoryOptions(agent,selected){
 return `<option value="">未分类</option>`+kbCategoryList(agent).map(name=>`<option value="${esc(name)}" ${selected===name?'selected':''}>${esc(name)}</option>`).join('');
}
function kbUploadModal(){
 if(!canKbUI())return;
 const agents=(state.agents||[]).filter(a=>a.status==='published');
 const first=agents[0]?.id||'';
 modal('上传资料',`<form id="kb-upload-form"><div class="field"><label for="kb-upload-title">标题 <span class="required">*</span></label><input id="kb-upload-title" name="title" required maxlength="80" placeholder="例如：图书馆借阅指南"></div><div class="form-grid"><div class="field"><label for="kb-upload-agent">助手 <span class="required">*</span></label><select id="kb-upload-agent" name="agent" required data-kb-agent-select>${agents.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div><div class="field"><label for="kb-upload-category">分类</label><select id="kb-upload-category" name="category">${kbCategoryOptions(first,'')}</select></div></div><div class="field"><label for="kb-upload-source">来源 <span class="required">*</span></label><input id="kb-upload-source" name="source" required maxlength="150" placeholder="例如：学校公开通知"></div><div class="field"><label for="kb-upload-content">正文 <span class="required">*</span></label>${docDropzone('kb-doc-file','kb-file-note')}<textarea id="kb-upload-content" name="content" required maxlength="20000" rows="6" placeholder="填写需要审核的文字。选择 TXT / MD 后会自动填入；PDF / Word 请把摘要粘贴到这里。"></textarea><small>PDF / Word 不会被解析，请自行粘贴摘要。</small></div>${sourceFields({},'kb-upload-meta',{collapsed:true})}<div class="field"><label for="kb-upload-mode">入库方式</label><select id="kb-upload-mode" name="mode"><option value="pending">提交到待审核（默认）</option><option value="direct">直接入库</option></select><small>选「直接入库」会跳过待审核，资料立刻可以被助手检索到，并记入最近操作。</small></div><label class="check"><input type="checkbox" name="consent" required><span>我确认资料可公开分享，不含敏感信息；入库后允许把相关片段发送至云端 AI。</span></label><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">${icon('upload')}上传</button></div></form>`);
}
function kbEditModal(id){
 if(!canKbUI())return;
 const d=(state.docs||[]).find(d=>d.id===id);if(!d)return toast('只能修改尚未删除的资料，回收站里的资料请先恢复。');
 const agents=(state.agents||[]).filter(a=>a.status==='published'||a.id===d.agent);
 modal('修改资料',`<form id="kb-edit-form" data-id="${esc(d.id)}"><div class="field"><label for="kb-edit-title">资料标题 <span class="required">*</span></label><input id="kb-edit-title" name="title" required maxlength="80" value="${esc(d.title||'')}"></div><div class="form-grid"><div class="field"><label for="kb-edit-agent">所属助手 <span class="required">*</span></label><select id="kb-edit-agent" name="agent" required data-kb-agent-select>${agents.map(a=>`<option value="${a.id}" ${a.id===d.agent?'selected':''}>${esc(a.name)}</option>`).join('')}</select></div><div class="field"><label for="kb-edit-category">分类</label><select id="kb-edit-category" name="category">${kbCategoryOptions(d.agent,d.category||'')}</select></div></div><div class="field"><label for="kb-edit-source">资料来源 <span class="required">*</span></label><input id="kb-edit-source" name="source" required maxlength="150" value="${esc(d.source||'')}"></div>${sourceFields(d,'kb-edit-meta')}<div class="field"><label for="kb-edit-content">资料内容 <span class="required">*</span></label><textarea id="kb-edit-content" name="content" required maxlength="20000" rows="6">${esc(d.content||'')}</textarea></div><div class="field"><label for="kb-edit-reason">修改原因（选填）</label><input id="kb-edit-reason" name="reason" maxlength="300" placeholder="选填，例如：更新了 2026 年的开放时间"><small>可以不填。填写后会写入最近操作和修改历史；修改前的内容会保留，最多保留最近 5 次。</small></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">保存修改</button></div></form>`);
}
function kbDeleteModal(id){
 if(!canKbUI())return;
 const d=(state.docs||[]).find(d=>d.id===id);if(!d)return;
 modal('删除资料',`<p>确认删除「${esc(d.title)}」？</p><p class="small muted">删除后，这条资料会进入回收站，不再出现在各个列表中，助手也检索不到；引用过它的历史对话会一并清除。之后可以在「回收站」里恢复。</p><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="button" data-action="confirm-kb-delete" data-id="${esc(d.id)}">确认删除</button></div>`);
}
function kbPurgeModal(id){
 if(!canKbUI())return;
 const d=kbTrashList().find(d=>d.id===id);if(!d)return;
 modal('彻底删除资料',`<p>确认彻底删除「${esc(d.title)}」？</p><p class="small muted">彻底删除后，这条资料会从知识库文件中移除，无法恢复。</p><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="button" data-action="confirm-kb-purge" data-id="${esc(d.id)}">确认彻底删除</button></div>`);
}
function kbCategoryModal(){
 if(!canKbUI())return;
 const agents=(state.agents||[]).filter(a=>a.id==='life'||a.id==='study'||a.id==='affairs'||a.status==='published');
 const all=kbCategories();
 const section=agents.map(a=>{
  const list=Array.isArray(all[a.id])?all[a.id]:[];
  const rows=list.length?list.map(name=>`<div class="kb-cat-row"><span>${esc(name)}</span><span class="actions"><button class="btn text small" type="button" data-action="kb-cat-rename" data-agent="${esc(a.id)}" data-name="${esc(name)}">改名</button><button class="btn text small" type="button" data-action="kb-cat-remove" data-agent="${esc(a.id)}" data-name="${esc(name)}">删除</button></span></div>`).join(''):'<p class="small muted">还没有分类。</p>';
  return `<section class="kb-cat-panel"><h3>${esc(a.name)}</h3>${rows}<div class="kb-cat-add"><input id="kb-cat-new-${esc(a.id)}" maxlength="20" placeholder="新分类名称" aria-label="${esc(a.name)}的新分类名称"><button class="btn small" type="button" data-action="kb-cat-add" data-agent="${esc(a.id)}">添加</button></div></section>`;
 }).join('');
 modal('管理分类','<p class="small muted">每个助手的分类各自独立。改名后，分类下的资料自动跟着改名；只有分类下没有资料时才能删除。</p><div class="stack kb-cat-list">'+section+'</div><div class="modal-actions"><button class="btn" type="button" data-action="close">关闭</button></div>');
}
function kbCategoryRenameModal(agent,name){
 if(!canKbUI()||!agent||!name)return;
 modal('给分类改名',`<form id="kb-cat-rename-form" data-agent="${esc(agent)}" data-from="${esc(name)}"><div class="field"><label for="kb-cat-rename-name">新的分类名称 <span class="required">*</span></label><input id="kb-cat-rename-name" name="name" required maxlength="20" value="${esc(name)}"></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">保存</button></div></form>`);
}
function kbCategoryRemoveModal(agent,name){
 if(!canKbUI()||!agent||!name)return;
 modal('删除分类',`<p>确认删除分类「${esc(name)}」？只有分类下没有资料时才能删除；有资料的分类，要先把资料改到别的分类。</p><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="button" data-action="confirm-kb-cat-remove" data-agent="${esc(agent)}" data-name="${esc(name)}">确认删除</button></div>`);
}
async function loadBoard(){try{const data=await api('board');boardListings=data.listings||[];boardExpired=Array.isArray(data.expired)?data.expired:[];boardMine=Array.isArray(data.mine)?data.mine:[];boardInbox=Array.isArray(data.inbox)?data.inbox:[];if('reviewMode' in data)boardReviewMode=data.reviewMode===true;if('account' in data)account=data.account}catch(e){toast(e.message)}}
function boardUnreadTotal(){return (Array.isArray(boardInbox)?boardInbox:[]).reduce((n,t)=>n+(Number(t.unread)||0),0)}
async function refreshBoardQuietly(){
 if(!account||!['board','help','mine'].includes(route().page)||busy)return;
 if(document.getElementById('modal')?.open)return;
 const active=document.activeElement;
 if(active&&['INPUT','TEXTAREA','SELECT'].includes(active.tagName))return;
 if([...document.querySelectorAll('#app textarea,#app input')].some(el=>{
  if(el.type==='hidden'||el.type==='file')return false;
  const value=String(el.value||'').trim();
  if(!value)return false;
  return el.tagName==='TEXTAREA'||value!==String(el.defaultValue||'').trim();
 }))return;
 const before=JSON.stringify({listings:boardListings,expired:boardExpired,inbox:boardInbox});
 try{
  const data=await api('board');boardListings=data.listings||[];boardExpired=Array.isArray(data.expired)?data.expired:[];boardInbox=Array.isArray(data.inbox)?data.inbox:[];if('account' in data)account=data.account;
  if(JSON.stringify({listings:boardListings,expired:boardExpired,inbox:boardInbox})===before)return;
  if(boardUnreadTotal()>0)toast('求助通达有 '+boardUnreadTotal()+' 条未读消息');
  render();
 }catch{}
}
let boardPoll=null;
function startBoardPolling(){
 if(boardPoll!==null)return;
 boardPoll=setInterval(refreshBoardQuietly,45000);
 window.addEventListener('focus',refreshBoardQuietly);
}
function openOfferModal(offers){
 const list=Array.isArray(offers)?offers.filter(o=>o&&o.listingId):[];
 if(!list.length)return;
 const one=list.length===1;
 const cards=list.map(o=>'<article class="offer-card">'+listingThumb(o)+'<p><span class="tag blue">'+esc(o.type||'互助')+'</span> '+(roleTag(o.role)?'<span class="tag">'+esc(roleTag(o.role))+'</span> ':'')+esc(listingHeadline(o))+'</p><small class="muted">'+esc(o.ownerName||'登记同学')+(listingWhen(o)?' · '+esc(listingWhen(o)):'')+'</small>'+(one?'':'<div class="modal-actions"><button class="btn primary" type="button" data-action="board-accept" data-id="'+esc(o.listingId)+'">同意开聊</button><button class="btn small" type="button" data-action="board-report" data-id="'+esc(o.listingId)+'">举报</button></div>')+'</article>').join('');
 const lead=one
  ?'<p>找到同学「'+esc(list[0].ownerName||'登记同学')+'」登记的「'+esc(listingHeadline(list[0]))+'」。同意后打开一对一对话；考虑一下就留在当前结果，不会建聊。</p>'
  :'<p>找到 '+list.length+' 条意思和时间对得上的登记。选一位开聊，或先考虑一下（不会建聊）。</p>';
 const actions=one
  ?'<div class="modal-actions"><button class="btn primary" type="button" data-action="board-accept" data-id="'+esc(list[0].listingId)+'">同意开聊</button><button class="btn small" type="button" data-action="board-report" data-id="'+esc(list[0].listingId)+'">举报</button><button class="btn" type="button" data-action="board-decline">考虑一下</button></div>'
  :'<div class="modal-actions"><button class="btn" type="button" data-action="board-decline">考虑一下</button></div>';
 modal(one?'要和这位同学开聊吗？':'选一位同学开聊',lead+cards+actions);
}
function openDmModal(data,listingId,threadId){
 dmListingId=listingId;
 const msgs=(data.messages||[]).map(m=>'<div class="message '+(m.mine===true||(account&&m.from===account.studentId)?'user':'')+'"><div class="bubble">'+esc(m.text)+'<br><small>'+esc(String(m.time||'').replace('T',' ').slice(0,16))+'</small></div></div>').join('');
 modal('与 '+esc(data.peer?.displayName||'登记同学')+' 交流',listingThumb(data.listing)+'<p class="small muted" style="margin-bottom:12px">关于：'+esc(listingHeadline(data.listing||{}))+' · '+esc(listingWhen(data.listing||{}))+(data.listing?.contact?' · 对方联系方式：'+esc(data.listing.contact):'')+'</p><div class="messages" style="min-height:180px;max-height:280px;border:1px solid var(--line);border-radius:10px;margin-bottom:12px">'+(msgs||'<div class="empty"><p>还没有消息，打个招呼吧。</p></div>')+'</div><form id="dm-form" data-id="'+esc(listingId||'')+'"'+(threadId?' data-thread="'+esc(threadId)+'"':'')+'><div class="field"><label for="dm-text">消息</label><textarea id="dm-text" name="text" required maxlength="500" rows="3" placeholder="礼貌说明来意"></textarea></div><div class="modal-actions"><button class="btn" type="button" data-action="close">关闭</button><button class="btn primary" type="submit">发送</button></div></form>');
}
function reportModal(listingId){
 modal('举报这条登记','<form id="board-report-form" data-id="'+esc(listingId)+'"><p class="small muted">举报会交给管理员处理；同一条登记只能举报一次，滥用举报会受限。</p><div class="field"><label for="report-reason">举报原因 *</label><textarea id="report-reason" name="reason" required minlength="2" maxlength="300" rows="3" placeholder="例如：联系方式是广告，或内容与描述不符"></textarea></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="submit">提交举报</button></div></form>');
}
function boardReviewModal(listingId){
 modal('驳回这条登记','<form id="board-review-form" data-id="'+esc(listingId)+'"><p class="small muted">驳回原因会显示给发布者，请写清楚需要修改的地方。</p><div class="field"><label for="board-review-reason">驳回原因 *</label><textarea id="board-review-reason" name="reason" required minlength="2" maxlength="300" rows="3"></textarea></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="submit">确认驳回</button></div></form>');
}
function render(){
 const r=route(),routeKey=r.page+'/'+(r.id||'')+'/'+(r.source||'');
 if(r.page==='chat'&&routeKey!==lastChatRouteKey){
  pinnedConversation=false;
  conversationMessages=[];
  loadedConversationId='';
  conversationLoading=false;
  conversationLoadingId='';
  conversationLoadFailedId='';
 }
 lastChatRouteKey=routeKey;
 if(r.page==='chat')ensureActiveConversation();
 if(r.page==='chat'&&chatV2Agent(r.id)&&activeConversationId&&loadedConversationId!==activeConversationId){
  const cached=cachedConversationMessages(activeConversationId);
  if(cached){conversationMessages=cached;loadedConversationId=activeConversationId;conversationLoading=false;conversationLoadingId='';conversationLoadFailedId='';}
 }
 if(r.page==='chat'&&chatV2Agent(r.id)&&activeConversationId&&loadedConversationId!==activeConversationId)conversationLoading=true;
 if(account?.mustChangePwd&&r.page!=='login'){location.hash='#login';return}
 if(isStudent()&&['team','kb','admin'].includes(r.page)){if(location.hash!=='#board')location.hash='#board';return}
 if(r.page==='upload'&&!isStudent()){if(location.hash!=='#kb')location.hash='#kb';return}
 document.title=r.page==='home'?'TDHub':`${pageTitle(r)} · TDHub`;
 const pages={home:entrySplash,gallery,board:boardPage,help:helpPage,mine:myRequestsPage,upload,team,kb:kbPage,chat,admin,login:loginPage};
 const prev=r.page==='chat'?document.getElementById('messages'):null,prevTop=prev?prev.scrollTop:0,prevScope=prev?.dataset?.scope||'',prevNear=!prev||prev.scrollHeight-prev.scrollTop-prev.clientHeight<120;
 document.getElementById('app').innerHTML=shell(pages[r.page]());
 if(r.page==='home'){ensurePosters().then(()=>{if(route().page!=='home')return;paintPoster();syncPosterAutoplay(false)}).catch(()=>{})}
 if(r.page==='chat'){
  const el=document.getElementById('messages');
  // 通达AI：发新问题或原本就在底部时才贴底，翻看历史时不被拉回。
  if(el){el.scrollTop=!prevScope||el.dataset?.scope!==prevScope||chatScrollEnd||prevNear?el.scrollHeight:prevTop;chatScrollEnd=false}
  const form=document.getElementById('chat-form');growChatInput(form&&form.querySelector?.('textarea'));
  if(chatV2Agent(r.id)&&activeConversationId&&loadedConversationId!==activeConversationId)loadConversation(activeConversationId,true);
  warmChatConversationCache();
 }
 if(['board','help','mine'].includes(r.page)&&boardNeedsRefresh&&!boardBusy){
  boardBusy=true;boardNeedsRefresh=false;
  loadBoard().then(()=>{
   boardBusy=false;
   const pageNow=route().page;
   if(['board','help','mine'].includes(pageNow)){
    document.getElementById('app').innerHTML=shell(pages[pageNow]());
    updateBusy()
   }
  }).catch(()=>{boardBusy=false;boardNeedsRefresh=true})
 }
 updateBusy();syncPosterAutoplay(false);tourAfterRender()
}
function adminResetPasswordModal(id){modal('重置密码','<form id="admin-reset-form" data-id="'+esc(id)+'"><p class="small muted">留空会自动生成一次性初始密码。重置后旧会话立即失效，下次登录必须改密。</p><div class="field"><label for="admin-reset-pass">新初始密码</label><input id="admin-reset-pass" name="password" type="text" minlength="8" maxlength="72" placeholder="留空自动生成"></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn danger" type="submit">确认重置</button></div></form>');}
function modal(title,body){const d=document.getElementById('modal');d.classList.remove('modal-v2');d.innerHTML=`<div class="modal-inner"><div class="modal-head"><h2 id="dialog-title">${title}</h2><button class="close" aria-label="关闭弹窗" data-action="close">${icon('close')}</button></div>${body}</div>`;d.setAttribute('aria-labelledby','dialog-title');if(!d.open)d.showModal()}
function profileDialog(){
 if(!account)return goLogin();
 const src=listingImageUrl(account.avatar||''),name=account.displayName||'同学';
 const initial=esc(String(name).trim().slice(0,1)||'同');
 modal('编辑资料','<form id="profile-form"><div class="profile-avatar-row"><span class="avatar avatar-lg" id="profile-avatar-preview" aria-hidden="true">'+(src?'<img class="avatar-img" src="'+esc(src)+'" alt="">':initial)+'</span><div class="field profile-avatar-field"><label for="profile-avatar-input">头像图片</label><input id="profile-avatar-input" name="avatar" type="file" accept="image/*"><small class="muted">支持常见图片格式，4 MB 以内</small></div></div><div class="field"><label for="profile-name">昵称</label><input id="profile-name" name="displayName" required maxlength="20" value="'+esc(name)+'" placeholder="例如：小陈"></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">保存</button></div></form>');
}
function openAuthDialog(){goLogin()}
function closeModal(){document.getElementById('modal').close()}
function id(prefix){return prefix+'-'+(globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2))}

function canReadDoc(d){if(!d)return false;if(canKbUI()||d.owner===docOwnerKey())return true;const a=state.agents.find(a=>a.id===d.agent);return a&&((me().role==='team'&&ours(a))||(d.status==='approved'&&a.status==='published'))}

function publicLinks(doc){
 const urls=[...new Set(((doc.sourceUrl||'')+'\n'+doc.source+'\n'+doc.content).match(/https?:\/\/[^\s<>"'（）｜，。；]+/g)||[])].filter(u=>{try{const v=new URL(u);return ['https:','http:'].includes(v.protocol)&&!v.username&&!v.password}catch{return false}}).slice(0,6);
 return urls.length?'<div class="source-links">'+urls.map((u,i)=>'<a class="btn small" href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">查看原始来源'+(urls.length>1?' '+(i+1):'')+' ↗</a>').join('')+'</div>':'';
}
function cityMapUrl(keyword){return 'https://uri.amap.com/search?'+new URLSearchParams({keyword:'南京邮电大学通达学院附近 '+(keyword.trim()||'美食'),city:'扬州',view:'list',src:'campus-agent',callnative:'0'})}

function viewDoc(id){
 const d=(state.docs||[]).find(d=>d.id===id)||(state.trash||[]).find(d=>d.id===id);
 if(!canReadDoc(d))return toast('资料已不可用，或当前身份无法查看。');
 const kb=canKbUI();
 const agentName=state.agents.find(a=>a.id===d.agent)?.name||'已不可用';
 const extra=kb?`<p class="small muted">所属助手：${esc(agentName)} · 分类：${esc(d.category||'未分类')}${d.ownerKind?` · 提交人：${esc(d.ownerKind)}`:''}${d.deletedAt?` · 删除于 ${esc(d.deletedAt)}`:''}</p>`:'';
 const hist=kb&&Array.isArray(d.history)&&d.history.length?`<div class="kb-history"><h4>修改历史（最近 ${d.history.length} 次）</h4>${d.history.slice().reverse().map(h=>`<details><summary>${esc(h.time||'')} · ${esc(h.by||'')}${h.reason?` · 原因：${esc(h.reason)}`:''}</summary><p class="small muted">修改前标题：${esc(h.before?.title||'')} · 来源：${esc(h.before?.source||'')}</p><pre class="document-body">${esc(h.before?.content||'')}</pre></details>`).join('')}</div>`:'';
 modal('资料详情',`<h3>${esc(d.title)}</h3><p class="small muted" style="margin:8px 0">${esc(d.source)} · ${d.date}</p><p style="margin-bottom:8px">${badge(d.status)}${d.deletedAt?` <span class="tag amber">回收站</span>`:''}</p>${extra}${sourceDetails(d)}${publicLinks(d)}<div class="document-body">${esc(d.content)}</div><p class="small muted" style="margin-top:12px">附件：${esc(d.filename||'未选择文件')}（仅保留文件名与上述文字）</p>${hist}${kb&&d.status==='pending'&&!d.deletedAt?`<div class="modal-actions"><button class="btn danger" data-action="reject" data-kind="doc" data-id="${d.id}">驳回</button><button class="btn primary" data-action="approve" data-kind="doc" data-id="${d.id}">${icon('check')}通过并入库</button></div>`:''}`);
}
function agentForm(agentId){if(me().role!=='team'&&me().role!=='admin')return toast('请先切换为团队成员或管理员。');const a=agentId?state.agents.find(a=>a.id===agentId&&ours(a)):null;if(agentId&&(!a||a.status==='pending'))return toast('当前无法编辑该助手。');modal(a?'编辑 Agent':'创建 Agent',`<form id="agent-form" data-id="${a?.id||''}"><div class="field"><label for="agent-name">助手名称 *</label><input id="agent-name" name="name" required maxlength="35" value="${esc(a?.name||'')}" placeholder="例如：新生入学助手"></div><div class="field"><label for="agent-category">所属分类 *</label><select id="agent-category" name="category">${['校园生活','学习资料','学校事务'].map(c=>`<option ${a?.category===c?'selected':''}>${c}</option>`).join('')}</select></div><div class="field"><label for="agent-desc">助手介绍 *</label><textarea id="agent-desc" name="description" maxlength="180" required rows="2" placeholder="这个助手能帮助同学解决什么问题？">${esc(a?.description||'')}</textarea></div><div class="field"><label for="agent-rules">回答规则 *</label><textarea id="agent-rules" name="rules" required maxlength="1500" rows="3">${esc(a?.rules||'仅根据已审核资料回答，标注来源；缺少依据时明确说明，不编造内容。')}</textarea></div><div class="inline-notice">${a?.status==='published'?'已上线助手修改后会回到草稿状态，需要重新审核上线。':'保存为草稿后，在团队工作台提交审核。'}每个助手关联独立的资料列表，上线后可通过资料贡献入口添加。</div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">保存草稿</button></div></form>`)}
function reviewAgent(id){if(!isSuperAdminUI())return;const a=state.agents.find(a=>a.id===id&&a.status==='pending');if(!a)return;modal('审核 Agent',`<h3>${esc(a.name)}</h3><p class="small muted" style="margin:8px 0 18px">${teamName(a.team)} · ${a.category}</p><div class="aside-title">助手介绍</div><div class="document-body">${esc(a.description)}</div><div class="aside-title" style="margin-top:20px">回答规则</div><div class="document-body">${esc(a.rules)}</div><div class="modal-actions"><button class="btn danger" data-action="reject" data-kind="agent" data-id="${a.id}">驳回</button><button class="btn primary" data-action="approve" data-kind="agent" data-id="${a.id}">通过并上线</button></div>`)}
function reviewReasonForm(kind,id,decision){if(!['doc','agent'].includes(kind)||!['approve','reject'].includes(decision))return;if(kind==='doc'?!canKbUI():!isSuperAdminUI())return;const approve=decision==='approve';const label=approve?'通过原因':'驳回原因';const placeholder=approve?'说明通过依据，例如：来源清楚，内容适合该助手。':'说明需要修改的内容，例如：请补充资料来源。';modal(approve?'填写通过原因':'填写驳回原因',`<form id="review-form" data-kind="${esc(kind)}" data-id="${esc(id)}" data-decision="${decision}"><div class="field"><label for="review-reason">${label} *</label><textarea id="review-reason" name="reason" required maxlength="300" placeholder="${placeholder}"></textarea><small>原因会写入审核记录。去掉空白后不能为空。</small><p id="review-reason-error" class="reason hidden" role="alert"></p></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn ${approve?'primary':'danger'}" type="submit">${approve?'确认通过':'确认驳回'}</button></div></form>`)}
function editDoc(id){const d=state.docs.find(d=>d.id===id&&d.owner===currentProfile&&d.status==='rejected');if(!d)return;modal('修改资料并重新提交',`<form id="edit-doc-form" data-id="${d.id}"><div class="reason">审核意见：${esc(d.reason)}</div><div class="field" style="margin-top:16px"><label for="edit-title">资料标题 *</label><input id="edit-title" name="title" required maxlength="80" value="${esc(d.title)}"></div><div class="field"><label for="edit-source">资料来源 *</label><input id="edit-source" name="source" required maxlength="150" value="${esc(d.source)}"></div>${sourceFields(d,'edit-meta')}<div class="field"><label for="edit-content">资料内容 *</label><textarea id="edit-content" name="content" required maxlength="20000">${esc(d.content)}</textarea></div><div class="modal-actions"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">重新提交审核</button></div></form>`)}
async function sendChat(question){
 const q=question.trim();if(!q||q.length>500||busy||conversationLoading)return;
 const r=route(),aid=r.id,source=r.source==='gallery'?'gallery':'',scopeKey=aid+(source?':'+source:'');
 const knowledgeOnly=aid!=='affairs'||source==='gallery';
 ensureActiveConversation();
 const draftKey=chatV2Agent(aid)?chatDraftKey(scopeKey):scopeKey;
 if(!knowledgeOnly&&aid==='life'&&placesUi.useForAnswer&&Date.parse(placesUi.result?.expiresAt||'')<=Date.now()){placesUi.useForAnswer=false;placesUi.result=null;placesUi.error='地图结果已过期，已取消引用。请重新查询地点后提问。';chatDrafts[draftKey]=q;render();return toast(placesUi.error)}
 if(ai.configIssue){chatErrors[draftKey]=ai.configIssue;chatDrafts[draftKey]=q;render();return toast('请检查项目根目录 .env 中的 CAMPUS_AI_MODEL。')}
 const profile=currentProfile,conversationId=activeConversationId;
 busy=true;delete chatErrors[draftKey];delete chatDrafts[draftKey];pendingChat={aid,scope:source,question:q,conversationId,streamText:''};chatScrollEnd=true;render();
 try{
  const payload={agentId:aid,question:q,cloudConsent:true,webConsent:true,...(source?{scope:source}:{}),...(conversationId?{conversationId}:{}),...(!knowledgeOnly&&aid==='life'&&placesUi.useForAnswer&&placesUi.result?.contextToken?{placesContext:placesUi.result.contextToken}:{})};
  // 三个助手统一走 SSE 逐字输出；其他未纳入的助手保持一次性返回。
  const data=chatV2Agent(aid)
   ?await apiStream('chat/stream',payload,{
     onToken:token=>{if(pendingChat){pendingChat.streamText=(pendingChat.streamText||'')+token;scheduleStreamPaint()}},
     onReset:()=>{if(pendingChat){pendingChat.streamText='';scheduleStreamPaint()}}
    })
   :await api('chat',payload);
  if(currentProfile===profile){
   applyResult(data);
   if(chatV2Agent(aid)&&data.conversationId&&route().id===aid&&(route().source||'')===source){
    conversationMessages=[...conversationMessages,{role:'user',text:q,time:new Date().toISOString()},data.message];
    activeConversationId=data.conversationId;loadedConversationId=data.conversationId;conversationLoading=false;conversationLoadingId='';conversationLoadFailedId='';
    rememberConversation(activeConversationId,conversationMessages);
    newChatIntent=false;pinnedConversation=true;storeActiveConversation(activeConversationId,aid,source);
   }
  }
 }catch(e){
  chatErrors[draftKey]=e.message;chatDrafts[draftKey]=q;
  try{const latest=await api('config');if(currentProfile===profile)applyResult(latest)}catch{}
  toast(e.message)
 }finally{
  clearStreamPaint();busy=false;pendingChat=null;chatScrollEnd=true;render();
  const input=document.querySelector('#chat-form textarea');
  if(input&&route().id===aid){if(chatErrors[draftKey])input.value=q;input.focus()}
 }
}
document.addEventListener('change',async e=>{
 if(e.target.id==='profile')return switchProfile(e.target.value);
 if(e.target.id==='profile-avatar-input'){
  const input=e.target,file=input.files&&input.files[0],preview=document.getElementById('profile-avatar-preview');
  if(!file)return;
  if(file.size>4*1024*1024){input.value='';return toast('头像请小于 4 MB。')}
  if(preview&&typeof FileReader!=='undefined'){const reader=new FileReader();reader.onload=()=>{if(typeof reader.result==='string')preview.innerHTML='<img class="avatar-img" alt="" src="'+reader.result+'">'};reader.readAsDataURL(file)}
  return;
 }
 if(e.target.id==='board-image'){
  const input=e.target,note=document.getElementById('board-image-note'),files=[...(input.files||[])];
  if(!files.length){clearBoardImagePreview();if(note)note.textContent=BOARD_IMAGE_NOTE;return}
  for(const file of files){
   let mime='';
   try{mime=await classifyBoardFile(file)}catch{mime=''}
   if(!input.isConnected)return;
   if(!mime){input.value='';clearBoardImagePreview();if(note)note.textContent=BOARD_IMAGE_NOTE;return toast('有图片不是支持的格式，或超过 4 MB。请使用 JPEG、PNG、WebP、GIF 等，每张 4 MB 以内。')}
  }
  if(!input.isConnected)return;
  renderBoardImagePreview([...input.files||[]]);
  if(note)note.textContent='已选择 '+files.length+' 张。不要上传证件、人脸特写等敏感个人信息。';
  return;
 }
 if(e.target&&(e.target.id==='doc-file'||e.target.id==='kb-doc-file')){
  const input=e.target,file=input.files&&input.files[0];if(!file)return;
  await processDocFile(input,file);
  return;
 }
});
function dropzoneFor(e){
 const target=e.target;if(!target||typeof target.closest!=='function')return null;
 const zone=target.closest('.dropzone');return zone&&typeof zone.querySelector==='function'?zone:null;
}
document.addEventListener('dragover',e=>{
 const zone=dropzoneFor(e);if(!zone)return;
 const types=e.dataTransfer&&e.dataTransfer.types;
 if(types&&!Array.from(types).includes('Files'))return;
 e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';zone.classList.add('is-dragover');
});
document.addEventListener('dragleave',e=>{
 const zone=dropzoneFor(e);if(!zone)return;
 if(!e.relatedTarget||typeof zone.contains!=='function'||!zone.contains(e.relatedTarget))zone.classList.remove('is-dragover');
});
document.addEventListener('drop',e=>{
 const zone=dropzoneFor(e);if(!zone)return;
 e.preventDefault();zone.classList.remove('is-dragover');
 const file=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(!file)return;
 const input=zone.querySelector('.dropzone-input');if(!input)return;
 try{if(typeof DataTransfer!=='undefined'&&input.files!==undefined){const dt=new DataTransfer();dt.items.add(file);input.files=dt.files}}catch{}
 processDocFile(input,file);
});
// Trackpad pinch is a ctrl+wheel on Chrome and Firefox, and a gesture event on
// Safari. Cancel that default only while the event target is the poster itself.
// The drawer, the menu button, business pages, and Ctrl/Cmd +/- are untouched.
// This does not change the viewport meta and cannot stop an OS zoom gesture.
function posterPinchTarget(target){
 if(route().page!=='home')return false;
 const node=target&&target.nodeType===3?target.parentElement:target;
 return !!node?.closest?.('.poster-stage');
}
function blockPosterPinch(e){
 if(!posterPinchTarget(e.target))return;
 if(e.cancelable===false)return;
 e.preventDefault();
}
document.addEventListener('wheel',e=>{
 if(!e.ctrlKey)return;
 blockPosterPinch(e);
},{passive:false,capture:true});
document.addEventListener('touchmove',e=>{
 if(!e.touches||e.touches.length<2)return;
 blockPosterPinch(e);
},{passive:false,capture:true});
document.addEventListener('gesturestart',blockPosterPinch,{passive:false,capture:true});
document.addEventListener('gesturechange',blockPosterPinch,{passive:false,capture:true});
document.addEventListener('toggle',e=>{if(e.target.classList?.contains('published-fold'))publishedFoldOpen=e.target.open},true);
document.addEventListener('click',async e=>{
 const tourHit=e.target.closest?.('#tour-root [data-action]');
 if(tourHit){const ta=tourHit.dataset.action;if(ta==='tour-next')tourMove(1);else if(ta==='tour-prev')tourMove(-1);else if(ta==='tour-skip')tourFinish(true);return}
 if(tour.active)return;
 const menuBtn=e.target.closest?.('.menu-square');
 const inMenu=e.target.closest?.('#site-menu');
 const overlayNav=!navDocked();
 if(menuOpen&&overlayNav&&!menuBtn&&!inMenu){setMenu(false);if(e.target.closest?.('.poster-stage'))return}
 if(inMenu&&e.target.closest?.('a[href^="#"]')){if(overlayNav)setMenu(false);return}
 const el=e.target.closest('[data-action]');if(!el)return;const a=el.dataset;
 if(a.action==='menu'){setMenu(!menuOpen);return}
 if(a.action==='enter-platform')return enterPlatform();
 if(a.action==='close'||a.action==='board-decline')return closeModal();
 if(a.action==='nav')return go(a.page);
 if(a.action==='tour-start'){if(!account)return goLogin();themePanelOpen=false;render();return tourStart()}
 if(a.action==='theme-panel'){themePanelOpen=!themePanelOpen;return render()}
 if(a.action==='theme-set'){const next=a.value==='deepblue'?'deepblue':'light';setTheme(next);render();return toast('已切换为'+themeName(next))}
 if(a.action==='theme-toggle'){const next=theme==='deepblue'?'light':'deepblue';setTheme(next);render();return toast(next==='deepblue'?'已切换为夜晚模式':'已切换为白天模式')}
 if(a.action==='toggle-ai-sidebar'){if(historyNarrow())setHistoryOpen(!historyOpen);else setHistoryCollapsed(!historyCollapsed);return}
 if(a.action==='open-publish-help'){return openPublishHelpModal()}
 if(a.action==='board-cat'){boardCategoryFilter=a.value||'全部';return render()}
 if(a.action==='board-reset-filters'){boardCategoryFilter='全部';boardSearchQuery='';boardDateFilter='all';boardDateCustom='';return render()}
 if(a.action==='board-expired-toggle'){boardExpiredExpanded=!boardExpiredExpanded;return render()}
 if(a.action==='auth-open'){if(!account)goLogin();return}
 if(a.action==='open-profile'){if(!account)return goLogin();profileDialog();return}
 if(a.action==='auth-tab'){authMode=a.value==='register'?'register':'login';authForgot=false;return render()}
 if(a.action==='auth-peek'){authShowPassword=!authShowPassword;const pass=document.getElementById('auth-pass');if(pass)pass.type=authShowPassword?'text':'password';el.textContent=authShowPassword?'隐藏':'显示';el.setAttribute('aria-pressed',authShowPassword?'true':'false');return}
 if(a.action==='auth-forgot'){authForgot=true;return render()}
 if(a.action==='chat'){const source=a.source==='gallery'?'gallery':'',key=a.id+(source?':'+source:'');delete chatErrors[key];const inPills=Boolean(el.closest?.('.td-assistants'));if(inPills){newChatIntent=false;pinnedConversation=false}return go('chat',a.id,source,inPills&&source?'ai':'')}
 if(a.action==='prefill-chat'){const id=a.id,key=chatV2Agent(id)?'new:'+id:id;if(chatV2Agent(id))newConversationState(id,'');chatDrafts[key]=a.value||'';delete chatErrors[key];return go('chat',id)}
 if(a.action==='category'){category=a.value;return render()}
 if(a.action==='board-date-filter'){const value=['all','today','week'].includes(a.value)?a.value:'all';boardDateFilter=value;if(value!=='custom')boardDateCustom='';return render()}
 if(a.action==='board-detail')return boardDetailModal(a.id,a.context==='mine'?'mine':'board');
 if(a.action==='board-help')return boardHelpModal(a.id);
 if(a.action==='board-help-login'){closeModal();goLogin();return toast('请先登录，再提交帮助。')}
 if(a.action==='board-resolve')return boardResolveModal(a.id);
 if(a.action==='board-delete')return boardDeleteModal(a.id);
 if(a.action==='conversation-open')return openConversation(a.id);
 if(a.action==='conversation-new')return startNewConversation();
 if(a.action==='conversation-delete')return conversationDeleteModal(a.id);
 if(a.action==='conversation-toggle-history'){setHistoryOpen(!historyOpen);if(historyOpen)setTimeout(()=>document.querySelector?.('.chat-history-open')?.focus(),0);return}
 if(a.action==='conversation-collapse-history'){setHistoryCollapsed(true);setTimeout(()=>document.querySelector?.(historyNarrow()?'.chat-history-toggle':'.chat-history-expand')?.focus(),0);return}
 if(a.action==='conversation-expand-history'){setHistoryCollapsed(false);setTimeout(()=>document.querySelector?.('.chat-history-new')?.focus(),0);return}
 if(a.action==='conversation-close-history'){setHistoryOpen(false);return}
 if(a.action==='confirm-conversation-delete')return deleteConversation(a.id);
 if(a.action==='kb-tab'){kbTab=a.value;return render()}
 if(a.action==='kb-agent'){kbAgentFilter=a.value;const cats=kbCategoryList(kbAgentFilter);if(kbCategoryFilter!=='全部'&&kbCategoryFilter!=='__none__'&&!cats.includes(kbCategoryFilter))kbCategoryFilter='全部';return render()}
 if(a.action==='kb-category'){kbCategoryFilter=a.value;return render()}
 if(a.action==='kb-upload')return kbUploadModal();
 if(a.action==='kb-edit')return kbEditModal(a.id);
 if(a.action==='kb-delete')return kbDeleteModal(a.id);
 if(a.action==='kb-purge')return kbPurgeModal(a.id);
 if(a.action==='kb-categories')return kbCategoryModal();
 if(a.action==='kb-cat-rename')return kbCategoryRenameModal(a.agent,a.name);
 if(a.action==='kb-cat-remove')return kbCategoryRemoveModal(a.agent,a.name);
 if(busy)return toast('请求处理中，请稍等。');
 if(a.action==='confirm-kb-delete')return perform({action:'deleteDoc',id:a.id},'已删除，资料进入回收站。');
 if(a.action==='kb-restore')return perform({action:'restoreDoc',id:a.id},'已恢复资料。');
 if(a.action==='confirm-kb-purge')return perform({action:'purgeDoc',id:a.id},'已彻底删除。');
 if(a.action==='kb-cat-add'){
  const input=document.getElementById('kb-cat-new-'+a.agent);const name=String(input?.value||'').trim();
  if(!name)return toast('请填写分类名称。');
  try{applyResult(await api('action',{action:'addCategory',agent:a.agent,name}));kbCategoryModal();toast('已新增分类。')}catch(err){toast(err.message)}
  return;
 }
 if(a.action==='confirm-kb-cat-remove'){
  try{applyResult(await api('action',{action:'removeCategory',agent:a.agent,name:a.name}));kbCategoryModal();toast('已删除分类。')}catch(err){toast(err.message);kbCategoryModal()}
  return;
 }
 if(a.action==='admin-user-status'){try{const r=await api('admin/users/status',{studentId:a.id,status:Number(a.status)});applyResult(r);render();toast(Number(a.status)===1?'账号已启用':'账号已禁用')}catch(err){toast(err.message)}return}
 if(a.action==='admin-user-reset'){adminResetPasswordModal(a.id);return}
 if(a.action==='admin-import'){
  const box=document.getElementById('admin-import-csv');
  try{const r=await api('admin/users/import',{csv:box?box.value:''});applyResult(r);render();toast('已导入 '+r.created+' 个账号'+(r.errors?.length?'，'+r.errors.length+' 条失败':''));if(r.errors?.length)modal('部分账号导入失败','<ul class="info-list">'+r.errors.slice(0,8).map(x=>'<li>'+esc(x.line)+'：'+esc(x.error)+'</li>').join('')+'</ul><div class="modal-actions"><button class="btn primary" data-action="close">知道了</button></div>')}catch(err){toast(err.message)}
  return;
 }
 if(a.action==='switch'){if(!demoIdentities)return toast('当前为公开访问，不能切换演示身份。');return switchProfile(a.value)}
 if(a.action==='places-config')return placesConfigDialog();
 if(a.action==='places-admin'){if(!demoIdentities)return toast('当前为公开访问，不能切换演示身份。');await switchProfile('admin');return placesConfigDialog()}
 if(a.action==='places-centers')return searchPlaces(true);
 if(a.action==='team-tab'){teamTab=a.value;return render()}
 if(a.action==='review-tab'){reviewTab=a.value;return render()}
 if(a.action==='doc-filter'){if(a.kind==='source')docSourceFilter=a.value;else docAgeFilter=a.value;return render()}
 if(a.action==='new-agent')return agentForm();
 if(a.action==='edit-agent')return agentForm(a.id);
 if(a.action==='submit-agent')return perform({action:'submitAgent',id:a.id},'已提交审核。');
 if(a.action==='view-doc')return viewDoc(a.id);
 if(a.action==='edit-doc')return editDoc(a.id);
 if(a.action==='review-agent')return reviewAgent(a.id);
 if(a.action==='approve')return reviewReasonForm(a.kind,a.id,'approve');
 if(a.action==='reject')return reviewReasonForm(a.kind,a.id,'reject');
 if(a.action==='suggest')return sendChat(a.value);
 if(a.action==='board-day'){setBoardDay(a.value==='tomorrow'?'tomorrow':'today');return}
 if(a.action==='board-hours'){applyBoardHours(a.value);return}
 if(a.action==='board-offer'){let images=[];try{const parsed=JSON.parse(a.images||'[]');if(Array.isArray(parsed))images=parsed.filter(u=>listingImageUrl(u))}catch{}if(!images.length&&listingImageUrl(a.image))images=[listingImageUrl(a.image)];openOfferModal([{listingId:a.id,title:a.title,display:a.title,ownerName:a.owner,type:a.type,windowText:a.expires,image:images[0]||'',images}]);return}
 if(a.action==='board-thread'){try{const data=await api('board/thread?threadId='+encodeURIComponent(a.thread));applyResult(data);openDmModal(data.thread,null,a.thread)}catch(err){toast(err.message)}return}
 if(a.action==='board-refresh'){loadBoard().then(()=>{if(route().page==='board')render()});return}
 if(a.action==='board-report'){reportModal(a.id);return}
 if(a.action==='confirm-board-resolve'){
  try{applyResult(await api('board/resolve',{id:a.id}));await loadBoard();closeModal();render();toast('已标记为已解决')}catch(err){toast(err.message)}
  return;
 }
 if(a.action==='board-approve-listing'){try{const data=await api('board/review-listing',{id:a.id,decision:'approve'});applyResult(data);render();toast('已通过，登记现在生效')}catch(err){toast(err.message)}return}
 if(a.action==='board-reject-listing'){boardReviewModal(a.id);return}
 if(a.action==='board-report-resolve'){try{const data=await api('board/report-resolve',{id:a.id,decision:a.decision});applyResult(data);closeModal();render();toast(a.decision==='take_down'?'已下架该登记':'已忽略举报')}catch(err){toast(err.message)}return}
 if(a.action==='board-accept'){
  if(!account){closeModal();goLogin();return toast('请先登录，再和对方开聊。')}
  try{const data=await api('board/open',{listingId:a.id});openDmModal(data.thread,a.id)}catch(err){toast(err.message)}
  return;
 }
 if(a.action==='auth-logout'){return modal('退出登录','<p>退出后需要重新输入账号和密码才能继续使用。</p><div class="modal-actions"><button class="btn" data-action="close">取消</button><button class="btn danger" data-action="confirm-logout">确认退出</button></div>')}
 if(a.action==='confirm-logout'){
  try{applyResult(await api('auth/logout',{}));closeModal();toast('已退出学号账号');menuOpen=false;boardNeedsRefresh=true;go('login')}catch(e){toast(e.message)}
  return;
 }
 if(a.action==='board-admin-takedown'){if(!isSuperAdminUI())return toast('该操作需要管理员权限。');return modal('确认下架互助登记',`<p>下架后，这条已生效登记不再出现在有效列表和匹配结果里。没有举报也可以下架。</p><div class="modal-actions"><button class="btn" data-action="close">取消</button><button class="btn danger" data-action="confirm-board-admin-takedown" data-id="${esc(a.id)}">确认下架</button></div>`)}
 if(a.action==='confirm-board-admin-takedown'){if(!isSuperAdminUI())return toast('该操作需要管理员权限。');try{applyResult(await api('board/takedown',{id:a.id,asAdmin:true}));closeModal();toast('已下架');boardNeedsRefresh=true;render()}catch(e){toast(e.message)}return}
 if(a.action==='board-takedown'){try{applyResult(await api('board/takedown',{id:a.id}));toast('已下架');boardNeedsRefresh=true;render()}catch(e){toast(e.message)}return}
 if(a.action==='confirm-board-delete'){
  try{await api('board/delete',{id:a.id});await loadBoard();closeModal();render();toast('已删除')}catch(err){toast(err.message)}
  return;
 }
 if(a.action==='offline')return modal('确认下架',`<p>下架后不再检索该内容，相关本地聊天记录会清除。此前已经发送到云端的内容无法通过本机下架撤回。</p><div class="modal-actions"><button class="btn" data-action="close">取消</button><button class="btn danger" data-action="confirm-offline" data-kind="${a.kind}" data-id="${a.id}">确认下架</button></div>`);
 if(a.action==='confirm-offline')return perform({action:'offline',kind:a.kind,id:a.id},'已下架。');
 if(a.action==='online')return modal('确认重新上架',`<p>重新上架后，资料会重新参与检索，助手会重新出现在广场。已经清除的本地聊天记录不会自动恢复。</p><div class="modal-actions"><button class="btn" data-action="close">取消</button><button class="btn primary" data-action="confirm-online" data-kind="${a.kind}" data-id="${a.id}">确认重新上架</button></div>`);
 if(a.action==='confirm-online')return perform({action:'online',kind:a.kind,id:a.id},'已重新上架。');
 if(a.action==='reset'){
  if(me().role!=='admin')return toast('请切换管理员后重置本机演示数据。');
  return modal('重置演示数据','<p>会恢复初始虚构资料并清除本机新增内容。API 配置与今日调用计数保留。</p><div class="modal-actions"><button class="btn" data-action="close">取消</button><button class="btn danger" data-action="confirm-reset">确认重置</button></div>');
 }
 if(a.action==='confirm-reset'){await perform({action:'reset'},'已恢复初始资料。');go('gallery')}
});
document.addEventListener('change',async e=>{
 const sel=e.target.closest?.('[data-action="admin-user-role"]');
 if(!sel)return;
 try{const r=await api('admin/users/role',{studentId:sel.dataset.id,role:sel.value});applyResult(r);render();toast('角色已更新')}catch(err){toast(err.message);render()}
});
document.addEventListener('submit',async e=>{
 const f=e.target;const authForm=f?.dataset?.authForm==='1'||f.id==='auth-form'||f.id==='auth-page-form'||f.id==='nick-form'||['pwd-form','admin-user-form','admin-reset-form'].includes(f.id);if(!authForm&&!['upload-form','agent-form','review-form','edit-doc-form','chat-form','places-form','places-config-form','auth-form','auth-page-form','nick-form','profile-form','board-form','board-help-form','dm-form','board-report-form','board-review-form','kb-upload-form','kb-edit-form','kb-cat-rename-form'].includes(f.id))return;e.preventDefault();if(busy&&!authForm&&!['auth-form','auth-page-form','nick-form','profile-form','board-form','dm-form'].includes(f.id))return;
 const fd=new FormData(f),get=n=>String(fd.get(n)||'').trim();
 if(f.id==='chat-form')return sendChat(get('question'));
 if(f.id==='pwd-form'){
  try{applyResult(await api('auth/change-password',{oldPassword:get('oldPassword'),newPassword:get('newPassword')}));toast('密码已修改');menuOpen=defaultMenuOpen();location.hash='#'+homePage();render()}catch(err){toast(err.message)}
  return;
 }
 if(f.id==='admin-user-form'){
  try{
   const r=await api('admin/users',{username:get('username'),studentId:get('studentId'),displayName:get('displayName'),password:get('password'),role:get('role')});
   applyResult(r);render();
   modal('账号已创建','<p>登录账号：'+esc(r.created?.username||r.created?.studentId||'')+'</p><p>初始密码：<code>'+esc(r.created?.initialPassword||'')+'</code></p><p class="small muted">只显示一次，请线下发给同学；首次登录必须改密。</p><div class="modal-actions"><button class="btn primary" data-action="close">知道了</button></div>');
  }catch(err){toast(err.message)}
  return;
 }
 if(f.id==='admin-reset-form'){
  try{
   const r=await api('admin/users/reset-password',{studentId:f.dataset.id,password:get('password')});
   applyResult(r);closeModal();render();
   modal('密码已重置','<p>初始密码：<code>'+esc(r.initialPassword||'')+'</code></p><p class="small muted">只显示一次，请线下发给同学；下次登录必须改密。</p><div class="modal-actions"><button class="btn primary" data-action="close">知道了</button></div>');
  }catch(err){toast(err.message)}
  return;
 }
 if(f.id==='auth-page-form'){
   const mode=f.dataset.mode==='register'?'register':'login';
   try{
    applyResult(await api('auth/'+mode,{username:get('username'),password:get('password'),displayName:get('displayName'),remember:fd.has('remember')}));
    menuOpen=defaultMenuOpen();
    const next=takeAuthReturn();
    toast(mode==='register'?'注册成功，已登录':'登录成功');
    boardNeedsRefresh=true;
    if(next)location.hash=next;else location.hash='#'+homePage();
    render();
   }catch(err){toast(err.message)}
   return;
  }
  if(f.id==='nick-form'){
   try{applyResult(await api('auth/profile',{displayName:get('displayName')}));toast('昵称已保存');render()}catch(err){toast(err.message)}
   return;
  }
  if(f.id==='profile-form'){
   const button=f.querySelector('button[type=submit]');
   if(button)button.disabled=true;
   try{
    let avatar='';
    const file=f.querySelector('#profile-avatar-input')?.files?.[0];
    if(file){
     if(file.size>4*1024*1024)throw new Error('头像请小于 4 MB。');
     const up=await fetch('/api/board/image',{method:'POST',headers:{'Content-Type':file.type,'X-Campus-Client':'1'},body:file});
     let uploaded={};try{uploaded=await up.json()}catch{uploaded={}}
     if(!up.ok)throw new Error(uploaded.error||'头像上传失败。');
     avatar=listingImageUrl(uploaded.image&&uploaded.image.url);
     if(!avatar)throw new Error('头像上传失败。');
    }
    const payload={displayName:get('displayName')};
    if(avatar)payload.avatar=avatar;
    applyResult(await api('auth/profile',payload));
    closeModal();render();toast('资料已保存');
   }catch(err){toast(err.message)}
   finally{if(button&&button.isConnected)button.disabled=false}
   return;
  }
  if(authForm){
   const mode=e.submitter?.dataset?.auth||'login';
   try{applyResult(await api('auth/'+mode,{studentId:get('studentId'),password:get('password'),displayName:get('displayName')}));if(f.closest?.('dialog')&&document.getElementById('modal')?.open)closeModal();toast(mode==='register'?'注册成功，已登录':'登录成功');boardNeedsRefresh=true;render()}catch(err){toast(err.message)}
   return;
  }
 if(f.id==='board-help-form'){
  const button=f.querySelector('button[type=submit]');
  if(button)button.disabled=true;
  try{
   await api('board/help',{listingId:f.dataset.id,message:get('message'),contact:get('contact')});
   await loadBoard();
   closeModal();render();toast('已提交帮助，对方会看到你的信息。');
  }catch(err){toast(err.message)}
  finally{if(button&&button.isConnected)button.disabled=false}
  return;
 }
 if(f.id==='board-form'){
  const longTerm=get('windowMode')==='long';
  if(!account)return toast('请先登录后再登记。');
  if(!longTerm){
   const day=get('windowDay')||'today';
   if(day!=='today'&&day!=='tomorrow'&&!/^\d{4}-\d{2}-\d{2}$/.test(day))return toast('请选择今天、明天或某一天。');
   if(!get('windowStartTime')||!get('windowEndTime'))return toast('请设定开始和结束时刻，或改选长期有效。');
   if(/^\d{4}-\d{2}-\d{2}$/.test(day)){
    const today=shanghaiParts(Date.now());
    if(day>dateKeyPlus(today.year+'-'+today.month+'-'+today.day,90))return toast('时段最长 90 天；更久请改选长期有效。');
   }
  }
  const button=f.querySelector('button[type=submit]');
  if(button)button.disabled=true;
  try{
   const images=[];
   const files=[...(f.querySelector('#board-image')?.files||[])];
   for(const file of files){
    const mime=await classifyBoardFile(file);
    if(!mime)throw new Error('有图片不是支持的格式，或超过 4 MB。请使用 JPEG、PNG、WebP、GIF 等，每张 4 MB 以内。');
    const up=await fetch('/api/board/image',{method:'POST',headers:{'Content-Type':mime,'X-Campus-Client':'1'},body:file});
    let uploaded={};try{uploaded=await up.json()}catch{uploaded={}}
    if(!up.ok)throw new Error(uploaded.error||'图片上传失败。');
    const image=listingImageUrl(uploaded.image&&uploaded.image.url);
    if(!image)throw new Error('图片上传失败。');
    images.push(image);
   }
   const payload={type:get('type'),description:get('description'),contact:get('contact'),longTerm,windowMode:longTerm?'long':'span'};
   if(images.length){payload.images=images;payload.image=images[0]}
   if(!longTerm){payload.windowDay=get('windowDay')||'today';payload.windowStartTime=get('windowStartTime');payload.windowEndTime=get('windowEndTime')}
   clearBoardImagePreview();
   applyResult(await api('board/create',payload));
   if(f.closest?.('dialog')&&document.getElementById('modal')?.open)closeModal();
   toast(boardReviewMode?'已提交，等待管理员审核通过后才会生效':(longTerm?'已登记，长期有效，直到你下架':'已登记，只会在设定的时段内被匹配'));
   boardNeedsRefresh=false;await loadBoard();render();
  }catch(err){toast(err.message)}
  finally{if(button&&button.isConnected)button.disabled=false}
  return;
 }
 if(f.id==='dm-form'){
  const threadId=f.dataset.thread||'';
  try{
   const data=threadId?await api('board/reply',{threadId,text:get('text')}):await api('board/dm',{listingId:f.dataset.id,text:get('text')});
   applyResult(data);
   if(threadId){await loadBoard();render()}
   openDmModal({listing:data.thread?.listing||data.listing,peer:data.thread?.peer||data.peer,messages:(data.thread?.messages||data.messages||[])},threadId?'':f.dataset.id,threadId||null);
   toast('已发送');
  }catch(err){toast(err.message)}
  return;
 }
 if(f.id==='board-report-form'){
  try{await api('board/report',{listingId:f.dataset.id,reason:get('reason')});closeModal();toast('已提交举报，管理员会处理。')}catch(err){toast(err.message)}
  return;
 }
 if(f.id==='board-review-form'){
  try{applyResult(await api('board/review-listing',{id:f.dataset.id,decision:'reject',reason:get('reason')}));closeModal();render();toast('已驳回，原因已记录')}catch(err){toast(err.message)}
  return;
 }
 if(f.id==='places-form')return searchPlaces();
 if(f.id==='places-config-form')return savePlacesForm(f);
 if(f.id==='upload-form')return perform({action:'upload',title:get('title'),agent:get('agent'),source:get('source'),sourceUrl:get('sourceUrl'),publishedAt:get('publishedAt'),collectedAt:get('collectedAt'),sourceKind:get('sourceKind'),content:get('content'),filename:docFormFileName(f),cloudAllowed:fd.has('consent')},'已提交到本机后台，等待审核。');
 if(f.id==='kb-upload-form'){const direct=get('mode')==='direct';return perform({action:'upload',title:get('title'),agent:get('agent'),category:get('category'),source:get('source'),sourceUrl:get('sourceUrl'),publishedAt:get('publishedAt'),collectedAt:get('collectedAt'),sourceKind:get('sourceKind'),content:get('content'),filename:docFormFileName(f),cloudAllowed:fd.has('consent'),directApprove:direct},direct?'已直接入库，助手现在可以检索到。':'已提交到知识库审核，等待审核。')}
 if(f.id==='kb-edit-form')return perform({action:'updateDoc',id:f.dataset.id,title:get('title'),agent:get('agent'),category:get('category'),source:get('source'),sourceUrl:get('sourceUrl'),publishedAt:get('publishedAt'),collectedAt:get('collectedAt'),sourceKind:get('sourceKind'),content:get('content'),reason:get('reason')},'已修改资料，新内容立即生效。');
 if(f.id==='kb-cat-rename-form'){try{applyResult(await api('action',{action:'renameCategory',agent:f.dataset.agent,from:f.dataset.from,to:get('name')}));kbCategoryModal();toast('分类已改名。')}catch(err){toast(err.message)}return}
 if(f.id==='agent-form')return perform({action:'saveAgent',id:f.dataset.id||undefined,name:get('name'),description:get('description'),rules:get('rules'),category:get('category')},'已保存草稿，请提交审核。');
 if(f.id==='review-form'){const reason=get('reason');const notice=document.getElementById('review-reason-error');if(!reason){if(notice){notice.textContent='请填写审核原因。';notice.classList.remove('hidden')}return toast('请填写审核原因。')}const decision=f.dataset.decision==='approve'?'approve':'reject';const kind=f.dataset.kind;return perform({action:'review',kind,id:f.dataset.id,decision,reason},decision==='reject'?'已驳回并记录原因。':kind==='doc'?'资料已审核入库，并记下通过原因。':'Agent 已上线，并记下通过原因。');}
 if(f.id==='edit-doc-form')return perform({action:'editDoc',id:f.dataset.id,title:get('title'),source:get('source'),sourceUrl:get('sourceUrl'),publishedAt:get('publishedAt'),collectedAt:get('collectedAt'),sourceKind:get('sourceKind'),content:get('content')},'已修改并重新提交。');
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&tour.active){e.preventDefault();return tourFinish(true)}
 if(e.key==='Escape'&&historyOpen&&!document.getElementById('modal')?.open){setHistoryOpen(false);return}
 if(e.key==='Escape'&&menuOpen){setMenu(false);return}
 if(e.target.matches?.('#chat-form textarea')&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.target.form.requestSubmit()}
 if(route().page!=='home')return;
 if(document.getElementById('modal')?.open)return;
 if(e.target.closest?.('input,textarea,select'))return;
 if(e.key==='Tab'||e.key==='Shift'||e.key==='Control'||e.key==='Alt'||e.key==='Meta')return;
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(/^F\d{1,2}$/.test(e.key))return;
 e.preventDefault();
 enterPlatform();
});
function searchInput(e){
 if(e.target.id!=='search'||e.isComposing)return;const pos=e.target.selectionStart;query=e.target.value;render();const el=document.getElementById('search');el.focus();el.setSelectionRange(pos,pos)
}
document.addEventListener('input',e=>{
 if(e.target.matches?.('#chat-form textarea')){chatDrafts[route().id]=e.target.value;growChatInput(e.target);return}
 if(e.target.id==='city-keyword')document.getElementById('city-map-link').href=cityMapUrl(e.target.value);
});
document.addEventListener('input',searchInput);document.addEventListener('compositionend',searchInput);
function kbSearchInput(e){
 if(e.target.id!=='kb-search'||e.isComposing)return;const pos=e.target.selectionStart;kbQuery=e.target.value;render();const el=document.getElementById('kb-search');if(el){el.focus();try{el.setSelectionRange(pos,pos)}catch{}}
}
document.addEventListener('input',kbSearchInput);document.addEventListener('compositionend',kbSearchInput);
document.addEventListener('change',e=>{
 const sel=e.target;
 if(sel&&sel.id==='kb-upload-agent'){const cat=document.getElementById('kb-upload-category');if(cat)cat.innerHTML=kbCategoryOptions(sel.value,cat.value)}
 if(sel&&sel.id==='kb-edit-agent'){const cat=document.getElementById('kb-edit-category');if(cat)cat.innerHTML=kbCategoryOptions(sel.value,cat.value)}
});
document.addEventListener('change',e=>{
 if(e.target.name==='windowMode')return setBoardMode(e.target.value);
 if(e.target.id!=='board-date')return;
 const value=String(e.target.value||'');
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))setBoardDay(value);
 else setBoardDay('today');
});
document.addEventListener('change',e=>{
 if(e.target.id!=='board-date-filter')return;
 const value=String(e.target.value||'');
 if(/^\d{4}-\d{2}-\d{2}$/.test(value)){boardDateFilter='custom';boardDateCustom=value}
 else{boardDateFilter='all';boardDateCustom=''}
 render();
});
document.addEventListener('change',e=>{
 if(e.target.id!=='board-start-time'&&e.target.id!=='board-end-time')return;
 setBoardHoursActive(null);
 computeWindowPreview();
});
document.addEventListener('input',e=>{
 if(e.target.id==='history-search'&&!e.isComposing){
  historyQuery=e.target.value;
  const listEl=document.querySelector('.td-sb-list');
  const r=route();
  if(listEl&&r.page==='chat')listEl.innerHTML=chatHistoryPanel(r.id,r.source||'');
  return;
 }
 if(e.target.id==='board-search'&&!e.isComposing){
  const pos=e.target.selectionStart;
  boardSearchQuery=e.target.value;
  render();
  const el=document.getElementById('board-search');
  if(el){el.focus();try{el.setSelectionRange(pos,pos)}catch{}}
 }
});
document.addEventListener('click',e=>{
 const openMenu=document.querySelector('.td-me-menu[open]');
 if(openMenu&&!openMenu.contains(e.target))openMenu.removeAttribute('open');
});
document.addEventListener('visibilitychange',()=>syncPosterAutoplay(false));
window.addEventListener('hashchange',()=>{const page=route().page;if(page==='home'||page==='login')menuOpen=false;if(page==='board'||page==='help'||page==='mine')boardNeedsRefresh=true;render();window.scrollTo(0,0)});
boot();
if(document.modelContext?.registerTool){const lifecycle=new AbortController();try{Promise.resolve(document.modelContext.registerTool({name:'list_campus_agents',title:'查看已上线校园助手',description:'只读列出当前本地平台已上线的助手与已审核资料数。',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute(input){if(!input||typeof input!=='object'||Object.keys(input).length)throw new Error('不接受参数');return state.agents.filter(a=>a.status==='published').map(a=>({id:a.id,name:a.name,documents:state.docs.filter(d=>d.agent===a.id&&d.status==='approved').length}))}},{signal:lifecycle.signal})).catch(()=>{})}catch{}window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true})}

