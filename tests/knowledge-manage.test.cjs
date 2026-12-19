const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('../lib/backend.cjs');

async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-kbmanage-'));
 const opts={dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json')};
 const app=createApp(opts);await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;let cookie='';
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 async function request(route,body,headers={}){const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),Cookie:cookie,...headers},body:body?JSON.stringify(body):undefined});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();return {status:res.status,...data}}
 return {request,base,opts,dir,app,storeFile:path.join(dir,'data','store.json')};
}

test('reviewer can edit any document; reason optional; status unchanged; history keeps before content',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'team'});
 let r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆开放时间（更新）',agent:'life',source:'学校官网更新',content:'新内容：图书馆早上七点开门。',reason:'更新开放时间'});
 assert.equal(r.status,200);
 const d=r.state.docs.find(x=>x.id==='d1');
 assert.equal(d.status,'approved');assert.equal(d.title,'图书馆开放时间（更新）');
 assert.match(d.content,/七点开门/);
 assert.equal(d.history.length,1);
 assert.equal(d.history[0].reason,'更新开放时间');
 assert.equal(d.history[0].by,'校集团队');
 assert.match(d.history[0].before.content,/图书馆开放时间为周一至周日/);
 assert.match(d.history[0].before.title,/图书馆借阅指南/);
 assert.ok(r.state.docAudit.some(a=>a.action==='修改资料'&&a.reason==='更新开放时间'));
 r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆开放时间（再改）',agent:'life',source:'x',content:'新内容：图书馆早上七点开门。'});
 assert.equal(r.status,200);
 let d2=r.state.docs.find(x=>x.id==='d1');
 assert.equal(d2.title,'图书馆开放时间（再改）');assert.equal(d2.history.length,2);assert.equal(d2.history[1].reason,'');
 assert.ok(r.state.docAudit.some(a=>a.action==='修改资料'&&a.title==='图书馆开放时间（再改）'&&!a.reason));
 r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆开放时间（空原因）',agent:'life',source:'x',content:'新内容：图书馆早上七点开门。',reason:'   '});
 assert.equal(r.status,200);
 r=await request('action',{action:'updateDoc',id:'d1',title:'超长原因',agent:'life',source:'x',content:'y',reason:'原'.repeat(301)});
 assert.equal(r.status,400);assert.match(r.error,/修改原因/);
 const chat=await request('chat',{agentId:'life',question:'图书馆几点开门'});
 assert.ok(chat.message.sources.some(s=>s.docId==='d1'),'updated doc should still be retrieved');
 assert.match(chat.message.text,/七点开门/);
 await request('session',{profile:'student'});
 assert.equal((await request('action',{action:'updateDoc',id:'d1',title:'篡改',agent:'life',source:'x',content:'y',reason:'越权'})).status,403);
});

test('document status stays the same when editing offline or pending items; trashed items cannot be edited',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'team'});
 let r=await request('action',{action:'offline',kind:'doc',id:'d1'});
 assert.equal(r.status,200);
 r=await request('action',{action:'updateDoc',id:'d1',title:'已下架资料修改',agent:'life',source:'演示资料',content:'修改后的正文',reason:'补充说明'});
 assert.equal(r.status,200);assert.equal(r.state.docs.find(d=>d.id==='d1').status,'offline');
 r=await request('action',{action:'updateDoc',id:'d4',title:'待审资料修改',agent:'life',source:'学生贡献',content:'修改后的待审正文',reason:'帮学生整理'});
 assert.equal(r.status,200);assert.equal(r.state.docs.find(d=>d.id==='d4').status,'pending');
 await request('action',{action:'deleteDoc',id:'d1'});
 r=await request('action',{action:'updateDoc',id:'d1',title:'回收站里改',agent:'life',source:'演示资料',content:'x',reason:'尝试'});
 assert.equal(r.status,404);
});

test('history keeps only the latest five edits',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'team'});
 for(let i=1;i<=6;i++){
  const r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南（虚构示例）',agent:'life',source:'演示资料',content:'第 '+i+' 版内容',reason:'第 '+i+' 次修改'});
  assert.equal(r.status,200);
 }
 await request('session',{profile:'admin'});
 const r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南（虚构示例）',agent:'life',source:'演示资料',content:'第 7 版内容',reason:'第 7 次修改'});
 const d=r.state.docs.find(x=>x.id==='d1');
 assert.equal(d.history.length,5);
 assert.equal(d.history[0].before.content,'第 2 版内容');
 assert.equal(d.history[4].before.content,'第 6 版内容');
 assert.equal(d.history[4].by,'平台管理员');
});

test('changing assistant drops a category that no longer exists; unknown categories are cleared',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'team'});
 await request('action',{action:'addCategory',agent:'life',name:'图书馆'});
 await request('action',{action:'addCategory',agent:'study',name:'专业介绍与招生'});
 let r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南',agent:'life',category:'图书馆',source:'演示资料',content:'正文',reason:'补分类'});
 assert.equal(r.state.docs.find(d=>d.id==='d1').category,'图书馆');
 r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南',agent:'life',category:'不存在的分类',source:'演示资料',content:'正文',reason:'错分类'});
 assert.equal('category' in r.state.docs.find(d=>d.id==='d1'),false);
 await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南',agent:'life',category:'图书馆',source:'演示资料',content:'正文',reason:'再分类'});
 r=await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南',agent:'study',category:'图书馆',source:'演示资料',content:'正文',reason:'换助手'});
 const d=r.state.docs.find(x=>x.id==='d1');
 assert.equal(d.agent,'study');assert.equal('category' in d,false);
});

test('deleting moves a document to the recycle bin, clears cited conversations, restore keeps its previous status; purge removes it',async t=>{
 const {request,storeFile}=await setup(t);
 await request('session',{profile:'student'});
 const chat=await request('chat',{agentId:'affairs',question:'学生证补办需要什么材料'});
 assert.ok(chat.message.sources.some(s=>s.docId==='d3'));
 assert.ok(Object.keys(chat.state.conversations||{}).length>0);
 await request('session',{profile:'team'});
 let r=await request('action',{action:'deleteDoc',id:'d3'});
 assert.equal(r.status,200);
 assert.equal(r.state.docs.some(d=>d.id==='d3'),false);
 const inTrash=r.state.trash.find(d=>d.id==='d3');
 assert.ok(inTrash);assert.equal(inTrash.deletedFrom,'approved');assert.equal(inTrash.ownerKind,'学生');
 assert.equal(Object.keys(r.state.conversations).length,0,'cited conversations are cleared on delete');
 await request('session',{profile:'student'});
 let s=await request('state');
 assert.equal(s.state.docs.some(d=>d.id==='d3'),false);
 assert.equal('trash' in s.state,false);
 await request('session',{profile:'team'});
 await request('action',{action:'deleteDoc',id:'d4'});
 r=await request('action',{action:'restoreDoc',id:'d4'});
 assert.equal(r.status,200);
 assert.equal(r.state.docs.find(d=>d.id==='d4').status,'pending');
 r=await request('action',{action:'restoreDoc',id:'d3'});
 assert.equal(r.state.docs.find(d=>d.id==='d3').status,'approved');
 assert.equal(r.state.trash.length,0);
 assert.ok(r.state.docAudit.some(a=>a.action==='删除')&&r.state.docAudit.some(a=>a.action==='恢复'));
 await request('action',{action:'deleteDoc',id:'d4'});
 r=await request('action',{action:'purgeDoc',id:'d4'});
 assert.equal(r.status,200);assert.equal(r.state.trash.length,0);
 assert.equal(r.state.docs.some(d=>d.id==='d4'),false);
 assert.ok(r.state.docAudit.some(a=>a.action==='彻底删除'&&/失物招领/.test(a.title)));
 const stored=JSON.parse(fs.readFileSync(storeFile,'utf8'));
 assert.equal(stored.docs.some(d=>d.id==='d4'),false);
 assert.equal((stored.trash||[]).some(d=>d.id==='d4'),false);
 assert.equal((await request('action',{action:'restoreDoc',id:'d4'})).status,404);
 assert.equal((await request('action',{action:'purgeDoc',id:'d4'})).status,404);
});

test('categories can be added, renamed and removed under their own rules; rename follows documents',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'team'});
 let r=await request('action',{action:'addCategory',agent:'life',name:'图书馆'});
 assert.equal(r.status,200);assert.deepEqual(r.state.docCategories.life,['图书馆']);
 assert.equal((await request('action',{action:'addCategory',agent:'life',name:'图书馆'})).status,409);
 assert.equal((await request('action',{action:'addCategory',agent:'life',name:'   '})).status,400);
 assert.equal((await request('action',{action:'addCategory',agent:'nope',name:'分类'})).status,400);
 await request('action',{action:'addCategory',agent:'life',name:'宿舍生活'});
 await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南',agent:'life',category:'图书馆',source:'演示资料',content:'正文',reason:'补分类'});
 r=await request('action',{action:'renameCategory',agent:'life',from:'图书馆',to:'图书馆与自习'});
 assert.equal(r.status,200);
 assert.deepEqual(r.state.docCategories.life,['图书馆与自习','宿舍生活']);
 assert.equal(r.state.docs.find(d=>d.id==='d1').category,'图书馆与自习');
 assert.equal((await request('action',{action:'renameCategory',agent:'life',from:'图书馆与自习',to:'宿舍生活'})).status,409);
 assert.equal((await request('action',{action:'renameCategory',agent:'life',from:'不存在',to:'新名'})).status,404);
 let res=await request('action',{action:'removeCategory',agent:'life',name:'图书馆与自习'});
 assert.equal(res.status,409);assert.match(res.error,/还有资料/);
 r=await request('action',{action:'removeCategory',agent:'life',name:'宿舍生活'});
 assert.deepEqual(r.state.docCategories.life,['图书馆与自习']);
 await request('action',{action:'updateDoc',id:'d1',title:'图书馆借阅指南',agent:'life',category:'',source:'演示资料',content:'正文',reason:'去分类'});
 r=await request('action',{action:'removeCategory',agent:'life',name:'图书馆与自习'});
 assert.deepEqual(r.state.docCategories.life,[]);
});
