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
  officialDomains: ['nytdc.edu.cn', 'njupt.edu.cn']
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
  return {
    enabled: source.enabled === true,
    provider: String(source.provider || SEARCH_DEFAULTS.provider).trim().toLowerCase(),
    mode: source.mode === 'local_first' ? 'local_first' : 'web_first',
    apiKey: typeof source.apiKey === 'string' ? source.apiKey.trim() : '',
    endpoint: typeof source.endpoint === 'string' ? source.endpoint.trim() : '',
    agents: list(source.agents, SEARCH_DEFAULTS.agents),
    identities: list(source.identities, SEARCH_DEFAULTS.identities),
    timeoutMs: integer(source.timeoutMs, SEARCH_DEFAULTS.timeoutMs, 1000, 30000),
    maxResults: integer(source.maxResults, SEARCH_DEFAULTS.maxResults, 1, 10),
    officialDomains: list(source.officialDomains, SEARCH_DEFAULTS.officialDomains).map(domain => domain.toLowerCase())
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
  if (source.CAMPUS_SEARCH_OFFICIAL_DOMAINS != null && source.CAMPUS_SEARCH_OFFICIAL_DOMAINS !== '') config.officialDomains = list(source.CAMPUS_SEARCH_OFFICIAL_DOMAINS, config.officialDomains).map(domain => domain.toLowerCase());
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

const CAMPUS_INTENT = /(学校|校园|学院|校区|学生|学号|教务|选课|课程|考试|成绩|学费|宿舍|食堂|图书馆|辅导员|老师|办事|证件|一卡通|补办|报销|毕业|论文|招生|报到|校历|校车|快递|打印|教室|实验室|社团|奖学金|助学|实习|就业)/;

function buildQuery(question, agentId) {
  const text = redactPII(question).slice(0, 200);
  if (!text) return '';
  if (agentId === 'affairs' && CAMPUS_INTENT.test(text) && !/南京邮电大学|通达学院/.test(text)) {
    return '南京邮电大学通达学院 ' + text;
  }
  return text;
}

function normalizeResults(rows, config) {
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
    output.push({
      title,
      sourceUrl: url.href,
      snippet: clean(row.summary || row.snippet || row.description || row.content || '', 300),
      siteName: clean(row.site_name || row.siteName || row.source || url.hostname, 80),
      domain: url.hostname,
      publishedAt: clean(row.date || row.datePublished || row.publishedAt || row.dateLastCrawled || '', 40)
    });
    if (output.length >= config.maxResults) break;
  }
  return output;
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
    usedToday: Number(usedToday) || 0,
    hasKey: Boolean(current.apiKey)
  };
}

module.exports = {
  search,
  searchStatus,
  normalizeSearchConfig,
  applySearchEnv,
  redactPII,
  buildQuery,
  normalizeResults,
  SearchError,
  PROVIDERS,
  SEARCH_DEFAULTS
};
