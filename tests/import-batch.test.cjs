'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {run,validateManifest,parseMarkdown,parseArgs}=require('../imports/import-batch.cjs');
const {retrieve}=require('../lib/retrieval.cjs');

const doc=(title,extra={})=>({agent:'life',title,source:'学校官网',sourceUrl:'https://www.nytdc.edu.cn/example',collectedAt:'2026-12-15',sourceKind:'official',content:'测试正文，仅用于自动化测试。',...extra});

function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-import-batch-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {dir,appOptions:{dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json'),boardFile:path.join(dir,'data','campus-board.json')}};
}
const readStore=appOptions=>JSON.parse(fs.readFileSync(path.join(appOptions.dataDir,'store.json'),'utf8'));

test('manifest validation rejects entries that break the intake standard',()=>{
 const base={batch:'b',docs:[doc('通达学院：校验用例')]};
 assert.deepEqual(validateManifest(base),[]);
 for(const broken of [
  doc('通达学院：没有链接',{sourceUrl:''}),
  doc('通达学院：链接带账号',{sourceUrl:'https://name:secret@example.com/a'}),
  doc('通达学院：来源类型错误',{sourceKind:'verified'}),
  doc('通达学院：没有采集日期',{collectedAt:''}),
  doc('通达学院：日期颠倒',{publishedAt:'2026-12-31'}),
  doc('通达学院：日期格式错',{collectedAt:'2026/12/15'}),
  doc('通达学院：标题过长',{title:'通达学院：'+'长'.repeat(81)}),
  doc('通达学院：分类为空',{category:'   '}),
  doc('通达学院：分类过长',{category:'分类'.repeat(11)})
 ]){const errors=validateManifest({batch:'b',docs:[broken]});assert.equal(errors.length,1,JSON.stringify(broken))}
 assert.ok(validateManifest({batch:'b',docs:[]})[0].includes('非空'));
 assert.ok(validateManifest(null)[0].includes('JSON 对象'));
});

test('dry run validates the manifest and leaves the knowledge base untouched',async t=>{
 const {dir,appOptions}=setup(t);
 const input=path.join(dir,'manifest.json');
 fs.writeFileSync(input,JSON.stringify({batch:'dry-run',docs:[doc('通达学院：试运行资料'),doc('通达学院：试运行资料')]}));
 const report=await run({input,dryRun:true,appOptions});
 assert.equal(report.mode,'dry-run');
 assert.deepEqual(report.results.map(r=>r.status),['ready','ready']);
 assert.equal(fs.existsSync(path.join(dir,'data')),false);
});

test('default run submits documents as pending with a backup and skips duplicate titles',async t=>{
 const {dir,appOptions}=setup(t);
 const input=path.join(dir,'manifest.json'),reportFile=path.join(dir,'report.json');
 const docs=[doc('通达学院：批量导入测试资料一',{publishedAt:'2026-01-07'}),doc('通达学院：批量导入测试资料二',{sourceKind:'experience',sourceUrl:'https://collegeschat.github.io/x'})];
 fs.writeFileSync(input,JSON.stringify({batch:'pending',docs}));
 const offline={checkServer:async()=>false};
 const first=await run({input,appOptions,reportFile,...offline});
 assert.equal(first.mode,'pending');
 assert.equal(first.imported,2);
 assert.ok(first.backup.startsWith(path.join(dir,'data','backups')));
 assert.equal(fs.existsSync(first.backup),false,'a fresh data folder has nothing to back up yet');
 assert.deepEqual(JSON.parse(fs.readFileSync(reportFile,'utf8')).results.map(r=>r.status),['pending','pending']);
 const store=readStore(appOptions);
 const saved=store.docs.filter(d=>d.title.startsWith('通达学院：批量导入测试资料'));
 assert.equal(saved.length,2);
 for(const d of saved){assert.equal(d.status,'pending');assert.equal(d.sourceUrl,docs.find(x=>x.title===d.title).sourceUrl);assert.equal(d.collectedAt,'2026-12-15')}
 assert.equal(saved[0].publishedAt,'2026-01-07');
 assert.equal(saved[1].sourceKind,'experience');
 const second=await run({input,appOptions,...offline});
 assert.deepEqual(second.results.map(r=>r.status),['skipped-duplicate','skipped-duplicate']);
 assert.equal(second.skipped,2);
 assert.equal(fs.readdirSync(path.join(dir,'data','backups')).length,1);
 assert.equal(readStore(appOptions).docs.filter(d=>d.title.startsWith('通达学院：批量导入测试资料')).length,2);
});

test('--approve stores documents for retrieval and writes the audit entry',async t=>{
 const {dir,appOptions}=setup(t);
 const input=path.join(dir,'manifest.json');
 fs.writeFileSync(input,JSON.stringify({batch:'approved',docs:[doc('通达学院：审核入库测试资料',{content:'审核入库测试资料：图书馆刷脸入馆。'})]}));
 const report=await run({input,approve:true,appOptions,checkServer:async()=>false});
 assert.equal(report.mode,'approved');
 const store=readStore(appOptions);
 const saved=store.docs.find(d=>d.title==='通达学院：审核入库测试资料');
 assert.equal(saved.status,'approved');
 assert.equal(saved.cloudAllowed,true);
 assert.equal(store.audit.at(-1).action,'资料入库');
 assert.equal(store.audit.at(-1).reason,'批量导入：approved');
 assert.ok(retrieve(store.docs,'life','图书馆刷脸入馆').some(r=>r.docId===saved.id));
 assert.equal(retrieve(store.docs,'study','图书馆刷脸入馆').length,0);
});

test('--approve assigns categories per document and creates missing categories',async t=>{
 const {dir,appOptions}=setup(t);
 const input=path.join(dir,'manifest.json');
 fs.writeFileSync(input,JSON.stringify({batch:'categories',docs:[
  doc('通达学院：分类导入测试一',{category:'图书馆'}),
  doc('通达学院：分类导入测试二',{agent:'affairs',category:'校园生活事务'})
 ]}));
 const report=await run({input,approve:true,appOptions,checkServer:async()=>false});
 assert.equal(report.imported,2);
 const store=readStore(appOptions);
 const first=store.docs.find(d=>d.title==='通达学院：分类导入测试一');
 const second=store.docs.find(d=>d.title==='通达学院：分类导入测试二');
 assert.equal(first.category,'图书馆');
 assert.equal(second.category,'校园生活事务');
 assert.ok(store.docCategories.life.includes('图书馆'));
 assert.ok(store.docCategories.affairs.includes('校园生活事务'));
 assert.ok(!(store.docCategories.study||[]).includes('图书馆'));
});

test('markdown written in the summary format converts into manifest entries',()=>{
 const text=[
  '# 汇总','',
  '## 一、校门','',
  '### 1.1 地址','- 【问题】学校地址和邮编是多少？','- 【回答】地址是润扬南路33号。','- 【位置或时间】邮编 225127。',
  '- 【来源】2026 年招生简章（招生网）https://zs.nytdc.edu.cn/2026/0107/x.htm ；迁址公告 https://www.nytdc.edu.cn/2015/0902/y.htm',
  '- 【来源等级】A','- 【日期】简章发布于 2026-01-07；采集于 2026-12-15','- 【可信度】官方来源。',
  '### 12.1 汇总','- 【问题】新生指南？','- 【回答】汇总内容。','- 【来源】本汇总第 1.1 条','- 【来源等级】A','- 【日期】采集于 2026-12-15','- 【可信度】汇总条目。'
 ].join('\n');
 const docs=parseMarkdown(text,{agent:'life'});
 assert.equal(docs.length,2);
 assert.equal(docs[1].status,'skipped-no-source');
 const d=docs[0];
 assert.equal(d.agent,'life');
 assert.equal(d.title,'通达学院：学校地址和邮编是多少');
 assert.equal(d.source,'2026 年招生简章（招生网）');
 assert.equal(d.sourceUrl,'https://zs.nytdc.edu.cn/2026/0107/x.htm');
 assert.equal(d.sourceKind,'official');
 assert.equal(d.publishedAt,'2026-01-07');
 assert.equal(d.collectedAt,'2026-12-15');
 assert.match(d.content,/^地址是润扬南路33号。\n邮编 225127。\n可信度：官方来源。\n来源：2026 年招生简章（招生网）\n/);
 assert.match(d.content,/\n原文：https:\/\/zs\.nytdc\.edu\.cn\/2026\/0107\/x\.htm\n采集日期：2026-12-15\n发布日期：2026-01-07$/);
 assert.deepEqual(validateManifest({batch:'md',docs:[d]}),[]);
 for(const [level,kind] of [['B（地图平台）；A（后勤通知）','unknown'],['C（学生分享）','experience'],['未标注','unknown']])assert.equal(parseMarkdown(text.replace('- 【来源等级】A','- 【来源等级】'+level))[0].sourceKind,kind);
});

test('writing is refused while the local server is running',async t=>{
 const {dir,appOptions}=setup(t);
 const input=path.join(dir,'manifest.json');
 fs.writeFileSync(input,JSON.stringify({batch:'running',docs:[doc('通达学院：服务运行时的资料')]}));
 await assert.rejects(run({input,appOptions,checkServer:async()=>true}),/请先关闭本地服务/);
 assert.equal(fs.existsSync(path.join(dir,'data')),false);
 const report=await run({input,appOptions,dryRun:true,checkServer:async()=>true});
 assert.equal(report.results[0].status,'ready');
});

test('command line arguments map to run options',()=>{
 const options=parseArgs(['imports/x.md','--approve','--agent','study','--report','r.json']);
 assert.equal(options.input,'imports/x.md');
 assert.equal(options.approve,true);
 assert.equal(options.agent,'study');
 assert.equal(options.report,'r.json');
 assert.equal(options.dryRun,false);
 assert.throws(()=>parseArgs(['--approve']),/请指定清单文件/);
 assert.throws(()=>parseArgs(['x.json','--unknown']),/无法识别的参数/);
});
