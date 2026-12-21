'use strict';
// 新手引导测试：登录后首次进入平台自动开始，可上一步/下一步/跳过；「通用」里可重看。
// 依据《项目修改计划87：新增首次使用的新手引导》。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const appSource=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../dist/styles.css'),'utf8');

function loadApp({hash='#chat/affairs',stored=null,visible=[],width=1440,height=900}={}){
 const listeners={};
 const nodes=new Map();
 const store=new Map();
 if(stored!=null)store.set('campus-tour-v1',stored);
 const storage={
  getItem(key){return store.has(key)?store.get(key):null},
  setItem(key,value){store.set(key,String(value))},
  removeItem(key){store.delete(key)}
 };
 function makeNode(id){
  const node={
   id,innerHTML:'',className:'',textContent:'',value:'',open:false,offsetHeight:0,scrollTop:0,scrollHeight:0,clientHeight:0,
   style:{cssText:'',left:'',top:'',width:'',right:''},
   classList:{add(){},remove(){},toggle(){}},
   setAttribute(){},removeAttribute(){},showModal(){this.open=true},close(){this.open=false},focus(){},
   appendChild(child){if(child&&child.id)nodes.set(child.id,child)},
   getBoundingClientRect(){return {left:40,top:60,width:120,height:32,right:160,bottom:92}}
  };
  nodes.set(id,node);
  return node;
 }
 ['app','toast','modal'].forEach(makeNode);
 const document={
  addEventListener(type,fn){(listeners[type]||=[]).push(fn)},
  createElement(){return {id:'',className:'',style:{},setAttribute(){},appendChild(){}}},
  getElementById(id){return nodes.get(id)||makeNode(id)},
  querySelector(sel){return visible.includes(sel)?makeNode('target:'+sel):null},
  querySelectorAll(){return []},
  documentElement:{setAttribute(){}},
  body:{appendChild(child){if(child&&child.id)nodes.set(child.id,child)}}
 };
 const context={
  document,
  window:{
   innerWidth:width,innerHeight:height,
   addEventListener(type,fn){(listeners[type]||=[]).push(fn)},
   matchMedia(query){return {matches:query.includes('1280')?width>=1280:false}},
   scrollTo(){}
  },
  location:{hash,origin:'http://127.0.0.1:4173',pathname:'/',search:''},
  history:{replaceState(){}},
  navigator:{platform:'Linux',userAgent:'node'},
  console,setTimeout,clearTimeout,URL,URLSearchParams,AbortController,Promise,
  localStorage:storage,
  sessionStorage:storage,
  fetch:async()=>({ok:false,json:async()=>({error:'未模拟'})})
 };
 context.globalThis=context;
 vm.createContext(context);
 const src=appSource.replace('\nboot();\n','\n/* boot skipped */\n')+`
globalThis.__tour=()=>({
 active:tour.active,index:tour.index,total:tour.steps.length,
 titles:tour.steps.map(s=>s.title),steps:tour.steps.map(s=>s.target||''),
 stored:(()=>{try{return localStorage.getItem('campus-tour-v1')}catch{return null}})(),
 html:document.getElementById('tour-root').innerHTML,
 app:document.getElementById('app').innerHTML
});
`;
 new vm.Script(src,{filename:'dist/app.js'}).runInContext(context);

 function fire(action,rooted=false){
  const el={dataset:{action},closest(sel){
   if(sel==='#tour-root [data-action]')return rooted?el:null;
   if(sel==='[data-action]')return el;
   return null;
  }};
  return Promise.all((listeners.click||[]).map(fn=>fn({target:el,preventDefault(){}})));
 }
 function key(k){
  const target={closest(){return null},matches(){return false}};
  return Promise.all((listeners.keydown||[]).map(fn=>fn({key:k,target,preventDefault(){}})));
 }
 return {context,fire,key,nodes};
}

const STUDENT_VISIBLE=[
 '#site-menu .nav-link[href="#chat/affairs"]','#chat-form textarea','.chat-history-toggle',
 '#site-menu .nav-link[href="#gallery"]','#site-menu .nav-link[href="#board"]','#site-menu .nav-link[href="#help"]',
 '#site-menu .nav-link[href="#upload"]','.sidebar-general-title'
];

function signIn(app,profile='student',role='user'){
 if(profile!=='student')vm.runInContext(`currentProfile='${profile}'`,app.context);
 vm.runInContext(`account={studentId:'u1',displayName:'林同学',role:'${role}'}`,app.context);
}

test('T1 已登录且无记录时自动开始在第 1 步',()=>{
 const app=loadApp({visible:STUDENT_VISIBLE});
 signIn(app);
 vm.runInContext('render()',app.context);
 const snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.active,true);
 assert.equal(snap.index,0);
 assert.equal(snap.total,9);
 assert.match(snap.html,/欢迎来到校集/);
 assert.match(snap.html,/1 \/ 9/);
});

test('T2 已有完成记录不再自动开始',()=>{
 const app=loadApp({stored:'done',visible:STUDENT_VISIBLE});
 signIn(app);
 vm.runInContext('render()',app.context);
 const snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.active,false);
 assert.equal(snap.html,'');
});

test('T3 未登录或停留在登录页不开始',()=>{
 const guest=loadApp({visible:STUDENT_VISIBLE});
 vm.runInContext('render()',guest.context);
 assert.equal(vm.runInContext('__tour()',guest.context).active,false);

 const login=loadApp({hash:'#login',visible:STUDENT_VISIBLE});
 signIn(login);
 vm.runInContext('render()',login.context);
 assert.equal(vm.runInContext('__tour()',login.context).active,false);
});

test('T4 连续下一步走到最后一步，点完成写入记录并移除遮罩',async()=>{
 const app=loadApp({visible:STUDENT_VISIBLE});
 signIn(app);
 vm.runInContext('render()',app.context);
 for(let i=1;i<9;i++){
  await app.fire('tour-next',true);
  const snap=vm.runInContext('__tour()',app.context);
  assert.equal(snap.index,i);
 }
 let snap=vm.runInContext('__tour()',app.context);
 assert.match(snap.html,/完成/);
 await app.fire('tour-next',true);
 snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.active,false);
 assert.equal(snap.stored,'done');
 assert.equal(snap.html,'');
});

test('T5 点跳过立即结束并写入完成记录',async()=>{
 const app=loadApp({visible:STUDENT_VISIBLE});
 signIn(app);
 vm.runInContext('render()',app.context);
 await app.fire('tour-skip',true);
 const snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.active,false);
 assert.equal(snap.stored,'done');
});

test('T6 上一步可回退，第 1 步没有上一步按钮',async()=>{
 const app=loadApp({visible:STUDENT_VISIBLE});
 signIn(app);
 vm.runInContext('render()',app.context);
 assert.doesNotMatch(vm.runInContext('__tour()',app.context).html,/tour-prev/);
 await app.fire('tour-next',true);
 assert.match(vm.runInContext('__tour()',app.context).html,/上一步/);
 await app.fire('tour-prev',true);
 const snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.index,0);
 assert.doesNotMatch(snap.html,/tour-prev/);
});

test('T7 学生看到资料贡献，校集团队与管理员按各自菜单调整',()=>{
 const student=loadApp({visible:STUDENT_VISIBLE});
 signIn(student);
 vm.runInContext('render()',student.context);
 const s=vm.runInContext('__tour()',student.context);
 assert.ok(s.titles.includes('资料贡献'));
 assert.ok(!s.titles.includes('团队工作台'));
 assert.equal(s.total,9);

 const teamVisible=STUDENT_VISIBLE.filter(sel=>!sel.includes('#upload')).concat([
  '#site-menu .nav-link[href="#team"]','#site-menu .nav-link[href="#kb"]'
 ]);
 const team=loadApp({visible:teamVisible});
 signIn(team,'team');
 vm.runInContext('render()',team.context);
 const t=vm.runInContext('__tour()',team.context);
 assert.ok(t.titles.includes('团队工作台'));
 assert.ok(t.titles.includes('知识库审核'));
 assert.ok(!t.titles.includes('资料贡献'));
 assert.ok(!t.titles.includes('审核管理'));

 const adminVisible=teamVisible.concat(['#site-menu .nav-link[href="#admin"]']);
 const admin=loadApp({visible:adminVisible});
 signIn(admin,'admin');
 vm.runInContext('render()',admin.context);
 const a=vm.runInContext('__tour()',admin.context);
 assert.ok(a.titles.includes('审核管理'));
});

test('T8 目标不存在时自动跳过该步骤',async()=>{
 const app=loadApp({visible:STUDENT_VISIBLE.filter(sel=>sel!=='.chat-history-toggle')});
 signIn(app);
 vm.runInContext('render()',app.context);
 await app.fire('tour-next',true);
 await app.fire('tour-next',true);
 await app.fire('tour-next',true);
 const snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.index,4);
 assert.match(snap.html,/助手团/);
});

test('T9 通用里的新手引导可重新播放',async()=>{
 const app=loadApp({stored:'done',visible:STUDENT_VISIBLE});
 signIn(app);
 vm.runInContext('render()',app.context);
 assert.equal(vm.runInContext('__tour()',app.context).active,false);
 assert.match(vm.runInContext('shell("")',app.context),/data-action="tour-start"/);
 await app.fire('tour-start');
 const snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.active,true);
 assert.equal(snap.index,0);
});

test('T10 按 Esc 结束引导并记为已完成',async()=>{
 const app=loadApp({visible:STUDENT_VISIBLE});
 signIn(app);
 vm.runInContext('render()',app.context);
 await app.key('Escape');
 const snap=vm.runInContext('__tour()',app.context);
 assert.equal(snap.active,false);
 assert.equal(snap.stored,'done');
});

test('T11 引导样式跟随主题令牌且不写死颜色',()=>{
 const tourCss=css.slice(css.indexOf('.tour-root{'));
 assert.match(tourCss,/\.tour-spot\{/);
 assert.match(tourCss,/\.tour-spot\{[^}]*outline:2px solid var\(--fin-brand-500\)/);
 assert.match(tourCss,/\.tour-card\{[^}]*background:var\(--fin-card\)/);
 assert.match(tourCss,/\.tour-card\{[^}]*border-radius:var\(--fin-radius-card\)/);
 assert.doesNotMatch(tourCss,/#[0-9a-fA-F]{3,8}\b/);
});
