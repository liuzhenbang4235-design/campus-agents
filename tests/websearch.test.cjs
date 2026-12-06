'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {search,searchCampus,searchStatus,redactPII,buildQuery,buildSearchQueries,campusTopicIntent,adviceIntent,classifySource,rankResults,normalizeResults,normalizeSearchConfig,SearchError}=require('../lib/websearch.cjs');

const bochaPayload=(rows)=>({
 code:200,
 data:{webPages:{value:rows}}
});

const config=(overrides={})=>({
 enabled:true,
 provider:'bocha',
 apiKey:'search-test-key',
 agents:['affairs'],
 identities:['admin','team'],
 timeoutMs:8000,
 maxResults:4,
 officialDomains:['nytdc.edu.cn','njupt.edu.cn'],
 ...overrides
});

test('search is disabled by default and never calls the provider without a key',async()=>{
 let calls=0;
 const fetchImpl=async()=>{calls++;return new Response('{}')};
 await assert.rejects(()=>search({...config(),enabled:false},'黑洞',{fetchImpl}),e=>e.code==='SEARCH_DISABLED');
 await assert.rejects(()=>search({...config(),apiKey:''},'黑洞',{fetchImpl}),e=>e.code==='SEARCH_NO_KEY');
 assert.equal(calls,0);
});

test('deepseek search uses the official search endpoint and normalizes its fields',async()=>{
 let sent;
 const fetchImpl=async(url,init)=>{sent={url,headers:init.headers,body:JSON.parse(init.body)};return new Response(JSON.stringify({results:[{title:'扬州天气',url:'https://www.weather.com.cn/yangzhou',summary:'扬州今天晴，20—28℃。',site_name:'中国天气网',date:'2026-11-27T08:00:00+08:00'}]}),{status:200})};
 const result=await search(config({provider:'deepseek',apiKey:'deepseek-test-key'}),'扬州天气',{fetchImpl});
 assert.equal(sent.url,'https://api.deepseek.com/v1/tools/search');
 assert.equal(sent.headers.Authorization,'Bearer deepseek-test-key');
 assert.equal(sent.body.query,'扬州天气');
 assert.equal(sent.body.need_content,false);
 assert.equal(sent.body.count,4);
 assert.equal(result.provider,'deepseek');
 assert.equal(result.providerName,'DeepSeek 搜索');
 assert.equal(result.results[0].sourceUrl,'https://www.weather.com.cn/yangzhou');
 assert.equal(result.results[0].siteName,'中国天气网');
 assert.equal(result.results[0].publishedAt,'2026-11-27T08:00:00+08:00');
});

test('bocha results are normalized, deduplicated and stripped of unsafe URLs',async()=>{
 let sent;
 const fetchImpl=async(url,init)=>{
  sent={url,headers:init.headers,body:JSON.parse(init.body)};
  return new Response(JSON.stringify(bochaPayload([
   {name:'黑洞百科',url:'https://example.com/blackhole',summary:'<b>黑洞</b>是引力极强的天体。',siteName:'example.com'},
   {name:'重复链接',url:'https://example.com/blackhole',summary:'重复'},
   {name:'脚本链接',url:'javascript:alert(1)',summary:'不安全'},
   {name:'带账号链接',url:'https://user:pass@example.com/private',summary:'不安全'},
   {name:'第二篇',url:'https://example.org/two',summary:'第二篇摘要'}
  ])),{status:200});
 };
 const result=await search(config(),'黑洞',{fetchImpl});
 assert.equal(sent.url,'https://api.bochaai.com/v1/web-search');
 assert.equal(sent.headers.Authorization,'Bearer search-test-key');
 assert.equal(sent.body.query,'黑洞');
 assert.equal(result.provider,'bocha');
 assert.equal(result.providerName,'博查');
 assert.equal(result.results.length,2);
 assert.equal(result.results[0].sourceUrl,'https://example.com/blackhole');
 assert.equal(result.results[0].title,'黑洞百科');
 assert.equal(result.results[0].domain,'example.com');
 assert.doesNotMatch(result.results[0].snippet,/<b>/);
 assert.ok(result.retrievedAt);
});

test('provider failures and empty answers surface stable error codes',async()=>{
 await assert.rejects(()=>search(config(),'黑洞',{fetchImpl:async()=>new Response('no',{status:401})}),e=>e.code==='SEARCH_AUTH');
 await assert.rejects(()=>search(config(),'黑洞',{fetchImpl:async()=>{const error=new Error('timeout');error.name='TimeoutError';throw error}}),e=>e.code==='SEARCH_TIMEOUT');
 await assert.rejects(()=>search(config(),'黑洞',{fetchImpl:async()=>new Response(JSON.stringify(bochaPayload([{name:'坏链接',url:'ftp://example.com/x'}])),{status:200})}),e=>e.code==='SEARCH_EMPTY');
});

test('queries redact personal identifiers and add the campus name only for campus intents',()=>{
 const text=redactPII('学号20210001 手机13800138000 邮箱a@b.com 身份证110101199001011234');
 assert.match(text,/\[学号\]/);
 assert.match(text,/\[手机号\]/);
 assert.match(text,/\[邮箱\]/);
 assert.match(text,/\[身份证号\]/);
 assert.equal(buildQuery('用一句话解释什么是黑洞','affairs'),'用一句话解释什么是黑洞');
 assert.match(buildQuery('学生证怎么补办','affairs'),/^南京邮电大学通达学院 学生证怎么补办$/);
 assert.equal(buildQuery('学生证怎么补办','life'),'学生证怎么补办');
});

test('result limits and search status stay bounded',()=>{
 const results=normalizeResults(Array.from({length:9},(_,i)=>({name:'结果'+i,url:'https://example.com/'+i,summary:'摘要'})),normalizeSearchConfig(config({maxResults:3})));
 assert.equal(results.length,3);
 const status=searchStatus(config({apiKey:''}),7);
 assert.equal(status.enabled,true);
 assert.equal(status.ready,false);
 assert.equal(status.hasKey,false);
 assert.equal(status.usedToday,7);
});

test('unsupported providers fail without falling through to the network',async()=>{
 let calls=0;
 await assert.rejects(()=>search(config({provider:'unknown'}),'黑洞',{fetchImpl:async()=>{calls++;return new Response('{}')}}),e=>e.code==='SEARCH_UNSUPPORTED');
 assert.equal(calls,0);
});

test('SearchError exposes a stable code for callers',()=>{
 const error=new SearchError('暂时不可用','SEARCH_HTTP');
 assert.equal(error.code,'SEARCH_HTTP');
 assert.equal(error.name,'SearchError');
});

test('campus source tiers put official site before wechat and other sites',()=>{
 const cfg=normalizeSearchConfig(config({officialWechatAccounts:['南京邮电大学通达学院'],maxResults:5}));
 const rows=[
  {title:'普通新闻',sourceUrl:'https://news.example.com/a',domain:'news.example.com',siteName:'新闻'},
  {title:'公众号文章',sourceUrl:'https://mp.weixin.qq.com/s/a',domain:'mp.weixin.qq.com',siteName:'微信公众平台'},
  {title:'学生证补办通知',sourceUrl:'https://xgc.nytdc.edu.cn/a',domain:'xgc.nytdc.edu.cn',siteName:'学生工作处'},
  {title:'南邮主页',sourceUrl:'https://www.njupt.edu.cn/a',domain:'www.njupt.edu.cn',siteName:'南京邮电大学'},
  {title:'仿冒域名',sourceUrl:'https://nytdc.edu.cn.evil.com/a',domain:'nytdc.edu.cn.evil.com',siteName:'仿冒'}
 ];
 const ranked=rankResults(rows,cfg);
 assert.deepEqual(ranked.map(item=>item.domain),['xgc.nytdc.edu.cn','www.njupt.edu.cn','mp.weixin.qq.com','news.example.com','nytdc.edu.cn.evil.com']);
 assert.equal(ranked[0].sourceTier,'official');assert.equal(ranked[0].sourceLabel,'学校官网');
 assert.equal(ranked[2].sourceTier,'wechat');assert.equal(ranked[2].sourceLabel,'微信公众号（未核验账号）');
 assert.equal(ranked[4].sourceTier,'other');
 const matched=rankResults([{title:'文章',sourceUrl:'https://mp.weixin.qq.com/s/b',domain:'mp.weixin.qq.com',siteName:'南京邮电大学通达学院'}],cfg)[0];
 assert.equal(matched.sourceTier,'wechat');assert.equal(matched.sourceLabel,'学校官方微信公众号');assert.equal(matched.sourceAccount,'南京邮电大学通达学院');
});

test('campus queries target official site and wechat before the general query',()=>{
 assert.equal(campusTopicIntent('南邮通达有哪些专业','affairs'),true);
 assert.equal(campusTopicIntent('通达学院学生证怎么补办','affairs'),true);
 assert.equal(campusTopicIntent('今天扬州天气怎么样','affairs'),false);
 assert.equal(campusTopicIntent('学生证怎么补办','life'),false);
 const plans=buildSearchQueries('学生证怎么补办',normalizeSearchConfig(config({campusQueryMode:'tiered'})),'affairs');
 assert.equal(plans.length,3);
 assert.match(plans[0].query,/^site:nytdc\.edu\.cn /);
 assert.match(plans[1].query,/^site:mp\.weixin\.qq\.com /);
 assert.match(plans[2].query,/^南京邮电大学通达学院 学生证怎么补办$/);
 assert.equal(buildSearchQueries('学生证怎么补办',normalizeSearchConfig(config({campusQueryMode:'single'})),'affairs').length,1);
 assert.equal(buildSearchQueries('今天扬州天气怎么样',normalizeSearchConfig(config({campusQueryMode:'tiered'})),'affairs').length,1);
});

test('campus search merges official, wechat and general results in tier order',async()=>{
 const queries=[];
 const fetchImpl=async(url,init)=>{
  const query=JSON.parse(init.body).query;queries.push(query);
  let rows;
  if(query.startsWith('site:nytdc.edu.cn'))rows=[{name:'官网学生证通知',url:'https://xgc.nytdc.edu.cn/a',summary:'官网',site_name:'学生工作处'}];
  else if(query.startsWith('site:mp.weixin.qq.com'))rows=[{name:'公众号补办说明',url:'https://mp.weixin.qq.com/s/a',summary:'公众号',site_name:'微信公众平台'}];
  else rows=[{name:'其他网站说明',url:'https://example.com/a',summary:'其他',site_name:'example.com'}];
  return new Response(JSON.stringify(bochaPayload(rows)),{status:200});
 };
 const result=await searchCampus(config({campusQueryMode:'tiered'}),'学生证怎么补办',{fetchImpl,agentId:'affairs'});
 assert.equal(queries.length,3);
 assert.deepEqual(result.results.map(item=>item.domain),['xgc.nytdc.edu.cn','mp.weixin.qq.com','example.com']);
 assert.deepEqual(result.results.map(item=>item.sourceTier),['official','wechat','other']);
});

test('single campus mode expands candidates and still ranks official first',async()=>{
 const queries=[];
 const fetchImpl=async(url,init)=>{
  queries.push(JSON.parse(init.body).query);
  return new Response(JSON.stringify(bochaPayload([
   {name:'普通新闻',url:'https://example.com/a',summary:'其他',site_name:'example.com'},
   {name:'公众号文章',url:'https://mp.weixin.qq.com/s/a',summary:'公众号',site_name:'微信公众平台'},
   {name:'官网通知',url:'https://www.nytdc.edu.cn/a',summary:'官网',site_name:'官网'}
  ])),{status:200});
 };
 const result=await searchCampus(config({campusQueryMode:'single',maxResults:2,candidateResults:5}),'学生证怎么补办',{fetchImpl,agentId:'affairs'});
 assert.equal(queries.length,1);
 assert.equal(result.results.length,2);
 assert.deepEqual(result.results.map(item=>item.domain),['www.nytdc.edu.cn','mp.weixin.qq.com']);
});

test('advice intent covers leave and communication questions without taking over school facts',()=>{
 for(const question of ['怎么和辅导员请假','请假条怎么写','怎么跟导师沟通论文进度','销假流程是什么']){
  assert.equal(adviceIntent(question,'affairs'),true,question);
 }
 for(const question of ['请假超过3天谁审批','学生证怎么补办','今天扬州天气怎么样','请假需要什么材料']){
  assert.equal(adviceIntent(question,'affairs'),false,question);
 }
 assert.equal(adviceIntent('怎么和辅导员请假','life'),false);
 assert.equal(adviceIntent('学号20210001 怎么和辅导员请假','affairs'),true);
});
