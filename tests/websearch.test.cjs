'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {search,searchStatus,redactPII,buildQuery,normalizeResults,normalizeSearchConfig,SearchError}=require('../lib/websearch.cjs');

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
