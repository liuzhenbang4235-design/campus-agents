'use strict';
// 一次性归类脚本：按标题里的关键词给现有资料填上主题分类，并把分类名单写入知识库。
// 用法：node imports/classify-docs.cjs [--write] [--report <路径>] [--port 4173]
// 默认只试运行并输出报告，不修改任何文件；加 --write 才写入，写入前自动备份到 data/backups/。
// 归类规则与分类名单见 docs/知识库管理手册.md 与 项目修改计划75 第 13.4 节。
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');

// 每个助手展示用的分类顺序（与 项目修改计划75 13.4 节一致）。
const CATEGORY_ORDER={
 life:['宿舍生活','食堂与生活服务','图书馆','交通出行','校园设施与安全','社团与校园活动','扬州游玩','扬州办事与福利'],
 study:['专业介绍与招生','培养方案与课程','考试与成绩','竞赛与大创','实践活动与学时'],
 affairs:['学籍管理','考试与成绩','证明与证件办理','学费、资助与评优','毕业与就业','校园生活事务','办公地点与联系入口','招生与新生入学','学生活动与场地','校历与放假']
};

// 判断顺序即优先级：先匹配到的分类生效。
const RULES={
 life:[
  {category:'图书馆',keywords:['图书馆']},
  {category:'扬州游玩',keywords:['中运博','三湾','博物馆','非遗园','城市书房','体育公园','展览','游玩']},
  {category:'交通出行',keywords:['公交','火车','班车','到学校']},
  {category:'校园设施与安全',keywords:['手绘地图','校园地图','体育场馆','维修','保卫处','安全']},
  {category:'食堂与生活服务',keywords:['食堂','外卖','快递','超市']},
  {category:'宿舍生活',keywords:['宿舍','留宿','退宿','熄灯','洗衣机']},
  {category:'社团与校园活动',keywords:['社团','招新']},
  {category:'扬州办事与福利',keywords:['办事','青享码','福利']}
 ],
 study:[
  {category:'专业介绍与招生',keywords:['学什么','选科要求']},
  {category:'考试与成绩',keywords:['平均学分绩点','补考','重修','自学课程免修']},
  {category:'竞赛与大创',keywords:['大创','竞赛','比赛','大赛','双创基地','双创课程']},
  {category:'实践活动与学时',keywords:['社会实践','体育选课','体育课表','实习','PU','素拓']},
  {category:'培养方案与课程',keywords:['课程','学分','学时','培养方案','必修','选修','英语','外语','体育课','职业规划','劳动教育','高数','大学物理','毕业设计','专业提升','自主个性化','平台课','2025级','2024/2025级','成绩']}
 ],
 affairs:[
  {category:'校历与放假',keywords:['放假','调课']},
  {category:'办公地点与联系入口',keywords:['办公室','学院位置','学生资助管理中心','一卡通中心','财务报销大厅','学生事务中心','教务管理科','考试中心','实践教学科','教学科研科','教务微信公众号','财务微信公众号','官网入口','官网和公众号','校园地图','哪个部门']},
  {category:'招生与新生入学',keywords:['学校性质','录取新生','专转本入学','入伍新生','恢复新生入学资格','延期报到']},
  {category:'学费、资助与评优',keywords:['学费','住宿费','绿色通道','助学金','助学贷款','困难认定','勤工助学','奖助','补偿','代偿','资助材料','三好学生','优秀学生干部','先进班级']},
  {category:'毕业与就业',keywords:['毕设','毕业设计','毕业图像','毕业照片','就业','档案','91job','报到证','推荐表']},
  {category:'考试与成绩',keywords:['缓考','成绩复核','考试成绩','退选课程','提前修读']},
  {category:'学生活动与场地',keywords:['社团','摆摊','横幅','海报','接电']},
  {category:'校园生活事务',keywords:['调换宿舍','校外住宿','一卡通','电费','缴费','报销','出门证','监控','一般事务']},
  {category:'证明与证件办理',keywords:['学生证','团员证','成绩单','在读证明','自助打印','毕业证明书','学位证明书']},
  {category:'学籍管理',keywords:['转专业','毕业','结业','学位','休学','复学','退学','编级','降级','跳级','自主编','注册','重修','双证','最长可以读几年']}
 ]
};

function classifyTitle(agent,title){
 const text=String(title||''),rules=RULES[agent]||[];
 for(const rule of rules)if(rule.keywords.some(keyword=>text.includes(keyword)))return rule.category;
 return '';
}

// 运行中的本地服务会把内存里的旧数据写回文件，写入前必须确认它已关闭。
function serverRunning(port){
 return new Promise(resolve=>{
  const socket=net.connect({host:'127.0.0.1',port});
  const done=up=>{socket.destroy();resolve(up)};
  socket.setTimeout(1000,()=>done(false));
  socket.on('connect',()=>done(true));
  socket.on('error',()=>done(false));
 });
}

function stamp(date=new Date()){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0'),'-',String(date.getHours()).padStart(2,'0'),String(date.getMinutes()).padStart(2,'0'),String(date.getSeconds()).padStart(2,'0')].join('');
}

function mergeCategories(existing){
 const merged={};
 for(const [agent,list] of Object.entries(existing||{}))if(Array.isArray(list))merged[agent]=list.filter(name=>typeof name==='string'&&name.trim());
 for(const [agent,list] of Object.entries(CATEGORY_ORDER)){
  const current=Array.isArray(merged[agent])?merged[agent]:[];
  merged[agent]=[...current,...list.filter(name=>!current.includes(name))];
 }
 return merged;
}

function parseArgs(argv){
 const options={write:false,report:'',port:Number(process.env.PORT||4173)};
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--write')options.write=true;
  else if(arg==='--report')options.report=argv[++i]||'';
  else if(arg==='--port')options.port=Number(argv[++i]||4173);
  else throw new Error('无法识别的参数：'+arg);
 }
 return options;
}

async function run({storeFile=path.join(__dirname,'..','data','store.json'),write=false,reportFile='',port=Number(process.env.PORT||4173),checkServer=serverRunning}={}){
 if(!fs.existsSync(storeFile))throw new Error('找不到知识库文件：'+storeFile);
 const raw=JSON.parse(fs.readFileSync(storeFile,'utf8'));
 const docs=Array.isArray(raw.docs)?raw.docs:[];
 const results=[],counts={},unmatched=[];
 for(const doc of docs){
  const from=typeof doc.category==='string'?doc.category.trim():'';
  const to=from||classifyTitle(doc.agent,doc.title);
  const status=from?'kept':to?'assigned':'uncategorized';
  results.push({id:doc.id,title:doc.title,agent:doc.agent,from,to,status});
  const agent=doc.agent||'',bucket=counts[agent]||(counts[agent]={});
  const key=to||'未分类';
  bucket[key]=(bucket[key]||0)+1;
  if(status==='uncategorized')unmatched.push({agent:doc.agent||'',title:doc.title});
 }
 if(write&&await checkServer(port))throw new Error('本地服务正在运行（端口 '+port+'）。请先关闭本地服务，再执行归类写入。');
 let backup='';
 if(write){
  const dir=path.join(path.dirname(storeFile),'backups');
  fs.mkdirSync(dir,{recursive:true});
  backup=path.join(dir,'store-'+stamp()+'.json');
  fs.copyFileSync(storeFile,backup);
  for(const doc of docs)if(!(typeof doc.category==='string'&&doc.category.trim())){const target=classifyTitle(doc.agent,doc.title);if(target)doc.category=target}
  raw.docCategories=mergeCategories(raw.docCategories);
  const temp=storeFile+'.tmp';
  fs.writeFileSync(temp,JSON.stringify(raw,null,2),{mode:0o600});
  fs.renameSync(temp,storeFile);
 }
 const report={
  mode:write?'write':'dry-run',at:new Date().toISOString(),total:docs.length,
  assigned:results.filter(r=>r.status==='assigned').length,
  kept:results.filter(r=>r.status==='kept').length,
  uncategorized:unmatched.length,
  counts,unmatched,results,backup
 };
 if(reportFile&&write)fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
 return report;
}

function printReport(report){
 console.log('模式：'+(report.mode==='write'?'写入':'试运行（不修改文件）')+'　资料总数：'+report.total);
 for(const [agent,bucket] of Object.entries(report.counts)){
  const names=[...(CATEGORY_ORDER[agent]||[]).filter(name=>name in bucket),...Object.keys(bucket).filter(name=>name==='未分类'||!(CATEGORY_ORDER[agent]||[]).includes(name))];
  console.log('\n'+agent+'：');
  for(const name of names)console.log('　'+name+'：'+bucket[name]+' 条');
 }
 if(report.unmatched.length){
  console.log('\n未能归类（保持未分类）：');
  for(const item of report.unmatched)console.log('　['+item.agent+'] '+item.title);
 }
 if(report.backup)console.log('\n已备份知识库文件到：'+report.backup);
 console.log('\n本次归类 '+report.assigned+' 条，已有分类保留 '+report.kept+' 条，未分类 '+report.uncategorized+' 条。');
}

if(require.main===module){
 let options;
 try{options=parseArgs(process.argv.slice(2))}
 catch(e){console.error(e.message);process.exitCode=1}
 if(options)run({write:options.write,reportFile:options.report,port:options.port})
  .then(report=>printReport(report))
  .catch(e=>{console.error(e.message);process.exitCode=1});
}

module.exports={run,classifyTitle,RULES,CATEGORY_ORDER,mergeCategories,parseArgs,serverRunning};
