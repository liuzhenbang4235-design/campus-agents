'use strict';

// 中央气象台（nmc.cn）实时天气适配器：为校园办事助手提供固定格式的实况与短期预报。
// 只按站点编号取公开气象数据，不发送用户问题，也不引用第三方天气页面。

const NMC_BASE = 'https://www.nmc.cn';
const NMC_ENDPOINT = NMC_BASE + '/rest/weather';
const WEATHER_DEFAULTS = { timeoutMs: 6000 };
const DEFAULT_CITY = '扬州';

// 站点代码来自中央气象台 /rest/province 接口核对结果；未收录的城市会交回原联网流程。
const WEATHER_STATIONS = {
  乌鲁木齐: 'lIPam',
  呼和浩特: 'IlyWx',
  哈尔滨: 'pzXOG',
  石家庄: 'uJQqI',
  扬州: 'lDhJo',
  江都: 'KZXUZ',
  仪征: 'KcQmD',
  高邮: 'DRlfC',
  宝应: 'ojvBC',
  南京: 'CxOWZ',
  镇江: 'xKfDh',
  泰州: 'kQswL',
  常州: 'bmyrb',
  无锡: 'fvlMy',
  苏州: 'lqYjK',
  南通: 'VHAmf',
  盐城: 'bUGRK',
  淮安: 'DXKse',
  连云港: 'HPnPL',
  徐州: 'bWGZQ',
  宿迁: 'jVxXh',
  北京: 'Wqsps',
  天津: 'yqSjH',
  太原: 'jmHMK',
  沈阳: 'xasvS',
  长春: 'mxFBj',
  上海: 'WwcJd',
  杭州: 'HIieJ',
  合肥: 'xqcji',
  福州: 'djeOy',
  南昌: 'JmxCz',
  济南: 'VITKz',
  郑州: 'YVItN',
  武汉: 'bSpCz',
  长沙: 'sgkrL',
  广州: 'DwzZf',
  南宁: 'dvHfb',
  海口: 'vmEKa',
  重庆: 'UkfaS',
  成都: 'yGYHR',
  贵阳: 'SKMHP',
  昆明: 'IayMy',
  拉萨: 'utJQK',
  西安: 'RfjCI',
  兰州: 'ARkZA',
  西宁: 'SHRvr',
  银川: 'LqTRN'
};

const WEATHER_TOPIC = /(天气|气温|温度|多少度|几度|下雨|下雪|雨夹雪|暴雨|大雨|中雨|小雨|大风|风力|几级风|湿度|冷不冷|热不热|冷吗|热吗|晒不晒|紫外线|穿什么|穿多少|带伞|拿伞|雨伞)/;
// 天气词出现在办事、地点、活动类问题里时不拦截，仍走原联网问答。
const NON_WEATHER_ASK = /(怎么办|没带伞|忘带伞|去哪|哪里|推荐|攻略|流程|步骤|材料|请假|停课|上课|体育课|考试|活动|比赛|通知|规定|要求|申请|报销|补办|校历|放假|开学|课程|成绩|选课|论文|实习|兼职|社团|食堂|宿舍|图书馆|一卡通|学生证)/;
const TIME_PLACE = /^(?:今天|明天|后天|大后天|今日|明日|昨天|前天|这两天|最近|这周|本周|下周|周末|早上|上午|中午|下午|晚上|夜里|现在|目前|学校|校园|这里|本地|我们|咱们|外面|出门)$/;
const FOLLOW_UP_TIME = /今天|明天|后天|大后天|今晚|明晚|这周|本周|下周|周末|周[一二三四五六日天]/;

function compact(text) {
  return String(text == null ? '' : text).replace(/\s+/g, '').trim();
}

function weatherIntent(question, agentId = 'affairs') {
  if (agentId !== 'affairs') return false;
  const text = compact(question);
  if (!text || !WEATHER_TOPIC.test(text)) return false;
  return !NON_WEATHER_ASK.test(text);
}

// 上一条回答是天气时，「明天呢」「那周末呢」等短追问继续按天气处理。
function weatherFollowUpIntent(question, lastMode = '') {
  if (lastMode !== 'weather') return false;
  const text = compact(question);
  if (!text || text.length > 20 || !FOLLOW_UP_TIME.test(text)) return false;
  return /^(?:那|那么)?(?:今天|明天|后天|大后天|今晚|明晚|这周|本周|下周|周末|周[一二三四五六日天])(?:呢|怎么样|如何|会下雨吗|会下雪吗|冷不冷|热不热|多少度|几度|天气)?[?？。！!]*$/.test(text);
}

function validText(value) {
  const text = String(value == null ? '' : value).trim();
  return !text || text === '9999' || text === '-' ? '' : text;
}

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) && number !== 9999 ? number : null;
}

function plain(number) {
  return Number.isInteger(number) ? String(number) : String(Math.round(number * 10) / 10);
}

// 取天气关键词之前的地名，用于判断是否明确提到了未收录城市。
function explicitCity(text) {
  const match = text.match(/(?:天气|气温|温度|下雨|下雪|雨夹雪|多少度|几度)/);
  if (!match || match.index <= 0) return '';
  let head = text.slice(0, match.index);
  head = head.replace(/^(?:今天|明天|后天|大后天|今日|明日|这周|本周|下周|周末|最近|现在|目前|早上|上午|中午|下午|晚上|夜里)/, '');
  head = head.replace(/(?:会不会|会|要|能|可能|大概|是否|想问问|请问|想问|问问|这边|那里|这里)$/, '');
  head = head.replace(/[的地得]$/, '');
  return head;
}

// 解析站点：问题中的城市 > 上一条天气回答的城市 > 默认扬州；未收录城市返回 null。
function resolveWeatherStation(question, lastAssistant = null) {
  const text = compact(question);
  const names = Object.keys(WEATHER_STATIONS).sort((a, b) => b.length - a.length);
  for (const name of names) {
    if (text.includes(name)) return { city: name, code: WEATHER_STATIONS[name] };
  }
  const head = explicitCity(text);
  if (head) {
    const city = head.replace(/(?:市|县|区)$/, '');
    if (WEATHER_STATIONS[city]) return { city, code: WEATHER_STATIONS[city] };
    if (!TIME_PLACE.test(city)) return null;
  }
  const previous = lastAssistant && lastAssistant.mode === 'weather' ? validText(lastAssistant.weatherCity) : '';
  if (previous && WEATHER_STATIONS[previous]) return { city: previous, code: WEATHER_STATIONS[previous] };
  return { city: DEFAULT_CITY, code: WEATHER_STATIONS[DEFAULT_CITY] };
}

function weatherError(message, code) {
  const error = new Error(message);
  error.name = 'WeatherError';
  error.code = code || 'WEATHER_ERROR';
  return error;
}

async function fetchWeather(code, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  if (typeof fetchImpl !== 'function') throw weatherError('中央气象台数据暂时不可用。', 'WEATHER_NO_FETCH');
  const station = String(code == null ? '' : code).trim();
  if (!station) throw weatherError('未找到对应的气象站。', 'WEATHER_NO_STATION');
  let response;
  try {
    response = await fetchImpl(NMC_ENDPOINT + '?stationid=' + encodeURIComponent(station), {
      method: 'GET',
      headers: {
        Referer: NMC_BASE + '/',
        'User-Agent': 'Mozilla/5.0 (compatible; campus-agent/2.0; +https://nmc.cn)'
      },
      signal: AbortSignal.timeout(options.timeoutMs || WEATHER_DEFAULTS.timeoutMs)
    });
  } catch (error) {
    const timeout = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw weatherError('中央气象台数据暂时不可用。', timeout ? 'WEATHER_TIMEOUT' : 'WEATHER_NETWORK');
  }
  if (!response || !response.ok) throw weatherError('中央气象台数据暂时不可用。', 'WEATHER_HTTP');
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw weatherError('中央气象台数据暂时不可用。', 'WEATHER_BAD_RESPONSE');
  }
  const data = payload && payload.data;
  if (!data || !data.real || !data.real.station) throw weatherError('中央气象台数据暂时不可用。', 'WEATHER_BAD_RESPONSE');
  if (finite(data.real.weather && data.real.weather.temperature) == null) throw weatherError('中央气象台数据暂时不可用。', 'WEATHER_BAD_RESPONSE');
  return data;
}

function tempText(value) {
  const number = finite(value);
  return number == null ? '暂无' : plain(number) + '℃';
}

function percentText(value) {
  const number = finite(value);
  return number == null ? '暂无' : plain(number) + '%';
}

function rainText(value) {
  const number = finite(value);
  return number == null ? '暂无' : plain(number) + 'mm';
}

function windText(wind) {
  if (!wind) return '';
  return [validText(wind.direct), validText(wind.power)].filter(Boolean).join('，');
}

// 预报行沿用用户给定的写法：北风微风，不加逗号。
function forecastWind(wind) {
  if (!wind) return '';
  return [validText(wind.direct), validText(wind.power)].filter(Boolean).join('');
}

function stamp(value) {
  const match = String(value == null ? '' : value).match(/(?:(\d{4})-(\d{2})-(\d{2})\s*)?(\d{2}:\d{2})/);
  if (!match) return '';
  return (match[2] ? match[2] + '-' + match[3] + ' ' : '') + match[4];
}

// 查询时间固定按中国时区展示，不受服务器部署时区影响。
function shanghaiStamp(date) {
  const target = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(target.getTime())) return '';
  try {
    const text = target.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai', hour12: false });
    const match = text.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (match) return match[2] + '-' + match[3] + ' ' + match[4] + ':' + match[5];
  } catch {}
  const pad = value => String(value).padStart(2, '0');
  return pad(target.getMonth() + 1) + '-' + pad(target.getDate()) + ' ' + pad(target.getHours()) + ':' + pad(target.getMinutes());
}

function clock(value) {
  const match = String(value == null ? '' : value).match(/(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

function monthDay(value) {
  const match = String(value == null ? '' : value).match(/^\d{4}-(\d{2})-(\d{2})/);
  return match ? match[1] + '-' + match[2] : '';
}

function airText(air) {
  return validText(air && air.text) || '暂无';
}

function todayForecast(entry) {
  if (!entry) return '暂无';
  const day = (entry.day && entry.day.weather) || {};
  const night = (entry.night && entry.night.weather) || {};
  const dayInfo = validText(day.info);
  const nightInfo = validText(night.info);
  const dayTemp = finite(day.temperature);
  const nightTemp = finite(night.temperature);
  const dayWind = forecastWind(entry.day && entry.day.wind);
  const nightWind = forecastWind(entry.night && entry.night.wind);
  if (dayInfo && dayTemp != null) {
    const desc = nightInfo && nightInfo !== dayInfo ? dayInfo + '转' + nightInfo : dayInfo;
    const range = '最高 ' + plain(dayTemp) + '℃ / 最低 ' + (nightTemp != null ? plain(nightTemp) + '℃' : '暂无');
    const wind = dayWind || nightWind;
    return desc + '，' + range + (wind ? '，' + wind : '');
  }
  if (nightInfo || nightTemp != null) {
    return '夜间' + (nightInfo || '天气暂无') + '，最低 ' + (nightTemp != null ? plain(nightTemp) + '℃' : '暂无') + (nightWind ? '，' + nightWind : '');
  }
  return '暂无';
}

function futureLine(label, entry) {
  if (!entry) return '';
  const day = (entry.day && entry.day.weather) || {};
  const night = (entry.night && entry.night.weather) || {};
  const dayInfo = validText(day.info);
  const nightInfo = validText(night.info);
  const dayTemp = finite(day.temperature);
  const nightTemp = finite(night.temperature);
  const desc = dayInfo && nightInfo && dayInfo !== nightInfo ? dayInfo + '转' + nightInfo : (dayInfo || nightInfo || '天气暂无');
  const range = (dayTemp != null ? plain(dayTemp) : '暂无') + '℃ / ' + (nightTemp != null ? plain(nightTemp) : '暂无') + '℃';
  const wind = forecastWind(entry.day && entry.day.wind) || forecastWind(entry.night && entry.night.wind);
  return label + '（' + (monthDay(entry.date) || '日期暂无') + '）：' + desc + '，' + range + (wind ? '，' + wind : '');
}

// 固定格式：实况 + 今日预报 + 未来三天，最后注明数据来源。
function formatWeatherAnswer(data, options = {}) {
  const real = (data && data.real) || {};
  const predict = (data && data.predict) || {};
  const air = (data && data.air) || {};
  const station = real.station || {};
  const city = validText(station.city) || DEFAULT_CITY;
  const queryStamp = shanghaiStamp(options.now || new Date());
  const realStamp = stamp(real.publish_time);
  const headerParts = [];
  if (queryStamp) headerParts.push('本次查询 ' + queryStamp);
  if (realStamp) headerParts.push('观测数据 ' + realStamp);
  const lines = [];
  lines.push('中央气象台' + city + '站实况' + (headerParts.length ? '（' + headerParts.join('，') + '）' : ''));
  lines.push('');
  lines.push('- 气温：' + tempText(real.weather && real.weather.temperature) + '（体感 ' + tempText(real.weather && real.weather.feelst) + '）');
  lines.push('- 风：' + (windText(real.wind) || '暂无'));
  lines.push('- 相对湿度：' + percentText(real.weather && real.weather.humidity));
  lines.push('- 降水量：' + rainText(real.weather && real.weather.rain));
  lines.push('- 空气质量：' + airText(air));
  const sunrise = clock(real.sunriseSunset && real.sunriseSunset.sunrise);
  const sunset = clock(real.sunriseSunset && real.sunriseSunset.sunset);
  if (sunrise || sunset) lines.push('- 日出 ' + (sunrise || '暂无') + ' / 日落 ' + (sunset || '暂无'));
  lines.push('');
  const predictStamp = stamp(predict.publish_time);
  const detail = predict.detail || [];
  lines.push('今日预报' + (predictStamp ? '（' + predictStamp + ' 发布）' : '') + '：' + todayForecast(detail[0]));
  [['明天', 1], ['后天', 2], ['大后天', 3]].forEach(([label, index]) => {
    if (detail[index]) lines.push(futureLine(label, detail[index]));
  });
  lines.push('');
  lines.push('数据来源：中央气象台（nmc.cn），每次提问实时获取；网页信息未经学校核实。');
  return lines.join('\n');
}

function weatherSource(data) {
  const station = (data && data.real && data.real.station) || {};
  const city = validText(station.city) || DEFAULT_CITY;
  const publish = String((data && data.real && data.real.publish_time) || '');
  const url = validText(station.url) ? NMC_BASE + station.url : NMC_BASE + '/publish/forecast/AJS/yangzhou.html';
  return {
    docId: 'weather:' + (validText(station.code) || 'unknown'),
    citation: 1,
    title: '中央气象台 · ' + city + '站',
    source: '中央气象台实时观测与预报（nmc.cn）',
    sourceType: 'weather',
    sourceUrl: url,
    date: publish.slice(0, 10),
    excerpt: '中央气象台' + city + '站实况与预报' + (publish ? '，数据时间 ' + publish : '')
  };
}

function weatherFailureText(city) {
  const name = validText(city) || DEFAULT_CITY;
  return '这次没取到中央气象台' + name + '站的实时数据。为避免把旧页面当成实时数据，这里不引用其他网页的天气数字。可以稍后再试，或直接打开中央气象台官网（nmc.cn）查看。';
}

module.exports = {
  weatherIntent,
  weatherFollowUpIntent,
  resolveWeatherStation,
  fetchWeather,
  formatWeatherAnswer,
  weatherSource,
  weatherFailureText,
  WEATHER_STATIONS,
  WEATHER_DEFAULTS,
  DEFAULT_CITY
};
