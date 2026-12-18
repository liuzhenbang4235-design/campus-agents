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
 const chat=await request('chat',{agentId:'life',question:'有没有二手高数教材'});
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
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:''};
state={version:2,agents:[{id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''}],docs:[{id:'d1',title:'学生证补办',status:'approved',agent:'affairs',owner:'student',source:'学生工作处',date:'2026-09-23',content:'c',chunkCount:1}],audit:[],chats:{'student:affairs':[{role:'assistant',text:'补办需要照片。\\nhttps://xgc.nytdc.edu.cn/guide',mode:'retrieval',sources:[{citation:1,title:'学生证补办',docId:'d1'},{citation:2,sourceType:'campus_board',listingId:'L1',title:'接摄影',display:'接摄影'}]}],'admin:affairs':[{role:'assistant',text:'补办需要照片。',mode:'retrieval',sources:[{citation:1,title:'学生证补办',docId:'d1'}]}]}};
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
 assert.equal(ctx.__page,'board');
 const home=ctx.__home;
 assert.match(home,/互助通达/);
 assert.match(home,/助手团/);
 assert.match(home,/data-action="auth-open">登录</);
 assert.doesNotMatch(home,/8 位数字学号/);
 assert.doesNotMatch(home,/设计预览/);
 assert.doesNotMatch(home,/8—12/);
 assert.match(home,/同学们发布的求助信息/);
 assert.match(home,/more-menu/);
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
 assert.match(home,/校园助手<\/a>/);
 assert.match(home,/href="#gallery"/);
 assert.match(home,/href="#upload"/);
 assert.match(home,/class="menu-square"/);
 assert.match(home,/aria-expanded="false"/);
 assert.match(home,/aria-label="打开菜单"/);
 assert.match(home,/同学互助/);
 assert.match(home,/问同学，或问校园助手。/);
 assert.match(home,/href="#home"/);
 assert.doesNotMatch(home,/sidebar is-open|menu-open/);
 assert.doesNotMatch(home,/团队工作台|审核管理|重置演示数据|本地资料问答|CAMPUS AGENTS|MUTUAL AID/);
 assert.doesNotMatch(home,/<label for="profile">演示身份<\/label>/);
 const chat=ctx.__chat;
 assert.match(chat,/chat-layout solo/);
 assert.doesNotMatch(chat,/cloud-consent|已审核知识库|火山方舟|我同意将当前问题/);
 assert.match(chat,/id="chat-form"/);
 assert.match(chat,/https:\/\/xgc\.nytdc\.edu\.cn\/guide/);
 assert.match(chat,/是否开聊/);
 assert.doesNotMatch(chat,/豆包已接上|还没接上云端|份已审核资料|查看来源|Enter 发送|Shift \+ Enter|今日云端调用/);
 const team=ctx.__team;
 assert.match(team,/团队工作台/);
 assert.match(team,/校集团队/);
 assert.doesNotMatch(team,/周同学|学习互助组|校园共创组/);
 assert.doesNotMatch(team,/审核管理/);
 assert.doesNotMatch(team,/校园共创平台/);
 assert.doesNotMatch(team,/重置演示数据/);
 assert.match(ctx.__admin,/重置演示数据/);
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
 assert.match(ctx.__adminChat,/已审核知识库/);
 assert.match(ctx.__adminChat,/份已审核资料/);
 assert.match(ctx.__adminChat,/查看来源/);
 assert.match(ctx.__adminChat,/Enter 发送/);
 assert.doesNotMatch(ctx.__adminChat,/今日云端调用|次（本机限制）/);
 assert.match(ctx.__adminChat,/豆包已接上/);
 assert.doesNotMatch(ctx.__adminChat,/cloud-consent/);
 const board=ctx.__board;
 assert.match(board,/class="board-page"/);
 assert.match(board,/class="panel board-list"/);
 assert.match(board,/id="board-list"/);
 assert.match(board,/>正在生效</);
 assert.match(board,/href="#help"/);
 assert.match(board,/去「求助通达」发布一条/);
 assert.doesNotMatch(board,/class="panel board-register"|id="board-form"|id="board-inbox"/);
 assert.doesNotMatch(board,/class="panel board-ask"|id="board-ask-form"|>问别人</);
 assert.match(ctx.__help,/class="nav-link active" href="#help" aria-current="page"/);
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
 assert.match(ctx.__mine,/class="nav-link active" href="#mine" aria-current="page"/);
});

test('one team member sees life, affairs and study without a second identity',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){},scrollTop:0}},querySelectorAll(){return []}};
 const location={hash:'#team',origin:'http://127.0.0.1:4173'};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location,history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}},cityDiscovery:()=>''});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
state={version:2,agents:[
 {id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'生活',rules:'只依据资料',icon:'home',color:'teal'},
 {id:'study',name:'学长学姐学习库',status:'published',team:'t2',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'},
 {id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''},
 {id:'freshman',name:'新生入学助手',status:'pending',team:'t1',category:'校园生活',description:'新生',rules:'只根据指南',icon:'home',color:'teal'}
],docs:[{id:'d2',title:'课程复习建议',status:'approved',agent:'study',owner:'team',source:'校集团队',date:'2026-09-23',content:'c',chunkCount:1},{id:'d3',title:'学生证补办',status:'approved',agent:'affairs',owner:'student',source:'校集团队',date:'2026-09-23',content:'c',chunkCount:1}],audit:[],chats:{}};
ai={ready:true,verified:true,provider:'doubao',enabled:true,hasKey:true,model:'ep-demo',dailyLimit:50,usedToday:1,configIssue:''};
currentProfile='team';location.hash='#team';
globalThis.__team=shell(team());
location.hash='#gallery';
globalThis.__home=gallery();
location.hash='#upload';
globalThis.__upload=upload();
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
 assert.match(team,/校集团队 <span>\/ 团队工作台/);
 assert.match(team,/打开校园生活助手/);
 assert.match(team,/打开校园办事助手/);
 assert.match(team,/打开学长学姐学习库/);
 assert.match(team,/待处理草稿 1/);
 assert.match(team,/新生入学助手/);
 assert.match(team,/图书馆几点开放/);
 assert.match(team,/校园一卡通丢了怎么办/);
 assert.match(team,/课程复习怎么安排/);
 assert.match(team,/贡献资料/);
 assert.match(team,/class="eyebrow">一个入口</);
 assert.match(team,/生活、办事和学习都在这个工作台/);
 assert.match(team,/class="team-guide"/);
 assert.match(team,/生活、办事和学习<\/h2>/);
 assert.match(team,/同一支校集团队维护这三类助手/);
 assert.match(team,/生活 · 打开校园生活助手/);
 assert.match(team,/办事 · 打开校园办事助手/);
 assert.match(team,/学习 · 打开学长学姐学习库/);
 const lifeAt=team.indexOf('生活 · 打开校园生活助手');
 const affairsAt=team.indexOf('办事 · 打开校园办事助手');
 const studyAt=team.indexOf('学习 · 打开学长学姐学习库');
 assert.ok(lifeAt>=0&&lifeAt<affairsAt&&affairsAt<studyAt);
 assert.match(team,/生活、办事和学习助手都可以提交。/);
 assert.doesNotMatch(team,/优先交给本组|本组优先|切换组别|交给生活、办事或学习/);
 assert.doesNotMatch(team,/周同学|学习互助组|校园共创组|校园共创平台|审核管理|切换为校园共创组成员|切换为学习互助组成员|后台按当前演示身份/);
 assert.match(ctx.__home,/校集团队一个入口，负责生活、办事和学习/);
 assert.match(ctx.__home,/生活、办事和学习，在同一工作台/);
 assert.match(ctx.__home,/进入团队工作台/);
 assert.match(ctx.__upload,/生活、办事和学习助手都可以提交/);
 assert.match(ctx.__upload,/学生证补办材料，或课程复习方法/);
 assert.doesNotMatch(ctx.__upload,/优先交给本组/);
 assert.match(ctx.__chat,/已审核知识库/);
 assert.match(ctx.__chat,/贡献资料/);
 assert.match(ctx.__chat,/团队资料在本机/);
 assert.doesNotMatch(ctx.__chat,/豆包已接上|Enter 发送|知识库和检索保存在本机|<div class="banner">|今日云端调用/);
 assert.match(ctx.__lock,/切换为校集团队成员/);
 assert.equal((ctx.__lock.match(/data-action="switch"/g)||[]).length,1);
 assert.doesNotMatch(ctx.__lock,/切换为校园共创组成员|切换为学习互助组成员/);
 assert.match(ctx.__adminSelect,/校集团队 · 陈同学/);
 assert.doesNotMatch(ctx.__adminSelect,/周同学|学习互助组|校园共创/);
 assert.equal((ctx.__studentSelect.match(/<option /g)||[]).length,3);
 assert.doesNotMatch(ctx.__studentChat,/豆包已接上|豆包已接入|豆包已连接|份已审核资料|Enter 发送|已审核知识库|<div class="banner">|今日云端调用/);
 assert.doesNotMatch(ctx.__studentChat,/model-chip|模型已连接|配置模型/);
 assert.match(ctx.__studentChat,/chat-layout solo/);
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
 {id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''},
 {id:'study',name:'学长学姐学习库',status:'published',team:'t1',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'}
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
 assert.match(ctx.__affairsGalleryShell,/class="nav-link active quiet nav-section" href="#gallery"/);
 assert.doesNotMatch(ctx.__affairsGalleryShell,/class="nav-link active" href="#chat\/affairs"/);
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
 assert.match(life,/通达附近有什么吃的/);
 assert.equal(ctx.__cityCalls,0);
 assert.match(affairs,/办事历史消息/);
 assert.doesNotMatch(affairs,/生活历史消息|学习历史消息/);
 assert.match(affairs,/办事草稿/);
 assert.doesNotMatch(affairs,/生活草稿/);
 assert.match(affairs,/办事错误/);
 assert.doesNotMatch(affairs,/生活错误/);
 assert.match(affairs,/<h2>校园办事助手<\/h2>/);
 assert.doesNotMatch(affairs,/id="chat-agent"/);
 assert.match(study,/学习历史消息/);
 assert.doesNotMatch(study,/生活历史消息|办事历史消息/);
 assert.match(study,/课程复习怎么安排/);
 assert.doesNotMatch(study,/id="chat-agent"/);
 assert.equal(ctx.__lifeTitle,'校园生活助手');
 assert.equal(ctx.__affairsTitle,'校园办事助手');
 assert.equal(ctx.__studyTitle,'学长学姐学习库');
 assert.equal(ctx.__ghostTitle,'校园助手');
 assert.match(ctx.__ghost,/助手暂不可用/);
 const breadcrumb=html=>{const m=html.match(/<div class="breadcrumb">([\s\S]*?)<\/div>/);return m?m[1]:''};
 assert.match(breadcrumb(ctx.__lifeShell),/校园生活助手/);
 assert.match(breadcrumb(ctx.__affairsShell),/校园办事助手/);
 assert.match(ctx.__lifeShell,/class="nav-link active quiet nav-section" href="#gallery"/);
 assert.doesNotMatch(ctx.__lifeShell,/class="nav-link active" href="#chat\/affairs"/);
 assert.match(ctx.__affairsShell,/class="nav-link active" href="#chat\/affairs"/);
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
 assert.match(css,/\.help-page \.board-register\.panel\{[^}]*background:#fff/);
 assert.match(css,/\.sidebar \.nav-link\.active\{[^}]*inset 3px 0 0 #d9f887/);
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
 assert.match(help,/class="nav-link active" href="#help" aria-current="page"/);
 assert.doesNotMatch(help,/id="board-form"|id="board-ask-form"|id="board-list"/);
 assert.doesNotMatch(help,/演示身份|id="profile"|data-action="switch"|普通学生|校集团队|平台管理员|切换管理员/);
 assert.equal(ctx.__select,'');
 assert.doesNotMatch(ctx.__lock,/data-action="switch"|切换为管理员/);
 assert.match(ctx.__lock,/公开访问不提供演示身份/);
 assert.match(html,/class="sidebar"/);
 assert.match(html,/aria-label="主导航"/);
});

test('board, help and mine routes are wired for the split pages',()=>{
 const app=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
 assert.match(app,/help:'求助通达'/);
 assert.match(app,/mine:'我的求助'/);
 assert.match(app,/help:helpPage/);
 assert.match(app,/mine:myRequestsPage/);
 assert.match(app,/\['board','help','mine'\]\.includes\(r\.page\)/);
 assert.match(app,/pages\[pageNow\]\(\)/);
 assert.match(app,/!\['board','help','mine'\]\.includes\(route\(\)\.page\)/);
 assert.match(app,/page==='board'\|\|page==='help'\|\|page==='mine'\)boardNeedsRefresh=true/);
 assert.match(app,/if\(page&&\['home','gallery','board','help','mine','chat','upload','team','admin'\]\.includes\(page\)\)/);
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
 {id:'affairs',name:'校园办事助手',status:'published',team:'t1',category:'学校事务',description:'办事',rules:'只依据资料',icon:'brief',color:''},
 {id:'study',name:'学长学姐学习库',status:'published',team:'t1',category:'学习资料',description:'学习',rules:'引用经验',icon:'book',color:'orange'}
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

function shanghaiParts(ms){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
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
 for(const [body,type,ext] of [[gif,'image/gif','gif'],[webp,'image/webp','webp'],[jpg,'image/jpeg','jpg']]){
  const sniffed=await send('board/image',{method:'POST',body,headers:{'Content-Type':type}});
  assert.equal(sniffed.status,200);
  assert.match(sniffed.image.url,new RegExp('\\.'+ext+'$'));
  assert.equal(JSON.stringify(sniffed).includes(dir),false);
 }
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
 assert.match(junk.error,/JPEG|PNG|WebP|GIF/);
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

test('image uploads per hour stay capped but allow more than one photo per post',async t=>{
 const {BOARD_IMAGE_UPLOADS_PER_HOUR}=require('../lib/backend.cjs');
 assert.equal(BOARD_IMAGE_UPLOADS_PER_HOUR,300);
 const {request,send}=await setup(t);
 await request('auth/register',{studentId:'20261221',password:'secret12',displayName:'限额'});
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
 for(let i=0;i<BOARD_IMAGE_UPLOADS_PER_HOUR;i++){
  const uploaded=await send('board/image',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});
  assert.equal(uploaded.status,200,'upload '+(i+1));
 }
 const blocked=await send('board/image',{method:'POST',body:png,headers:{'Content-Type':'image/png'}});
 assert.equal(blocked.status,429);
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
