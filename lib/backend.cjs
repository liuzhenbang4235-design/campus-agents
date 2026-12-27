'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {retrieve,chunks,canteenMenuIntent,currentTimeIntent}=require('./retrieval.cjs');
const {generate,rewriteQuestion,endpoint,PROVIDERS,modelIssue,applyProviderEnv}=require('./provider.cjs');
const {createPlacesService}=require('./places.cjs');
const {dataset:localPlaces,matchLocalPlaces}=require('./local-places.cjs');
const {campusPlaceIntent}=require('./campus-intent.cjs');
const {sourceMetadata}=require('./source-metadata.cjs');
const {createModerator}=require('./moderation.cjs');
const {screenQuestion,screenAnswer,screenWebItem,refusalFor}=require('./chat-guard.cjs');
const {createBoard}=require('./campus-board.cjs');
const {search:webSearch,searchCampus,searchStatus,normalizeSearchConfig,applySearchEnv,buildQuery,campusTopicIntent,adviceIntent,SEARCH_DEFAULTS}=require('./websearch.cjs');
const {weatherIntent,weatherFollowUpIntent,resolveWeatherStation,fetchWeather,formatWeatherAnswer,weatherSource,weatherFailureText}=require('./weather.cjs');
const seed=require('./seed.json');
const profiles={student:{role:'student',team:null},team:{role:'team',team:'t1'},admin:{role:'admin',team:null}};
const legacyTeams=new Set(['t1','t2']);
function unifyTeams(data){
 let changed=false;
 for(const agent of data.agents||[]) if(agent&&agent.team&&agent.team!=='t1'){agent.team='t1';changed=true}
 for(const doc of data.docs||[]) if(doc&&doc.owner==='team2'){doc.owner='team';changed=true}
 return changed;
}
function chatTitle(text){
 const t=String(text??'').replace(/[*#`>_~]/g,'').replace(/\s+/g,' ').trim();
 if(!t)return '新对话';
 const chars=[...t];
 return chars.slice(0,24).join('')+(chars.length>24?'…':'');
}
// 历史对话只取角色和文本；来源、时间和模式不进入模型请求。
// 追问改写只需要最近两轮来补全指代；回答模型需要更长的上下文来保持连贯。
const REWRITE_CONTEXT={rounds:2,maxChars:1200,perMessage:300,head:200,tail:100};
const ANSWER_CONTEXT={rounds:10,maxChars:8000,perMessage:1500,head:1100,tail:400};
// 这些模式的回答只是资料清单，不是正式回答；送入历史时用一句话代替，避免被当成本助手说过的话。
const LIST_MODES=new Set(['format_fallback','web_retrieval','retrieval']);
const LIST_PLACEHOLDER='（上一轮没能整理成正式回答，只列出了检索到的资料摘要。）';
// 模型输出不合格时可以重试一次的错误；网络、鉴权、限流等错误不重试。
const SOFT_MODEL_ERRORS=new Set(['MODEL_CITATIONS','MODEL_FORMAT']);
function recentConversationHistory(conversation,{rounds=2,maxChars=1200,perMessage=300,head=200,tail=100}={}) {
 const all = Array.isArray(conversation?.messages) ? conversation.messages : [];
 const picked = all.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim()).slice(-Math.max(1, rounds) * 2);
 // 从最新的一条往前取，装不下时丢掉最旧的，不截断最新的对话。
 const out = [];
 let total = 0;
 for (let index = picked.length - 1; index >= 0; index--) {
  const message = picked[index];
  let text = message.role === 'assistant' && LIST_MODES.has(message.mode)
   ? LIST_PLACEHOLDER
   : message.text.replace(/\[\s*\d+\s*\]/g, '').replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
  if (!text) continue;
  if (text.length > perMessage) text = text.slice(0, head) + '…' + text.slice(-tail);
  if (total + text.length > maxChars) break;
  total += text.length;
  out.push({ role: message.role, text });
 }
 return out.reverse();
}
// 旧版只有 actor:agent 一条线程，无法判断属于哪个真实学生；统一迁给演示身份，真实账号从空历史开始。
function migrateChatsToConversations(data){
 data.chats??={};
 data.conversations??={};
 let changed=false;
 for(const [key,messages] of Object.entries(data.chats)){
  const parts=key.split(':');
  if(parts.length<2||!parts[1])continue;
  const actor=parts[0]||'student',agentId=parts[1];
  const scope=parts[2]==='gallery'?'gallery':'';
  const id='legacy-'+crypto.createHash('sha1').update(key).digest('hex').slice(0,16);
  if(!data.conversations[id]){
   const arr=Array.isArray(messages)?messages:[];
   const firstUser=arr.find(m=>m&&m.role==='user');
   const times=arr.map(m=>m&&m.time).filter(Boolean);
   data.conversations[id]={id,owner:'demo:'+actor,agentId,scope,title:chatTitle(firstUser&&firstUser.text),createdAt:times[0]||new Date().toISOString(),updatedAt:times.at(-1)||new Date().toISOString(),messages:arr.slice(-40)};
  }
  delete data.chats[key];changed=true;
 }
 return changed;
}
// 旧资料 owner 统一是 actor='student'，无法判断具体学生；迁到演示学生，真实账号不再看到待审/驳回内容。
function migrateDocOwners(data){
 let changed=false;
 for(const doc of data.docs||[])if(doc&&doc.owner==='student'){doc.owner='demo:student';changed=true}
 return changed;
}
function fail(message,status=400){const e=new Error(message);e.status=status;throw e}
function parseOrigins(input){
 const originsInput=String(input??'').trim();
 if(!originsInput)return [];
 return [...new Set(originsInput.split(',').map(value=>value.trim()).filter(Boolean).map(value=>{
  let url;try{url=new URL(value)}catch{throw new Error('CAMPUS_ORIGINS 必须是完整的 http(s) 地址，例如 https://campus.example.com')}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw new Error('CAMPUS_ORIGINS 只接受不带账号、查询参数的 http(s) 地址。');
  return url.origin;
 }))];
}
function timingSafeEqualString(left,right){
 const a=Buffer.from(String(left),'utf8'),b=Buffer.from(String(right),'utf8');
 const n=Math.max(a.length,b.length,1),aa=Buffer.alloc(n),bb=Buffer.alloc(n);
 a.copy(aa);b.copy(bb);
 return crypto.timingSafeEqual(aa,bb)&&a.length===b.length;
}
function basicAuthorized(req,user,password){
 const header=String(req.headers.authorization||'');
 const match=header.match(/^Basic\s+(\S+)\s*$/i);
 if(!match)return false;
 const decoded=Buffer.from(match[1],'base64').toString('utf8');
 const split=decoded.indexOf(':');
 if(split<0)return false;
 const userOk=timingSafeEqualString(decoded.slice(0,split),user);
 const passOk=timingSafeEqualString(decoded.slice(split+1),password);
 return userOk&&passOk;
}
function normalizeIp(value){
 let ip=String(value??'').trim().toLowerCase();
 if(!ip)return '';
 if(ip.startsWith('[')){const end=ip.indexOf(']');ip=end>0?ip.slice(1,end):ip.slice(1)}
 const zone=ip.indexOf('%');
 if(zone>=0)ip=ip.slice(0,zone);
 if(ip.startsWith('::ffff:')){const mapped=ip.slice(7);if(/^\d{1,3}(\.\d{1,3}){3}$/.test(mapped))ip=mapped}
 if(/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip))ip=ip.slice(0,ip.lastIndexOf(':'));
 return ip;
}
function ipv4Parts(ip){
 const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
 if(!m)return null;
 const p=m.slice(1).map(Number);
 if(p.some(n=>n>255))return null;
 return p;
}
function isIpv6(ip){
 if(!ip.includes(':')||ip.includes(':::'))return false;
 const halves=ip.split('::');
 if(halves.length>2)return false;
 const groups=ip.split(':').filter(Boolean);
 if(halves.length===1&&groups.length!==8)return false;
 if(halves.length===2&&groups.length>7)return false;
 return groups.every(g=>/^[0-9a-f]{1,4}$/.test(g));
}
function isNonPublic(ip){
 if(ip==='::1'||ip==='::'||ip==='0:0:0:0:0:0:0:1'||ip==='0:0:0:0:0:0:0:0')return true;
 const v4=ipv4Parts(ip);
 if(v4){
  const [a,b]=v4;
  if(a===0||a===10||a===127)return true;
  if(a===172&&b>=16&&b<=31)return true;
  if(a===192&&b===168)return true;
  if(a===169&&b===254)return true;
  if(a===100&&b>=64&&b<=127)return true;
  if(a>=224)return true;
  return false;
 }
 if(!isIpv6(ip))return true;
 const first=parseInt((ip.split(':')[0]||'0').padStart(4,'0'),16);
 if(!Number.isFinite(first))return true;
 if(first>=0xfc00&&first<=0xfdff)return true;
 if(first>=0xfe80&&first<=0xfebf)return true;
 if(first>=0xff00)return true;
 return false;
}
function validIp(ip){return Boolean(ipv4Parts(ip)||isIpv6(ip))}
function trustedProxyPeer(req,env){
 if(String(env&&env.RENDER||'').trim()==='true')return true;
 const peer=normalizeIp(req.socket&&req.socket.remoteAddress);
 return Boolean(peer&&validIp(peer)&&isNonPublic(peer));
}
function forwardedHops(value){
 const raw=Array.isArray(value)?value.join(','):String(value||'');
 return raw.split(',').map(part=>normalizeIp(part)).filter(Boolean);
}
function headerValue(req,name){
 const value=req.headers&&req.headers[name];
 if(Array.isArray(value))return String(value[0]??'');
 return String(value??'');
}
// Address bucket only. X-Forwarded-For / X-Real-IP count when the socket is a trusted proxy
// (loopback, private, or RENDER=true). Otherwise the immediate peer is the client.
function clientAddress(req,env){
 const peer=normalizeIp(req.socket&&req.socket.remoteAddress);
 if(trustedProxyPeer(req,env)){
  const pub=forwardedHops(req.headers&&req.headers['x-forwarded-for']).find(ip=>validIp(ip)&&!isNonPublic(ip));
  if(pub)return pub;
  const real=forwardedHops(req.headers&&req.headers['x-real-ip']).find(ip=>validIp(ip)&&!isNonPublic(ip));
  if(real)return real;
 }
 return peer&&validIp(peer)?peer:'local';
}
function normalizeEmail(value){
 const email=String(value||'').trim().toLowerCase();
 if(email.length<3||email.length>254)return '';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return '';
 return email;
}
// Payload only, no signature check and no extra dependencies. email, else a stable sub.
function jwtClaim(token){
 let raw=String(token||'').trim();
 if(/^bearer\s+/i.test(raw))raw=raw.replace(/^bearer\s+/i,'').trim();
 const parts=raw.split('.');
 if(parts.length!==3||!parts[1]||parts[1].length>8192||!/^[A-Za-z0-9_-]+$/.test(parts[1]))return '';
 let payload;
 try{payload=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'))}catch{return ''}
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return '';
 const email=normalizeEmail(payload.email);
 if(email)return email;
 const sub=typeof payload.sub==='string'?payload.sub.trim():'';
 if(sub&&sub.length<=128&&/^[A-Za-z0-9._:@|-]+$/.test(sub))return 'sub:'+sub;
 return '';
}
function accessIdentity(req,env){
 if(!trustedProxyPeer(req,env))return '';
 const email=normalizeEmail(headerValue(req,'cf-access-authenticated-user-email'));
 if(email)return 'cf:'+email;
 const claim=jwtClaim(headerValue(req,'cf-access-jwt-assertion'));
 return claim?'cf:'+claim:'';
}
// presentedToken is the campus_session cookie this request already sent.
// A token minted on this response is not a key, so dropping the cookie stays on the address bucket.
function rateLimitActor(req,session,presentedToken,env){
 const studentId=session&&session.account&&session.account.studentId;
 if(studentId)return 'sid:'+String(studentId);
 const access=accessIdentity(req,env);
 if(access)return access;
 if(typeof presentedToken==='string'&&/^[a-f0-9]{48}$/.test(presentedToken))return 'sess:'+presentedToken;
 return 'ip:'+clientAddress(req,env);
}
function str(value,label,max){if(typeof value!=='string'||!value.trim()||value.trim().length>max)fail(label+'为空或超过长度限制');return value.trim()}
function atomic(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(temp,file)}
function load(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){if(e.code==='ENOENT')return structuredClone(fallback);throw new Error('本地数据文件无法读取，请先备份检查，未覆盖原文件。')}}
function summarizeForStudent(text,max=160){
 const t=String(text||'').replace(/\s+/g,' ').trim();
 if(!t)return '（暂无摘录）';
 return t.length<=max?t:t.slice(0,max-1)+'…';
}
// 正文只保留可读内容；原始链接统一由下方来源卡片展示。
function stripUrls(text){
 return String(text||'')
  .replace(/\[([^\]\n]+)\]\(\s*https?:\/\/[^\s)]*\s*\)/g,'$1')
  .replace(/https?:\/\/[^\s<>"'，。；：！？、）】》]+/g,'')
  .replace(/[ \t]+\n/g,'\n')
  .replace(/\n{3,}/g,'\n\n')
  .replace(/[ \t]{2,}/g,' ')
  .trim();
}
const BOARD_ASK_NOTE='互助通达（kind=campus_board）登记的是同学之间的任何需求或帮助，不限于代购、快递、教材、兼职。说法不标准也要按语义理解，不要因为不在旧分类里就回答「没有」或「不支持」。「接……」「接什么什么事」「我可以接」表示说话人是帮助方（供给），不是求助。有对得上的登记就依据登记回答，注明同学提供、非官方，并遵守生效时段：windowStart 到 windowEnd；longTerm 为真表示长期、没有硬性结束。还没看到对得上的登记时，说明互助通达里暂未对上，建议换种说法或自己登记，不要断言校园里没有这种帮助，也不要编造联系方式。';
function mutualAidAsk(question){
 return /互助通达|有没有人|谁能|接(?:代|单|活|跑腿|什么|修|搬|拍|送|洗|印)|代取|代购|代课|跑腿|出闲置|收书|二手|陪诊|找同学|兼职/.test(String(question||''));
}
function identityIntent(question){
 const text=String(question||'').replace(/\s+/g,'');
 if(!/你是谁|你叫什么|你是什么模型|你用的(?:是)?(?:哪家|什么|哪个)|你(?:底层)?(?:用|使用)(?:的)?(?:什么|哪家|哪个)模型|你(?:是)?哪家(?:的)?模型|你能做什么|你会做什么|哪一家的模型|哪家模型|什么模型|哪个模型|模型是哪家|底层模型|模型供应商/.test(text))return false;
 // 混合具体办事问题时仍按正常问答处理，避免把真实需求吞掉。
 return !/(学生证|一卡通|校园卡|补办|办理|流程|材料|地点|地址|电话|几点|开门|怎么|如何|哪里|宿舍|食堂|图书馆|课程|成绩|考试|选课|学费|报到|毕业|论文|招生)/.test(text);
}
// 学生证补办固定回答：内容来自团队核对后的流程，本地直接返回，不联网、不调用模型。
const STUDENT_CARD_REPLACEMENT_FLOW='学生证补办可以按这个流程走：\n1. 找辅导员填写《学生证补办申请表》交辅导员审核签字。另外，早年的补办通知里写了交照片给辅导员、学院汇总上交，材料要求可能跟流程图不完全一样，比如登记表有纸质版和电子版的区别；建议办之前先问辅导员或学工处，确认这一期到底收哪些材料。\n2. 如果是遗失，要先登报声明作废；如果是损坏，就交上损坏的学生证。\n3. 本人带上挂失报纸、申请表和一寸照片，在每月第二个周四到学生教育发展中心（大活209办公室）申请补办。\n4. 工本费一般是10元；火车票优惠卡自愿购买，10元一张。\n\n注意：每月只有第二个周四办理，其他时间不办；乘车区间要跟家庭住址一致，改区间需要公安机关的证明。\n\n这些通知都是以前学期的，时效上只能作参考，今年具体安排还要看最新通知。如果是校园一卡通丢了，问法就不一样，那要找一卡通服务窗口。';
// 只命中把“学生证补办”本身作为问题的短问句；带材料、照片等追问的长句仍走正常问答。
function studentCardReplacementIntent(question){
 const text=String(question||'').replace(/[\s，。！？、,.!?：:；;“”"'（）()]/g,'');
 return /^(?:学生证(?:补办|补证|补发)|(?:补办|补证|补发)学生证)(?:流程|指南)?$/.test(text);
}
const PLACE_NOUNS=['食堂','图书馆','教学楼','宿舍','快递点','快递','打印店','超市','公园'];
// 只处理“某地点在哪里”这类纯位置问题；时间、菜单、办事和混合问题仍走普通联网问答。
function placeQuestionIntent(question){
 const text=String(question||'').replace(/\s+/g,'');
 if(!/(在哪里|在哪儿|在哪|位置|地址|怎么走|怎么去|怎么找到|哪个门|地图|导航)/.test(text))return false;
 return !/(学生证|一卡通|校园卡|补办|办理|流程|材料|申请|报修|缴费|学费|成绩|考试|选课|报到|毕业|论文|招生|电话|联系方式|几点|开门|关门|营业|开放时间|时间|菜单|菜名|好吃|价格|多少钱|贵不贵)/.test(text);
}
function placeKeyword(question){
 const text=String(question||'').replace(/\s+/g,'');
 return PLACE_NOUNS.find(word=>text.includes(word))||'校园地点';
}
const PLACE_KNOWLEDGE_HINT=/在哪里|在哪|哪里|位置|怎么找|怎么走|地图|地址|分布|几楼/;
// 地点类问题先看知识库：标题同时包含被问的地点词和位置说法，才算有能直接回答位置的本地资料。
function placeKnowledgeStrong(question,sources){
 const word=placeKeyword(question);
 const keys=[word,word.replace(/[点店楼]$/,'')].filter((k,i,arr)=>k&&k!=='校园地点'&&arr.indexOf(k)===i);
 return sources.some(s=>{
  const title=String(s.title||'');
  return keys.some(k=>title.includes(k))&&PLACE_KNOWLEDGE_HINT.test(title);
 });
}
function localPlaceSource(place,citation){
 return {
  docId:'map:local:'+place.id,
  citation,
  title:place.name,
  source:'OpenStreetMap本地公开点位快照 · © OpenStreetMap contributors · ODbL',
  sourceType:'map',
  mapProvider:'local',
  sourceUrl:place.mapUrl,
  sourceLat:place.location.lat,
  sourceLng:place.location.lng,
  date:String(localPlaces.collectedAt||'').slice(0,10),
  excerpt:place.name+' · 本地地图快照，非实时'
 };
}
function localPlaceAnswer(hits){
 const intro=hits.length>1?'本地地图快照里能找到这 '+hits.length+' 个地点：':'本地地图快照里能找到这个地点：';
 return intro+'\n'+hits.map(p=>'• '+p.name+'（本地地图快照，非实时）').join('\n')+'\n具体位置可以在校园地图或地图 App 里搜索地点名称；是否开放和营业时间请以现场为准。';
}
function genericMapSource(keyword){
 const url='https://uri.amap.com/search?'+new URLSearchParams({keyword:keyword+' 扬州',city:'扬州',view:'list',src:'campus-agent',callnative:'0'}).toString();
 return {docId:'map:search:'+keyword,title:'地图搜索：'+keyword,source:'高德地图通用搜索链接，不是本地点位快照',sourceType:'map',mapProvider:'amap',sourceUrl:url,date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'}),excerpt:'通用地图搜索，具体位置与营业信息需自行核对'};
}
const FRESHNESS_NOTE='以上为知识库收录内容，办事项请再核对官方最新通知。';
const MAP_FRESHNESS_NOTE='以上地点供参考，营业与能否进入请再确认。';
// 助手团三个助手共用「本地知识库模式」：只依据已审核资料回答，不联网、不使用模型自身知识补学校事实。
const CHAT_AGENTS=new Set(['life','study','affairs']);
const LOCAL_KB_AGENTS=new Set(['life','study']);
const LOCAL_KB_NOTE='本轮是「本地知识库模式」：只能使用本轮 sources 中的已审核资料回答。不得使用模型自身知识补充学校规定、时间、地点、电话、流程、价格等事实；不得声称联网检索、实时查询或已经人工核实。资料没有覆盖的部分，明确说「本地知识库暂未收录」，并建议换一种包含校园关键词的问法，或到「资料贡献」补充资料。每个有资料依据的结论后只用 [n] 引用；没有使用任何资料时 citations 返回空数组，不要编造引用。回答风格与通达AI一致：直接、简洁分点，不要输出 Markdown 标题、代码围栏或表格，不要输出任何 URL、域名或 Markdown 链接。';
const ADVICE_NOTE='本次是办事方法/沟通建议类问题。团队规则中「办事流程只使用已审核资料」仅约束本校具体规定，不限制你给出通用办事经验。请给出完整、可操作的攻略：先用一句话点明核心原则，开场直接给结论，不要先交代检索来源、资料范围或“以下做法来自网页”的说明；再按「准备→沟通（给出1—2个可直接套用的话术模板）→正式流程→后续/续假→常见误区」分步展开；涉及本校审批层级、系统入口、时限、材料等无法确认的细节时，明确提示「以你们学校/辅导员最新通知为准」，可引用本轮网页[n]；通用经验不必逐句引用。只引用和问题直接相关的网页，不要为了凑引用而引用。不要把搜索摘要原样罗列，不要用「根据资料」开头，不要编造学校规定。本条优先于「优先简洁」的通用要求，篇幅约800—1500字；可用少量 emoji 做小节标记，但不要使用 Markdown 标题、代码围栏或表格。结尾主动提出可以按用户的具体事由帮忙起草请假条、申请或沟通消息。';
function menuDishes(excerpt){
 const compact=String(excerpt||'').replace(/（识别置信度\s*[0-9.]+）/g,'').replace(/\s+/g,'');
 // Photo labels sit on the previous line. Split them off so the first dish is not glued to 】.
 const parts=compact.split(/[；;，,、。\n【】\[\]]/).map(s=>s.trim()).filter(Boolean);
 const skip=/食堂|菜单|照片|初稿|资料|状态|拍摄|窗口|价格|整理|识别|置信|日期|组别|正式|核对|推荐|人工/;
 const dishes=[];
 for(let i=0;i<parts.length&&dishes.length<8;i++){
  const inline=parts[i].match(/^([\u4e00-\u9fffA-Za-z][\u4e00-\u9fffA-Za-z0-9]{1,11})([0-9]+(?:\.[0-9]+)?元)$/);
  if(inline&&!skip.test(inline[1])){dishes.push(inline[1]+' '+inline[2]);continue}
  const name=parts[i],price=parts[i+1]||'';
  if(!/^[\u4e00-\u9fffA-Za-z][\u4e00-\u9fffA-Za-z0-9]{1,11}$/.test(name))continue;
  if(!/^[0-9]+(?:\.[0-9]+)?元$/.test(price))continue;
  if(skip.test(name))continue;
  dishes.push(name+' '+price);i++;
 }
 return dishes;
}
function isCanteenMenuHit(s){
 const title=s.title||'',blob=title+'\n'+(s.excerpt||'');
 if(/食堂/.test(title)&&/菜单|菜品|价格/.test(blob))return true;
 if(/菜单|菜品/.test(title)&&/食堂|价格|元/.test(blob))return true;
 return menuDishes(s.excerpt).length>=2&&/食堂|菜单/.test(blob);
}
function formatSourceBullets(sources){
 return sources.map(s=>{
  if(s.sourceType==='map'){
   const body=summarizeForStudent(s.excerpt,220);
   return '• '+body;
  }
  if(s.sourceType==='campus_board'){
   const title=s.title||'同学登记';
   const body=summarizeForStudent(s.excerpt,160);
   const when=s.windowText?' · '+s.windowText:'';
   return '• '+title+'：'+body+'（同学提供，非官方'+when+'）';
  }
  if(s.sourceType==='web'){
   const title=s.title||s.siteName||'网页';
   const body=stripUrls(summarizeForStudent(s.excerpt||s.snippet,160));
   return '• '+title+'：'+body+'（联网搜索）';
  }
  const title=s.title||'资料';
  const dishes=isCanteenMenuHit(s)?menuDishes(s.excerpt):[];
  const body=dishes.length?dishes.join('、'):summarizeForStudent(s.excerpt,140);
  return '• '+title+'：'+body;
 }).join('\n');
}
function webRetrievalText(sources){
 return '还没接上云端模型。联网搜索到这些网页：\n\n'+formatSourceBullets(sources)+'\n\n以上为网络信息，请打开原网页核对，不要当作学校官方通知。';
}
function retrievalText(sources){
 const hasMap=sources.some(s=>s.sourceType==='map');
 const hasBoard=sources.some(s=>s.sourceType==='campus_board');
 const intro=hasMap?'还没接上云端模型。附近这些地点和你问的比较接近：':hasBoard?'还没接上云端模型。互助通达里这几条同学登记对得上（同学提供，非官方）：':'还没接上云端模型。资料里和这个问题相关的是这些：';
 const note=hasMap?MAP_FRESHNESS_NOTE:hasBoard?'以上为同学自愿登记，请自行核实后联系；办事项请再核对官方最新通知。':FRESHNESS_NOTE;
 return intro+'\n\n'+formatSourceBullets(sources)+'\n\n'+note;
}
function localKbRetrievalText(sources){
 return '本地知识库里和这个问题相关的已审核资料是这些：\n\n'+formatSourceBullets(sources)+'\n\n'+FRESHNESS_NOTE;
}
function localKbNoEvidence(agent){
 return '「'+agent.name+'」的本地知识库暂时没有找到和这个问题足够相关的已审核资料，因此这次没有让模型直接作答。可以换一种包含校园关键词的问法，或补充相关资料后再问。';
}
function chatAgentDisplayName(agent,scope){
 return agent.id==='affairs'&&scope!=='gallery'?'通达AI':agent.name;
}
function localKbGreeting(agent){
 return '你好，有什么可以帮你？我是'+agent.name+'，只依据本地已审核资料回答；资料没有收录的会直接说明。';
}
function localKbIdentity(agent){
 return '我是'+agent.name+'，负责'+agent.category+'方面的问答。我只依据本地已审核资料回答，资料没有收录的内容会明确说明。底层模型由平台配置，具体供应商和版本不对外说明。';
}
function adviceFallbackText(sources){
 const hasWeb=sources.some(s=>s.sourceType==='web');
 return hasWeb
  ?'这次没能把完整攻略整理出来。下面这些网页和你问的事相关，可以先点开核对；也可以补充一下你的具体情况（比如请假天数、事由、学校要求），我再帮你整理成可直接使用的话术。'
  :'这次没能把完整攻略整理出来。可以补充一下你的具体情况（比如请假天数、事由、学校要求），我再帮你整理成可直接使用的话术。';
}
function formatFallbackText(sources,{webFirst=false,searchAttempted=false,advice=false}={}){
 if(advice)return adviceFallbackText(sources);
 if(!sources.length){
  if(webFirst)return searchAttempted?'这次联网搜索没有返回可用结果，云端回答格式也没通过核对。请换个问法，或稍后重试。':'当前身份暂不能使用联网搜索，或联网搜索没有返回可用结果。请稍后再试。';
  return '这次云端回答格式没通过核对，也没找到相关的已审核资料。补充一下你要办的事，例如是学生证还是校园一卡通。';
 }
 const web=sources.some(s=>s.sourceType==='web');
 const intro=web?'这是联网搜索到的内容：':'刚才云端回答格式没通过核对。资料里相关的内容先列在这里，你可以接着问：';
 return intro+'\n\n'+formatSourceBullets(sources)+'\n\n'+(web?'以上为网络信息，请打开原网页核对。':FRESHNESS_NOTE);
}
// 固定回答也可以按小段流式推送，让前端呈现打字机效果；没有流式回调时保持一次性返回。
// 分片只做位置切分：先按换行，再在 16 字后遇到标点时切开，最长不超过 28 字，拼接可逐字还原原文。
function streamSegments(text){
 const raw=String(text==null?'':text),segments=[];
 let buf='';
 const cut=()=>{if(buf){segments.push(buf);buf=''}};
 for(const ch of raw){
  buf+=ch;
  if(ch==='\n'){cut();continue}
  if(buf.length>=16&&/[。！？；：，、,.!?;:]/.test(ch)){cut();continue}
  if(buf.length>=28)cut();
 }
 cut();
 return segments;
}
const FIXED_STREAM_DELAY_MS=24;
async function streamFixedAnswer(text,stream,delayMs){
 if(!stream||typeof stream.onToken!=='function')return;
 const gap=delayMs===undefined?45:Math.max(0,Number(delayMs)||0);
 const segments=streamSegments(text);
 for(let i=0;i<segments.length;i++){
  stream.onToken(segments[i]);
  if(gap>0&&i<segments.length-1)await new Promise(resolve=>setTimeout(resolve,gap));
 }
}
function assembleKnowledge(docs,agentId,question){
 const own=retrieve(docs,agentId,question);
 if(!canteenMenuIntent(question))return own;
 const extra=agentId==='life'?[]:retrieve(docs,'life',question).filter(isCanteenMenuHit);
 const seen=new Set(),menu=[];
 for(const s of [...own.filter(isCanteenMenuHit),...extra]){
  const key=(s.docId||'')+':'+(s.chunk||0);
  if(seen.has(key))continue;
  seen.add(key);menu.push(s);
 }
 return menu.length?menu:own;
}
function canteenGuide(agent,{comprehensive=false}={}){
 if(comprehensive)return '知识库里暂时没有找到食堂菜单或菜品相关的已审核资料，没法直接列出菜名和价格。可以换一种包含具体食堂或店名的问法，或补充相关资料后再问。';
 if(agent.id==='life')return '生活助手里还没对上已审核的食堂菜单。菜单入库之后，可以直接说菜名和价格。你也可以补充窗口或餐次再问。';
 return '食堂菜品在校园生活助手的资料里。当前是'+agent.name+'，这边没有对上菜单。换到校园生活助手问「食堂有什么好吃的」，就能按菜单里的菜名和价格回答。';
}
function deniesCanteenMenu(text){
 return /没有可引用|无可引用|没有相关的食堂|没有食堂相关|没有可引用的食堂|未找到.{0,12}食堂|没有找到.{0,12}(食堂|菜单|菜品)|暂无.{0,8}(食堂|菜单|菜品)/.test(String(text||''));
}
function menuExcerptAnswer(hits){
 return '食堂菜单里能看到这些菜和价格，下单前再对一下窗口当天的牌子：\n\n'+formatSourceBullets(hits)+'\n\n'+FRESHNESS_NOTE;
}
// Optional local posters for the unopened homepage. Files live in
// data/homepage-posters/ (gitignored). Operators drop licensed images such as
// 01.jpg and 02.jpg, plus an optional manifest.json. A missing directory is a
// 404, not a startup error, so production does not require these files.
const POSTER_MIME={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif','.json':'application/json; charset=utf-8'};
function serveHomepagePoster(req,res,pathname,dataDir){
 let name='';
 try{name=decodeURIComponent(String(pathname||'').slice('/homepage-posters/'.length))}catch{fail('文件不存在。',404)}
 if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(name)||name.includes('..'))fail('文件不存在。',404);
 const ext=path.extname(name).toLowerCase();
 if(!POSTER_MIME[ext])fail('文件不存在。',404);
 const root=path.resolve(dataDir,'homepage-posters');
 let realRoot,resolved;
 try{realRoot=fs.realpathSync(root);resolved=fs.realpathSync(path.join(root,name))}
 catch(e){if(e.code==='ENOENT')fail('文件不存在。',404);throw e}
 if(resolved!==realRoot&&!resolved.startsWith(realRoot+path.sep))fail('文件不存在。',404);
 const stat=fs.statSync(resolved);
 if(!stat.isFile()||stat.size>20*1024*1024)fail('文件不存在。',404);
 const body=fs.readFileSync(resolved);
 res.writeHead(200,{'Content-Type':POSTER_MIME[ext],'Content-Length':body.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'});
 res.end(req.method==='HEAD'?undefined:body);
}
function createApp(options={}) {
 const home=path.resolve(__dirname,'..'),dataDir=options.dataDir||path.join(home,'data'),dataFile=path.join(dataDir,'store.json'),configFile=options.configFile||path.join(home,'config.local.json');
 // Public deployment: an explicit origin allowlist is the only way a proxied Host
 // or Origin is accepted. Without it the app stays loopback-only.
 // Render injects RENDER_EXTERNAL_URL (https://<service>.onrender.com). Accept it
 // alongside CAMPUS_ORIGINS so the platform health check Host matches before
 // an operator types the same origin, and so the default onrender.com URL works.
 const origins=parseOrigins([options.origins??process.env.CAMPUS_ORIGINS??'',options.platformOrigin??process.env.RENDER_EXTERNAL_URL??''].map(value=>String(value??'').trim()).filter(Boolean).join(','));
 const accessUser=options.accessUser!==undefined?String(options.accessUser):process.env.ACCESS_USER;
 const accessPassword=options.accessPassword!==undefined?String(options.accessPassword):process.env.ACCESS_PASSWORD;
 const accessGate=Boolean(accessUser)&&Boolean(accessPassword);
 if((accessUser||accessPassword)&&!accessGate)console.warn('ACCESS_USER and ACCESS_PASSWORD must both be set; the shared password gate stays off.');
 const originHosts=new Set(origins.map(value=>new URL(value).host));
 const secureCookies=origins.some(value=>value.startsWith('https://'));
 const boardReview=options.boardReview??(process.env.BOARD_REVIEW==='1');
 const board=createBoard({file:options.boardFile||path.join(dataDir,'campus-board.json'),imageDir:options.boardImageDir||path.join(dataDir,'board-images'),review:boardReview===true});
 function accountRole(account){return account&&['super_admin','reviewer','user'].includes(account.role)?account.role:'user'}
 function isSuperAdmin(actor,account){return profiles[actor]?.role==='admin'||accountRole(account)==='super_admin'}
 function isReviewer(actor,account){return isSuperAdmin(actor,account)||accountRole(account)==='reviewer'}
 // 知识库审核权限：平台管理员、校集团队两种演示身份，以及超级管理员、审核员两种账号角色。
 function canReviewDocs(actor,account){return isReviewer(actor,account)||profiles[actor]?.role==='team'}
 const defaults={enabled:false,provider:'doubao',apiKeys:{},models:{},endpoint:'',search:{...SEARCH_DEFAULTS}};
 const NAMES={qwen:'千问',deepseek:'DeepSeek',doubao:'豆包',custom:'自定义模型'};
 // Each provider keeps its own key/model; legacy single apiKey/model belongs only to the provider it was saved with.
 function migrate(raw){const c={...defaults,...raw,apiKeys:{...(raw.apiKeys||{})},models:{...(raw.models||{})}};if(typeof raw.apiKey==='string'&&raw.apiKey&&!c.apiKeys[c.provider])c.apiKeys[c.provider]=raw.apiKey;if(typeof raw.model==='string'&&raw.model&&!c.models[c.provider])c.models[c.provider]=raw.model;delete c.apiKey;delete c.model;delete c.dailyLimit;c.search=normalizeSearchConfig(raw.search);return c}
 const dataExisted=fs.existsSync(dataFile);
 // Disk config stays what was loaded or explicitly saved. CAMPUS_AI_* is applied
 // in memory on every resolve so a Render restart without config.local.json still
 // has the key, and an env key wins over a stale or empty disk key. Env secrets
 // are not copied back into the file. publicMode / demoIdentities stay on that
 // disk config and are read from the resolved object, so the env overlay still wins
 // for provider keys without dropping the public-access switch.
 const envOf=()=>options.env??process.env;
 let db=load(dataFile,seed),stored=migrate(load(configFile,defaults)),configRevision=0,placesRevision=0,modelVerified=false;
 if(options.search)stored={...stored,search:normalizeSearchConfig({...stored.search,...options.search})};
 const publicFromEnv=['1','true','yes','on'].includes(String(envOf().PUBLIC_MODE||'').trim().toLowerCase());
 function demoIdentitiesEnabled(){
  const config=resolved();
  if(publicFromEnv)return false;
  if(config.publicMode===true)return false;
  if(config.demoIdentities===false)return false;
  return true;
 }
 // 权限看 actor，数据归属看 ownerKey：真实账号按学号，演示身份按角色，匿名按浏览器会话。
 function ownerKey(actor,account=null,session=null){
  if(account&&account.studentId)return 'acct:'+String(account.studentId);
  if(demoIdentitiesEnabled())return 'demo:'+actor;
  return 'guest:'+((session&&session.guestId)||'default');
 }
 // 资料归属：团队资料按团队共享，管理员/演示管理员按角色共享，其余跟随账号。
 function docOwner(actor,account=null,session=null){
  if(account&&account.studentId)return 'acct:'+String(account.studentId);
  if(actor==='team')return 'team';
  if(actor==='admin')return 'admin';
  if(demoIdentitiesEnabled())return 'demo:'+actor;
  return 'guest:'+((session&&session.guestId)||'default');
 }
 function allowSelfRegister(){
  if(options.allowSelfRegister!==undefined)return options.allowSelfRegister===true;
  const flag=String(envOf().ALLOW_SELF_REGISTER||'').trim().toLowerCase();
  if(flag==='1'||flag==='true'||flag==='yes'||flag==='on')return true;
  if(flag==='0'||flag==='false'||flag==='no'||flag==='off')return false;
  // 公开访问模式默认关闭自助注册；本机/演示模式仍允许，保证现有测试和本地试用不中断。
  return !publicFromEnv&&resolved().publicMode!==true;
 }
 if(unifyTeams(db)&&dataExisted)atomic(dataFile,db);
 if(db.version!==2||!Array.isArray(db.docs)||!Array.isArray(db.agents))throw new Error('本地数据版本不兼容，未覆盖原文件。');
 db.chats??={};db.usage??={};db.placesUsage??={};db.searchUsage??={};db.rewriteUsage??={};
 const chatsMigrated=migrateChatsToConversations(db),docsMigrated=migrateDocOwners(db);
 if((chatsMigrated||docsMigrated)&&dataExisted)atomic(dataFile,db);
 const sessions=new Map(),inflight=new Set();
 const resolved=()=>{const config=applyProviderEnv(stored,envOf());return {...config,search:applySearchEnv(config.search,envOf())}};
 const active=()=>{const config=resolved();return {...config,apiKey:config.apiKeys[config.provider]||'',model:config.models[config.provider]||''}};
 const moderator=createModerator({
  getConfig:active,
  fetchImpl:options.fetchImpl,
  extraKeywords:String(process.env.BOARD_BLOCK_KEYWORDS||'').split(/[,，]/),
  enabled:process.env.BOARD_MODERATION!=='0'
 });
 const ready=()=>{const c=active();return c.enabled===true&&Boolean(c.apiKey&&c.model)&&!modelIssue(c.model)};
 const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
 const placesConfig=()=>({enabled:false,apiKey:'',...resolved().places,revision:placesRevision});
 const searchConfig=()=>{const config={...resolved().search};if(config.provider==='deepseek'&&!config.apiKey)config.apiKey=active().apiKey||'';return config};
 function status(){const p=placesConfig(),config=resolved(),c=active();return {ready:ready(),verified:modelVerified,configIssue:modelIssue(c.model),enabled:config.enabled===true,provider:config.provider,providerName:PROVIDERS[config.provider]?.name||'自定义模型',model:c.model,models:{...config.models},hasKey:Boolean(c.apiKey),keys:Object.fromEntries(['qwen','deepseek','doubao'].map(k=>[k,Boolean(config.apiKeys[k])])),usedToday:db.usage[today()]||0,rewriteUsedToday:db.rewriteUsage[today()]||0,storage:'server',version:2,demoIdentities:demoIdentitiesEnabled(),places:{localReady:Boolean(localPlaces.places.length),localCount:localPlaces.places.length,localUpdatedAt:localPlaces.collectedAt,enabled:p.enabled===true,ready:p.enabled===true&&Boolean(p.apiKey),hasKey:Boolean(p.apiKey),usedToday:db.placesUsage[today()]||0},search:searchStatus(searchConfig(),db.searchUsage[today()]||0)}}
 const places=createPlacesService({getConfig:placesConfig,fetchImpl:options.placesFetchImpl,consume(){change(next=>{next.placesUsage[today()]=(next.placesUsage[today()]||0)+1})}});
 function writable(actor,a,account=null){const p=profiles[actor];return isSuperAdmin(actor,account)||(p.role==='team'&&legacyTeams.has(a?.team))}
 function visibleDoc(actor,d,account=null,session=null){const a=db.agents.find(a=>a.id===d.agent),owner=docOwner(actor,account,session);return canReviewDocs(actor,account)||d.owner===owner||a&&(writable(actor,a,account)||(d.status==='approved'&&a.status==='published'))}
 function conversationMeta(c){return {id:c.id,title:c.title,agentId:c.agentId,scope:c.scope||'',createdAt:c.createdAt,updatedAt:c.updatedAt,messageCount:(c.messages||[]).length}}
 function conversationsFor(owner){return Object.values(db.conversations||{}).filter(c=>c&&c.owner===owner).sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')))}
 const DOC_AUDIT_ACTIONS=new Set(['资料入库','驳回','修改资料','下架','重新上架','删除','恢复','彻底删除']);
 function operatorLabel(actor,account){
  if(account){const role=accountRole(account);return role==='super_admin'?'平台管理员':role==='reviewer'?'校集团队':'普通学生'}
  const role=profiles[actor]?.role;return role==='admin'?'平台管理员':role==='team'?'校集团队':'普通学生';
 }
 function submitterKind(owner,accountRoles){
  if(owner==='admin'||owner==='demo:admin')return '平台管理员';
  if(owner==='team')return '校集团队';
  if(typeof owner==='string'&&owner.startsWith('acct:')){
   const role=accountRoles&&accountRoles.get(owner.slice(5));
   return role==='super_admin'?'平台管理员':role==='reviewer'?'校集团队':'学生';
  }
  return '学生';
 }
 function docCategoriesOf(source){
  const raw=source&&source.docCategories&&typeof source.docCategories==='object'?source.docCategories:{};
  const out={};
  for(const [agent,list] of Object.entries(raw))if(Array.isArray(list))out[agent]=list.filter(name=>typeof name==='string'&&name.trim());
  return out;
 }
 function validDocCategory(next,agentId,value){
  const name=typeof value==='string'?value.trim():'';
  if(!name)return '';
  const list=docCategoriesOf(next)[agentId]||[];
  return list.includes(name)?name:'';
 }
 function stateFor(actor,account=null,session=null){
  const docOwnerKey=docOwner(actor,account,session);
  if(account&&account.mustChangePwd)return {version:2,agents:[],docs:[],audit:[],users:[],boardReports:[],boardPendingListings:[],boardActiveListings:[],boardReviewMode:false,chats:{},conversations:[],docOwner:docOwnerKey,account};
  const superAdmin=isSuperAdmin(actor,account),reviewer=isReviewer(actor,account),kb=canReviewDocs(actor,account),owner=ownerKey(actor,account,session),own=conversationsFor(owner),derived={};
  for(const c of own){const key=actor+':'+c.agentId+(c.scope==='gallery'?':gallery':'');if(!derived[key])derived[key]=(c.messages||[]).slice()}
  const legacy=Object.fromEntries(Object.entries(db.chats||{}).filter(([k])=>k.startsWith(actor+':')));
  const accountRoles=kb?new Map((board.listAccounts()||[]).map(a=>[String(a.studentId),a.role])):null;
  const kbExtras=kb?{
   trash:(Array.isArray(db.trash)?db.trash:[]).map(d=>({...d,ownerKind:submitterKind(d.owner,accountRoles)})),
   docCategories:docCategoriesOf(db),
   docAudit:(db.audit||[]).filter(a=>a&&DOC_AUDIT_ACTIONS.has(a.action)&&a.kind!=='agent')
  }:{};
  return {version:2,agents:db.agents.filter(a=>a.status==='published'||reviewer||writable(actor,a,account)),docs:db.docs.filter(d=>visibleDoc(actor,d,account,session)).map(d=>({...d,chunkCount:chunks(d).length,...(kb?{ownerKind:submitterKind(d.owner,accountRoles)}:{})})),audit:superAdmin?db.audit:[],users:superAdmin?board.listAccounts():[],boardReports:superAdmin?board.openReports():[],boardPendingListings:superAdmin?board.pendingListings():[],boardActiveListings:superAdmin?board.listActive():[],boardReviewMode:board.reviewMode===true,chats:{...legacy,...derived},conversations:own.map(conversationMeta),docOwner:docOwnerKey,account:account||null,...kbExtras}
 }
 function change(action){const next=structuredClone(db);action(next);atomic(dataFile,next);db=next}
 function log(next,action,item,extra){const entry={action,title:item.title||item.name,time:new Date().toLocaleString('zh-CN')};if(extra&&extra.kind)entry.kind=extra.kind;if(extra&&extra.by)entry.by=extra.by;if(extra&&typeof extra.reason==='string'&&extra.reason.trim())entry.reason=extra.reason.trim();next.audit.push(entry);next.audit=next.audit.slice(-200)}
 function auditEntry(action,detail={}){change(next=>{next.audit.push({action,target:String(detail.target||'').slice(0,120),operator:String(detail.operator||'system').slice(0,80),detail:String(detail.detail||'').slice(0,300),time:new Date().toLocaleString('zh-CN')});next.audit=next.audit.slice(-200)})}
 function purge(next,docId,agentId){
  for(const[key,m]of Object.entries(next.chats||{}))if((agentId&&key.split(':').includes(agentId))||(m||[]).some(x=>x.sources?.some(s=>s.docId===docId)))delete next.chats[key];
  for(const[id,c]of Object.entries(next.conversations||{}))if((agentId&&c.agentId===agentId)||(c.messages||[]).some(x=>x.sources?.some(s=>s.docId===docId)))delete next.conversations[id];
 }
 function mutate(actor,b,session){
  const p=profiles[actor];
  const admin=()=>{if(!isSuperAdmin(actor,session?.account))fail('该操作需要管理员权限。',403)};
  const kbOnly=()=>{if(!canReviewDocs(actor,session?.account))fail('该操作需要校集团队或管理员权限。',403)};
  const docAdmin=kind=>{if(kind==='doc')kbOnly();else admin()};
  const by=operatorLabel(actor,session?.account);
  change(next=>{
   next.trash=Array.isArray(next.trash)?next.trash:[];
   if(b.action==='upload'){
    const a=next.agents.find(a=>a.id===b.agent&&a.status==='published');if(!a)fail('目标助手未上线。');if(b.cloudAllowed!==true)fail('请确认资料可以提供给云端 AI。');
    const direct=b.directApprove===true&&canReviewDocs(actor,session?.account);
    const doc={id:crypto.randomUUID(),agent:a.id,title:str(b.title,'资料标题',80),source:str(b.source,'资料来源',150),content:str(b.content,'资料正文',20000),filename:typeof b.filename==='string'?b.filename.slice(0,200):'',owner:docOwner(actor,session?.account,session),status:direct?'approved':'pending',date:today(),cloudAllowed:true,...sourceMetadata(b)};
    const category=validDocCategory(next,a.id,b.category);if(category)doc.category=category;
    next.docs.push(doc);
    if(direct)log(next,'资料入库',doc,{reason:'上传时选择直接入库',kind:'doc',by});
   }else if(b.action==='editDoc'){
    const d=next.docs.find(d=>d.id===b.id&&d.owner===docOwner(actor,session?.account,session)&&d.status==='rejected');if(!d)fail('只能修改本人被驳回的资料。',403);
    Object.assign(d,{title:str(b.title,'标题',80),source:str(b.source,'来源',150),content:str(b.content,'正文',20000),status:'pending',date:today(),...sourceMetadata(b,d)});delete d.reason;
   }else if(b.action==='updateDoc'){
    kbOnly();
    const d=next.docs.find(d=>d.id===b.id);if(!d)fail('资料不存在或已在回收站。',404);
    const rawReason=b.reason??'';
    if(typeof rawReason!=='string')fail('修改原因格式不正确');
    const reason=rawReason.trim();
    if(reason.length>300)fail('修改原因超过长度限制');
    const agent=next.agents.find(a=>a.id===b.agent);if(!agent)fail('目标助手不存在。');
    const before={title:d.title,agent:d.agent,category:d.category||'',source:d.source,content:d.content,sourceUrl:d.sourceUrl||'',publishedAt:d.publishedAt||'',collectedAt:d.collectedAt||'',sourceKind:d.sourceKind||''};
    const history=Array.isArray(d.history)?d.history.slice():[];
    history.push({time:new Date().toLocaleString('zh-CN'),reason,by,before});
    const category=validDocCategory(next,agent.id,b.category);
    Object.assign(d,{title:str(b.title,'标题',80),agent:agent.id,source:str(b.source,'来源',150),content:str(b.content,'正文',20000),...sourceMetadata(b,d),history:history.slice(-5)});
    if(category)d.category=category;else delete d.category;
    log(next,'修改资料',d,{reason,kind:'doc',by});
   }else if(b.action==='deleteDoc'){
    kbOnly();
    const index=next.docs.findIndex(d=>d.id===b.id);if(index<0)fail('资料不存在。',404);
    const [doc]=next.docs.splice(index,1);
    doc.deletedFrom=doc.status;doc.deletedAt=new Date().toLocaleString('zh-CN');doc.deletedBy=by;
    next.trash.push(doc);purge(next,doc.id);
    log(next,'删除',doc,{kind:'doc',by});
   }else if(b.action==='restoreDoc'){
    kbOnly();
    const index=next.trash.findIndex(d=>d.id===b.id);if(index<0)fail('回收站里没有这条资料。',404);
    const [doc]=next.trash.splice(index,1);
    doc.status=doc.deletedFrom||'approved';delete doc.deletedFrom;delete doc.deletedAt;delete doc.deletedBy;
    if(doc.category&&!validDocCategory(next,doc.agent,doc.category))delete doc.category;
    next.docs.push(doc);
    log(next,'恢复',doc,{kind:'doc',by});
   }else if(b.action==='purgeDoc'){
    kbOnly();
    const index=next.trash.findIndex(d=>d.id===b.id);if(index<0)fail('回收站里没有这条资料。',404);
    const [doc]=next.trash.splice(index,1);
    log(next,'彻底删除',doc,{kind:'doc',by});
   }else if(b.action==='addCategory'){
    kbOnly();
    const agent=next.agents.find(a=>a.id===b.agent);if(!agent)fail('目标助手不存在。');
    const name=str(b.name,'分类名称',20);
    next.docCategories=docCategoriesOf(next);
    const list=next.docCategories[agent.id]||[];
    if(list.includes(name))fail('该分类已存在。',409);
    next.docCategories[agent.id]=[...list,name];
   }else if(b.action==='renameCategory'){
    kbOnly();
    const agent=next.agents.find(a=>a.id===b.agent);if(!agent)fail('目标助手不存在。');
    const from=typeof b.from==='string'?b.from.trim():'';const to=str(b.to,'分类名称',20);
    next.docCategories=docCategoriesOf(next);
    const list=next.docCategories[agent.id]||[];
    if(!from||!list.includes(from))fail('分类不存在。',404);
    if(to!==from&&list.includes(to))fail('该分类已存在。',409);
    next.docCategories[agent.id]=list.map(name=>name===from?to:name);
    if(to!==from){
     for(const d of next.docs)if(d.agent===agent.id&&d.category===from)d.category=to;
     for(const d of next.trash)if(d.agent===agent.id&&d.category===from)d.category=to;
    }
   }else if(b.action==='removeCategory'){
    kbOnly();
    const agent=next.agents.find(a=>a.id===b.agent);if(!agent)fail('目标助手不存在。');
    const name=typeof b.name==='string'?b.name.trim():'';
    next.docCategories=docCategoriesOf(next);
    const list=next.docCategories[agent.id]||[];
    if(!list.includes(name))fail('分类不存在。',404);
    if(next.docs.some(d=>d.agent===agent.id&&d.category===name))fail('该分类下还有资料，请先把资料改到其他分类。',409);
    next.docCategories[agent.id]=list.filter(n=>n!==name);
    for(const d of next.trash)if(d.agent===agent.id&&d.category===name)delete d.category;
   }else if(b.action==='saveAgent'){
    if(p.role!=='team'&&!isSuperAdmin(actor,session?.account))fail('需要团队成员或管理员身份。',403);let a=b.id?next.agents.find(a=>a.id===b.id):null;if(b.id&&(!writable(actor,a,session?.account)||a.status==='pending'))fail('不能编辑该助手。',403);
    const categories={'校园生活':['home','teal'],'学习资料':['book','orange'],'学校事务':['brief','']};if(!Object.hasOwn(categories,b.category))fail('分类无效。');
    const values={name:str(b.name,'助手名称',35),description:str(b.description,'助手介绍',180),rules:str(b.rules,'回答规则',1500),category:b.category,status:'draft',icon:categories[b.category][0],color:categories[b.category][1]};
    if(!a){a={id:crypto.randomUUID(),team:'t1'};next.agents.push(a)}Object.assign(a,values);a.team='t1';delete a.reason;purge(next,null,a.id);
   }else if(b.action==='submitAgent'){
    const a=next.agents.find(a=>a.id===b.id);if(!writable(actor,a,session?.account)||!['draft','rejected','offline'].includes(a.status))fail('该助手不能提交。',403);a.status='pending';delete a.reason;
   }else if(b.action==='review'){
    if(!['doc','agent'].includes(b.kind)||!['approve','reject'].includes(b.decision))fail('审核操作无效。');
    docAdmin(b.kind);
    const item=(b.kind==='doc'?next.docs:next.agents).find(x=>x.id===b.id&&x.status==='pending');if(!item)fail('内容已处理，请刷新。',409);
    const reason=str(b.reason,b.decision==='reject'?'驳回原因':'通过原因',300);
    if(b.decision==='reject')item.status='rejected';else item.status=b.kind==='doc'?'approved':'published';
    item.reason=reason;log(next,b.decision==='reject'?'驳回':b.kind==='doc'?'资料入库':'Agent 上线',item,{reason,kind:b.kind,by});
   }else if(b.action==='offline'){
    if(!['doc','agent'].includes(b.kind))fail('类型无效。');
    docAdmin(b.kind);
    const item=(b.kind==='doc'?next.docs:next.agents).find(x=>x.id===b.id);if(!item)fail('内容不存在。',404);
    if(item.status==='offline')fail('该内容已经下架。',409);
    item.status='offline';purge(next,b.kind==='doc'?item.id:null,b.kind==='agent'?item.id:null);
    log(next,'下架',item,{kind:b.kind,by});
   }else if(b.action==='online'){
    if(!['doc','agent'].includes(b.kind))fail('类型无效。');
    docAdmin(b.kind);
    const item=(b.kind==='doc'?next.docs:next.agents).find(x=>x.id===b.id);if(!item)fail('内容不存在。',404);
    if(item.status!=='offline')fail('只有已下架的内容可以重新上架。',409);
    item.status=b.kind==='doc'?'approved':'published';delete item.reason;
    log(next,'重新上架',item,{kind:b.kind,by});
   }else if(b.action==='reset'){
    admin();
    const usage=next.usage;Object.assign(next,structuredClone(seed));next.usage=usage;next.chats??={};next.conversations={};next.rewriteUsage={};next.trash=[];next.docCategories={};
   }else fail('不支持的操作。');
  });return {state:stateFor(actor,session?.account,session),ai:status()};
 }
 function saveConfig(actor,b,session){
  if(!isSuperAdmin(actor,session?.account))fail('请切换为管理员账号或演示管理员配置模型。',403);
  const allowed=['doubao','deepseek','qwen'];
  const requested=typeof b.provider==='string'?b.provider.trim():'';
  const provider=allowed.includes(requested)?requested:(allowed.includes(stored.provider)?stored.provider:'doubao');
  if(requested&&!allowed.includes(requested))fail('请选择千问、DeepSeek 或豆包。');
  const model=typeof b.model==='string'?b.model.trim():'';
  const envKey=applyProviderEnv({provider,apiKeys:{},models:{}},envOf()).apiKeys[provider]||'';
  const hadKey=Boolean(stored.apiKeys[provider])||Boolean(envKey);
  const submittingKey=b.clearKey!==true&&typeof b.apiKey==='string'&&Boolean(b.apiKey.trim());
  const next={...stored,provider,apiKeys:{...stored.apiKeys},models:{...stored.models,[provider]:model},enabled:b.enabled===true};delete next.dailyLimit;
  if(model.length>150||model&&!/^[\w.:-]+$/.test(model))fail('模型 ID 格式不正确。');
  if(b.clearKey===true)delete next.apiKeys[provider];else if(submittingKey){if(/\s/.test(b.apiKey.trim())||b.apiKey.length>1000)fail('API Key 格式不正确。');next.apiKeys[provider]=b.apiKey.trim()}
  const effective=applyProviderEnv(next,envOf());
  if(next.enabled&&!effective.apiKeys[provider])fail('请填写'+NAMES[provider]+'的 API Key。');
  if(next.enabled&&!(model||effective.models[provider]))fail('启用前请填写'+NAMES[provider]+'的模型 ID，并确认云端传输范围。');
  const needsConsent=next.enabled&&(stored.enabled!==true||submittingKey||!hadKey);
  if(needsConsent&&b.consent!==true)fail('启用前请填写'+NAMES[provider]+'的模型 ID，并确认云端传输范围。');
  if(modelIssue(model))fail(modelIssue(model));
  endpoint(next);atomic(configFile,next);stored=next;configRevision++;modelVerified=false;return {ai:status()};
 }
 function savePlacesConfig(actor,b,session){
  if(!isSuperAdmin(actor,session?.account))fail('请切换为管理员账号或演示管理员配置地图。',403);
  const p={...placesConfig(),enabled:b.enabled===true};delete p.revision;delete p.dailyLimit;
  if(b.clearKey===true)p.apiKey='';else if(typeof b.apiKey==='string'&&b.apiKey.trim()){if(!/^[A-Za-z0-9._-]{8,200}$/.test(b.apiKey.trim()))fail('高德 Key 格式不正确。');p.apiKey=b.apiKey.trim()}
  if(p.enabled&&(!p.apiKey||b.consent!==true))fail('启用前请填写高德 Web 服务 Key，并确认传输范围与计费设置。');
  const next={...stored,places:p};atomic(configFile,next);stored=next;placesRevision++;configRevision++;return{ai:status()};
 }
 function saveChat(actor,session,a,question,message,conversation=null,scope=''){
  const owner=ownerKey(actor,session.account,session);
  let conv;
  if(conversation)conv={...conversation,messages:[...(conversation.messages||[])]};
  else{
   const now=new Date().toISOString();
   conv={id:crypto.randomUUID(),owner,agentId:a.id,scope,title:chatTitle(question),createdAt:now,updatedAt:now,messages:[]};
  }
  const now=new Date().toISOString();
  conv.updatedAt=now;
  conv.messages=[...(conv.messages||[]),{role:'user',text:question,time:now},message].slice(-40);
  change(next=>{next.conversations[conv.id]=conv});
  return {conversationId:conv.id,conversation:conversationMeta(conv)};
 }
 async function answer(actor,b,session,stream={}){
  const question=str(b.question,'问题',500),a=db.agents.find(a=>a.id===b.agentId&&a.status==='published');if(!a)fail('助手尚未上线或已下架。',404);
  const scope=b.scope==='gallery'?'gallery':'',owner=ownerKey(actor,session.account,session);
  let conversation=null;
  if(b.conversationId!==undefined){
   if(typeof b.conversationId!=='string'||!b.conversationId.trim()||b.conversationId.length>100)fail('对话 ID 无效。');
   conversation=(db.conversations||{})[b.conversationId.trim()]||null;
   if(!conversation||conversation.owner!==owner||conversation.agentId!==a.id)fail('对话不存在或已删除。',404);
  }else{
   const count=Object.values(db.conversations||{}).filter(c=>c&&c.owner===owner&&c.agentId===a.id).length;
   if(count>=50)fail('历史对话已达上限，请先删除一些对话。',409);
  }
  const effectiveScope=conversation?conversation.scope:scope;
  const knowledgeOnly=effectiveScope==='gallery'||LOCAL_KB_AGENTS.has(a.id);
  const lockKey=owner+':'+a.id+(effectiveScope?':'+effectiveScope:'');
  // 明确违规的请求直接固定拒答：不联网、不调模型、不计用量，拒答照常存进历史。
  const refuse=async verdict=>{
   if(inflight.has(lockKey))fail('上一条问题仍在处理中，请稍等。',409);
   console.warn('[guard] blocked '+verdict.category);
   const message={role:'assistant',text:refusalFor(verdict.category),sources:[],mode:'guard',time:new Date().toISOString()};
   await streamFixedAnswer(message.text,stream,options.fixedStreamDelayMs??FIXED_STREAM_DELAY_MS);
   const saved=saveChat(actor,session,a,question,message,conversation,effectiveScope);
   return {message,...saved,state:stateFor(actor,session.account,session),ai:status()};
  };
  const questionVerdict=screenQuestion(question);
  if(questionVerdict.blocked)return refuse(questionVerdict);
  if(identityIntent(question)){
   if(inflight.has(lockKey))fail('上一条问题仍在处理中，请稍等。',409);
   const text=knowledgeOnly?localKbIdentity(a):'我是'+chatAgentDisplayName(a,effectiveScope)+'，负责校园生活、办事和学习问答。底层模型由平台配置，具体供应商和版本不对外说明。你可以直接问校园问题；需要联网时会标注网页来源。';
   const message={role:'assistant',text,sources:[],mode:'local',time:new Date().toISOString()};
   await streamFixedAnswer(message.text,stream,options.fixedStreamDelayMs??FIXED_STREAM_DELAY_MS);
   const saved=saveChat(actor,session,a,question,message,conversation,effectiveScope);
   return {message,...saved,state:stateFor(actor,session.account,session),ai:status()};
  }
  if(b.placesContext&&a.id!=='life')fail('临时地图结果仅用于校园生活助手。');
  if(!knowledgeOnly&&a.id==='affairs'&&studentCardReplacementIntent(question)){
   if(inflight.has(lockKey))fail('上一条问题仍在处理中，请稍等。',409);
   const message={role:'assistant',text:STUDENT_CARD_REPLACEMENT_FLOW,sources:[],mode:'local',time:new Date().toISOString()};
   await streamFixedAnswer(message.text,stream,options.fixedStreamDelayMs??FIXED_STREAM_DELAY_MS);
   const saved=saveChat(actor,session,a,question,message,conversation,effectiveScope);
   return {message,...saved,state:stateFor(actor,session.account,session),ai:status()};
  }
  // 天气问题固定使用中央气象台实况与预报，不联网搜索、不调用模型；未收录城市仍走原流程。
  const lastMessage=(conversation&&Array.isArray(conversation.messages)?conversation.messages:[]).slice(-1)[0];
  const lastAssistantMode=lastMessage&&lastMessage.role==='assistant'?lastMessage.mode:'';
  const weatherStation=!knowledgeOnly&&a.id==='affairs'&&(weatherIntent(question)||weatherFollowUpIntent(question,lastAssistantMode))
   ?resolveWeatherStation(question,{mode:lastAssistantMode,weatherCity:lastMessage&&lastMessage.weatherCity})
   :null;
  if(weatherStation){
   if(inflight.has(lockKey))fail('上一条问题仍在处理中，请稍等。',409);
   inflight.add(lockKey);
   let message;
   try{
    const data=await fetchWeather(weatherStation.code,{fetchImpl:options.weatherFetchImpl,timeoutMs:options.weatherTimeoutMs});
    const text=formatWeatherAnswer(data);
    await streamFixedAnswer(text,stream,options.weatherStreamDelayMs);
    message={role:'assistant',text,sources:[weatherSource(data)],mode:'weather',time:new Date().toISOString(),weatherCity:String(data.real.station.city||weatherStation.city)};
   }catch(error){
    console.warn('[weather] '+(error&&error.code||'WEATHER_ERROR'));
    const text=weatherFailureText(weatherStation.city);
    await streamFixedAnswer(text,stream,options.weatherStreamDelayMs);
    message={role:'assistant',text,sources:[],mode:'local',time:new Date().toISOString()};
   }finally{inflight.delete(lockKey)}
   const saved=saveChat(actor,session,a,question,message,conversation,effectiveScope);
   return {message,...saved,state:stateFor(actor,session.account,session),ai:status()};
  }
  // 校内已知点位（如食堂）直接返回地图卡片，不调用模型、不联网；未收录时再走普通问答。
  const greeting=/^(你好|您好|嗨|哈喽|hello|hi|你是谁|你能做什么)[！!。.?？\s]*$/i.test(question);
  // 知识库模式先用固定本地问候，避免模型用自身知识寒暄或跑题。
  if(knowledgeOnly&&greeting){
   if(inflight.has(lockKey))fail('上一条问题仍在处理中，请稍等。',409);
   const message={role:'assistant',text:localKbGreeting(a),sources:[],mode:'local',time:new Date().toISOString()};
   await streamFixedAnswer(message.text,stream,options.fixedStreamDelayMs??FIXED_STREAM_DELAY_MS);
   const saved=saveChat(actor,session,a,question,message,conversation,effectiveScope);
   return {message,...saved,state:stateFor(actor,session.account,session),ai:status()};
  }
  const firstPlaceIntent=!knowledgeOnly&&a.id==='affairs'&&!b.placesContext&&placeQuestionIntent(question);
  const firstPlaceHits=firstPlaceIntent?matchLocalPlaces(question,2):[];
  let effectiveQuestion=question,standaloneQuestion='';
  const canRewrite=CHAT_AGENTS.has(a.id)
   &&Boolean(conversation)
   &&(conversation.messages||[]).length>=2
   &&!b.placesContext
   &&question.length>=2&&question.length<=100
   &&!greeting
   &&!currentTimeIntent(question)
   &&ready()
   &&b.cloudConsent===true
   &&!firstPlaceHits.length;
  if(canRewrite){
   const history=recentConversationHistory(conversation,REWRITE_CONTEXT);
   if(history.length){
    try{
     const rewritten=await rewriteQuestion(active(),a,question,history,options.fetchImpl);
     if(rewritten?.question){
      effectiveQuestion=rewritten.question;
      standaloneQuestion=rewritten.question;
      change(next=>{next.rewriteUsage??={};next.rewriteUsage[today()]=(next.rewriteUsage[today()]||0)+1});
     }
    }catch(e){console.warn('[rewrite] '+(e.code||'REWRITE_ERROR'))}
   }
  }
  // 追问改写可能把「发我几个」补全成明确的违规请求，这里再判一次。
  if(standaloneQuestion){
   const rewrittenVerdict=screenQuestion(effectiveQuestion);
   if(rewrittenVerdict.blocked)return refuse(rewrittenVerdict);
  }
  const placeIntent=!knowledgeOnly&&a.id==='affairs'&&!b.placesContext&&placeQuestionIntent(effectiveQuestion);
  const advice=!knowledgeOnly&&a.id==='affairs'&&!b.placesContext&&!placeIntent&&!greeting&&!currentTimeIntent(effectiveQuestion)&&adviceIntent(effectiveQuestion);
  const placeHits=firstPlaceHits.length?firstPlaceHits:(placeIntent?matchLocalPlaces(effectiveQuestion,2):[]);
  const searchCfg=searchConfig();
  const webFirst=!knowledgeOnly&&searchCfg.enabled===true&&Boolean(searchCfg.apiKey)&&searchCfg.mode==='web_first'&&searchCfg.agents.includes(a.id);
  const placeFallback=webFirst&&placeIntent?genericMapSource(placeKeyword(effectiveQuestion)):null;
  const menuQuestion=webFirst?false:canteenMenuIntent(effectiveQuestion);
  // 直连的「通达AI」是综合性助手，检索全部知识库资料；助手团入口与其它助手仍只检索各自名下资料。
  const kbScope=a.id==='affairs'&&!knowledgeOnly?'all':a.id;
  const knowledge=webFirst?[]:assembleKnowledge(db.docs,kbScope,effectiveQuestion);
  const clockQuestion=!knowledgeOnly&&!webFirst&&currentTimeIntent(effectiveQuestion);
  // 地点类问题先看知识库：本地有能直接回答位置的已审核资料时按知识库回答，没有再回退地图快照。
  const placeKnowledgeHit=placeIntent&&!webFirst&&placeKnowledgeStrong(effectiveQuestion,knowledge);
  if(placeHits.length&&!placeKnowledgeHit){
   if(inflight.has(lockKey))fail('上一条问题仍在处理中，请稍等。',409);
   const message={role:'assistant',text:localPlaceAnswer(placeHits),sources:placeHits.map((p,i)=>localPlaceSource(p,i+1)),mode:'map',time:new Date().toISOString()};
   await streamFixedAnswer(message.text,stream,options.fixedStreamDelayMs??FIXED_STREAM_DELAY_MS);
   const saved=saveChat(actor,session,a,question,message,conversation,effectiveScope);
   return {message,...saved,state:stateFor(actor,session.account,session),ai:status()};
  }
  let mapSources=!knowledgeOnly&&b.placesContext?places.sources(session,b.placesContext):[];
  const nearbyIntent=!knowledgeOnly&&!b.placesContext&&a.id==='life'?campusPlaceIntent(effectiveQuestion):null;
  if(nearbyIntent){
   // Use a separate short-lived context so automatic lookup cannot invalidate the map form.
   const localSession={actor};
   const centers=await places.run(localSession,{provider:'local',keyword:'南京邮电大学通达学院'},true);
   const campus=centers.centers.find(p=>p.name==='南京邮电大学通达学院');
   if(campus){const result=await places.run(localSession,{provider:'local',scope:'nearby',centerToken:campus.token,...nearbyIntent});if(result.contextToken)mapSources=places.sources(localSession,result.contextToken);}
  }
  const boardHits=webFirst||knowledgeOnly||placeKnowledgeHit?[]:board.matchListings(effectiveQuestion,3).map(({ownerStudentId,...hit})=>hit);
  // 知识库强约束助手和食堂菜单沿用原判定；直连通达AI 至少命中两个不同原词且标题锚点或分数≥10才算本地强命中，避免口语词误判。
  const strongKnowledge=placeKnowledgeHit||(!webFirst&&!clockQuestion&&knowledge.some(s=>{
   if(knowledgeOnly||menuQuestion)return s.titleAnchor===true||Number(s.score)>=4.5;
   const score=Number(s.score)||0,matched=Number(s.matched)||0;
   return matched>=2&&(s.titleAnchor===true||score>=10);
  }));
  const knowledgeSources=webFirst||clockQuestion?[]:knowledge.map(({score,matched,expanded,titleAnchor,...source})=>source);
  const mutualAid=webFirst||knowledgeOnly?false:mutualAidAsk(effectiveQuestion);
  // 办事方法/沟通建议类问题按完整攻略处理，即使本地有弱相关资料也先联网检索。
  const localEnough=!webFirst&&!clockQuestion&&((strongKnowledge&&!advice)||mapSources.length>0||boardHits.length>0);
  const searchIdentity=searchCfg.identities.includes(actor)||['super_admin','reviewer'].includes(session?.account?.role);
  const localFeature=!webFirst&&Boolean(nearbyIntent||menuQuestion||mutualAid);
  const maySearch=!knowledgeOnly&&!greeting&&!localFeature&&!localEnough
   &&searchCfg.enabled===true&&Boolean(searchCfg.apiKey)
   &&searchCfg.agents.includes(a.id)&&searchIdentity
   &&b.webConsent===true;
  let webSources=[],searchAttempted=false,campusSearch=false;
  if(maySearch){
   searchAttempted=true;
   change(next=>{next.searchUsage[today()]=(next.searchUsage[today()]||0)+1});
   try{
    campusSearch=searchCfg.campusPriority!==false&&campusTopicIntent(effectiveQuestion,a.id);
    const found=campusSearch
     ? await searchCampus(searchCfg,effectiveQuestion,{fetchImpl:options.searchFetchImpl,agentId:a.id})
     : await webSearch(searchCfg,buildQuery(effectiveQuestion,a.id),{fetchImpl:options.searchFetchImpl});
    // 违规网页不进模型上下文，也不出现在来源卡片；编号在过滤后重新生成。
    const kept=[];
    for(const item of found.results){
     const category=screenWebItem(item);
     if(category){console.warn('[guard] dropped web result '+category);continue}
     kept.push(item);
    }
    webSources=kept.map((item,i)=>({...item,sourceType:'web',citation:i+1,source:'联网搜索 · '+found.providerName,date:String(found.retrievedAt).slice(0,10),excerpt:item.snippet,retrievedAt:found.retrievedAt}));
   }catch(e){
    console.warn('[search] '+(e.code||'SEARCH_ERROR'));
   }
  }
  const localSources=webFirst?[]:(clockQuestion?[]:[...mapSources,...boardHits,...(strongKnowledge?knowledgeSources:[])]);
  const extraMapSources=placeFallback?[placeFallback]:[];
  const rawSources=webSources.length?[...webSources,...extraMapSources]:[...localSources,...extraMapSources];
  const sourceLimit=webSources.length||mapSources.length?12:Math.min(6,4+(boardHits.length?boardHits.length:0));
  const sources=rawSources.slice(0,sourceLimit).map((s,i)=>({...s,citation:i+1}));if(inflight.has(lockKey))fail('上一条问题仍在处理中，请稍等。',409);
  // modelStreamed 记录回答正文是否已由模型 token 推送给前端，避免固定文案被重复推送。
  let result,modelStreamed=false;
  if(greeting&&!ready())result={text:'你好！我是'+chatAgentDisplayName(a,effectiveScope)+'。云端模型还没配好，这是本地引导。配好之后可以直接打招呼，或问校园里的具体问题。',sources:[],mode:'local'};
  else if(!webFirst&&nearbyIntent&&!mapSources.length)result={text:'本地点位库暂未找到南京邮电大学通达学院周边'+nearbyIntent.radius/1000+'公里内匹配“'+nearbyIntent.keyword+'”的地点。这表示本库未收录，不能据此判断附近没有。'+(nearbyIntent.radius<5000?'可以明确问“学校周边5公里”再查，':'')+'也可补充具体店名和原文链接供核实。此次未调用云端模型。',sources:[],mode:'no_evidence'};
  else if(!webFirst&&menuQuestion&&!strongKnowledge&&!sources.some(isCanteenMenuHit)&&!mapSources.length)result={text:canteenGuide(a,{comprehensive:kbScope==='all'}),sources:[],mode:'no_evidence'};
  // 知识库模式没有强相关资料时不调用模型，避免用模型自身知识补学校事实。
  else if(knowledgeOnly&&!strongKnowledge)result={text:localKbNoEvidence(a),sources:[],mode:'no_evidence'};
  else if(webFirst&&placeFallback&&!webSources.length)result={text:'本地点位库暂未收录“'+placeKeyword(effectiveQuestion)+'”的具体位置，这次联网搜索也没有返回可用结果。可以在校园地图或地图 App 里搜索具体地点名称，或补充更具体的地点名称。',sources,mode:'map'};
  else if(active().enabled&&modelIssue(active().model))fail(modelIssue(active().model));
  else if(!ready()&&webSources.length)result={text:webRetrievalText(sources),sources,mode:'web_retrieval'};
  else if(!sources.length&&!ready())result={text:mutualAid?'互助通达里还没看到和这句话对得上的同学登记。这类互助不限于代购、快递、教材或兼职，可以换个说法再问，或在互助通达登记一条。此次未调用云端模型。':'没有检索到足够相关的已审核资料，因此没有调用云端 AI。请换一种包含主题关键词的问法，或补充相关资料。',sources:[],mode:'no_evidence'};
  else if(!ready())result={text:knowledgeOnly?localKbRetrievalText(sources):retrievalText(sources),sources,mode:'retrieval'};
  else{
   if(b.cloudConsent!==true)fail('请先确认本次对话可以发送给云端模型。');
   const rev=configRevision,snapshot=sources.filter(s=>!['map','campus_board','web'].includes(s.sourceType)).map(s=>({id:s.docId,content:db.docs.find(d=>d.id===s.docId).content}));change(next=>{next.usage[today()]=(next.usage[today()]||0)+1});inflight.add(lockKey);
   try{
    const boardNote=sources.some(s=>s.sourceType==='campus_board')||mutualAid?BOARD_ASK_NOTE:'';
    const menuNote=sources.some(isCanteenMenuHit)?'本次已附上食堂菜单摘录。回答必须写出其中的菜名和价格，并提醒核对窗口当天菜单。不要说没有可引用的食堂菜品。团队规则里「没有资料就说明暂无」不适用于这些摘录。':'';
    const webNote=webSources.length?'本次附有 kind=web 的联网搜索结果。网页内容未经学校审核，必须用 [n] 引用实际使用的网页，不得说成学校官方规定；网页之间冲突时说明冲突；没有引用网页时 citations 返回空数组，不要编造 URL 或编号。':'';
    const campusNote=campusSearch&&webSources.length?'本次校园问题已按学校官网、学校官方微信公众号、其他网站的顺序检索。优先引用官网和公众号；其他网站只作补充，并说明未核实。':'';
    const adviceNote=advice?ADVICE_NOTE:'';
    const localKbNote=knowledgeOnly?LOCAL_KB_NOTE:'';
    const comprehensiveNote=kbScope==='all'&&sources.some(s=>!s.sourceType)?'本次检索范围是全部知识库，资料可能来自校园生活、学习或办事等分类，都属于通达AI可直接回答的内容；不要说让同学去问其他助手。':'';
    const extra=[boardNote,menuNote,webNote,campusNote,adviceNote,localKbNote,comprehensiveNote].filter(Boolean).join('\n');
    // 三个入口助手把最近对话交给回答模型以保持连贯。
    const contextHistory=CHAT_AGENTS.has(a.id)?recentConversationHistory(conversation,ANSWER_CONTEXT):[];
    const askModel=()=>generate(active(),a,question,sources,options.fetchImpl,extra,{standaloneQuestion,history:contextHistory,relaxCitations:advice,requireCitations:knowledgeOnly,onToken:stream.onToken});
    try{result=await askModel();modelStreamed=true}catch(e){
     console.warn('[model] '+(e.code||'MODEL_ERROR'));
     if(!SOFT_MODEL_ERRORS.has(e.code))throw e;
     // 流式回答可能已经显示了半段文字；重试前先让前端清空，避免拼接两份回答。
     if(typeof stream.onReset==='function'){try{stream.onReset()}catch{}}
     // 输出不合格多半是偶发，重试一次仍不合格才使用兜底文案。
     try{result=await askModel()}catch(retryError){
      console.warn('[model] retry '+(retryError.code||'MODEL_ERROR'));
      if(!SOFT_MODEL_ERRORS.has(retryError.code))throw retryError;
      // 第二次也失败时，已显示的第二段半成品同样要清掉，换成资料摘要。
      if(typeof stream.onReset==='function'){try{stream.onReset()}catch{}}
      result={text:formatFallbackText(sources,{webFirst,searchAttempted,advice}),sources,mode:'format_fallback'};
      modelStreamed=false;
     }
    }
    if(webSources.length){
     if(result.mode==='ai')result.mode='web';
     else if(result.mode==='ai_general')result={...result,mode:'web_general',sources};
     else if(result.mode==='format_fallback')result.mode='web_retrieval';
    }
    if(menuQuestion&&sources.some(isCanteenMenuHit)&&(result.mode==='ai_general'||result.mode==='format_fallback'||deniesCanteenMenu(result.text))){
     const hits=sources.filter(isCanteenMenuHit);
     result={text:menuExcerptAnswer(hits),sources:hits,mode:'retrieval'};
    }
    // 未收录地点的通用地图链接始终附在来源里，模型没引用也保留。
    if(extraMapSources.length&&!result.sources.some(s=>s.sourceType==='map')){
     const map=sources.find(s=>s.sourceType==='map');
     if(map)result.sources=[...result.sources,map];
    }
    const current=db.agents.find(x=>x.id===a.id);
    if(rev!==configRevision||!current||current.status!=='published'||current.rules!==a.rules||snapshot.some(s=>!db.docs.some(d=>d.id===s.id&&d.status==='approved'&&d.cloudAllowed&&d.content===s.content)))fail('资料或模型设置在回答期间发生变化，请重新提问。',409);
    modelVerified=true;
   }finally{inflight.delete(lockKey)}
  }
  // 输出复核：模型或检索内容出现明确违规网址、联系方式或制作步骤时清屏替换，不保存原文。
  const answerVerdict=result.text?screenAnswer(result.text):{blocked:false};
  if(answerVerdict.blocked){
   console.warn('[guard] blocked answer '+answerVerdict.category);
   if(modelStreamed&&typeof stream.onReset==='function'){try{stream.onReset()}catch{}}
   result={text:refusalFor(answerVerdict.category),sources:[],mode:'guard'};
   modelStreamed=false;
  }
  if(webSources.length&&result.text){
   const cleaned=stripUrls(result.text);
   result={...result,text:cleaned||'已获取联网搜索结果，但这次没能整理成可用回答，请换个问法。'};
  }
  // 固定回答没有模型 token，这里按小段推送给前端，保证通达AI 所有回复都渐进出现。
  if(!modelStreamed)await streamFixedAnswer(result.text,stream,options.fixedStreamDelayMs??FIXED_STREAM_DELAY_MS);
  const message={role:'assistant',text:result.text,sources:result.sources,mode:result.mode,time:new Date().toISOString()};
  const saved=saveChat(actor,session,a,question,message,conversation,effectiveScope);
  return {message,...saved,state:stateFor(actor,session.account,session),ai:status()};
 }
 function json(res,code,value){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
 async function bodyOf(req){let length=0;const buffers=[];for await(const part of req){length+=part.length;if(length>100000)fail('请求内容过大。',413);buffers.push(part)}try{const b=JSON.parse(Buffer.concat(buffers).toString('utf8'));if(!b||Array.isArray(b)||typeof b!=='object')throw 0;return b}catch{fail('请求 JSON 格式不正确。')}}
 async function readCapped(req,max){
  const declared=Number(req.headers['content-length']||0);
  if(Number.isFinite(declared)&&declared>max){req.resume();fail('图片请小于 4 MB。',413)}
  let length=0;const buffers=[];
  for await(const part of req){
   length+=part.length;
   if(length>max){req.resume();fail('图片请小于 4 MB。',413)}
   buffers.push(part);
  }
  return Buffer.concat(buffers);
 }
 const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  try{
   let openPath='';try{openPath=new URL(req.url||'/','http://localhost').pathname}catch{openPath=''}
   if(accessGate&&!(req.method==='GET'&&openPath==='/api/health')){
    if(!basicAuthorized(req,accessUser,accessPassword)){
     req.resume();
     res.setHeader('WWW-Authenticate','Basic realm="Campus Agent", charset="UTF-8"');
     return json(res,401,{error:'需要访问密码。'});
    }
   }
   const port=server.address().port,host=req.headers.host,localHosts=['127.0.0.1:'+port,'localhost:'+port];if(!localHosts.includes(host)&&!originHosts.has(host))fail('无效的访问地址。',403);const url=new URL(req.url,'http://'+host);
   if(url.pathname.startsWith('/api/')){
    const origin=req.headers.origin;if(req.headers['sec-fetch-site']==='cross-site'||origin&&origin!=='http://'+host&&!origins.includes(origin))fail('不允许跨站访问本地接口。',403);
    const imagePost=req.method==='POST'&&url.pathname==='/api/board/image';
    if(!['GET','POST'].includes(req.method))fail('方法不支持。',405);if(req.method==='POST'&&!imagePost&&(req.headers['x-campus-client']!=='1'||!req.headers['content-type']?.startsWith('application/json')))fail('需要同源 JSON 请求。',403);
    if(url.pathname==='/api/health')return json(res,200,{version:2,app:'campus-agent'});
    let token=(req.headers.cookie||'').match(/(?:^|;\s*)campus_session=([a-f0-9]{48})(?:;|$)/)?.[1],session=token?sessions.get(token):undefined;
    const secureFlag=secureCookies||String(req.headers['x-forwarded-proto']||'').toLowerCase()==='https';
    function writeSessionCookie(value,maxAge){
     let cookie='campus_session='+value+'; HttpOnly; SameSite=Strict; Path=/';
     if(secureFlag)cookie+='; Secure';
     if(maxAge===0)cookie+='; Max-Age=0';
     else if(Number.isFinite(maxAge)&&maxAge>0)cookie+='; Max-Age='+Math.floor(maxAge);
     res.setHeader('Set-Cookie',cookie);
    }
    function applyRemember(flag){
     const remember=flag===true;
     const seconds=remember?30*24*3600:12*3600;
     session.expires=Date.now()+seconds*1000;
     session.remember=remember;
     writeSessionCookie(token,remember?seconds:undefined);
    }
    if(!session||session.expires<Date.now()){if(sessions.size>5000)for(const[k,v]of sessions)if(v.expires<Date.now())sessions.delete(k);token=crypto.randomBytes(24).toString('hex');session={actor:'student',account:null,guestId:crypto.randomBytes(12).toString('hex'),expires:Date.now()+12*3600000};sessions.set(token,session);writeSessionCookie(token)}
    if(!session.guestId)session.guestId=crypto.randomBytes(12).toString('hex');
    if(!('account' in session))session.account=null;
    if(session.account){
     const fresh=board.listAccounts().find(a=>a.studentId===session.account.studentId);
     if(!fresh||fresh.status!==1){session.account=null;session.accountVersion='';writeSessionCookie('',0)}
     else{
      session.account=fresh;
      const version=board.accountVersion(fresh);
      if(!session.accountVersion)session.accountVersion=version;
      else if(version&&session.accountVersion!==version){session.account=null;session.accountVersion='';writeSessionCookie('',0)}
     }
    }
    if(!demoIdentitiesEnabled()&&session.actor!=='student'){session.actor='student';places.reset(session)}
    const actor=session.actor;
    const pack=(extra={})=>({state:stateFor(session.actor,session.account,session),profile:session.actor,account:session.account,ai:status(),demoIdentities:demoIdentitiesEnabled(),selfRegister:allowSelfRegister(),...extra});
    const requireSuperAdmin=()=>{if(session.account?.mustChangePwd)fail('请先修改初始密码。',403);if(!isSuperAdmin(actor,session.account))fail('需要超级管理员权限。',403)};
    if(req.method==='GET'&&url.pathname==='/api/state')return json(res,200,pack());
    if(req.method==='GET'&&url.pathname==='/api/admin/users'){requireSuperAdmin();return json(res,200,{users:board.listAccounts(),audit:db.audit.slice(-200).reverse(),account:session.account})}
    if(req.method==='GET'&&url.pathname==='/api/admin/audit'){requireSuperAdmin();return json(res,200,{audit:db.audit.slice(-200).reverse(),account:session.account})}
    if(req.method==='GET'&&url.pathname==='/api/config')return json(res,200,{ai:status()});
    if(req.method==='GET'&&url.pathname==='/api/chat/conversation'){
     const cid=url.searchParams.get('id')||'',owner=ownerKey(actor,session.account,session),conv=(db.conversations||{})[cid];
     if(!cid||cid.length>100||!conv||conv.owner!==owner)fail('对话不存在或已删除。',404);
     return json(res,200,{conversation:{id:conv.id,agentId:conv.agentId,title:conv.title,scope:conv.scope||'',createdAt:conv.createdAt,updatedAt:conv.updatedAt,messages:conv.messages||[]}});
    }
    if(req.method==='GET'&&url.pathname==='/api/board')return json(res,200,{listings:board.listActive({q:url.searchParams.get('q')||'',type:url.searchParams.get('type')||''},session.account?.studentId||null),expired:board.listExpired(),inbox:session.account?board.inbox(session.account):[],mine:session.account?board.myListings(session.account):[],reviewMode:board.reviewMode===true,typeHints:board.TYPE_HINTS,typesOpen:true,account:session.account});
    if(req.method==='GET'&&url.pathname.startsWith('/api/board/images/')){
     let name='';
     try{name=decodeURIComponent(url.pathname.slice('/api/board/images/'.length))}catch{fail('图片不存在。',404)}
     if(name.includes('/')||name.includes('\\')||name.includes('..'))fail('图片不存在。',404);
     const img=board.readImage(name);
     res.writeHead(200,{'Content-Type':img.mime,'Content-Length':img.body.length,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'});
     return res.end(img.body);
    }
    if(req.method==='GET'&&url.pathname==='/api/board/dm')return json(res,200,{...board.getThread(session.account,url.searchParams.get('listingId')||''),account:session.account});
    if(req.method==='GET'&&url.pathname==='/api/board/thread')return json(res,200,{thread:board.openHandle(session.account,url.searchParams.get('threadId')||''),account:session.account});
    if(imagePost){
     if(req.headers['x-campus-client']!=='1')fail('需要同源请求。',403);
     if(!session.account){req.resume();fail('请先登录后再操作。',401)}
     const saved=board.saveImage(await readCapped(req,board.imageMax),req.headers['content-type']);
     return json(res,200,{image:{url:saved.url,mime:saved.mime}});
    }
    if(req.method!=='POST')fail('接口不存在。',404);
    const b=await bodyOf(req);
    if(session.account?.mustChangePwd&&!['/api/auth/change-password','/api/auth/logout','/api/auth/login','/api/auth/register'].includes(url.pathname))fail('请先修改初始密码。',403);
    if(url.pathname==='/api/session'){if(!demoIdentitiesEnabled())fail('当前为公开访问，不能切换演示身份。',403);if(!Object.hasOwn(profiles,b.profile))fail('身份无效。');session.actor=b.profile;places.reset(session);return json(res,200,pack())}
    if(url.pathname==='/api/auth/register'){if(!allowSelfRegister())fail('公开注册已关闭，请联系管理员开户。',403);session.account=board.register(b);session.accountVersion=board.accountVersion(session.account);applyRemember(b.remember===true);return json(res,200,pack())}
    if(url.pathname==='/api/auth/login'){session.account=board.login(b);session.accountVersion=board.accountVersion(session.account);applyRemember(b.remember===true);return json(res,200,pack())}
    if(url.pathname==='/api/auth/logout'){sessions.delete(token);session.account=null;session.accountVersion='';writeSessionCookie('',0);return json(res,200,pack())}
    if(url.pathname==='/api/auth/change-password'){if(!session.account)fail('请先登录后再操作。',401);session.account=board.changePassword(session.account,b);session.accountVersion=board.accountVersion(session.account);return json(res,200,pack())}
    if(url.pathname==='/api/auth/profile'){session.account=board.updateProfile(session.account,b);return json(res,200,pack())}
    if(url.pathname==='/api/admin/users'&&req.method==='POST'){requireSuperAdmin();const created=board.createAccountByAdmin({...b,createdBy:session.account?.studentId||actor});auditEntry('USER_CREATE',{target:created.studentId,operator:session.account?.studentId||actor,detail:'角色 '+created.role});return json(res,200,pack({created}))}
    if(url.pathname==='/api/admin/users/status'&&req.method==='POST'){requireSuperAdmin();const target=String(b.studentId||'').trim();if(target&&target===session.account?.studentId&&Number(b.status)!==1)fail('不能禁用当前登录账号。',400);const account=board.setAccountStatus(b.studentId,b.status);auditEntry(Number(b.status)===1?'USER_ENABLE':'USER_DISABLE',{target:account.studentId,operator:session.account?.studentId||actor,detail:'状态 '+account.status});return json(res,200,pack({account}))}
    if(url.pathname==='/api/admin/users/reset-password'&&req.method==='POST'){requireSuperAdmin();const account=board.resetAccountPassword(b.studentId,b.password);auditEntry('USER_RESET_PWD',{target:account.studentId,operator:session.account?.studentId||actor,detail:'已要求下次登录改密'});return json(res,200,pack({account,initialPassword:account.initialPassword}))}
    if(url.pathname==='/api/admin/users/role'&&req.method==='POST'){requireSuperAdmin();const account=board.setAccountRole(b.studentId,b.role);auditEntry('USER_ROLE',{target:account.studentId,operator:session.account?.studentId||actor,detail:'角色 '+account.role});return json(res,200,pack({account}))}
    if(url.pathname==='/api/admin/users/import'&&req.method==='POST'){requireSuperAdmin();const lines=String(b.csv||'').replace(/^\uFEFF/,'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);const created=[],errors=[];for(const line of lines){if(/^username\s*,/i.test(line))continue;const [username,displayName,password,role]=line.split(',').map(v=>String(v||'').trim());try{created.push(board.createAccountByAdmin({username,displayName,password,role:role||'user',createdBy:session.account?.studentId||actor}))}catch(e){errors.push({line,error:e.message})}}auditEntry('USER_IMPORT',{target:created.length+' 个账号',operator:session.account?.studentId||actor,detail:errors.length+' 条失败'});return json(res,200,pack({created:created.length,errors}))}
    if(url.pathname==='/api/board/create'){const verdict=await moderator.check([b.type,b.description,b.contact].filter(Boolean).join('\n'),{kind:'互助登记'});if(!verdict.ok)fail(verdict.reason,400);return json(res,200,pack({listing:board.createListing(session.account,b)}))}
    if(url.pathname==='/api/board/help'){const verdict=await moderator.check([b.message,b.contact].filter(Boolean).join('\n'),{kind:'帮助信息'});if(!verdict.ok)fail(verdict.reason,400);return json(res,200,pack(board.submitHelp(session.account,b)))}
    if(url.pathname==='/api/board/resolve')return json(res,200,pack({listing:board.resolveListing(session.account,b.id)}));
    if(url.pathname==='/api/board/takedown')return json(res,200,pack({listing:board.takeDown(session.account,b.id,{asAdmin:isSuperAdmin(actor,session.account)&&b.asAdmin===true})}));
    if(url.pathname==='/api/board/delete')return json(res,200,pack(board.deleteListing(session.account,b.id)));
    if(url.pathname==='/api/board/ask')return json(res,200,{...board.ask(b.question,{viewerId:session.account?.studentId||null}),account:session.account});
    if(url.pathname==='/api/board/open')return json(res,200,pack({thread:board.openThread(session.account,b.listingId)}));
    if(url.pathname==='/api/board/dm'){const verdict=await moderator.check(b.text,{kind:'私聊消息'});if(!verdict.ok)fail(verdict.reason,400);return json(res,200,pack(board.sendDm(session.account,b)))}
    if(url.pathname==='/api/board/reply'){const verdict=await moderator.check(b.text,{kind:'私聊消息'});if(!verdict.ok)fail(verdict.reason,400);return json(res,200,pack(board.reply(session.account,b)))}
    if(url.pathname==='/api/board/report')return json(res,200,pack(board.reportListing(session.account,b)));
    if(url.pathname==='/api/board/report-resolve'){if(!isSuperAdmin(actor,session.account))fail('该操作需要管理员权限。',403);return json(res,200,pack(board.resolveReport(b.id,{action:b.decision})))}
    if(url.pathname==='/api/board/review-listing'){if(!isSuperAdmin(actor,session.account))fail('该操作需要管理员权限。',403);return json(res,200,pack(board.reviewListing(b.id,{decision:b.decision,reason:b.reason})))}
    if(url.pathname==='/api/places/config')return json(res,200,savePlacesConfig(actor,b,session));
    if(['/api/places/centers','/api/places/search'].includes(url.pathname)){if(!db.agents.some(a=>a.id==='life'&&a.status==='published'))fail('生活助手暂不可用。',404);return json(res,200,{...await places.run(session,b,url.pathname.endsWith('/centers')),ai:status()})}
    if(url.pathname==='/api/action'){const r=mutate(actor,b,session);return json(res,200,{...r,state:stateFor(actor,session.account,session),account:session.account})}
    if(url.pathname==='/api/config')return json(res,200,saveConfig(actor,b,session));
    if(url.pathname==='/api/chat/stream'){
     // 惰性开启 SSE：模型吐出第一个正文 token 前保持普通 JSON 响应，
     // 这样早退校验错误仍能用原有状态码返回，本地模式也维持一次性结果。
     let started=false,streamed=false,heartbeat=null;
     const start=()=>{
      if(started||res.writableEnded||res.destroyed)return;
      started=true;
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
      if(typeof res.flushHeaders==='function')res.flushHeaders();
      heartbeat=setInterval(()=>{if(!res.writableEnded&&!res.destroyed)res.write(': ping\n\n')},15000);
      if(typeof heartbeat.unref==='function')heartbeat.unref();
     };
     const send=event=>{start();if(res.writableEnded||res.destroyed)return;res.write('data: '+JSON.stringify(event)+'\n\n')};
     const stop=()=>{if(heartbeat){clearInterval(heartbeat);heartbeat=null}};
     try{
      const r=await answer(actor,b,session,{
       onToken:t=>{streamed=true;send({token:t})},
       // 只有真的显示过部分文字时才需要通知前端清空；没有 token 的重试保持等待态。
       onReset:()=>{if(!streamed)return;streamed=false;send({reset:true})}
      });
      const payload={...r,state:stateFor(actor,session.account,session),account:session.account};
      if(!started){
       if(res.writableEnded||res.destroyed)return;
       return json(res,200,payload);
      }
      send({done:true,...payload});
      return res.end();
     }catch(e){
      stop();
      const known=e.status||e.code?.startsWith('MODEL_');
      const message=known?e.message:'本地服务处理失败，请检查数据目录或稍后重试。';
      if(!started){
       if(res.writableEnded||res.destroyed)return;
       return json(res,e.status||(e.code?.startsWith('MODEL_')?502:500),{error:message,code:e.code||'REQUEST_ERROR'});
      }
      if(!res.writableEnded&&!res.destroyed){res.write('data: '+JSON.stringify({error:message,code:e.code||'REQUEST_ERROR'})+'\n\n');res.end()}
      return;
     }finally{stop()}
    }
    if(url.pathname==='/api/chat'){const r=await answer(actor,b,session);return json(res,200,{...r,state:stateFor(actor,session.account,session),account:session.account})}
    if(url.pathname==='/api/chat/delete'){
     const cid=typeof b.conversationId==='string'?b.conversationId.trim():'',owner=ownerKey(actor,session.account,session),conv=(db.conversations||{})[cid];
     if(!cid||cid.length>100||!conv||conv.owner!==owner)fail('对话不存在或已删除。',404);
     const lockKey=owner+':'+conv.agentId+(conv.scope?':'+conv.scope:'');
     if(inflight.has(lockKey))fail('正在生成回答，请稍后再删除。',409);
     change(next=>{delete next.conversations[cid]});
     return json(res,200,{deleted:cid,conversations:conversationsFor(owner).map(conversationMeta),account:session.account});
    }
    fail('接口不存在。',404);
   }
   if(req.method!=='GET'&&req.method!=='HEAD')fail('方法不支持。',405);
   if(url.pathname.startsWith('/homepage-posters/'))return serveHomepagePoster(req,res,url.pathname,dataDir);
   const files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/places.js':'places.js','/styles.css':'styles.css','/theme-init.js':'theme-init.js'},filename=Object.hasOwn(files,url.pathname)?files[url.pathname]:null;if(!filename)fail('文件不存在。',404);
   const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript'},content=fs.readFileSync(path.join(home,'dist',filename));res.writeHead(200,{'Content-Type':mime[path.extname(filename)]+'; charset=utf-8','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:content);
  }catch(e){json(res,e.status||(e.code?.startsWith('MODEL_')?502:500),{error:e.status||e.code?.startsWith('MODEL_')?e.message:'本地服务处理失败，请检查数据目录或稍后重试。',code:e.code||'REQUEST_ERROR'})}
 });
 server.requestTimeout=70000;server.headersTimeout=10000;return {server,stateFor,status,board};
}
module.exports={createApp,rateLimitActor};
