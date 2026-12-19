'use strict';
// 一次性回填脚本：从资料正文中识别来源链接、发布日期、采集日期和来源类型，填入空的来源字段。
// 它直接修改知识库文件，执行回填前必须先关闭本地服务。
// 用法：node imports/backfill-source.cjs [--write] [--data-dir <目录>]
// 不加 --write 时只试运行，不修改任何文件。
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');

const FIELDS=['sourceUrl','publishedAt','collectedAt','sourceKind'];

function infer(content){
 const text=String(content||'');
 const sourceUrl=(text.match(/https?:\/\/[^\s）)，；、。]+/g)||[]).find(u=>!/^https?:\/\/creativecommons\.org\//i.test(u))||'';
 const date=pattern=>{const m=text.match(pattern);return m?m[1]:''};
 let publishedAt=date(/(?:原文发布日期|页面标注日期|发布时间)\s*[：:]\s*(\d{4}-\d{2}-\d{2})/);
 const collectedAt=date(/(?:采集日期|采集核对日期|核对日期|整理与采集日期)\s*[：:]\s*(\d{4}-\d{2}-\d{2})/);
 if(publishedAt&&collectedAt&&publishedAt>collectedAt)publishedAt='';
 let sourceKind='';
 if(/历史学生体验|大学生活质量指北/.test(text))sourceKind='experience';
 else if(sourceUrl&&/\.(?:nytdc|njupt)\.edu\.cn\//i.test(sourceUrl))sourceKind='official';
 else if(sourceUrl)sourceKind='unknown';
 return {sourceUrl,publishedAt,collectedAt,sourceKind};
}

function backfill(store){
 const changed=[],unresolved=[];
 for(const d of store.docs||[]){
  const missing=FIELDS.filter(k=>!d[k]);
  if(!missing.length)continue;
  const found=infer(d.content);
  const patch={};
  for(const k of missing)if(found[k])patch[k]=found[k];
  if(!Object.keys(patch).length){unresolved.push({id:d.id,title:d.title});continue}
  Object.assign(d,patch);
  changed.push({id:d.id,title:d.title,...patch});
 }
 return {changed,unresolved};
}

function serverRunning(port){
 return new Promise(resolve=>{
  const socket=net.connect({host:'127.0.0.1',port});
  const done=up=>{socket.destroy();resolve(up)};
  socket.setTimeout(1000,()=>done(false));
  socket.on('connect',()=>done(true));
  socket.on('error',()=>done(false));
 });
}

function stamp(){
 const now=new Date();
 return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0'),'-',String(now.getHours()).padStart(2,'0'),String(now.getMinutes()).padStart(2,'0'),String(now.getSeconds()).padStart(2,'0')].join('');
}

async function runBackfill({dataDir=path.join(__dirname,'..','data'),write=false,port=Number(process.env.PORT||4173),checkServer=serverRunning,reportDir=__dirname}={}){
 const file=path.join(dataDir,'store.json');
 if(!fs.existsSync(file))throw new Error('没有找到知识库文件：'+file);
 if(write&&await checkServer(port))throw new Error('本地服务正在运行（端口 '+port+'）。请先关闭本地服务，再执行回填。');
 const original=fs.readFileSync(file,'utf8');
 const store=JSON.parse(original);
 const report={at:new Date().toISOString(),mode:write?'write':'dry-run',file,total:(store.docs||[]).length,...backfill(store)};
 if(write){
  const dir=path.join(dataDir,'backups');
  fs.mkdirSync(dir,{recursive:true});
  report.backup=path.join(dir,'store-'+stamp()+'.json');
  fs.writeFileSync(report.backup,original);
  const temp=file+'.tmp';
  fs.writeFileSync(temp,JSON.stringify(store,null,2),{mode:0o600});
  fs.renameSync(temp,file);
  report.reportFile=path.join(reportDir,'backfill-report-'+stamp()+'.json');
  fs.writeFileSync(report.reportFile,JSON.stringify(report,null,2));
 }
 return report;
}

function summary(report){
 const lines=['资料总数：'+report.total+'　模式：'+(report.mode==='write'?'已回填':'试运行')+'　可回填：'+report.changed.length+'　未能识别：'+report.unresolved.length];
 if(report.changed.length){
  const count=key=>{const result={};for(const item of report.changed){const name=item[key]||'未填写';result[name]=(result[name]||0)+1}return Object.entries(result).map(([name,n])=>name+' '+n+' 条').join('，')};
  lines.push('来源类型：'+count('sourceKind'),'采集日期：'+count('collectedAt'),'发布日期：'+count('publishedAt'));
 }
 if(report.mode==='write')lines.push('已备份到：'+report.backup,'回填报告：'+report.reportFile);
 for(const item of report.changed.slice(0,20))lines.push('  [回填] '+item.title+'　'+Object.keys(item).filter(k=>!['id','title'].includes(k)).join('、'));
 if(report.changed.length>20)lines.push(report.mode==='write'?'  ……其余 '+(report.changed.length-20)+' 条见报告':'  ……其余 '+(report.changed.length-20)+' 条未列出');
 for(const item of report.unresolved)lines.push('  [未能识别] '+item.title);
 if(report.mode!=='write')lines.push('这是试运行，没有修改任何文件。确认结果后加上 --write 执行回填。');
 return lines.join('\n');
}

if(require.main===module){
 const args=process.argv.slice(2);
 const options={write:args.includes('--write'),dataDir:undefined};
 const index=args.indexOf('--data-dir');
 if(index>=0)options.dataDir=args[index+1];
 runBackfill(options).then(report=>console.log(summary(report))).catch(e=>{console.error(e.message);process.exitCode=1});
}
module.exports={infer,backfill,runBackfill,summary};
