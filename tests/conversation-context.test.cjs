'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createApp } = require('../lib/backend.cjs');
const { generate } = require('../lib/provider.cjs');

async function setup(t, fetchImpl, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-agent-context-'));
  const app = createApp({ dataDir: path.join(dir, 'data'), configFile: path.join(dir, 'config.json'), fetchImpl, ...extra });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  let cookie = '';
  t.after(async () => {
    app.server.closeAllConnections();
    await new Promise(r => app.server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  async function request(route, body) {
    const res = await fetch(base + '/api/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'Content-Type': 'application/json', 'X-Campus-Client': '1' } : {}), Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, ...await res.json() };
  }
  return { request, app, dir };
}

const envelope = (content, finish = 'stop') =>
  new Response(JSON.stringify({ choices: [{ finish_reason: finish, message: { content } }], usage: { total_tokens: 80 } }), { status: 200 });
const modelResponse = (answer = '示例学生证补办需要照片和申请表。[1]', citations = [1]) => envelope(JSON.stringify({ answer, citations }));
const badResponse = () => envelope('not json');
const rewriteResponse = question => envelope(JSON.stringify({ question }));

async function enable(request, extra = {}) {
  await request('session', { profile: 'admin' });
  const r = await request('config', { model: 'ep-test-only', apiKey: 'test-key-not-real', enabled: true, consent: true, ...extra });
  assert.equal(r.status, 200);
}

const webSearchConfig = { enabled: true, provider: 'bocha', apiKey: 'search-test-key', agents: ['affairs'], identities: ['admin', 'team'], timeoutMs: 8000, maxResults: 4, campusQueryMode: 'single', officialDomains: ['nytdc.edu.cn'] };
const searchResponse = rows => new Response(JSON.stringify({ code: 200, data: { webPages: { value: rows } } }), { status: 200 });
const weatherSearch = { search: webSearchConfig, searchFetchImpl: async () => searchResponse([{ name: '扬州天气', url: 'https://www.example.com/weather', summary: '晴，20—28℃' }]) };

// 改写请求和回答请求都会带 history，用系统提示区分两者。
const isRewrite = body => /追问改写器/.test(body.messages[0].content);
const userOf = body => JSON.parse(body.messages[1].content);
// 记录每次模型请求：改写请求原样返回问题（视为没有改写），回答请求交给 answer(body, 第几次回答)。
function recorder(calls, answer) {
  let answers = 0;
  return async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (isRewrite(body)) return rewriteResponse(userOf(body).question);
    answers += 1;
    return answer(body, answers);
  };
}
// 没有资料时引用必须为空、正文不能带编号，否则会被引用校验拦下。
const say = (body, text) => userOf(body).sources.length ? modelResponse(text, [1]) : modelResponse(text.replace(/\[\d+\]/g, ''), []);
const ok = body => say(body, '示例学生证补办需要照片和申请表。[1]');

test('H1 the first turn keeps the two-message request and carries no history', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, ok));
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  assert.equal(first.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].messages.length, 2);
  assert.equal('history' in userOf(calls[0]), false);
  assert.doesNotMatch(calls[0].messages[0].content, /user 字段里有 history/);
});

test('H2 a follow-up sends the recent conversation inside the user payload', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, ok));
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  const answers = calls.filter(body => !isRewrite(body));
  assert.equal(answers.length, 2);
  assert.equal(answers[1].messages.length, 2);
  assert.deepEqual(userOf(answers[1]).history.map(x => x.role), ['user', 'assistant']);
  assert.equal(userOf(answers[1]).history[0].text, '学生证补办需要什么材料？');
  assert.match(answers[1].messages[0].content, /user 字段里有 history/);
});

test('H3 history keeps only role and text, without citation markers or URLs', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, (body, n) => n === 1 ? say(body, '准备照片和申请表。[1] https://example.com/private') : ok(body)));
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  const entry = userOf(calls.filter(body => !isRewrite(body))[1]).history[1];
  assert.deepEqual(Object.keys(entry).sort(), ['role', 'text']);
  assert.equal(entry.text, '准备照片和申请表。');
});

test('H4 a previous fallback list is replaced by a short placeholder in history', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, (_body, n) => n <= 2 ? badResponse() : modelResponse()));
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  assert.equal(first.message.mode, 'format_fallback');
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  const history = userOf(calls.filter(body => !isRewrite(body))[2]).history;
  assert.equal(history[1].role, 'assistant');
  assert.equal(history[1].text, '（上一轮没能整理成正式回答，只列出了检索到的资料摘要。）');
});

test('H5a answer history keeps at most the last 10 rounds', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, (body, n) => say(body, '第' + n + '轮回答')));
  await enable(request);
  let conversationId;
  for (let round = 1; round <= 12; round++) {
    const r = await request('chat', { agentId: 'affairs', question: '第' + round + '轮的问题', conversationId, cloudConsent: true });
    assert.equal(r.status, 200);
    conversationId = r.conversationId;
  }
  // 第 12 轮回答发出时，会话里已有 11 轮（22 条），只带其中最近的 20 条。
  const history = userOf(calls.filter(body => !isRewrite(body))[11]).history;
  assert.equal(history.length, 20);
  assert.equal(history[0].text, '第2轮的问题');
  assert.equal(history.at(-1).text, '第11轮回答');
});

test('H5b long history is capped at 8000 characters and the newest turn stays intact', async t => {
  const calls = [];
  const long = '长'.repeat(2000);
  const { request } = await setup(t, recorder(calls, (body, n) => say(body, '第' + n + '轮回答' + long)));
  await enable(request);
  let conversationId;
  for (let round = 1; round <= 12; round++) {
    const r = await request('chat', { agentId: 'affairs', question: '第' + round + '轮的问题', conversationId, cloudConsent: true });
    assert.equal(r.status, 200);
    conversationId = r.conversationId;
  }
  const history = userOf(calls.filter(body => !isRewrite(body))[11]).history;
  assert.ok(history.length <= 20);
  assert.ok(history.reduce((sum, x) => sum + x.text.length, 0) <= 8000);
  assert.equal(history[0].role, 'user');
  assert.equal(history.at(-1).role, 'assistant');
  assert.equal(history.at(-1).text.length, 1501);
  assert.equal(history.at(-1).text.startsWith('第11轮回答'), true);
});

test('H6 an out-of-range citation in a follow-up answer is never shown', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, (body, n) => n === 2 ? modelResponse('编造的内容[9]', [9]) : ok(body)));
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  assert.notEqual(second.message.mode, 'format_fallback');
  assert.doesNotMatch(second.message.text, /\[9\]/);
  assert.equal(calls.filter(body => !isRewrite(body)).length, 3);
});

test('H7 a malformed first output is retried once before any fallback', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, (_body, n) => n === 1 ? badResponse() : modelResponse('先看网页信息。[1]', [1])), weatherSearch);
  await enable(request);
  const r = await request('chat', { agentId: 'affairs', question: '扬州今天有什么新闻', cloudConsent: true, webConsent: true });
  assert.equal(r.status, 200);
  assert.equal(r.message.mode, 'web');
  assert.doesNotMatch(r.message.text, /这是联网搜索到的内容/);
  assert.equal(calls.length, 2);
  assert.equal(r.ai.usedToday, 1);
});

test('H8 the fallback list is used only when the retry fails as well', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, () => badResponse()), weatherSearch);
  await enable(request);
  const r = await request('chat', { agentId: 'affairs', question: '扬州今天有什么新闻', cloudConsent: true, webConsent: true });
  assert.equal(r.status, 200);
  assert.equal(r.message.mode, 'web_retrieval');
  assert.match(r.message.text, /^这是联网搜索到的内容：/);
  assert.equal(calls.length, 2);
  assert.equal(r.ai.usedToday, 1);
});

test('H9 network and authorization errors are not retried', async t => {
  const cases = [
    [async () => { throw new Error('network down'); }, 'MODEL_NETWORK'],
    [async () => new Response('secret test-key-not-real', { status: 401 }), 'MODEL_HTTP_401']
  ];
  for (const [impl, code] of cases) {
    let calls = 0;
    const { request } = await setup(t, async () => { calls += 1; return impl(); });
    await enable(request);
    const r = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
    assert.equal(r.status, 502);
    assert.equal(r.code, code);
    assert.equal(calls, 1);
  }
});

test('H10 deepseek disables thinking; rewrite budget is 1024 and answer budget is 3000', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, ok));
  await enable(request, { provider: 'deepseek', model: 'deepseek-chat' });
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  const rewrites = calls.filter(isRewrite), answers = calls.filter(body => !isRewrite(body));
  assert.equal(rewrites.length, 1);
  assert.deepEqual(rewrites[0].thinking, { type: 'disabled' });
  assert.equal(rewrites[0].max_tokens, 1024);
  assert.equal(answers.length, 2);
  for (const body of answers) {
    assert.deepEqual(body.thinking, { type: 'disabled' });
    assert.equal(body.max_tokens, 3000);
  }
});

test('H13 history is not sent without cloud consent', async t => {
  const calls = [];
  const { request } = await setup(t, recorder(calls, ok));
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId });
  assert.equal(second.status, 400);
  assert.match(second.error, /云端模型/);
  assert.equal(calls.length, 1);
});

test('H14 life and study assistants also receive bounded conversation history', async t => {
  for (const [agentId, question] of [['life', '图书馆开放时间'], ['study', '怎么复习']]) {
    const calls = [];
    const { request } = await setup(t, recorder(calls, ok));
    await enable(request);
    const first = await request('chat', { agentId, question, cloudConsent: true });
    const second = await request('chat', { agentId, question, conversationId: first.conversationId, cloudConsent: true });
    assert.equal(second.status, 200);
    const answers = calls.filter(call => !isRewrite(call));
    assert.equal(answers.length, 2);
    assert.ok(Array.isArray(userOf(answers[1]).history) && userOf(answers[1]).history.length > 0);
    assert.match(answers[1].messages[0].content, /user 字段里有 history/);
  }
});

const oneSource = [{ citation: 1, docId: 'd', title: '资料', excerpt: '内容', sourceType: 'knowledge' }];
const agent = { name: '通达AI', rules: '' }, config = { provider: 'doubao', model: 'test', apiKey: 'test' };

test('H15 a response without an answer field is a format error, not a citation error', async () => {
  // 实测的异常返回：开头是空格，接着是正文中间部分，末尾只剩 citations。
  const content = '      \n\n   [1]。\n2. 挑一个方向。\n\n{"citations":[1,2]}';
  await assert.rejects(
    () => generate(config, agent, '问题', oneSource, async () => envelope(content)),
    error => error.code === 'MODEL_FORMAT'
  );
});

test('H18 a missing citations field falls back to the inline markers, which are still validated', async () => {
  const missing = JSON.stringify({ answer: '准备照片和申请表。[1]' });
  const accepted = await generate(config, agent, '问题', oneSource, async () => envelope(missing));
  assert.equal(accepted.mode, 'ai');
  assert.equal(accepted.sources.length, 1);
  await assert.rejects(
    () => generate(config, agent, '问题', oneSource, async () => envelope(JSON.stringify({ answer: '编造的内容。[9]' }))),
    error => error.code === 'MODEL_CITATIONS'
  );
});

test('H16 a truncated response is a format error', async () => {
  await assert.rejects(
    () => generate(config, agent, '问题', oneSource, async () => envelope('', 'length')),
    error => error.code === 'MODEL_FORMAT'
  );
});
