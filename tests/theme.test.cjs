'use strict';
// 主题切换测试：左下角「通用」按钮展开主题面板，可在浅色与深蓝之间切换。
// 依据《项目修改计划56：新增「深蓝主题」并支持左下角「通用」按钮切换》。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const appSource=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../dist/styles.css'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../dist/index.html'),'utf8');

function loadApp({hash='#gallery',stored=null,withStorage=true}={}){
 const listeners={};
 const els={};
 const store=new Map();
 if(stored!=null)store.set('campus-theme',stored);
 const attrs={};
 const storage={
  getItem(key){return store.has(key)?store.get(key):null},
  setItem(key,value){store.set(key,String(value))},
  removeItem(key){store.delete(key)}
 };
 const document={
  addEventListener(type,fn){(listeners[type]||=[]).push(fn)},
  getElementById(id){
   if(!els[id])els[id]={id,textContent:'',innerHTML:'',value:'',open:false,classList:{add(){},remove(){},toggle(){}},setAttribute(){},showModal(){this.open=true},close(){this.open=false},focus(){},style:{}};
   return els[id];
  },
  querySelector(){return null},
  querySelectorAll(){return []},
  documentElement:{setAttribute(name,value){attrs[name]=value}}
 };
 const context={
  document,
  window:{addEventListener(type,fn){(listeners[type]||=[]).push(fn)},scrollTo(){}},
  location:{hash,origin:'http://127.0.0.1:4173',pathname:'/'},
  history:{replaceState(){}},
  navigator:{platform:'Linux',userAgent:'node'},
  console,setTimeout,clearTimeout,URL,URLSearchParams,AbortController,Promise,
  sessionStorage:storage,
  FormData:class FormData{
   constructor(form){this.form=form}
   get(name){return this.form.values?.[name]??null}
   has(name){return !!this.form.has?.[name]}
  },
  fetch:async()=>({ok:false,json:async()=>({error:'未模拟'})})
 };
 if(withStorage)context.localStorage=storage;
 context.globalThis=context;
 vm.createContext(context);
 const src=appSource.replace('\nboot();\n','\n/* boot skipped */\n')+`
globalThis.__snap=()=>({theme,panel:themePanelOpen,stored:typeof localStorage==='undefined'?null:localStorage.getItem('campus-theme'),app:document.getElementById('app').innerHTML,toast:document.getElementById('toast').textContent});
`;
 new vm.Script(src,{filename:'dist/app.js'}).runInContext(context);
 return {context,listeners,attrs};
}

function actionTarget(action,extra={}){
 const el={dataset:{action,...extra},closest(sel){return sel==='[data-action]'?el:null}};
 return el;
}

test('通用按钮对游客也可见，但游客没有退出登录',()=>{
 const {context}=loadApp();
 const guest=vm.runInContext('shell("")',context);
 assert.match(guest,/class="sidebar-general"/);
 assert.match(guest,/class="nav-title sidebar-general-title" data-action="theme-panel" aria-expanded="false"/);
 assert.match(guest,/aria-label="通用"/);
 assert.doesNotMatch(guest,/data-action="auth-logout"/);
 assert.doesNotMatch(guest,/class="theme-panel"/);
 vm.runInContext('account={studentId:"u1",displayName:"小林",role:"user"}',context);
 const signed=vm.runInContext('shell("")',context);
 assert.match(signed,/data-action="auth-logout"/);
 assert.match(signed,/退出登录/);
});

test('点击通用按钮展开主题面板，再点一次收起',async()=>{
 const {context,listeners}=loadApp();
 await listeners.click[0]({target:actionTarget('theme-panel')});
 let snap=context.__snap();
 assert.equal(snap.panel,true);
 assert.match(snap.app,/class="theme-panel" id="theme-panel"/);
 assert.match(snap.app,/data-action="theme-set" data-value="light"/);
 assert.match(snap.app,/data-action="theme-set" data-value="deepblue"/);
 assert.match(snap.app,/aria-expanded="true"/);
 await listeners.click[0]({target:actionTarget('theme-panel')});
 snap=context.__snap();
 assert.equal(snap.panel,false);
 assert.doesNotMatch(snap.app,/class="theme-panel"/);
 assert.match(snap.app,/aria-expanded="false"/);
});

test('选择深蓝主题后立即生效、写入本地存储并给出提示',async()=>{
 const {context,listeners,attrs}=loadApp();
 assert.equal(attrs['data-theme'],'light');
 await listeners.click[0]({target:actionTarget('theme-panel')});
 await listeners.click[0]({target:actionTarget('theme-set',{value:'deepblue'})});
 let snap=context.__snap();
 assert.equal(snap.theme,'deepblue');
 assert.equal(attrs['data-theme'],'deepblue');
 assert.equal(snap.stored,'deepblue');
 assert.equal(snap.toast,'已切换为深蓝主题');
 assert.match(snap.app,/class="theme-option is-current" data-action="theme-set" data-value="deepblue"/);
 assert.match(snap.app,/class="theme-option" data-action="theme-set" data-value="light"/);
 await listeners.click[0]({target:actionTarget('theme-set',{value:'light'})});
 snap=context.__snap();
 assert.equal(snap.theme,'light');
 assert.equal(attrs['data-theme'],'light');
 assert.equal(snap.stored,'light');
 assert.equal(snap.toast,'已切换为浅色主题');
});

test('已保存的主题在启动时生效，非法取值回退浅色',()=>{
 const saved=loadApp({stored:'deepblue'});
 assert.equal(saved.attrs['data-theme'],'deepblue');
 assert.equal(saved.context.__snap().theme,'deepblue');
 const broken=loadApp({stored:'purple'});
 assert.equal(broken.attrs['data-theme'],'light');
 assert.equal(broken.context.__snap().theme,'light');
});

test('本地存储不可用时仍按浅色主题正常渲染',()=>{
 const {context,attrs}=loadApp({withStorage:false});
 assert.equal(attrs['data-theme'],'light');
 assert.match(vm.runInContext('shell("")',context),/data-action="theme-panel"/);
});

test('首屏脚本在样式表之前按已保存主题设置 data-theme',()=>{
 const themeInit=fs.readFileSync(path.join(__dirname,'../dist/theme-init.js'),'utf8');
 const script=html.indexOf('src="theme-init.js"');
 const style=html.indexOf('href="styles.css"');
 assert.ok(script>=0,'index.html 缺少首屏主题脚本');
 assert.ok(script<style,'首屏主题脚本应在样式表之前');
 assert.doesNotMatch(html,/<script>try\{if\(localStorage/,'内联主题脚本会被 CSP 拦截，必须外置');
 assert.match(themeInit,/localStorage\.getItem\('campus-theme'\)/);
 assert.match(themeInit,/setAttribute\('data-theme','deepblue'\)/);
 const backend=fs.readFileSync(path.join(__dirname,'../lib/backend.cjs'),'utf8');
 assert.match(backend,/'\/theme-init\.js':'theme-init\.js'/,'后端静态白名单需放行 theme-init.js');
});

test('深蓝主题块覆盖全部颜色令牌并声明深色控件方案',()=>{
 const block=css.match(/:root\[data-theme="deepblue"\]\{[\s\S]*?\n\}/);
 assert.ok(block,'缺少深蓝主题令牌块');
 const tokens=[
  '--fin-brand-50','--fin-brand-100','--fin-brand-500','--fin-brand-600','--fin-brand-700',
  '--fin-ok-100','--fin-ok-500','--fin-danger-100','--fin-danger-500','--fin-warn-100','--fin-warn-500',
  '--fin-ink-900','--fin-ink-800','--fin-ink-700','--fin-ink-600','--fin-ink-500','--fin-ink-400','--fin-ink-300','--fin-ink-200',
  '--fin-bg','--fin-nav-bg','--fin-nav-hover','--fin-nav-divider','--fin-frame','--fin-card','--fin-track','--fin-soft','--fin-chart-bar','--fin-tooltip','--fin-tooltip-ink',
  '--fin-on-brand','--fin-brand-mark-ink',
  '--fin-nav-board','--fin-nav-board-tint','--fin-nav-help','--fin-nav-help-tint','--fin-nav-mine','--fin-nav-mine-tint',
  '--fin-nav-chat','--fin-nav-chat-tint','--fin-nav-gallery','--fin-nav-gallery-tint','--fin-nav-upload','--fin-nav-upload-tint',
  '--fin-nav-team','--fin-nav-team-tint','--fin-nav-admin','--fin-nav-admin-tint',
  '--fin-border','--fin-divider','--fin-divider-2','--fin-card-border',
  '--fin-shadow-card','--fin-shadow-pop','--fin-shadow-seg'
 ];
 for(const token of tokens){
  assert.match(block[0],new RegExp(token.replace(/[-]/g,'\\-')+':'),'深蓝主题缺少令牌 '+token);
 }
 assert.match(block[0],/color-scheme:dark/);
});

test('深蓝主题保持侧栏、凹槽、画布、卡片四层明度阶梯',()=>{
 const block=css.match(/:root\[data-theme="deepblue"\]\{[\s\S]*?\n\}/)[0];
 const token=name=>{
  const found=block.match(new RegExp(name+':(#[0-9A-Fa-f]{6})'));
  assert.ok(found,'深蓝主题缺少令牌 '+name);
  return found[1];
 };
 const sum=hex=>[1,3,5].reduce((total,i)=>total+parseInt(hex.slice(i,i+2),16),0);
 const nav=sum(token('--fin-nav-bg')),soft=sum(token('--fin-soft')),bg=sum(token('--fin-bg')),card=sum(token('--fin-card'));
 assert.ok(nav<soft,'凹槽层应比侧栏亮：'+nav+' vs '+soft);
 assert.ok(soft<bg,'画布应比凹槽层亮：'+soft+' vs '+bg);
 assert.ok(bg<card,'卡片应比画布亮：'+bg+' vs '+card);
 assert.ok(sum(token('--fin-nav-hover'))>nav,'悬停色应比侧栏底色亮');
 assert.ok(sum(token('--fin-nav-divider'))>nav,'分隔线应比侧栏底色亮');
 assert.ok(sum(token('--fin-ink-800'))>sum(token('--fin-ink-500')),'正文应比次要文字亮');
 assert.ok(sum(token('--fin-card-border'))>sum(token('--fin-divider')),'卡片边界应比分隔线亮');
});

test('浅色主题令牌未被改动，品牌底文字与提示条文字改用独立令牌',()=>{
 assert.match(css,/:root\{[^}]*--fin-bg:#F6F7FB/);
 assert.match(css,/:root\{[^}]*--fin-card:#FFFFFF/);
 assert.match(css,/:root\{[^}]*--fin-nav-bg:#ECEEF5/);
 assert.match(css,/:root\{[^}]*--fin-on-brand:#FFFFFF/);
 assert.match(css,/:root\{[^}]*--fin-tooltip-ink:#FFFFFF/);
 assert.match(css,/:root\{[^}]*--fin-brand-mark-ink:#0B0C0E/);
 assert.match(css,/\.btn\.primary\{[^}]*color:var\(--fin-on-brand\)/);
 assert.match(css,/\.message\.user \.bubble\{[^}]*color:var\(--fin-on-brand\)/);
 assert.match(css,/\.auth-note-mark\{[^}]*color:var\(--fin-on-brand\)/);
 assert.match(css,/\.chat-v2 \.composer-send\{[^}]*color:var\(--fin-on-brand\)/);
 assert.match(css,/#toast\{[^}]*color:var\(--fin-tooltip-ink\)/);
 assert.match(css,/dialog\{[^}]*background:var\(--fin-card\)/);
 assert.match(css,/\.brand-mark\{[^}]*color:var\(--fin-brand-mark-ink\)/);
});

test('主题面板与预览色块有对应样式',()=>{
 assert.match(css,/\.theme-panel\{[^}]*background:var\(--fin-card\)/);
 assert.match(css,/\.theme-option\.is-current\{[^}]*background:var\(--fin-brand-50\)/);
 assert.match(css,/\.theme-swatch\.swatch-light\{/);
 assert.match(css,/\.theme-swatch\.swatch-deepblue\{/);
 assert.match(css,/\.sidebar-general-title\[aria-expanded="true"\] \.sidebar-general-caret \.icon\{[^}]*rotate\(90deg\)/);
});
