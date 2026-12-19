const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function loadApp(){
 const listeners={};
 const els={};
 function ensure(id){
  if(!els[id])els[id]={id,textContent:'',innerHTML:'',value:'',classList:{add(){},remove(){},toggle(){}},setAttribute(){},close(){},showModal(){},open:false,scrollTop:0,disabled:false,focus(){},style:{}};
  return els[id];
 }
 const document={
  addEventListener(type,fn){(listeners[type]||=[]).push(fn)},
  getElementById(id){return ensure(id)},
  querySelector(){return null},
  querySelectorAll(){return []}
 };
 const context={document,window:{addEventListener(){},scrollTo(){}},location:{hash:'#kb',origin:'http://127.0.0.1:4173'},history:{replaceState(){}},navigator:{platform:'Linux',userAgent:'node'},console,setTimeout,clearTimeout,URL,AbortController,Promise,fetch:async()=>{throw new Error('offline')}};
 context.globalThis=context;
 vm.createContext(context);
 const src=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8').replace('\nboot();\n','\n/* boot skipped */\n')+`
render=()=>{};
globalThis.__docFilter={
 setProfile(id){currentProfile=id},
 setDocs(next){state.docs=next},
 setTab(v){kbTab=v},
 kb(){return kbPage()}
};`;
 new vm.Script(src,{filename:'dist/app.js'}).runInContext(context);
 return {api:context.__docFilter,listeners};
}

const agents=[{id:'life',name:'校园生活助手',status:'published',team:'t1'}];
const docs=[
 {id:'a',title:'官方来源且较早采集',owner:'admin',status:'approved',agent:'life',date:'2026-01-01',sourceKind:'official',collectedAt:'2000-01-01'},
 {id:'b',title:'个人体验且刚采集',owner:'admin',status:'approved',agent:'life',date:'2026-01-01',sourceKind:'experience',collectedAt:'2999-01-01'},
 {id:'c',title:'没有填写来源',owner:'admin',status:'approved',agent:'life',date:'2026-01-01'},
 {id:'d',title:'已下架的资料',owner:'admin',status:'offline',agent:'life',date:'2026-01-01',sourceKind:'official',collectedAt:'2000-01-01'},
 {id:'e',title:'待审核的资料',owner:'admin',status:'pending',agent:'life',date:'2026-01-01',sourceKind:'official'}
];

function studio(){
 const app=loadApp();
 app.api.setProfile('admin');
 app.api.setDocs(docs);
 app.api.setTab('approved');
 return app;
}

async function click(app,dataset){
 const event={target:{closest:selector=>selector==='[data-action]'?{dataset}:null}};
 for(const fn of app.listeners.click||[])await fn(event);
 return app.api.kb();
}

test('approved tab shows every approved record with its source type and collection date',()=>{
 const {api}=studio();
 const html=api.kb();
 assert.match(html,/aria-label="资料状态"/);
 for(const title of ['官方来源且较早采集','个人体验且刚采集','没有填写来源'])assert.ok(html.includes(title),title);
 assert.doesNotMatch(html,/已下架的资料|待审核的资料/);
 assert.match(html,/官方信息 · 采集：2000-01-01/);
 assert.match(html,/个人信息 · 采集：2999-01-01/);
 assert.match(html,/来源未填写/);
 assert.match(html,/data-kind="source" data-value="official"[^>]*>官方信息</);
 assert.match(html,/data-kind="source" data-value="experience"[^>]*>个人信息</);
 assert.match(html,/aria-label="按来源类型筛选资料"/);
 assert.match(html,/aria-label="按采集日期筛选资料"/);
});

test('source type filter keeps only matching documents',async()=>{
 const app=studio();
 const html=await click(app,{action:'doc-filter',kind:'source',value:'official'});
 assert.match(html,/符合筛选 1 条/);
 assert.match(html,/官方来源且较早采集/);
 assert.doesNotMatch(html,/个人体验且刚采集|没有填写来源/);
 assert.match(html,/data-kind="source" data-value="official" class="active"/);
});

test('unfilled source filter matches documents without a source type',async()=>{
 const app=studio();
 const list=await click(app,{action:'doc-filter',kind:'source',value:''});
 assert.match(list,/符合筛选 1 条/);
 assert.match(list,/没有填写来源/);
 assert.doesNotMatch(list,/官方来源且较早采集/);
});

test('age filter surfaces documents collected long ago or without a collection date',async()=>{
 const app=studio();
 const list=await click(app,{action:'doc-filter',kind:'age',value:'3'});
 assert.match(list,/符合筛选 2 条/);
 assert.match(list,/官方来源且较早采集/);
 assert.match(list,/没有填写来源/);
 assert.doesNotMatch(list,/个人体验且刚采集/);
 const missing=await click(app,{action:'doc-filter',kind:'age',value:'missing'});
 assert.match(missing,/符合筛选 1 条/);
 assert.match(missing,/没有填写来源/);
});

test('source type filter offers official, experience, unknown and unfilled, without merchant',async()=>{
 const app=studio();
 app.api.setDocs([...docs,
  {id:'m',title:'旧商家来源的资料',owner:'admin',status:'approved',agent:'life',date:'2026-01-01',sourceKind:'merchant',collectedAt:'2999-01-01'},
  {id:'u',title:'未确认的资料',owner:'admin',status:'approved',agent:'life',date:'2026-01-01',sourceKind:'unknown',collectedAt:'2999-01-01'}
 ]);
 const html=app.api.kb();
 assert.match(html,/data-kind="source" data-value="official"/);
 assert.match(html,/data-kind="source" data-value="experience"/);
 assert.match(html,/data-kind="source" data-value="unknown"[^>]*>未确认</);
 assert.match(html,/data-kind="source" data-value=""/);
 assert.doesNotMatch(html,/data-kind="source" data-value="merchant"/);
 assert.doesNotMatch(html,/商家宣传|value="merchant"/);
 assert.match(html,/旧商家来源的资料/);assert.match(html,/未确认的资料/);
 const filtered=await click(app,{action:'doc-filter',kind:'source',value:'unknown'});
 assert.match(filtered,/符合筛选 1 条/);
 assert.match(filtered,/未确认的资料/);
 assert.doesNotMatch(filtered,/旧商家来源的资料/);
});

test('filters combine, report an empty result and reset to the full list',async()=>{
 const app=studio();
 let list=await click(app,{action:'doc-filter',kind:'source',value:'experience'});
 list=await click(app,{action:'doc-filter',kind:'age',value:'3'});
 assert.match(list,/符合筛选 0 条/);
 assert.match(list,/没有符合筛选条件的资料。/);
 list=await click(app,{action:'doc-filter',kind:'source',value:'全部'});
 list=await click(app,{action:'doc-filter',kind:'age',value:'全部'});
 assert.doesNotMatch(list,/符合筛选/);
 assert.match(list,/官方来源且较早采集/);
 assert.match(list,/个人体验且刚采集/);
 assert.match(list,/没有填写来源/);
});
