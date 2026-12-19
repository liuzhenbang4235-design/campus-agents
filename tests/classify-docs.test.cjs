const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {run,classifyTitle,CATEGORY_ORDER,mergeCategories}=require('../imports/classify-docs.cjs');

function fixture(t,docs,extra={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-agent-classify-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const dataDir=path.join(dir,'data');fs.mkdirSync(dataDir,{recursive:true});
 const storeFile=path.join(dataDir,'store.json');
 const raw={version:2,agents:[{id:'life',name:'校园生活助手',status:'published'},{id:'study',name:'校园学习助手',status:'published'},{id:'affairs',name:'通达AI',status:'published'}],docs,...extra};
 fs.writeFileSync(storeFile,JSON.stringify(raw,null,2));
 return {dir,dataDir,storeFile,raw};
}
const classify=(app,options={})=>run({storeFile:app.storeFile,write:false,checkServer:async()=>false,...options});

test('classifies titles into the planned categories per assistant',()=>{
 assert.equal(classifyTitle('life','通达学院：图书馆各阅览室开放时间'),'图书馆');
 assert.equal(classifyTitle('life','通达学院：一食堂、二食堂几点吃饭'),'食堂与生活服务');
 assert.equal(classifyTitle('study','通达学院：软件工程学什么'),'专业介绍与招生');
 assert.equal(classifyTitle('study','通达学院：A类竞赛完整目录（2025修订）'),'竞赛与大创');
 assert.equal(classifyTitle('affairs','通达学院：2026中秋国庆放假及调课安排'),'校历与放假');
 assert.equal(classifyTitle('affairs','通达学院：学生证补办（2025版官网摘要）'),'证明与证件办理');
 assert.equal(classifyTitle('life','一条没有关键词的标题'),'');
 assert.equal(classifyTitle('unknown','通达学院：软件工程学什么'),'');
});

test('dry-run reports results without changing the store file or creating a backup',async t=>{
 const app=fixture(t,[
  {id:'a',agent:'life',title:'通达学院：图书馆各阅览室开放时间',status:'approved'},
  {id:'b',agent:'study',title:'通达学院：随便写的标题',status:'approved'},
  {id:'c',agent:'affairs',title:'通达学院：学生证补办',status:'approved',category:'已有分类'}
 ]);
 const before=fs.readFileSync(app.storeFile,'utf8');
 const report=await classify(app);
 assert.equal(report.mode,'dry-run');
 assert.equal(report.total,3);
 assert.equal(report.assigned,1);
 assert.equal(report.kept,1);
 assert.equal(report.uncategorized,1);
 assert.equal(report.results.find(r=>r.id==='a').to,'图书馆');
 assert.equal(report.results.find(r=>r.id==='b').status,'uncategorized');
 assert.deepEqual(report.unmatched,[{agent:'study',title:'通达学院：随便写的标题'}]);
 assert.equal(report.backup,'');
 assert.equal(fs.readFileSync(app.storeFile,'utf8'),before);
 assert.equal(fs.existsSync(path.join(app.dataDir,'backups')),false);
});

test('write fills empty categories, keeps existing ones, records uncategorized items and backs up first',async t=>{
 const app=fixture(t,[
  {id:'a',agent:'life',title:'通达学院：宿舍洗衣机怎么找',status:'approved'},
  {id:'b',agent:'study',title:'通达学院：随便写的标题',status:'approved'},
  {id:'c',agent:'affairs',title:'通达学院：学生证补办',status:'approved',category:'已有分类'}
 ],{docCategories:{life:['我的自定义分类']}});
 const before=fs.readFileSync(app.storeFile,'utf8');
 const report=await classify(app,{write:true});
 assert.equal(report.mode,'write');
 assert.ok(report.backup&&fs.existsSync(report.backup));
 assert.equal(fs.readFileSync(report.backup,'utf8'),before);
 const saved=JSON.parse(fs.readFileSync(app.storeFile,'utf8'));
 assert.equal(saved.docs.find(d=>d.id==='a').category,'宿舍生活');
 assert.equal('category' in saved.docs.find(d=>d.id==='b'),false);
 assert.equal(saved.docs.find(d=>d.id==='c').category,'已有分类');
 assert.ok(saved.docCategories.life.includes('我的自定义分类'));
 for(const name of CATEGORY_ORDER.life)assert.ok(saved.docCategories.life.includes(name),name);
 for(const name of CATEGORY_ORDER.study)assert.ok(saved.docCategories.study.includes(name),name);
 for(const name of CATEGORY_ORDER.affairs)assert.ok(saved.docCategories.affairs.includes(name),name);
 assert.equal(report.uncategorized,1);
});

test('write refuses to run while the local service is listening and leaves the file unchanged',async t=>{
 const app=fixture(t,[{id:'a',agent:'life',title:'通达学院：图书馆各阅览室开放时间',status:'approved'}]);
 const before=fs.readFileSync(app.storeFile,'utf8');
 await assert.rejects(()=>classify(app,{write:true,checkServer:async()=>true}),/本地服务正在运行/);
 assert.equal(fs.readFileSync(app.storeFile,'utf8'),before);
 assert.equal(fs.existsSync(path.join(app.dataDir,'backups')),false);
});

test('category merge keeps custom categories and adds standard ones once',()=>{
 const merged=mergeCategories({life:['自定义','图书馆'],study:['我的分类']});
 assert.deepEqual(merged.life.slice(0,3),['自定义','图书馆','宿舍生活']);
 assert.equal(merged.life.filter(n=>n==='图书馆').length,1);
 assert.ok(merged.study.includes('我的分类'));
 assert.ok(merged.study.includes('专业介绍与招生'));
 assert.ok(CATEGORY_ORDER.affairs.includes('校历与放假'));
});
