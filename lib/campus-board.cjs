'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {tokens}=require('./retrieval.cjs');

const TYPE_HINTS=['代取','代购','二手教材','陪诊','搬运','摄影','兼职'];
const GENERIC=new Set(['有没','没有','有人','人吗','一下','这个','那个','同学','可以','需要','帮忙','帮个','谁能','找人','想找','现在','请问','是否','什么','怎么','如何','哪里','这儿','那里','今天','明天','后天','上午','下午','晚上','早上','今早','今晚','本周','下周','周一','周二','周三','周四','周五','周六','周日','周末','白天','夜里']);
const C2C_GROUPS=[
 {words:['代取','取件','取快递','代拿','帮取','拿快递']},
 {words:['代购','帮买','代买','跑腿']},
 {words:['代课','替课']},
 {words:['教材','二手书','出书','收书','闲置书']},
 {words:['搬宿舍','搬运','搬家','搬东西','帮搬']},
 {words:['维修','修理','修电脑','修手机']},
 {words:['陪诊','陪同就医','陪去医院']},
 {words:['摄影','拍照','跟拍','约拍']},
 {words:['打印','复印']},
 {words:['洗衣','洗衣服','代洗']},
 {words:['兼职','招兼职','找兼职']},
 {words:['线代','线性代数'],topic:true},
 {words:['高数','高等数学'],topic:true}
];
const EMPTY={version:1,accounts:[],listings:[],threads:{},reports:[],reads:{},helps:[]};
const ACCOUNT_ROLES=new Set(['super_admin','reviewer','user']);
const ACCOUNT_STATUS={PENDING:0,ACTIVE:1,DISABLED:2};

function fail(message,status=400){const e=new Error(message);e.status=status;throw e}
function normalizeRole(value){const role=String(value||'').trim();return ACCOUNT_ROLES.has(role)?role:'user'}
function roleOrFail(value){const role=String(value||'').trim();if(!ACCOUNT_ROLES.has(role))fail('角色无效。');return role}
function normalizeAccountRecord(account){
 if(!account||typeof account!=='object')return account;
 const status=[ACCOUNT_STATUS.PENDING,ACCOUNT_STATUS.ACTIVE,ACCOUNT_STATUS.DISABLED].includes(account.status)?account.status:ACCOUNT_STATUS.ACTIVE;
 const sessionVersion=typeof account.sessionVersion==='string'&&account.sessionVersion?account.sessionVersion:crypto.randomBytes(8).toString('hex');
 return {...account,role:normalizeRole(account.role),status,mustChangePwd:account.mustChangePwd===true,sessionVersion};
}
function assertAccountUsable(account){
 if(account.status===ACCOUNT_STATUS.DISABLED)fail('账号已被禁用，请联系管理员。',403);
 if(account.status===ACCOUNT_STATUS.PENDING)fail('账号待激活，请联系管理员。',403);
}
function atomic(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(temp,file)}
function load(file){try{const raw=JSON.parse(fs.readFileSync(file,'utf8'));if(!raw||typeof raw!=='object')throw 0;return {version:1,accounts:Array.isArray(raw.accounts)?raw.accounts.map(normalizeAccountRecord):[],listings:Array.isArray(raw.listings)?raw.listings:[],threads:raw.threads&&typeof raw.threads==='object'&&!Array.isArray(raw.threads)?raw.threads:{},reports:Array.isArray(raw.reports)?raw.reports:[],reads:raw.reads&&typeof raw.reads==='object'&&!Array.isArray(raw.reads)?raw.reads:{},helps:Array.isArray(raw.helps)?raw.helps:[]}}catch(e){if(e&&e.code==='ENOENT')return structuredClone(EMPTY);throw new Error('互助通达资料无法读取，请先备份检查。')}}

function hashPassword(password,salt=crypto.randomBytes(16).toString('hex')){
 const hash=crypto.scryptSync(password,salt,64,{N:16384,r:8,p:1}).toString('hex');
 return {salt,hash};
}
function verifyPassword(password,salt,hash){
 try{
  const a=Buffer.from(hash,'hex');
  const b=Buffer.from(crypto.scryptSync(password,salt,64,{N:16384,r:8,p:1}).toString('hex'),'hex');
  return a.length===b.length&&crypto.timingSafeEqual(a,b);
 }catch{return false}
}

function normalizeStudentId(value){
 const id=String(value||'').trim();
 if(!/^\d{8}$/.test(id))fail('学号应为 8 位数字。');
 return id;
}
// 登录走宽松校验：只拦格式问题，旧规则注册的短密码账号仍能进入密码比对。
function normalizePassword(value){
 if(typeof value!=='string'||!value.length||value.length>72)fail('密码长度应为 1—72 位。');
 if(/\s/.test(value))fail('密码不能包含空白字符。');
 return value;
}
// 注册时的强度要求：至少 8 位，且不在常见弱口令黑名单、不是纯重复数字。
const WEAK_PASSWORDS=new Set(['12345678','123456789','1234567890','11223344','12341234','10203040','14725836','88886666','55667788','password','password1','password12','password123','qwerty123','qwertyuiop','abc12345','abcd1234','a1234567','1234qwer','1qaz2wsx','1q2w3e4r','woaini520','woaini1314','iloveyou1','admin1234','welcome123','qq12345678','asdasdasd']);
function checkNewPassword(value){
 const password=normalizePassword(value);
 if(password.length<8)fail('密码至少 8 位。');
 const lower=password.toLowerCase();
 if(WEAK_PASSWORDS.has(lower)||/^(\d)\1{7,}$/.test(lower))fail('密码过于简单：请勿使用常见弱口令或纯重复数字。');
 return password;
}
function normalizeUsername(value){
 const name=String(value||'').normalize('NFKC').trim().toLowerCase();
 if(!/^[\p{L}\p{N}_.-]{3,20}$/u.test(name))fail('登录账号需为 3—20 位字母、数字或 _ . -，不能有空格。');
 if(/^\d{8}$/.test(name))fail('8 位数字留给已有学号账号，请换一个登录账号。');
 return name;
}
function freshNickname(){return '同学'+String(crypto.randomInt(0,10000)).padStart(4,'0')}
function cleanNickname(value){
 const displayName=typeof value==='string'?value.trim().slice(0,20):'';
 if(displayName&&/[\u0000-\u001f]/.test(displayName))fail('昵称含有无效字符。');
 return displayName;
}
function displayNameOf(account){return account.displayName||('同学'+String(account.studentId||'').slice(-4))}

function pad(n){return String(n).padStart(2,'0')}
function iso(y,m,d){
 y=+y;m=+m;d=+d;
 const dt=new Date(Date.UTC(y,m-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
 return y+'-'+pad(m)+'-'+pad(d);
}
function addDaysKey(key,n){
 const [y,m,d]=key.split('-').map(Number);
 const dt=new Date(Date.UTC(y,m-1,d)+n*86400000);
 return iso(dt.getUTCFullYear(),dt.getUTCMonth()+1,dt.getUTCDate());
}
function weekdayOfKey(key){const [y,m,d]=key.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).getUTCDay()}
function mondayOf(key){const wd=weekdayOfKey(key);return addDaysKey(key,wd===0?-6:1-wd)}
function shanghaiDateKey(ms){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
 return iso(+parts.year,+parts.month,+parts.day);
}
function shanghaiHour(ms){
 return +new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(new Date(ms));
}
function formatWhen(ms){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
 return parts.month+'-'+parts.day+' '+parts.hour+':'+parts.minute;
}
function sliceParts(a,b){
 if(!(b>a))return new Set();
 if(b-a>=20*3600000)return new Set(['am','pm','eve']);
 const parts=new Set();
 for(let t=a;t<b&&t<a+36*3600000;t+=30*60*1000){
  const hour=shanghaiHour(t);
  if(hour>=5&&hour<12)parts.add('am');
  else if(hour>=12&&hour<18)parts.add('pm');
  else parts.add('eve');
 }
 return parts;
}
function hasExplicitWindow(listing){
 return listing.longTerm===true||Boolean(listing.windowStart)||Boolean(listing.windowEnd);
}
function listingEndMs(listing){
 if(listing.longTerm===true){
  const start=Date.parse(listing.windowStart||listing.createdAt||0);
  return (Number.isFinite(start)?start:Date.now())+400*86400000;
 }
 return Date.parse(listing.windowEnd||listing.expiresAt||'');
}
function daySliceParts(listing,dayKey){
 if(!hasExplicitWindow(listing))return null;
 const start=Date.parse(listing.windowStart||listing.createdAt||'');
 const end=listingEndMs(listing);
 if(!Number.isFinite(start)||!Number.isFinite(end))return null;
 const dayStart=Date.parse(dayKey+'T00:00:00+08:00');
 if(!Number.isFinite(dayStart))return null;
 const a=Math.max(start,dayStart),b=Math.min(end,dayStart+86400000);
 if(!(b>a))return new Set();
 return sliceParts(a,b);
}
// 「接代取」「接什么什么事」「我可以接」是帮助方（供给），不是求助。
function stance(text){
 const s=String(text||'');
 const offer=/接(?:代取|代购|代课|单|活|跑腿|快递|取件|送|修|搬|拍|印|洗|什么)|我可以?接|可以接|接一下|本人接/.test(s);
 const need=/有没有人|谁能|求(?!助)|想找|需要人|帮我|收(?:教材|书|闲置)|出(?:教材|书|闲置)|转让/.test(s);
 if(offer&&!need)return 'offer';
 if(need&&!offer)return 'need';
 return 'either';
}
function displayTitle(listing){
 const legacy=String(listing.title||'').trim();
 if(legacy)return legacy;
 const type=String(listing.type||'').trim();
 const desc=String(listing.description||'').replace(/\s+/g,' ').trim();
 const brief=desc.length>28?desc.slice(0,27)+'…':desc;
 if(type&&brief)return type+' · '+brief;
 return type||brief||'同学登记';
}
function windowTextOf(listing){
 if(listing.longTerm===true){
  const start=Date.parse(listing.windowStart||listing.createdAt||'');
  return '长期'+(Number.isFinite(start)?' · '+formatWhen(start)+'起':'');
 }
 const start=Date.parse(listing.windowStart||'');
 const end=Date.parse(listing.windowEnd||listing.expiresAt||'');
 if(Number.isFinite(start)&&Number.isFinite(end))return formatWhen(start)+' – '+formatWhen(end);
 if(Number.isFinite(end))return '有效至 '+formatWhen(end);
 return '长期';
}
function groupHits(text){
 const s=String(text||'');
 const hits=[];
 C2C_GROUPS.forEach((group,i)=>{if(group.words.some(word=>s.includes(word)))hits.push(i)});
 return hits;
}
// Day words in a question or a listing are resolved against `refMs` (ask time, or the listing's createdAt).
function extractTimeQuery(text,refMs){
 const src=String(text||'');
 const today=shanghaiDateKey(refMs);
 const days=new Set();
 const parts=new Set();
 let constrained=false;
 const addDay=key=>{if(!key)return;constrained=true;days.add(key)};
 const addRange=(start,end)=>{
  if(!start||!end||start>end)return;
  constrained=true;
  let k=start;
  for(let i=0;i<62&&k&&k<=end;i++){days.add(k);k=addDaysKey(k,1)}
 };
 const wd={一:1,二:2,三:3,四:4,五:5,六:6,日:0,天:0};
 const offset=target=>target===0?6:target-1;
 if(/上午|早上|早晨|清晨|今早/.test(src))parts.add('am');
 if(/中午|下午/.test(src))parts.add('pm');
 if(/晚上|傍晚|今晚|夜里|夜间/.test(src))parts.add('eve');
 if(/全天|随时/.test(src)){parts.add('am');parts.add('pm');parts.add('eve')}
 if(/今天|今日|当天|现在|马上|尽快|今早|今晚/.test(src))addDay(today);
 if(/明天|明日/.test(src))addDay(addDaysKey(today,1));
 if(/大后天/.test(src))addDay(addDaysKey(today,3));
 else if(/后天/.test(src))addDay(addDaysKey(today,2));
 if(/下个?月/.test(src)){
  const p=shanghaiDateKey(refMs).split('-').map(Number);
  const y=p[1]===12?p[0]+1:p[0],m=p[1]===12?1:p[1]+1;
  const last=new Date(Date.UTC(y,m,0)).getUTCDate();
  addRange(iso(y,m,1),iso(y,m,last));
 }
 if(/(?:这周|本周|这个星期|这星期)[一二三四五六日天]/.test(src)){
  for(const m of src.matchAll(/(?:这周|本周|这个星期|这星期)([一二三四五六日天])/g))addDay(addDaysKey(mondayOf(today),offset(wd[m[1]])));
 }else if(/这周|本周|这个星期|这星期/.test(src))addRange(mondayOf(today),addDaysKey(mondayOf(today),6));
 if(/(?:下周|下星期|下礼拜)[一二三四五六日天]/.test(src)){
  const mon=addDaysKey(mondayOf(today),7);
  for(const m of src.matchAll(/(?:下周|下星期|下礼拜)([一二三四五六日天])/g))addDay(addDaysKey(mon,offset(wd[m[1]])));
 }else if(/下周|下个星期|下星期/.test(src)){
  const mon=addDaysKey(mondayOf(today),7);addRange(mon,addDaysKey(mon,6));
 }
 if(/(?:上周|上星期|上礼拜)[一二三四五六日天]/.test(src)){
  const mon=addDaysKey(mondayOf(today),-7);
  for(const m of src.matchAll(/(?:上周|上星期|上礼拜)([一二三四五六日天])/g))addDay(addDaysKey(mon,offset(wd[m[1]])));
 }
 if(/这几天|最近|近日/.test(src))addRange(today,addDaysKey(today,2));
 if(/周末/.test(src)){
  const wd0=weekdayOfKey(today);
  if(wd0===0){addDay(today);addDay(addDaysKey(today,-1))}
  else{const sat=addDaysKey(today,(6-wd0+7)%7);addDay(sat);addDay(addDaysKey(sat,1))}
 }
 for(const m of src.matchAll(/(\d{4})[年\-/](\d{1,2})[月\-/](\d{1,2})/g))addDay(iso(m[1],m[2],m[3]));
 for(const m of src.matchAll(/(?<!\d)(\d{1,2})月(\d{1,2})[日号]/g)){
  const y=+today.slice(0,4);
  let key=iso(y,m[1],m[2]);
  if(key&&key<today&&addDaysKey(key,7)<today)key=iso(y+1,m[1],m[2]);
  addDay(key);
 }
 for(const m of src.matchAll(/(?<![上下本这])(?:周|星期|礼拜)([一二三四五六日天])/g)){
  let key=addDaysKey(mondayOf(today),offset(wd[m[1]]));
  if(key<today)key=addDaysKey(key,7);
  addDay(key);
 }
 return {constrained:constrained||parts.size>0,days:constrained?[...days]:null,parts:parts.size?parts:null};
}
function validityDays(listing){
 const start=Date.parse(listing.windowStart||listing.createdAt||'');
 const end=listingEndMs(listing);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return [];
 const days=[];
 let k=shanghaiDateKey(start);
 const last=shanghaiDateKey(end-1);
 const cap=listing.longTerm===true?400:120;
 for(let i=0;i<cap&&k&&k<=last;i++){days.push(k);k=addDaysKey(k,1)}
 return days;
}
function partsFit(qParts,windowParts,textParts){
 if(windowParts&&windowParts.size===0)return false;
 let allowed=windowParts&&windowParts.size?new Set(windowParts):null;
 if(textParts&&textParts.size){
  if(!allowed)allowed=new Set(textParts);
  else{
   allowed=new Set([...allowed].filter(p=>textParts.has(p)));
   if(!allowed.size)return false;
  }
 }
 if(!qParts||!qParts.size)return true;
 if(!allowed)return true;
 return [...qParts].some(p=>allowed.has(p));
}
function timeFit(listing,question,now){
 const q=extractTimeQuery(question,now);
 const text=[listing.title,listing.description,listing.timeNote].filter(Boolean).join(' ');
 const ref=Date.parse(listing.createdAt);
 const l=extractTimeQuery(text,Number.isFinite(ref)?ref:now);
 const valid=new Set(validityDays(listing));
 const today=shanghaiDateKey(now);
 const startMs=Date.parse(listing.windowStart||listing.createdAt||0);
 let boost=0;
 const onDay=day=>daySliceParts(listing,day);
 if(!q.days&&Number.isFinite(startMs)&&startMs>now)return {ok:false,boost:0};
 if(q.days){
  const qDays=q.days.filter(d=>valid.has(d));
  if(!qDays.length)return {ok:false,boost:0};
  if(l.days){
   const overlap=l.days.filter(d=>qDays.includes(d));
   if(!overlap.length)return {ok:false,boost:0};
   boost+=3;
   if(q.parts&&!overlap.some(d=>partsFit(q.parts,onDay(d),l.parts)))return {ok:false,boost:0};
   if(q.parts)boost+=2;
  }else{
   boost+=1;
   if(q.parts&&!qDays.some(d=>partsFit(q.parts,onDay(d),l.parts)))return {ok:false,boost:0};
   if(q.parts)boost+=2;
  }
 }else if(l.days){
  if(l.days.some(d=>valid.has(d)&&d>=today))boost+=0.5;
  if(q.parts){
   const days=[...valid].filter(d=>d>=today);
   const probe=l.days.filter(d=>days.includes(d));
   if(probe.length&&!probe.some(d=>partsFit(q.parts,onDay(d),l.parts)))return {ok:false,boost:0};
   if(!probe.length&&l.parts&&![...q.parts].some(p=>l.parts.has(p)))return {ok:false,boost:0};
   boost+=1;
  }
 }else if(q.parts){
  const days=[...valid].filter(d=>d>=today);
  const probe=days.length?days:[today];
  if(!probe.some(d=>partsFit(q.parts,onDay(d),l.parts)))return {ok:false,boost:0};
  boost+=l.parts?1:0;
 }
 return {ok:true,boost};
}
function summarizeOffer(text,max=120){
 const t=String(text||'').replace(/https?:\/\/\S+/g,' ').replace(/\s+/g,' ').trim();
 if(!t)return '（暂无说明）';
 return t.length<=max?t:t.slice(0,max-1)+'…';
}
function answerText(offers,{selfOnly=false}={}){
 if(!offers.length)return selfOnly
  ?'找到的登记是你自己发的，其他同学这条还对不上。可以换个说法，或等同学来登记。'
  :'互助通达里还没看到和这句话对得上、并且落在生效时段里的登记。任何同学之间的需求或帮助都可以问，不限于固定类别。可以换个说法，或自己登记一条。';
 const lines=['在互助通达里找到这些正处在生效时段、意思也对得上的登记：',''];
 for(const o of offers){
  const name=o.display||[o.type,o.title].filter(Boolean).join(' · ')||o.type||'同学登记';
  const role=o.role==='offer'?'帮助方':o.role==='need'?'需求方':'';
  lines.push('• '+name+'：'+summarizeOffer(o.excerpt)+'（'+o.ownerName+(role?'，'+role:'')+'，'+(o.windowText||'生效中')+'）');
  const urls=[...new Set((String(o.excerpt||'')+' '+String(o.contact||'')).match(/https?:\/\/[^\s<>"']+/g)||[])];
  for(const u of urls.slice(0,2))lines.push(u);
 }
 lines.push('','以上为同学自愿登记，非官方信息，请自行核实后再联系。');
 return lines.join('\n');
}
function parseWhen(value,label){
 if(value==null||value==='')return null;
 const s=String(value).trim();
 let ms=NaN;
 if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s))ms=Date.parse(s+':00+08:00');
 else if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s))ms=Date.parse(s);
 else fail(label+'请填写日期和时间。');
 if(!Number.isFinite(ms))fail(label+'不是有效时间。');
 return ms;
}
const HOUR_PRESETS=new Set([2,4,8,24]);
const IMAGE_MAX=4*1024*1024;
const IMAGE_EXT='jpg|png|gif|webp|bmp|ico|avif';
const IMAGE_NAME=new RegExp('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.('+IMAGE_EXT+')$');
const IMAGE_PUBLIC=new RegExp('^\\/api\\/board\\/images\\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(?:'+IMAGE_EXT+'))$');
const IMAGE_DIB=new Set([12,16,40,52,56,64,108,124]);
function publicImages(listing){
 const urls=[];
 const push=raw=>{
  const url=String(raw||'').trim();
  if(!IMAGE_PUBLIC.test(url)||urls.includes(url))return;
  urls.push(url);
 };
 if(listing&&Array.isArray(listing.images))for(const item of listing.images)push(item);
 push(listing&&listing.image);
 return urls;
}
function publicImage(listing){return publicImages(listing)[0]||''}
function imagePayload(listing){
 const images=publicImages(listing);
 return {image:images[0]||'',images};
}
function normalizeClock(value){
 const m=String(value||'').trim().match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
 if(!m||+m[1]>23||+m[2]>59)return '';
 return m[1]+':'+m[2];
}
function dayKeyOf(value,now){
 const v=String(value||'').trim();
 if(!v)return '';
 const today=shanghaiDateKey(now);
 if(v==='today'||v==='今天')return today;
 if(v==='tomorrow'||v==='明天')return addDaysKey(today,1);
 if(/^\d{4}-\d{2}-\d{2}$/.test(v)){
  const [y,m,d]=v.split('-');
  if(iso(+y,+m,+d)!==v)fail('请选择有效日期。');
  return v;
 }
 fail('请选择今天、明天或某一天。');
}
function applyWindow(start,end,longTerm,now){
 if(longTerm){
  if(start==null)start=now;
  if(end!=null)fail('长期登记不用填写结束时间。');
 }else{
  if(start==null||end==null)fail('请设定生效时段的开始和结束，或选择长期。');
  if(end-start<15*60*1000)fail('生效时段至少 15 分钟。');
  if(end-start>90*86400000)fail('时段最长 90 天；更久请选长期。');
  if(end<=now)fail('结束时间需要晚于现在。');
 }
 if(start<now-3600000)fail('开始时间不能早于当前一个小时。');
 if(start>now+180*86400000)fail('开始时间太远了。');
 return {start,end:longTerm?null:end,longTerm};
}
// New form fields (day + clocks, or an hour preset) map onto the same
// windowStart / windowEnd / longTerm record the matcher already uses.
function resolveWindow(b,now){
 const mode=String(b.windowMode||'').trim();
 const longTerm=b.longTerm===true||b.longTerm==='true'||b.longTerm==='1'||mode==='long'||mode==='长期';
 if(longTerm)return applyWindow(parseWhen(b.windowStart,'开始时间'),parseWhen(b.windowEnd,'结束时间'),true,now);
 const dayRaw=b.windowDay!=null&&String(b.windowDay).trim()!=='';
 const startClock=normalizeClock(b.windowStartTime||b.startTime||'');
 const endClock=normalizeClock(b.windowEndTime||b.endTime||'');
 const clockTouched=dayRaw||String(b.windowStartTime||b.startTime||'').trim()||String(b.windowEndTime||b.endTime||'').trim();
 if(clockTouched){
  if(!dayRaw||!startClock||!endClock)fail('请填写日期、开始时刻和结束时刻。');
  const day=dayKeyOf(b.windowDay,now);
  let start=parseWhen(day+'T'+startClock,'开始时间');
  let end=parseWhen(day+'T'+endClock,'结束时间');
  if(end<=start)end=parseWhen(addDaysKey(day,1)+'T'+endClock,'结束时间');
  if(end>now+90*86400000)fail('时段最长 90 天；更久请选长期。');
  return applyWindow(start,end,false,now);
 }
 if(b.windowHours!=null&&b.windowHours!==''){
  const hours=Number(b.windowHours);
  if(!HOUR_PRESETS.has(hours))fail('快捷时长只支持 2、4、8、24 小时。');
  return applyWindow(now,now+hours*3600000,false,now);
 }
 return applyWindow(parseWhen(b.windowStart,'开始时间'),parseWhen(b.windowEnd,'结束时间'),false,now);
}
function sniffImage(buf){
 if(!Buffer.isBuffer(buf)||buf.length<12)return null;
 if(buf[0]===0xFF&&buf[1]===0xD8&&buf[2]===0xFF)return {ext:'jpg',mime:'image/jpeg',supported:true};
 if(buf[0]===0x89&&buf[1]===0x50&&buf[2]===0x4E&&buf[3]===0x47&&buf[4]===0x0D&&buf[5]===0x0A&&buf[6]===0x1A&&buf[7]===0x0A)return {ext:'png',mime:'image/png',supported:true};
 const head=buf.slice(0,6).toString('ascii');
 if(head==='GIF87a'||head==='GIF89a')return {ext:'gif',mime:'image/gif',supported:true};
 if(buf.slice(0,4).toString('ascii')==='RIFF'&&buf.slice(8,12).toString('ascii')==='WEBP')return {ext:'webp',mime:'image/webp',supported:true};
 if(buf.length>=26&&buf[0]===0x42&&buf[1]===0x4D){
  const offset=buf.readUInt32LE(10),dib=buf.readUInt32LE(14);
  if(offset>=14&&offset<=buf.length&&IMAGE_DIB.has(dib)&&14+dib<=buf.length)return {ext:'bmp',mime:'image/bmp',supported:true};
 }
 if(buf[0]===0x00&&buf[1]===0x00&&buf[2]===0x01&&buf[3]===0x00)return {ext:'ico',mime:'image/x-icon',supported:true};
 if(buf.length>=16&&buf.slice(4,8).toString('ascii')==='ftyp'){
  const box=buf.readUInt32BE(0);
  if(box>=16){
   const end=Math.min(buf.length,box);
   for(let i=8;i+4<=end;i+=4){
    const brand=buf.slice(i,i+4).toString('ascii');
    if(brand==='avif'||brand==='avis')return {ext:'avif',mime:'image/avif',supported:true};
    if(/heic|heix|hevc|hevx|mif1|msf1/.test(brand))return {ext:'heic',mime:'image/heic',supported:false};
   }
  }
 }
 if((buf[0]===0x49&&buf[1]===0x49&&buf[2]===0x2A&&buf[3]===0x00)||(buf[0]===0x4D&&buf[1]===0x4D&&buf[2]===0x00&&buf[3]===0x2A))return {ext:'tif',mime:'image/tiff',supported:false};
 const text=buf.slice(0,1024).toString('utf8').replace(/^\uFEFF/,'').trim();
 if(/^<svg[\s>]/i.test(text)||(/^<\?xml[\s\S]*?<svg[\s>]/i.test(text)))return {ext:'svg',mime:'image/svg+xml',supported:false};
 return null;
}
function canonicalImageMime(value){
 const mime=String(value||'').split(';')[0].trim().toLowerCase();
 if(mime==='image/jpg'||mime==='image/pjpeg')return 'image/jpeg';
 if(mime==='image/x-png')return 'image/png';
 if(mime==='image/x-bmp'||mime==='image/x-ms-bmp')return 'image/bmp';
 return mime;
}
function normalizeType(value){
 const type=String(value||'').replace(/[\u0000-\u001f]/g,'').trim();
 if(!type||type.length>30)fail('请选择求助类型。');
 return type;
}
function stillOpen(listing,now){
 if(listing.status!=='active')return false;
 if(listing.resolution==='solved')return false;
 if(listing.longTerm===true)return true;
 const end=Date.parse(listing.windowEnd||listing.expiresAt||'');
 return Number.isFinite(end)&&end>now;
}
// Public, unsolved, not taken down, and past its window. Long-term rows do not expire.
function publiclyExpired(listing,now=Date.now()){
 if(!listing||listing.status!=='active')return false;
 if(listing.resolution==='solved')return false;
 if(listing.longTerm===true)return false;
 const end=Date.parse(listing.windowEnd||listing.expiresAt||'');
 return Number.isFinite(end)&&end<=now;
}
function expiredView(listing){
 const out={
  id:listing.id,type:listing.type,description:listing.description,
  display:displayTitle(listing),
  role:listing.role||stance([listing.type,listing.title,listing.description].filter(Boolean).join(' ')),
  createdAt:listing.createdAt,
  windowStart:listing.windowStart||null,windowEnd:listing.windowEnd||null,
  longTerm:false,expiresAt:listing.expiresAt||null,
  windowText:windowTextOf(listing),expired:true,resolution:'open',
  ...imagePayload(listing)
 };
 if(String(listing.title||'').trim())out.title=String(listing.title).trim();
 return out;
}

function createBoard(options={}){
 const review=options.review===true;
 const file=options.file||path.join(options.dataDir||'.','campus-board.json');
 const imageDir=path.resolve(options.imageDir||path.join(path.dirname(file),'board-images'));
 function imageFile(name){
  if(!IMAGE_NAME.test(name))return null;
  const root=path.resolve(imageDir);
  const dest=path.resolve(root,name);
  if(dest!==path.join(root,name))return null;
  return dest;
 }
 function acceptImage(raw){
  const text=String(raw||'').trim();
  if(!text)return '';
  const matched=text.match(IMAGE_PUBLIC);
  if(!matched)fail('图片无效。');
  const dest=imageFile(matched[1]);
  let st=null;try{st=fs.lstatSync(dest)}catch{st=null}
  if(!dest||!st||!st.isFile())fail('图片不存在或已失效。');
  return '/api/board/images/'+matched[1];
 }
 function collectImages(b){
  const ordered=[];
  const push=raw=>{
   const text=String(raw||'').trim();
   if(!text)return;
   const url=acceptImage(text);
   if(url&&!ordered.includes(url))ordered.push(url);
  };
  const listed=b&&Array.isArray(b.images)?b.images:[];
  for(const item of listed)push(item);
  const single=b&&(b.image||b.imageUrl)||'';
  if(!ordered.length)push(single);
  else if(String(single||'').trim()){
   const url=acceptImage(single);
   if(url&&!ordered.includes(url))ordered.unshift(url);
  }
  return ordered;
 }

 function saveImage(buf,declared){
  const body=Buffer.isBuffer(buf)?buf:Buffer.from(buf||[]);
  if(body.length>IMAGE_MAX)fail('图片请小于 4 MB。',413);
  const kind=sniffImage(body);
  if(!kind)fail('无法识别这张图片，请选择 JPEG、PNG、WebP、GIF、BMP、ICO 或 AVIF 图片。');
  if(kind.supported===false)fail('这种图片格式浏览器无法直接显示，请先转换为 JPEG 或 PNG 后再上传。');
  const declaredMime=canonicalImageMime(declared);
  if(declaredMime&&declaredMime!=='application/octet-stream'&&declaredMime!==kind.mime)fail('图片类型与内容不符。');
  const name=crypto.randomUUID()+'.'+kind.ext;
  fs.mkdirSync(imageDir,{recursive:true,mode:0o700});
  const dest=imageFile(name);
  fs.writeFileSync(dest,body,{mode:0o600});
  return {url:'/api/board/images/'+name,mime:kind.mime};
 }
 function readImage(name){
  const dest=imageFile(String(name||''));
  let st=null;try{st=dest?fs.lstatSync(dest):null}catch{st=null}
  if(!dest||!st||!st.isFile())fail('图片不存在。',404);
  const ext=path.extname(dest).slice(1);
  const mime={jpg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',bmp:'image/bmp',ico:'image/x-icon',avif:'image/avif'}[ext];
  if(!mime)fail('图片不存在。',404);
  return {mime,body:fs.readFileSync(dest)};
 }
 function unlinkImages(urls){
  const still=new Set();
  for(const listing of db.listings)for(const url of publicImages(listing))still.add(url);
  for(const url of urls){
   if(still.has(url))continue;
   const dest=imageFile(String(url||'').split('/').pop());
   if(dest){try{fs.unlinkSync(dest)}catch{}}
  }
 }
 let db=load(file);
 function save(next){atomic(file,next);db=next}
 function change(action){const next=structuredClone(db);action(next);save(next)}

 function registerStudent(b){
  const studentId=normalizeStudentId(b.studentId);
  const password=checkNewPassword(b.password);
  const displayName=cleanNickname(b.displayName);
  if(db.accounts.some(a=>a.studentId===studentId))fail('该学号已注册。',409);
  const {salt,hash}=hashPassword(password);
  const account={studentId,displayName:displayName||'',passwordSalt:salt,passwordHash:hash,role:'user',status:ACCOUNT_STATUS.ACTIVE,mustChangePwd:false,sessionVersion:crypto.randomBytes(8).toString('hex'),createdAt:new Date().toISOString()};
  change(next=>next.accounts.push(account));
  return publicAccount(account);
 }
 function registerUsername(b){
  const username=normalizeUsername(b.username);
  const password=checkNewPassword(b.password);
  const displayName=cleanNickname(b.displayName)||freshNickname();
  if(db.accounts.some(a=>a.username===username))fail('这个登录账号已经有人使用。',409);
  const studentId='u'+crypto.randomBytes(12).toString('hex');
  const {salt,hash}=hashPassword(password);
  const account={studentId,username,displayName,passwordSalt:salt,passwordHash:hash,role:'user',status:ACCOUNT_STATUS.ACTIVE,mustChangePwd:false,sessionVersion:crypto.randomBytes(8).toString('hex'),createdAt:new Date().toISOString()};
  change(next=>next.accounts.push(account));
  return publicAccount(account);
 }
 function register(b){
  if(b&&typeof b.username==='string'&&b.username.trim())return registerUsername(b);
  return registerStudent(b||{});
 }
 function loginCheck(account,password,errorMessage){
  if(!account||!verifyPassword(password,account.passwordSalt,account.passwordHash))fail(errorMessage,401);
  assertAccountUsable(account);
  return publicAccount(account);
 }
 function login(b){
  const raw=b&&typeof b.username==='string'&&b.username.trim()?b.username:b&&b.studentId;
  const text=String(raw||'').trim();
  const password=normalizePassword(b&&b.password);
  if(/^\d{8}$/.test(text)){
   const account=db.accounts.find(a=>a.studentId===text);
   return loginCheck(account,password,'学号或密码不正确。');
  }
  let username='';
  try{username=normalizeUsername(text)}catch{fail('账号或密码不正确。',401)}
  const account=db.accounts.find(a=>a.username===username);
  return loginCheck(account,password,'账号或密码不正确。');
 }
 function updateProfile(account,b){
  const full=requireAccount(account);
  const hasName=!!b&&Object.hasOwn(b,'displayName');
  const hasAvatar=!!b&&Object.hasOwn(b,'avatar');
  const displayName=hasName?(cleanNickname(b.displayName)||freshNickname()):displayNameOf(full);
  const avatar=hasAvatar?acceptImage(b.avatar):publicImage({image:full.avatar});
  change(next=>{const row=next.accounts.find(a=>a.studentId===full.studentId);if(row){row.displayName=displayName;row.avatar=avatar}});
  return publicAccount(db.accounts.find(a=>a.studentId===full.studentId));
 }
 function publicAccount(account){return {studentId:account.studentId,username:account.username||'',displayName:displayNameOf(account),role:normalizeRole(account.role),status:[ACCOUNT_STATUS.PENDING,ACCOUNT_STATUS.ACTIVE,ACCOUNT_STATUS.DISABLED].includes(account.status)?account.status:ACCOUNT_STATUS.ACTIVE,mustChangePwd:account.mustChangePwd===true,avatar:publicImage({image:account.avatar})}}
 function requireAccount(account){if(!account||!account.studentId)fail('请先登录后再操作。',401);const full=db.accounts.find(a=>a.studentId===account.studentId);if(!full)fail('账号不存在或已失效，请重新登录。',401);assertAccountUsable(full);return full}
 function listAccounts(){return db.accounts.map(a=>({...publicAccount(a),createdAt:a.createdAt||'',createdBy:a.createdBy||null}))}
 function countSuperAdmins(){return db.accounts.filter(a=>normalizeRole(a.role)==='super_admin'&&a.status!==ACCOUNT_STATUS.DISABLED).length}
 function accountVersion(account){if(!account||!account.studentId)return '';const full=db.accounts.find(a=>a.studentId===account.studentId);return full&&full.status===ACCOUNT_STATUS.ACTIVE?String(full.sessionVersion||''):''}
 function createAccountByAdmin(b={}){
  const rawStudentId=String(b.studentId||'').trim(),rawUsername=String(b.username||'').trim();
  if(!rawStudentId&&!rawUsername)fail('请填写学号或登录账号。');
  let studentId='',username='';
  if(rawStudentId){studentId=normalizeStudentId(rawStudentId);if(db.accounts.some(a=>a.studentId===studentId))fail('该学号已存在。',409)}
  if(rawUsername){username=normalizeUsername(rawUsername);if(db.accounts.some(a=>a.username===username))fail('这个登录账号已经有人使用。',409)}
  if(!studentId)studentId='u'+crypto.randomBytes(12).toString('hex');
  const initialPassword=typeof b.password==='string'&&b.password.trim()?checkNewPassword(b.password):crypto.randomBytes(9).toString('base64url').slice(0,12);
  const displayName=cleanNickname(b.displayName)||freshNickname();
  const role=roleOrFail(b.role||'user');
  const operator=b.createdBy?String(b.createdBy).slice(0,80):null;
  const {salt,hash}=hashPassword(initialPassword);
  const account={studentId,username,displayName,passwordSalt:salt,passwordHash:hash,role,status:ACCOUNT_STATUS.ACTIVE,mustChangePwd:true,sessionVersion:crypto.randomBytes(8).toString('hex'),createdBy:operator,createdAt:new Date().toISOString()};
  change(next=>next.accounts.push(account));
  return {...publicAccount(account),initialPassword};
 }
 function setAccountStatus(studentId,status){
  const id=String(studentId||'').trim(),nextStatus=Number(status);
  if(![ACCOUNT_STATUS.PENDING,ACCOUNT_STATUS.ACTIVE,ACCOUNT_STATUS.DISABLED].includes(nextStatus))fail('状态无效。');
  const full=db.accounts.find(a=>a.studentId===id);if(!full)fail('账号不存在。',404);
  if(nextStatus===ACCOUNT_STATUS.DISABLED&&normalizeRole(full.role)==='super_admin'&&countSuperAdmins()<=1)fail('至少保留一个可用的超级管理员。',409);
  change(next=>{const row=next.accounts.find(a=>a.studentId===id);if(row)row.status=nextStatus});
  return publicAccount(db.accounts.find(a=>a.studentId===id));
 }
 function resetAccountPassword(studentId,password){
  const id=String(studentId||'').trim();
  const full=db.accounts.find(a=>a.studentId===id);if(!full)fail('账号不存在。',404);
  const initialPassword=typeof password==='string'&&password.trim()?checkNewPassword(password):crypto.randomBytes(9).toString('base64url').slice(0,12);
  const {salt,hash}=hashPassword(initialPassword);
  change(next=>{const row=next.accounts.find(a=>a.studentId===id);if(row){row.passwordSalt=salt;row.passwordHash=hash;row.mustChangePwd=true;row.sessionVersion=crypto.randomBytes(8).toString('hex')}});
  return {...publicAccount(db.accounts.find(a=>a.studentId===id)),initialPassword};
 }
 function setAccountRole(studentId,role){
  const id=String(studentId||'').trim(),nextRole=roleOrFail(role);
  const full=db.accounts.find(a=>a.studentId===id);if(!full)fail('账号不存在。',404);
  if(normalizeRole(full.role)==='super_admin'&&nextRole!=='super_admin'&&countSuperAdmins()<=1)fail('至少保留一个超级管理员。',409);
  change(next=>{const row=next.accounts.find(a=>a.studentId===id);if(row)row.role=nextRole});
  return publicAccount(db.accounts.find(a=>a.studentId===id));
 }
 function changePassword(account,b={}){
  const full=requireAccount(account);
  const oldPassword=normalizePassword(b.oldPassword);
  if(!verifyPassword(oldPassword,full.passwordSalt,full.passwordHash))fail('原密码不正确。',401);
  const nextPassword=checkNewPassword(b.newPassword);
  if(nextPassword===oldPassword)fail('新密码不能与原密码相同。');
  const {salt,hash}=hashPassword(nextPassword);
  change(next=>{const row=next.accounts.find(a=>a.studentId===full.studentId);if(row){row.passwordSalt=salt;row.passwordHash=hash;row.mustChangePwd=false;row.sessionVersion=crypto.randomBytes(8).toString('hex')}});
  return publicAccount(db.accounts.find(a=>a.studentId===full.studentId));
 }

 function isActive(listing,now=Date.now()){
  if(!stillOpen(listing,now))return false;
  const start=Date.parse(listing.windowStart||listing.createdAt||0);
  return !Number.isFinite(start)||start<=now;
 }
 function helpersFor(listingId){
  const seen=new Set(),rows=[];
  for(const h of Array.isArray(db.helps)?db.helps:[]){
   if(!h||h.listingId!==listingId||!h.helperStudentId||seen.has(h.helperStudentId))continue;
   seen.add(h.helperStudentId);rows.push(h);
  }
  return rows.sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
 }
 function publicHelp(h){
  return {displayName:h.helperName||'同学',message:h.message||'',contact:h.contact||'',createdAt:h.createdAt||'',updatedAt:h.updatedAt||h.createdAt||''};
 }
 function myHelpFor(listingId,studentId){
  const hit=helpersFor(listingId).find(h=>h.helperStudentId===studentId);
  return hit?{message:hit.message||'',contact:hit.contact||'',createdAt:hit.createdAt||'',updatedAt:hit.updatedAt||hit.createdAt||''}:null;
 }
 function publicListing(listing,{includeContact=true,viewerStudentId=null}={}){
  const helpers=helpersFor(listing.id);
  const out={
   id:listing.id,type:listing.type,description:listing.description,
   display:displayTitle(listing),
   role:listing.role||stance([listing.type,listing.title,listing.description].filter(Boolean).join(' ')),
   mine:Boolean(viewerStudentId)&&listing.ownerStudentId===viewerStudentId,
   ownerName:listing.ownerName,
   createdAt:listing.createdAt,
   windowStart:listing.windowStart||null,windowEnd:listing.windowEnd||null,
   longTerm:listing.longTerm===true,expiresAt:listing.expiresAt||null,
   windowText:windowTextOf(listing),status:listing.status,
   helpCount:helpers.length,
   helpedByMe:Boolean(viewerStudentId)&&helpers.some(h=>h.helperStudentId===viewerStudentId),
   resolution:listing.resolution==='solved'?'solved':'open',
   solvedAt:listing.solvedAt||null,
   ...imagePayload(listing)
  };
  if(viewerStudentId)out.myHelp=myHelpFor(listing.id,viewerStudentId);
  if(String(listing.title||'').trim())out.title=String(listing.title).trim();
  if(includeContact)out.contact=listing.contact;
  return out;
 }
 function createListing(account,b){
  const owner=requireAccount(account);
  const type=normalizeType(b.type);
  const description=String(b.description||'').trim();
  const contact=String(b.contact||'').trim();
  if(!description||description.length>800)fail('说明为空或超过 800 字。');
  if(contact.length>80)fail('自愿公开的联系方式不超过 80 字。');
  const now=Date.now();
  const window=resolveWindow(b,now);
  const images=collectImages(b);
  const listing={
   id:crypto.randomUUID(),type,description,contact,
   role:stance(type+' '+description),
   ownerStudentId:owner.studentId,ownerName:displayNameOf(owner),status:review?'pending':'active',
   resolution:'open',
   longTerm:window.longTerm,createdAt:new Date(now).toISOString(),
   windowStart:new Date(window.start).toISOString(),
   windowEnd:window.longTerm?null:new Date(window.end).toISOString(),
   expiresAt:window.longTerm?null:new Date(window.end).toISOString(),
   image:images[0]||'',
   images
  };
  change(next=>next.listings.unshift(listing));
  return publicListing(listing,{viewerStudentId:owner.studentId});
 }
 function listActive({q='',type=''}={},viewerStudentId=null){
  const query=String(q||'').trim().toLowerCase();
  const now=Date.now();
  const kind=String(type||'').trim();
  const rows=db.listings.filter(l=>l.status==='active'&&(l.resolution==='solved'||isActive(l,now)))
   .filter(l=>!kind||kind==='全部'||l.type===kind||String(l.type).includes(kind))
   .filter(l=>!query||[l.title,l.description,l.type,l.ownerName,displayTitle(l)].some(v=>String(v||'').toLowerCase().includes(query)));
  const open=rows.filter(l=>l.resolution!=='solved'),solved=rows.filter(l=>l.resolution==='solved');
  return [...open,...solved].map(l=>publicListing(l,{viewerStudentId}));
 }
 function listExpired(){
  const now=Date.now();
  return db.listings.filter(l=>publiclyExpired(l,now))
   .sort((a,b)=>{
    const ae=Date.parse(a.windowEnd||a.expiresAt||0),be=Date.parse(b.windowEnd||b.expiresAt||0);
    return (be-ae)||String(b.createdAt||'').localeCompare(String(a.createdAt||''));
   })
   .map(expiredView);
 }
 function takeDown(account,listingId,{asAdmin=false}={}){
  const owner=asAdmin?null:requireAccount(account);
  let found=null;
  change(next=>{
   const listing=next.listings.find(l=>l.id===listingId);
   if(!listing)fail('登记不存在。',404);
   if(!asAdmin&&listing.ownerStudentId!==owner.studentId)fail('只能下架自己登记的信息。',403);
   if(listing.status==='taken_down')fail('该登记已经下架。',409);
   if(asAdmin&&listing.status!=='active')fail('管理员只能下架已生效的登记。',409);
   if(!asAdmin&&!['active','pending','rejected'].includes(listing.status))fail('该登记当前不能撤回。',409);
   listing.status='taken_down';found=listing;
  });
  return publicListing(found,{includeContact:false,viewerStudentId:owner?owner.studentId:null});
 }

 function deleteListing(account,listingId){
  const me=requireAccount(account);
  const id=String(listingId||'').trim();
  const target=db.listings.find(l=>l.id===id);
  if(!target)fail('登记不存在。',404);
  if(target.ownerStudentId!==me.studentId)fail('只能删除自己发布的信息。',403);
  const images=publicImages(target);
  change(next=>{
   next.listings=next.listings.filter(l=>l.id!==id);
   if(Array.isArray(next.helps))next.helps=next.helps.filter(h=>h.listingId!==id);
   if(Array.isArray(next.reports))next.reports=next.reports.filter(r=>r.listingId!==id);
   const prefix=id+':';
   for(const key of Object.keys(next.threads||{})){
    if(!key.startsWith(prefix))continue;
    for(const readKey of Object.keys(next.reads||{}))if(readKey.startsWith(key+'|'))delete next.reads[readKey];
    delete next.threads[key];
   }
  });
  unlinkImages(images);
  return {deleted:true,id};
 }

 function submitHelp(account,b){
  const me=requireAccount(account);
  const listingId=String(b&&b.listingId||'').trim();
  const listing=db.listings.find(l=>l.id===listingId);
  if(!listing)fail('求助不存在。',404);
  if(listing.status!=='active')fail('该求助当前不可帮助。',409);
  if(listing.resolution==='solved')fail('该求助已解决。',409);
  if(!isActive(listing))fail('该求助已过生效时段。',409);
  const message=String(b&&b.message||'').replace(/\s+/g,' ').trim();
  if(message.length<2||message.length>300)fail('帮助说明请写 2—300 字。');
  const contact=String(b&&b.contact||'').trim();
  if(contact.length>80)fail('联系方式不超过 80 字。');
  const now=new Date().toISOString();
  change(next=>{
   next.helps=Array.isArray(next.helps)?next.helps:[];
   const existing=next.helps.find(h=>h.listingId===listingId&&h.helperStudentId===me.studentId);
   if(existing){
    existing.message=message;existing.contact=contact;existing.helperName=displayNameOf(me);existing.updatedAt=now;
   }else{
    next.helps.push({id:crypto.randomUUID(),listingId,helperStudentId:me.studentId,helperName:displayNameOf(me),message,contact,createdAt:now,updatedAt:now});
   }
  });
  return {helpCount:helpersFor(listingId).length,helpedByMe:true};
 }
 function resolveListing(account,listingId){
  const me=requireAccount(account);
  const target=db.listings.find(l=>l.id===String(listingId||'').trim());
  if(!target)fail('求助不存在。',404);
  if(target.ownerStudentId!==me.studentId)fail('只能标记自己的求助。',403);
  if(target.resolution==='solved')fail('该求助已经标记为已解决。',409);
  if(target.status!=='active')fail('该求助当前不能标记已解决。',409);
  change(next=>{
   const listing=next.listings.find(l=>l.id===target.id);
   listing.resolution='solved';listing.solvedAt=new Date().toISOString();
  });
  return publicListing(db.listings.find(l=>l.id===target.id),{viewerStudentId:me.studentId});
 }

 function scoreListing(listing,question,now){
  const qText=String(question||'');
  const hayText=[listing.type,listing.title,listing.description,listing.timeNote].filter(Boolean).join(' ');
  const qTokens=[...new Set(tokens(qText))].filter(t=>!GENERIC.has(t));
  const hay=new Set(tokens(hayText).filter(t=>!GENERIC.has(t)));
  let hit=0;
  for(const t of qTokens)if(hay.has(t))hit++;
  const qGroups=groupHits(qText),lGroups=groupHits(hayText);
  const shared=qGroups.filter(i=>lGroups.includes(i));
  const tasks=ids=>ids.filter(i=>!C2C_GROUPS[i].topic);
  const qTask=tasks(qGroups),lTask=tasks(lGroups);
  if(qTask.length&&lTask.length&&!qTask.some(i=>lTask.includes(i)))return 0;
  if(!hit&&!shared.length)return 0;
  const ratio=qTokens.length?hit/qTokens.length:0;
  if(!shared.length&&hit<2&&ratio<0.12)return 0;
  const fit=timeFit(listing,question,now);
  if(!fit.ok)return 0;
  const qRole=stance(qText);
  const lRole=listing.role&&listing.role!=='either'?listing.role:stance(hayText);
  const roleBoost=qRole!=='either'&&lRole!=='either'&&qRole!==lRole?0.8:0;
  return hit+shared.length*1.4+ratio+fit.boost+roleBoost+0.2;
 }
 function matchListings(question,limit=3,now=Date.now()){
  const ranked=db.listings.filter(l=>stillOpen(l,now))
   .map(l=>({listing:l,score:scoreListing(l,question,now)}))
   .filter(x=>x.score>0)
   .sort((a,b)=>b.score-a.score||Date.parse(b.listing.createdAt)-Date.parse(a.listing.createdAt))
   .slice(0,limit);
  return ranked.map(({listing},i)=>{
   const shown=displayTitle(listing);
   const role=listing.role||stance([listing.type,listing.title,listing.description].filter(Boolean).join(' '));
   return {
    sourceType:'campus_board',
    listingId:listing.id,
    docId:'board:'+listing.id,
    title:'[同学提供] '+shown,
    rawTitle:String(listing.title||'').trim(),
    display:shown,
    source:'同学提供，非官方',
    excerpt:listing.description+(listing.contact?' 联系：'+listing.contact:''),
    description:listing.description,
    contact:listing.contact,
    ownerStudentId:listing.ownerStudentId,
    ownerName:listing.ownerName,
    type:listing.type,
    role,
    longTerm:listing.longTerm===true,
    windowStart:listing.windowStart||null,
    windowEnd:listing.windowEnd||null,
    windowText:windowTextOf(listing),
    ...imagePayload(listing),
    expiresAt:listing.expiresAt||null,
    createdAt:listing.createdAt,
    date:String(listing.createdAt||'').slice(0,10),
    citation:i+1
   };
  });
 }
 function ask(question,options={}){
  const q=String(question||'').trim();
  if(!q||q.length>500)fail('问题为空或超过 500 字。');
  const now=options.now||Date.now();
  const hits=matchListings(q,3,now);
  const offers=hits.filter(h=>!options.viewerId||h.ownerStudentId!==options.viewerId).map(h=>({
   listingId:h.listingId,type:h.type,title:h.rawTitle,display:h.display,role:h.role,
   ownerName:h.ownerName,
   excerpt:h.description,contact:h.contact,expiresAt:h.expiresAt,createdAt:h.createdAt,
   longTerm:h.longTerm,windowStart:h.windowStart,windowEnd:h.windowEnd,windowText:h.windowText,
   image:h.image||'',images:Array.isArray(h.images)?h.images:(h.image?[h.image]:[])
  }));
  return {question:q,text:answerText(offers,{selfOnly:Boolean(options.viewerId)&&hits.length>0&&offers.length===0}),offers};
 }

 function threadKey(listingId,a,b){
  const [x,y]=[a,b].sort();
  return listingId+':'+x+':'+y;
 }
 // Public thread handle: an opaque, non-reversible id. The stored key embeds both
 // account ids, so it never leaves the server.
 function publicThreadId(key){
  return crypto.createHash('sha256').update('thread:'+key).digest('hex').slice(0,24);
 }
 function threadKeyOf(threadId){
  const id=String(threadId||'').trim();
  if(!/^[a-f0-9]{24}$/.test(id))fail('会话不存在或已失效。',404);
  const key=Object.keys(db.threads).find(k=>publicThreadId(k)===id);
  if(!key)fail('会话不存在或已失效。',404);
  return key;
 }
 function threadParties(key){
  const [listingId,a,b]=String(key).split(':');
  return {listingId,a,b};
 }
 function threadView(me,listing,messages,peerName,{includeContact=true}={}){
  // Public thread payload: no student IDs and no thread key (the key embeds both
  // account ids). Each message states only whether the viewer wrote it.
  return {
   listing:publicListing(listing,{viewerStudentId:me.studentId,includeContact}),
   peer:{displayName:peerName||listing.ownerName},
   messages:messages.map(m=>({id:m.id,mine:m.from===me.studentId,text:m.text,time:m.time}))
  };
 }
 function loadChat(account,listingId){
  const me=requireAccount(account);
  const listing=db.listings.find(l=>l.id===listingId);
  if(!listing)fail('登记不存在。',404);
  if(!isActive(listing)&&listing.status!=='taken_down')fail('登记不可用。',404);
  if(listing.ownerStudentId===me.studentId)fail('不能与自己开聊。');
  return {me,listing};
 }
 // Per-thread, per-participant read marker. ISO strings compare lexicographically.
 function markRead(key,studentId){
  const messages=db.threads[key]||[];
  const last=messages.length?messages.at(-1).time:'';
  if(!last)return;
  if((db.reads[key+'|'+studentId]||'')>=last)return;
  change(next=>{next.reads[key+'|'+studentId]=last});
 }
 function readThread(account,listingId){
  const {me,listing}=loadChat(account,listingId);
  const key=threadKey(listing.id,me.studentId,listing.ownerStudentId);
  markRead(key,me.studentId);
  return threadView(me,listing,db.threads[key]||[],listing.ownerName);
 }
 function openThread(account,listingId){
  const {me,listing}=loadChat(account,listingId);
  const key=threadKey(listing.id,me.studentId,listing.ownerStudentId);
  if(!db.threads[key])change(next=>{next.threads[key]=next.threads[key]||[]});
  markRead(key,me.studentId);
  return threadView(me,listing,db.threads[key]||[],listing.ownerName);
 }
 function sendDm(account,{listingId,text}){
  const me=requireAccount(account);
  const body=String(text||'').trim();
  if(!body||body.length>500)fail('消息为空或超过 500 字。');
  const {listing}=loadChat(account,listingId);
  const key=threadKey(listing.id,me.studentId,listing.ownerStudentId);
  const message={id:crypto.randomUUID(),from:me.studentId,text:body,time:new Date().toISOString()};
  change(next=>{
   const list=next.threads[key]||[];
   list.push(message);
   next.threads[key]=list.slice(-200);
  });
  markRead(key,me.studentId);
  return {thread:openThread(account,listingId)};
 }
 function getThread(account,listingId){return readThread(account,listingId)}

 // The listing owner cannot use loadChat (it rejects talking to yourself), so the
 // owner side of a DM uses an opaque thread handle instead.
 function threadFor(account,key){
  const me=requireAccount(account);
  const {listingId,a,b}=threadParties(key);
  const listing=db.listings.find(l=>l.id===listingId);
  if(!listing)fail('会话不存在或已失效。',404);
  const isOwner=listing.ownerStudentId===me.studentId;
  const isAsker=a===me.studentId||b===me.studentId;
  if(!isOwner&&!isAsker)fail('无权查看该会话。',403);
  const otherId=isOwner?(a===me.studentId?b:a):listing.ownerStudentId;
  const other=db.accounts.find(x=>x.studentId===otherId);
  const peerName=isOwner?(other?displayNameOf(other):'同学'+String(otherId||'').slice(-4)):listing.ownerName;
  return threadView(me,listing,db.threads[key]||[],peerName,{includeContact:!isOwner});
 }
 function openHandle(account,threadId){
  const key=threadKeyOf(threadId);
  const me=requireAccount(account);
  threadFor(account,key);
  markRead(key,me.studentId);
  return threadFor(account,key);
 }
 function inbox(account){
  const me=requireAccount(account);
  const rows=[];
  for(const [key,messages] of Object.entries(db.threads)){
   if(!Array.isArray(messages)||!messages.length)continue;
   const {listingId,a,b}=threadParties(key);
   const listing=db.listings.find(l=>l.id===listingId);
   if(!listing||listing.ownerStudentId!==me.studentId)continue;
   const otherId=a===me.studentId?b:a;
   const other=db.accounts.find(x=>x.studentId===otherId);
   const last=messages.at(-1);
   const readAt=db.reads[key+'|'+me.studentId]||'';
   rows.push({
    threadId:publicThreadId(key),
    listing:{id:listing.id,display:displayTitle(listing),type:listing.type,windowText:windowTextOf(listing)},
    peer:{displayName:other?displayNameOf(other):'同学'+String(otherId||'').slice(-4)},
    last:{text:last.text,time:last.time,mine:last.from===me.studentId},
    unread:messages.filter(m=>m.from!==me.studentId&&(!readAt||m.time>readAt)).length
   });
  }
  return rows.sort((x,y)=>Date.parse(y.last.time)-Date.parse(x.last.time));
 }
 function reply(account,{threadId,text}){
  const key=threadKeyOf(threadId);
  const me=requireAccount(account);
  threadFor(account,key);
  const body=String(text||'').trim();
  if(!body||body.length>500)fail('消息为空或超过 500 字。');
  const message={id:crypto.randomUUID(),from:me.studentId,text:body,time:new Date().toISOString()};
  change(next=>{
   const list=next.threads[key]||[];
   list.push(message);
   next.threads[key]=list.slice(-200);
  });
  markRead(key,me.studentId);
  return {thread:threadFor(account,key)};
 }

 // Pre-publication review (opt-in via BOARD_REVIEW=1): a new listing stays
 // pending until an admin approves it; pending rows never reach matching.
 function myListings(account){
  const me=requireAccount(account);
  return db.listings.filter(l=>l.ownerStudentId===me.studentId)
   .sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))
   .map(l=>({...publicListing(l,{viewerStudentId:me.studentId}),reason:l.reason||'',helpers:helpersFor(l.id).map(publicHelp)}));
 }
 function pendingListings(){
  return db.listings.filter(l=>l.status==='pending')
   .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)))
   .map(l=>({id:l.id,type:l.type,description:l.description,contact:l.contact,ownerName:l.ownerName,windowText:windowTextOf(l),...imagePayload(l),createdAt:l.createdAt}));
 }
 function reviewListing(listingId,{decision,reason}={}){
  if(!['approve','reject'].includes(decision))fail('审核操作无效。');
  if(!db.listings.some(l=>l.id===listingId&&l.status==='pending'))fail('该登记已处理或不存在。',409);
  const text=String(reason||'').trim();
  if(decision==='reject'&&(text.length<2||text.length>300))fail('驳回原因请写 2—300 字。');
  change(next=>{
   const listing=next.listings.find(l=>l.id===listingId);
   if(decision==='approve'){listing.status='active';delete listing.reason;}
   else{listing.status='rejected';listing.reason=text;}
  });
  return {listing:publicListing(db.listings.find(l=>l.id===listingId))};
 }

 // Reporting is post-moderation: any signed-in student can report a listing once,
 // and an admin (demo identity) either takes the listing down or dismisses it.
 function reportListing(account,{listingId,reason}){
  const me=requireAccount(account);
  const listing=db.listings.find(l=>l.id===listingId);
  if(!listing)fail('登记不存在。',404);
  if(listing.ownerStudentId===me.studentId)fail('不能举报自己的登记。');
  if(listing.status!=='active')fail('该登记已下架，无需举报。',409);
  const text=String(reason||'').replace(/\s+/g,' ').trim();
  if(text.length<2||text.length>300)fail('举报原因请写 2—300 字。');
  if(db.reports.some(r=>r.listingId===listingId&&r.reporterStudentId===me.studentId&&r.status==='open'))fail('你已经举报过这条登记，管理员会尽快处理。',409);
  const row={id:crypto.randomUUID(),listingId,reporterStudentId:me.studentId,reason:text,status:'open',createdAt:new Date().toISOString()};
  change(next=>next.reports.push(row));
  return {id:row.id,reported:true};
 }
 function openReports(){
  return db.reports.filter(r=>r.status==='open').map(r=>{
   const listing=db.listings.find(l=>l.id===r.listingId);
   const reporter=db.accounts.find(a=>a.studentId===r.reporterStudentId);
   return {
    id:r.id,reason:r.reason,createdAt:r.createdAt,
    listing:listing?{id:listing.id,display:displayTitle(listing),type:listing.type,status:listing.status,ownerName:listing.ownerName,windowText:windowTextOf(listing),description:listing.description,...imagePayload(listing)}:null,
    reporter:{displayName:reporter?displayNameOf(reporter):'同学'}
   };
  }).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 }
 function resolveReport(reportId,{action}={}){
  const row=db.reports.find(r=>r.id===reportId&&r.status==='open');
  if(!row)fail('举报已处理或不存在。',404);
  if(!['take_down','dismiss'].includes(action))fail('处理方式无效。');
  if(action==='dismiss'){
   change(next=>{const r=next.reports.find(x=>x.id===reportId);r.status='dismissed';r.resolvedAt=new Date().toISOString()});
   return {resolved:true,action};
  }
  if(!db.listings.some(l=>l.id===row.listingId))fail('登记不存在。',404);
  change(next=>{
   const target=next.listings.find(l=>l.id===row.listingId);
   if(target&&target.status==='active')target.status='taken_down';
   for(const r of next.reports)if(r.listingId===row.listingId&&r.status==='open'){r.status='resolved';r.resolvedAt=new Date().toISOString()}
  });
  return {resolved:true,action};
 }

 return {
  TYPE_HINTS,
  register,login,updateProfile,requireAccount,publicAccount,changePassword,
  listAccounts,createAccountByAdmin,setAccountStatus,resetAccountPassword,setAccountRole,countSuperAdmins,accountVersion,
  createListing,listActive,listExpired,takeDown,deleteListing,matchListings,ask,isActive,publicListing,
  submitHelp,resolveListing,
  saveImage,readImage,imageMax:IMAGE_MAX,
  getThread,openThread,sendDm,inbox,openHandle,reply,
  myListings,pendingListings,reviewListing,reviewMode:review,
  reportListing,openReports,resolveReport,file,get db(){return db}
 };
}

module.exports={createBoard,hashPassword,verifyPassword,TYPE_HINTS,EMPTY,IMAGE_MAX,resolveWindow};
