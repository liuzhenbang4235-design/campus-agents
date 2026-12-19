'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {infer,backfill,runBackfill,summary}=require('../imports/backfill-source.cjs');

test('infer reads provenance from the provenance blocks used by existing documents',()=>{
 assert.deepEqual(infer('原文：https://tsg.nytdc.edu.cn/86/list.htm\n原文发布日期：未标注\n采集日期：2026-09-23\n官网开放时间栏目列明：……'),{sourceUrl:'https://tsg.nytdc.edu.cn/86/list.htm',publishedAt:'',collectedAt:'2026-09-23',sourceKind:'official'});
 assert.deepEqual(infer('来源页面：餐饮服务指南。页面标注日期：2025-05-09；采集核对日期：2026-09-23。这是摘要。\n原文：https://hqc.nytdc.edu.cn/2025/0509/c480a45774/page.htm'),{sourceUrl:'https://hqc.nytdc.edu.cn/2025/0509/c480a45774/page.htm',publishedAt:'2025-05-09',collectedAt:'2026-09-23',sourceKind:'official'});
 assert.deepEqual(infer('历史学生体验：来源为《大学生活质量指北》公开问卷。\n整理与采集日期：2026-09-24。原文链接：https://collegeschat.github.io/universities/x/\n来源署名：本条沿用许可：https://creativecommons.org/licenses/by-nc-sa/4.0/ 。'),{sourceUrl:'https://collegeschat.github.io/universities/x/',publishedAt:'',collectedAt:'2026-09-24',sourceKind:'experience'});
 assert.equal(infer('待核实线索 https://www.douyin.com/video/123，价格未知。').sourceKind,'unknown');
 assert.deepEqual(infer('原文发布日期：2026-10-01\n采集日期：2026-09-23\n原文：https://www.nytdc.edu.cn/a'),{sourceUrl:'https://www.nytdc.edu.cn/a',publishedAt:'',collectedAt:'2026-09-23',sourceKind:'official'});
 assert.deepEqual(infer('这篇资料没有写任何来源。'),{sourceUrl:'',publishedAt:'',collectedAt:'',sourceKind:''});
});

test('backfill fills only empty fields and lists documents it cannot read',()=>{
 const store={docs:[
  {id:'a',title:'官网资料',status:'approved',content:'原文：https://www.nytdc.edu.cn/a\n原文发布日期：2026-01-07\n采集日期：2026-09-23'},
  {id:'b',title:'已有链接的资料',status:'approved',sourceUrl:'https://example.com/kept',content:'采集日期：2026-10-11\n来源是口头说明'},
  {id:'c',title:'来源齐全的资料',status:'approved',sourceUrl:'https://example.com/c',publishedAt:'2026-01-01',collectedAt:'2026-02-01',sourceKind:'official',content:'x'},
  {id:'d',title:'没有来源的资料',status:'approved',content:'没有链接，也没有日期。'}
 ]};
 const report=backfill(store);
 assert.deepEqual(report.changed.map(x=>x.id),['a','b']);
 assert.deepEqual(report.changed[0],{id:'a',title:'官网资料',sourceUrl:'https://www.nytdc.edu.cn/a',publishedAt:'2026-01-07',collectedAt:'2026-09-23',sourceKind:'official'});
 assert.deepEqual(report.changed[1],{id:'b',title:'已有链接的资料',collectedAt:'2026-10-11'});
 assert.equal(store.docs[1].sourceUrl,'https://example.com/kept');
 assert.deepEqual(store.docs[2],{id:'c',title:'来源齐全的资料',status:'approved',sourceUrl:'https://example.com/c',publishedAt:'2026-01-01',collectedAt:'2026-02-01',sourceKind:'official',content:'x'});
 assert.deepEqual(report.unresolved,[{id:'d',title:'没有来源的资料'}]);
 assert.equal('sourceKind' in store.docs[1],false);
});

function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-backfill-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const dataDir=path.join(dir,'data');
 fs.mkdirSync(dataDir);
 const store={version:2,docs:[{id:'a',title:'官网资料',status:'approved',content:'原文：https://www.nytdc.edu.cn/a\n采集日期：2026-09-23'}],chats:{}};
 fs.writeFileSync(path.join(dataDir,'store.json'),JSON.stringify(store,null,2));
 return {dir,dataDir,original:fs.readFileSync(path.join(dataDir,'store.json'),'utf8')};
}

test('dry run reports what would change and leaves the file and folders untouched',async t=>{
 const {dataDir,original}=setup(t);
 const report=await runBackfill({dataDir,reportDir:dataDir});
 assert.equal(report.mode,'dry-run');
 assert.equal(report.changed.length,1);
 assert.equal(fs.readFileSync(path.join(dataDir,'store.json'),'utf8'),original);
 assert.equal(fs.existsSync(path.join(dataDir,'backups')),false);
 assert.match(summary(report),/试运行，没有修改任何文件/);
});

test('writing back fills the fields, keeps a backup and writes a report',async t=>{
 const {dataDir,original,dir}=setup(t);
 const report=await runBackfill({dataDir,write:true,checkServer:async()=>false,reportDir:dir});
 assert.equal(report.mode,'write');
 assert.equal(fs.readFileSync(report.backup,'utf8'),original);
 assert.ok(fs.existsSync(report.reportFile));
 const saved=JSON.parse(fs.readFileSync(path.join(dataDir,'store.json'),'utf8'));
 assert.equal(saved.docs[0].sourceUrl,'https://www.nytdc.edu.cn/a');
 assert.equal(saved.docs[0].collectedAt,'2026-09-23');
 assert.equal(saved.docs[0].sourceKind,'official');
 assert.equal(saved.docs[0].title,'官网资料');
 assert.match(summary(report),/已回填/);
 const again=await runBackfill({dataDir,reportDir:dir});
 assert.equal(again.changed.length,0,'nothing is left to fill');
});

test('writing is refused while the local server is running',async t=>{
 const {dataDir,original}=setup(t);
 await assert.rejects(runBackfill({dataDir,write:true,checkServer:async()=>true,reportDir:dataDir}),/请先关闭本地服务/);
 assert.equal(fs.readFileSync(path.join(dataDir,'store.json'),'utf8'),original);
 await assert.rejects(runBackfill({dataDir:path.join(dataDir,'missing')}),/没有找到知识库文件/);
});
