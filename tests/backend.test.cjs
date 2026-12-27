const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createApp}=require('../lib/backend.cjs');
const {retrieve,chunks,canteenMenuIntent,currentTimeIntent}=require('../lib/retrieval.cjs');
const {generate}=require('../lib/provider.cjs');
const {normalizeSearchConfig,applySearchEnv}=require('../lib/websearch.cjs');
const seed=require('../lib/seed.json');
async function setup(t,fetchImpl,extra={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-test-'));
 const opts={dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json'),fetchImpl,...extra};
 const app=createApp(opts);await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;let cookie='';
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));const resolved=path.resolve(dir);assert.ok(resolved.startsWith(path.join(os.tmpdir(),'campus-agent-test-')));fs.rmSync(resolved,{recursive:true,force:true})});
 async function request(route,body,headers={}){const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),Cookie:cookie,...headers},body:body?JSON.stringify(body):undefined});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();return {status:res.status,...data}}
 return {request,base,opts,dir,app,getCookie:()=>cookie};
}
const modelResponse=(answer='示例学生证补办需要照片和申请表。[1]',citations=[1])=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({answer,citations})}}],usage:{total_tokens:80}}),{status:200});
// 模拟 OpenAI 兼容接口的流式响应：把完整 JSON 正文切成多个 delta，再发结束帧。
const sseResponse=(content,size=6,finish='stop')=>{
 const encoder=new TextEncoder(),frames=[];
 for(let i=0;i<content.length;i+=size)frames.push('data: '+JSON.stringify({choices:[{delta:{content:content.slice(i,i+size)},finish_reason:null}]})+'\n\n');
 frames.push('data: '+JSON.stringify({choices:[{delta:{},finish_reason:finish}]})+'\n\n');
 frames.push('data: [DONE]\n\n');
 return new Response(new ReadableStream({start(controller){for(const frame of frames)controller.enqueue(encoder.encode(frame));controller.close()}}),{status:200,headers:{'Content-Type':'text/event-stream'}});
};
async function enable(request,limit=50){await request('session',{profile:'admin'});const r=await request('config',{model:'ep-test-only',apiKey:'test-key-not-real',enabled:true,dailyLimit:limit,consent:true});assert.equal(r.status,200)}
const webSearchConfig={enabled:true,provider:'bocha',apiKey:'search-test-key',mode:'web_first',agents:['affairs'],identities:['admin','team'],timeoutMs:8000,maxResults:4,campusQueryMode:'single',officialDomains:['nytdc.edu.cn']};
const searchResponse=rows=>new Response(JSON.stringify({code:200,data:{webPages:{value:rows}}}),{status:200});
const weatherPayload=()=>({msg:'success',code:0,data:{real:{station:{code:'lDhJo',province:'江苏省',city:'扬州',url:'/publish/forecast/AJS/yangzhou.html'},publish_time:'2026-12-09 16:50',weather:{temperature:4.3,humidity:81,rain:0,feelst:2.4,info:'-'},wind:{direct:'西北风',power:'微风'},sunriseSunset:{sunrise:'2026-12-09 06:51',sunset:'2026-12-09 16:57'}},predict:{publish_time:'2026-12-09 12:00',detail:[{date:'2026-12-09',day:{weather:{info:'阴',temperature:'7'},wind:{direct:'北风',power:'微风'}},night:{weather:{info:'小雨',temperature:'2'},wind:{direct:'北风',power:'微风'}}},{date:'2026-12-10',day:{weather:{info:'阴',temperature:'8'},wind:{direct:'西北风',power:'微风'}},night:{weather:{info:'多云',temperature:'0'},wind:{direct:'东北风',power:'微风'}}},{date:'2026-12-11',day:{weather:{info:'阴',temperature:'10'},wind:{direct:'东北风',power:'微风'}},night:{weather:{info:'多云',temperature:'3'},wind:{direct:'东北风',power:'微风'}}},{date:'2026-12-12',day:{weather:{info:'阴',temperature:'11'},wind:{direct:'东风',power:'微风'}},night:{weather:{info:'小雨',temperature:'7'},wind:{direct:'东风',power:'微风'}}}]},air:{text:'优',aqi:34}}});

test('chunking retains final text and filters unapproved, offline and other agent documents',()=>{
 const doc={id:'long',agent:'a',title:'打印指南',content:'打印资料。'.repeat(400)+'末尾唯一内容',status:'approved',cloudAllowed:true};
 assert.ok(chunks(doc).at(-1).excerpt.endsWith('末尾唯一内容'));
 const found=retrieve([doc,{...doc,id:'pending',status:'pending'},{...doc,id:'other',agent:'b'},{...doc,id:'offline',status:'offline'},{...doc,id:'private',cloudAllowed:false}],'a','打印');
 assert.ok(found.length);assert.ok(found.every(s=>s.docId==='long'));assert.deepEqual(retrieve([doc],'a','宇宙黑洞'),[]);
});
test('a directory answer retains the event name and its classification across a former hard boundary',()=>{
 const row='85. 全国大学生职业规划大赛；C类；招生就业处；教务处（创新创业学院）。';
 const prefix=('目录背景说明。'.repeat(100)+'\n');
 const doc={id:'catalog',agent:'study',title:'2025竞赛目录',content:prefix+row+'\n'+('其他说明。'.repeat(100)),status:'approved',cloudAllowed:true};
 const hits=retrieve([doc],'study','全国大学生职业规划大赛属于哪一类竞赛？');
 assert.ok(hits.some(s=>s.excerpt.includes(row)),'The cited excerpt must include both the full name and category');
 assert.ok(chunks(doc).filter(c=>c.excerpt.includes('全国大学生职业规划')).every(c=>c.excerpt.includes(row)),'An indexed event name must not lose its classification at a chunk boundary');
 assert.ok(chunks(doc).every(c=>c.excerpt.length<=720));
});
test('unbroken long content remains bounded and keeps every character through overlapping chunks',()=>{
 const content=Array.from({length:2001},(_,i)=>String.fromCharCode(0x4e00+i)).join('');
 const parts=chunks({id:'long',title:'连续内容',content});
 assert.ok(parts.every(c=>c.excerpt.length<=720));
 assert.ok(parts.at(-1).excerpt.endsWith(content.slice(-100)));
 for(let i=0;i<content.length;i++)assert.ok(parts.some(c=>c.excerpt.includes(content[i])));
});
test('a specific form name survives a colloquial question with little exact wording overlap',()=>{
 const doc={id:'offsite',agent:'affairs',title:'外出毕设申请材料',content:'填写接收单位、研究课题和校内导师意见。',status:'approved',cloudAllowed:true};
 const question='去外面做毕设需要准备什么';
 assert.equal(retrieve([doc],'affairs',question)[0]?.docId,'offsite');
 assert.deepEqual(retrieve([doc],'affairs','外面有没有好吃的餐馆'),[]);
});
test('unconfigured service returns real local results without any model call',async t=>{
 const {request}=await setup(t,()=>{throw Error('must not call')});const r=await request('chat',{agentId:'affairs',question:'学生证怎么补办？'});
 assert.equal(r.status,200);assert.equal(r.message.mode,'retrieval');assert.equal(r.message.sources[0].docId,'d3');assert.equal(r.ai.usedToday,0);
 assert.match(r.message.text,/还没接上云端模型/);
 assert.match(r.message.text,/• .*学生证/);
 assert.doesNotMatch(r.message.text,/尚未启用云端模型 API/);
 assert.doesNotMatch(r.message.text,/\n\n\[1\] /);
 // Avoid date stacking in the student-facing retrieval summary.
 assert.doesNotMatch(r.message.text,/入库于|采集日期|查询时间/);
});
test('unconfigured retrieval summary stays readable and light on dates',async t=>{
 const {request}=await setup(t,()=>{throw Error('must not call')});
 const r=await request('chat',{agentId:'affairs',question:'学生证怎么补办？'});
 assert.equal(r.message.mode,'retrieval');
 assert.match(r.message.text,/资料里和这个问题相关的是这些/);
 assert.doesNotMatch(r.message.text,/供你参考|根据提供的资料|根据已审核资料|可参考以下内容/);
 assert.match(r.message.text,/• /);
 assert.match(r.message.text,/请再核对官方最新通知/);
 if(r.message.sources[0].date)assert.ok(!r.message.text.includes(r.message.sources[0].date),'student summary should not stack source dates');
 assert.doesNotMatch(r.message.text,/(请再核对官方最新通知.*){2}/s);
});
test('retrieval bullets keep titles without exposing source URLs',async t=>{
 const {request,opts}=await setup(t,()=>{throw Error('must not call')});
 const up=await request('action',{action:'upload',agent:'affairs',title:'证卡补办链接说明',source:'演示官网',content:'学生证补办可先在示例窗口提交申请，再到服务中心领取。',sourceUrl:'https://example.com/campus/student-id',publishedAt:'2026-09-01',collectedAt:'2026-09-20',sourceKind:'official',cloudAllowed:true});
 const d=up.state.docs.find(x=>x.title==='证卡补办链接说明');
 await request('session',{profile:'admin'});
 assert.equal((await request('action',{action:'review',kind:'doc',id:d.id,decision:'approve',reason:'来源清楚，可以入库'})).status,200);
 await request('session',{profile:'student'});
 const r=await request('chat',{agentId:'affairs',question:'证卡补办链接说明怎么弄'});
 assert.equal(r.message.mode,'retrieval');
 assert.match(r.message.text,/• .*证卡补办链接说明/);
 assert.doesNotMatch(r.message.text,/https:\/\/example\.com\/campus\/student-id/);
 assert.match(r.message.text,/请再核对官方最新通知/);
});
test('greetings give local guidance without pretending the model was contacted',async t=>{
 const {request}=await setup(t,()=>{throw Error('must not call')});const r=await request('chat',{agentId:'affairs',question:'你好'});
 assert.equal(r.message.mode,'local');assert.match(r.message.text,/我是通达AI/);assert.equal(r.ai.usedToday,0);
});
test('direct 通达AI identity uses 通达AI while gallery 校园办事助手 keeps its own name',async t=>{
 const {request}=await setup(t,()=>{throw Error('must not call')});
 const direct=await request('chat',{agentId:'affairs',question:'你是谁'});
 assert.equal(direct.message.mode,'local');
 assert.match(direct.message.text,/^我是通达AI，负责校园生活、办事和学习问答。/);
 const gallery=await request('chat',{agentId:'affairs',question:'你是谁',scope:'gallery'});
 assert.equal(gallery.message.mode,'local');
 assert.match(gallery.message.text,/^我是校园办事助手，负责/);
});
test('configured greetings call the cloud model and return its actual reply without invented citations',async t=>{
 let calls=0;const {request}=await setup(t,async()=>{calls++;return modelResponse('你好，我是通达AI，有什么可以帮你？',[])});
 await enable(request);assert.equal((await request('chat',{agentId:'affairs',question:'你好'})).status,400);
 const r=await request('chat',{agentId:'affairs',question:'你好',cloudConsent:true});
 assert.equal(calls,1);assert.equal(r.message.mode,'ai_general');assert.equal(r.message.text,'你好，我是通达AI，有什么可以帮你？');assert.deepEqual(r.message.sources,[]);assert.equal(r.ai.verified,true);
});
test('API key names cannot be saved as model IDs and never count as verified connections',async t=>{
 const {request}=await setup(t);await request('session',{profile:'admin'});
 const r=await request('config',{model:'apikey-example-name',apiKey:'fake-test-key',enabled:true,dailyLimit:50,consent:true});
 assert.equal(r.status,400);assert.match(r.error,/model 字段/);const state=await request('config');assert.equal(state.ai.verified,false);assert.equal(state.ai.hasKey,false);
});
test('generic campus wording does not pull an unrelated library document into a printing answer',()=>{
 const d={id:'printing',agent:'life',title:'校园打印',content:'校园打印在服务台办理。',cloudAllowed:true,status:'approved'};
 assert.deepEqual(retrieve([...seed.docs,d],'life','校园打印').map(x=>x.docId),['printing']);
});
test('server owns review status; student cannot approve and pending records are not retrieved',async t=>{
 const {request,opts}=await setup(t);const upload=await request('action',{action:'upload',agent:'life',title:'打印指南',source:'虚构',content:'打印需要交给示例服务台。',cloudAllowed:true,status:'approved',owner:'admin'});
 const d=upload.state.docs.find(d=>d.title==='打印指南');assert.equal(d.status,'pending');assert.equal(d.owner,'demo:student');
 assert.equal((await request('action',{action:'review',kind:'doc',id:d.id,decision:'approve'})).status,403);
 assert.equal((await request('chat',{agentId:'life',question:'打印'})).message.mode,'no_evidence');
 await request('session',{profile:'admin'});assert.equal((await request('action',{action:'review',kind:'doc',id:d.id,decision:'approve',reason:'来源清楚，可以入库'})).status,200);
 assert.equal((await request('chat',{agentId:'life',question:'打印'})).message.sources[0].docId,d.id);
 const reopened=createApp(opts);assert.equal(reopened.stateFor('student').docs.find(x=>x.id===d.id).status,'approved');
 await request('action',{action:'offline',kind:'doc',id:d.id});const after=await request('chat',{agentId:'life',question:'打印'});assert.equal(after.message.mode,'no_evidence');assert.ok(!JSON.stringify(after.state.chats).includes('打印需要交给'));
});
test('one team identity maintains life, affairs and study agents; students cannot edit them',async t=>{
 const {request}=await setup(t);
 let r=await request('session',{profile:'team2'});assert.equal(r.status,400);
 await request('session',{profile:'team'});
 r=await request('action',{action:'saveAgent',id:'study',name:'校园学习助手',description:'找到课程学习方法与复习建议，让每一份经验都有迹可循。',rules:'引用已授权的学习经验；区分经验分享与官方要求。',category:'学习资料'});
 assert.equal(r.status,200);assert.equal(r.state.agents.find(a=>a.id==='study').team,'t1');assert.equal(r.state.agents.find(a=>a.id==='study').status,'draft');
 assert.ok(r.state.agents.some(a=>a.id==='life'&&a.team==='t1'));assert.ok(r.state.agents.some(a=>a.id==='affairs'));assert.ok(r.state.agents.some(a=>a.id==='freshman'));
 r=await request('action',{action:'saveAgent',name:'测试助手',description:'测试说明',rules:'只引用资料',category:'校园生活'});const a=r.state.agents.find(a=>a.name==='测试助手');assert.equal(a.status,'draft');assert.equal(a.team,'t1');
 await request('session',{profile:'student'});r=await request('action',{action:'saveAgent',id:a.id,name:'篡改',description:'修改',rules:'修改',category:'校园生活'});assert.equal(r.status,403);
 assert.ok(!(await request('state')).state.agents.some(x=>x.id===a.id));await request('session',{profile:'team'});await request('action',{action:'submitAgent',id:a.id});await request('session',{profile:'admin'});assert.equal((await request('action',{action:'review',kind:'agent',id:a.id,decision:'approve',reason:'规则清楚，可以上线'})).status,200);await request('session',{profile:'student'});assert.equal((await request('state')).state.agents.find(x=>x.id===a.id).status,'published');
});
test('a stored second team folds into the single team id',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-test-'));
 const dataDir=path.join(dir,'data');fs.mkdirSync(dataDir);
 const store=structuredClone(seed);store.agents.find(a=>a.id==='study').team='t2';store.docs.find(d=>d.id==='d2').owner='team2';
 fs.writeFileSync(path.join(dataDir,'store.json'),JSON.stringify(store));
 const app=createApp({dataDir,configFile:path.join(dir,'config.json')});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 const state=app.stateFor('team');
 assert.equal(state.agents.find(a=>a.id==='study').team,'t1');
 assert.equal(state.docs.find(d=>d.id==='d2').owner,'team');
 const saved=JSON.parse(fs.readFileSync(path.join(dataDir,'store.json'),'utf8'));
 assert.equal(saved.agents.find(a=>a.id==='study').team,'t1');
 assert.equal(saved.docs.find(d=>d.id==='d2').owner,'team');
 assert.equal(app.stateFor('student').agents.find(a=>a.id==='study').status,'published');
});
test('reject, edit and resubmit preserves ownership and requires reapproval',async t=>{
 const {request}=await setup(t);await request('session',{profile:'admin'});await request('action',{action:'review',kind:'doc',id:'d4',decision:'reject',reason:'请补充来源'});await request('session',{profile:'student'});const r=await request('action',{action:'editDoc',id:'d4',title:'失物招领说明',source:'虚构',content:'示例失物招领说明。'});assert.equal(r.state.docs.find(d=>d.id==='d4').status,'pending');
});
test('review requires a non-empty reason and writes it into the audit log',async t=>{
 const {request}=await setup(t);await request('session',{profile:'admin'});
 const missing=await request('action',{action:'review',kind:'doc',id:'d4',decision:'approve'});
 assert.equal(missing.status,400);assert.match(missing.error,/原因/);
 const blank=await request('action',{action:'review',kind:'doc',id:'d4',decision:'reject',reason:'   '});
 assert.equal(blank.status,400);assert.match(blank.error,/原因/);
 assert.equal((await request('state')).state.docs.find(d=>d.id==='d4').status,'pending');
 assert.equal((await request('state')).state.audit.filter(a=>a.title.includes('失物招领')).length,0);
 const approved=await request('action',{action:'review',kind:'doc',id:'d4',decision:'approve',reason:' 来源清楚，可以入库 '});
 assert.equal(approved.status,200);
 const doc=approved.state.docs.find(d=>d.id==='d4');
 assert.equal(doc.status,'approved');assert.equal(doc.reason,'来源清楚，可以入库');
 const docAudit=approved.state.audit.find(a=>a.action==='资料入库'&&a.title===doc.title);
 assert.equal(docAudit.reason,'来源清楚，可以入库');
 const noAgent=await request('action',{action:'review',kind:'agent',id:'freshman',decision:'reject'});
 assert.equal(noAgent.status,400);assert.match(noAgent.error,/原因/);
 const rejected=await request('action',{action:'review',kind:'agent',id:'freshman',decision:'reject',reason:'规则过简，请补充依据'});
 assert.equal(rejected.status,200);
 const agent=rejected.state.agents.find(a=>a.id==='freshman');
 assert.equal(agent.status,'rejected');assert.equal(agent.reason,'规则过简，请补充依据');
 const agentAudit=rejected.state.audit.find(a=>a.action==='驳回'&&a.title==='新生入学助手');
 assert.equal(agentAudit.reason,'规则过简，请补充依据');
});
test('Doubao adapter sends only selected approved fragments and never exposes key',async t=>{
 let payload,url,headers;const {request,base}=await setup(t,async(u,init)=>{url=u;headers=init.headers;payload=JSON.parse(init.body);return modelResponse()});await enable(request);
 assert.ok(!JSON.stringify(await request('config')).includes('test-key-not-real'));
 assert.equal((await fetch(base+'/config.local.json')).status,404);
 assert.equal((await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料'})).status,400);
 const r=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});assert.equal(r.status,200);assert.equal(r.message.mode,'ai');assert.equal(r.ai.usedToday,1);
 assert.equal(url,'https://ark.cn-beijing.volces.com/api/v3/chat/completions');assert.equal(headers.Authorization,'Bearer test-key-not-real');assert.equal(payload.response_format.type,'json_object');assert.deepEqual(payload.thinking,{type:'disabled'});
 assert.equal(payload.messages.length,2);assert.ok(payload.messages[1].content.includes('补办'));assert.ok(!payload.messages[1].content.includes('图书馆'));assert.ok(!payload.messages[1].content.includes('失物招领'));
});

test('config accepts qwen and deepseek providers and routes to their endpoints; deepseek disables thinking like doubao',async t=>{
 let seen=[];const {request}=await setup(t,async(u,init)=>{seen.push({url:u,body:JSON.parse(init.body)});return modelResponse()});
 await request('session',{profile:'admin'});
 let r=await request('config',{provider:'qwen',model:'qwen-plus',apiKey:'test-key-not-real',enabled:true,dailyLimit:50,consent:true});
 assert.equal(r.status,200);assert.equal(r.ai.provider,'qwen');assert.match(r.ai.providerName,/千问|百炼/);
 r=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});assert.equal(r.status,200);
 assert.equal(seen[0].url,'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');assert.equal(seen[0].body.thinking,undefined);
 r=await request('config',{provider:'deepseek',model:'deepseek-chat',apiKey:'test-key-not-real',enabled:true,dailyLimit:50,consent:true});
 assert.equal(r.status,200);assert.equal(r.ai.provider,'deepseek');
 r=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});assert.equal(r.status,200);
 assert.equal(seen[1].url,'https://api.deepseek.com/chat/completions');assert.deepEqual(seen[1].body.thinking,{type:'disabled'});assert.equal(seen[1].body.max_tokens,3000);
 r=await request('config',{provider:'not-a-real-vendor',model:'x',apiKey:'k',enabled:false,dailyLimit:50});
 assert.equal(r.status,400);
});


test('deadline questions receive the current China calendar date across UTC midnight boundaries',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-10-04T16:01:00Z')});
 let sent;
 const sources=[{citation:1,title:'2026报名通知',source:'官方公开通知',date:'2026-09-23',excerpt:'本次报名截止2026年10月4日23:59。'}];
 await generate({provider:'doubao',model:'test',apiKey:'not-real'},{name:'学习助手',rules:'依据公开资料'},'现在还可以报名吗？',sources,async(_url,init)=>{sent=JSON.parse(init.body);return modelResponse('该批报名已经截止。[1]',[1]);});
 assert.match(sent.messages[0].content,/当前北京时间（Asia\/Shanghai）：2026-10-05 00:01:00/);
 assert.match(sent.messages[0].content,/入库日期不等于原文发布/);
 const data=JSON.parse(sent.messages[1].content);assert.equal(data.sources[0].date,'2026-09-23');assert.equal(data.sources[0].text,sources[0].excerpt);
});
test('pure current-time questions are separated from campus opening hours',()=>{
 assert.equal(currentTimeIntent('现在几点了'),true);
 assert.equal(currentTimeIntent('几点了？'),true);
 assert.equal(currentTimeIntent('今天星期几'),true);
 assert.equal(currentTimeIntent('图书馆几点开门'),false);
 assert.equal(currentTimeIntent('一卡通中心几点办理'),false);
});
test('model calls are unlimited and survive a demo reset',async t=>{
 let calls=0;const {request}=await setup(t,async()=>{calls++;return modelResponse("黑洞是一种引力极强的天体。",[])});await enable(request,1);
 const none=await request('chat',{agentId:'affairs',question:'宇宙黑洞',cloudConsent:true});assert.equal(none.message.mode,'ai_general');assert.equal(calls,1);assert.equal(none.ai.usedToday,1);
 await request('action',{action:'reset'});
 const next=await request('chat',{agentId:'affairs',question:'宇宙黑洞',cloudConsent:true});assert.equal(next.status,200);assert.equal(next.message.mode,'ai_general');assert.equal(calls,2);assert.equal(next.ai.usedToday,2);
});
test('model 401/429 errors are explicit and response bodies cannot leak credentials',async t=>{
 const {request}=await setup(t,async()=>new Response('secret upstream body test-key-not-real',{status:401}));await enable(request);const r=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});assert.equal(r.status,502);assert.match(r.error,/密钥/);assert.ok(!JSON.stringify(r).includes('test-key-not-real'));assert.equal(Object.keys((await request('state')).state.chats).length,0);
});
test('fabricated citations are rejected instead of shown as sourced AI answers',async()=>{
 const src=retrieve(seed.docs,'affairs','学生证补办'),a=seed.agents.find(a=>a.id==='affairs'),config={provider:'doubao',model:'test',apiKey:'test'};
 await assert.rejects(()=>generate(config,a,'问题',src,async()=>modelResponse('编造答案[99]',[99])),/无效引用/);
 await assert.rejects(()=>generate(config,a,'问题',src,async()=>new Response(JSON.stringify({choices:[{message:{content:'not JSON'}}]}))),/引用格式/);
});
test('revocation during model inference discards result',async t=>{
 let finish,started;const began=new Promise(r=>started=r);const {request}=await setup(t,()=>{started();return new Promise(r=>finish=r)});await enable(request);
 const pending=request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});await began;await request('action',{action:'offline',kind:'doc',id:'d3'});finish(modelResponse());const r=await pending;assert.equal(r.status,409);assert.ok(!JSON.stringify((await request('state')).state.chats).includes('照片'));
});
test('cross-origin API access and unauthorized settings mutation are rejected',async t=>{
 const {request}=await setup(t);assert.equal((await request('session',{profile:'admin'},{Origin:'https://evil.example'})).status,403);assert.equal((await request('config',{enabled:false,dailyLimit:50})).status,403);assert.equal((await request('action',{action:'reset'},{'X-Campus-Client':''})).status,403);
});

test('normal questions without documents reach the model only with consent',async t=>{
 let calls=0;const {request}=await setup(t,async(url,opts)=>{calls++;const body=JSON.parse(opts.body);assert.deepEqual(JSON.parse(body.messages[1].content).sources,[]);return modelResponse('每天练习30分钟：听力10分钟、阅读10分钟、复习10分钟。这是一般学习建议。',[])});
 await enable(request);
 assert.equal((await request('chat',{agentId:'affairs',question:'帮我制定一周英语学习计划'})).status,400);assert.equal(calls,0);
 const r=await request('chat',{agentId:'affairs',question:'帮我制定一周英语学习计划',cloudConsent:true});assert.equal(r.status,200);assert.equal(calls,1);assert.match(r.message.text,/听力/);assert.equal(r.message.mode,'ai_general');assert.deepEqual(r.message.sources,[]);
});
test('uncited answers remain visible when retrieval found incidental matches',async()=>{
 const src=retrieve(seed.docs,'affairs','学生证补办');assert.ok(src.length);
 const result=await generate({provider:'doubao',model:'test',apiKey:'test'},seed.agents.find(a=>a.id==='affairs'),'学生证补办让我焦虑，怎样安排待办？',src,async()=>modelResponse('可以先列出待办，再分成今天和明天两组。这是一般建议。',[]));
 assert.match(result.text,/待办/);assert.equal(result.mode,'ai_general');assert.deepEqual(result.sources,[]);
});

test('web_first mode searches even when local knowledge exists',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('准备照片和申请表。[1]',[1]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'学生证补办指南',url:'https://www.example.com/student-id',summary:'准备照片和申请表。'}])}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'学生证怎么补办',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'web');assert.equal(searchCalls,1);assert.equal(r.message.sources[0].sourceType,'web');assert.equal(r.ai.search.usedToday,1);
});

test('web_first greetings do not trigger a search',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('你好，我是通达AI。',[]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;throw new Error('must not search')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'你好',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,0);assert.equal(r.message.mode,'ai_general');
});

test('students can use web_first search',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('学生证补办指南。[1]',[1]),{search:{...webSearchConfig,identities:['admin','team','student']},searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'学生证补办指南',url:'https://www.example.com/student-id',summary:'准备照片和申请表。'}])}});
 await enable(request);await request('session',{profile:'student'});
 const r=await request('chat',{agentId:'affairs',question:'学生证怎么补办',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);assert.equal(r.message.mode,'web');assert.equal(r.message.sources[0].sourceType,'web');
});

test('default search mode prefers local knowledge while explicit web_first stays available',()=>{
 assert.equal(normalizeSearchConfig({enabled:true}).mode,'local_first');
 assert.equal(normalizeSearchConfig({mode:'web_first'}).mode,'web_first');
 assert.equal(applySearchEnv({},{}).mode,'local_first');
 assert.equal(applySearchEnv({},{CAMPUS_SEARCH_MODE:'web_first'}).mode,'web_first');
 assert.equal(applySearchEnv({mode:'web_first'},{CAMPUS_SEARCH_MODE:'local_first'}).mode,'local_first');
});

test('all scope retrieves approved documents across agents while per-assistant scopes stay isolated',()=>{
 assert.equal(retrieve(seed.docs,'all','图书馆几点开放')[0]?.docId,'d1');
 assert.equal(retrieve(seed.docs,'all','课程复习怎么安排')[0]?.docId,'d2');
 assert.equal(retrieve(seed.docs,'all','学生证怎么补办')[0]?.docId,'d3');
 assert.ok(!retrieve(seed.docs,'affairs','图书馆几点开放').some(s=>s.docId==='d1'));
 assert.ok(!retrieve(seed.docs,'life','学生证怎么补办').some(s=>s.docId==='d3'));
 assert.ok(!retrieve(seed.docs,'study','图书馆几点开放').some(s=>s.docId==='d1'));
 const noisy={id:'canteen',agent:'life',title:'食堂里有什么吃的、校内有其他餐饮店吗',content:'食堂里有很多吃的。',status:'approved',cloudAllowed:true};
 const noiseHit=retrieve([noisy],'all','扬州今天有什么新闻')[0];
 assert.ok(!noiseHit||noiseHit.matched<2,'filler words alone must not count as a strong local match');
});

test('local_first searches the web when local hits only come from filler words',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('联网回答。[1]',[1]),{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'扬州今日新闻',url:'https://www.example.com/news',summary:'新闻'}])}});
 const up=await request('action',{action:'upload',agent:'life',title:'食堂里有什么吃的',source:'演示官网',content:'食堂有各类菜品，凭校园卡消费。',sourceUrl:'https://example.com/canteen',publishedAt:'2026-09-01',collectedAt:'2026-09-20',sourceKind:'official',cloudAllowed:true});
 const d=up.state.docs.find(x=>x.title==='食堂里有什么吃的');
 await request('session',{profile:'admin'});
 assert.equal((await request('action',{action:'review',kind:'doc',id:d.id,decision:'approve',reason:'来源清楚，可以入库'})).status,200);
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);assert.equal(r.message.mode,'web');
});

test('local_first answers from local knowledge without web search',async t=>{
 let searchCalls=0,modelBody;
 const {request}=await setup(t,async(url,init)=>{modelBody=JSON.parse(init.body);return modelResponse('学生证补办需要照片和申请表。[1]',[1])},{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'网页补办说明',url:'https://www.example.com/student-id',summary:'准备照片和申请表。'}])}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,0);
 assert.equal(r.message.mode,'ai');assert.equal(r.message.sources[0].docId,'d3');
 assert.equal(r.ai.search.usedToday,0);
 assert.match(modelBody.messages[0].content,/本次检索范围是全部知识库/);
});

test('local_first falls back to web search when local knowledge has no strong match',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('今天扬州晴。[1]',[1]),{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'扬州今日新闻',url:'https://www.example.com/news',summary:'晴'}])}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);
 assert.equal(r.message.mode,'web');assert.equal(r.message.sources[0].sourceType,'web');assert.equal(r.ai.search.usedToday,1);
});

test('direct 通达AI answers life and study questions from the whole library',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('开放时间是每天 08:00—22:00。[1]',[1]),{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')}});
 await enable(request);
 const life=await request('chat',{agentId:'affairs',question:'图书馆几点开放',cloudConsent:true,webConsent:true});
 assert.equal(life.status,200);assert.equal(life.message.mode,'ai');assert.equal(life.message.sources[0].docId,'d1');
 const study=await request('chat',{agentId:'affairs',question:'课程复习怎么安排',cloudConsent:true,webConsent:true});
 assert.equal(study.status,200);assert.equal(study.message.mode,'ai');assert.equal(study.message.sources[0].docId,'d2');
 assert.equal(searchCalls,0);
});

test('direct 通达AI answers canteen questions from a matching life document instead of redirecting to the life assistant',async t=>{
 let searchCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;return modelResponse('食堂每层有数十个窗口，有快餐、米线、麻辣香锅，校内还有瑞幸咖啡。[1]',[1])},{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')}});
 const up=await request('action',{action:'upload',agent:'life',title:'通达学院：食堂里有什么吃的、校内有其他餐饮店吗',source:'招生网「吃在通达」',content:'食堂每层有数十个窗口，提供快餐、石锅拌饭、砂锅、米线、麻辣香锅等。校园后勤楼内有肯德基，校内还入驻了瑞幸咖啡、蜜雪冰城等商铺。',sourceUrl:'https://example.com/food',collectedAt:'2026-12-15',sourceKind:'official',cloudAllowed:true});
 const d=up.state.docs.find(x=>x.title==='通达学院：食堂里有什么吃的、校内有其他餐饮店吗');
 await request('session',{profile:'admin'});
 assert.equal((await request('action',{action:'review',kind:'doc',id:d.id,decision:'approve',reason:'来源清楚，可以入库'})).status,200);
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'食堂里有什么吃的、校内有其他餐饮店吗',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(modelCalls,1);assert.equal(searchCalls,0);
 assert.equal(r.message.mode,'ai');assert.equal(r.message.sources[0].docId,d.id);
 assert.doesNotMatch(r.message.text,/校园生活助手|换到校园生活助手/);
});
test('direct 通达AI canteen questions without local evidence say the whole library has no material',async t=>{
 let modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;throw new Error('model must not be called')},{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{throw new Error('search must not be called')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'食堂里有什么吃的',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(modelCalls,0);
 assert.equal(r.message.mode,'no_evidence');assert.deepEqual(r.message.sources,[]);
 assert.match(r.message.text,/知识库里暂时没有找到食堂/);
 assert.doesNotMatch(r.message.text,/校园生活助手/);
});
test('gallery assistants keep retrieving only their own documents',async t=>{
 const {request}=await setup(t,async()=>modelResponse('开放时间是每天 08:00—22:00。[1]',[1]),{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{throw new Error('search must not be called')}});
 await enable(request);
 const life=await request('chat',{agentId:'life',question:'图书馆几点开放',scope:'gallery',cloudConsent:true,webConsent:true});
 assert.equal(life.status,200);assert.equal(life.message.mode,'ai');assert.equal(life.message.sources[0].docId,'d1');
 const study=await request('chat',{agentId:'study',question:'课程复习怎么安排',scope:'gallery',cloudConsent:true,webConsent:true});
 assert.equal(study.status,200);assert.equal(study.message.mode,'ai');assert.equal(study.message.sources[0].docId,'d2');
 const galleryAffairs=await request('chat',{agentId:'affairs',question:'图书馆几点开放',scope:'gallery',cloudConsent:true,webConsent:true});
 assert.equal(galleryAffairs.status,200);assert.equal(galleryAffairs.message.mode,'no_evidence');assert.deepEqual(galleryAffairs.message.sources,[]);
});

test('self-introduction answers locally without search or model',async t=>{
 let searchCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;return modelResponse('不应显示',[])},{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;throw new Error('must not search')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'具体哪一家的模型',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'local');assert.equal(searchCalls,0);assert.equal(modelCalls,0);assert.match(r.message.text,/底层模型由平台配置/);
});
test('student card remake returns the fixed flow without search or model',async t=>{
 let searchCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;throw new Error('model must not be called')},{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'学生证补办',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(r.message.mode,'local');
 assert.deepEqual(r.message.sources,[]);
 assert.match(r.message.text,/找辅导员填写《学生证补办申请表》交辅导员审核签字/);
 assert.match(r.message.text,/大活209办公室/);
 assert.equal((r.message.text.match(/另外，早年的补办通知/g)||[]).length,1);
 assert.equal(searchCalls,0);assert.equal(modelCalls,0);assert.equal(r.ai.usedToday,0);
});
test('student card questions with details still use the normal chat path',async t=>{
 let calls=0;
 const {request}=await setup(t,async()=>{calls++;return modelResponse()});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'ai');assert.equal(calls,1);
});
test('weather questions return the fixed NMC realtime answer without search or model',async t=>{
 let weatherCalls=0,searchCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;throw new Error('model must not be called')},{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')},weatherFetchImpl:async(url,opts)=>{weatherCalls++;assert.match(url,/nmc\.cn\/rest\/weather\?stationid=lDhJo/);assert.equal(opts.headers.Referer,'https://www.nmc.cn/');return new Response(JSON.stringify(weatherPayload()),{status:200})}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'今天扬州天气怎么样',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(r.message.mode,'weather');
 assert.equal(r.message.sources[0].sourceType,'weather');
 assert.match(r.message.text,/中央气象台扬州站实况（本次查询 \d{2}-\d{2} \d{2}:\d{2}，观测数据 12-09 16:50）/);
 assert.match(r.message.text,/- 气温：4\.3℃（体感 2\.4℃）/);
 assert.match(r.message.text,/- 风：西北风，微风/);
 assert.match(r.message.text,/今日预报（12-09 12:00 发布）：阴转小雨，最高 7℃ \/ 最低 2℃，北风微风/);
 assert.equal(weatherCalls,1);assert.equal(searchCalls,0);assert.equal(modelCalls,0);
 assert.equal(r.ai.usedToday,0);assert.equal(r.ai.search.usedToday,0);
});
test('weather fetch failure never falls back to third-party weather pages',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,()=>{throw Error('model must not be called')},{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴，20—28℃'}])},weatherFetchImpl:async()=>{throw new Error('down')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'今天扬州天气怎么样',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'local');
 assert.match(r.message.text,/没取到中央气象台扬州站/);
 assert.doesNotMatch(r.message.text,/20—28/);
 assert.equal(searchCalls,0);
});
test('weather for a city outside the station list still uses the normal web path',async t=>{
 let weatherCalls=0,searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('洛阳今天晴。[1]',[1]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'洛阳天气',url:'https://www.example.com/luoyang',summary:'晴',siteName:'example.com'}])},weatherFetchImpl:async()=>{weatherCalls++;throw new Error('must not fetch weather')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'洛阳天气怎么样',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'web');assert.equal(weatherCalls,0);assert.equal(searchCalls,1);
});
test('weather follow-ups such as 明天呢 keep the weather format and city',async t=>{
 let weatherCalls=0;
 const {request}=await setup(t,()=>{throw Error('model must not be called')},{weatherFetchImpl:async()=>{weatherCalls++;return new Response(JSON.stringify(weatherPayload()),{status:200})}});
 const first=await request('chat',{agentId:'affairs',question:'今天扬州天气怎么样',cloudConsent:true,webConsent:true});
 assert.equal(first.message.mode,'weather');
 const second=await request('chat',{agentId:'affairs',question:'明天呢',conversationId:first.conversationId,cloudConsent:true,webConsent:true});
 assert.equal(second.status,200);assert.equal(second.message.mode,'weather');assert.equal(weatherCalls,2);
 assert.match(second.message.text,/中央气象台扬州站实况/);
});

test('campus canteen questions return local map cards without search or model',async t=>{
 let searchCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;throw new Error('model must not be called')},{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'食堂在哪里',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'map');assert.equal(searchCalls,0);assert.equal(modelCalls,0);
 assert.equal(r.message.sources.length,2);
 assert.ok(r.message.sources.every(s=>s.sourceType==='map'&&s.mapProvider==='local'&&/^https:\/\/www\.openstreetmap\.org\/way\/\d+$/.test(s.sourceUrl)));
 assert.match(r.message.text,/本地地图快照，非实时/);
 assert.doesNotMatch(r.message.text,/点下面的地图链接/);
 assert.match(r.message.text,/校园地图或地图 App/);
});

test('a named canteen returns only that local map card',async t=>{
 let searchCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;throw new Error('model must not be called')},{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'第一食堂在哪',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'map');assert.equal(searchCalls,0);assert.equal(modelCalls,0);
 assert.equal(r.message.sources.length,1);assert.equal(r.message.sources[0].title,'第一食堂');assert.equal(r.message.sources[0].sourceUrl,'https://www.openstreetmap.org/way/361850972');
});

test('location questions answer from an approved location document before the map snapshot',async t=>{
 let searchCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;return modelResponse('学校官方地图和后勤处的通知使用的名称是「一食堂」和「二食堂」，两者相邻，靠近足球场和篮球场。一食堂共四层，二食堂共两层。[1]',[1])},{search:{...webSearchConfig,mode:'local_first'},searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')}});
 const up=await request('action',{action:'upload',agent:'life',title:'通达学院：学校有几个食堂、分别在哪里',source:'学校2019年一食堂二楼经营服务项目采购公告',content:'学校官方地图和后勤处的通知使用的名称是「一食堂」和「二食堂」，两者相邻，靠近足球场和篮球场。一食堂共四层，二食堂共两层。',sourceUrl:'https://example.com/canteen-location',publishedAt:'2019-06-20',collectedAt:'2026-12-15',sourceKind:'official',cloudAllowed:true});
 const d=up.state.docs.find(x=>x.title==='通达学院：学校有几个食堂、分别在哪里');
 await request('session',{profile:'admin'});
 assert.equal((await request('action',{action:'review',kind:'doc',id:d.id,decision:'approve',reason:'来源清楚，可以入库'})).status,200);
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'食堂在哪',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(modelCalls,1);assert.equal(searchCalls,0);
 assert.equal(r.message.mode,'ai');assert.equal(r.message.sources[0].docId,d.id);
 assert.ok(r.message.sources.every(s=>s.sourceType!=='map'));
 assert.match(r.message.text,/一食堂/);
});

test('a canteen document without a location title still falls back to the map snapshot',async t=>{
 let modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;return modelResponse('示例回答。[1]',[1])});
 const up=await request('action',{action:'upload',agent:'life',title:'通达学院：食堂里有什么吃的',source:'招生网',content:'食堂每层有数十个窗口，提供快餐、米线和麻辣香锅。',sourceUrl:'https://example.com/food',collectedAt:'2026-12-15',sourceKind:'official',cloudAllowed:true});
 const d=up.state.docs.find(x=>x.title==='通达学院：食堂里有什么吃的');
 await request('session',{profile:'admin'});
 assert.equal((await request('action',{action:'review',kind:'doc',id:d.id,decision:'approve',reason:'来源清楚，可以入库'})).status,200);
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'食堂在哪',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'map');assert.equal(modelCalls,0);
 assert.match(r.message.text,/本地地图快照，非实时/);
});

test('canteen opening-time questions still use web search',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('食堂一般早上六点半开门，请以现场为准。[1]',[1]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'食堂开放时间',url:'https://www.example.com/canteen',summary:'早上六点半开门'}])}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'食堂几点开门',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);assert.equal(r.message.mode,'web');assert.ok(r.message.sources.every(s=>s.sourceType!=='map'));
});

test('unlisted places fall back to web search with a generic map link',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('可参考网页信息。[1]',[1]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'教学楼分布',url:'https://www.example.com/building',summary:'教学楼位置'}])}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'教学楼在哪里',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);assert.equal(r.message.mode,'web');
 const map=r.message.sources.find(s=>s.sourceType==='map');
 assert.ok(map);assert.match(map.sourceUrl,/^https:\/\/uri\.amap\.com\/search\?/);assert.match(decodeURIComponent(map.sourceUrl),/教学楼/);
});

test('unlisted places keep the generic map link when search returns nothing',async t=>{
 let modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;throw new Error('model must not be called')},{search:webSearchConfig,searchFetchImpl:async()=>{throw new Error('down')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'教学楼在哪里',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(modelCalls,0);assert.equal(r.message.mode,'map');
 assert.equal(r.message.sources.length,1);assert.equal(r.message.sources[0].sourceType,'map');assert.match(r.message.text,/暂未收录/);
 assert.doesNotMatch(r.message.text,/点下面的通用地图搜索链接/);assert.match(r.message.text,/校园地图或地图 App/);
});

test('mixed location and errand questions stay on the normal web path',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('先看网页信息。[1]',[1]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'食堂与补办说明',url:'https://www.example.com/mixed',summary:'位置与补办'}])}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'食堂在哪里，学生证怎么办',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);assert.equal(r.message.mode,'web');assert.ok(r.message.sources.every(s=>s.sourceType!=='map'));
});

test('web_first fallback does not mention approved materials when search failed',async t=>{
 const {request}=await setup(t,async()=>modelResponse('错误引用[1]',[1]),{search:webSearchConfig,searchFetchImpl:async()=>{throw new Error('down')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'推荐一本入门书',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'format_fallback');assert.match(r.message.text,/这次联网搜索没有返回可用结果/);assert.doesNotMatch(r.message.text,/已审核资料/);
});

test('deepseek search reuses the model key without a separate search key',async t=>{
 let searchCalls=0,seenAuth='';
 const {request}=await setup(t,async()=>modelResponse('扬州今天晴。[1]',[1]),{
  search:{enabled:true,provider:'deepseek',apiKey:'',agents:['affairs'],identities:['admin','team'],timeoutMs:8000,maxResults:4,officialDomains:[]},
  searchFetchImpl:async(url,opts)=>{searchCalls++;seenAuth=opts.headers.Authorization;return new Response(JSON.stringify({results:[{title:'扬州天气',url:'https://www.weather.com.cn/yangzhou',summary:'晴',site_name:'中国天气网'}]}),{status:200})}
 });
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);assert.equal(seenAuth,'Bearer test-key-not-real');
 assert.equal(r.ai.search.provider,'deepseek');assert.equal(r.ai.search.hasKey,true);assert.equal(r.message.mode,'web');
});

test('web search runs only when local knowledge is empty and labels web sources',async t=>{
 let searchCalls=0,sentQuery='',modelBody;
 const {request}=await setup(t,async(url,opts)=>{modelBody=JSON.parse(opts.body);return modelResponse('今天扬州晴，20—28℃。[1]',[1])},{search:webSearchConfig,searchFetchImpl:async(url,opts)=>{searchCalls++;sentQuery=JSON.parse(opts.body).query;return searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴，20—28℃',siteName:'example.com'}])}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,1);assert.equal(sentQuery,'扬州今天有什么新闻');
 assert.equal(r.message.mode,'web');assert.equal(r.message.sources[0].sourceType,'web');assert.equal(r.message.sources[0].sourceUrl,'https://www.example.com/weather');assert.match(r.message.sources[0].source,/博查/);
 const sent=JSON.parse(modelBody.messages[1].content).sources;assert.equal(sent[0].kind,'web');assert.match(modelBody.messages[0].content,/kind=web/);
 assert.equal(r.ai.search.usedToday,1);assert.equal(r.ai.search.hasKey,true);assert.ok(!JSON.stringify(r).includes('search-test-key'));
});

test('web format fallback uses the plain web-content label',async t=>{
 const {request}=await setup(t,async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'not json'}}]}),{status:200}),{search:webSearchConfig,searchFetchImpl:async()=>searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴，20—28℃',siteName:'example.com'}])});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(r.message.mode,'web_retrieval');
 assert.match(r.message.text,/^这是联网搜索到的内容：/);
 assert.match(r.message.text,/（联网搜索）/);
 assert.doesNotMatch(r.message.text,/https?:\/\//);
 assert.doesNotMatch(r.message.text,/格式没通过核对/);
});

test('web search failure falls back to a model general answer',async t=>{
 let modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;return modelResponse('这是一般建议。',[])},{search:webSearchConfig,searchFetchImpl:async()=>{throw new Error('network down')}});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'推荐一本入门书',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(modelCalls,1);assert.equal(r.message.mode,'ai_general');assert.deepEqual(r.message.sources,[]);assert.equal(r.ai.search.usedToday,1);
});

test('web search respects the configured identities',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('这是一般建议。',[]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴'}])}});
 await enable(request);await request('session',{profile:'student'});
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(searchCalls,0);assert.equal(r.message.mode,'ai_general');
});

test('web sources remain visible when the model is not configured',async t=>{
 const {request}=await setup(t,()=>{throw Error('model must not be called')},{search:webSearchConfig,searchFetchImpl:async()=>searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴，20—28℃'}])});
 await request('session',{profile:'admin'});
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'web_retrieval');assert.equal(r.message.sources[0].sourceType,'web');assert.match(r.message.text,/联网搜索到这些网页/);
 assert.doesNotMatch(r.message.text,/https?:\/\//);
 assert.equal(r.message.sources[0].sourceUrl,'https://www.example.com/weather');
});

test('web model answers hide raw urls but keep citations and sources',async t=>{
 const {request}=await setup(t,async()=>modelResponse('扬州今天晴。[1]\nhttps://www.example.com/weather',[1]),{search:webSearchConfig,searchFetchImpl:async()=>searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴，20—28℃'}])});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'web');
 assert.match(r.message.text,/扬州今天晴/);assert.match(r.message.text,/\[1\]/);
 assert.doesNotMatch(r.message.text,/https?:\/\//);
 assert.equal(r.message.sources[0].sourceUrl,'https://www.example.com/weather');
});

test('web model answers keep markdown link labels without urls',async t=>{
 const {request}=await setup(t,async()=>modelResponse('可查看[原文](https://www.example.com/weather)核对。[1]',[1]),{search:webSearchConfig,searchFetchImpl:async()=>searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴，20—28℃'}])});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'web');
 assert.match(r.message.text,/可查看原文核对/);
 assert.doesNotMatch(r.message.text,/https?:\/\//);
});

test('web answers containing only a url fall back to a readable notice',async t=>{
 const {request}=await setup(t,async()=>modelResponse('https://www.example.com/weather',[]),{search:webSearchConfig,searchFetchImpl:async()=>searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴，20—28℃'}])});
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'web_general');
 assert.equal(r.message.text,'已获取联网搜索结果，但这次没能整理成可用回答，请换个问法。');
 assert.doesNotMatch(r.message.text,/来源卡片/);
 assert.equal(r.message.sources[0].sourceType,'web');
});

test('web search is not capped by a daily quota',async t=>{
 let searchCalls=0;
 const {request}=await setup(t,async()=>modelResponse('一般建议。',[]),{search:webSearchConfig,searchFetchImpl:async()=>{searchCalls++;return searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴'}])}});
 await enable(request);
 const first=await request('chat',{agentId:'affairs',question:'扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(first.ai.search.usedToday,1);assert.equal(first.message.mode,'web_general');
 const second=await request('chat',{agentId:'affairs',question:'明天扬州有什么新闻',cloudConsent:true,webConsent:true});
 assert.equal(searchCalls,2);assert.equal(second.message.mode,'web_general');assert.equal(second.ai.search.usedToday,2);
});

test('web search queries redact student identifiers',async t=>{
 let sentQuery='';
 const {request}=await setup(t,async()=>modelResponse('一般建议。',[]),{search:webSearchConfig,searchFetchImpl:async(url,opts)=>{sentQuery=JSON.parse(opts.body).query;return searchResponse([{name:'扬州天气',url:'https://www.example.com/weather',summary:'晴'}])}});
 await enable(request);
 await request('chat',{agentId:'affairs',question:'学号20210001 手机13800138000 扬州今天有什么新闻',cloudConsent:true,webConsent:true});
 assert.match(sentQuery,/\[学号\]/);assert.match(sentQuery,/\[手机号\]/);assert.ok(!sentQuery.includes('20210001'));assert.ok(!sentQuery.includes('13800138000'));
});
test('campus search prioritizes official site then WeChat then other sites',async t=>{
 const queries=[];
 const {request}=await setup(t,async()=>modelResponse('学生证补办可参考网页。[1][2][3]',[1,2,3]),{
  search:{...webSearchConfig,campusQueryMode:'tiered'},
  searchFetchImpl:async(url,opts)=>{
   const query=JSON.parse(opts.body).query;queries.push(query);
   if(query.startsWith('site:nytdc.edu.cn'))return searchResponse([{name:'官网学生证通知',url:'https://xgc.nytdc.edu.cn/notice',summary:'官网'}]);
   if(query.startsWith('site:mp.weixin.qq.com'))return searchResponse([{name:'公众号补办说明',url:'https://mp.weixin.qq.com/s/abc',summary:'公众号',site_name:'微信公众平台'}]);
   return searchResponse([{name:'其他网站说明',url:'https://example.com/news',summary:'其他',site_name:'example.com'}]);
  }
 });
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'学生证怎么补办',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(queries.length,3);
 assert.ok(queries.some(query=>query.startsWith('site:nytdc.edu.cn')));
 assert.ok(queries.some(query=>query.startsWith('site:mp.weixin.qq.com')));
 const web=r.message.sources.filter(source=>source.sourceType==='web');
 assert.deepEqual(web.map(source=>source.sourceUrl),['https://xgc.nytdc.edu.cn/notice','https://mp.weixin.qq.com/s/abc','https://example.com/news']);
 assert.deepEqual(web.map(source=>source.sourceTier),['official','wechat','other']);
 assert.deepEqual(web.map(source=>source.sourceLabel),['学校官网','微信公众号（未核验账号）','其他网站']);
 assert.equal(r.ai.search.usedToday,1);
});

test('advice questions request a full guide with the shared 3000 token budget',async t=>{
 let body;
 const guide='📝 准备阶段\n'+('先想清楚请假理由、时间和课程安排，再联系辅导员。'.repeat(30));
 const {request}=await setup(t,async(url,init)=>{body=JSON.parse(init.body);return modelResponse(guide,[])},{
  search:{...webSearchConfig,campusQueryMode:'single'},
  searchFetchImpl:async()=>searchResponse([{name:'学生考勤办法',url:'https://xgc.nytdc.edu.cn/leave',summary:'请假需提前办理'}])
 });
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'怎么和辅导员请假',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(body.max_tokens,3000);
 const system=body.messages[0].content;
 assert.match(system,/办事方法\/沟通建议类问题/);
 assert.match(system,/800—1500/);
 assert.equal(r.message.text,guide);
 assert.equal(r.message.mode,'web_general');
 assert.ok(r.message.sources.length>=1);
});

test('advice questions keep a useful answer when one citation is out of range',async t=>{
 const {request}=await setup(t,async()=>modelResponse('先说结论：理由要具体。[99]\n准备材料。[1]',[1]),{
  search:{...webSearchConfig,campusQueryMode:'single'},
  searchFetchImpl:async()=>searchResponse([{name:'学生考勤办法',url:'https://xgc.nytdc.edu.cn/leave',summary:'请假需提前办理'}])
 });
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'怎么和辅导员请假',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(r.message.mode,'web');
 assert.doesNotMatch(r.message.text,/\[99\]/);
 assert.match(r.message.text,/理由要具体/);
 assert.match(r.message.text,/\[1\]/);
 assert.equal(r.message.sources.length,1);
});

test('advice question format failure uses a short note instead of web bullets',async t=>{
 const {request}=await setup(t,async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'not json'}}]}),{status:200}),{
  search:{...webSearchConfig,campusQueryMode:'single'},
  searchFetchImpl:async()=>searchResponse([{name:'学生考勤办法',url:'https://xgc.nytdc.edu.cn/leave',summary:'请假需提前办理'}])
 });
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'怎么和辅导员请假',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(r.message.mode,'web_retrieval');
 assert.match(r.message.text,/这次没能把完整攻略整理出来/);
 assert.doesNotMatch(r.message.text,/这是联网搜索到的内容/);
 assert.doesNotMatch(r.message.text,/• /);
 assert.equal(r.message.sources.length,1);
});

test('school fact questions use the same 3000 token budget and campus query plan',async t=>{
 let body;
 const queries=[];
 const {request}=await setup(t,async(url,init)=>{body=JSON.parse(init.body);return modelResponse('学生证补办需要照片和申请表。[1]',[1])},{
  search:{...webSearchConfig,campusQueryMode:'tiered'},
  searchFetchImpl:async(url,opts)=>{queries.push(JSON.parse(opts.body).query);return searchResponse([{name:'官网补办通知',url:'https://xgc.nytdc.edu.cn/id',summary:'补办'}])}
 });
 await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'学生证怎么补办',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);
 assert.equal(body.max_tokens,3000);
 assert.equal(queries.length,3);
 assert.equal(r.message.mode,'web');
});

test('generate parses JSON wrapped in a code fence',async()=>{
 const src=retrieve(seed.docs,'affairs','学生证补办'),a=seed.agents.find(a=>a.id==='affairs'),config={provider:'doubao',model:'test',apiKey:'test'};
 const content='```json\n'+JSON.stringify({answer:'准备照片和申请表。[1]',citations:[1]})+'\n```';
 const r=await generate(config,a,'学生证怎么补办',src,async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content}}],usage:{total_tokens:80}}),{status:200}));
 assert.equal(r.mode,'ai');
 assert.match(r.text,/准备照片/);
 assert.equal(r.sources.length,1);
});

test('generate extracts JSON from leading and trailing prose',async()=>{
 const src=retrieve(seed.docs,'affairs','学生证补办'),a=seed.agents.find(a=>a.id==='affairs'),config={provider:'doubao',model:'test',apiKey:'test'};
 const content='以下是回答：\n'+JSON.stringify({answer:'准备照片和申请表。[1]',citations:[1]})+'\n请核对。';
 const r=await generate(config,a,'学生证怎么补办',src,async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content}}],usage:{total_tokens:80}}),{status:200}));
 assert.equal(r.mode,'ai');
 assert.match(r.text,/准备照片/);
 assert.equal(r.sources.length,1);
});

test('generate streams answer text token by token when onToken is provided',async()=>{
 const src=retrieve(seed.docs,'affairs','学生证补办'),a=seed.agents.find(a=>a.id==='affairs'),config={provider:'doubao',model:'test',apiKey:'test'};
 const answer='学生证补办需要照片和申请表。\n第二行带“引号”和\\反斜杠[1]';
 let sent;
 const tokens=[];
 const r=await generate(config,a,'学生证怎么补办',src,async(_url,init)=>{sent=JSON.parse(init.body);return sseResponse(JSON.stringify({answer,citations:[1]}),5);},'',{onToken:token=>tokens.push(token)});
 assert.equal(sent.stream,true);
 assert.equal(tokens.join(''),answer);
 assert.equal(r.text,answer);
 assert.equal(r.mode,'ai');
 assert.equal(r.sources.length,1);
});
test('citation representation differences preserve known sources without rejecting the answer',async()=>{
 const src=retrieve(seed.docs,'affairs','学生证补办'),a=seed.agents.find(a=>a.id==='affairs'),config={provider:'doubao',model:'test',apiKey:'test'};
 for(const [answer,ids] of [['准备照片。',['1']],['准备照片。【1】',[]],['准备照片。[ 1 ]',[1]]]){
  const r=await generate(config,a,'问题',src,async()=>modelResponse(answer,ids));assert.equal(r.mode,'ai');assert.match(r.text,/\[1\]/);assert.equal(r.sources.length,1);
 }
 await assert.rejects(()=>generate(config,a,'问题',src,async()=>modelResponse('错误引用【99】',[])),/无效引用/);
});
test('invalid model citations fall back to real excerpts and conversation remains usable',async t=>{
 let calls=0;const {request}=await setup(t,async()=>++calls<=2?modelResponse('绝不能显示的编造内容[99]',[99]):modelResponse());await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'学生证丢了',cloudConsent:true});assert.equal(r.status,200);assert.equal(r.message.mode,'format_fallback');assert.ok(!r.message.text.includes('绝不能显示'));assert.equal(r.message.sources[0].docId,'d3');assert.equal(calls,2);
 const next=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});assert.equal(next.status,200);assert.equal(next.message.mode,'ai');assert.equal(next.ai.usedToday,2);
});
test('invalid answer with no sources produces a truthful clarification without fabricated facts',async t=>{
 const {request}=await setup(t,async()=>modelResponse('绝不能显示[99]',[99]));await enable(request);
 const r=await request('chat',{agentId:'affairs',question:'宇宙黑洞',cloudConsent:true});assert.equal(r.status,200);assert.equal(r.message.mode,'format_fallback');assert.deepEqual(r.message.sources,[]);assert.ok(!r.message.text.includes('绝不能显示'));
});

const callStreamChat=async(base,getCookie,body)=>{
 const res=await fetch(base+'/api/chat/stream',{method:'POST',headers:{'Content-Type':'application/json','X-Campus-Client':'1',Cookie:getCookie()},body:JSON.stringify(body)});
 const raw=await res.text(),events=[];
 for(const block of raw.split('\n\n')){
  for(const line of block.split('\n')){
   const trimmed=line.trim();
   if(!trimmed.startsWith('data:'))continue;
   try{events.push(JSON.parse(trimmed.slice(5).trim()))}catch{}
  }
 }
 return {status:res.status,contentType:res.headers.get('content-type')||'',events,raw};
};
test('streaming chat emits answer tokens, a done payload and a saved conversation',async t=>{
 const answer='示例学生证补办需要照片和申请表。[1]';
 const {request,base,getCookie}=await setup(t,async()=>sseResponse(JSON.stringify({answer,citations:[1]}),4));
 await enable(request);
 const {status,contentType,events}=await callStreamChat(base,getCookie,{agentId:'affairs',question:'学生证怎么补办？',cloudConsent:true});
 assert.equal(status,200);
 assert.match(contentType,/text\/event-stream/);
 const tokens=events.filter(e=>typeof e.token==='string').map(e=>e.token).join('');
 assert.equal(tokens,answer);
 const done=events.find(e=>e.done===true);
 assert.ok(done);
 assert.equal(done.message.text,answer);
 assert.equal(done.message.mode,'ai');
 assert.ok(done.conversationId);
 const saved=await request('chat/conversation?id='+encodeURIComponent(done.conversationId));
 assert.equal(saved.conversation.messages.at(-1).text,answer);
});
test('weather answers stream line by line on the streaming endpoint',async t=>{
 const {base,getCookie}=await setup(t,()=>{throw Error('model must not be called')},{weatherFetchImpl:async()=>new Response(JSON.stringify(weatherPayload()),{status:200}),weatherStreamDelayMs:0});
 const {status,contentType,events}=await callStreamChat(base,getCookie,{agentId:'affairs',question:'今天扬州天气怎么样'});
 assert.equal(status,200);
 assert.match(contentType,/text\/event-stream/);
 const tokens=events.filter(e=>typeof e.token==='string').map(e=>e.token);
 assert.ok(tokens.length>3);
 assert.ok(tokens.some(token=>token.includes('气温')));
 assert.ok(tokens.some(token=>token.includes('今日预报')));
 const done=events.find(e=>e.done===true);
 assert.ok(done);
 assert.equal(done.message.mode,'weather');
 assert.equal(tokens.join(''),done.message.text);
 assert.ok(!events.some(e=>e.reset));
});
test('student card fixed answer streams in small pieces instead of arriving at once',async t=>{
 const {base,getCookie}=await setup(t,()=>{throw Error('model must not be called')},{fixedStreamDelayMs:0});
 const {status,contentType,events}=await callStreamChat(base,getCookie,{agentId:'affairs',question:'学生证补办'});
 assert.equal(status,200);
 assert.match(contentType,/text\/event-stream/);
 const tokens=events.filter(e=>typeof e.token==='string').map(e=>e.token);
 assert.ok(tokens.length>3,'固定回答应拆成多段推送');
 assert.ok(tokens.every(token=>token.length<=28),'单段不应超过 28 字');
 const done=events.find(e=>e.done===true);
 assert.ok(done);
 assert.equal(done.message.mode,'local');
 assert.equal(tokens.join(''),done.message.text);
 assert.ok(!events.some(e=>e.reset));
});
test('local retrieval answers also stream instead of arriving as one block',async t=>{
 const {base,getCookie}=await setup(t,()=>{throw Error('model must not be called')},{fixedStreamDelayMs:0});
 const {contentType,events}=await callStreamChat(base,getCookie,{agentId:'affairs',question:'学生证怎么补办？'});
 assert.match(contentType,/text\/event-stream/);
 const tokens=events.filter(e=>typeof e.token==='string').map(e=>e.token);
 assert.ok(tokens.length>1);
 const done=events.find(e=>e.done===true);
 assert.equal(done.message.mode,'retrieval');
 assert.equal(tokens.join(''),done.message.text);
});
test('non-stream chat still returns the whole fixed answer at once',async t=>{
 const {request}=await setup(t,()=>{throw Error('model must not be called')});
 const r=await request('chat',{agentId:'affairs',question:'学生证补办'});
 assert.equal(r.status,200);
 assert.equal(r.message.mode,'local');
 assert.match(r.message.text,/学生证补办可以按这个流程走/);
});
test('streaming chat resets the partial answer before retrying a soft error',async t=>{
 let calls=0;
 const {request,base,getCookie}=await setup(t,async()=>{
  calls+=1;
  return calls===1
   ?sseResponse(JSON.stringify({answer:'绝不能显示的编造内容[99]',citations:[99]}),5)
   :sseResponse(JSON.stringify({answer:'示例学生证补办需要照片和申请表。[1]',citations:[1]}),5);
 });
 await enable(request);
 const {events}=await callStreamChat(base,getCookie,{agentId:'affairs',question:'学生证怎么补办？',cloudConsent:true});
 assert.ok(events.some(e=>e.reset===true));
 assert.equal(calls,2);
 const done=events.find(e=>e.done===true);
 assert.ok(done);
 assert.equal(done.message.text,'示例学生证补办需要照片和申请表。[1]');
 assert.equal(done.message.mode,'ai');
});
test('streaming chat returns a JSON error with the original status before any token',async t=>{
 const {request,base,getCookie}=await setup(t,()=>{throw new Error('network down')});
 await enable(request);
 const res=await fetch(base+'/api/chat/stream',{method:'POST',headers:{'Content-Type':'application/json','X-Campus-Client':'1',Cookie:getCookie()},body:JSON.stringify({agentId:'affairs',question:'学生证怎么补办？',cloudConsent:true})});
 assert.equal(res.status,502);
 assert.match(res.headers.get('content-type')||'',/application\/json/);
 const data=await res.json();
 assert.equal(data.code,'MODEL_NETWORK');
 assert.ok(data.error);
});
test('colloquial questions find the topic while source boilerplate does not outrank the answer',()=>{
 const doc=(id,title,content)=>({id,title,content,agent:'life',status:'approved',cloudAllowed:true});
 const docs=[doc('park','宋夹城体育休闲公园','宋夹城适合散步游览。'),doc('food','早茶茶社','这里提供早茶。\n范围：扬州市区，散步路线需核实。'),doc('museum','扬州博物馆','室内展览。'),doc('coffee','咖啡甜品','庭圆咖啡提供咖啡甜品。')];
 assert.equal(retrieve(docs,'life','周末想出去逛逛')[0].docId,'park');
 assert.equal(retrieve(docs,'life','下雨天可以去哪玩')[0].docId,'museum');
 assert.equal(retrieve(docs,'life','想喝咖啡')[0].docId,'coffee');
 assert.ok(!retrieve(docs,'life','早茶').some(s=>s.docId==='park'));
 const cards=[{...doc('card','校园一卡通','校园卡丢失需要挂失补办。'),agent:'affairs'}, {...doc('student','学生证','学生证补办流程。'),agent:'affairs'}];
 assert.deepEqual(new Set(retrieve(cards,'affairs','卡丢了怎么办').map(s=>s.docId)),new Set(['card','student']));
});

test('a long document cannot displace other relevant sources',()=>{
 const d={id:'a',title:'咖啡',content:'咖啡甜品。'.repeat(500),agent:'life',status:'approved',cloudAllowed:true};
 const sources=retrieve([d,{...d,id:'b',title:'茶社咖啡',content:'咖啡甜品也可在此查询。'}],'life','咖啡');
 assert.ok(sources.slice(0,2).some(s=>s.docId==='b'));
});

const programDoc=(id,name,content='培养专业知识与实践能力。')=>({id,agent:'study',title:`通达学院：${name}学什么`,content,status:'approved',cloudAllowed:true});
test('full-name comparisons retain each named program ahead of broad overlapping catalogs',()=>{
 const docs=[programDoc('software','软件工程','软件设计与开发。'),programDoc('computer','计算机科学与技术','计算机系统与通信。'),
  programDoc('management','大数据管理与应用','管理学、数据分析。'),programDoc('data','数据科学与大数据技术','数据科学、系统开发。'),
  ...Array.from({length:5},(_,i)=>({id:'catalog'+i,agent:'study',status:'approved',cloudAllowed:true,title:'计算机科学与技术和数据科学与大数据技术专业对比目录',content:'计算机科学与技术、数据科学与大数据技术、大数据管理与应用，专业有什么不一样。'}))];
 for(const [q,expected] of [
  ['软件工程和计算机科学与技术到底差在哪，平时分别学些啥？',['software','computer']],
  ['大数据管理与应用和数据科学与大数据技术有啥不一样？',['management','data']]
 ])assert.deepEqual(new Set(retrieve(docs,'study',q,2).map(s=>s.docId)),new Set(expected));
});
test('common program abbreviations support comparisons without query-specific rewrites',()=>{
 const docs=[programDoc('media','网络与新媒体','内容传播与运营。'),programDoc('digital','数字媒体技术','图形技术与动画制作。'),
  programDoc('software','软件工程','软件开发。'),programDoc('computer','计算机科学与技术','计算机系统。')];
 for(const [q,ids] of [['网新和数媒是不是都拍视频？',['media','digital']],['我想学计科，还是软工，课程有什么区别？',['computer','software']]]){
  const hits=retrieve(docs,'study',q,2);assert.deepEqual(new Set(hits.map(s=>s.docId)),new Set(ids));assert.deepEqual(hits.map(s=>s.citation),[1,2]);
 }
});
test('abbreviations embedded in unrelated words do not introduce program sources',()=>{
 const docs=[programDoc('media','网络与新媒体','传播内容运营。'),programDoc('ai','人工智能','机器学习算法。'),
  {id:'network',agent:'study',status:'approved',cloudAllowed:true,title:'校园网新增功能',content:'校园网新增功能。'},
  {id:'api',agent:'study',status:'approved',cloudAllowed:true,title:'OpenAI接口说明',content:'OpenAI接口说明。'}];
 assert.deepEqual(retrieve(docs,'study','校园网新增功能').map(s=>s.docId),['network']);
 assert.deepEqual(retrieve(docs,'study','OpenAI接口说明').map(s=>s.docId),['api']);
 assert.equal(retrieve(docs,'study','AI专业学什么')[0]?.docId,'ai');
});
test('a longer program name and a separate short program mention are distinguished',()=>{
 const docs=[programDoc('electrical','电气工程及其自动化','电机、电力系统。'),programDoc('automation','自动化','过程控制、运动控制。'),
  {id:'course',agent:'study',status:'approved',cloudAllowed:true,title:'自动化相关课程差异目录',content:'课程对比。'}];
 assert.equal(retrieve(docs,'study','电气工程及其自动化有哪些课',1)[0].docId,'electrical');
 assert.deepEqual(new Set(retrieve(docs,'study','电气工程及其自动化和自动化是一回事吗，课程差在哪？',2).map(s=>s.docId)),new Set(['electrical','automation']));
});
test('program alias and comparison coverage never bypass approval, cloud consent or agent scope',()=>{
 const media=programDoc('media','网络与新媒体','传播内容运营。');
 const docs=[{...media,status:'pending'},{...media,id:'offline',status:'offline'},{...media,id:'private',cloudAllowed:false},
  {...media,id:'other',agent:'life'},programDoc('digital','数字媒体技术','图形技术与动画制作。')];
 assert.deepEqual(retrieve(docs,'study','网新和数媒有什么区别').map(s=>s.docId),['digital']);
 assert.deepEqual(retrieve(docs,'life','网新'),[]);
});

test('each provider keeps its own API key and requests never use another provider key',async t=>{
 const auth=[];const {request,opts}=await setup(t,async(u,init)=>{auth.push({url:u,key:init.headers.Authorization});return modelResponse()});
 await request('session',{profile:'admin'});
 let r=await request('config',{provider:'doubao',model:'ep-test-only',apiKey:'fake-doubao-key',enabled:true,dailyLimit:50,consent:true});assert.equal(r.status,200);
 r=await request('config',{provider:'qwen',model:'qwen-plus',apiKey:'',enabled:true,dailyLimit:50,consent:true});
 assert.equal(r.status,400);assert.match(r.error,/请填写千问的 API Key/);
 r=await request('config');assert.equal(r.ai.provider,'doubao');
 r=await request('config',{provider:'qwen',model:'qwen-plus',apiKey:'fake-qwen-key',enabled:true,dailyLimit:50,consent:true});assert.equal(r.status,200);
 assert.deepEqual(r.ai.keys,{qwen:true,deepseek:false,doubao:true});assert.equal(r.ai.hasKey,true);
 assert.ok(!JSON.stringify(r).includes('fake-'),'status must not leak keys');
 await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});
 r=await request('config',{provider:'doubao',model:'ep-test-only',enabled:true,dailyLimit:50,consent:true});assert.equal(r.status,200);assert.equal(r.ai.model,'ep-test-only');
 await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});
 r=await request('config',{provider:'qwen',model:'qwen-plus',enabled:true,dailyLimit:50,consent:true});assert.equal(r.status,200);
 await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料',cloudConsent:true});
 assert.deepEqual(auth.map(x=>x.key),['Bearer fake-qwen-key','Bearer fake-doubao-key','Bearer fake-qwen-key']);
 assert.ok(auth.every(x=>x.url.includes('dashscope')===(x.key==='Bearer fake-qwen-key')));
 r=await request('config',{provider:'qwen',model:'qwen-plus',enabled:false,dailyLimit:50,clearKey:true});
 assert.deepEqual(r.ai.keys,{qwen:false,deepseek:false,doubao:true});
 const saved=JSON.parse(fs.readFileSync(opts.configFile,'utf8'));assert.equal(saved.apiKey,undefined);assert.equal(saved.apiKeys.doubao,'fake-doubao-key');
 r=await request('config',{provider:'deepseek',model:'deepseek-chat',enabled:true,dailyLimit:50,consent:true});assert.match(r.error,/请填写DeepSeek的 API Key/);
});
test('switching demo identity returns the new profile so the page does not snap back',async t=>{
 const {request}=await setup(t);
 let r=await request('session',{profile:'admin'});
 assert.equal(r.status,200);assert.equal(r.profile,'admin');
 assert.equal(r.demoIdentities,true);
 assert.equal((await request('state')).profile,'admin');
 r=await request('session',{profile:'student'});
 assert.equal(r.profile,'student');assert.equal((await request('state')).profile,'student');
});
test('publicMode or demoIdentities false blocks demo identity switching',async t=>{
 async function boot(config){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-test-'));
  const configFile=path.join(dir,'config.json');
  fs.writeFileSync(configFile,JSON.stringify({enabled:false,provider:'doubao',dailyLimit:50,...config}));
  const app=createApp({dataDir:path.join(dir,'data'),configFile});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+app.server.address().port;let cookie='';
  t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
  async function request(route,body){
   const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),Cookie:cookie},body:body?JSON.stringify(body):undefined});
   if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
   const data=await res.json();
   return {status:res.status,...data};
  }
  return {request};
 }
 for(const config of [{publicMode:true},{demoIdentities:false},{publicMode:true,demoIdentities:true}]){
  const {request}=await boot(config);
  const state=await request('state');
  assert.equal(state.status,200);
  assert.equal(state.demoIdentities,false);
  assert.equal(state.ai.demoIdentities,false);
  assert.equal(state.profile,'student');
  for(const profile of ['admin','team','student']){
   const switched=await request('session',{profile});
   assert.equal(switched.status,403);
   assert.match(switched.error,/不能切换演示身份/);
   assert.equal((await request('state')).profile,'student');
  }
 }
});
test('PUBLIC_MODE=1 disables demo identity switching and does not write publicMode to disk',async t=>{
 async function boot(env){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-test-'));
  const configFile=path.join(dir,'config.json');
  fs.writeFileSync(configFile,JSON.stringify({enabled:false,provider:'doubao',dailyLimit:50,demoIdentities:true}));
  const app=createApp({dataDir:path.join(dir,'data'),configFile,env});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+app.server.address().port;let cookie='';
  t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
  async function request(route,body){
   const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),Cookie:cookie},body:body?JSON.stringify(body):undefined});
   if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
   const data=await res.json();
   return {status:res.status,...data};
  }
  return {request,configFile};
 }
 for(const PUBLIC_MODE of ['1','true','YES',' on ']){
  const {request,configFile}=await boot({PUBLIC_MODE});
  const state=await request('state');
  assert.equal(state.status,200);
  assert.equal(state.demoIdentities,false);
  assert.equal(state.ai.demoIdentities,false);
  assert.equal(state.profile,'student');
  const switched=await request('session',{profile:'admin'});
  assert.equal(switched.status,403);
  assert.match(switched.error,/不能切换演示身份/);
  assert.equal((await request('state')).profile,'student');
  assert.notEqual(JSON.parse(fs.readFileSync(configFile,'utf8')).publicMode,true);
 }
 for(const env of [{},{PUBLIC_MODE:'0'},{PUBLIC_MODE:'false'},{PUBLIC_MODE:'no'},{PUBLIC_MODE:'off'}]){
  const {request}=await boot(env);
  const state=await request('state');
  assert.equal(state.demoIdentities,true,JSON.stringify(env));
  const switched=await request('session',{profile:'team'});
  assert.equal(switched.status,200);
  assert.equal(switched.profile,'team');
  assert.equal(switched.demoIdentities,true);
 }
});
test('resaving an already enabled provider with an empty apiKey keeps the key and does not require consent',async t=>{
 const {request,opts}=await setup(t,async()=>modelResponse());
 await request('session',{profile:'admin'});
 let r=await request('config',{provider:'doubao',model:'ep-test-only',apiKey:'fake-doubao-key',enabled:true,dailyLimit:50,consent:true});
 assert.equal(r.status,200);assert.equal(r.ai.verified,false);assert.equal(r.ai.ready,true);
 r=await request('config',{provider:'doubao',model:'ep-test-only',apiKey:'',enabled:true,dailyLimit:40});
 assert.equal(r.status,200);assert.equal(r.ai.keys.doubao,true);assert.equal(r.ai.ready,true);assert.equal(r.ai.enabled,true);
 assert.ok(!JSON.stringify(r).includes('fake-doubao-key'));
 const saved=()=>JSON.parse(fs.readFileSync(opts.configFile,'utf8'));
 assert.equal(saved().apiKeys.doubao,'fake-doubao-key');assert.equal(saved().enabled,true);
 r=await request('config',{provider:'qwen',model:'qwen-plus',apiKey:'fake-qwen-key',enabled:true,dailyLimit:40,consent:true});
 assert.equal(r.status,200);
 r=await request('config',{provider:'doubao',model:'ep-test-only',apiKey:'',enabled:true,dailyLimit:40});
 assert.equal(r.status,200);assert.equal(r.ai.provider,'doubao');
 r=await request('config',{provider:'qwen',model:'qwen-plus',apiKey:'',enabled:true,dailyLimit:40});
 assert.equal(r.status,200);assert.equal(r.ai.provider,'qwen');assert.equal(saved().apiKeys.doubao,'fake-doubao-key');assert.equal(saved().apiKeys.qwen,'fake-qwen-key');
 r=await request('config',{provider:'doubao',model:'ep-renamed',apiKey:'brand-new-key',enabled:true,dailyLimit:40});
 assert.equal(r.status,400);assert.match(r.error,/确认云端传输范围/);
 assert.equal(saved().apiKeys.doubao,'fake-doubao-key');assert.equal(saved().models.doubao,'ep-test-only');
 r=await request('config',{provider:'doubao',model:'ep-test-only',enabled:false,dailyLimit:40});
 assert.equal(r.status,200);assert.equal(saved().enabled,false);assert.equal(saved().apiKeys.doubao,'fake-doubao-key');
 r=await request('config',{provider:'doubao',model:'ep-test-only',apiKey:'',enabled:true,dailyLimit:40});
 assert.equal(r.status,400);assert.match(r.error,/确认云端传输范围/);assert.equal(saved().enabled,false);
 r=await request('config',{provider:'deepseek',model:'deepseek-chat',apiKey:'',enabled:true,dailyLimit:40});
 assert.match(r.error,/请填写DeepSeek的 API Key/);
});
test('model notes stay read-only and the top bar has no config entry',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#admin',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
currentProfile='admin';
state={version:2,agents:[],docs:[],audit:[],chats:{}};
ai={ready:true,verified:false,enabled:true,provider:'doubao',model:'ep-demo',dailyLimit:50,usedToday:0,configIssue:'',hasKey:true,keys:{doubao:true,qwen:false,deepseek:false}};
globalThis.__note=aiStatusNote();
globalThis.__banner=chatBanner();
globalThis.__statusBanner=chatStatusBanner();
globalThis.__adminBar=identityBar();
ai.verified=true;
globalThis.__verifiedNote=aiStatusNote();
ai.verified=false;ai.ready=false;ai.enabled=false;ai.keys.doubao=false;
globalThis.__unreadyNote=aiStatusNote();
globalThis.__unreadyBanner=chatBanner();
currentProfile='student';
globalThis.__studentBar=identityBar();
`,ctx);
 assert.equal(ctx.__note,'豆包已配置');
 assert.equal(ctx.__banner,'');
 assert.equal(ctx.__statusBanner,'');
 assert.equal(ctx.__verifiedNote,'豆包已连接');
 assert.equal(ctx.__unreadyNote,'模型未配置（.env）');
 assert.match(ctx.__unreadyBanner,/\.env/);
 assert.doesNotMatch(ctx.__adminBar,/model-chip|data-action="configure"|配置模型/);
 assert.doesNotMatch(ctx.__studentBar,/model-chip|data-action="configure"|配置模型/);
});
test('review list hides offline for items already offline and offers relist',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#kb',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
currentProfile='admin';
state={version:2,agents:[{id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'d',rules:'r',icon:'home',color:''},{id:'study',name:'校园学习助手',status:'offline',team:'t2',category:'学习资料',description:'d',rules:'r',icon:'book',color:''}],docs:[{id:'d1',title:'图书馆借阅指南',status:'approved',agent:'life',owner:'student',source:'s',date:'2026-09-23',content:'c'},{id:'d3',title:'学生证补办流程',status:'offline',agent:'affairs',owner:'student',source:'s',date:'2026-09-23',content:'c'}],audit:[],chats:{}};
ai={ready:false,provider:'doubao',dailyLimit:50,usedToday:0};
kbTab='approved';globalThis.__approved=kbPage();
kbTab='offline';globalThis.__offline=kbPage();
globalThis.__html=admin();
`,ctx);
 const approved=ctx.__approved,offline=ctx.__offline,html=ctx.__html;
 assert.match(approved,/图书馆借阅指南/);
 assert.match(approved,/data-action="offline" data-kind="doc" data-id="d1">下架/);
 assert.doesNotMatch(approved,/学生证补办流程/);
 assert.match(offline,/学生证补办流程/);
 assert.match(offline,/data-action="online" data-kind="doc" data-id="d3">重新上架/);
 assert.doesNotMatch(offline,/data-id="d3">下架/);
 assert.match(html,/校园生活助手<\/p><small>Agent · 已上线<\/small><\/div><button class="btn danger small" data-action="offline" data-kind="agent" data-id="life">下架<\/button>/);
 assert.match(html,/校园学习助手<\/p><small>Agent · 已下架<\/small><\/div><button class="btn small" data-action="online" data-kind="agent" data-id="study">重新上架<\/button>/);
 assert.doesNotMatch(html,/data-id="study">下架/);
 assert.doesNotMatch(html,/图书馆借阅指南|学生证补办流程/);
 assert.match(html,/<details class="published-fold">/);
 assert.doesNotMatch(html,/<details class="published-fold" open/);
});
test('admin review opens on the pending queue and keeps published items folded',()=>{
 const document={addEventListener(){},getElementById(){return {innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}}},querySelectorAll(){return []}};
 const ctx=vm.createContext({document,URL,URLSearchParams,fetch:async()=>({ok:false,json:async()=>({})}),setTimeout,clearTimeout,location:{hash:'#kb',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},window:{addEventListener(){}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8')+`
currentProfile='admin';
state={version:2,agents:[{id:'life',name:'校园生活助手',status:'published',team:'t1',category:'校园生活',description:'d',rules:'r',icon:'home',color:''},{id:'freshman',name:'新生入学助手',status:'pending',team:'t1',category:'校园生活',description:'报到准备',rules:'r',icon:'home',color:'teal'}],docs:[{id:'d1',title:'图书馆借阅指南',status:'approved',agent:'life',owner:'student',source:'s',date:'2026-09-23',content:'c'},{id:'d4',title:'校园失物招领说明',status:'pending',agent:'life',owner:'student',source:'学生贡献',date:'2026-09-23',content:'c'}],audit:[{action:'资料入库',title:'图书馆借阅指南',reason:'来源清楚',time:'2026/10/25'}],chats:{}};
ai={ready:false,provider:'doubao',dailyLimit:50,usedToday:0};
globalThis.__kb=kbPage();
globalThis.__html=admin();
const dialogEl={innerHTML:'',open:false,classList:{add(){},remove(){}},setAttribute(){},showModal(){this.open=true}};
document.getElementById=id=>id==='modal'?dialogEl:{innerHTML:'',classList:{add(){},remove(){}},setAttribute(){}};
viewDoc('d4');
globalThis.__doc=dialogEl.innerHTML;
reviewReasonForm('doc','d4','approve');
globalThis.__approve=dialogEl.innerHTML;
reviewReasonForm('agent','freshman','reject');
globalThis.__reject=dialogEl.innerHTML;
`,ctx);
 const kb=ctx.__kb,html=ctx.__html;
 assert.match(kb,/校园失物招领说明/);
 assert.match(kb,/查看内容并审核/);
 assert.doesNotMatch(kb,/data-doc-id="d1"/);
 assert.match(kb,/原因：来源清楚/);
 assert.match(kb,/审核要点/);
 assert.match(html,/新生入学助手/);
 assert.match(html,/查看配置并审核/);
 assert.match(html,/<details class="published-fold">/);
 assert.doesNotMatch(html,/<details class="published-fold" open/);
 assert.doesNotMatch(html,/校园失物招领说明/);
 assert.doesNotMatch(ctx.__doc,/id="review-form"/);
 assert.match(ctx.__doc,/data-action="approve"/);
 assert.match(ctx.__doc,/data-action="reject"/);
 assert.match(ctx.__doc,/分类：未分类/);
 assert.match(ctx.__approve,/id="review-form"/);
 assert.match(ctx.__approve,/data-decision="approve"/);
 assert.match(ctx.__approve,/name="reason"[^>]*required/);
 assert.match(ctx.__approve,/id="review-reason-error"[^>]*hidden/);
 assert.match(ctx.__approve,/确认通过/);
 assert.match(ctx.__reject,/data-decision="reject"/);
 assert.match(ctx.__reject,/确认驳回/);
});
test('offlining an already offline document does not append another audit log',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'admin'});
 let r=await request('action',{action:'offline',kind:'doc',id:'d3'});
 assert.equal(r.status,200);
 assert.equal(r.state.docs.find(d=>d.id==='d3').status,'offline');
 assert.equal(r.state.audit.filter(a=>a.action==='下架').length,1);
 const again=await request('action',{action:'offline',kind:'doc',id:'d3'});
 assert.equal(again.status,409);
 assert.match(again.error,/已经下架/);
 r=await request('state');
 assert.equal(r.state.docs.find(d=>d.id==='d3').status,'offline');
 assert.equal(r.state.audit.filter(a=>a.action==='下架').length,1);
 await request('session',{profile:'student'});
 assert.equal((await request('action',{action:'online',kind:'doc',id:'d3'})).status,403);
 await request('session',{profile:'admin'});
 r=await request('state');
 assert.equal(r.state.audit.filter(a=>a.action==='重新上架').length,0);
 r=await request('action',{action:'online',kind:'doc',id:'d3'});
 assert.equal(r.status,200);
 assert.equal(r.state.docs.find(d=>d.id==='d3').status,'approved');
 assert.equal(r.state.audit.filter(a=>a.action==='重新上架').length,1);
 assert.equal(r.state.audit.filter(a=>a.action==='下架').length,1);
 const repeat=await request('action',{action:'online',kind:'doc',id:'d3'});
 assert.equal(repeat.status,409);
 assert.match(repeat.error,/重新上架/);
 r=await request('state');
 assert.equal(r.state.docs.find(d=>d.id==='d3').status,'approved');
 assert.equal(r.state.audit.filter(a=>a.action==='重新上架').length,1);
 const found=await request('chat',{agentId:'affairs',question:'学生证怎么补办？'});
 assert.equal(found.message.sources[0].docId,'d3');
 r=await request('action',{action:'offline',kind:'agent',id:'study'});
 assert.equal(r.status,200);
 assert.equal(r.state.agents.find(a=>a.id==='study').status,'offline');
 assert.equal((await request('action',{action:'offline',kind:'agent',id:'study'})).status,409);
 r=await request('state');
 assert.equal(r.state.audit.filter(a=>a.action==='下架'&&a.title==='校园学习助手').length,1);
 r=await request('action',{action:'online',kind:'agent',id:'study'});
 assert.equal(r.status,200);
 assert.equal(r.state.agents.find(a=>a.id==='study').status,'published');
 assert.equal(r.state.audit.filter(a=>a.action==='重新上架'&&a.title==='校园学习助手').length,1);
});
const MENU_CONTENT='食堂菜单价格照片 OCR 整理（第 1 组）\n拍摄日期：2026-10-11\n资料状态：OCR 初稿，价格与菜名必须人工核对后才能作为正式推荐。\n【照片 1｜menu.jpeg】\n东坡肉（识别置信度 0.996）；6元（识别置信度 0.998）；精品快餐（识别置信度 0.999）；上海酱鸭（识别置信度 0.992）；6元（识别置信度 0.999）；椒麻口水鸡（识别置信度 0.998）；6元（识别置信度 0.998）；\n';
function menuDoc(){return {id:'menu1',agent:'life',status:'approved',cloudAllowed:true,title:'通达学院食堂菜单价格照片 OCR 初稿（第1组）',content:MENU_CONTENT,source:'食堂现场照片',date:'2026-10-11'}}
test('canteen wording hits menu dishes while each agent still retrieves its own materials',()=>{
 const menu=menuDoc();
 const restaurant={id:'rest',agent:'life',status:'approved',cloudAllowed:true,title:'淮扬菜馆',content:'适合下馆子聚餐的淮扬菜和美食。'};
 const docs=[...seed.docs,menu,restaurant];
 assert.equal(canteenMenuIntent('食堂有什么好吃的'),true);
 assert.equal(canteenMenuIntent('食堂今天有什么好吃的菜'),true);
 assert.equal(canteenMenuIntent('学生证怎么补办'),false);
 assert.equal(canteenMenuIntent('课程复习怎么安排'),false);
 assert.equal(canteenMenuIntent('图书馆几点开放'),false);
 assert.equal(canteenMenuIntent('食堂晚上几点关门'),false);
 const colloquial=retrieve(docs,'life','食堂今天有什么好吃的菜');
 assert.equal(colloquial[0].docId,'menu1');
 assert.match(colloquial[0].excerpt,/东坡肉/);
 assert.match(colloquial[0].excerpt,/6元/);
 assert.ok(!colloquial.some(s=>s.docId==='rest'));
 assert.equal(retrieve(docs,'life','食堂有什么好吃的')[0].docId,'menu1');
 assert.equal(retrieve(docs,'life','图书馆几点开放')[0].docId,'d1');
 assert.equal(retrieve(docs,'affairs','学生证怎么补办')[0].docId,'d3');
 assert.equal(retrieve(docs,'study','课程复习怎么安排')[0].docId,'d2');
 assert.ok(!retrieve(docs,'affairs','食堂有什么好吃的').some(s=>s.docId==='menu1'));
 assert.ok(!retrieve(docs,'study','食堂有什么好吃的').some(s=>s.docId==='menu1'));
});
test('life, affairs and study chats cite their own materials, and any agent can surface the life canteen menu',async t=>{
 let calls=0;
 const {request}=await setup(t,async(_url,opts)=>{
  calls++;
  const body=JSON.parse(opts.body);
  const system=body.messages[0].content;
  const user=JSON.parse(body.messages[1].content);
  assert.match(system,/不要用「根据提供的资料」/);
  assert.match(system,/没有可引用的食堂相关菜品信息/);
  assert.doesNotMatch(system,/publicMode/);
  if(String(user.question).includes('食堂')){
   assert.ok(user.sources.some(s=>/食堂菜单/.test(s.title)));
   assert.match(system,/本次已附上食堂菜单摘录/);
   if(String(user.question).includes('直接引用'))return modelResponse('窗口有东坡肉 6元、上海酱鸭 6元。[1]',[1]);
   return modelResponse('当前没有可引用的食堂相关菜品信息',[]);
  }
  assert.equal(user.sources.length,1);
  return modelResponse('按资料说明一下。[1]',[1]);
 });
 const before=await request('chat',{agentId:'affairs',question:'食堂有什么好吃的'});
 assert.equal(before.message.mode,'no_evidence');
 assert.match(before.message.text,/知识库里暂时没有找到食堂/);
 assert.doesNotMatch(before.message.text,/校园生活助手/);
 assert.doesNotMatch(before.message.text,/没有可引用的食堂/);
 assert.equal(calls,0);
 const up=await request('action',{action:'upload',agent:'life',title:'通达学院食堂菜单价格照片 OCR 初稿（第1组）',source:'本人提供的食堂现场照片',content:MENU_CONTENT,sourceKind:'unknown',publishedAt:'2026-10-11',collectedAt:'2026-10-11',cloudAllowed:true});
 const menuId=up.state.docs.find(d=>d.title.includes('食堂菜单')).id;
 assert.equal((await request('chat',{agentId:'life',question:'食堂有什么好吃的'})).message.mode,'no_evidence');
 await request('session',{profile:'admin'});
 assert.equal((await request('action',{action:'review',kind:'doc',id:menuId,decision:'approve',reason:'菜单照片可以入库'})).status,200);
 const domain={life:['图书馆几点开放？','d1'],affairs:['学生证怎么补办？','d3'],study:['课程复习怎么安排？','d2']};
 for(const profile of ['student','team','admin']){
  await request('session',{profile});
  for(const [agentId,[question,docId]] of Object.entries(domain)){
   const r=await request('chat',{agentId,question});
   assert.equal(r.message.mode,'retrieval',profile+' '+agentId);
   assert.equal(r.message.sources[0].docId,docId,profile+' '+agentId);
   assert.doesNotMatch(r.message.text,/根据提供的资料|可参考以下内容|供你参考/);
  }
  for(const agentId of ['life','affairs','study']){
   const r=await request('chat',{agentId,question:'食堂有什么好吃的'});
   assert.equal(r.message.mode,'retrieval',profile+' '+agentId+' canteen');
   assert.ok(r.message.sources.some(s=>s.docId===menuId));
   assert.match(r.message.text,/东坡肉/);
   assert.match(r.message.text,/6元/);
   assert.match(r.message.text,/上海酱鸭/);
   assert.doesNotMatch(r.message.text,/没有可引用的食堂|根据提供的资料|可参考以下内容/);
  }
 }
 assert.equal(calls,0);
 await enable(request);
 for(const profile of ['student','team','admin']){
  await request('session',{profile});
  for(const agentId of ['life','affairs','study']){
   const denied=await request('chat',{agentId,question:'食堂有什么好吃的',cloudConsent:true});
   assert.equal(denied.message.mode,'retrieval',profile+' '+agentId);
   assert.match(denied.message.text,/东坡肉/);
   assert.match(denied.message.text,/椒麻口水鸡/);
   assert.doesNotMatch(denied.message.text,/没有可引用的食堂/);
   assert.ok(denied.message.sources.some(s=>s.docId===menuId));
   const cited=await request('chat',{agentId,question:'请直接引用食堂菜单',cloudConsent:true});
   assert.equal(cited.message.mode,'ai');
   assert.match(cited.message.text,/东坡肉 6元/);
   assert.ok(cited.message.sources.some(s=>s.docId===menuId));
  }
  const affairs=await request('chat',{agentId:'affairs',question:'学生证怎么补办？',cloudConsent:true});
  assert.equal(affairs.message.mode,'ai');
  assert.equal(affairs.message.sources[0].docId,'d3');
  const study=await request('chat',{agentId:'study',question:'课程复习怎么安排？',cloudConsent:true});
  assert.equal(study.message.mode,'ai');
  assert.equal(study.message.sources[0].docId,'d2');
  const life=await request('chat',{agentId:'life',question:'图书馆几点开放？',cloudConsent:true});
  assert.equal(life.message.mode,'ai');
  assert.equal(life.message.sources[0].docId,'d1');
 }
 assert.ok(calls>=9);
});
test('legacy single apiKey/model config migrates only to the saved provider',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const configFile=path.join(dir,'config.json');fs.writeFileSync(configFile,JSON.stringify({enabled:true,provider:'doubao',model:'ep-legacy',apiKey:'fake-legacy-key',dailyLimit:50}));
 const app=createApp({dataDir:path.join(dir,'data'),configFile});const s=app.status();
 assert.deepEqual(s.keys,{qwen:false,deepseek:false,doubao:true});assert.equal(s.model,'ep-legacy');assert.equal(s.hasKey,true);assert.equal(s.ready,true);
 assert.ok(!JSON.stringify(s).includes('fake-legacy-key'));
});
test('assistant conversations are isolated per account and deletion is owner-only',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-isolation-'));
 const app=createApp({dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json'),fetchImpl:()=>{throw new Error('must not call')}});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 const jars={a:'',b:''};
 async function request(who,route,body){
  const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),...(jars[who]?{Cookie:jars[who]}:{})},body:body?JSON.stringify(body):undefined});
  if(res.headers.get('set-cookie'))jars[who]=res.headers.get('set-cookie').split(';')[0];
  return {status:res.status,...await res.json()};
 }
 assert.equal((await request('a','auth/register',{username:'alpha01',password:'secret12',displayName:'甲同学'})).status,200);
 assert.equal((await request('b','auth/register',{username:'beta01',password:'secret12',displayName:'乙同学'})).status,200);
 const sent=await request('a','chat',{agentId:'affairs',question:'甲同学的私密问题',cloudConsent:true});
 assert.equal(sent.status,200);assert.ok(sent.conversationId);assert.equal(sent.state.conversations.length,1);
 const cid=sent.conversationId;
 const otherState=await request('b','state');
 assert.equal(otherState.state.conversations.length,0);
 assert.deepEqual(Object.keys(otherState.state.chats),[]);
 assert.equal((await request('b','chat/conversation?id='+encodeURIComponent(cid))).status,404);
 assert.equal((await request('b','chat/delete',{conversationId:cid})).status,404);
 const own=await request('a','chat/conversation?id='+encodeURIComponent(cid));
 assert.equal(own.status,200);assert.equal(own.conversation.messages.length,2);
 assert.doesNotMatch(JSON.stringify(own),/owner/);
 const again=await request('a','chat',{agentId:'affairs',question:'甲的第二个问题',conversationId:cid,cloudConsent:true});
 assert.equal(again.status,200);assert.equal(again.conversationId,cid);assert.equal(again.conversation.messageCount,4);
 const life=await request('a','chat',{agentId:'life',question:'图书馆几点开放？',cloudConsent:true});
 assert.equal(life.status,200);assert.ok(life.conversationId);
 assert.equal((await request('b','chat/conversation?id='+encodeURIComponent(life.conversationId))).status,404);
 assert.equal((await request('b','chat/delete',{conversationId:life.conversationId})).status,404);
 assert.equal((await request('a','state')).state.conversations.length,2);
 assert.equal((await request('b','state')).state.conversations.length,0);
 const lifeAgain=await request('a','chat',{agentId:'life',question:'开放到几点？',conversationId:life.conversationId,cloudConsent:true});
 assert.equal(lifeAgain.status,200);assert.equal(lifeAgain.conversation.messageCount,4);
 assert.equal((await request('b','chat',{agentId:'affairs',question:'乙同学自己的问题',cloudConsent:true})).status,200);
 assert.equal((await request('a','state')).state.conversations.length,2);
 assert.equal((await request('b','state')).state.conversations.length,1);
 assert.equal((await request('a','chat/delete',{conversationId:cid})).status,200);
 assert.equal((await request('a','chat/conversation?id='+encodeURIComponent(cid))).status,404);
 assert.equal((await request('a','state')).state.conversations.length,1);
});
test('anonymous public sessions get separate conversation spaces',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-guest-'));
 const app=createApp({dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json'),fetchImpl:()=>{throw new Error('must not call')},env:{PUBLIC_MODE:'1'}});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 const jars={a:'',b:''};
 async function request(who,route,body){
  const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),...(jars[who]?{Cookie:jars[who]}:{})},body:body?JSON.stringify(body):undefined});
  if(res.headers.get('set-cookie'))jars[who]=res.headers.get('set-cookie').split(';')[0];
  return {status:res.status,...await res.json()};
 }
 const sent=await request('a','chat',{agentId:'affairs',question:'匿名会话一',cloudConsent:true});
 assert.equal(sent.status,200);assert.ok(sent.conversationId);
 const stateB=await request('b','state');
 assert.equal(stateB.state.conversations.length,0);
 assert.deepEqual(Object.keys(stateB.state.chats),[]);
 assert.equal((await request('b','chat/conversation?id='+encodeURIComponent(sent.conversationId))).status,404);
});
test('legacy actor affairs chats migrate to demo owner and leave no shared key',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-migrate-'));
 const dataDir=path.join(dir,'data');fs.mkdirSync(dataDir,{recursive:true});
 const legacy={...structuredClone(seed),chats:{'student:affairs':[
  {role:'user',text:'旧共享问题'},
  {role:'assistant',text:'旧共享回答',mode:'local',time:'2026-11-01T10:00:00.000Z'}
 ]}};
 fs.writeFileSync(path.join(dataDir,'store.json'),JSON.stringify(legacy,null,2));
 const app=createApp({dataDir,configFile:path.join(dir,'config.json'),fetchImpl:()=>{throw new Error('must not call')}});
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const state=app.stateFor('student');
 assert.equal(state.conversations.length,1);
 assert.equal(state.conversations[0].title,'旧共享问题');
 assert.ok(state.chats['student:affairs']);
 const saved=JSON.parse(fs.readFileSync(path.join(dataDir,'store.json'),'utf8'));
 assert.equal('student:affairs' in saved.chats,false);
 assert.equal(Object.values(saved.conversations)[0].owner,'demo:student');
});
test('student uploads stay private to the account that submitted them',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-doc-owner-'));
 const app=createApp({dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json'),fetchImpl:()=>{throw new Error('must not call')}});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 const jars={a:'',b:'',admin:''};
 async function request(who,route,body){
  const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),...(jars[who]?{Cookie:jars[who]}:{})},body:body?JSON.stringify(body):undefined});
  if(res.headers.get('set-cookie'))jars[who]=res.headers.get('set-cookie').split(';')[0];
  return {status:res.status,...await res.json()};
 }
 await request('a','auth/register',{username:'gamma01',password:'secret12',displayName:'甲同学'});
 await request('b','auth/register',{username:'delta01',password:'secret12',displayName:'乙同学'});
 const made=await request('a','action',{action:'upload',agent:'affairs',title:'甲的待审资料',source:'本人整理',content:'仅供本人查看的待审内容。',cloudAllowed:true});
 assert.equal(made.status,200);
 const doc=made.state.docs.find(d=>d.title==='甲的待审资料');assert.ok(doc);assert.match(doc.owner,/^acct:/);
 const bDocs=await request('b','state');
 assert.equal(bDocs.state.docs.some(d=>d.title==='甲的待审资料'),false);
 await request('admin','session',{profile:'admin'});
 assert.equal((await request('admin','action',{action:'review',kind:'doc',id:doc.id,decision:'reject',reason:'请补充来源'})).status,200);
 assert.equal((await request('b','action',{action:'editDoc',id:doc.id,title:'乙试图修改',source:'s',content:'c'})).status,403);
 const edited=await request('a','action',{action:'editDoc',id:doc.id,title:'甲补充后的资料',source:'本人整理',content:'补充来源后的内容。'});
 assert.equal(edited.status,200);assert.equal(edited.state.docs.find(d=>d.id===doc.id).status,'pending');
});
test('knowledge-only assistants never search or call weather even when configured',async t=>{
 let searchCalls=0,weatherCalls=0,modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;return modelResponse('图书馆开放时间见资料。[1]',[1])},{search:{...webSearchConfig,agents:['affairs','life','study'],identities:['admin','team','student']},searchFetchImpl:async()=>{searchCalls++;throw new Error('search must not be called')},weatherFetchImpl:async()=>{weatherCalls++;throw new Error('weather must not be called')}});
 await enable(request);
 const life=await request('chat',{agentId:'life',question:'图书馆几点开放？',cloudConsent:true,webConsent:true});
 assert.equal(life.status,200);assert.equal(life.message.mode,'ai');assert.equal(life.message.sources[0].docId,'d1');
 assert.equal(searchCalls,0);assert.equal(weatherCalls,0);assert.equal(modelCalls,1);
 const gallery=await request('chat',{agentId:'affairs',question:'今天扬州天气怎么样？',scope:'gallery',cloudConsent:true,webConsent:true});
 assert.equal(gallery.status,200);assert.equal(gallery.message.mode,'no_evidence');assert.deepEqual(gallery.message.sources,[]);
 assert.match(gallery.message.text,/本地知识库暂时没有找到/);
 assert.equal(searchCalls,0);assert.equal(weatherCalls,0);assert.equal(modelCalls,1);
});
test('knowledge-only assistants answer from local material and require citations',async t=>{
 let payload;
 const {request}=await setup(t,async(_url,init)=>{payload=JSON.parse(init.body);return modelResponse('开放时间以资料为准。[1]',[1])});
 await enable(request);
 const r=await request('chat',{agentId:'life',question:'图书馆几点开放？',cloudConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'ai');assert.equal(r.message.sources[0].docId,'d1');
 assert.match(payload.messages[0].content,/本地知识库模式/);
 assert.match(payload.messages[0].content,/只能使用本轮 sources 中的已审核资料回答/);
 assert.match(payload.messages[1].content,/图书馆/);
 await assert.rejects(
  ()=>generate({provider:'doubao',model:'test',apiKey:'test-key-not-real'},seed.agents.find(a=>a.id==='life'),'图书馆几点开放？',[{citation:1,title:'图书馆借阅指南',excerpt:'开放时间 08:00—22:00。'}],async()=>modelResponse('这是一段没有引用的回答。',[]),'',{requireCitations:true}),
  /没有引用本轮资料|无效引用/
 );
});
test('knowledge-only assistants refuse unrelated questions without calling the model',async t=>{
 let modelCalls=0;
 const {request}=await setup(t,async()=>{modelCalls++;throw new Error('model must not be called')});
 await enable(request);
 const r=await request('chat',{agentId:'study',question:'宇宙黑洞',cloudConsent:true,webConsent:true});
 assert.equal(r.status,200);assert.equal(r.message.mode,'no_evidence');assert.deepEqual(r.message.sources,[]);
 assert.match(r.message.text,/本地知识库暂时没有找到/);assert.equal(modelCalls,0);
});
test('knowledge-only model output without citations retries and falls back to local excerpts',async t=>{
 let calls=0;
 const {request}=await setup(t,async()=>{calls++;return modelResponse('图书馆开放时间在资料里有写。',[])});
 await enable(request);
 const r=await request('chat',{agentId:'life',question:'图书馆几点开放？',cloudConsent:true});
 assert.equal(r.status,200);assert.equal(calls,2);
 assert.equal(r.message.mode,'format_fallback');
 assert.equal(r.message.sources[0].docId,'d1');
 assert.match(r.message.text,/资料里相关的内容先列在这里/);
});
