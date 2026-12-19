const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createApp}=require('../lib/backend.cjs');

async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-kbreview-'));
 const opts={dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json')};
 const app=createApp(opts);await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;let cookie='';
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 async function request(route,body,headers={}){const res=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),Cookie:cookie,...headers},body:body?JSON.stringify(body):undefined});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();return {status:res.status,...data}}
 return {request,base,opts,dir,app};
}

test('team can review, offline and relist documents, but cannot manage agents',async t=>{
 const {request}=await setup(t);
 const up=await request('action',{action:'upload',agent:'life',title:'待审资料甲乙',source:'学校官网',content:'正文内容。',cloudAllowed:true});
 const id=up.state.docs.find(d=>d.title==='待审资料甲乙').id;
 await request('session',{profile:'team'});
 let r=await request('action',{action:'review',kind:'doc',id,decision:'approve',reason:'来源清楚'});
 assert.equal(r.status,200);
 assert.equal(r.state.docs.find(d=>d.id===id).status,'approved');
 assert.ok(r.state.docAudit.some(a=>a.action==='资料入库'&&a.title==='待审资料甲乙'));
 const up2=await request('action',{action:'upload',agent:'life',title:'待审资料丙丁',source:'学校官网',content:'正文内容。',cloudAllowed:true});
 const id2=up2.state.docs.find(d=>d.title==='待审资料丙丁').id;
 r=await request('action',{action:'review',kind:'doc',id:id2,decision:'reject',reason:'请补充来源'});
 assert.equal(r.status,200);assert.equal(r.state.docs.find(d=>d.id===id2).status,'rejected');
 assert.equal((await request('action',{action:'review',kind:'agent',id:'freshman',decision:'approve',reason:'可以上线'})).status,403);
 assert.equal((await request('action',{action:'offline',kind:'agent',id:'life'})).status,403);
 assert.equal((await request('action',{action:'online',kind:'agent',id:'life'})).status,403);
 r=await request('action',{action:'offline',kind:'doc',id});
 assert.equal(r.status,200);assert.equal(r.state.docs.find(d=>d.id===id).status,'offline');
 r=await request('action',{action:'online',kind:'doc',id});
 assert.equal(r.status,200);assert.equal(r.state.docs.find(d=>d.id===id).status,'approved');
});

test('students cannot review, offline, edit, delete or manage categories',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'team'});
 const up=await request('action',{action:'upload',agent:'life',title:'校集团队待审',source:'学校官网',content:'正文。',cloudAllowed:true});
 const id=up.state.docs.find(d=>d.title==='校集团队待审').id;
 await request('session',{profile:'student'});
 for(const body of [
  {action:'review',kind:'doc',id,decision:'approve',reason:'试图通过'},
  {action:'review',kind:'doc',id,decision:'reject',reason:'试图驳回'},
  {action:'offline',kind:'doc',id},
  {action:'online',kind:'doc',id:'d1'},
  {action:'updateDoc',id,title:'改',agent:'life',source:'来源',content:'正文',reason:'原因'},
  {action:'deleteDoc',id},
  {action:'restoreDoc',id},
  {action:'purgeDoc',id},
  {action:'addCategory',agent:'life',name:'图书馆'},
  {action:'renameCategory',agent:'life',from:'图书馆',to:'新名'},
  {action:'removeCategory',agent:'life',name:'图书馆'}
 ]){
  const r=await request('action',body);
  assert.equal(r.status,403,body.action+' should be forbidden for students');
 }
});

test('direct upload requires a knowledge-base reviewer; students stay pending',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'student'});
 let up=await request('action',{action:'upload',agent:'life',title:'学生直传尝试',source:'来源',content:'正文。',cloudAllowed:true,directApprove:true});
 let doc=up.state.docs.find(d=>d.title==='学生直传尝试');
 assert.equal(doc.status,'pending');
 assert.equal(doc.ownerKind,undefined);
 assert.equal('trash' in up.state,false);
 assert.equal('docCategories' in up.state,false);
 await request('session',{profile:'team'});
 up=await request('action',{action:'upload',agent:'life',title:'校集团队直传',source:'来源',content:'正文。',cloudAllowed:true,directApprove:true});
 doc=up.state.docs.find(d=>d.title==='校集团队直传');
 assert.equal(doc.status,'approved');assert.equal(doc.ownerKind,'校集团队');
 assert.ok(up.state.docAudit.some(a=>a.action==='资料入库'&&a.title==='校集团队直传'&&/直接入库/.test(a.reason||'')));
 assert.ok(Array.isArray(up.state.trash));
 assert.equal(typeof up.state.docCategories,'object');
 up=await request('action',{action:'upload',agent:'life',title:'校集团队默认待审',source:'来源',content:'正文。',cloudAllowed:true});
 assert.equal(up.state.docs.find(d=>d.title==='校集团队默认待审').status,'pending');
 await request('session',{profile:'admin'});
 up=await request('action',{action:'upload',agent:'life',title:'管理员直传',source:'来源',content:'正文。',cloudAllowed:true,directApprove:true});
 assert.equal(up.state.docs.find(d=>d.title==='管理员直传').status,'approved');
 assert.equal(up.state.docs.find(d=>d.title==='管理员直传').ownerKind,'平台管理员');
 await request('session',{profile:'student'});
 up=await request('action',{action:'upload',agent:'life',title:'学生普通提交',source:'来源',content:'正文。',cloudAllowed:true});
 assert.equal(up.state.docs.find(d=>d.title==='学生普通提交').status,'pending');
 await request('session',{profile:'team'});
 const state=(await request('state')).state;
 assert.equal(state.docs.find(d=>d.title==='学生普通提交').ownerKind,'学生');
 assert.equal(state.docs.find(d=>d.title==='学生普通提交').status,'pending');
});

test('upload keeps a known category for its own assistant and drops unknown or foreign categories',async t=>{
 const {request}=await setup(t);
 await request('session',{profile:'team'});
 await request('action',{action:'addCategory',agent:'life',name:'图书馆'});
 let up=await request('action',{action:'upload',agent:'life',title:'带分类资料',source:'来源',content:'正文。',cloudAllowed:true,category:'图书馆'});
 assert.equal(up.state.docs.find(d=>d.title==='带分类资料').category,'图书馆');
 up=await request('action',{action:'upload',agent:'life',title:'不存在的分类',source:'来源',content:'正文。',cloudAllowed:true,category:'不存在的分类'});
 assert.equal('category' in up.state.docs.find(d=>d.title==='不存在的分类'),false);
 up=await request('action',{action:'upload',agent:'study',title:'跨助手分类',source:'来源',content:'正文。',cloudAllowed:true,category:'图书馆'});
 assert.equal('category' in up.state.docs.find(d=>d.title==='跨助手分类'),false);
});

function loadApp(){
 const listeners={},els={};
 function ensure(id){if(!els[id])els[id]={id,textContent:'',innerHTML:'',value:'',classList:{add(){},remove(){},toggle(){}},setAttribute(){},close(){},showModal(){},open:false,scrollTop:0,disabled:false,focus(){},style:{}};return els[id]}
 const document={addEventListener(type,fn){(listeners[type]||=[]).push(fn)},getElementById(id){return ensure(id)},querySelector(){return null},querySelectorAll(){return []}};
 const context={document,window:{addEventListener(){},scrollTo(){}},location:{hash:'#kb',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},console,setTimeout,clearTimeout,URL,AbortController,Promise,fetch:async()=>{throw new Error('offline')}};
 context.globalThis=context;vm.createContext(context);
 const src=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8').replace('\nboot();\n','\n/* boot skipped */\n')+`
render=()=>{};
globalThis.__campusReview={
 setProfile(id){currentProfile=id},
 setState(next){state=next},
 setKbFilters(opts){if('tab' in opts)kbTab=opts.tab;if('agent' in opts)kbAgentFilter=opts.agent;if('category' in opts)kbCategoryFilter=opts.category;if('query' in opts)kbQuery=opts.query},
 setAccount(next,demo){account=next;demoIdentities=demo},
 nav(page){return navLinks(page||'kb')},
 kb(){return kbPage()},
 admin(){return admin()},
 canKb(){return canKbUI()},
 viewDoc(id){viewDoc(id)},
 kbEdit(id){kbEditModal(id)},
 reason(kind,id,decision){reviewReasonForm(kind,id,decision)},
 modal(){return document.getElementById('modal').innerHTML},
 resetModal(){document.getElementById('modal').innerHTML=''},
 toast(){return document.getElementById('toast').textContent}
};`;
 new vm.Script(src,{filename:'dist/app.js'}).runInContext(context);
 return context.__campusReview;
}
const agents=[
 {id:'life',name:'校园生活助手',status:'published',team:'t1'},
 {id:'study',name:'校园学习助手',status:'published',team:'t1'},
 {id:'affairs',name:'通达AI',status:'published',team:'t1'}
];
const docs=[
 {id:'p1',title:'学生提交的待审资料',owner:'acct:10000001',ownerKind:'学生',status:'pending',agent:'life',date:'2026-12-16',source:'学校官网',content:'正文',sourceKind:'official'},
 {id:'a1',title:'已入库的资料',owner:'admin',ownerKind:'平台管理员',status:'approved',agent:'life',date:'2026-12-16',source:'学校官网',content:'正文',collectedAt:'2026-12-16',sourceKind:'official'}
];
function state(){return {version:2,agents:agents.map(a=>({...a})),docs:docs.map(d=>({...d})),audit:[],docAudit:[],trash:[],docCategories:{life:['图书馆']},chats:{},account:null}}

test('sidebars: students keep 资料贡献, team and admin get 知识库审核 and lose 资料贡献',()=>{
 const app=loadApp();
 app.setState(state());
 app.setProfile('student');
 let nav=app.nav();
 assert.match(nav,/href="#upload"/);
 assert.doesNotMatch(nav,/href="#kb"|href="#admin"|href="#team"/);
 app.setProfile('team');
 nav=app.nav();
 assert.match(nav,/href="#kb"/);assert.doesNotMatch(nav,/href="#upload"|href="#admin"/);
 assert.match(nav,/href="#team"/);
 assert.match(nav,/href="#kb"[^>]*>[\s\S]*?<\/svg>知识库审核<\/a>/);
 assert.ok(nav.indexOf('href="#team"')<nav.indexOf('href="#kb"'));
 app.setProfile('admin');
 nav=app.nav();
 assert.match(nav,/href="#kb"/);assert.match(nav,/href="#admin"/);assert.match(nav,/href="#team"/);assert.doesNotMatch(nav,/href="#upload"/);
 assert.ok(nav.indexOf('href="#kb"')<nav.indexOf('href="#admin"'));
});

test('team 知识库审核 page has the full view and 审核管理 no longer contains documents',()=>{
 const app=loadApp();
 app.setState(state());
 app.setProfile('team');
 const kb=app.kb();
 for(const s of ['知识库审核','上传资料','待审核','已入库','已驳回','已下架','回收站','所属助手','主题分类','管理分类','审核要点','最近操作','查看内容并审核','修改','删除'])assert.ok(kb.includes(s),s);
 assert.match(kb,/学生提交的待审资料/);
 assert.match(kb,/data-action="kb-edit" data-id="p1"/);
 const teamAdmin=app.admin();
 assert.match(teamAdmin,/切换为管理员/);
 assert.doesNotMatch(teamAdmin,/互助举报|待审 Agent/);
 app.setProfile('admin');
 const adminHtml=app.admin();
 assert.match(adminHtml,/审核管理/);assert.match(adminHtml,/待审 Agent/);assert.match(adminHtml,/互助举报/);
 assert.doesNotMatch(adminHtml,/学生提交的待审资料|查看内容并审核|管理分类/);
});

test('edit document modal treats the change reason as optional',()=>{
 const app=loadApp();
 app.setState(state());
 app.setProfile('team');
 app.kbEdit('a1');
 const modal=app.modal();
 assert.match(modal,/id="kb-edit-form"/);
 assert.match(modal,/id="kb-edit-reason"[^>]*placeholder="选填/);
 assert.doesNotMatch(modal,/id="kb-edit-reason"[^>]*\brequired\b/);
 assert.match(modal,/修改原因（选填）/);
});

test('selecting a topic category keeps the counts of other categories',()=>{
 const app=loadApp();
 const base=state();
 base.docs=[
  {id:'d1',title:'图书馆开放时间',owner:'admin',ownerKind:'平台管理员',status:'approved',agent:'life',date:'2026-12-16',source:'学校官网',content:'正文',category:'图书馆'},
  {id:'d2',title:'图书馆借书规则',owner:'admin',ownerKind:'平台管理员',status:'approved',agent:'life',date:'2026-12-16',source:'学校官网',content:'正文',category:'图书馆'},
  {id:'d3',title:'宿舍熄灯时间',owner:'admin',ownerKind:'平台管理员',status:'approved',agent:'life',date:'2026-12-16',source:'学校官网',content:'正文',category:'宿舍生活'},
  {id:'d4',title:'没有分类的资料',owner:'admin',ownerKind:'平台管理员',status:'approved',agent:'life',date:'2026-12-16',source:'学校官网',content:'正文'}
 ];
 base.docCategories={...base.docCategories,life:['图书馆','宿舍生活']};
 const categoryCounts=html=>{
  const out={};
  for(const m of html.matchAll(/<button data-action="kb-category" data-value="([^"]+)"[^>]*>([^<]*)<\/button>/g)){
   const text=m[2].trim(),mm=text.match(/^(.*?)\s*(\d+)$/);if(mm)out[m[1]]={label:mm[1],count:Number(mm[2]),active:/class="active"/.test(m[0])};
  }
  return out;
 };
 app.setState(base);
 app.setProfile('team');
 app.setKbFilters({tab:'approved',agent:'life',category:'全部'});
 const before=categoryCounts(app.kb());
 assert.equal(before['图书馆'].count,2);assert.equal(before['宿舍生活'].count,1);assert.equal(before['__none__'].count,1);
 app.setKbFilters({category:'图书馆'});
 const html=app.kb();
 const after=categoryCounts(html);
 assert.equal(after['图书馆'].count,2);assert.equal(after['宿舍生活'].count,1);assert.equal(after['__none__'].count,1);
 assert.equal(after['图书馆'].active,true);assert.equal(after['宿舍生活'].active,false);
 assert.match(html,/图书馆开放时间/);assert.match(html,/图书馆借书规则/);
 assert.doesNotMatch(html,/宿舍熄灯时间/);assert.doesNotMatch(html,/没有分类的资料/);
 app.setKbFilters({category:'__none__'});
 const uncat=categoryCounts(app.kb());
 assert.equal(uncat['图书馆'].count,2);assert.equal(uncat['宿舍生活'].count,1);assert.equal(uncat['__none__'].count,1);
});

test('review buttons appear for team and for login reviewers in public mode',()=>{
 const app=loadApp();
 app.setState(state());
 app.setProfile('team');
 app.viewDoc('p1');
 let modal=app.modal();
 assert.match(modal,/data-action="approve"/);assert.match(modal,/data-action="reject"/);
 assert.match(modal,/分类：未分类/);
 app.resetModal();app.reason('agent','freshman','approve');assert.equal(app.modal(),'');
 app.setProfile('student');app.setAccount({studentId:'20000003',role:'reviewer',displayName:'审核员',status:1},false);
 assert.equal(app.canKb(),true);
 let nav=app.nav();assert.match(nav,/href="#kb"/);assert.match(nav,/href="#admin"/);assert.doesNotMatch(nav,/href="#upload"/);
 app.viewDoc('p1');modal=app.modal();assert.match(modal,/data-action="approve"/);
 app.reason('doc','p1','approve');assert.match(app.modal(),/确认通过/);
 app.resetModal();app.reason('agent','freshman','approve');assert.equal(app.modal(),'');
 app.setAccount({studentId:'20000001',role:'user',displayName:'同学',status:1},false);
 assert.equal(app.canKb(),false);
 nav=app.nav();assert.match(nav,/href="#upload"/);assert.doesNotMatch(nav,/href="#kb"/);
 app.resetModal();app.viewDoc('p1');assert.equal(app.modal(),'');assert.match(app.toast(),/资料已不可用/);
 app.reason('doc','p1','approve');assert.equal(app.modal(),'');
});
