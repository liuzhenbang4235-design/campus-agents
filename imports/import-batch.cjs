'use strict';
// 统一批量导入脚本：把一份清单里的资料提交到知识库。
// 用法：node imports/import-batch.cjs <清单.json 或 资料.md> [--approve] [--dry-run] [--agent life]
// 清单格式和操作步骤见 docs/知识库管理手册.md。
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {createApp}=require('../lib/backend.cjs');

const KINDS={official:'官方信息',experience:'个人信息',unknown:'未确认'};
const LEVELS={A:'official',B:'unknown',C:'experience'};

// 运行中的本地服务会把内存里的旧数据写回文件，导入前必须确认它已关闭。
function serverRunning(port){
 return new Promise(resolve=>{
  const socket=net.connect({host:'127.0.0.1',port});
  const done=up=>{socket.destroy();resolve(up)};
  socket.setTimeout(1000,()=>done(false));
  socket.on('connect',()=>done(true));
  socket.on('error',()=>done(false));
 });
}

function validateManifest(manifest){
 const errors=[];
 if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))return ['清单必须是一个 JSON 对象'];
 if(typeof manifest.batch!=='string'||!manifest.batch.trim())errors.push('缺少 batch（批次名称）');
 if(!Array.isArray(manifest.docs)||!manifest.docs.length)errors.push('docs 必须是非空数组');
 (Array.isArray(manifest.docs)?manifest.docs:[]).forEach((d,i)=>{
  const at=`第 ${i+1} 条（${d&&d.title?String(d.title).slice(0,40):'无标题'}）`;
  for(const key of ['agent','title','source','content'])if(typeof (d&&d[key])!=='string'||!String(d&&d[key]).trim())errors.push(`${at}：缺少 ${key}`);
  if(d&&typeof d.title==='string'&&d.title.length>80)errors.push(`${at}：标题超过 80 字`);
  if(d&&typeof d.source==='string'&&d.source.length>150)errors.push(`${at}：source 超过 150 字`);
  if(d&&typeof d.content==='string'&&d.content.length>20000)errors.push(`${at}：正文超过 20000 字`);
  if(!KINDS[d&&d.sourceKind])errors.push(`${at}：sourceKind 必须是 ${Object.keys(KINDS).join(' / ')} 之一`);
  if(!d||!d.sourceUrl)errors.push(`${at}：缺少 sourceUrl（找不到来源的内容不入库）`);
  else{let ok=false;try{const u=new URL(d.sourceUrl);ok=['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{}if(!ok)errors.push(`${at}：sourceUrl 必须是不含账号密码的 http 或 https 链接`)}
  if(d&&d.category!==undefined){
   if(typeof d.category!=='string'||!d.category.trim())errors.push(`${at}：category 必须是非空字符串`);
   else if(d.category.trim().length>20)errors.push(`${at}：category 超过 20 字`);
  }
  for(const key of ['publishedAt','collectedAt'])if(d&&d[key]&&!/^\d{4}-\d{2}-\d{2}$/.test(d[key]))errors.push(`${at}：${key} 需为年-月-日格式`);
  if(d&&!d.collectedAt)errors.push(`${at}：缺少 collectedAt（采集日期）`);
  if(d&&d.publishedAt&&d.collectedAt&&d.publishedAt>d.collectedAt)errors.push(`${at}：采集日期不能早于发布日期`);
 });
 return errors;
}

// 把按「【问题】【回答】…」格式写的资料文档转换成清单条目。
function parseMarkdown(text,defaults={}){
 const entries=[];let current=null;
 for(const line of String(text).split(/\r?\n/)){
  if(/^###\s+\S/.test(line)){current={title:line.replace(/^###\s+(?:\d+(?:\.\d+)*\s*)?/,'').trim()};continue}
  const item=line.match(/^- 【(.+?)】(.*)$/);
  if(!item||!current)continue;
  current[item[1]]=item[2].trim();
  if(item[1]==='可信度'){entries.push(current);current=null}
 }
 const docs=[];
 for(const entry of entries){
  const sourceUrl=((entry['来源']||'').match(/https?:\/\/[^\s；，。<>]+/g)||[])[0];
  if(!sourceUrl){docs.push({title:entry.title,status:'skipped-no-source'});continue}
  const dates=entry['日期']||'';
  const collectedAt=(dates.match(/采集于\s*(\d{4}-\d{2}-\d{2})/)||[])[1]||defaults.collectedAt||'';
  let publishedAt=(dates.match(/发布于\s*(\d{4}-\d{2}-\d{2})/)||[])[1]||'';
  if(publishedAt&&collectedAt&&publishedAt>collectedAt)publishedAt='';
  const name=(entry['来源']||'').split(/\s*https?:\/\//)[0].replace(/[；;，,\s]+$/,'').trim()||'资料汇总文档';
  const level=((entry['来源等级']||'').match(/\b([ABC])\b/)||[])[1];
  const content=[entry['回答'],entry['位置或时间'],`可信度：${entry['可信度']||''}`,`来源：${name}`,`来源等级：${entry['来源等级']||''}`,`原文：${sourceUrl}`,`采集日期：${collectedAt}`,`发布日期：${publishedAt||'未标注'}`].filter(Boolean).join('\n');
  docs.push({
   agent:defaults.agent||'life',
   title:`通达学院：${(entry['问题']||entry.title).replace(/[？?]\s*$/,'')}`,
   source:name,sourceUrl,
   publishedAt:publishedAt||undefined,collectedAt,
   sourceKind:LEVELS[level]||'unknown',content
  });
 }
 return docs;
}

function parseArgs(argv){
 const options={approve:false,dryRun:false,agent:'',report:''};
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--approve')options.approve=true;
  else if(arg==='--dry-run')options.dryRun=true;
  else if(arg==='--agent')options.agent=argv[++i]||'';
  else if(arg==='--report')options.report=argv[++i]||'';
  else if(!arg.startsWith('-')&&!options.input)options.input=arg;
  else throw new Error('无法识别的参数：'+arg);
 }
 if(!options.input)throw new Error('请指定清单文件：node imports/import-batch.cjs <清单.json 或 资料.md> [--approve] [--dry-run]');
 return options;
}

async function run({input,approve=false,dryRun=false,agent='',reportFile='',appOptions={},port=Number(process.env.PORT||4173),checkServer=serverRunning}){
 const raw=fs.readFileSync(input,'utf8');
 let manifest,skippedNoSource=[];
 if(/\.md$/i.test(input)){
  const parsed=parseMarkdown(raw,{agent,collectedAt:appOptions.collectedAt});
  skippedNoSource=parsed.filter(d=>d.status).map(d=>d.title);
  manifest={batch:path.basename(input).replace(/\.md$/i,''),docs:parsed.filter(d=>!d.status)};
 }else manifest=JSON.parse(raw);
 const errors=validateManifest(manifest);
 if(errors.length)throw new Error('清单校验未通过：\n- '+errors.join('\n- '));
 if(!dryRun&&await checkServer(port))throw new Error('本地服务正在运行（端口 '+port+'）。请先关闭本地服务，再执行导入。');

 const dataDir=appOptions.dataDir||path.join(__dirname,'..','data');
 const app=createApp(appOptions);
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 let cookie='';
 async function api(route,body){
  const r=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-campus-client':'1',cookie},...(body?{body:JSON.stringify(body)}:{})});
  if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
  const j=await r.json();
  if(!r.ok)throw new Error(j.error||('接口返回 '+r.status));
  return j;
 }
 try{
  try{await api('session',{profile:'admin'})}
  catch(e){throw new Error('无法以管理员身份导入（'+e.message+'）。请确认本地服务启用了演示管理员身份后再运行。')}
  let state=(await api('state')).state;
  let backup='';
  if(!dryRun){
   const dir=path.join(dataDir,'backups'),now=new Date();
   const stamp=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0'),'-',String(now.getHours()).padStart(2,'0'),String(now.getMinutes()).padStart(2,'0'),String(now.getSeconds()).padStart(2,'0')].join('');
   fs.mkdirSync(dir,{recursive:true});
   backup=path.join(dir,'store-'+stamp+'.json');
   if(fs.existsSync(path.join(dataDir,'store.json')))fs.copyFileSync(path.join(dataDir,'store.json'),backup);
  }
  const results=[];
  if(!dryRun){
   // 上传接口只接受已存在的分类；清单里填了尚未建立的分类时先补建。
   for(const doc of manifest.docs){
    const name=doc.category?doc.category.trim():'';
    if(!name)continue;
    const list=(state.docCategories&&state.docCategories[doc.agent])||[];
    if(list.includes(name))continue;
    state=(await api('action',{action:'addCategory',agent:doc.agent,name})).state;
   }
  }
  for(const doc of manifest.docs){
   if(state.docs.some(d=>d.title===doc.title)){results.push({title:doc.title,status:'skipped-duplicate'});continue}
   if(dryRun){results.push({title:doc.title,status:'ready'});continue}
   const uploaded=await api('action',{action:'upload',cloudAllowed:true,filename:'批量导入',...doc,category:typeof doc.category==='string'?doc.category.trim():''});
   const created=uploaded.state.docs.find(d=>d.title===doc.title&&d.status==='pending');
   if(!created)throw new Error('提交后没有找到资料：'+doc.title);
   if(approve){
    state=(await api('action',{action:'review',kind:'doc',id:created.id,decision:'approve',reason:'批量导入：'+manifest.batch})).state;
    results.push({title:doc.title,id:created.id,status:'approved'});
   }else{state=uploaded.state;results.push({title:doc.title,id:created.id,status:'pending'})}
  }
  const report={
   batch:manifest.batch,mode:dryRun?'dry-run':approve?'approved':'pending',
   at:new Date().toISOString(),backup,skippedNoSource,results,
   imported:results.filter(r=>!r.status.startsWith('skipped')).length,
   skipped:results.filter(r=>r.status.startsWith('skipped')).length
  };
  if(reportFile&&!dryRun)fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
  return report;
 }finally{
  if(app.server.closeAllConnections)app.server.closeAllConnections();
  await new Promise(r=>app.server.close(r));
 }
}

if(require.main===module){
 let options;
 try{options=parseArgs(process.argv.slice(2))}
 catch(e){console.error(e.message);process.exitCode=1}
 if(options)run({input:options.input,approve:options.approve,dryRun:options.dryRun,agent:options.agent,reportFile:options.report||path.join(__dirname,'import-report-'+Date.now()+'.json')})
  .then(report=>{
   console.log('批次：'+report.batch+'　模式：'+report.mode);
   if(report.backup)console.log('已备份知识库文件到：'+report.backup);
   for(const r of report.results)console.log('　['+r.status+'] '+r.title);
   for(const title of report.skippedNoSource)console.log('　[skipped-no-source] '+title);
   console.log('共 '+report.results.length+' 条：导入 '+report.imported+' 条，跳过 '+report.skipped+' 条，无来源跳过 '+report.skippedNoSource.length+' 条');
  })
  .catch(e=>{console.error(e.message);process.exitCode=1});
}
module.exports={run,validateManifest,parseMarkdown,parseArgs};
