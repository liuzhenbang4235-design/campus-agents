'use strict';

// 联网搜索适配器：默认接入 DeepSeek Search，保留博查 Bocha 作为备选。
// 设计约束：不引入第三方依赖；不抓取网页全文；只把标题、链接和摘要交给模型。

const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/v1/tools/search';
const BOCHA_ENDPOINT = 'https://api.bochaai.com/v1/web-search';

const SEARCH_DEFAULTS = {
  enabled: false,
  provider: 'deepseek',
  mode: 'web_first',
  apiKey: '',
  endpoint: '',
  agents: ['affairs'],
  identities: ['admin', 'team', 'student'],
  timeoutMs: 8000,
  maxResults: 4,
  candidateResults: 8,
  officialDomains: ['nytdc.edu.cn', 'njupt.edu.cn'],
  officialWechatAccounts: ['南京邮电大学通达学院', '南邮通达学院', '南京邮电大学'],
  wechatDomains: ['mp.weixin.qq.com', 'weixin.qq.com'],
  campusPriority: true,
  campusQueryMode: 'tiered'
};

class SearchError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'SearchError';
    this.code = code || 'SEARCH_ERROR';
  }
}

const PROVIDERS = {
  deepseek: {
    name: 'DeepSeek 搜索',
    endpoint: DEEPSEEK_ENDPOINT,
    async search(config, query, options = {}) {
      const fetchImpl = options.fetchImpl || fetch;
      const response = await fetchImpl(config.endpoint || DEEPSEEK_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + config.apiKey
        },
        body: JSON.stringify({
          query: String(query).slice(0, 128),
          count: config.maxResults,
          need_content: false
        }),
        signal: AbortSignal.timeout(options.timeoutMs || config.timeoutMs)
      });
      if (!response.ok) {
        const code = response.status === 401 || response.status === 403 ? 'SEARCH_AUTH' : 'SEARCH_HTTP';
        throw new SearchError('联网搜索服务暂时不可用。', code);
      }
      let data;
      try {
        data = await response.json();
      } catch {
        throw new SearchError('联网搜索返回格式无法读取。', 'SEARCH_BAD_RESPONSE');
      }
      if (!Array.isArray(data?.results)) throw new SearchError('联网搜索返回格式无法读取。', 'SEARCH_BAD_RESPONSE');
      return data.results;
    }
  },
  bocha: {
    name: '博查',
    endpoint: BOCHA_ENDPOINT,
    async search(config, query, options = {}) {
      const fetchImpl = options.fetchImpl || fetch;
      const response = await fetchImpl(config.endpoint || BOCHA_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + config.apiKey
        },
        body: JSON.stringify({
          query,
          summary: true,
          count: config.maxResults,
          freshness: 'noLimit'
        }),
        signal: AbortSignal.timeout(options.timeoutMs || config.timeoutMs)
      });
      if (!response.ok) {
        const code = response.status === 401 || response.status === 403 ? 'SEARCH_AUTH' : 'SEARCH_HTTP';
        throw new SearchError('联网搜索服务暂时不可用。', code);
      }
      let data;
      try {
        data = await response.json();
      } catch {
        throw new SearchError('联网搜索返回格式无法读取。', 'SEARCH_BAD_RESPONSE');
      }
      const rows = [
        data?.data?.webPages?.value,
        data?.webPages?.value,
        data?.data?.results,
        data?.results
      ].find(Array.isArray);
      if (!rows) throw new SearchError('联网搜索返回格式无法读取。', 'SEARCH_BAD_RESPONSE');
      return rows;
    }
  }
};

function flag(value) {
  const text = String(value == null ? '' : value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(text)) return true;
  if (['0', 'false', 'no', 'off'].includes(text)) return false;
  return null;
}

function list(value, fallback) {
  if (value == null || value === '') return [...fallback];
  const items = Array.isArray(value) ? value : String(value).split(/[,，]/);
  return [...new Set(items.map(item => String(item).trim()).filter(Boolean))];
}

function integer(value, fallback, min, max) {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
}

function normalizeSearchConfig(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const maxResults = integer(source.maxResults, SEARCH_DEFAULTS.maxResults, 1, 10);
  return {
    enabled: source.enabled === true,
    provider: String(source.provider || SEARCH_DEFAULTS.provider).trim().toLowerCase(),
    mode: source.mode === 'local_first' ? 'local_first' : 'web_first',
    apiKey: typeof source.apiKey === 'string' ? source.apiKey.trim() : '',
    endpoint: typeof source.endpoint === 'string' ? source.endpoint.trim() : '',
    agents: list(source.agents, SEARCH_DEFAULTS.agents),
    identities: list(source.identities, SEARCH_DEFAULTS.identities),
    timeoutMs: integer(source.timeoutMs, SEARCH_DEFAULTS.timeoutMs, 1000, 30000),
    maxResults,
    candidateResults: Math.max(maxResults, integer(source.candidateResults, SEARCH_DEFAULTS.candidateResults, 1, 10)),
    officialDomains: list(source.officialDomains, SEARCH_DEFAULTS.officialDomains).map(domain => domain.toLowerCase()),
    officialWechatAccounts: list(source.officialWechatAccounts, SEARCH_DEFAULTS.officialWechatAccounts).map(name => name.trim()),
    wechatDomains: list(source.wechatDomains, SEARCH_DEFAULTS.wechatDomains).map(domain => domain.toLowerCase()),
    campusPriority: source.campusPriority !== false,
    campusQueryMode: source.campusQueryMode === 'single' ? 'single' : 'tiered'
  };
}

function applySearchEnv(raw, env = process.env) {
  const config = normalizeSearchConfig(raw);
  const source = env || {};
  const enabled = flag(source.CAMPUS_SEARCH_ENABLED);
  if (enabled !== null) config.enabled = enabled;
  if (String(source.CAMPUS_SEARCH_PROVIDER || '').trim()) config.provider = String(source.CAMPUS_SEARCH_PROVIDER).trim().toLowerCase();
  if (source.CAMPUS_SEARCH_MODE != null && source.CAMPUS_SEARCH_MODE !== '') config.mode = String(source.CAMPUS_SEARCH_MODE).trim().toLowerCase() === 'local_first' ? 'local_first' : 'web_first';
  if (String(source.CAMPUS_SEARCH_API_KEY || '').trim()) config.apiKey = String(source.CAMPUS_SEARCH_API_KEY).trim();
  if (String(source.CAMPUS_SEARCH_ENDPOINT || '').trim()) config.endpoint = String(source.CAMPUS_SEARCH_ENDPOINT).trim();
  if (source.CAMPUS_SEARCH_AGENTS != null && source.CAMPUS_SEARCH_AGENTS !== '') config.agents = list(source.CAMPUS_SEARCH_AGENTS, config.agents);
  if (source.CAMPUS_SEARCH_IDENTITIES != null && source.CAMPUS_SEARCH_IDENTITIES !== '') config.identities = list(source.CAMPUS_SEARCH_IDENTITIES, config.identities);
  if (source.CAMPUS_SEARCH_TIMEOUT_MS != null && source.CAMPUS_SEARCH_TIMEOUT_MS !== '') config.timeoutMs = integer(source.CAMPUS_SEARCH_TIMEOUT_MS, config.timeoutMs, 1000, 30000);
  if (source.CAMPUS_SEARCH_MAX_RESULTS != null && source.CAMPUS_SEARCH_MAX_RESULTS !== '') config.maxResults = integer(source.CAMPUS_SEARCH_MAX_RESULTS, config.maxResults, 1, 10);
  if (source.CAMPUS_SEARCH_CANDIDATE_RESULTS != null && source.CAMPUS_SEARCH_CANDIDATE_RESULTS !== '') config.candidateResults = Math.max(config.maxResults, integer(source.CAMPUS_SEARCH_CANDIDATE_RESULTS, config.candidateResults, 1, 10));
  if (source.CAMPUS_SEARCH_OFFICIAL_DOMAINS != null && source.CAMPUS_SEARCH_OFFICIAL_DOMAINS !== '') config.officialDomains = list(source.CAMPUS_SEARCH_OFFICIAL_DOMAINS, config.officialDomains).map(domain => domain.toLowerCase());
  if (source.CAMPUS_SEARCH_OFFICIAL_WECHAT_ACCOUNTS != null && source.CAMPUS_SEARCH_OFFICIAL_WECHAT_ACCOUNTS !== '') config.officialWechatAccounts = list(source.CAMPUS_SEARCH_OFFICIAL_WECHAT_ACCOUNTS, config.officialWechatAccounts);
  if (source.CAMPUS_SEARCH_WECHAT_DOMAINS != null && source.CAMPUS_SEARCH_WECHAT_DOMAINS !== '') config.wechatDomains = list(source.CAMPUS_SEARCH_WECHAT_DOMAINS, config.wechatDomains).map(domain => domain.toLowerCase());
  const campusPriority = flag(source.CAMPUS_SEARCH_CAMPUS_PRIORITY);
  if (campusPriority !== null) config.campusPriority = campusPriority;
  if (source.CAMPUS_SEARCH_CAMPUS_MODE != null && source.CAMPUS_SEARCH_CAMPUS_MODE !== '') config.campusQueryMode = String(source.CAMPUS_SEARCH_CAMPUS_MODE).trim().toLowerCase() === 'single' ? 'single' : 'tiered';
  return config;
}

function clean(value, max) {
  return String(value == null ? '' : value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function safeUrl(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text || text.length > 2048) return null;
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

// 发送给搜索服务的查询做最小化脱敏：不传身份、学号、电话、邮箱和身份证号。
function redactPII(text) {
  return String(text == null ? '' : text)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[邮箱]')
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '[手机号]')
    .replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, '[身份证号]')
    .replace(/(?<!\d)\d{8}(?!\d)/g, '[学号]')
    .replace(/\s+/g, ' ')
    .trim();
}

const CAMPUS_INTENT = /(学校|校园|学院|校区|南京邮电大学|南邮|通达|学生|学号|教务|选课|课程|考试|成绩|学费|宿舍|食堂|图书馆|辅导员|老师|办事|证件|一卡通|补办|报销|毕业|论文|招生|报到|校历|校车|快递|打印|教室|实验室|社团|奖学金|助学|实习|就业)/;

function campusTopicIntent(question, agentId = 'affairs') {
  if (agentId !== 'affairs') return false;
  const text = redactPII(question);
  return Boolean(text) && CAMPUS_INTENT.test(text);
}

// 办事方法/表达方式 + 请假、沟通类主题，命中后走“完整攻略”回答，而不是只复述制度条款。
const ADVICE_METHOD = /(怎么|如何|怎样|咋办|流程|步骤|攻略|话术|模板|技巧|经验|注意事项|怎么写|怎么开口|怎么说)/;
const ADVICE_TOPIC = /(请假|销假|续假|请假条|沟通|开口|和(辅导员|老师|导师).{0,6}(说|聊|沟通)|申请理由|理由怎么写)/;

function adviceIntent(question, agentId = 'affairs') {
  if (agentId !== 'affairs') return false;
  const text = redactPII(question);
  return Boolean(text) && ADVICE_METHOD.test(text) && ADVICE_TOPIC.test(text);
}

function buildQuery(question, agentId) {
  const text = redactPII(question).slice(0, 200);
  if (!text) return '';
  if (agentId === 'affairs' && CAMPUS_INTENT.test(text) && !/南京邮电大学|通达学院/.test(text)) {
    return '南京邮电大学通达学院 ' + text;
  }
  return text;
}

function compactQuery(text, max = 128) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, max);
}

function buildSearchQueries(question, config, agentId = 'affairs') {
  const current = normalizeSearchConfig(config);
  const base = compactQuery(buildQuery(question, agentId), 200);
  if (!campusTopicIntent(question, agentId) || current.campusPriority === false || current.campusQueryMode === 'single') {
    return [{ tier: 3, query: base }];
  }
  const core = compactQuery(redactPII(question), 110);
  const campus = '南京邮电大学通达学院';
  const plans = [];
  const officialDomain = current.officialDomains[0];
  if (officialDomain) plans.push({ tier: 1, query: compactQuery('site:' + officialDomain + ' ' + campus + ' ' + core) });
  const wechatDomain = current.wechatDomains[0];
  if (wechatDomain) plans.push({ tier: 2, query: compactQuery('site:' + wechatDomain + ' ' + campus + ' ' + core) });
  plans.push({ tier: 3, query: base });
  return plans;
}

function domainMatches(host, domain) {
  const name = String(host || '').toLowerCase();
  const wanted = String(domain || '').toLowerCase();
  return Boolean(name && wanted) && (name === wanted || name.endsWith('.' + wanted));
}

function officialDomainRank(item, config) {
  let best = -1;
  (config.officialDomains || []).forEach((domain, index) => {
    if (best < 0 && domainMatches(item && item.domain, domain)) best = index;
  });
  return best;
}

function normalizeAccountName(value) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, '')
    .replace(/[（(]?微信公众号[）)]?/g, '')
    .replace(/公众号/g, '')
    .replace(/认证/g, '')
    .trim()
    .toLowerCase();
}

function officialAccountRank(item, config) {
  let best = -1;
  const site = normalizeAccountName(item && item.siteName);
  const title = normalizeAccountName(item && item.title);
  (config.officialWechatAccounts || []).forEach((account, index) => {
    if (best >= 0) return;
    const wanted = normalizeAccountName(account);
    if (!wanted) return;
    if (site === wanted || site.includes(wanted) || title.startsWith(wanted)) best = index;
  });
  return best;
}

function isWechatDomain(host, config) {
  return (config.wechatDomains || []).some(domain => domainMatches(host, domain));
}

// 官网按 officialDomains 顺序排；公众号按账号白名单细分，未识别账号仍算公众号层。
function classifySource(item, config) {
  const domainRank = officialDomainRank(item, config);
  if (domainRank >= 0) return { sourceTier: 'official', sourceLabel: '学校官网', sourceAccount: '', priorityRank: domainRank };
  if (isWechatDomain(item && item.domain, config)) {
    const accountRank = officialAccountRank(item, config);
    if (accountRank >= 0) {
      return {
        sourceTier: 'wechat',
        sourceLabel: '学校官方微信公众号',
        sourceAccount: config.officialWechatAccounts[accountRank] || '',
        priorityRank: 1000 + accountRank
      };
    }
    return { sourceTier: 'wechat', sourceLabel: '微信公众号（未核验账号）', sourceAccount: '', priorityRank: 1000 };
  }
  return { sourceTier: 'other', sourceLabel: '其他网站', sourceAccount: '', priorityRank: 2000 };
}

function normalizeResults(rows, config, limit) {
  const max = Math.max(1, Math.min(10, Number(limit) || config.maxResults || 4));
  const seen = new Set();
  const output = [];
  for (const row of rows || []) {
    if (!row || typeof row !== 'object') continue;
    const url = safeUrl(row.url || row.link || row.href);
    if (!url) continue;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    const title = clean(row.name || row.title || row.headline || '', 120);
    if (!title) continue;
    const item = {
      title,
      sourceUrl: url.href,
      snippet: clean(row.summary || row.snippet || row.description || row.content || '', 300),
      siteName: clean(row.site_name || row.siteName || row.source || url.hostname, 80),
      domain: url.hostname,
      publishedAt: clean(row.date || row.datePublished || row.publishedAt || row.dateLastCrawled || '', 40)
    };
    const { priorityRank, ...meta } = classifySource(item, config);
    output.push({ ...item, ...meta });
    if (output.length >= max) break;
  }
  return output;
}

function rankResults(rows, config, limit) {
  const current = normalizeSearchConfig(config);
  const seen = new Set();
  const ranked = [];
  for (const row of rows || []) {
    if (!row || typeof row !== 'object') continue;
    const key = row.sourceUrl || row.url || '';
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    const { priorityRank, ...meta } = classifySource(row, current);
    ranked.push({ item: { ...row, ...meta }, rank: priorityRank });
  }
  ranked.sort((a, b) => a.rank - b.rank);
  return ranked.slice(0, Math.max(1, Number(limit) || current.maxResults)).map(entry => entry.item);
}

async function search(config, query, options = {}) {
  const current = normalizeSearchConfig(config);
  if (!current.enabled) throw new SearchError('联网搜索未开启。', 'SEARCH_DISABLED');
  if (!current.apiKey) throw new SearchError('联网搜索未配置 API Key。', 'SEARCH_NO_KEY');
  const provider = PROVIDERS[current.provider];
  if (!provider) throw new SearchError('联网搜索供应商不受支持。', 'SEARCH_UNSUPPORTED');
  const text = String(query == null ? '' : query).trim().slice(0, 200);
  if (!text) throw new SearchError('搜索词为空。', 'SEARCH_EMPTY_QUERY');
  let rows;
  try {
    rows = await provider.search(current, text, {
      fetchImpl: options.fetchImpl || fetch,
      timeoutMs: options.timeoutMs || current.timeoutMs
    });
  } catch (error) {
    if (error instanceof SearchError) throw error;
    if (error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      throw new SearchError('联网搜索超时。', 'SEARCH_TIMEOUT');
    }
    throw new SearchError('联网搜索暂时不可用。', 'SEARCH_ERROR');
  }
  const results = normalizeResults(rows, current);
  if (!results.length) throw new SearchError('没有找到相关网页。', 'SEARCH_EMPTY');
  return {
    provider: current.provider,
    providerName: provider.name,
    query: text,
    retrievedAt: new Date().toISOString(),
    results
  };
}

async function searchCampus(config, question, options = {}) {
  const current = normalizeSearchConfig(config);
  const plans = buildSearchQueries(question, current, options.agentId || 'affairs');
  const singleCampus = plans.length === 1 && current.campusQueryMode === 'single';
  const perQuery = singleCampus ? current.candidateResults : current.maxResults;
  const outcomes = await Promise.all(plans.map(async plan => {
    try {
      const found = await search({ ...current, maxResults: perQuery }, plan.query, options);
      return { plan, found };
    } catch (error) {
      return { plan, error };
    }
  }));
  const successes = outcomes.filter(outcome => outcome.found);
  const errors = outcomes.filter(outcome => outcome.error).map(outcome => outcome.error);
  if (!successes.length) {
    const fatal = errors.find(error => error && error.code && error.code !== 'SEARCH_EMPTY');
    throw fatal || errors[0] || new SearchError('没有找到相关网页。', 'SEARCH_EMPTY');
  }
  const results = rankResults(successes.flatMap(outcome => outcome.found.results), current, current.maxResults);
  if (!results.length) throw new SearchError('没有找到相关网页。', 'SEARCH_EMPTY');
  return {
    provider: current.provider,
    providerName: PROVIDERS[current.provider]?.name || current.provider,
    query: plans.map(plan => plan.query).join(' | ').slice(0, 300),
    queries: plans.map(plan => plan.query),
    retrievedAt: successes[0].found.retrievedAt,
    results,
    failures: errors.map(error => error.code || 'SEARCH_ERROR')
  };
}

function searchStatus(config, usedToday = 0) {
  const current = normalizeSearchConfig(config);
  return {
    enabled: current.enabled === true,
    ready: current.enabled === true && Boolean(current.apiKey) && Boolean(PROVIDERS[current.provider]),
    provider: current.provider,
    providerName: PROVIDERS[current.provider]?.name || current.provider,
    mode: current.mode,
    agents: [...current.agents],
    identities: [...current.identities],
    campusPriority: current.campusPriority === true,
    campusQueryMode: current.campusQueryMode,
    usedToday: Number(usedToday) || 0,
    hasKey: Boolean(current.apiKey)
  };
}

module.exports = {
  search,
  searchCampus,
  searchStatus,
  normalizeSearchConfig,
  applySearchEnv,
  redactPII,
  buildQuery,
  buildSearchQueries,
  campusTopicIntent,
  adviceIntent,
  classifySource,
  rankResults,
  normalizeResults,
  SearchError,
  PROVIDERS,
  SEARCH_DEFAULTS
};
