const {test}=require('node:test');
const assert=require('node:assert/strict');
const {
 weatherIntent,
 weatherFollowUpIntent,
 resolveWeatherStation,
 fetchWeather,
 formatWeatherAnswer,
 weatherFailureText
}=require('../lib/weather.cjs');

function payload(){
 return {
  real:{
   station:{code:'lDhJo',province:'江苏省',city:'扬州',url:'/publish/forecast/AJS/yangzhou.html'},
   publish_time:'2026-12-09 16:50',
   weather:{temperature:4.3,humidity:81,rain:0,feelst:2.4,info:'-'},
   wind:{direct:'西北风',power:'微风'},
   sunriseSunset:{sunrise:'2026-12-09 06:51',sunset:'2026-12-09 16:57'}
  },
  predict:{
   publish_time:'2026-12-09 12:00',
   detail:[
    {date:'2026-12-09',day:{weather:{info:'阴',temperature:'7'},wind:{direct:'北风',power:'微风'}},night:{weather:{info:'小雨',temperature:'2'},wind:{direct:'北风',power:'微风'}}},
    {date:'2026-12-10',day:{weather:{info:'阴',temperature:'8'},wind:{direct:'西北风',power:'微风'}},night:{weather:{info:'多云',temperature:'0'},wind:{direct:'东北风',power:'微风'}}},
    {date:'2026-12-11',day:{weather:{info:'阴',temperature:'10'},wind:{direct:'东北风',power:'微风'}},night:{weather:{info:'多云',temperature:'3'},wind:{direct:'东北风',power:'微风'}}},
    {date:'2026-12-12',day:{weather:{info:'阴',temperature:'11'},wind:{direct:'东风',power:'微风'}},night:{weather:{info:'小雨',temperature:'7'},wind:{direct:'东风',power:'微风'}}}
   ]
  },
  air:{text:'优',aqi:34}
 };
}

test('weather intent only matches weather questions for the affairs assistant',()=>{
 assert.equal(weatherIntent('今天扬州天气怎么样','affairs'),true);
 assert.equal(weatherIntent('明天会下雨吗','affairs'),true);
 assert.equal(weatherIntent('现在气温多少度','affairs'),true);
 assert.equal(weatherIntent('要不要带伞','affairs'),true);
 assert.equal(weatherIntent('今天扬州天气怎么样','life'),false);
 assert.equal(weatherIntent('今天扬州天气怎么样','study'),false);
 assert.equal(weatherIntent('下雨天没带伞怎么办','affairs'),false);
 assert.equal(weatherIntent('下雨天体育课在哪上','affairs'),false);
 assert.equal(weatherIntent('学生证补办','affairs'),false);
});

test('weather follow-up intent stays within a weather conversation',()=>{
 assert.equal(weatherFollowUpIntent('明天呢','weather'),true);
 assert.equal(weatherFollowUpIntent('那周末呢','weather'),true);
 assert.equal(weatherFollowUpIntent('明天会下雨吗','weather'),true);
 assert.equal(weatherFollowUpIntent('明天呢','web'),false);
 assert.equal(weatherFollowUpIntent('学生证呢','weather'),false);
});

test('weather station resolution prefers an explicit city, then the previous weather city',()=>{
 assert.deepEqual(resolveWeatherStation('今天扬州天气怎么样'),{city:'扬州',code:'lDhJo'});
 assert.deepEqual(resolveWeatherStation('南京明天天气'),{city:'南京',code:'CxOWZ'});
 assert.deepEqual(resolveWeatherStation('江都天气'),{city:'江都',code:'KZXUZ'});
 assert.deepEqual(resolveWeatherStation('今天天气怎么样'),{city:'扬州',code:'lDhJo'});
 assert.equal(resolveWeatherStation('洛阳天气怎么样'),null);
 assert.deepEqual(resolveWeatherStation('明天呢',{mode:'weather',weatherCity:'南京'}),{city:'南京',code:'CxOWZ'});
 assert.deepEqual(resolveWeatherStation('明天呢'),{city:'扬州',code:'lDhJo'});
});

test('weather fetch calls the NMC station endpoint with a referer',async()=>{
 let seen;
 const data=await fetchWeather('lDhJo',{fetchImpl:async(url,init)=>{seen={url,init};return new Response(JSON.stringify({msg:'success',code:0,data:payload()}),{status:200})}});
 assert.match(seen.url,/^https:\/\/www\.nmc\.cn\/rest\/weather\?stationid=lDhJo$/);
 assert.equal(seen.init.headers.Referer,'https://www.nmc.cn/');
 assert.equal(data.real.station.city,'扬州');
});

test('weather fetch rejects bad payloads and network errors',async()=>{
 await assert.rejects(fetchWeather('lDhJo',{fetchImpl:async()=>new Response('{"code":0,"data":""}',{status:200})}),error=>error.code==='WEATHER_BAD_RESPONSE');
 await assert.rejects(fetchWeather('lDhJo',{fetchImpl:async()=>{throw new Error('down')}}),error=>error.code==='WEATHER_NETWORK');
 await assert.rejects(fetchWeather('lDhJo',{fetchImpl:async()=>new Response('x',{status:500})}),error=>error.code==='WEATHER_HTTP');
 await assert.rejects(fetchWeather('',{fetchImpl:async()=>{throw new Error('must not call')}}),error=>error.code==='WEATHER_NO_STATION');
});

test('weather answer uses the fixed realtime and forecast layout',()=>{
 const text=formatWeatherAnswer(payload(),{now:new Date('2026-12-09T10:56:00Z')});
 assert.equal(text.split('\n')[0],'中央气象台扬州站实况（本次查询 12-09 18:56，观测数据 12-09 16:50）');
 [
  '- 气温：4.3℃（体感 2.4℃）',
  '- 风：西北风，微风',
  '- 相对湿度：81%',
  '- 降水量：0mm',
  '- 空气质量：优',
  '- 日出 06:51 / 日落 16:57',
  '今日预报（12-09 12:00 发布）：阴转小雨，最高 7℃ / 最低 2℃，北风微风',
  '明天（12-10）：阴转多云，8℃ / 0℃，西北风微风',
  '后天（12-11）：阴转多云，10℃ / 3℃，东北风微风',
  '大后天（12-12）：阴转小雨，11℃ / 7℃，东风微风',
  '数据来源：中央气象台（nmc.cn），每次提问实时获取；网页信息未经学校核实。'
 ].forEach(line=>assert.ok(text.includes(line),line));
 assert.doesNotMatch(text,/https?:\/\//);
});

test('weather answer shows the live query time separately from the observation time',()=>{
 const first=formatWeatherAnswer(payload(),{now:new Date('2026-12-09T10:56:00Z')});
 const second=formatWeatherAnswer(payload(),{now:new Date('2026-12-09T11:10:00Z')});
 assert.ok(first.includes('本次查询 12-09 18:56'));
 assert.ok(second.includes('本次查询 12-09 19:10'));
 assert.ok(second.includes('观测数据 12-09 16:50'));
});

test('weather answer falls back to tonight when the daytime forecast has passed',()=>{
 const data=payload();
 data.predict.detail[0].day={weather:{info:'9999',temperature:'9999'},wind:{direct:'9999',power:'9999'}};
 data.predict.detail[0].night={weather:{info:'小雨',temperature:'1'},wind:{direct:'北风',power:'微风'}};
 const text=formatWeatherAnswer(data);
 assert.ok(text.includes('今日预报（12-09 12:00 发布）：夜间小雨，最低 1℃，北风微风'));
});

test('weather answer shows 暂无 instead of 9999 placeholders',()=>{
 const data=payload();
 data.real.weather={temperature:9999,humidity:9999,rain:9999,feelst:9999};
 data.real.wind={direct:'9999',power:'9999'};
 data.real.sunriseSunset={};
 data.air={};
 const text=formatWeatherAnswer(data);
 assert.ok(text.includes('- 气温：暂无（体感 暂无）'));
 assert.ok(text.includes('- 风：暂无'));
 assert.ok(text.includes('- 相对湿度：暂无'));
 assert.ok(text.includes('- 降水量：暂无'));
 assert.ok(text.includes('- 空气质量：暂无'));
 assert.doesNotMatch(text,/- 日出/);
});

test('weather failure text names the station and avoids third-party numbers',()=>{
 assert.match(weatherFailureText('南京'),/中央气象台南京站/);
 assert.match(weatherFailureText('南京'),/不引用其他网页的天气数字/);
});
