'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createApp } = require('../lib/backend.cjs');
const { rewriteQuestion } = require('../lib/provider.cjs');

async function setup(t, fetchImpl) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-agent-context-'));
  const app = createApp({ dataDir: path.join(dir, 'data'), configFile: path.join(dir, 'config.json'), fetchImpl });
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

const modelResponse = (answer = '示例学生证补办需要照片和申请表。[1]', citations = [1]) =>
  new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ answer, citations }) } }], usage: { total_tokens: 80 } }), { status: 200 });

const rewriteResponse = question =>
  new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ question }) } }], usage: { total_tokens: 20 } }), { status: 200 });

async function enable(request) {
  await request('session', { profile: 'admin' });
  const r = await request('config', { model: 'ep-test-only', apiKey: 'test-key-not-real', enabled: true, consent: true });
  assert.equal(r.status, 200);
}

const userOf = body => JSON.parse(body.messages[1].content);

// 改写请求和回答请求都会带 history，用系统提示区分两者。
const isRewrite = body => /追问改写器/.test(body.messages[0].content);
// 没有资料时引用必须为空，否则会被引用校验拦下并触发一次重试。
const answerFor = body => {
  const { sources } = userOf(body);
  return sources.length ? modelResponse() : modelResponse('没有找到相关资料。', []);
};

test('rewriteQuestion sends history as data and normalizes the rewritten question', async () => {
  let sent;
  const result = await rewriteQuestion(
    { provider: 'doubao', model: 'ep-test-only', apiKey: 'test-key-not-real' },
    { name: '校园办事助手' },
    '那周末呢？',
    [{ role: 'user', text: '图书馆几点开门？' }, { role: 'assistant', text: '工作日 8:00—22:00。' }],
    async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return rewriteResponse(' 图书馆周末 [1] 几点开门？ '); }
  );
  assert.equal(result.question, '图书馆周末 几点开门？');
  assert.equal(result.usage.total_tokens, 20);
  assert.equal(sent.body.messages.length, 2);
  assert.match(sent.body.messages[0].content, /追问改写器/);
  assert.equal(sent.body.max_tokens, 1024);
  assert.equal(sent.body.temperature, 0);
  assert.deepEqual(sent.body.thinking, { type: 'disabled' });
  const user = userOf(sent.body);
  assert.equal(user.question, '那周末呢？');
  assert.equal(user.history.length, 2);
  assert.equal(user.sources, undefined);
});

test('rewriteQuestion treats an unchanged question as no rewrite and rejects bad output', async () => {
  const unchanged = await rewriteQuestion(
    { provider: 'deepseek', model: 'test', apiKey: 'test-key-not-real' },
    { name: '校园办事助手' },
    '那周末呢？',
    [{ role: 'user', text: '图书馆几点开门？' }],
    async () => rewriteResponse('那周末呢？')
  );
  assert.equal(unchanged.question, '');
  await assert.rejects(
    () => rewriteQuestion(
      { provider: 'deepseek', model: 'test', apiKey: 'test-key-not-real' },
      { name: '校园办事助手' },
      '那周末呢？',
      [],
      async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'not json' } }] }), { status: 200 })
    ),
    error => error.code === 'REWRITE_FORMAT'
  );
  await assert.rejects(
    () => rewriteQuestion(
      { provider: 'deepseek', model: 'test', apiKey: 'test-key-not-real' },
      { name: '校园办事助手' },
      '那周末呢？',
      [],
      async () => new Response('secret upstream test-key-not-real', { status: 401 })
    ),
    error => error.code === 'REWRITE_HTTP_401' && !error.message.includes('test-key-not-real')
  );
});

test('first turn never calls rewrite and keeps the two-message model request', async t => {
  const calls = [];
  const { request } = await setup(t, async (_url, init) => { calls.push(JSON.parse(init.body)); return modelResponse(); });
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  assert.equal(first.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].messages.length, 2);
  const user = userOf(calls[0]);
  assert.equal(user.question, '学生证补办需要什么材料？');
  assert.equal('standaloneQuestion' in user, false);
  assert.equal('history' in user, false);
  assert.equal(first.ai.rewriteUsedToday, 0);
});

test('a follow-up rewrites the query and keeps the original question for the final answer', async t => {
  const calls = [];
  const { request } = await setup(t, async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (isRewrite(body)) return rewriteResponse('学生证补办需要照片吗？');
    return modelResponse();
  });
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  assert.equal(first.status, 200);
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  assert.equal(calls.length, 3);
  const rewriteUser = userOf(calls[1]);
  assert.deepEqual(rewriteUser.history.map(x => x.role), ['user', 'assistant']);
  assert.equal(rewriteUser.history[0].text, '学生证补办需要什么材料？');
  assert.equal(rewriteUser.history[1].text.includes('[1]'), false);
  assert.equal(rewriteUser.sources, undefined);
  const answerUser = userOf(calls[2]);
  assert.equal(answerUser.question, '那照片呢？');
  assert.equal(answerUser.standaloneQuestion, '学生证补办需要照片吗？');
  assert.deepEqual(answerUser.history.map(x => x.role), ['user', 'assistant']);
  assert.match(calls[2].messages[0].content, /history/);
  assert.ok(answerUser.sources.length > 0);
  assert.match(calls[2].messages[0].content, /standaloneQuestion/);
  assert.equal(second.ai.rewriteUsedToday, 1);
  assert.equal(second.ai.usedToday, 2);
  assert.equal(second.conversation.messageCount, 4);
});

test('rewrite history keeps only the last two rounds and caps long messages', async t => {
  const calls = [];
  const longAnswer = 'https://example.com/private ' + '长'.repeat(2000) + '。[1]';
  const { request } = await setup(t, async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (isRewrite(body)) return rewriteResponse('学生证补办需要照片吗？');
    return calls.length === 1 ? modelResponse(longAnswer, [1]) : modelResponse();
  });
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  const firstRewrite = userOf(calls[1]);
  assert.equal(firstRewrite.history.length, 2);
  assert.ok(firstRewrite.history[1].text.length <= 301);
  assert.equal(firstRewrite.history[1].text.includes('http'), false);
  assert.ok(firstRewrite.history.reduce((sum, x) => sum + x.text.length, 0) <= 1200);
  const third = await request('chat', { agentId: 'affairs', question: '那要带什么？', conversationId: second.conversationId, cloudConsent: true });
  assert.equal(third.status, 200);
  const secondRewrite = userOf(calls[3]);
  assert.equal(secondRewrite.history.length, 4);
  assert.ok(secondRewrite.history.reduce((sum, x) => sum + x.text.length, 0) <= 1200);
});

test('rewrite failure falls back to the original question', async t => {
  const calls = [];
  const { request } = await setup(t, async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (isRewrite(body)) throw new Error('network down');
    return answerFor(body);
  });
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(second.status, 200);
  assert.equal(calls.length, 3);
  const answerUser = userOf(calls[2]);
  assert.equal(answerUser.question, '那照片呢？');
  assert.equal('standaloneQuestion' in answerUser, false);
  assert.equal(second.ai.rewriteUsedToday, 0);
});

test('local place hits, greetings and identity answers do not trigger rewrite', async t => {
  const calls = [];
  const { request } = await setup(t, async (_url, init) => { const body = JSON.parse(init.body); calls.push(body); return answerFor(body); });
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const place = await request('chat', { agentId: 'affairs', question: '第一食堂在哪里？', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(place.status, 200);
  assert.equal(place.message.mode, 'map');
  assert.equal(calls.length, 1);
  const greeting = await request('chat', { agentId: 'affairs', question: '你好', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(greeting.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls.some(isRewrite), false);
  const identity = await request('chat', { agentId: 'affairs', question: '你是谁', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(identity.status, 200);
  assert.equal(identity.message.mode, 'local');
  assert.equal(calls.length, 2);
  const clock = await request('chat', { agentId: 'affairs', question: '现在几点了', conversationId: first.conversationId, cloudConsent: true });
  assert.equal(clock.status, 200);
  assert.equal(calls.length, 3);
  assert.equal(calls.some(isRewrite), false);
});

test('history is not sent when cloud consent is missing', async t => {
  const calls = [];
  const { request } = await setup(t, async (_url, init) => { calls.push(JSON.parse(init.body)); return modelResponse(); });
  await enable(request);
  const first = await request('chat', { agentId: 'affairs', question: '学生证补办需要什么材料？', cloudConsent: true });
  const second = await request('chat', { agentId: 'affairs', question: '那照片呢？', conversationId: first.conversationId });
  assert.equal(second.status, 400);
  assert.match(second.error, /云端模型/);
  assert.equal(calls.length, 1);
});
