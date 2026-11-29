import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { estimateTextTokens, estimateMessagesTokens, requestBudget, contextOverflow } from '../core/context-budget.mjs';
import { shouldCompact, prepareModelContext } from '../core/compact.mjs';
import { Session } from '../core/session.mjs';
import { buildRequest, requestContextBudget, chat, completeOnce, usageNumbers } from '../core/llm.mjs';

const provider = { protocol: 'openai-chat', baseUrl: 'http://localhost' };
const model = { model: 'fixture', contextWindow: 16000 };

test('中文、对象工具结果、参数与图片采用共享保守估算', () => {
  assert.ok(estimateTextTokens('汉'.repeat(1000)) >= 1000);
  const messages = [{ role: 'tool', content: { text: '汉'.repeat(1000) } }];
  assert.ok(estimateMessagesTokens(messages) >= 1000);
  assert.equal(shouldCompact({ messages: () => messages }, { contextWindow: 2000 }).need, true);
  assert.ok(estimateMessagesTokens([{ role: 'assistant', toolCalls: [{ args: { text: '汉'.repeat(1000) } }] }]) > 1000);
});

test('完整请求预算覆盖三种协议的系统、工具、运行时与输出预留', () => {
  for (const protocol of ['openai-chat', 'openai-responses', 'anthropic']) {
    const selection = { provider: { ...provider, protocol }, model };
    const base = requestContextBudget({ modelSelection: selection, messages: [], maxOutputTokens: 2048 });
    const full = requestContextBudget({ modelSelection: selection, messages: [], system: '规'.repeat(2000),
      tools: [{ name: 'fixture', description: '工'.repeat(2000), parameters: { type: 'object' } }], runtimeContext: '态'.repeat(2000), maxOutputTokens: 2048 });
    assert.equal(base.fits, true);
    assert.equal(full.fits, false);
    assert.ok(full.inputTokens > base.inputTokens + 12000);
    const body = buildRequest(selection.provider, model, [], '', [], true, 12000).body;
    assert.equal(requestBudget(body, { contextWindow: 16000 }).outputTokens, 12000);
    assert.equal(requestBudget({ messages: [{ role: 'user', content: 'a'.repeat(15000) }], max_tokens: 12000 }, { contextWindow: 16000 }).fits, false);
  }
});

test('无法容纳的最新消息组不能绕过窗口，原始历史保持', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-budget-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const session = Session.create('budget', { directory: path.join(root, 'sessions') });
  const content = '汉'.repeat(10000);
  session.append({ type: 'message', role: 'user', content });
  const original = fs.readFileSync(session.file, 'utf8');
  assert.throws(() => session.messages({ contextWindow: 8000 }), { code: 'CONTEXT_COMPACTION_FAILED' });
  assert.equal(session.messages()[0].content, content);
  assert.equal(fs.readFileSync(session.file, 'utf8'), original);
});

test('供应商上下文超限单独识别，普通参数错误不触发压缩', () => {
  const parsed = contextOverflow('LLM API 400: This model\'s maximum context length is 1048576 tokens. However, you requested 1048605 tokens (1048605 in the messages, 0 in the completion).');
  assert.equal(parsed.contextWindow, 1048576);
  assert.equal(parsed.requestedTokens, 1048605);
  assert.ok(contextOverflow('context_length_exceeded'));
  assert.ok(contextOverflow('prompt is too long: 20000 tokens > 16000 maximum'));
  assert.equal(contextOverflow('LLM API 400: invalid tool schema'), null);
});

test('最终传输前校验同时覆盖流式和摘要调用，不发出已知超限请求', async () => {
  const request = { modelSelection: { provider, model }, messages: [{ role: 'user', content: '汉'.repeat(20000) }] };
  const events = [];
  for await (const event of chat(request)) events.push(event);
  assert.equal(events.at(-1).code, 'CONTEXT_LENGTH_EXCEEDED');
  await assert.rejects(completeOnce(request), { code: 'CONTEXT_LENGTH_EXCEEDED' });
});

const summary = '## Summary\n归档旧资料。\n## Open TODOs\n继续当前任务。\n## Risks\n仍待验证。';

test('完整请求增量提前触发压缩，摘要和主请求都满足联合预算', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-request-context-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const session = Session.create('preflight', { directory: path.join(root, 'sessions') });
  for (let n = 0; n < 20; n++) {
    session.append({ type: 'message', role: 'assistant', toolCalls: [{ id: 'old-' + n, name: 'read_file', args: {} }] });
    session.append({ type: 'message', role: 'tool', toolCallId: 'old-' + n, content: 'x'.repeat(800) });
  }
  session.append({ type: 'message', role: 'user', turnId: 'current', content: '原始要求必须保留' });
  session.append({ type: 'turn_start', turnId: 'current' });
  assert.equal(shouldCompact(session, { contextWindow: 16000 }).need, false);
  let summaries = 0;
  const prepared = await prepareModelContext(session, { contextWindow: 16000 }, {
    modelSelection: { provider, model }, system: '规则'.repeat(1000),
    maxOutputTokens: 2048,
    complete: async request => {
      summaries++;
      const body = buildRequest(provider, model, request.messages, '', [], false, request.maxOutputTokens).body;
      assert.equal(requestBudget(body, { contextWindow: 16000 }).fits, true);
      return summary;
    },
  });
  assert.equal(summaries, 1);
  assert.equal(prepared.budget.fits, true);
  assert.ok(prepared.messages.some(row => row.content === '原始要求必须保留'));
  assert.ok(session.entries().some(row => row.toolCallId === 'old-0'));
});

test('默认输出预留保留 Anthropic 思考预算；用量估算采用完整请求口径', () => {
  const budget = requestContextBudget({ modelSelection: { provider: { ...provider, protocol: 'anthropic' }, model: {
    ...model, contextWindow: 128000, reasoningSettings: { mode: 'budget', adapter: 'anthropic-budget', budget: 8192 },
  } }, messages: [{ role: 'user', content: '继续' }] });
  assert.equal(budget.outputTokens, 9216);
  assert.equal(budget.request.body.thinking.budget_tokens, 8192);
  const body = { messages: [{ role: 'user', content: '汉'.repeat(1000) }] };
  assert.equal(usageNumbers(null, body, '').promptTokens, requestBudget(body).inputTokens);
  assert.ok(usageNumbers(null, body, '').promptTokens >= 1000);
});

test('Gemini 预算包含 contents、系统指令和原生输出预留', () => {
  const modelSelection = { provider: { ...provider, protocol: 'gemini' }, model: { ...model, contextWindow: 12000 } };
  const options = { modelSelection, maxOutputTokens: 650, system: '系统约束'.repeat(50) };
  const empty = requestContextBudget(options);
  const request = requestContextBudget({
    ...options, messages: [{ role: 'user', content: '资料'.repeat(3000) }],
  });
  assert.equal(request.outputTokens, 650);
  assert.ok(empty.inputTokens >= 600);
  assert.ok(request.inputTokens > 18000);
  assert.equal(request.fits, false);
});
