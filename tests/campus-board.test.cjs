'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createApp}=require('../lib/backend.cjs');
const {createBoard}=require('../lib/campus-board.cjs');
const {generate}=require('../lib/provider.cjs');

function windowFields(days=7,now=Date.now()){
 return {windowStart:new Date(now-60*1000).toISOString(),windowEnd:new Date(now+days*86400000).toISOString()};
}

async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-board-test-'));
 const opts={dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json'),boardFile:path.join(dir,'data','campus-board.json')};
 const app=createApp(opts);await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;let cookie='';
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 async function request(route,body,headers={}){
  const res=await fetch(base+'/api/'+route,{method:body!==undefined?'POST':'GET',headers:{...(body!==undefined?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),Cookie:cookie,...headers},body:body!==undefined?JSON.stringify(body):undefined});
  if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
  const data=await res.json();
  return {status:res.status,...data};
 }
 async function send(route,{method='GET',body,headers={}}={}){
  const res=await fetch(base+'/api/'+route,{method,headers:{'X-Campus-Client':'1',Cookie:cookie,...headers},body});
  if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
  const type=res.headers.get('content-type')||'';
  if(type.includes('application/json')){const data=await res.json();return {status:res.status,type,...data}}
  return {status:res.status,type,body:Buffer.from(await res.arrayBuffer())};
 }
 return {request,send,app,opts,dir};
}

test('studentId register and login failures',async t=>{
 const {request}=await setup(t);
 assert.equal((await request('auth/register',{studentId:'abc',password:'secret12'})).status,400);
 assert.equal((await request('auth/register',{studentId:'2021000',password:'secret12'})).status,400);
 assert.equal((await request('auth/register',{studentId:'202100011',password:'secret12'})).status,400);
 assert.equal((await request('auth/register',{studentId:'20210001',password:'123'})).status,400);
 let r=await request('auth/register',{studentId:'20210001',password:'secret12',displayName:'甲同学'});
 assert.equal(r.status,200);assert.equal(r.account.studentId,'20210001');
 assert.equal((await request('auth/register',{studentId:'20210001',password:'secret12'})).status,409);
 await request('auth/logout',{});
 r=await request('auth/login',{studentId:'20210001',password:'wrong!!'});
 assert.equal(r.status,401);
 r=await request('auth/login',{studentId:'20210001',password:'secret12'});
 assert.equal(r.status,200);assert.equal(r.account.displayName,'甲同学');
 const made=await request('board/create',{type:'二手教材',description:'大一高数上下册，八成新',contact:'微信 demo-only',...windowFields(7)});
 assert.equal(made.status,200);
 assert.equal(made.listing.type,'二手教材');
 assert.equal(made.listing.title,undefined);
 assert.equal(made.listing.longTerm,false);
 assert.ok(made.listing.windowStart&&made.listing.windowEnd);
 assert.equal((await request('board/create',{type:'',description:'没有类型',contact:'微信 a',...windowFields(3)})).status,400);
});

test('expired listings are hidden from board list and chat retrieval',async t=>{
 const {request,opts}=await setup(t);
 await request('auth/register',{studentId:'20220001',password:'secret12',displayName:'乙'});
 const created=await request('board/create',{type:'代课',description:'周三下午高等数学代课',contact:'QQ 10001',...windowFields(3)});
 assert.equal(created.status,200);
 const id=created.listing.id;
 const board=JSON.parse(fs.readFileSync(opts.boardFile,'utf8'));
 const past=new Date(Date.now()-3600000).toISOString();
 const row=board.listings.find(l=>l.id===id);
 row.expiresAt=past;row.windowEnd=past;
 fs.writeFileSync(opts.boardFile,JSON.stringify(board,null,2));
 // reload app from disk
 const app2=createApp(opts);
 assert.deepEqual(app2.board.listActive(),[]);
 assert.deepEqual(app2.board.matchListings('有没有高数代课'),[]);
 const expired=app2.board.listExpired();
 assert.equal(expired.length,1);
 assert.equal(expired[0].id,id);
 assert.equal(expired[0].type,'代课');
 assert.equal(expired[0].description,'周三下午高等数学代课');
 assert.equal(expired[0].expired,true);
 assert.equal(Object.hasOwn(expired[0],'ownerName'),false);
 assert.equal(Object.hasOwn(expired[0],'contact'),false);
 assert.equal(Object.hasOwn(expired[0],'ownerStudentId'),false);
 assert.equal(JSON.stringify(expired).includes('乙'),false);
 assert.equal(JSON.stringify(expired).includes('QQ 10001'),false);
 await new Promise(r=>app2.server.listen(0,'127.0.0.1',r));
 t.after(()=>{app2.server.closeAllConnections();app2.server.close()});
 const res=await fetch('http://127.0.0.1:'+app2.server.address().port+'/api/board');
 const body=await res.json();
 assert.equal(res.status,200);
 assert.deepEqual(body.listings,[]);
 assert.equal(body.expired.length,1);
 assert.equal(body.expired[0].id,id);
 assert.equal(JSON.stringify(body.expired).includes('乙'),false);
 assert.equal(JSON.stringify(body.expired).includes('QQ 10001'),false);
 assert.equal(JSON.stringify(body.listings).includes('周三下午高等数学代课'),false);
});

test('expired list keeps only public unsolved listings and omits publisher details',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-board-expired-'));
 const file=path.join(dir,'board.json');
 const board=createBoard({file});
 const me=board.register({studentId:'20240011',password:'secret12',displayName:'真实同学'});
 const owner={studentId:me.studentId};
 const now=Date.now();
 const live=board.createListing(owner,{type:'快递',description:'还在生效的取件',contact:'微信 live',...windowFields(2,now)});
 const soon=board.createListing(owner,{type:'代办',description:'即将过期但还没到',contact:'微信 soon',...windowFields(1,now)});
 const solved=board.createListing(owner,{type:'闲置书',description:'已经解决的旧书',contact:'微信 solved',...windowFields(2,now)});
 board.resolveListing(owner,solved.id);
 const down=board.createListing(owner,{type:'二手物品',description:'已经下架的物品',contact:'微信 down',...windowFields(2,now)});
 board.takeDown(owner,down.id);
 const lasting=board.createListing(owner,{type:'陪诊',description:'长期有效的陪诊',contact:'微信 long',longTerm:true,windowStart:new Date(now-60000).toISOString()});
 const future=board.createListing(owner,{type:'摄影',description:'还没开始的摄影',contact:'微信 future',windowStart:new Date(now+86400000).toISOString(),windowEnd:new Date(now+2*86400000).toISOString()});
 const expired=board.createListing(owner,{type:'其他',description:'以前发布并且已经到期的求助',contact:'微信 expired-secret',...windowFields(2,now)});
 const past=new Date(now-3600000).toISOString();
 const raw=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const row of raw.listings){
  if([solved.id,down.id,expired.id].includes(row.id)){row.windowEnd=past;row.expiresAt=past}
 }
 fs.writeFileSync(file,JSON.stringify(raw));
 const again=createBoard({file});
 assert.deepEqual(again.listExpired().map(l=>l.id),[expired.id]);
 const shown=again.listExpired()[0];
 assert.equal(shown.description,'以前发布并且已经到期的求助');
 assert.equal(shown.expired,true);
 assert.equal(Object.hasOwn(shown,'ownerName'),false);
 assert.equal(Object.hasOwn(shown,'contact'),false);
 assert.equal(JSON.stringify(shown).includes('真实同学'),false);
 assert.equal(JSON.stringify(shown).includes('expired-secret'),false);
 const activeIds=again.listActive().map(l=>l.id);
 for(const id of [live.id,soon.id,solved.id,lasting.id])assert.ok(activeIds.includes(id),id);
 for(const id of [expired.id,down.id,future.id])assert.equal(activeIds.includes(id),false,id);
 assert.equal(again.matchListings('以前发布并且已经到期的求助').length,0);
 const reviewFile=path.join(dir,'review.json');
 const reviewed=createBoard({file:reviewFile,review:true});
 const reviewer=reviewed.register({studentId:'20240012',password:'secret12',displayName:'待审同学'});
 const who={studentId:reviewer.studentId};
 const pending=reviewed.createListing(who,{type:'快递',description:'还没公开的过期草稿',contact:'微信 pending',...windowFields(2,now)});
 const rejected=reviewed.createListing(who,{type:'其他',description:'被驳回后过期',contact:'微信 rejected',...windowFields(2,now)});
 reviewed.reviewListing(rejected.id,{decision:'reject',reason:'内容不合适'});
 const approved=reviewed.createListing(who,{type:'代办',description:'审核通过后才过期',contact:'微信 approved',...windowFields(2,now)});
 reviewed.reviewListing(approved.id,{decision:'approve'});
 const reviewRaw=JSON.parse(fs.readFileSync(reviewFile,'utf8'));
 for(const row of reviewRaw.listings){row.windowEnd=past;row.expiresAt=past}
 fs.writeFileSync(reviewFile,JSON.stringify(reviewRaw));
 const reviewedAgain=createBoard({file:reviewFile,review:true});
 assert.deepEqual(reviewedAgain.listExpired().map(l=>l.id),[approved.id]);
 assert.equal(reviewedAgain.listExpired().some(l=>l.id===pending.id||l.id===rejected.id),false);
 assert.equal(JSON.stringify(reviewedAgain.listExpired()).includes('待审同学'),false);
 assert.equal(JSON.stringify(reviewedAgain.listExpired()).includes('微信 approved'),false);
 fs.rmSync(dir,{recursive:true,force:true});
});

test('chat retrieval hits active campus board listings as peer sources',async t=>{
 const {request}=await setup(t);
 await request('auth/register',{studentId:'20230001',password:'secret12',displayName:'丙'});
 assert.equal((await request('board/create',{type:'二手教材',description:'出高数教材，高等数学教材转让，成色良好',contact:'微信 peer-only',...windowFields(7)})).status,200);
 await request('auth/logout',{});
 await request('auth/register',{studentId:'20230002',password:'secret12',displayName:'丁'});
 const chat=await request('chat',{agentId:'affairs',question:'有没有二手高数教材'});
 assert.equal(chat.status,200);
 assert.equal(chat.message.mode,'retrieval');
 assert.ok(chat.message.sources.some(s=>s.sourceType==='campus_board'));
 assert.match(chat.message.text,/同学提供/);
 assert.match(chat.message.text,/高数/);
 const listingId=chat.message.sources.find(s=>s.sourceType==='campus_board').listingId;
 const dm=await request('board/dm',{listingId,text:'你好，书还在吗？'});
 assert.equal(dm.status,200);
 assert.equal(dm.thread.messages.at(-1).text,'你好，书还在吗？');
 assert.ok(!JSON.stringify(dm).includes('secret12'));
});

test('board create requires student account',async t=>{
 const {request}=await setup(t);
 const r=await request('board/create',{type:'代购',description:'下午帮带一杯奶茶',contact:'手机 13800000000',...windowFields(3)});
 assert.equal(r.status,401);
});

test('board contact is optional and a filled contact is still saved',async t=>{
 const {request}=await setup(t);
 await request('auth/register',{studentId:'20261027',password:'secret12',displayName:'辛'});
 const missing=await request('board/create',{type:'代取快递',description:'南门可以代取，联系方式稍后在开聊里说',...windowFields(3)});
 assert.equal(missing.status,200);
 assert.equal(missing.listing.contact,'');
 assert.equal(missing.listing.type,'代取快递');
 const blank=await request('board/create',{type:'陪诊',description:'下午可以陪去校医院',contact:'   ',longTerm:true,windowStart:new Date(Date.now()-60*1000).toISOString()});
 assert.equal(blank.status,200);
 assert.equal(blank.listing.contact,'');
 assert.equal(blank.listing.longTerm,true);
 const filled=await request('board/create',{type:'出闲置',description:'出一台闲置显示器，九成新',contact:'微信 optional-ok',...windowFields(5)});
 assert.equal(filled.status,200);
 assert.equal(filled.listing.contact,'微信 optional-ok');
 const tooLong=await request('board/create',{type:'代购',description:'可以帮忙代购',contact:'微'.repeat(81),...windowFields(2)});
 assert.equal(tooLong.status,400);
 const app=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
 const field=app.match(/<label for="board-contact">[\s\S]*?<\/label><input id="board-contact"[^>]*>/);
 assert.ok(field);
 assert.match(field[0],/自愿公开/);
 assert.match(field[0],/可选/);
 assert.doesNotMatch(field[0],/\brequired\b/);
 assert.doesNotMatch(field[0],/class="required"/);
});

test('unit: matchListings scores topical campus intents',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-board-unit-'));
 const file=path.join(dir,'board.json');
 const board=createBoard({file});
 board.register({studentId:'20240001',password:'secret12',displayName:'戊'});
 const book=board.createListing({studentId:'20240001'},{type:'二手书',description:'线代教材出闲置',contact:'c',...windowFields(7)});
 assert.equal(book.title,undefined);
 assert.ok(board.matchListings('有没有二手线性代数').length);
 assert.deepEqual(board.matchListings('宇宙黑洞'),[]);
 const ride=board.createListing({studentId:'20240001'},{type:'搬运',description:'我可以接搬运，帮搬宿舍',contact:'c',longTerm:true,windowStart:new Date(Date.now()-60*1000).toISOString()});
 assert.equal(ride.role,'offer');
 assert.equal(ride.longTerm,true);
 assert.equal(ride.expiresAt,null);
 assert.ok(board.matchListings('谁能帮我搬宿舍').some(x=>x.listingId===ride.id));
 const escort=board.createListing({studentId:'20240001'},{type:'陪诊',description:'接一下去医院',contact:'c',...windowFields(2)});
 assert.ok(board.matchListings('有没有人接陪诊').some(x=>x.listingId===escort.id));
 assert.throws(()=>board.createListing({studentId:'20240001'},{type:'代课',description:'只写了说明但没时段',contact:'c'}),/生效时段|长期/);
 fs.rmSync(dir,{recursive:true,force:true});
});

function fixtureListing(over){
 const row={id:over.id,type:over.type||'其他',description:over.description||over.title,contact:over.contact||'微信 a',ownerStudentId:over.ownerStudentId||'20240001',ownerName:over.ownerName||'戊',status:'active',createdAt:over.createdAt,expiresAt:over.expiresAt};
 if(over.title)row.title=over.title;
 if(over.windowStart)row.windowStart=over.windowStart;
 if(over.windowEnd)row.windowEnd=over.windowEnd;
 if(over.longTerm)row.longTerm=true;
 return row;
}
test('time-aligned listings outrank vague ones and miss the window when they do not overlap',()=>{
 const now=Date.parse('2026-10-23T04:00:00.000Z');
 const day=86400000;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-board-time-'));
 const file=path.join(dir,'board.json');
 const created=new Date(now-3600000).toISOString();
 fs.writeFileSync(file,JSON.stringify({version:1,accounts:[],threads:{},listings:[
  fixtureListing({id:'afternoon',type:'其他',title:'代取快递',description:'今天下午可以去南门代取快递',createdAt:created,expiresAt:new Date(now+7*day).toISOString()}),
  fixtureListing({id:'tomorrow-am',type:'其他',title:'代取快递',description:'明天上午可以代取快递',createdAt:created,expiresAt:new Date(now+7*day).toISOString()}),
  fixtureListing({id:'anytime',type:'其他',title:'代取快递',description:'南门可以代取快递 https://example.com/pickup',createdAt:created,expiresAt:new Date(now+7*day).toISOString()}),
  fixtureListing({id:'milk',type:'代购',title:'代购奶茶',description:'可以代购奶茶',createdAt:created,expiresAt:new Date(now+3*day).toISOString()}),
  fixtureListing({id:'book-soon',type:'二手书',title:'收高数教材',description:'收高等数学教材',createdAt:created,expiresAt:new Date(now+2*3600000).toISOString()}),
  fixtureListing({id:'book-week',type:'二手书',title:'收高数教材',description:'收高等数学教材，成色不限',createdAt:created,expiresAt:new Date(now+7*day).toISOString()}),
  fixtureListing({id:'wed',type:'代课',title:'高数代课',description:'周三下午可以代高数课',createdAt:created,expiresAt:new Date(now+14*day).toISOString()}),
  fixtureListing({id:'fri-am',type:'代课',title:'高数代课',description:'周五上午可以代高数课',createdAt:created,expiresAt:new Date(now+14*day).toISOString()}),
  fixtureListing({id:'closed-window',type:'其他',title:'代取快递',description:'代取快递仍在公示期',createdAt:created,expiresAt:new Date(now+7*day).toISOString(),windowEnd:new Date(now-1000).toISOString()}),
  fixtureListing({id:'milk-long',type:'代购奶茶',description:'长期可以代购奶茶',createdAt:created,longTerm:true,windowStart:created,expiresAt:null}),
  fixtureListing({id:'alarm-pm',type:'代取快递',description:'南门可以代取快递',createdAt:created,windowStart:new Date(now+30*60*1000).toISOString(),windowEnd:new Date(now+3*3600000).toISOString(),expiresAt:new Date(now+3*3600000).toISOString()})
 ]},null,2));
 const board=createBoard({file});
 const afternoon=board.matchListings('今天下午有没有人代取快递',4,now);
 assert.equal(afternoon[0].listingId,'afternoon');
 assert.ok(afternoon.some(x=>x.listingId==='anytime'));
 assert.ok(afternoon.some(x=>x.listingId==='alarm-pm'));
 assert.ok(!afternoon.some(x=>x.listingId==='tomorrow-am'||x.listingId==='closed-window'));
 assert.ok(!board.matchListings('今天上午有没有人代取快递',8,now).some(x=>x.listingId==='alarm-pm'));
 assert.deepEqual(board.matchListings('下个月有没有代购奶茶',3,now).map(x=>x.listingId),['milk-long']);
 const tomorrowBook=board.matchListings('明天有没有人收高数教材',3,now);
 assert.deepEqual(tomorrowBook.map(x=>x.listingId),['book-week']);
 const wed=board.matchListings('周三下午有没有高数代课',3,now);
 assert.deepEqual(wed.map(x=>x.listingId),['wed']);
 const asked=board.ask('今天下午有没有人代取快递',{now});
 assert.match(asked.text,/互助通达/);
 assert.match(asked.text,/• /);
 assert.match(asked.text,/https:\/\/example\.com\/pickup/);
 assert.equal(asked.offers[0].listingId,'afternoon');
 assert.equal(asked.offers[0].title,'代取快递');
 assert.match(asked.offers[0].windowText,/–|有效至|长期/);
 assert.deepEqual(board.db.threads,{});
 fs.rmSync(dir,{recursive:true,force:true});
});

test('ask does not open a chat until the student accepts',async t=>{
 const {request,app}=await setup(t);
 await request('auth/register',{studentId:'20250001',password:'secret12',displayName:'己'});
 assert.equal((await request('board/create',{type:'代取快递',description:'南门可以代取快递',contact:'微信 noon',...windowFields(7)})).status,200);
 await request('auth/logout',{});
 // Ask about the current moment, not "今天下午": the listing is created with a
 // window that starts now, so an afternoon question would correctly stop
 // matching once the wall clock passes 18:00 (the test used to fail after dusk).
 const asked=await request('board/ask',{question:'现在有没有人代取快递'});
 assert.equal(asked.status,200);
 assert.match(asked.text,/互助通达/);
 assert.match(asked.text,/• /);
 assert.ok(asked.offers.length);
 assert.equal(asked.offers[0].title,'');
 assert.match(asked.offers[0].display,/代取快递/);
 assert.match(asked.offers[0].windowText,/–/);
 assert.deepEqual(app.board.db.threads,{});
 const id=asked.offers[0].listingId;
 assert.equal((await request('board/dm?listingId='+encodeURIComponent(id))).status,401);
 assert.deepEqual(app.board.db.threads,{});
 await request('auth/register',{studentId:'20250002',password:'secret12',displayName:'庚'});
 const peek=await request('board/dm?listingId='+encodeURIComponent(id));
 assert.equal(peek.status,200);
 assert.deepEqual(peek.messages,[]);
 assert.deepEqual(app.board.db.threads,{});
 const opened=await request('board/open',{listingId:id});
 assert.equal(opened.status,200);
 assert.equal(opened.thread.peer.displayName,'己');
 assert.deepEqual(opened.thread.messages,[]);
 assert.equal(Object.keys(app.board.db.threads).length,1);
 const declined=await request('board/ask',{question:'宇宙黑洞'});
 assert.equal(declined.offers.length,0);
 assert.equal(Object.keys(app.board.db.threads).length,1);
});

test('互助通达 replaces 校园信息 in the student UI',()=>{
 const app=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
 const backend=fs.readFileSync(path.join(__dirname,'../lib/backend.cjs'),'utf8');
 assert.match(app,/互助通达/);
 assert.doesNotMatch(app,/校园信息/);
 assert.doesNotMatch(backend,/校园信息/);
 assert.match(app,/同意开聊/);
 assert.match(app,/考虑一下/);
 assert.doesNotMatch(app,/board-ask-form|board-suggest|>问别人</);
 assert.match(app,/board-decline/);
 assert.match(app,/board-accept/);
 assert.doesNotMatch(app,/data-action="board-contact"|action==='board-contact'/);
 assert.doesNotMatch(app,/MUTUAL AID|CAMPUS AGENTS|本地资料问答|我同意将当前问题|和信息发出者聊聊|cloud-consent/);
});

test('student shell hides staff tools, consent checkbox and knowledge sidebar',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
currentProfile='student';
account=null;
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:'',search:{enabled:true,ready:true,mode:'web_first',identities:['admin','team','student']}};
state={version:2,agents:[{id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''}],docs:[{id:'d1',title:'学生证补办',status:'approved',agent:'affairs',owner:'student',source:'学生工作处',date:'2026-09-23',content:'c',chunkCount:1}],audit:[],chats:{'student:affairs':[{role:'assistant',text:'补办需要照片。\\nhttps://xgc.nytdc.edu.cn/guide',mode:'retrieval',sources:[{citation:1,title:'学生证补办',docId:'d1'},{citation:2,sourceType:'campus_board',listingId:'L1',title:'接摄影',display:'接摄影'},{citation:3,sourceType:'web',title:'扬州天气',sourceUrl:'https://www.example.com/weather',siteName:'example.com',retrievedAt:'2026-11-27T10:00:00.000Z'},{citation:4,sourceType:'map',title:'第一食堂',sourceUrl:'https://www.openstreetmap.org/way/361850972'}]}],'admin:affairs':[{role:'assistant',text:'补办需要照片。',mode:'retrieval',sources:[{citation:1,title:'学生证补办',docId:'d1'}]},{role:'assistant',text:'今天扬州晴。',mode:'web',sources:[{citation:2,sourceType:'web',title:'扬州天气',sourceUrl:'https://www.example.com/weather',siteName:'example.com',retrievedAt:'2026-11-27T10:00:00.000Z'}]},{role:'assistant',text:'本地地图快照里能找到第一食堂。',mode:'map',sources:[{citation:1,sourceType:'map',title:'第一食堂',sourceUrl:'https://www.openstreetmap.org/way/361850972'}]}]}};
location.hash='';
globalThis.__page=route().page;
globalThis.__home=shell(boardPage());
location.hash='#chat/affairs';
globalThis.__chat=shell(chat());
currentProfile='team';
location.hash='#team';
globalThis.__team=shell(team());
currentProfile='admin';
location.hash='#chat/affairs';
globalThis.__adminChat=shell(chat());
location.hash='#admin';
globalThis.__admin=shell('<div></div>');
state.boardReports=[{id:'r1',reason:'联系方式是广告',createdAt:'2026-10-27T10:00:00.000Z',listing:{id:'old',display:'代取快递',description:'南门代取快递',ownerName:'甲'},reporter:{displayName:'乙'}}];
state.boardPendingListings=[{id:'p1',type:'代取快递',description:'待审核的登记',ownerName:'甲',contact:'微信 a',windowText:'长期'}];
state.boardActiveListings=[{id:'a1',type:'陪诊',description:'已生效的陪诊登记',display:'陪诊',ownerName:'丙',contact:'微信 c',windowText:'长期',status:'active'}];
globalThis.__adminPage=admin();
globalThis.__adminTeam=team();
account={studentId:'20261024',displayName:'测'};
boardReviewMode=true;
boardListings=[];
boardMine=[{id:'old',type:'二手书',title:'旧标题仍可显示',description:'以前登记过标题',status:'active',mine:true,windowText:'长期'},{id:'pend',type:'代取快递',description:'等管理员审核的登记',status:'pending',mine:true,windowText:'长期'}];
boardInbox=[{threadId:'0123456789abcdef01234567',listing:{id:'old',type:'代取快递',display:'代取快递'},peer:{displayName:'同学甲'},last:{text:'你好，还能代取吗？',time:'2026-10-27T10:00:00.000Z',mine:false}}];
location.hash='#board';
globalThis.__board=shell(boardPage());
location.hash='#help';
globalThis.__help=shell(helpPage());
globalThis.__form=helpPage();
location.hash='#mine';
globalThis.__mine=shell(myRequestsPage());
globalThis.__myPage=myRequestsPage();
`,ctx);
 assert.equal(ctx.__page,'chat');
 const home=ctx.__home;
 assert.match(home,/互助通达/);
 assert.match(home,/助手团/);
 assert.match(home,/data-action="auth-open">登录</);
 assert.doesNotMatch(home,/8 位数字学号/);
 assert.doesNotMatch(home,/设计预览/);
 assert.doesNotMatch(home,/8—12/);
 assert.match(home,/同学们发布的求助信息/);
 assert.match(home,/td-me-menu/);
 assert.doesNotMatch(home,/model-chip|模型已连接|配置模型/);
 assert.doesNotMatch(home,/豆包已接入|豆包已连接|豆包已接上|豆包已配置/);
 assert.match(home,/class="board-page"/);
 assert.match(home,/class="panel board-list"/);
 assert.match(home,/id="board-list"/);
 assert.match(home,/>正在生效</);
 assert.match(home,/href="#help"/);
 assert.match(home,/>求助通达</);
 assert.match(home,/href="#mine"/);
 assert.match(home,/>我的求助</);
 assert.doesNotMatch(home,/class="panel board-ask"|id="board-ask-form"|>问别人</);
 assert.doesNotMatch(home,/class="panel board-register"|id="board-form"/);
 assert.doesNotMatch(home,/id="board-inbox"/);
 assert.match(home,/aria-label="主导航"/);
 assert.match(home,/href="#board"/);
 assert.match(home,/href="#chat\/affairs"/);
 assert.match(home,/<span>问 AI<\/span>/);
 // 通达AI 排在顶栏胶囊导航第一位，学生、团队与管理员共用同一导航顺序。
 assert.match(home,/aria-label="主导航"><a class="td-seg-btn[^"]*" href="#chat\/affairs"/);
 assert.match(ctx.__team,/aria-label="主导航"><a class="td-seg-btn[^"]*" href="#chat\/affairs"/);
 assert.match(ctx.__admin,/aria-label="主导航"><a class="td-seg-btn[^"]*" href="#chat\/affairs"/);
 assert.match(home,/href="#gallery"/);
 assert.match(home,/href="#upload"/);
 assert.match(home,/class="td-topbar"/);
 assert.match(home,/class="td-me-menu"/);
 assert.match(home,/class="td-me"/);
 assert.match(home,/同学互助/);
 assert.match(home,/class="td-brand-name">TDHub<\/span>/);
 assert.doesNotMatch(home,/问同学，或问通达AI。/);
 assert.match(home,/href="#home"/);
 assert.doesNotMatch(home,/sidebar is-open|menu-open/);
 assert.doesNotMatch(home,/团队工作台|审核管理|重置演示数据|本地资料问答|CAMPUS AGENTS|MUTUAL AID/);
 assert.doesNotMatch(home,/<label for="profile">演示身份<\/label>/);
 const chat=ctx.__chat;
 assert.match(chat,/class="td-shell on-ai"[\s\S]*class="td-ai-wrap in-chat"/);
 assert.match(chat,/class="chat-status">联网搜索已开启/);
 assert.doesNotMatch(chat,/class="composer-hint">直接联网搜索。/);
 assert.doesNotMatch(chat,/cloud-consent|已审核知识库|火山方舟|我同意将当前问题/);
 assert.doesNotMatch(chat,/source-btn|answer-sources|联网搜索 ↗|第一食堂 · © OpenStreetMap contributors/);
 assert.match(chat,/id="chat-form"/);
 assert.match(chat,/补办需要照片/);
 assert.doesNotMatch(chat,/https:\/\/xgc\.nytdc\.edu\.cn\/guide/);
 assert.doesNotMatch(chat,/是否开聊/);
 assert.doesNotMatch(chat,/豆包已接上|还没接上云端|份已审核资料|查看来源|Enter 发送|Shift \+ Enter|今日云端调用/);
 const team=ctx.__team;
 assert.match(team,/团队工作台/);
 assert.match(team,/校集团队/);
 assert.doesNotMatch(team,/周同学|学习互助组|校园共创组/);
 assert.doesNotMatch(team,/审核管理/);
 assert.doesNotMatch(team,/校园共创平台/);
 assert.doesNotMatch(team,/重置演示数据/);
 assert.doesNotMatch(ctx.__admin,/重置演示数据/);
 assert.match(ctx.__admin,/审核管理/);
 assert.match(ctx.__adminPage,/互助举报/);
 assert.match(ctx.__adminPage,/互助登记审核/);
 assert.match(ctx.__adminPage,/待审核的登记/);
 assert.match(ctx.__adminPage,/通过上线/);
 assert.match(ctx.__adminPage,/联系方式是广告/);
 assert.doesNotMatch(ctx.__adminTeam,/团队创作空间/);
 assert.match(ctx.__adminTeam,/当前是平台管理员身份/);
 assert.match(ctx.__adminTeam,/创建 Agent/);
 assert.match(ctx.__adminPage,/南门代取快递/);
 assert.match(ctx.__adminPage,/下架登记/);
 assert.match(ctx.__adminPage,/已生效与已解决互助登记/);
 assert.match(ctx.__adminPage,/已生效的陪诊登记/);
 assert.match(ctx.__adminPage,/data-action="board-admin-takedown" data-id="a1"/);
 assert.match(ctx.__adminPage,/主动下架/);
 assert.doesNotMatch(ctx.__adminChat,/已审核知识库|回答规则/);
 assert.match(ctx.__adminChat,/份已审核资料/);
 assert.match(ctx.__adminChat,/class="answer-mode mode-map">地图结果</);
 assert.doesNotMatch(ctx.__adminChat,/查看来源|source-btn|answer-sources|联网搜索 ↗|第一食堂 · © OpenStreetMap contributors/);
 assert.doesNotMatch(ctx.__adminChat,/未审核/);
 assert.doesNotMatch(ctx.__adminChat,/历史回答/);
 assert.match(ctx.__adminChat,/class="chat-status">联网搜索已开启/);
 assert.doesNotMatch(ctx.__adminChat,/class="composer-hint">直接联网搜索。/);
 assert.match(ctx.__adminChat,/Enter 发送/);
 assert.doesNotMatch(ctx.__adminChat,/今日云端调用|次（本机限制）/);
 assert.doesNotMatch(ctx.__adminChat,/豆包已接上|直接提问就行|<div class="banner">/);
 assert.doesNotMatch(ctx.__adminChat,/cloud-consent/);
 const board=ctx.__board;
 assert.match(board,/class="board-page"/);
 assert.match(board,/class="panel board-list"/);
 assert.match(board,/id="board-list"/);
 assert.match(board,/>正在生效</);
 assert.match(board,/href="#help"/);
 assert.match(board,/去「求助通达」发布一条/);
 const boardEmpty=board.match(/<p class="board-quiet">([\s\S]*?)<\/p>/);
 assert.ok(boardEmpty,'互助通达空状态应存在');
 assert.doesNotMatch(boardEmpty[1],/<a\b/);
 assert.doesNotMatch(board,/class="panel board-register"|id="board-form"|id="board-inbox"/);
 assert.doesNotMatch(board,/class="panel board-ask"|id="board-ask-form"|>问别人</);
 assert.match(ctx.__help,/class="td-seg-btn active" href="#help" aria-current="page"/);
 const form=ctx.__form;
 assert.match(form,/class="board-page help-page"/);
 assert.match(form,/发布求助/);
 assert.match(form,/别人发来的消息/);
 assert.match(form,/class="panel board-inbox"/);
 assert.match(form,/打开对话/);
 assert.match(form,/你好，还能代取吗/);
 assert.doesNotMatch(form,/我发布的求助/);
 assert.doesNotMatch(form,/当前开启发布前审核/);
 assert.doesNotMatch(form,/问别人|互助通达按意思/);
 assert.doesNotMatch(form,/待审核/);
 assert.match(form,/id="board-type"/);
 assert.match(form,/<select id="board-type" name="type" required>/);
 assert.match(form,/快递/);
 assert.match(form,/闲置书/);
 assert.match(form,/其他/);
 assert.doesNotMatch(form,/自己写，例如：代取快递/);
 assert.match(form,/指定时段/);
 assert.match(form,/今天/);
 assert.match(form,/明天/);
 assert.match(form,/选一天/);
 assert.match(form,/type="time"/);
 assert.match(form,/北京时间/);
 assert.match(form,/从现在起/);
 assert.match(form,/放图片/);
 assert.match(form,/证件/);
 assert.doesNotMatch(form,/datetime-local/);
 assert.match(form,/长期有效/);
 assert.match(form,/id="board-hours-note"/);
 assert.match(form,/type="button" class="active" data-action="board-hours" data-value="2"/);
 assert.match(form,/当前时段：/);
 assert.doesNotMatch(form,/旧标题仍可显示|data-action="board-takedown"/);
 assert.doesNotMatch(form,/asAdmin|board-admin-takedown/);
 assert.match(form,/class="panel board-register"/);
 assert.match(form,/href="#board"/);
 assert.doesNotMatch(form,/class="panel board-ask"|id="board-ask-form"|id="board-list"/);
 assert.doesNotMatch(form,/id="board-title"|id="board-days"/);
 const myPage=ctx.__myPage;
 assert.match(myPage,/我的求助/);
 assert.match(myPage,/我发布的求助/);
 assert.match(myPage,/待帮助/);
 assert.match(myPage,/旧标题仍可显示/);
 assert.match(myPage,/待审核/);
 assert.match(myPage,/data-action="board-takedown"/);
 assert.match(myPage,/data-action="board-detail"/);
 assert.match(myPage,/data-context="mine"/);
 assert.doesNotMatch(myPage,/data-action="board-resolve"/);
 assert.match(ctx.__mine,/class="td-seg-btn active" href="#mine" aria-current="page"/);
});

test('empty board and my-requests copy no longer links to the help page',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#mine',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
demoIdentities=false;
currentProfile='student';
account={studentId:'20261213',displayName:'同学'};
state={version:2,agents:[],docs:[],audit:[],chats:{}};
boardListings=[];
boardMine=[];
location.hash='#board';
globalThis.__board=boardPage();
location.hash='#mine';
globalThis.__mine=myRequestsPage();
`,ctx);
 const boardEmpty=ctx.__board.match(/<p class="board-quiet">([\s\S]*?)<\/p>/);
 assert.ok(boardEmpty,'互助通达空状态应存在');
 assert.match(boardEmpty[1],/去「求助通达」发布一条/);
 assert.doesNotMatch(boardEmpty[1],/<a\b/);
 const mineEmpty=ctx.__mine.match(/<p class="board-quiet">([\s\S]*?)<\/p>/);
 assert.ok(mineEmpty,'我的求助空状态应存在');
 assert.match(mineEmpty[1],/去「求助通达」发布一条/);
 assert.doesNotMatch(mineEmpty[1],/<a\b/);
 // 页面右上角仍保留前往求助通达页面的入口（顶栏「发布求助」按钮改为打开弹窗）
 assert.match(ctx.__board,/class="td-btn td-btn-ghost" href="#help">求助通达<\/a>/);
 assert.match(ctx.__mine,/class="td-btn td-btn-ghost" href="#help">求助通达<\/a>/);
});

test('one team member sees life, affairs and study without a second identity',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#team',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}},cityDiscovery:()=>''});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'只依据资料',icon:'home',color:'teal'},
 {id:'study',name:'校园学习助手',status:'published',team:'t2',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'},
 {id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''},
 {id:'freshman',name:'新生入学助手',status:'pending',team:'t1',category:'校园生活',description:'新生',rules:'只根据指南',icon:'home',color:'teal'}
],docs:[{id:'d2',title:'课程复习建议',status:'approved',agent:'study',owner:'team',source:'校集团队',date:'2026-09-23',content:'c',chunkCount:1},{id:'d3',title:'学生证补办',status:'approved',agent:'affairs',owner:'student',source:'校集团队',date:'2026-09-23',content:'c',chunkCount:1}],audit:[],chats:{}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:1,configIssue:''};
currentProfile='team';location.hash='#team';
globalThis.__team=shell(team());
location.hash='#gallery';
globalThis.__home=gallery();
location.hash='#kb';
globalThis.__upload=shell(kbPage());
location.hash='#chat/study';
globalThis.__chat=chat();
currentProfile='student';
globalThis.__lock=team();
currentProfile='admin';
globalThis.__adminSelect=profileSelect();
currentProfile='student';location.hash='#chat/affairs';
globalThis.__studentChat=shell(chat());
globalThis.__studentSelect=profileSelect();
`,ctx);
 const team=ctx.__team;
 assert.equal((team.match(/<option /g)||[]).length,3);
 assert.match(team,/校集团队 · 陈同学/);
 assert.match(team,/class="td-topbar"/);
 assert.match(team,/class="td-seg-btn active" href="#team"[^>]*aria-current="page"[\s\S]*?<span>团队工作台<\/span>/);
 assert.match(team,/打开校园生活助手/);
 assert.match(team,/打开通达AI/);
 assert.match(team,/打开校园学习助手/);
 assert.match(team,/待处理草稿 1/);
 assert.match(team,/新生入学助手/);
 assert.match(team,/图书馆几点开放/);
 assert.match(team,/校园一卡通丢了怎么办/);
 assert.match(team,/课程复习怎么安排/);
 assert.match(team,/data-page="kb"/);
 assert.match(team,/知识库审核/);
 assert.match(team,/href="#kb"/);
 assert.doesNotMatch(team,/href="#upload"/);
 assert.doesNotMatch(team,/href="#admin"/);
 assert.match(team,/class="eyebrow">一个入口</);
 assert.match(team,/生活、办事和学习都在这个工作台/);
 assert.match(team,/class="team-guide"/);
 assert.match(team,/生活、办事和学习<\/h2>/);
 assert.match(team,/同一支校集团队维护这三类助手/);
 assert.match(team,/生活 · 打开校园生活助手/);
 assert.match(team,/办事 · 打开通达AI/);
 assert.match(team,/学习 · 打开校园学习助手/);
 const lifeAt=team.indexOf('生活 · 打开校园生活助手');
 const affairsAt=team.indexOf('办事 · 打开通达AI');
 const studyAt=team.indexOf('学习 · 打开校园学习助手');
 assert.ok(lifeAt>=0&&lifeAt<affairsAt&&affairsAt<studyAt);
 assert.match(team,/生活、办事和学习助手都可以提交。/);
 assert.doesNotMatch(team,/优先交给本组|本组优先|切换组别|交给生活、办事或学习/);
 assert.doesNotMatch(team,/周同学|学习互助组|校园共创组|校园共创平台|审核管理|切换为校园共创组成员|切换为学习互助组成员|后台按当前演示身份/);
 assert.match(ctx.__home,/校集团队一个入口，负责生活、办事和学习/);
 assert.doesNotMatch(ctx.__home,/生活、办事和学习，在同一工作台/);
 assert.doesNotMatch(ctx.__home,/进入团队工作台/);
 assert.match(ctx.__upload,/知识库审核/);
 assert.match(ctx.__upload,/上传资料/);
 assert.doesNotMatch(ctx.__upload,/优先交给本组|生活、办事和学习助手都可以提交/);
 assert.doesNotMatch(ctx.__chat,/已审核知识库|回答规则|贡献资料|团队资料在本机/);
 assert.doesNotMatch(ctx.__chat,/豆包已接上|Enter 发送|知识库和检索保存在本机|<div class="banner">|今日云端调用/);
 assert.match(ctx.__lock,/切换为校集团队成员/);
 assert.equal((ctx.__lock.match(/data-action="switch"/g)||[]).length,1);
 assert.doesNotMatch(ctx.__lock,/切换为校园共创组成员|切换为学习互助组成员/);
 assert.match(ctx.__adminSelect,/校集团队 · 陈同学/);
 assert.doesNotMatch(ctx.__adminSelect,/周同学|学习互助组|校园共创/);
 assert.equal((ctx.__studentSelect.match(/<option /g)||[]).length,3);
 assert.doesNotMatch(ctx.__studentChat,/豆包已接上|豆包已接入|豆包已连接|份已审核资料|Enter 发送|已审核知识库|<div class="banner">|今日云端调用/);
 assert.doesNotMatch(ctx.__studentChat,/model-chip|模型已连接|配置模型/);
 assert.match(ctx.__studentChat,/class="td-shell on-ai"[\s\S]*class="td-ai-wrap"/);
});

test('each assistant has a dedicated chat page with isolated history, draft and error',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#chat/life',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
globalThis.__cityCalls=0;
function cityDiscovery(){globalThis.__cityCalls=(globalThis.__cityCalls||0)+1;return 'CITY_BLOCK'}
currentProfile='student';
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'只依据资料',icon:'home',color:'teal'},
 {id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''},
 {id:'study',name:'校园学习助手',status:'published',team:'t1',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'}
],docs:[
 {id:'dl',title:'生活资料',status:'approved',agent:'life',owner:'student',source:'s',date:'2026-09-23',content:'c'},
 {id:'da',title:'办事资料',status:'approved',agent:'affairs',owner:'student',source:'s',date:'2026-09-23',content:'c'},
 {id:'ds',title:'学习资料',status:'approved',agent:'study',owner:'student',source:'s',date:'2026-09-23',content:'c'}
],audit:[],chats:{
 'student:life':[{role:'assistant',text:'生活历史消息',mode:'retrieval',sources:[]}],
 'student:affairs':[{role:'assistant',text:'办事历史消息',mode:'retrieval',sources:[]}],
 'student:affairs:gallery':[{role:'assistant',text:'助手团办事独立历史',mode:'retrieval',sources:[]}],
 'student:study':[{role:'assistant',text:'学习历史消息',mode:'retrieval',sources:[]}]
}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:''};
chatDrafts={life:'生活草稿',affairs:'办事草稿','affairs:gallery':'助手团草稿'};
chatErrors={life:'生活错误',affairs:'办事错误','affairs:gallery':'助手团错误'};
location.hash='#chat/life';
globalThis.__life=chat();
globalThis.__lifeTitle=pageTitle(route());
globalThis.__lifeShell=shell(chat());
location.hash='#chat/affairs';
globalThis.__affairs=chat();
globalThis.__affairsTitle=pageTitle(route());
globalThis.__affairsShell=shell(chat());
location.hash='#chat/affairs/gallery';
globalThis.__affairsGallery=chat();
globalThis.__affairsGalleryShell=shell(chat());
globalThis.__affairsGallerySource=route().source;
location.hash='#chat/study';
globalThis.__study=chat();
globalThis.__studyTitle=pageTitle(route());
location.hash='#chat/ghost';
globalThis.__ghost=chat();
globalThis.__ghostTitle=pageTitle(route());
`,ctx);
 const life=ctx.__life,affairs=ctx.__affairs,study=ctx.__study;
 for(const html of [life,study]){
  assert.match(html,/class="btn text small chat-back" href="#gallery"/);
  assert.match(html,/返回找助手/);
 }
 assert.doesNotMatch(affairs,/chat-back|返回找助手/);
 assert.equal(ctx.__affairsGallerySource,'gallery');
 assert.match(ctx.__affairsGallery,/class="btn text small chat-back" href="#gallery"/);
 assert.match(ctx.__affairsGallery,/返回找助手/);
 assert.match(ctx.__affairsGallery,/助手团办事独立历史/);
 assert.doesNotMatch(ctx.__affairsGallery,/办事历史消息/);
 assert.match(ctx.__affairsGallery,/助手团草稿/);
 assert.doesNotMatch(ctx.__affairsGallery,/办事草稿/);
 assert.match(ctx.__affairsGallery,/助手团错误/);
 assert.doesNotMatch(ctx.__affairsGallery,/办事错误/);
 assert.doesNotMatch(affairs,/助手团办事独立历史|助手团草稿|助手团错误/);
 assert.match(ctx.__affairsGalleryShell,/class="td-me-link active" href="#gallery" aria-current="page"/);
 assert.doesNotMatch(ctx.__affairsGalleryShell,/class="td-seg-btn active" href="#chat\/affairs"/);
 assert.match(life,/生活历史消息/);
 assert.doesNotMatch(life,/办事历史消息|学习历史消息/);
 assert.match(life,/生活草稿/);
 assert.doesNotMatch(life,/办事草稿/);
 assert.match(life,/生活错误/);
 assert.doesNotMatch(life,/办事错误/);
 assert.match(life,/<h2>校园生活助手<\/h2>/);
 assert.doesNotMatch(life,/id="chat-agent"/);
 assert.doesNotMatch(life,/CITY_BLOCK|通达周边吃喝玩乐|高德地图配置|想找什么|查询中心|附近范围|id="places-form"/);
 assert.doesNotMatch(life,/洗衣/);
 assert.match(life,/图书馆几点开放/);
 assert.equal(ctx.__cityCalls,0);
 assert.match(affairs,/办事历史消息/);
 assert.doesNotMatch(affairs,/生活历史消息|学习历史消息/);
 assert.match(affairs,/办事草稿/);
 assert.doesNotMatch(affairs,/生活草稿/);
 assert.match(affairs,/办事错误/);
 assert.doesNotMatch(affairs,/生活错误/);
 assert.match(affairs,/<h2>通达AI<\/h2>/);
 assert.doesNotMatch(affairs,/id="chat-agent"/);
 assert.match(study,/学习历史消息/);
 assert.doesNotMatch(study,/生活历史消息|办事历史消息/);
 assert.match(study,/平均学分绩点怎么算/);
 assert.doesNotMatch(study,/id="chat-agent"/);
 assert.equal(ctx.__lifeTitle,'校园生活助手');
 assert.equal(ctx.__affairsTitle,'通达AI');
 assert.equal(ctx.__studyTitle,'校园学习助手');
 assert.equal(ctx.__ghostTitle,'校园助手');
 assert.match(ctx.__ghost,/助手暂不可用/);
 const chatMeta=html=>{const m=html.match(/<div class="td-chat-meta">([\s\S]*?)<\/div>/);return m?m[1]:''};
 assert.match(chatMeta(ctx.__lifeShell),/<h2>校园生活助手<\/h2>/);
 assert.match(chatMeta(ctx.__affairsShell),/<h2>通达AI<\/h2>/);
 assert.match(ctx.__lifeShell,/class="td-me-link active" href="#gallery" aria-current="page"/);
 assert.doesNotMatch(ctx.__lifeShell,/class="td-seg-btn active" href="#chat\/affairs"/);
 assert.match(ctx.__affairsShell,/class="td-seg-btn active" href="#chat\/affairs" aria-current="page"/);
});


test('gallery scope keeps a separate affairs conversation from the sidebar entry',async t=>{
 const {request}=await setup(t);
 assert.equal((await request('chat',{agentId:'affairs',question:'学生证怎么补办？',cloudConsent:true})).status,200);
 assert.equal((await request('chat',{agentId:'affairs',question:'成绩单去哪里打印？',cloudConsent:true,scope:'gallery'})).status,200);
 const state=(await request('state')).state.chats;
 assert.ok(Array.isArray(state['student:affairs']));
 assert.ok(Array.isArray(state['student:affairs:gallery']));
 const base=JSON.stringify(state['student:affairs']);
 const gallery=JSON.stringify(state['student:affairs:gallery']);
 assert.match(base,/学生证怎么补办/);
 assert.doesNotMatch(base,/成绩单去哪里打印/);
 assert.match(gallery,/成绩单去哪里打印/);
 assert.doesNotMatch(gallery,/学生证怎么补办/);
});

test('helpers submit help, owners see count and details, and solving keeps a solved card at the end',async t=>{
 const {request,app}=await setup(t);
 await request('auth/register',{studentId:'20261201',password:'secret12',displayName:'求助者'});
 const made=await request('board/create',{type:'代取快递',description:'南门快递需要帮忙取',contact:'微信 owner',...windowFields(7)});
 assert.equal(made.status,200);
 const id=made.listing.id;
 await request('auth/logout',{});
 assert.equal((await request('board/help',{listingId:id,message:'我下午可以帮你',contact:'微信 helper'})).status,401);
 await request('auth/register',{studentId:'20261202',password:'secret12',displayName:'帮助者'});
 const helped=await request('board/help',{listingId:id,message:'我下午可以帮你',contact:'微信 helper'});
 assert.equal(helped.status,200);
 assert.equal(helped.helpCount,1);
 assert.equal(helped.helpedByMe,true);
 const list=await request('board');
 const row=list.listings.find(l=>l.id===id);
 assert.equal(row.helpCount,1);
 assert.equal(row.helpedByMe,true);
 assert.equal(row.resolution,'open');
 assert.equal(row.myHelp.message,'我下午可以帮你');
 assert.equal(row.myHelp.contact,'微信 helper');
 assert.equal('helpers' in row,false);
 assert.doesNotMatch(JSON.stringify(list.listings),/20261202/);
 const again=await request('board/help',{listingId:id,message:'我三点后可以帮你',contact:'微信 helper-2'});
 assert.equal(again.helpCount,1);
 await request('auth/logout',{});
 await request('auth/login',{studentId:'20261201',password:'secret12'});
 const owner=await request('board');
 const mine=owner.mine.find(l=>l.id===id);
 assert.equal(mine.helpCount,1);
 assert.equal(mine.helpers.length,1);
 assert.equal(mine.helpers[0].displayName,'帮助者');
 assert.equal(mine.helpers[0].message,'我三点后可以帮你');
 assert.equal(mine.helpers[0].contact,'微信 helper-2');
 assert.doesNotMatch(JSON.stringify(mine),/20261202/);
 const resolved=await request('board/resolve',{id});
 assert.equal(resolved.status,200);
 assert.equal(resolved.listing.resolution,'solved');
 const after=await request('board');
 assert.equal(after.listings.some(l=>l.id===id),true);
 assert.equal(after.listings.find(l=>l.id===id).resolution,'solved');
 assert.equal(after.listings.at(-1).id,id);
 assert.equal(after.mine.find(l=>l.id===id).resolution,'solved');
 assert.equal(after.mine.find(l=>l.id===id).helpCount,1);
 assert.deepEqual(app.board.matchListings('南门快递'),[]);
 await request('auth/logout',{});
 await request('auth/login',{studentId:'20261202',password:'secret12'});
 assert.equal((await request('board/help',{listingId:id,message:'再帮你一次'})).status,409);
});

test('publisher can submit help from the board detail',async t=>{
 const {request}=await setup(t);
 await request('auth/register',{studentId:'20261203',password:'secret12',displayName:'自助手'});
 const made=await request('board/create',{type:'代取快递',description:'自己补充帮助信息',contact:'微信 self',...windowFields(7)});
 assert.equal(made.status,200);
 const helped=await request('board/help',{listingId:made.listing.id,message:'我先自己补充一下',contact:'微信 self'});
 assert.equal(helped.status,200);
 assert.equal(helped.helpCount,1);
 const board=await request('board');
 const row=board.listings.find(l=>l.id===made.listing.id);
 assert.equal(row.helpCount,1);
 assert.equal(row.helpedByMe,true);
 assert.equal(row.myHelp.message,'我先自己补充一下');
 const mine=board.mine.find(l=>l.id===made.listing.id);
 assert.equal(mine.helpers.length,1);
 assert.equal(mine.helpers[0].displayName,'自助手');
});

test('owners can permanently delete their own listing with related records',async t=>{
 const {request,app}=await setup(t);
 await request('auth/register',{studentId:'20261204',password:'secret12',displayName:'删除者'});
 const made=await request('board/create',{type:'代取快递',description:'准备删除的求助',contact:'微信 owner',...windowFields(7)});
 assert.equal(made.status,200);
 const id=made.listing.id;
 await request('auth/logout',{});
 await request('auth/register',{studentId:'20261205',password:'secret12',displayName:'帮助者'});
 assert.equal((await request('board/help',{listingId:id,message:'我来帮你'})).status,200);
 assert.equal((await request('board/dm',{listingId:id,text:'你好，我来帮你'})).status,200);
 assert.equal((await request('board/report',{listingId:id,reason:'测试举报'})).status,200);
 assert.equal((await request('board/delete',{id})).status,403);
 await request('auth/logout',{});
 assert.equal((await request('board/delete',{id})).status,401);
 await request('auth/login',{studentId:'20261204',password:'secret12'});
 const deleted=await request('board/delete',{id});
 assert.equal(deleted.status,200);
 assert.equal(deleted.deleted,true);
 const after=await request('board');
 assert.equal(after.listings.some(l=>l.id===id),false);
 assert.equal(after.mine.some(l=>l.id===id),false);
 assert.equal(app.board.db.listings.some(l=>l.id===id),false);
 assert.equal((app.board.db.helps||[]).some(h=>h.listingId===id),false);
 assert.equal((app.board.db.reports||[]).some(r=>r.listingId===id),false);
 assert.equal(Object.keys(app.board.db.threads||{}).some(k=>k.startsWith(id+':')),false);
 assert.equal(Object.keys(app.board.db.reads||{}).some(k=>k.startsWith(id+':')),false);
});

test('student board feed and help page are split in public mode',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../dist/styles.css'),'utf8');
 assert.match(css,/\.board-page\{[^}]*flex-direction:column/);
 assert.match(css,/\.help-page \.board-register\.panel\{[^}]*background:var\(--fin-card\)/);
 // 侧栏改为独立白色面板后，每个导航项有自己的强调色，选中态用同色浅底。
 assert.match(css,/\.sidebar \.nav-link\.active\{[^}]*background:var\(--nav-tint,var\(--fin-brand-50\)\)/);
 assert.match(css,/\.sidebar \.nav-link\.active \.icon\{[^}]*color:var\(--nav-accent,var\(--fin-brand-500\)\)/);
 assert.doesNotMatch(css,/\.board-split|\.board-ask/);
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#board',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
demoIdentities=false;
currentProfile='student';
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:''};
state={version:2,agents:[],docs:[],audit:[],chats:{}};
location.hash='#board';
globalThis.__public=shell(boardPage());
location.hash='#help';
globalThis.__helpPage=shell(helpPage());
globalThis.__select=profileSelect();
currentProfile='admin';
globalThis.__lock=guard('admin');
`,ctx);
 const html=ctx.__public;
 assert.match(html,/class="board-page"/);
 assert.match(html,/class="panel board-list"/);
 assert.match(html,/href="#help"/);
 assert.match(html,/>求助通达</);
 assert.doesNotMatch(html,/class="panel board-ask"|id="board-ask-form"|>问别人</);
 assert.doesNotMatch(html,/class="panel board-register"|id="board-form"/);
 assert.match(html,/data-action="auth-open">登录</);
 assert.doesNotMatch(html,/8 位数字学号/);
 assert.doesNotMatch(html,/model-chip|role="status"|模型已连接|配置模型/);
 assert.doesNotMatch(html,/豆包已接入|豆包已连接|豆包已接上|豆包已配置/);
 assert.doesNotMatch(html,/演示身份|id="profile"|data-action="switch"|普通学生|校集团队|平台管理员|切换管理员/);
 const help=ctx.__helpPage;
 assert.match(help,/class="board-page help-page"/);
 assert.match(help,/登录后登记求助/);
 assert.match(help,/data-action="auth-open">去登录</);
 assert.match(help,/href="#board"/);
 assert.match(help,/class="td-seg-btn active" href="#help" aria-current="page"/);
 assert.doesNotMatch(help,/id="board-form"|id="board-ask-form"|id="board-list"/);
 assert.doesNotMatch(help,/演示身份|id="profile"|data-action="switch"|普通学生|校集团队|平台管理员|切换管理员/);
 assert.equal(ctx.__select,'');
 assert.doesNotMatch(ctx.__lock,/data-action="switch"|切换为管理员/);
 assert.match(ctx.__lock,/公开访问不提供演示身份/);
 assert.match(html,/class="td-shell"/);
 assert.match(html,/class="td-topbar"/);
 assert.match(html,/aria-label="主导航"/);
});

test('sidebar keeps the same divider spacing for every nav item',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../dist/styles.css'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
 // 学生侧栏与校集团队一致：所有导航项共用 4px 间距，不再给「助手团」加分区上边距。
 assert.match(css,/\.shell>\.sidebar \.nav\{[^}]*gap:4px/);
 assert.match(css,/\.sidebar \.nav-link \+ \.nav-link:before\{[^}]*top:-2\.5px/);
 assert.doesNotMatch(css,/nav-section/);
 assert.doesNotMatch(app,/nav-section/);
});

test('求助通达 and 我的求助 are moved from avatar menu into topbar nav',()=>{
 const app=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#board',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(app+`
demoIdentities=false;
currentProfile='student';
account={studentId:'20261213',displayName:'同学'};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:''};
state={version:2,agents:[],docs:[],audit:[],chats:{}};
location.hash='#board';
globalThis.__student=shell(boardPage());
location.hash='#help';
globalThis.__help=shell(helpPage());
location.hash='#mine';
globalThis.__mine=shell(myRequestsPage());
currentProfile='admin';
account=null;
location.hash='#board';
globalThis.__admin=shell(boardPage());
`,ctx);
 const navOf=html=>(html.match(/<nav class="td-seg[\s\S]*?<\/nav>/)||[''])[0];
 const panelOf=html=>(html.match(/<div class="td-me-panel">[\s\S]*?<\/details>/)||[''])[0];
 const studentNav=navOf(ctx.__student);
 const labels=['问 AI','互助通达','求助通达','我的求助','资料贡献'];
 const pos=labels.map(t=>studentNav.indexOf('<span>'+t+'</span>'));
 assert.ok(pos.every((i,k)=>i>=0&&(k===0||i>pos[k-1])),'学生顶栏顺序应为 问 AI / 互助通达 / 求助通达 / 我的求助 / 资料贡献');
 assert.match(studentNav,/href="#help"[^>]*>[\s\S]*?<span>求助通达<\/span><\/a>/);
 assert.match(studentNav,/href="#mine"[^>]*>[\s\S]*?<span>我的求助<\/span><\/a>/);
 assert.match(ctx.__student,/class="td-seg-btn active" href="#board" aria-current="page"/);
 assert.doesNotMatch(ctx.__student,/class="td-seg-btn active" href="#(?:help|mine)"/);
 // 进入求助通达 / 我的求助时只高亮顶栏对应项，不再错误高亮互助通达
 assert.match(ctx.__help,/class="td-seg-btn active" href="#help" aria-current="page"/);
 assert.doesNotMatch(ctx.__help,/class="td-seg-btn active" href="#board"/);
 assert.match(ctx.__mine,/class="td-seg-btn active" href="#mine" aria-current="page"/);
 assert.doesNotMatch(ctx.__mine,/class="td-seg-btn active" href="#board"/);
 // 头像菜单只保留「全部助手团」，不再包含求助通达 / 我的求助
 for(const menu of [panelOf(ctx.__student),panelOf(ctx.__admin)]){
  assert.ok(menu.includes('td-me-panel'));
  assert.match(menu,/href="#gallery"/);
  assert.match(menu,/<span>全部助手团<\/span>/);
  assert.doesNotMatch(menu,/href="#help"/);
  assert.doesNotMatch(menu,/href="#mine"/);
 }
 // 管理员（审核员）顶栏同样包含求助通达与我的求助，并保留角色导航
 const adminNav=navOf(ctx.__admin);
 assert.match(adminNav,/href="#help"[^>]*>[\s\S]*?<span>求助通达<\/span><\/a>/);
 assert.match(adminNav,/href="#mine"[^>]*>[\s\S]*?<span>我的求助<\/span><\/a>/);
 assert.match(adminNav,/href="#team"[\s\S]*?<span>团队工作台<\/span>/);
 assert.match(adminNav,/href="#admin"[\s\S]*?<span>审核管理<\/span>/);
});

test('board, help and mine routes are wired for the split pages',()=>{
 const app=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
 assert.match(app,/help:'求助通达'/);
 assert.match(app,/mine:'我的求助'/);
 assert.match(app,/help:helpPage/);
 assert.match(app,/mine:myRequestsPage/);
 assert.match(app,/const onBoard=r\.page==='board',onHelp=r\.page==='help',onMine=r\.page==='mine';/);
 assert.match(app,/pages\[pageNow\]\(\)/);
 assert.match(app,/!\['board','help','mine'\]\.includes\(route\(\)\.page\)/);
 assert.match(app,/page==='board'\|\|page==='help'\|\|page==='mine'\)boardNeedsRefresh=true/);
 assert.match(app,/if\(page&&\['home','gallery','board','help','mine','chat','upload','team','kb','admin'\]\.includes\(page\)\)/);
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#help',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(app.replace('\nboot();\n','\n/* boot skipped */\n')+`
currentProfile='student';
globalThis.__page=route().page;
globalThis.__title=titles.help;
location.hash='#mine';
globalThis.__minePage=route().page;
globalThis.__mineTitle=titles.mine;
`,ctx);
 assert.equal(ctx.__page,'help');
 assert.equal(ctx.__title,'求助通达');
 assert.equal(ctx.__minePage,'mine');
 assert.equal(ctx.__mineTitle,'我的求助');
});

test('open C2C prompt is attached for doubao, qwen and deepseek when the board is in play',async()=>{
 const backend=fs.readFileSync(path.join(__dirname,'../lib/backend.cjs'),'utf8');
 const note=(backend.match(/const BOARD_ASK_NOTE='([^']+)'/)||[])[1];
 assert.match(note,/帮助方/);
 assert.match(note,/长期/);
 assert.match(note,/不限于代购/);
 assert.doesNotMatch(note,/请选择有效类型/);
 const source={citation:1,sourceType:'campus_board',title:'[同学提供] 代取',source:'同学提供，非官方',excerpt:'接代取快递',type:'代取',role:'offer',longTerm:true,windowText:'长期',windowStart:'2026-10-24T04:00:00.000Z',windowEnd:null};
 for(const provider of ['doubao','qwen','deepseek']){
  let sent;
  await generate({provider,model:'test-model',apiKey:'test'},{name:'校园生活助手',rules:'依据资料'},'谁能接代取',[source],async(_url,init)=>{
   sent=JSON.parse(init.body);
   return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({answer:'可以看看这条同学登记。[1]',citations:[1]})}}]}),{status:200});
  },note);
  assert.match(sent.messages[0].content,/帮助方/);
  assert.match(sent.messages[0].content,/长期/);
  const user=JSON.parse(sent.messages[1].content);
  assert.equal(user.sources[0].kind,'campus_board');
  assert.equal(user.sources[0].role,'offer');
  assert.equal(user.sources[0].longTerm,true);
  assert.equal(user.sources[0].windowText,'长期');
 }
});

test('public board payloads never expose student IDs or thread keys',async t=>{
 const {request}=await setup(t);
 await request('auth/register',{studentId:'20250011',password:'secret12',displayName:'甲'});
 const created=await request('board/create',{type:'代取快递',description:'现在可以代取快递',contact:'微信 a',...windowFields(7)});
 assert.equal(created.status,200);
 assert.equal(created.listing.mine,true);
 assert.equal('ownerStudentId' in created.listing,false);
 const id=created.listing.id;
 await request('auth/logout',{});
 const list=await request('board');
 const row=list.listings.find(l=>l.id===id);
 assert.ok(row);
 assert.equal(row.mine,false);
 assert.equal('ownerStudentId' in row,false);
 assert.doesNotMatch(JSON.stringify(list.listings),/20250011/);
 const asked=await request('board/ask',{question:'现在有没有人代取快递'});
 assert.ok(asked.offers.length);
 assert.equal('ownerStudentId' in asked.offers[0],false);
 assert.doesNotMatch(JSON.stringify(asked.offers),/20250011/);
 await request('auth/register',{studentId:'20250012',password:'secret12',displayName:'乙'});
 const opened=await request('board/open',{listingId:id});
 assert.equal(opened.status,200);
 assert.equal(opened.thread.peer.displayName,'甲');
 assert.equal('studentId' in opened.thread.peer,false);
 assert.equal('key' in opened.thread,false);
 assert.doesNotMatch(JSON.stringify(opened.thread),/20250011/);
 const sent=await request('board/dm',{listingId:id,text:'你好'});
 assert.equal(sent.status,200);
 const last=sent.thread.messages.at(-1);
 assert.equal(last.text,'你好');
 assert.equal(last.mine,true);
 assert.equal('from' in last,false);
 assert.doesNotMatch(JSON.stringify(sent.thread),/20250011/);
});

test('listing owner receives DM threads and can reply without seeing student IDs',async t=>{
 const {request}=await setup(t);
 await request('auth/register',{studentId:'20250021',password:'secret12',displayName:'东'});
 const created=await request('board/create',{type:'代取快递',description:'现在可以代取快递',contact:'微信 dong',...windowFields(7)});
 assert.equal(created.status,200);
 const id=created.listing.id;
 await request('auth/logout',{});
 await request('auth/register',{studentId:'20250022',password:'secret12',displayName:'西'});
 assert.equal((await request('board/open',{listingId:id})).status,200);
 assert.equal((await request('board/dm',{listingId:id,text:'你好，还能代取吗？'})).status,200);

 await request('auth/login',{studentId:'20250021',password:'secret12'});
 const board=await request('board');
 assert.equal(board.inbox.length,1);
 assert.equal(board.inbox[0].peer.displayName,'西');
 assert.equal(board.inbox[0].last.text,'你好，还能代取吗？');
 assert.equal(board.inbox[0].last.mine,false);
 assert.equal(JSON.stringify(board.inbox).includes('20250021'),false);
 assert.equal(JSON.stringify(board.inbox).includes('20250022'),false);
 const threadId=board.inbox[0].threadId;
 const view=await request('board/thread?threadId='+encodeURIComponent(threadId));
 assert.equal(view.status,200);
 assert.equal(view.thread.peer.displayName,'西');
 assert.equal(view.thread.messages.at(-1).mine,false);
 assert.equal(JSON.stringify(view.thread).includes('20250022'),false);
 assert.equal((await request('board/reply',{threadId,text:'可以的，六点前'})).status,200);
 const after=await request('board/thread?threadId='+encodeURIComponent(threadId));
 assert.equal(after.thread.messages.at(-1).text,'可以的，六点前');
 assert.equal(after.thread.messages.at(-1).mine,true);

 await request('auth/login',{studentId:'20250022',password:'secret12'});
 const askerView=await request('board/dm?listingId='+encodeURIComponent(id));
 assert.equal(askerView.messages.at(-1).text,'可以的，六点前');
 assert.equal(askerView.messages.at(-1).mine,false);

 await request('auth/register',{studentId:'20250023',password:'secret12',displayName:'南'});
 assert.equal((await request('board/thread?threadId='+encodeURIComponent(threadId))).status,403);
});

test('chat footer omits the daily cloud quota line for every agent and profile',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#chat/life',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'只依据资料',icon:'home',color:'teal'},
 {id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''},
 {id:'study',name:'校园学习助手',status:'published',team:'t1',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'}
],docs:[],audit:[],chats:{}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:80,usedToday:3,configIssue:''};
globalThis.__pages={};
for (const profile of ['student','team','admin']) {
 currentProfile=profile;
 for (const id of ['life','affairs','study']) {
  location.hash='#chat/'+id;
  globalThis.__pages[profile+':'+id]=shell(chat());
 }
}
`,ctx);
 for (const profile of ['student','team','admin']) {
  for (const id of ['life','affairs','study']) {
   const html=ctx.__pages[profile+':'+id];
   assert.equal(typeof html,'string',profile+' '+id);
   assert.doesNotMatch(html,/今日云端调用/);
   assert.doesNotMatch(html,/次（本机限制）/);
   assert.doesNotMatch(html,/3\s*\/\s*80/);
   if (profile==='admin') assert.match(html,/Enter 发送，Shift \+ Enter 换行/);
   else assert.doesNotMatch(html,/Enter 发送/);
  }
 }
});

test('affairs chat uses the airy layout and renders markdown bold in answers',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#chat/affairs',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
currentProfile='student';
state={version:2,agents:[
 {id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'补办证件、办事材料',rules:'只依据资料',icon:'brief',color:''},
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'只依据资料',icon:'home',color:'teal'}
],docs:[{id:'d1',title:'学生证补办',status:'approved',agent:'affairs',owner:'student',source:'学生工作处',date:'2026-09-23',content:'c',chunkCount:1}],audit:[],chats:{
 'student:affairs':[
  {role:'user',text:'校园一卡通丢了怎么办？'},
  {role:'assistant',text:'补办需要照片。\\nhttps://xgc.nytdc.edu.cn/guide',mode:'web_retrieval',sources:[
   {citation:1,sourceType:'web',title:'扬州天气',sourceUrl:'https://www.example.com/weather',siteName:'example.com',sourceTier:'official',sourceLabel:'学校官网',retrievedAt:'2026-11-27T10:00:00.000Z'},
   {citation:2,sourceType:'map',title:'第一食堂',sourceUrl:'https://www.openstreetmap.org/way/361850972'},
   {citation:3,title:'学生证补办',docId:'d1'}
  ]}
 ],
 'student:affairs:gallery':[]
}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:'',search:{enabled:true,ready:true,mode:'web_first',identities:['admin','team','student']}};
location.hash='#chat/affairs';
globalThis.__thread=shell(chat());
location.hash='#chat/affairs/gallery';
globalThis.__empty=shell(chat());
pendingChat={aid:'affairs',scope:'gallery',question:'今天扬州天气怎么样？'};
globalThis.__pending=chat();
pendingChat=null;
chatErrors={'affairs:gallery':'模型请求失败'};
chatDrafts={'affairs:gallery':'今天扬州天气怎么样？'};
globalThis.__error=chat();
chatErrors={};chatDrafts={};
currentProfile='admin';
location.hash='#chat/affairs';
globalThis.__admin=chat();
currentProfile='student';
location.hash='#chat/life';
globalThis.__lifeShell=shell(chat());
globalThis.__fmt=formatBubble;
globalThis.__displayAnswer=displayAnswer;
`,ctx);
 const thread=ctx.__thread,empty=ctx.__empty;
 // 侧栏进入、已有对话：顶栏整页布局，状态栏 + 对话区 + 圆角输入框。
 assert.match(thread,/class="td-shell on-ai"/);
 assert.match(thread,/class="td-main td-main-ai" id="main-content"/);
 assert.match(thread,/class="td-ai-wrap in-chat"/);
 assert.match(thread,/<h2>通达AI<\/h2>/);
 assert.match(thread,/class="chat-status">联网搜索已开启/);
 assert.doesNotMatch(thread,/chat-back|返回找助手/);
 assert.match(thread,/id="messages" role="log" aria-label="对话记录" data-scope="student:affairs"/);
 assert.match(thread,/class="td-msg user"><div class="td-bubble">校园一卡通丢了怎么办？<\/div>/);
 assert.match(thread,/class="td-msg bot"/);
 assert.match(thread,/class="answer-mode mode-web_retrieval">联网搜索</);
 assert.doesNotMatch(thread,/class="answer-sources"/);
 assert.doesNotMatch(thread,/· 联网搜索 ↗<\/a>/);
 assert.doesNotMatch(thread,/class="source-btn web-source tier-official"/);
 assert.doesNotMatch(thread,/<span class="source-tier tier-official">学校官网<\/span>/);
 assert.doesNotMatch(thread,/第一食堂 · © OpenStreetMap contributors/);
 assert.doesNotMatch(thread,/查看来源|份已审核资料|chat-welcome|chat-box|Enter 发送/);
 // 聊天回答无论来源类型都不展示链接、引用编号和来源卡片。
 assert.doesNotMatch(thread,/xgc\.nytdc\.edu\.cn\/guide/);
 assert.doesNotMatch(thread,/\[1\]/);
 // 提问后输入框上方不再出现推荐提示框（对齐千问 / 豆包，推荐只在欢迎页出现）。
 assert.doesNotMatch(thread,/chat-followups|data-action="suggest"/);
 assert.match(thread,/id="chat-form"><div class="td-composer"><textarea name="question"[^>]*maxlength="500"><\/textarea>/);
 assert.doesNotMatch(thread,/class="composer-hint">直接联网搜索。/);
 assert.match(thread,/class="td-composer-hint">[^<]*<\/span><button class="td-send" type="submit" aria-label="发送"/);
 assert.match(thread,/回答仅供参考，重要事项请以学校最新通知为准；追问会结合当前对话理解。<\/p>/);
 // 助手团进入、没有对话：居中欢迎语 + 为你推荐 + 返回找助手。
 assert.match(empty,/class="td-ai-hero chat-welcome"/);
 assert.match(empty,/<h1 class="chat-greeting">你好，有什么可以帮你？<\/h1><p class="chat-sub">补办证件、办事材料<\/p>/);
 assert.match(empty,/为你推荐/);
 assert.match(empty,/data-action="suggest" data-value="学生证补办"/);
 assert.match(empty,/data-action="suggest" data-value="校园一卡通丢了怎么办？"/);
 assert.match(empty,/class="btn text small chat-back" href="#gallery"/);
 assert.doesNotMatch(empty,/id="messages"|chat-followups/);
 // 等待回答：用户气泡 + 联网检索提示。
 assert.match(ctx.__pending,/class="td-msg user"><div class="td-bubble">今天扬州天气怎么样？<\/div>/);
 assert.match(ctx.__pending,/typing-dots[^<]*(?:<i><\/i>){3}<\/span>正在查本地资料…/);
 assert.doesNotMatch(ctx.__pending,/chat-welcome/);
 // 回答失败：欢迎页 + 错误提示 + 问题回填输入框。
 assert.match(ctx.__error,/chat-welcome/);
 assert.match(ctx.__error,/role="alert">模型请求失败（没有生成成功回答，可重试）</);
 assert.match(ctx.__error,/<textarea[^>]*>今天扬州天气怎么样？<\/textarea>/);
 // 管理员保留资料数和回车提示，不再显示模型状态横幅。
 assert.match(ctx.__admin,/份已审核资料/);
 assert.doesNotMatch(ctx.__admin,/class="banner"|豆包已接上|直接提问就行/);
 assert.match(ctx.__admin,/Enter 发送，Shift \+ Enter 换行/);
 // 其他助手同样使用通达AI式聊天页。
 assert.match(ctx.__lifeShell,/class="td-shell on-ai"/);
 assert.match(ctx.__lifeShell,/class="td-ai-wrap"/);
 assert.match(ctx.__lifeShell,/class="chat-status local">本地知识库/);
 assert.match(ctx.__lifeShell,/class="btn text small chat-back" href="#gallery"/);
 const css=fs.readFileSync(path.join(__dirname,'../dist/styles.css'),'utf8');
 assert.match(css,/\.shell-chat\{[^}]*height:100dvh/);
 assert.match(css,/\.chat-v2 \.message\.user \.bubble\{[^}]*background:var\(--fin-soft\)/);
 assert.match(css,/\.chat-v2 \.chat-greeting\{[^}]*text-align:center/);
 assert.match(css,/@media\(max-width:760px\)\{\s*\.chat-v2 \.chat-top/);
 // 回答里的 Markdown 加粗要渲染成 <strong>，不能再把星号显示给用户。
 const fmt=ctx.__fmt;
 const bold=fmt('1. **立即挂失**\n• 圈存机自助挂失\n\n普通段落 **加粗**');
 assert.match(bold,/<li><strong>立即挂失<\/strong><\/li>/);
 assert.match(bold,/<li>圈存机自助挂失<\/li>/);
 assert.match(bold,/<strong>加粗<\/strong>/);
 assert.doesNotMatch(bold,/\*\*/);
 // 双下划线不当成加粗，避免误伤 URL 路径。
 assert.match(fmt('https://www.example.com/__foo__/bar'),/<a href="https:\/\/www\.example\.com\/__foo__\/bar"/);
 assert.equal(fmt('__原样保留__'),'__原样保留__');
 // 先转义再格式化：标签注入不会生效，链接识别仍保留。
 const unsafe=fmt('<img src=x onerror=alert(1)> **安全**');
 assert.match(unsafe,/&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.doesNotMatch(unsafe,/<img/);
 assert.match(unsafe,/<strong>安全<\/strong>/);
 assert.match(fmt('https://xgc.nytdc.edu.cn/guide'),/<a href="https:\/\/xgc\.nytdc\.edu\.cn\/guide"/);
 // 聊天回答统一隐藏链接和引用编号，所有来源类型一致。
 const display=ctx.__displayAnswer;
 assert.equal(display({text:'补办见 https://xgc.nytdc.edu.cn/guide',sources:[{sourceType:'web'}]}),'补办见');
 assert.equal(display({text:'补办见 https://xgc.nytdc.edu.cn/guide',sources:[{sourceType:'doc'}]}),'补办见');
 assert.equal(display({text:'可查看[原文](https://www.example.com/a)核对',sources:[{sourceType:'web'}]}),'可查看原文核对');
 assert.equal(display({text:'准备照片。[1] 材料【2】\n\n参考资料：[1] [2]',sources:[{sourceType:'web'}]}),'准备照片。 材料');
 assert.equal(display({text:'准备照片。[1]',sources:[]}),'准备照片。');
 // Markdown 标题：清掉开头和结尾井号，映射成对话内的 h3/h4。
 const heading=fmt('### 央视新闻 ####');
 assert.match(heading,/<h3 class="answer-h3">央视新闻<\/h3>/);
 assert.doesNotMatch(heading,/#/);
 assert.match(fmt('#### 深度解读'),/<h4 class="answer-h4">深度解读<\/h4>/);
 assert.match(fmt('# C#'),/<h3 class="answer-h3">C#<\/h3>/);
 // Markdown 链接：文字不能残留，href 不能被右括号污染。
 const linked=fmt('[链接](https://example.com)');
 assert.match(linked,/<a href="https:\/\/example\.com\/" target="_blank" rel="noopener noreferrer">链接<\/a>/);
 assert.doesNotMatch(linked,/\[链接\]\(/);
 assert.match(fmt('[官网](https://example.com/a_(b))'),/<a href="https:\/\/example\.com\/a_\(b\)"/);
 assert.doesNotMatch(fmt('[坏链](javascript:alert(1))'),/<a /);
 assert.doesNotMatch(fmt('[带凭据](https://user:pass@example.com)'),/<a /);
 // 代码块和行内代码：内容转义，内部不再解析加粗。
 const fenced=fmt('```js\nconst a=1;\n<script>alert(1)</script>\n```');
 assert.match(fenced,/<pre class="answer-code"><code>const a=1;\n&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/code><\/pre>/);
 assert.doesNotMatch(fenced,/<script>/);
 assert.equal(fmt('`**not bold**`'),'<code class="answer-inline-code">**not bold**</code>');
 // 有序/无序列表、引用、分隔线。
 assert.match(fmt('1. 第一\n2. 第二'),/<ol class="answer-list answer-list-ordered"><li>第一<\/li><li>第二<\/li><\/ol>/);
 assert.match(fmt('- 第一\n- 第二'),/<ul class="answer-list"><li>第一<\/li><li>第二<\/li><\/ul>/);
 assert.equal(fmt('> 引用'),'<blockquote class="answer-quote">引用</blockquote>');
 assert.equal(fmt('---'),'<hr class="answer-hr">');
 assert.equal(fmt('*斜体*'),'<em>斜体</em>');
 // 简单表格；没有分隔行的普通竖线文本不误判。
 const table=fmt('| A | B |\n| --- | --- |\n| 1 | 2 |');
 assert.match(table,/<table><thead><tr><th>A<\/th><th>B<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td>2<\/td><\/tr><\/tbody><\/table>/);
 assert.doesNotMatch(fmt('| A | B |\n普通文本'),/<table>/);
 // 裸 URL 末尾的中英文标点不进入链接。
 const punctuation=fmt('看这里(https://example.com)。');
 assert.match(punctuation,/<a href="https:\/\/example\.com\/"[^>]*>https:\/\/example\.com<\/a>\)。/);
 assert.match(fmt('（https://example.com）'),/<a href="https:\/\/example\.com\/"[^>]*>https:\/\/example\.com<\/a>）/);
 assert.match(css,/\.bubble\.rich \.answer-code\{/);
 assert.match(css,/\.bubble\.rich \.answer-table table\{/);
});

test('affairs chat keeps the reading position unless sending or already near the bottom',()=>{
 // 模拟 DOM：每次重渲染都会生成新的对话区（live），渲染前的位置由旧的 live 提供。
 let live=null,rendered='';
 const fresh=scope=>({scrollTop:0,scrollHeight:2000,clientHeight:600,dataset:scope?{scope}:undefined});
 const app={set innerHTML(v){live=fresh(vm.runInContext('route().id==="affairs"?currentProfile+":"+route().id+(route().source?":"+route().source:""):""',ctx));rendered=v}};
 const document={addEventListener(){},querySelectorAll(){return []},title:'',getElementById(id){return id==='app'?app:id==='messages'?live:null}};
 const location={hash:'#chat/affairs',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){},scrollTo(){}}});
 const run=code=>vm.runInContext(code,ctx);
 run(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
currentProfile='student';
state={version:2,agents:[
 {id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'',icon:'brief',color:''},
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'',icon:'home',color:'teal'}
],docs:[],audit:[],chats:{'student:affairs':[{role:'user',text:'问题'},{role:'assistant',text:'回答',mode:'ai_general',sources:[]}],'student:affairs:gallery':[{role:'user',text:'问题'}]}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:''};
`);
 const render=()=>run('render()');
 const at=(top,scope)=>{live=fresh(scope);live.scrollTop=top};
 // 翻看历史（离底部超过 120px）：重渲染后保持原位置。
 at(900,'student:affairs');run('chatScrollEnd=false');render();
 assert.equal(live.scrollTop,900);
 // 本来就贴近底部：跟随到最新一条。
 live.scrollTop=1300;render();
 assert.equal(live.scrollTop,2000);
 // 发送新问题（sendChat 先置 chatScrollEnd）：强制贴底并复位标记。
 at(900,'student:affairs');run('chatScrollEnd=true');render();
 assert.equal(live.scrollTop,2000);
 assert.equal(run('chatScrollEnd'),false);
 // 从助手团入口切到侧栏入口是另一段对话：贴底。
 location.hash='#chat/affairs/gallery';at(900,'student:affairs:gallery');render();live.scrollTop=900;location.hash='#chat/affairs';render();
 assert.equal(live.scrollTop,2000);
 // 其他助手沿用旧模板：仍然每次渲染都贴底，对话区不带 data-scope。
 location.hash='#chat/life';at(100);render();
 assert.equal(live.scrollTop,2000);
 assert.equal(live.dataset,undefined);
 assert.match(rendered,/id="chat-form"/);
});

test('account changes clear user-scoped client state',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#chat/affairs',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),ctx);
 const after=vm.runInContext(`
  currentProfile='student';account=null;
  chatDrafts={affairs:'旧草稿'};chatErrors={affairs:'旧错误'};boardInbox=[{id:1}];boardMine=[{id:2}];activeConversationId='c1';conversations=[{id:'c1',agentId:'affairs',scope:''}];
  state={version:2,agents:[],docs:[],audit:[],chats:{},account:null};
  applyResult({profile:'student',account:{studentId:'20260001'},state:{version:2,agents:[],docs:[],audit:[],chats:{},conversations:[],account:{studentId:'20260001'}}});
  ({drafts:chatDrafts,errors:chatErrors,inbox:boardInbox,mine:boardMine,active:activeConversationId,conversations});
 `,ctx);
 assert.equal(JSON.stringify(after.drafts),'{}');
 assert.equal(JSON.stringify(after.errors),'{}');
 assert.equal(JSON.stringify(after.inbox),'[]');
 assert.equal(JSON.stringify(after.mine),'[]');
 assert.equal(after.active,null);
 assert.equal(JSON.stringify(after.conversations),'[]');
 // 同一账号的普通响应不能清掉正在输入的草稿。
 const same=vm.runInContext(`
  chatDrafts={affairs:'正在输入'};
  applyResult({account:{studentId:'20260001'},state:{version:2,agents:[],docs:[],audit:[],chats:{},conversations:[],account:{studentId:'20260001'}}});
  chatDrafts.affairs;
 `,ctx);
 assert.equal(same,'正在输入');
});

test('affairs chat picks the route scope conversation and reuses its id',async()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []},querySelector(){return null}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#chat/affairs',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),ctx);
 const picked=vm.runInContext(`
  currentProfile='student';account=null;
  state={version:2,agents:[],docs:[],audit:[],chats:{},account:null};
  conversations=[{id:'side',agentId:'affairs',scope:'',title:'侧栏'},{id:'gallery',agentId:'affairs',scope:'gallery',title:'助手团'},{id:'life1',agentId:'life',scope:'',title:'生活'}];
  location.hash='#chat/affairs/gallery';
  applyResult({profile:'student',account:null,state:{version:2,agents:[],docs:[],audit:[],chats:{},conversations,account:null}});
  const galleryActive=activeConversationId;
  location.hash='#chat/affairs';
  ensureActiveConversation();
  const sideActive=activeConversationId;
  location.hash='#chat/life';
  ensureActiveConversation();
  ({galleryActive,sideActive,lifeActive:activeConversationId});
 `,ctx);
 assert.equal(picked.galleryActive,'gallery');
 assert.equal(picked.sideActive,'side');
 assert.equal(picked.lifeActive,'life1');
 const sent=await vm.runInContext(`
  (async()=>{
   location.hash='#chat/affairs';busy=false;ai={configIssue:''};activeConversationId='side';
   render=()=>{};applyResult=()=>{};
   apiStream=async(path,payload)=>{globalThis.__sent=payload;globalThis.__path=path;return {state:{version:2,agents:[],docs:[],audit:[],chats:{},conversations},message:{role:'assistant',text:'ok'},conversationId:'side'}};
   await sendChat('继续问');
   return {payload:globalThis.__sent,path:globalThis.__path};
  })()
 `,ctx);
 assert.equal(sent.payload.conversationId,'side');
 assert.equal(sent.payload.agentId,'affairs');
 assert.equal(sent.path,'chat/stream');
 const lifeSent=await vm.runInContext(`
  (async()=>{
   location.hash='#chat/life';busy=false;ai={configIssue:''};placesUi={useForAnswer:false};activeConversationId=null;
   ensureActiveConversation();render=()=>{};applyResult=()=>{};
   apiStream=async(path,payload)=>{globalThis.__sent=payload;globalThis.__path=path;return {state:{version:2,agents:[],docs:[],audit:[],chats:{},conversations},message:{role:'assistant',text:'ok'},conversationId:'life1'}};
   await sendChat('生活问题');
   return {payload:globalThis.__sent,path:globalThis.__path};
  })()
 `,ctx);
 assert.equal(lifeSent.payload.conversationId,'life1');
 assert.equal(lifeSent.payload.agentId,'life');
 assert.equal(lifeSent.path,'chat/stream');
});

test('apiStream joins SSE tokens and resolves the done payload',async()=>{
 const encoder=new TextEncoder();
 const chunks=[
  encoder.encode('data: {"token":"学"}\n\ndata: {"token":"生证"}\n\n'),
  encoder.encode('data: {"token":"补办"}\n\ndata: {"done":true,"message":{"text":"学生证补办"}}\n\n')
 ];
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []},querySelector(){return null}};
 const ctx=vm.createContext({
  document,URL,URLSearchParams,TextDecoder,setTimeout,clearTimeout,
  fetch:async()=>({ok:true,headers:{get:()=> 'text/event-stream; charset=utf-8'},body:{getReader(){let i=0;return {async read(){return i<chunks.length?{done:false,value:chunks[i++]}:{done:true,value:undefined}},releaseLock(){}}}}}),
  location:{hash:'',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}
 });
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),ctx);
 const result=await vm.runInContext(`
  (async()=>{
   const tokens=[];
   const data=await apiStream('chat/stream',{agentId:'affairs'},{onToken:token=>tokens.push(token)});
   return {tokens,data};
  })()
 `,ctx);
 assert.equal(result.tokens.join(''),'学生证补办');
 assert.equal(result.data.message.text,'学生证补办');
});
test('apiStream returns a plain JSON result when the server answers without SSE',async()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []},querySelector(){return null}};
 const ctx=vm.createContext({
  document,URL,URLSearchParams,TextDecoder,setTimeout,clearTimeout,
  fetch:async()=>({ok:true,headers:{get:()=> 'application/json; charset=utf-8'},json:async()=>({message:{role:'assistant',text:'本地回答'}})}),
  location:{hash:'',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}
 });
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),ctx);
 const data=await vm.runInContext(`apiStream('chat/stream',{agentId:'affairs'},{})`,ctx);
 assert.equal(data.message.text,'本地回答');
});
test('chat metadata does not clear the visible conversation messages',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []},querySelector(){return null}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#chat/affairs',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),ctx);
 const result=vm.runInContext(`
  currentProfile='student';account=null;
  const c={id:'c1',agentId:'affairs',scope:'',title:'旧会话',messageCount:4};
  conversations=[c];activeConversationId='c1';loadedConversationId='c1';
  conversationMessages=[{role:'user',text:'第一问'},{role:'assistant',text:'第一答',mode:'ai_general',sources:[]}];
  state={version:2,agents:[],docs:[],audit:[],chats:{},conversations:[c],account:null};
  applyResult({profile:'student',account:null,state:{version:2,agents:[],docs:[],audit:[],chats:{},conversations:[{...c,messageCount:4}],account:null},message:{role:'assistant',text:'第二答'},conversationId:'c1',conversation:{...c,messageCount:4}});
  ({count:conversationMessages.length,active:activeConversationId,loaded:loadedConversationId});
 `,ctx);
 assert.equal(result.count,2);
 assert.equal(result.active,'c1');
 assert.equal(result.loaded,'c1');
});

function shanghaiParts(ms){ const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
 return parts;
}
function plusDate(key,days){
 const [y,m,d]=key.split('-').map(Number);
 const dt=new Date(Date.UTC(y,m-1,d)+days*86400000),p=n=>String(n).padStart(2,'0');
 return dt.getUTCFullYear()+'-'+p(dt.getUTCMonth()+1)+'-'+p(dt.getUTCDate());
}
function atBeijing(day,hm){return Date.parse(day+'T'+hm+':00+08:00')}

test('lighter window maps onto the existing listing window',async t=>{
 const {request}=await setup(t);
 await request('auth/register',{studentId:'20261107',password:'secret12',displayName:'窗'});
 const lasting=await request('board/create',{type:'出闲置',description:'长期出一本闲置高数',windowMode:'long'});
 assert.equal(lasting.status,200);
 assert.equal(lasting.listing.longTerm,true);
 assert.equal(lasting.listing.windowEnd,null);
 assert.equal(lasting.listing.image,'');
 assert.match(lasting.listing.windowText,/长期/);
 const parts=shanghaiParts(Date.now());
 const today=parts.year+'-'+parts.month+'-'+parts.day;
 const start=parts.hour+':'+parts.minute;
 const end=String((+parts.hour+2)%24).padStart(2,'0')+':'+parts.minute;
 const endDay=end<=start?plusDate(today,1):today;
 const todayWindow=await request('board/create',{type:'代取快递',description:'今天这段时间可以代取快递',windowDay:'today',windowStartTime:start,windowEndTime:end});
 assert.equal(todayWindow.status,200);
 assert.equal(todayWindow.listing.longTerm,false);
 assert.equal(Date.parse(todayWindow.listing.windowStart),atBeijing(today,start));
 assert.equal(Date.parse(todayWindow.listing.windowEnd),atBeijing(endDay,end));
 assert.match(todayWindow.listing.windowText,/–/);
 assert.equal(todayWindow.listing.image,'');
 const quick=await request('board/create',{type:'陪诊',description:'从现在起两小时可以陪诊',windowHours:2});
 assert.equal(quick.status,200);
 assert.equal(Date.parse(quick.listing.windowEnd)-Date.parse(quick.listing.windowStart),2*3600000);
 const tooLong=await request('board/create',{type:'代取快递',description:'时段拉得太长的登记',windowStart:new Date(Date.now()-1000).toISOString(),windowEnd:new Date(Date.now()+91*86400000).toISOString()});
 assert.equal(tooLong.status,400);
 assert.match(tooLong.error,/长期/);
 const far=await request('board/create',{type:'代取快递',description:'日期太远的短时段',windowDay:plusDate(today,100),windowStartTime:'10:00',windowEndTime:'12:00'});
 assert.equal(far.status,400);
 assert.match(far.error,/长期/);
 await request('auth/logout',{});
 const asked=await request('board/ask',{question:'现在有没有人代取快递'});
 assert.equal(asked.status,200);
 assert.ok(asked.offers.some(o=>o.listingId===todayWindow.listing.id&&/–/.test(o.windowText)));
});

test('optional listing image is stored and served without secrets',async t=>{
 const {request,send,opts,dir}=await setup(t);
 await request('auth/register',{studentId:'20261108',password:'secret12',displayName:'图'});
 const plain=await request('board/create',{type:'搬运',description:'不带图片也可以帮忙搬运',longTerm:true});
 assert.equal(plain.status,200);
 assert.equal(plain.listing.image,'');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
 const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
 const webp=Buffer.concat([Buffer.from('RIFF'),Buffer.from([4,0,0,0]),Buffer.from('WEBP')]);
 const jpg=Buffer.concat([Buffer.from([0xff,0xd8,0xff]),Buffer.alloc(12,0)]);
 const bmp=tinyBmp();
 const ico=Buffer.concat([Buffer.from([0,0,1,0]),Buffer.alloc(12,0)]);
 const avif=Buffer.concat([Buffer.from([0,0,0,0x20]),Buffer.from('ftypavif'),Buffer.alloc(8,0)]);
 const heic=Buffer.concat([Buffer.from([0,0,0,0x20]),Buffer.from('ftypheic'),Buffer.alloc(8,0)]);
 for(const [body,type,ext] of [[gif,'image/gif','gif'],[webp,'image/webp','webp'],[jpg,'image/jpeg','jpg'],[bmp,'image/bmp','bmp'],[ico,'image/x-icon','ico'],[avif,'image/avif','avif']]){
  const sniffed=await send('board/image',{method:'POST',body,headers:{'Content-Type':type}});
  assert.equal(sniffed.status,200);
  assert.match(sniffed.image.url,new RegExp('\\.'+ext+'$'));
  assert.equal(JSON.stringify(sniffed).includes(dir),false);
 }
 const mismatched=await send('board/image',{method:'POST',body:jpg,headers:{'Content-Type':'image/png'}});
 assert.equal(mismatched.status,400);
 assert.match(mismatched.error,/不符/);
 const bmpUpload=await send('board/image',{method:'POST',body:bmp,headers:{'Content-Type':'image/bmp'}});
 assert.equal(bmpUpload.status,200);
 const bmpGot=await send('board/images/'+bmpUpload.image.url.split('/').pop());
 assert.equal(bmpGot.status,200);
 assert.match(bmpGot.type,/image\/bmp/);
 const madeBmp=await request('board/create',{type:'搬运',description:'附上一张 BMP 图片',image:bmpUpload.image.url,longTerm:true});
 assert.equal(madeBmp.status,200);
 assert.equal(madeBmp.listing.image,bmpUpload.image.url);
 const uploaded=await send('board/image',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});
 assert.equal(uploaded.status,200);
 assert.match(uploaded.image.url,/^\/api\/board\/images\/[0-9a-f-]{36}\.png$/);
 assert.equal(uploaded.image.mime,'image/png');
 assert.equal(JSON.stringify(uploaded).includes(dir),false);
 assert.equal(JSON.stringify(uploaded).includes('secret12'),false);
 const parts=shanghaiParts(Date.now());
 const start=parts.hour+':'+parts.minute;
 const end=String((+parts.hour+2)%24).padStart(2,'0')+':'+parts.minute;
 const made=await request('board/create',{type:'出闲置',description:'附上一张闲置显示器的照片',image:uploaded.image.url,windowDay:'today',windowStartTime:start,windowEndTime:end});
 assert.equal(made.status,200);
 assert.equal(made.listing.image,uploaded.image.url);
 assert.equal(JSON.stringify(made.listing).includes(dir),false);
 assert.equal(JSON.stringify(made.listing).includes('secret12'),false);
 const disk=JSON.parse(fs.readFileSync(opts.boardFile,'utf8'));
 const row=disk.listings.find(l=>l.id===made.listing.id);
 assert.equal(row.image,uploaded.image.url);
 assert.equal(JSON.stringify(row).includes(dir),false);
 const board=await request('board');
 assert.equal(board.listings.find(l=>l.id===made.listing.id).image,uploaded.image.url);
 assert.equal(board.mine.find(l=>l.id===made.listing.id).image,uploaded.image.url);
 const got=await send('board/images/'+uploaded.image.url.split('/').pop());
 assert.equal(got.status,200);
 assert.match(got.type,/image\/png/);
 assert.ok(got.body.equals(png));
 const missing=await send('board/images/not-a-real-file.png');
 assert.equal(missing.status,404);
 const escaped=await send('board/images/..%2F..%2Fconfig.local.json');
 assert.equal(escaped.status,404);
 const junk=await send('board/image',{method:'POST',body:Buffer.from('<html></html>'),headers:{'Content-Type':'image/png'}});
 assert.equal(junk.status,400);
 assert.match(junk.error,/无法识别|JPEG|PNG/);
 const unsupported=await send('board/image',{method:'POST',body:heic,headers:{'Content-Type':'image/heic'}});
 assert.equal(unsupported.status,400);
 assert.match(unsupported.error,/浏览器无法直接显示|JPEG 或 PNG/);
 const svg=await send('board/image',{method:'POST',body:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),headers:{'Content-Type':'image/svg+xml'}});
 assert.equal(svg.status,400);
 const forged=await request('board/create',{type:'代取快递',description:'伪造图片路径不应被接受',image:'/etc/passwd',longTerm:true});
 assert.equal(forged.status,400);
 const huge=await send('board/image',{method:'POST',body:Buffer.alloc(4*1024*1024+1),headers:{'Content-Type':'application/octet-stream'}});
 assert.equal(huge.status,413);
 const admin=await request('session',{profile:'admin'});
 assert.equal(admin.state.boardActiveListings.find(l=>l.id===made.listing.id).image,uploaded.image.url);
 await request('auth/logout',{});
 const anon=await send('board/image',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});
 assert.equal(anon.status,401);
});

test('account profile saves a validated avatar from the shared image store',async t=>{
 const {request,send,opts}=await setup(t);
 const reg=await request('auth/register',{studentId:'20261230',password:'secret12',displayName:'头像前'});
 assert.equal(reg.status,200);
 assert.equal(reg.account.avatar,'');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
 const uploaded=await send('board/image',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});
 assert.equal(uploaded.status,200);
 const saved=await request('auth/profile',{displayName:'头像后',avatar:uploaded.image.url});
 assert.equal(saved.status,200);
 assert.equal(saved.account.displayName,'头像后');
 assert.equal(saved.account.avatar,uploaded.image.url);
 const state=await request('state');
 assert.equal(state.account.avatar,uploaded.image.url);
 const disk=JSON.parse(fs.readFileSync(opts.boardFile,'utf8'));
 assert.equal(disk.accounts.find(a=>a.studentId==='20261230').avatar,uploaded.image.url);
 const renamed=await request('auth/profile',{displayName:'只改昵称'});
 assert.equal(renamed.status,200);
 assert.equal(renamed.account.avatar,uploaded.image.url);
 const forged=await request('auth/profile',{avatar:'/etc/passwd'});
 assert.equal(forged.status,400);
 const missing=await request('auth/profile',{avatar:'/api/board/images/11111111-1111-4111-8111-111111111111.png'});
 assert.equal(missing.status,400);
 const cleared=await request('auth/profile',{avatar:''});
 assert.equal(cleared.status,200);
 assert.equal(cleared.account.avatar,'');
 await request('auth/logout',{});
 assert.equal((await request('auth/profile',{displayName:'匿名'})).status,401);
});

test('board groups requests by publication date and filters by date range',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#board',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
const now=Date.now();
boardListings=[
 {id:'today',type:'今天求助',description:'今天的求助',ownerName:'甲',createdAt:new Date(now).toISOString(),windowText:'长期',status:'active',helpCount:0,resolution:'open'},
 {id:'old',type:'三天前求助',description:'三天前的求助',ownerName:'乙',createdAt:new Date(now-3*86400000).toISOString(),windowText:'长期',status:'active',helpCount:0,resolution:'open'},
 {id:'older',type:'十天前求助',description:'十天前的求助',ownerName:'丙',createdAt:new Date(now-10*86400000).toISOString(),windowText:'长期',status:'active',helpCount:0,resolution:'open'}
];
location.hash='#board';
boardDateFilter='all';
globalThis.__all=boardPage();
boardDateFilter='today';
globalThis.__today=boardPage();
boardDateFilter='week';
globalThis.__week=boardPage();
boardDateFilter='custom';boardDateCustom=boardDateKey(boardListings[1]);
globalThis.__custom=boardPage();
globalThis.__todayLabel=boardDateLabel(boardDateKey(boardListings[0]));
`,ctx);
 assert.match(ctx.__all,/board-date-bar/);
 assert.match(ctx.__all,/data-action="board-date-filter"/);
 assert.match(ctx.__all,/id="board-date-filter"/);
 assert.match(ctx.__all,/board-date-group/);
 assert.match(ctx.__all,/今天求助/);
 assert.match(ctx.__all,/三天前求助/);
 assert.match(ctx.__all,/十天前求助/);
 assert.equal(ctx.__todayLabel,'今天');
 assert.match(ctx.__today,/今天求助/);
 assert.doesNotMatch(ctx.__today,/三天前求助/);
 assert.match(ctx.__week,/三天前求助/);
 assert.doesNotMatch(ctx.__week,/十天前求助/);
 assert.match(ctx.__custom,/三天前求助/);
 assert.doesNotMatch(ctx.__custom,/今天求助/);
});

test('help state, detail modal and my requests page render helper information',()=>{
 const modalBox={innerHTML:'',open:false,setAttribute(){},showModal(){this.open=true},classList:{add(){},remove(){}}};
 const document={addEventListener(){},getElementById(id){return id==='modal'?modalBox:{innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#board',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,modalBox,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
account={studentId:'20261210',displayName:'同学'};
currentProfile='student';
boardListings=[
 {id:'h0',type:'代取快递',description:'南门快递需要帮忙取',ownerName:'甲',windowText:'长期',role:'need',mine:false,helpCount:0,helpedByMe:false,resolution:'open'},
 {id:'h1',type:'陪诊',description:'下午需要陪去校医院',ownerName:'乙',windowText:'长期',role:'need',mine:false,helpCount:1,helpedByMe:false,resolution:'open'},
 {id:'h2',type:'出闲置',description:'显示器出闲置',ownerName:'丙',windowText:'长期',role:'offer',mine:false,helpCount:1,helpedByMe:true,resolution:'open',myHelp:{message:'我可以帮你搬',contact:'微信 me'}},
 {id:'h3',type:'代取快递',description:'已经解决的求助',ownerName:'丁',windowText:'长期',role:'need',mine:false,helpCount:1,helpedByMe:false,resolution:'solved'}
];
boardMine=[{id:'h1',type:'陪诊',description:'下午需要陪去校医院',status:'active',mine:true,windowText:'长期',helpCount:1,resolution:'open',helpers:[{displayName:'帮助者',message:'我下午可以帮你',contact:'微信 helper',createdAt:'2026-11-21T10:00:00.000Z'}]}];
location.hash='#board';
globalThis.__board=boardPage();
location.hash='#mine';
globalThis.__mine=myRequestsPage();
boardDetailModal('h0');
globalThis.__detailOther=document.getElementById('modal').innerHTML;
boardDetailModal('h1','board');
globalThis.__detailOwnerBoard=document.getElementById('modal').innerHTML;
boardDetailModal('h1','mine');
globalThis.__detailOwner=document.getElementById('modal').innerHTML;
boardDetailModal('h3','board');
globalThis.__detailSolved=document.getElementById('modal').innerHTML;
boardHelpModal('h2');
globalThis.__helpForm=document.getElementById('modal').innerHTML;
boardHelpModal('h1');
globalThis.__selfHelpForm=document.getElementById('modal').innerHTML;
boardDeleteModal('h1');
globalThis.__deleteModal=document.getElementById('modal').innerHTML;
`,ctx);
 assert.match(ctx.__board,/待帮助/);
 assert.match(ctx.__board,/目前有 1 人帮助/);
 assert.match(ctx.__board,/已解决/);
 assert.match(ctx.__board,/board-help-state/);
 assert.match(ctx.__board,/data-action="board-detail"/);
 assert.match(ctx.__mine,/我的求助/);
 assert.match(ctx.__mine,/我发布的求助/);
 assert.doesNotMatch(ctx.__mine,/来帮忙的同学/);
 assert.doesNotMatch(ctx.__mine,/帮助者/);
 assert.doesNotMatch(ctx.__mine,/我下午可以帮你/);
 assert.doesNotMatch(ctx.__mine,/微信 helper/);
 assert.match(ctx.__mine,/data-action="board-detail"/);
 assert.match(ctx.__mine,/data-context="mine"/);
 assert.doesNotMatch(ctx.__mine,/data-action="board-resolve"/);
 assert.match(ctx.__mine,/data-action="board-takedown"/);
 assert.match(ctx.__mine,/data-action="board-delete"/);
 assert.ok(ctx.__mine.indexOf('board-detail')<ctx.__mine.indexOf('board-delete'));
 assert.ok(ctx.__mine.indexOf('board-delete')<ctx.__mine.indexOf('board-takedown'));
 assert.match(ctx.__deleteModal,/确认删除/);
 assert.match(ctx.__deleteModal,/不可恢复/);
 assert.match(ctx.__deleteModal,/data-action="confirm-board-delete"/);
 assert.match(ctx.__detailOther,/求助详情/);
 assert.match(ctx.__detailOther,/帮助该同学/);
 assert.doesNotMatch(ctx.__detailOther,/标记已解决/);
 assert.match(ctx.__detailOther,/发布者：甲/);
 assert.doesNotMatch(ctx.__detailOwnerBoard,/标记已解决/);
 assert.doesNotMatch(ctx.__detailOwnerBoard,/去我的求助查看帮助/);
 assert.match(ctx.__detailOwnerBoard,/帮助该同学/);
 assert.doesNotMatch(ctx.__detailOwnerBoard,/来帮忙的同学/);
 assert.match(ctx.__detailOwner,/标记已解决/);
 assert.match(ctx.__detailOwner,/来帮忙的同学/);
 assert.match(ctx.__detailOwner,/帮助者/);
 assert.match(ctx.__detailOwner,/我下午可以帮你/);
 assert.match(ctx.__detailOwner,/微信 helper/);
 assert.match(ctx.__detailSolved,/已解决/);
 assert.match(ctx.__detailSolved,/不能再提交帮助/);
 assert.doesNotMatch(ctx.__detailSolved,/帮助该同学/);
 assert.doesNotMatch(ctx.__detailSolved,/标记已解决/);
 assert.match(ctx.__helpForm,/id="board-help-form"/);
 assert.match(ctx.__helpForm,/name="message"/);
 assert.match(ctx.__helpForm,/我可以帮你搬/);
 assert.match(ctx.__helpForm,/value="微信 me"/);
 assert.match(ctx.__helpForm,/修改帮助信息/);
 assert.match(ctx.__selfHelpForm,/这是你自己的求助/);
 assert.match(ctx.__selfHelpForm,/提交帮助/);
});

test('listing image renders on the board list, my requests card and admin views',()=>{
 const modalBox={innerHTML:'',open:false,setAttribute(){},showModal(){this.open=true},classList:{add(){},remove(){}}};
 const document={addEventListener(){},getElementById(id){return id==='modal'?modalBox:{innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#board',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,modalBox,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 const image='/api/board/images/11111111-1111-4111-8111-111111111111.png';
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
account={studentId:'20261108',displayName:'图'};
currentProfile='student';
boardListings=[{id:'img1',type:'出闲置',description:'闲置显示器',ownerName:'图',windowText:'11-07 10:00 – 11-07 12:00',image:${JSON.stringify(image)},role:'offer',display:'出闲置 · 闲置显示器'}];
boardMine=[{id:'img1',type:'出闲置',description:'闲置显示器',status:'active',mine:true,windowText:'11-07 10:00 – 11-07 12:00',image:${JSON.stringify(image)}}];
location.hash='#board';
globalThis.__board=boardPage();
globalThis.__mine=myRequestsPage();
boardDetailModal('img1','mine');
globalThis.__mineDetail=document.getElementById('modal').innerHTML;
openOfferModal([{listingId:'img1',type:'出闲置',display:'出闲置',ownerName:'图',windowText:'11-07 10:00 – 11-07 12:00',image:${JSON.stringify(image)}}]);
globalThis.__offer=document.getElementById('modal').innerHTML;
state.boardPendingListings=[{id:'p9',type:'出闲置',description:'待审核的图片登记',ownerName:'图',contact:'',windowText:'长期',image:${JSON.stringify(image)}}];
state.boardActiveListings=[{id:'img1',type:'出闲置',description:'闲置显示器',display:'出闲置',ownerName:'图',contact:'',windowText:'长期',status:'active',image:${JSON.stringify(image)}}];
currentProfile='admin';
location.hash='#admin';
globalThis.__admin=admin();
`,ctx);
 assert.match(ctx.__board,/id="board-list"/);
 assert.match(ctx.__board,/class="listing-thumb"/);
 assert.equal((ctx.__board.match(new RegExp(image.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))||[]).length>=1,true);
 assert.match(ctx.__mine,/我发布的求助/);
 assert.doesNotMatch(ctx.__mine,/class="listing-thumb"/);
 assert.doesNotMatch(ctx.__mine,new RegExp(image.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__mineDetail,/class="listing-thumb"/);
 assert.match(ctx.__mineDetail,new RegExp(image.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__offer,/class="listing-thumb"/);
 assert.match(ctx.__offer,new RegExp(image.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__admin,/待审核的图片登记/);
 assert.match(ctx.__admin,/class="listing-thumb"/);
 assert.doesNotMatch(ctx.__board,/\/data\/board-images\//);
 assert.doesNotMatch(ctx.__mine,/\/data\/board-images\//);
 assert.doesNotMatch(ctx.__admin,/\/etc\/passwd|config\.local/);
});

test('affairs history sidebar groups conversations and marks the active one',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#chat/affairs',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
currentProfile='student';account=null;
const now=Date.now();
state={version:2,agents:[{id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'',icon:'brief',color:''}],docs:[],audit:[],chats:{},conversations:[],account:null};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',usedToday:0,configIssue:'',search:{enabled:true,ready:true,mode:'web_first',identities:['student']}};
conversations=[
 {id:'c1',agentId:'affairs',scope:'',title:'今天的对话',updatedAt:new Date(now).toISOString()},
 {id:'c2',agentId:'affairs',scope:'',title:'七天内的对话',updatedAt:new Date(now-2*86400000).toISOString()},
 {id:'c3',agentId:'affairs',scope:'',title:'更早的对话',updatedAt:new Date(now-30*86400000).toISOString()},
 {id:'life1',agentId:'life',scope:'',title:'生活对话',updatedAt:new Date(now).toISOString()}
];
activeConversationId='c2';loadedConversationId='c2';
conversationMessages=[{role:'user',text:'旧问题'},{role:'assistant',text:'旧回答',mode:'ai_general',sources:[]}];
globalThis.__history=chat();
historyCollapsed=true;globalThis.__collapsedHistory=chat();historyCollapsed=false;
conversations=[];activeConversationId=null;conversationMessages=[];loadedConversationId='';
globalThis.__emptyHistory=chat();
`,ctx);
 const html=ctx.__history;
 assert.match(html,/aria-label="对话历史"/);
 assert.match(html,/class="td-ai-sidebar"/);
 assert.match(html,/data-action="conversation-new"/);
 assert.match(html,/新对话/);
 assert.match(html,/id="history-search"/);
 assert.match(html,/class="chat-history-group"><p>今天<\/p>/);
 assert.match(html,/class="chat-history-group"><p>最近 7 天<\/p>/);
 assert.match(html,/class="chat-history-group"><p>更早<\/p>/);
 assert.match(html,/今天的对话/);
 assert.match(html,/七天内的对话/);
 assert.match(html,/更早的对话/);
 assert.doesNotMatch(html,/生活对话/);
 assert.ok(html.indexOf('今天的对话')<html.indexOf('七天内的对话'));
 assert.ok(html.indexOf('七天内的对话')<html.indexOf('更早的对话'));
 assert.match(html,/class="chat-history-item active"><button type="button" class="chat-history-open" data-action="conversation-open" data-id="c2" aria-current="true">/);
 assert.match(html,/data-action="conversation-delete" data-id="c2" aria-label="删除对话：七天内的对话"/);
 assert.match(html,/data-scope="c2"/);
 assert.match(html,/旧问题/);
 assert.match(html,/旧回答/);
 const empty=ctx.__emptyHistory;
 assert.match(empty,/还没有对话记录/);
 assert.doesNotMatch(empty,/chat-history-group/);
 assert.match(empty,/chat-welcome/);
 const collapsed=ctx.__collapsedHistory;
 assert.match(collapsed,/class="td-ai-sidebar"/);
 assert.doesNotMatch(collapsed,/class="td-ai-sidebar open"/);
 assert.match(empty,/class="td-ai-sidebar open"/);
 const css=fs.readFileSync(path.join(__dirname,'../dist/styles.css'),'utf8');
 assert.match(css,/\.td-ai-sidebar\{[\s\S]*?position:fixed;top:68px;left:0;bottom:0;width:268px/);
 assert.match(css,/\.td-shell\.sb-open\.on-ai \.td-ai-sidebar\{transform:none;visibility:visible/);
 assert.match(css,/\.td-shell\.sb-open\.on-ai \.td-main-ai\{padding-left:268px\}/);
 assert.match(css,/\.td-ai-sidebar \.chat-history-item\.active\{background:var\(--sb-active\)\}/);
 assert.match(css,/\.td-ai-sidebar \.chat-history-delete\{[\s\S]*?opacity:0/);
 assert.match(css,/\.td-sb-backdrop\{[\s\S]*?display:block;position:fixed/);
 assert.match(css,/\.td-sb-backdrop\.open\{opacity:1;pointer-events:auto\}/);
 assert.match(css,/@media \(max-width:1080px\)\{[\s\S]*?\.td-shell\.sb-open\.on-ai \.td-main-ai\{padding-left:0\}/);
 assert.match(css,/@media \(max-width:1080px\)\{[\s\S]*?\.td-ai-sidebar\{width:min\(300px,86vw\)/);
});

test('affairs history opens, starts and deletes conversations',async()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []},querySelector(){return null}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#chat/affairs',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),ctx);
 const result=await vm.runInContext(`
 (async()=>{
  function cityDiscovery(){return ''}
  currentProfile='student';account=null;location.hash='#chat/affairs';busy=false;
  state={version:2,agents:[{id:'affairs',name:'通达AI',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'',icon:'brief',color:''}],docs:[],audit:[],chats:{},conversations:[],account:null};
  const now=new Date().toISOString();
  conversations=[{id:'c1',agentId:'affairs',scope:'',title:'第一段',updatedAt:now},{id:'c2',agentId:'affairs',scope:'',title:'第二段',updatedAt:now}];
  activeConversationId='c1';loadedConversationId='c1';conversationMessages=[{role:'user',text:'一'}];
  render=()=>{};toast=()=>{};updateBusy=()=>{};closeModal=()=>{globalThis.__closed=true};
  modal=(title,body)=>{globalThis.__modal={title,body}};
  globalThis.__calls=[];
  api=async(path,payload)=>{
   globalThis.__calls.push({path,payload});
   if(path.startsWith('chat/conversation'))return {conversation:{id:'c2',title:'第二段',scope:'',messages:[{role:'user',text:'旧问题'},{role:'assistant',text:'旧回答',mode:'ai_general',sources:[]}]}};
   if(path==='chat/delete')return {deleted:payload.conversationId,conversations:[{id:'c2',agentId:'affairs',scope:'',title:'第二段',updatedAt:now}]};
   return {};
  };
  await openConversation('c2');
  const opened={active:activeConversationId,loaded:loadedConversationId,count:conversationMessages.length};
  startNewConversation();
  const fresh={active:activeConversationId,historyOpen,newIntent:newChatIntent,count:conversations.length};
  conversationDeleteModal('c1');
  const modalBody=globalThis.__modal.body;
  activeConversationId='c1';
  await deleteConversation('c1');
  return {opened,fresh,modalBody,after:activeConversationId,remaining:conversations.length,calls:globalThis.__calls};
 })()
`,ctx);
 assert.equal(JSON.stringify(result.opened),JSON.stringify({active:'c2',loaded:'c2',count:2}));
 assert.match(result.calls[0].path,/^chat\/conversation\?id=c2$/);
 assert.equal(JSON.stringify(result.fresh),JSON.stringify({active:null,historyOpen:false,newIntent:true,count:2}));
 assert.match(result.modalBody,/删除后不可恢复/);
 assert.match(result.modalBody,/data-action="confirm-conversation-delete" data-id="c1"/);
 assert.ok(result.calls.some(c=>c.path==='chat/delete'&&c.payload.conversationId==='c1'));
 assert.equal(result.after,null);
 assert.equal(result.remaining,1);
});

function tinyBmp(){
 const buf=Buffer.alloc(58,0);
 buf.write('BM',0);
 buf.writeUInt32LE(58,2);
 buf.writeUInt32LE(54,10);
 buf.writeUInt32LE(40,14);
 buf.writeInt32LE(1,18);
 buf.writeInt32LE(1,22);
 buf.writeUInt16LE(1,26);
 buf.writeUInt16LE(24,28);
 return buf;
}
function box(type,payload){
 const body=Buffer.concat([Buffer.from(type),payload]);
 const size=Buffer.alloc(4);
 size.writeUInt32BE(4+body.length);
 return Buffer.concat([size,body]);
}
function tinyAvif(){return box('ftyp',Buffer.concat([Buffer.from('avif'),Buffer.alloc(4),Buffer.from('mif1'),Buffer.from('avif')]))}
function tinyHeic(){return box('ftyp',Buffer.concat([Buffer.from('heic'),Buffer.alloc(4),Buffer.from('mif1')]))}

test('a help request stores every photo, keeps the first in image, and deletes them together',async t=>{
 const {request,send,opts,dir}=await setup(t);
 const {createBoard}=require('../lib/campus-board.cjs');
 await request('auth/register',{studentId:'20261218',password:'secret12',displayName:'多图'});
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
 const urls=[];
 for(const body of [png,png,png]){
  const uploaded=await send('board/image',{method:'POST',body,headers:{'Content-Type':'image/png'}});
  assert.equal(uploaded.status,200);
  urls.push(uploaded.image.url);
 }
 const [first,second,third]=urls;
 const made=await request('board/create',{type:'出闲置',description:'闲置显示器的正面侧面和接口',images:[first,first,second],image:first,longTerm:true});
 assert.equal(made.status,200);
 assert.equal(made.listing.image,first);
 assert.deepEqual(made.listing.images,[first,second]);
 const prepended=await request('board/create',{type:'代取快递',description:'南门快递照片两张，请帮忙代取',images:[second],image:third,longTerm:true});
 assert.equal(prepended.status,200);
 assert.equal(prepended.listing.image,third);
 assert.deepEqual(prepended.listing.images,[third,second]);
 const legacy=await request('board/create',{type:'搬运',description:'只带一张旧字段照片也可以',image:first,longTerm:true});
 assert.equal(legacy.status,200);
 assert.equal(legacy.listing.image,first);
 assert.deepEqual(legacy.listing.images,[first]);
 const disk=JSON.parse(fs.readFileSync(opts.boardFile,'utf8'));
 const stored=disk.listings.find(l=>l.id===made.listing.id);
 assert.equal(stored.image,first);
 assert.deepEqual(stored.images,[first,second]);
 const imageDir=path.join(dir,'data','board-images');
 for(const url of [first,second,third])assert.equal(fs.existsSync(path.join(imageDir,url.split('/').pop())),true);
 const board=await request('board');
 assert.deepEqual(board.listings.find(l=>l.id===made.listing.id).images,[first,second]);
 assert.deepEqual(board.mine.find(l=>l.id===made.listing.id).images,[first,second]);
 await request('auth/logout',{});
 const asked=await request('board/ask',{question:'有没有人可以代取快递'});
 const offer=asked.offers.find(o=>o.listingId===prepended.listing.id);
 assert.ok(offer,JSON.stringify(asked.offers));
 assert.equal(offer.image,third);
 assert.deepEqual(offer.images,[third,second]);
 await request('auth/register',{studentId:'20261219',password:'secret12',displayName:'来看'});
 const opened=await request('board/open',{listingId:prepended.listing.id});
 assert.equal(opened.status,200);
 assert.deepEqual(opened.thread.listing.images,[third,second]);
 assert.equal(opened.thread.listing.image,third);
 await request('auth/logout',{});
 await request('auth/login',{studentId:'20261218',password:'secret12'});
 const admin=await request('session',{profile:'admin'});
 assert.deepEqual(admin.state.boardActiveListings.find(l=>l.id===made.listing.id).images,[first,second]);
 const removed=await request('board/delete',{id:made.listing.id});
 assert.equal(removed.status,200);
 assert.equal(fs.existsSync(path.join(imageDir,second.split('/').pop())),true);
 assert.equal(fs.existsSync(path.join(imageDir,first.split('/').pop())),true);
 assert.equal(fs.existsSync(path.join(imageDir,third.split('/').pop())),true);
 const gone=await request('board/delete',{id:prepended.listing.id});
 assert.equal(gone.status,200);
 assert.equal(fs.existsSync(path.join(imageDir,second.split('/').pop())),false);
 assert.equal(fs.existsSync(path.join(imageDir,third.split('/').pop())),false);
 assert.equal(fs.existsSync(path.join(imageDir,first.split('/').pop())),true);
 disk.listings=disk.listings.map(l=>l.id===legacy.listing.id?{...l,image:first,images:undefined}:l);
 delete disk.listings.find(l=>l.id===legacy.listing.id).images;
 fs.writeFileSync(opts.boardFile,JSON.stringify(disk));
 const reloaded=createBoard({file:opts.boardFile,imageDir});
 const old=reloaded.publicListing(reloaded.db.listings.find(l=>l.id===legacy.listing.id));
 assert.equal(old.image,first);
 assert.deepEqual(old.images,[first]);
 const forged=await request('board/create',{type:'代取快递',description:'伪造多图路径不应被接受',images:[first,'/etc/passwd'],longTerm:true});
 assert.equal(forged.status,400);
 const after=await request('board');
 assert.equal(after.listings.some(l=>l.description==='伪造多图路径不应被接受'),false);
});

test('listing photos accept BMP and AVIF by content and still reject SVG',async t=>{
 const {request,send}=await setup(t);
 await request('auth/register',{studentId:'20261220',password:'secret12',displayName:'格式'});
 const bmp=await send('board/image',{method:'POST',body:tinyBmp(),headers:{'Content-Type':'image/x-ms-bmp'}});
 assert.equal(bmp.status,200);
 assert.match(bmp.image.url,/\.bmp$/);
 assert.equal(bmp.image.mime,'image/bmp');
 const served=await send('board/images/'+bmp.image.url.split('/').pop());
 assert.equal(served.status,200);
 assert.match(served.type,/image\/bmp/);
 const avif=await send('board/image',{method:'POST',body:tinyAvif(),headers:{'Content-Type':'image/avif'}});
 assert.equal(avif.status,200);
 assert.match(avif.image.url,/\.avif$/);
 assert.equal(avif.image.mime,'image/avif');
 const avifBody=await send('board/images/'+avif.image.url.split('/').pop());
 assert.match(avifBody.type,/image\/avif/);
 const svg=await send('board/image',{method:'POST',body:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),headers:{'Content-Type':'image/svg+xml'}});
 assert.equal(svg.status,400);
 assert.match(svg.error,/JPEG|PNG|WebP|GIF|BMP|AVIF/);
 const disguised=await send('board/image',{method:'POST',body:Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>'),headers:{'Content-Type':'image/png'}});
 assert.equal(disguised.status,400);
 const heic=await send('board/image',{method:'POST',body:tinyHeic(),headers:{'Content-Type':'image/heic'}});
 assert.equal(heic.status,400);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
 const mismatch=await send('board/image',{method:'POST',body:png,headers:{'Content-Type':'image/jpeg'}});
 assert.equal(mismatch.status,400);
 assert.match(mismatch.error,/不符/);
 const made=await request('board/create',{type:'摄影',description:'一张 BMP 和一张 AVIF',images:[bmp.image.url,avif.image.url],longTerm:true});
 assert.equal(made.status,200);
 assert.equal(made.listing.image,bmp.image.url);
 assert.deepEqual(made.listing.images,[bmp.image.url,avif.image.url]);
});

test('help form accepts many photos and every request surface renders the full list',()=>{
 const note='可上传多张，不限张数，JPEG / PNG / WebP / GIF 等，每张 4 MB 以内。不要上传证件、人脸特写等敏感个人信息。';
 const modalBox={innerHTML:'',open:false,setAttribute(){},showModal(){this.open=true},classList:{add(){},remove(){}}};
 const document={addEventListener(){},getElementById(id){return id==='modal'?modalBox:{innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#help',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,modalBox,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 const first='/api/board/images/11111111-1111-4111-8111-111111111111.png';
 const second='/api/board/images/22222222-2222-4222-8222-222222222222.avif';
 const bmp='/api/board/images/33333333-3333-4333-8333-333333333333.bmp';
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
account={studentId:'20261218',displayName:'多图'};
currentProfile='student';
const shots={image:${JSON.stringify(first)},images:${JSON.stringify([first,second])}};
boardListings=[{id:'img2',type:'出闲置',description:'闲置显示器',ownerName:'多图',windowText:'长期',role:'offer',display:'出闲置',helpCount:0,resolution:'open',...shots}];
boardMine=[{id:'img2',type:'出闲置',description:'闲置显示器',status:'active',mine:true,windowText:'长期',helpCount:0,resolution:'open',...shots}];
location.hash='#help';
globalThis.__help=helpPage();
location.hash='#board';
globalThis.__board=boardPage();
globalThis.__mine=myRequestsPage();
boardDetailModal('img2','board');
globalThis.__detail=document.getElementById('modal').innerHTML;
boardHelpModal('img2');
globalThis.__helpModal=document.getElementById('modal').innerHTML;
openDmModal({listing:{...shots,type:'出闲置',display:'出闲置',windowText:'长期'},peer:{displayName:'多图'},messages:[]},'img2');
globalThis.__dm=document.getElementById('modal').innerHTML;
openOfferModal([{listingId:'img2',type:'出闲置',display:'出闲置',ownerName:'多图',windowText:'长期',...shots}]);
globalThis.__offer=document.getElementById('modal').innerHTML;
state.boardPendingListings=[{id:'p2',type:'出闲置',description:'待审核多图',ownerName:'多图',contact:'',windowText:'长期',...shots}];
state.boardReports=[{id:'r2',reason:'图片不对',createdAt:'2026-12-18T00:00:00.000Z',listing:{id:'img2',display:'出闲置',description:'闲置显示器',ownerName:'多图',...shots},reporter:{displayName:'乙'}}];
state.boardActiveListings=[];
currentProfile='admin';
location.hash='#admin';
globalThis.__admin=admin();
const png=Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0]);
const svg=Uint8Array.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'.split('').map(c=>c.charCodeAt(0)));
globalThis.__png=sniffBoardImage(png,png.length);
globalThis.__svg=sniffBoardImage(svg,svg.length);
globalThis.__bmpUrl=listingImageUrl(${JSON.stringify(bmp)});
globalThis.__bad=listingImageUrl('/etc/passwd');
globalThis.__legacy=listingImageUrls({image:${JSON.stringify(first)}});
`,ctx);
 assert.match(ctx.__help,/id="board-image"/);
 assert.match(ctx.__help,/multiple/);
 assert.match(ctx.__help,new RegExp(note.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__help,/不要上传证件、人脸特写等敏感个人信息/);
 assert.doesNotMatch(ctx.__help,/最多 1 张/);
 assert.doesNotMatch(ctx.__board,/id="board-image"|可上传多张，不限张数/);
 assert.equal((ctx.__board.match(/class="listing-thumb"/g)||[]).length,2);
 assert.match(ctx.__board,new RegExp(first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__board,new RegExp(second.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.doesNotMatch(ctx.__mine,/class="listing-thumb"/);
 assert.match(ctx.__detail,new RegExp(first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__detail,new RegExp(second.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__helpModal,new RegExp(second.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__dm,new RegExp(second.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__offer,new RegExp(second.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__admin,/待审核多图/);
 assert.match(ctx.__admin,new RegExp(second.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(ctx.__admin,/图片不对/);
 assert.match(ctx.__admin,new RegExp(first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.equal(ctx.__png,'image/png');
 assert.equal(ctx.__svg,'');
 assert.equal(ctx.__bmpUrl,bmp);
 assert.equal(ctx.__bad,'');
 assert.equal(JSON.stringify(ctx.__legacy),JSON.stringify([first]));
});

test('expired board section lists real expired requests and ignores the date filter',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#board',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 const image='/api/board/images/22222222-2222-4222-8222-222222222222.png';
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
account=null;
currentProfile='student';
boardListings=[];
boardExpired=[];
location.hash='#board';
boardDateFilter='all';
globalThis.__empty=boardPage();
const old=new Date(Date.now()-10*86400000).toISOString();
boardListings=[
 {id:'live-old',type:'快递',description:'十天前仍在生效的求助',ownerName:'甲同学',contact:'微信 live-secret',createdAt:old,windowText:'长期',status:'active',helpCount:0,resolution:'open',role:'need'}
];
boardExpired=[
 {id:'gone',type:'其他',description:'以前发布并且已经到期的真实求助',display:'其他 · 以前发布并且已经到期的真实求助',role:'need',createdAt:old,windowText:'10-01 09:00 – 10-01 18:00',expired:true,resolution:'open',image:${JSON.stringify(image)}}
];
boardDateFilter='all';
globalThis.__all=boardPage();
boardDateFilter='today';
globalThis.__today=boardPage();
`,ctx);
 assert.doesNotMatch(ctx.__empty,/id="board-expired"/);
 assert.match(ctx.__empty,/眼下没有正在生效的互助/);
 assert.match(ctx.__all,/id="board-list"/);
 assert.match(ctx.__all,/十天前仍在生效的求助/);
 assert.match(ctx.__all,/id="board-expired"/);
 assert.match(ctx.__all,/这些是同学以前发布、现已过期的求助，仅供查看。/);
 assert.match(ctx.__all,/以前发布并且已经到期的真实求助/);
 const expired=ctx.__all.split('id="board-expired"')[1];
 assert.match(expired,/>已过期</);
 assert.match(expired,/class="tag">已过期</);
 assert.match(expired,/以前发布并且已经到期的真实求助/);
 assert.match(expired,/class="listing-thumb"/);
 assert.doesNotMatch(expired,/甲同学|微信 live-secret/);
 assert.doesNotMatch(expired,/data-action="board-detail"|发布者|联系方式|board-card-who/);
 assert.equal((ctx.__all.match(/id="board-date-filter"/g)||[]).length,1);
 assert.match(ctx.__today,/当前筛选没有正在生效的求助/);
 assert.doesNotMatch(ctx.__today.split('id="board-expired"')[0],/以前发布并且已经到期的真实求助/);
 const todayExpired=ctx.__today.split('id="board-expired"')[1];
 assert.match(todayExpired,/以前发布并且已经到期的真实求助/);
 assert.match(todayExpired,/这些是同学以前发布、现已过期的求助，仅供查看。/);
 assert.doesNotMatch(todayExpired,/data-action="board-detail"|十天前仍在生效的求助/);
});

test('chat page shows four fixed entry pills with matching scope, status and title',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#chat/affairs',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
currentProfile='student';
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'只依据资料',icon:'home',color:'teal'},
 {id:'study',name:'校园学习助手',status:'published',team:'t1',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'},
 {id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'补办证件、办事材料',rules:'只依据资料',icon:'brief',color:''},
 {id:'custom',name:'新生入学助手',status:'published',team:'t2',category:'校园生活',description:'新生',rules:'只依据资料',icon:'home',color:'teal'}
],docs:[],audit:[],chats:{}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:'',search:{enabled:true,ready:true,mode:'local_first',identities:['admin','team','student']}};
location.hash='#chat/affairs';
globalThis.__direct=chat();
globalThis.__directTitle=pageTitle(route());
location.hash='#chat/affairs/gallery';
globalThis.__affairs=chat();
globalThis.__affairsTitle=pageTitle(route());
location.hash='#chat/life/gallery';
globalThis.__life=chat();
location.hash='#chat/study/gallery';
globalThis.__study=chat();
currentProfile='team';
globalThis.__quick=teamQuick(teamProfile,state.agents);
`,ctx);
 const direct=ctx.__direct,affairs=ctx.__affairs,life=ctx.__life,study=ctx.__study;
 // 四个功能键固定为：通达AI、校园生活助手、校园学习助手、校园办事助手；团队自建已上线助手不进入切换键。
 for(const [label,html] of [['direct',direct],['affairs',affairs],['life',life],['study',study]]){
  assert.equal((html.match(/class="td-pill/g)||[]).length,4,label+' has four pills');
  assert.ok(!/data-action="chat" data-id="custom"/.test(html),label+' hides custom agents');
 }
 assert.ok(direct.indexOf('通达AI')<direct.indexOf('校园生活助手'));
 assert.ok(direct.indexOf('校园生活助手')<direct.indexOf('校园学习助手'));
 assert.ok(direct.indexOf('校园学习助手')<direct.indexOf('校园办事助手'));
 // 通达AI：无 data-source，高亮通达AI，标题与状态为通达AI/联网搜索已开启，本地不足再联网。
 assert.match(direct,/class="td-pill active" data-action="chat" data-id="affairs"><span class="dot"><\/span>通达AI<\/button>/);
 assert.match(direct,/class="td-pill" data-action="chat" data-id="life" data-source="gallery"><span class="dot"><\/span>校园生活助手<\/button>/);
 assert.match(direct,/class="td-pill" data-action="chat" data-id="study" data-source="gallery"><span class="dot"><\/span>校园学习助手<\/button>/);
 assert.match(direct,/class="td-pill" data-action="chat" data-id="affairs" data-source="gallery"><span class="dot"><\/span>校园办事助手<\/button>/);
 assert.match(direct,/<h2>通达AI<\/h2>/);
 assert.match(direct,/class="chat-status">联网搜索已开启/);
 assert.match(direct,/class="td-composer-hint">优先查知识库，不足时联网补充/);
 assert.equal(ctx.__directTitle,'通达AI');
 // 校园办事助手：带 gallery，只有它高亮，本地知识库模式。
 assert.match(affairs,/class="td-pill active" data-action="chat" data-id="affairs" data-source="gallery"><span class="dot"><\/span>校园办事助手<\/button>/);
 assert.match(affairs,/class="td-pill" data-action="chat" data-id="affairs"><span class="dot"><\/span>通达AI<\/button>/);
 assert.match(affairs,/<h2>校园办事助手<\/h2>/);
 assert.match(affairs,/class="chat-status local">本地知识库/);
 assert.match(affairs,/class="td-composer-hint">仅依据本地已审核资料回答/);
 assert.equal(ctx.__affairsTitle,'校园办事助手');
 // 校园生活助手与校园学习助手：同样走 gallery，本地知识库模式。
 assert.match(life,/class="td-pill active" data-action="chat" data-id="life" data-source="gallery"><span class="dot"><\/span>校园生活助手<\/button>/);
 assert.match(life,/<h2>校园生活助手<\/h2>/);
 assert.match(life,/class="chat-status local">本地知识库/);
 assert.match(study,/class="td-pill active" data-action="chat" data-id="study" data-source="gallery"><span class="dot"><\/span>校园学习助手<\/button>/);
 assert.match(study,/<h2>校园学习助手<\/h2>/);
 assert.match(study,/class="chat-status local">本地知识库/);
 // 团队工作台三个助手按钮同样进入助手团入口；自建助手保持原入口。
 assert.match(ctx.__quick,/data-action="chat" data-id="life" data-source="gallery">生活 · 打开校园生活助手/);
 assert.match(ctx.__quick,/data-action="chat" data-id="study" data-source="gallery">学习 · 打开校园学习助手/);
 assert.match(ctx.__quick,/data-action="chat" data-id="affairs" data-source="gallery">办事 · 打开校园办事助手/);
 assert.match(ctx.__quick,/data-action="chat" data-id="custom">/);
});

test('selecting the three assistants from ask-ai pills hides the back-to-gallery button',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#chat/affairs',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
currentProfile='student';
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'只依据资料',icon:'home',color:'teal'},
 {id:'study',name:'校园学习助手',status:'published',team:'t1',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'},
 {id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'补办证件、办事材料',rules:'只依据资料',icon:'brief',color:''}
],docs:[],audit:[],chats:{}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:'',search:{enabled:true,ready:true,mode:'local_first',identities:['admin','team','student']}};
location.hash='#chat/affairs';
globalThis.__direct=chat();
location.hash='#chat/life/gallery/ai';
globalThis.__life=chat();globalThis.__lifeFromAi=route().fromAi;globalThis.__lifeSource=route().source;
location.hash='#chat/study/gallery/ai';
globalThis.__study=chat();globalThis.__studyFromAi=route().fromAi;
location.hash='#chat/affairs/gallery/ai';
globalThis.__affairs=chat();globalThis.__affairsFromAi=route().fromAi;globalThis.__affairsTitle=pageTitle(route());
location.hash='#chat/life/gallery';
globalThis.__lifeFromGallery=chat();globalThis.__lifeFromGalleryFromAi=route().fromAi;
`,ctx);
 assert.doesNotMatch(ctx.__direct,/chat-back|返回找助手/);
 assert.equal(ctx.__lifeFromAi,true);assert.equal(ctx.__lifeSource,'gallery');
 assert.equal(ctx.__studyFromAi,true);
 assert.equal(ctx.__affairsFromAi,true);assert.equal(ctx.__affairsTitle,'校园办事助手');
 // 问 AI 页内选择三个助手：仍为四键与本地知识库布局，但不出现「返回找助手」。
 for(const [html,active] of [[ctx.__life,'life'],[ctx.__study,'study'],[ctx.__affairs,'affairs']]){
  assert.doesNotMatch(html,/chat-back|返回找助手/);
  assert.equal((html.match(/class="td-pill/g)||[]).length,4);
  assert.match(html,new RegExp('class="td-pill active" data-action="chat" data-id="'+active+'"'));
  assert.match(html,/class="chat-status local">本地知识库/);
 }
 assert.match(ctx.__life,/<h2>校园生活助手<\/h2>/);
 assert.match(ctx.__study,/<h2>校园学习助手<\/h2>/);
 assert.match(ctx.__affairs,/<h2>校园办事助手<\/h2>/);
 // 不带 /ai 的 gallery 路由（找助手卡片入口）仍保留「返回找助手」。
 assert.equal(ctx.__lifeFromGalleryFromAi,false);
 assert.match(ctx.__lifeFromGallery,/class="btn text small chat-back" href="#gallery"/);
 assert.match(ctx.__lifeFromGallery,/返回找助手/);
});

test('ask-ai switcher pills add the ai marker while gallery cards keep the plain gallery route',async()=>{
 const listeners={};
 const document={addEventListener(type,fn){(listeners[type]||=[]).push(fn)},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []},querySelector(){return null}};
 const location={hash:'#chat/affairs',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),ctx);
 const click=listeners.click[0];
 const target=(dataset,inPills)=>{
  const pills=inPills?{}:null;
  const el={dataset,closest(sel){if(sel==='[data-action]')return el;if(sel==='.td-assistants')return pills;return null}};
  return el;
 };
 await click({target:target({action:'chat',id:'life',source:'gallery'},true)});
 assert.equal(location.hash,'#chat/life/gallery/ai');
 location.hash='#chat/affairs';
 await click({target:target({action:'chat',id:'study',source:'gallery'},true)});
 assert.equal(location.hash,'#chat/study/gallery/ai');
 location.hash='#chat/affairs';
 await click({target:target({action:'chat',id:'affairs',source:'gallery'},true)});
 assert.equal(location.hash,'#chat/affairs/gallery/ai');
 location.hash='#chat/life/gallery';
 await click({target:target({action:'chat',id:'affairs'},true)});
 assert.equal(location.hash,'#chat/affairs');
 location.hash='#gallery';
 await click({target:target({action:'chat',id:'life',source:'gallery'},false)});
 assert.equal(location.hash,'#chat/life/gallery');
});

function chatPillVm(){
 let rendered='',renders=0;
 const app={set innerHTML(v){rendered=v;renders++}};
 const document={addEventListener(){},querySelectorAll(){return []},title:'',getElementById(id){return id==='app'?app:null}};
 const location={hash:'#chat/affairs',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:()=>new Promise(()=>{}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){},scrollTo(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
currentProfile='student';account=null;
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'',icon:'home',color:'teal'},
 {id:'study',name:'校园学习助手',status:'published',team:'t1',category:'学习资料',description:'学习',rules:'',icon:'book',color:'orange'},
 {id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'事务',rules:'',icon:'brief',color:''}
],docs:[],audit:[],chats:{},account:null};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',usedToday:0,configIssue:'',search:{enabled:true,ready:true,mode:'local_first',identities:['student']}};
`,ctx);
 return {ctx,rendered:()=>rendered,renders:()=>renders};
}

test('ask-ai pill switching reuses the cached conversation without a loading flash',()=>{
 const {ctx,rendered}=chatPillVm();
 vm.runInContext(`
const t='2026-12-21T10:00:00.000Z';
conversations=[
 {id:'conv-aff',agentId:'affairs',scope:'',title:'通达会话',updatedAt:t},
 {id:'conv-life',agentId:'life',scope:'gallery',title:'生活会话',updatedAt:t},
 {id:'conv-study',agentId:'study',scope:'gallery',title:'学习会话',updatedAt:t},
 {id:'conv-affg',agentId:'affairs',scope:'gallery',title:'办事会话',updatedAt:t}
];
rememberConversation('conv-aff',[{role:'user',text:'通达旧问题'},{role:'assistant',text:'通达旧回答',mode:'ai_general'}]);
rememberConversation('conv-life',[{role:'user',text:'生活缓存问题'},{role:'assistant',text:'生活缓存回答',mode:'ai_general'}]);
rememberConversation('conv-study',[{role:'user',text:'学习缓存问题'}]);
rememberConversation('conv-affg',[{role:'user',text:'办事缓存问题'}]);
activeConversationId='conv-aff';loadedConversationId='conv-aff';conversationMessages=[{role:'user',text:'通达旧问题'}];
lastChatRouteKey='chat/affairs/';
globalThis.__apiCalls=[];
api=async path=>{globalThis.__apiCalls.push(String(path));return {}};
location.hash='#chat/life/gallery/ai';
render();
globalThis.__after={loading:conversationLoading,loaded:loadedConversationId,active:activeConversationId,count:conversationMessages.length,first:conversationMessages[0]&&conversationMessages[0].text,calls:globalThis.__apiCalls.slice()};
`,ctx);
 const after=ctx.__after,html=rendered();
 // 命中缓存：一次渲染直接显示目标助手的会话，不出现加载占位，也不额外请求会话接口。
 assert.equal(after.loading,false);
 assert.equal(after.active,'conv-life');
 assert.equal(after.loaded,'conv-life');
 assert.equal(after.count,2);
 assert.equal(after.first,'生活缓存问题');
 assert.equal(after.calls.length,0);
 assert.match(html,/class="td-pill active" data-action="chat" data-id="life" data-source="gallery"/);
 assert.match(html,/生活缓存问题/);
 assert.match(html,/生活缓存回答/);
 assert.doesNotMatch(html,/正在加载对话|td-thread-loading/);
 assert.doesNotMatch(html,/通达旧问题/);
});

test('ask-ai pill switching shows the in-thread loading placeholder on a cache miss and caches the fetched messages',async()=>{
 const {ctx,rendered,renders}=chatPillVm();
 vm.runInContext(`
const t='2026-12-21T10:01:00.000Z';
conversations=[
 {id:'conv-aff',agentId:'affairs',scope:'',title:'通达会话',updatedAt:t},
 {id:'conv-life',agentId:'life',scope:'gallery',title:'生活会话',updatedAt:t}
];
rememberConversation('conv-aff',[{role:'user',text:'通达旧问题'}]);
activeConversationId='conv-aff';loadedConversationId='conv-aff';conversationMessages=[{role:'user',text:'通达旧问题'}];
lastChatRouteKey='chat/affairs/';
globalThis.__apiCalls=[];
api=async path=>{
 globalThis.__apiCalls.push(String(path));
 return {conversation:{id:'conv-life',agentId:'life',scope:'gallery',title:'生活会话',updatedAt:t,messages:[{role:'user',text:'生活新问题'},{role:'assistant',text:'生活新回答',mode:'ai_general'}]}};
};
location.hash='#chat/life/gallery/ai';
render();
globalThis.__loading={loading:conversationLoading,calls:globalThis.__apiCalls.slice()};
`,ctx);
 const loading=ctx.__loading;
 // 未命中缓存：先在对话区内显示加载占位（与正式对话区共用 .td-thread），再异步取回消息。
 assert.equal(loading.loading,true);
 assert.equal(loading.calls.length,1);
 assert.match(loading.calls[0],/^chat\/conversation\?id=conv-life$/);
 assert.match(rendered(),/class="td-thread td-thread-loading" role="status">正在加载对话…<\/div>/);
 assert.match(rendered(),/class="td-pill active" data-action="chat" data-id="life" data-source="gallery"/);
 await new Promise(r=>setTimeout(r,0));
 const afterLoad=vm.runInContext(`({loading:conversationLoading,loaded:loadedConversationId,texts:conversationMessages.map(m=>m.text),cached:(cachedConversationMessages('conv-life')||[]).map(m=>m.text)})`,ctx);
 assert.equal(afterLoad.loading,false);
 assert.equal(afterLoad.loaded,'conv-life');
 assert.equal(JSON.stringify(afterLoad.texts),JSON.stringify(['生活新问题','生活新回答']));
 assert.equal(JSON.stringify(afterLoad.cached),JSON.stringify(['生活新问题','生活新回答']));
 assert.equal(renders(),2);
 assert.match(rendered(),/生活新问题/);
 assert.doesNotMatch(rendered(),/正在加载对话|td-thread-loading/);
 // 再切回通达AI：使用已有缓存，一次渲染完成，不再请求接口。
 vm.runInContext(`location.hash='#chat/affairs';render();`,ctx);
 assert.equal(renders(),3);
 assert.equal(ctx.__apiCalls.length,1);
 assert.equal(vm.runInContext('conversationLoading',ctx),false);
 assert.match(rendered(),/通达旧问题/);
 assert.doesNotMatch(rendered(),/正在加载对话|td-thread-loading/);
});

test('chat page prefetches the other assistants latest conversations into the cache',async()=>{
 const {ctx,rendered}=chatPillVm();
 vm.runInContext(`
const t='2026-12-21T10:02:00.000Z';
conversations=[
 {id:'conv-aff',agentId:'affairs',scope:'',title:'通达会话',updatedAt:t},
 {id:'conv-life',agentId:'life',scope:'gallery',title:'生活会话',updatedAt:t},
 {id:'conv-study',agentId:'study',scope:'gallery',title:'学习会话',updatedAt:t},
 {id:'conv-affg',agentId:'affairs',scope:'gallery',title:'办事会话',updatedAt:t}
];
rememberConversation('conv-aff',[{role:'user',text:'通达旧问题'}]);
activeConversationId='conv-aff';loadedConversationId='conv-aff';conversationMessages=[{role:'user',text:'通达旧问题'}];
lastChatRouteKey='chat/affairs/';
globalThis.__apiCalls=[];
api=async path=>{
 globalThis.__apiCalls.push(String(path));
 const id=decodeURIComponent(String(path).split('id=')[1]||'');
 return {conversation:{id,updatedAt:t,messages:[{role:'user',text:'预取-'+id}]}};
};
render();
`,ctx);
 await new Promise(r=>setTimeout(r,0));
 const calls=ctx.__apiCalls.slice().sort();
 assert.equal(JSON.stringify(calls),JSON.stringify(['chat/conversation?id=conv-affg','chat/conversation?id=conv-life','chat/conversation?id=conv-study']));
 const cached=vm.runInContext(`({
  life:(cachedConversationMessages('conv-life')||[]).map(m=>m.text),
  study:(cachedConversationMessages('conv-study')||[]).map(m=>m.text),
  affg:(cachedConversationMessages('conv-affg')||[]).map(m=>m.text)
 })`,ctx);
 assert.equal(JSON.stringify(cached.life),JSON.stringify(['预取-conv-life']));
 assert.equal(JSON.stringify(cached.study),JSON.stringify(['预取-conv-study']));
 assert.equal(JSON.stringify(cached.affg),JSON.stringify(['预取-conv-affg']));
 // 预取完成后点击对应胶囊：直接命中缓存，不再请求接口，也不出现加载占位。
 vm.runInContext(`location.hash='#chat/life/gallery/ai';render();`,ctx);
 await new Promise(r=>setTimeout(r,0));
 assert.equal(ctx.__apiCalls.length,3);
 assert.equal(vm.runInContext('conversationLoading',ctx),false);
 assert.equal(vm.runInContext('loadedConversationId',ctx),'conv-life');
 assert.match(rendered(),/预取-conv-life/);
 assert.doesNotMatch(rendered(),/正在加载对话|td-thread-loading/);
 // 重复渲染不会重复预取。
 vm.runInContext('render();',ctx);
 await new Promise(r=>setTimeout(r,0));
 assert.equal(ctx.__apiCalls.length,3);
});

test('switching ask-ai pills after a new conversation opens the latest conversation of the target assistant',async()=>{
 const listeners={};
 let rendered='';
 const app={set innerHTML(v){rendered=v}};
 const document={addEventListener(type,fn){(listeners[type]||=[]).push(fn)},getElementById(id){return id==='app'?app:{innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []},querySelector(){return null}};
 const location={hash:'#chat/affairs',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
function cityDiscovery(){return ''}
currentProfile='student';account=null;
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'',icon:'home',color:'teal'},
 {id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'事务',rules:'',icon:'brief',color:''}
],docs:[],audit:[],chats:{},account:null};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',usedToday:0,configIssue:'',search:{enabled:true,ready:true,mode:'local_first',identities:['student']}};
const t='2026-12-21T10:03:00.000Z';
conversations=[
 {id:'conv-aff',agentId:'affairs',scope:'',title:'通达会话',updatedAt:t},
 {id:'conv-life',agentId:'life',scope:'gallery',title:'生活会话',updatedAt:t}
];
rememberConversation('conv-life',[{role:'user',text:'生活最近问题'},{role:'assistant',text:'生活最近回答',mode:'ai_general'}]);
newChatIntent=true;pinnedConversation=false;activeConversationId=null;loadedConversationId='';conversationMessages=[];
globalThis.__apiCalls=[];api=async path=>{globalThis.__apiCalls.push(String(path));return {}};
`,ctx);
 const click=listeners.click[0];
 const el={dataset:{action:'chat',id:'life',source:'gallery'},closest(sel){if(sel==='[data-action]')return el;if(sel==='.td-assistants')return {};return null}};
 await click({target:el});
 assert.equal(location.hash,'#chat/life/gallery/ai');
 assert.equal(vm.runInContext('newChatIntent',ctx),false);
 assert.equal(vm.runInContext('pinnedConversation',ctx),false);
 vm.runInContext('render()',ctx);
 const after=vm.runInContext('({active:activeConversationId,loaded:loadedConversationId,texts:conversationMessages.map(m=>m.text),loading:conversationLoading})',ctx);
 assert.equal(after.active,'conv-life');
 assert.equal(after.loaded,'conv-life');
 assert.equal(JSON.stringify(after.texts),JSON.stringify(['生活最近问题','生活最近回答']));
 assert.equal(after.loading,false);
 assert.match(rendered,/class="td-pill active" data-action="chat" data-id="life" data-source="gallery"/);
 assert.match(rendered,/生活最近问题/);
 assert.doesNotMatch(rendered,/正在加载对话|td-thread-loading|chat-welcome/);
});

test('chat layout keeps a fixed viewport height and an elastic in-thread loading placeholder',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../dist/styles.css'),'utf8');
 assert.match(css,/\.td-shell\.on-ai\{height:100vh;height:100dvh;overflow:hidden\}/);
 assert.match(css,/\.td-shell\.on-ai \.td-main-ai\{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow:hidden\}/);
 assert.match(css,/\.td-ai-wrap\.in-chat\{overflow:hidden;padding:22px 24px 24px\}/);
 assert.match(css,/\.td-ai-wrap\.in-chat>\.td-assistants,[^{]*\.td-composer-wrap\{flex:none\}/);
 assert.match(css,/\.td-thread\{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:18px;margin:8px 0 22px;overflow-y:auto;padding-right:4px\}/);
 assert.match(css,/\.td-thread-loading\{align-items:center;justify-content:center;color:var\(--muted\);font-size:14px\}/);
 assert.doesNotMatch(css,/\.td-thread\{[^}]*max-height:calc\(100vh - 300px\)/);
});
