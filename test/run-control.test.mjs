import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { RunControl, runStatePrompt, runLimits, runDeadline } from '../core/run-control.mjs';
import { prepareToolOutput, readToolOutput } from '../core/tool-output.mjs';
import { Session } from '../core/session.mjs';
import { createRunContext, withRunContext } from '../core/run-context.mjs';
import { getWorkspaceRoot, setWorkspaceRoot } from '../core/paths.mjs';
import { buildSystemPrompt } from '../core/prompts.mjs';
import { buildRequest, sessionRoutingKey, setConfig, resolveModelSelection } from '../core/llm.mjs';
import { loadAll, disposePlugins, getTool, executeTool, getHooks } from '../core/plugins.mjs';
import { runTurn, setLoopConfig, abortRun, interruptRunForAdjustment, runningStep, isRunning } from '../core/loop.mjs';
import { runSequence, activeSequences } from '../core/runtime.mjs';
import { requestBudget } from '../core/context-budget.mjs';
import { onEvent } from '../core/events.mjs';
import { resolveRequest, pendingRequest } from '../core/permissions.mjs';
import { saveTaskCheckpoint, taskRecoveryState } from '../core/task-checkpoint.mjs';
import { parseOpenAIStream, parseResponsesStream, parseAnthropicStream, assembleToolCalls } from '../core/stream.mjs';

function workspace(t) {
  const previous = getWorkspaceRoot(), root = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-control-'));
  setWorkspaceRoot(root);
  t.after(() => { setWorkspaceRoot(previous); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  return root;
}

test('重复参数需要结果也相同才告警，变化与成功写入清除提示', () => {
  const control = new RunControl({ config: {}, maxSteps: 10, maxDurationMs: 10000 });
  const read = { name: 'read_file', permission: 'L0' };
  const result = { content: 'unchanged', status: 'ok' };
  assert.equal(control.observe(read, { b: 2, a: 1 }, result), null);
  assert.equal(control.observe(read, { a: 1, b: 2 }, result), null);
  assert.equal(control.observe(read, { a: 1, b: 2 }, result)?.kind, 'repeated_result');
  assert.equal(control.observe(read, { a: 1, b: 2 }, result), null, '相同无进展周期只提醒一次');
  assert.equal(control.observe(read, { a: 1, b: 2 }, { content: 'changed', status: 'ok' }), null);
  assert.equal(control.state(1).warning, '');
  control.observe(read, { a: 1, b: 2 }, { content: 'changed', status: 'ok' });
  control.observe(read, { a: 1, b: 2 }, { content: 'changed', status: 'ok' });
  control.observe({ name: 'write_file', permission: 'L1' }, {}, { status: 'ok', content: 'written' });
  assert.equal(control.state(1).warning, '');
});

test('步数和时间触发收尾，关闭后没有预算提示，也不改变原上限', () => {
  const control = new RunControl({ config: {}, maxSteps: 20, maxDurationMs: 10000, startedAt: 1000, now: () => 2000 });
  assert.equal(control.state(16).wrapUp, false); assert.equal(control.state(17).wrapUp, true);
  assert.equal(control.state(17).remainingSteps, 3); assert.equal(control.state(17).remainingSeconds, 9);
  assert.match(runStatePrompt(control.state(17)), /不得降低验收标准/);
  control.now = () => 9500; assert.equal(control.state(2).wrapUp, true);
  const disabled = new RunControl({ config: { agent: { runControl: { enabled: false } } }, maxSteps: 20, maxDurationMs: 10000 });
  assert.equal(disabled.state(19), null);
});

test('重复失败先提醒后暂停；结果变化、成功写入和关闭策略允许继续', () => {
  const tool = { name: 'bash', permission: 'L2' }, args = { command: 'build' };
  const error = { status: 'error', content: 'dependency missing', exitCode: 1 };
  const control = new RunControl({ config: {} });
  for (let n = 1; n <= 6; n++) {
    const notice = control.observe(tool, args, error);
    if (n === 3) { assert.equal(notice.kind, 'repeated_result'); assert.match(notice.text, /改变修复策略/); }
    else if (n === 6) assert.equal(notice.pause, true);
    else assert.equal(notice, null);
  }
  assert.equal(control.observe(tool, args, { ...error, content: 'different error' }), null);
  assert.equal(control.state(6).warning, '');
  control.observe({ name: 'edit_file', permission: 'L1' }, {}, { status: 'ok' });
  assert.equal(control.history.length, 0);
  const disabled = new RunControl({ config: { agent: { runControl: { enabled: false } } } });
  for (let n = 0; n < 20; n++) assert.equal(disabled.observe(tool, args, error), null);
  for (const name of ['agent_wait', 'read_tool_output']) for (let n = 0; n < 20; n++) assert.equal(control.observe({ name }, {}, error), null);
  const threshold = new RunControl({ config: { agent: { runControl: { repeatThreshold: 8 } } } });
  for (let n = 0; n < 15; n++) assert.ok(!threshold.observe(tool, args, error)?.pause);
  assert.equal(threshold.observe(tool, args, error).pause, true);
});

test('Anthropic 缓存标记覆盖稳定系统和历史，不标记运行状态且不修改输入', () => {
  const provider = { protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1' };
  const messages = [{ role: 'user', content: '检查文件' }, { role: 'assistant', toolCalls: [{ id: 'c1', name: 'read_file', args: { path: 'a' } }] }, { role: 'tool', toolCallId: 'c1', content: 'actual result' }];
  const original = structuredClone(messages);
  for (const stream of [true, false]) {
    const body = buildRequest(provider, { model: 'claude' }, messages, '稳定规则', [], stream, undefined, 'session', '动态状态').body;
    assert.deepEqual(body.system, [{ type: 'text', text: '稳定规则', cache_control: { type: 'ephemeral' } }]);
    assert.equal(body.messages[2].content[0].tool_use_id, 'c1');
    assert.deepEqual(body.messages[2].content[0].cache_control, { type: 'ephemeral' });
    assert.match(body.messages[3].content, /动态状态/);
    assert.equal(body.messages[3].cache_control, undefined);
    assert.equal(body.stream, stream);
  }
  assert.deepEqual(messages, original);
  const first = buildRequest(provider, { model: 'claude' }, [messages[0]], '', [], false).body;
  assert.equal(first.messages[0].content[0].text, '检查文件');
  assert.equal(first.messages[0].content[0].cache_control.type, 'ephemeral');
  assert.equal(buildRequest(provider, { model: 'claude' }, [], '', [], false).body.system, undefined);
});

test('默认无限任务预算、显式上下文覆盖和单维预算提示', () => {
  assert.deepEqual(runLimits(undefined, {}), { maxSteps: null, maxDurationMs: null });
  assert.deepEqual(runLimits({ maxSteps: null, maxDurationMs: 0 }, { agent: { maxSteps: 100, maxDurationMs: 1800000 } }), { maxSteps: null, maxDurationMs: null });
  assert.deepEqual(runLimits({}, { agent: { maxSteps: 4000, maxDurationMs: 172800000 } }), { maxSteps: 4000, maxDurationMs: 172800000 });
  const unlimited = new RunControl({ config: {}, startedAt: 0, now: () => 48 * 3600000 });
  const state = unlimited.state(20000);
  assert.equal(state.wrapUp, false); assert.equal(state.remainingSteps, null); assert.equal(state.remainingSeconds, null);
  assert.match(runStatePrompt(state), /未设置固定轮数和总时长上限/);
  assert.doesNotMatch(runStatePrompt(state), /Infinity|NaN|剩余模型轮数|剩余时间/);
  const timed = new RunControl({ config: {}, maxDurationMs: 10000, startedAt: 0, now: () => 9000 });
  assert.equal(timed.state(1000).wrapUp, true);
  assert.doesNotMatch(runStatePrompt(timed.state(1000)), /剩余模型轮数/);
});

test('未配置时不创建任务截止计时器，超长显式时限分段等待且可取消', () => {
  let time = 0, timerCallback, expired = 0, clears = 0;
  const delays = [], clock = { now: () => time, setTimer: (fn, delay) => { timerCallback = fn; delays.push(delay); return 1; }, clearTimer: () => { clears++; } };
  runDeadline(() => expired++, null, clock)();
  assert.deepEqual(delays, []);
  const cancel = runDeadline(() => expired++, 2147483647 + 5000, clock);
  assert.deepEqual(delays, [2147483647]);
  time = 2147483647; timerCallback(); assert.deepEqual(delays, [2147483647, 5000]);
  time += 5000; timerCallback(); assert.equal(expired, 1); cancel(); assert.equal(clears, 1);
  const cancelAgain = runDeadline(() => expired++, 1000, clock);
  cancelAgain(); time += 1000; timerCallback(); assert.equal(expired, 1);
});

test('长输出保留头尾和失败退出码，可分页回读且不能跨会话或传路径', t => {
  workspace(t); const session = Session.create('output'), other = Session.create('other');
  const text = 'BEGIN\n' + 'x'.repeat(30000) + '\nTEST_FAILURE_AT_END';
  const result = prepareToolOutput(session, { content: text, status: 'error', exitCode: 7, structuredContent: { terminated: true, reward: 0 } }, { turnId: 't' });
  assert.ok(result.content.length <= 12000); assert.match(result.content, /"exitCode":7/); assert.match(result.content, /TEST_FAILURE_AT_END/);
  assert.match(result.content, /read_tool_output/);
  const read = readToolOutput(session, { outputId: result.output.outputId, offset: 29000, limit: 8000 });
  assert.match(read.content, /TEST_FAILURE_AT_END/); assert.match(read.content, /"storageComplete":true/);
  assert.throws(() => readToolOutput(other, { outputId: result.output.outputId }), /当前会话不存在/);
  assert.throws(() => readToolOutput(session, { outputId: '../config.json' }), /无效/);
  assert.throws(() => readToolOutput(session, { outputId: result.output.outputId, limit: 9000 }), /1–8000/);
  assert.equal(session.messages().length, 0, '完整输出不直接进入模型上下文');
  assert.ok(fs.statSync(session.file).size < 1500, '会话/API 只携带引用，不反复携带完整输出');
});

test('单输出和单轮存储有上限，不冒充全部已保存，随会话删除清理', t => {
  workspace(t); const session = Session.create('bounded');
  const oversized = { content: 'a'.repeat(1100000), status: 'ok' };
  const first = prepareToolOutput(session, oversized, { turnId: 't' });
  assert.equal(first.output.storedChars, 1024 * 1024); assert.match(first.content, /超限部分未保存/);
  for (let i = 0; i < 3; i++) prepareToolOutput(session, oversized, { turnId: 't' });
  assert.equal(prepareToolOutput(session, oversized, { turnId: 't' }).output, undefined);
  const output = readToolOutput(session, { outputId: first.output.outputId });
  assert.match(output.content, /"storageComplete":false/);
  Session.remove(session.id); assert.equal(fs.existsSync(session.file), false);
  assert.equal(fs.existsSync(path.join(path.dirname(session.file), `${session.id}-tool-outputs`)), false);
});

test('输出引用随 fork 和工作区迁移复制，损坏与符号链接逃逸被拒绝', t => {
  const root = workspace(t), session = Session.create('portable');
  const result = prepareToolOutput(session, { content: 'p'.repeat(16000) + 'TAIL', status: 'ok' }, { turnId: 't' });
  const args = { outputId: result.output.outputId, offset: 15990 };
  const fork = session.fork(); assert.match(readToolOutput(fork, args).content, /TAIL/);
  const destination = path.join(root, 'moved'); session.moveToWorkspace(destination);
  const moved = Session.load(session.id, path.join(destination, '.agent', 'sessions'));
  assert.match(readToolOutput(moved, args).content, /TAIL/);
  const file = path.join(path.dirname(fork.file), `${fork.id}-tool-outputs`, `${args.outputId}.txt`);
  fs.writeFileSync(file, 'tampered'); assert.throws(() => readToolOutput(fork, args), /已改变或损坏/);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-output-outside-')); t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.unlinkSync(file); fs.symlinkSync(path.join(outside, 'private.txt'), file, process.platform === 'win32' ? 'file' : undefined);
  fs.writeFileSync(path.join(outside, 'private.txt'), 'private');
  assert.throws(() => readToolOutput(fork, args), /越界/);
});

test('远端执行环境在并发上下文中隔离，声明不改变允许工具与沙箱', async t => {
  workspace(t); const session = Session.create('env');
  const run = platform => { const context = createRunContext({ session, config: { memory: { enabled: false } }, executionEnvironment: { type: 'container', platform, cwd: '/app', runtimes: ['/bin/sh'] }, allowedTools: ['remote_exec'], sandboxPolicy: { mode: 'read-only', networkAccess: false } });
    return withRunContext(context, async () => { await new Promise(resolve => setImmediate(resolve)); return { prompt: buildSystemPrompt({}), context }; }); };
  const [linux, second] = await Promise.all([run('Linux-one'), run('Linux-two')]);
  assert.match(linux.prompt, /系统：Linux-one/); assert.ok(!linux.prompt.includes('系统：Linux-two'));
  assert.match(second.prompt, /系统：Linux-two/); assert.match(linux.prompt, /宿主仅承载 MLI/);
  assert.deepEqual(linux.context.allowedTools, ['remote_exec']); assert.equal(linux.context.sandboxPolicy.mode, 'read-only');
});

test('三种模型流协议都保留输出截断信号，非法工具 JSON 不降级执行', async () => {
  const collect = async (parser, frames) => { const events = []; for await (const event of parser(new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join('')))) events.push(event); return events; };
  assert.ok((await collect(parseOpenAIStream, [{ choices: [{ delta: {}, finish_reason: 'length' }] }])).some(e => e.type === 'done' && e.reason === 'length'));
  assert.ok((await collect(parseResponsesStream, [{ type: 'response.incomplete', response: { status: 'incomplete', usage: { output_tokens: 2 } } }])).some(e => e.type === 'done' && e.reason === 'incomplete'));
  assert.ok((await collect(parseAnthropicStream, [{ type: 'message_delta', delta: { stop_reason: 'max_tokens' } }, { type: 'message_stop' }])).some(e => e.type === 'done' && e.reason === 'max_tokens'));
  for (const argsChunk of ['{"path":', 'null', '[]', '1']) assert.ok(Object.hasOwn(assembleToolCalls([{ type: 'tool_start', index: 0, name: 'write_file', id: 'bad' }, { type: 'tool_delta', index: 0, argsChunk }])[0].args, '_raw'));
  for (const parser of [parseOpenAIStream, parseResponsesStream, parseAnthropicStream]) assert.ok((await collect(parser, [])).some(e => e.type === 'done' && e.reason === 'incomplete'), '流没有正式结束信号不能当完整响应');
});

test('输出预算使用对应协议字段；缺省不额外限制、不注入未知推理参数', () => {
  for (const [protocol, name, field] of [['openai-chat', 'deepseek', 'max_tokens'], ['openai-chat', 'gpt-6', 'max_completion_tokens'], ['openai-responses', 'model', 'max_output_tokens'], ['anthropic', 'claude', 'max_tokens']]) {
    const body = buildRequest({ protocol, baseUrl: 'http://localhost' }, { model: name }, [], '', [], true, 2048).body;
    assert.equal(body[field], 2048); assert.equal(body.reasoning, undefined);
  }
  assert.equal(buildRequest({ protocol: 'openai-chat', baseUrl: 'http://localhost' }, { model: 'deepseek' }, [], '', [], true).body.max_tokens, undefined);
});

test('会话标识按协议写入缓存路由字段，并规范化异常标识', () => {
  const sessionId = 'session-123';
  const request = protocol => buildRequest(
    { protocol, baseUrl: 'http://localhost' },
    { model: 'fixture' },
    [{ role: 'user', content: 'hi' }], '', [], false, undefined, sessionId,
  ).body;
  assert.equal(request('openai-chat').prompt_cache_key, sessionId);
  assert.equal(request('openai-responses').prompt_cache_key, sessionId);
  assert.equal(request('anthropic').metadata.user_id, sessionId);
  assert.equal(sessionRoutingKey(''), '');
  assert.match(sessionRoutingKey('含空格的会话'.repeat(20)), /^[a-f0-9]{64}$/);
  assert.equal(sessionRoutingKey('含空格的会话'.repeat(20)), sessionRoutingKey('含空格的会话'.repeat(20)));
});

test('三种协议把动态状态放在历史之后，系统提示与已有消息前缀保持稳定', () => {
  const history = [{ role: 'user', content: '检查项目' }, { role: 'assistant', text: '已读取第一批内容。' }];
  const system = '稳定系统规则';
  for (const protocol of ['openai-chat', 'openai-responses', 'anthropic']) {
    const request = (messages, state) => buildRequest({ protocol, baseUrl: 'http://localhost' }, { model: 'fixture' }, messages, system, [], true, undefined, 'cache-session', state).body;
    const first = request(history, '已运行 1 轮，约 10 秒');
    const second = request([...history, { role: 'user', content: '继续检查第二批内容' }], '已运行 2 轮，约 20 秒');
    const firstMessages = first.input || first.messages, secondMessages = second.input || second.messages;
    const withoutCache = rows => JSON.parse(JSON.stringify(rows, (key, value) => key === 'cache_control' ? undefined : value));
    assert.deepEqual(withoutCache(secondMessages.slice(0, firstMessages.length - 1)), withoutCache(firstMessages.slice(0, -1)), protocol);
    assert.match(firstMessages.at(-1).content, /runtime_context[\s\S]*已运行 1 轮/);
    assert.match(secondMessages.at(-1).content, /runtime_context[\s\S]*已运行 2 轮/);
    assert.equal(first.instructions, second.instructions);
    assert.deepEqual(first.system, second.system);
    assert.equal(first.prompt_cache_key, second.prompt_cache_key);
  }
  assert.equal(history.length, 2, '不能修改持久化历史');
});

async function loopFixture(t, respond, { maxSteps = 12, maxDurationMs = 20000, quality = false, omitQualityConfig = false, runControl, allowedTools = ['read_file', 'write_file', 'read_tool_output'], agent = {}, contextWindow = 128000 } = {}) {
  const root = workspace(t), seen = [];
  fs.writeFileSync(path.join(root, 'input.txt'), 'stable');
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/fixture-stalled-media') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.flushHeaders();
      return;
    }
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); seen.push(body); const response = await respond(body, seen.length);
    if (response.status) { res.writeHead(response.status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: response.error })); return; }
    if (body.stream === false) {
      res.setHeader('content-type', 'application/json');
      if (response.hang) { res.flushHeaders(); return; }
      res.end(JSON.stringify({ choices: [{ message: { content: response.text }, finish_reason: response.reason || 'stop' }] })); return;
    }
    const requestedCalls = response.calls || (response.call ? [response.call] : []);
    const calls = requestedCalls.length ? requestedCalls.map((call, index) => ({ index, id: `call-${seen.length}-${index}`, type: 'function', function: { name: call.name, arguments: call.raw ?? JSON.stringify(call.args) } })) : undefined;
    res.setHeader('content-type', 'text/event-stream');
    if (response.hang && !response.frames) { res.flushHeaders(); return; }
    if (response.frames) {
      for (const frame of response.frames) res.write('data: ' + (frame === '[DONE]' ? frame : JSON.stringify(frame)) + '\n\n');
      if (response.hang) return;
      if (response.holdMs) await new Promise(resolve => setTimeout(resolve, response.holdMs));
      res.end(response.finish === false ? '' : 'data: [DONE]\n\n');
      return;
    }
    const usageFrames = (response.usages || []).map(usage => 'data: ' + JSON.stringify({ choices: [], usage }) + '\n\n').join('');
    res.end('data: ' + JSON.stringify({ choices: [{ delta: calls ? { tool_calls: calls } : { content: response.text ?? '已核对结果。' }, finish_reason: response.reason || (calls ? 'tool_calls' : 'stop') }] }) + '\n\n' + usageFrames + 'data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { disposePlugins(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const config = { providers: [{ id: 'p', name: 'fixture', protocol: 'openai-chat', baseUrl: `http://127.0.0.1:${server.address().port}` }], models: [{ id: 'm', providerId: 'p', model: 'fixture', contextWindow }], activeModelId: 'm', account: { enabled: false }, memory: { enabled: false }, agent: { maxSteps, maxDurationMs, runControl, ...(omitQualityConfig ? {} : { quality: { enabled: quality, noProgressThreshold: 3 } }), subagents: { enabled: false }, ...agent } };
  setConfig(config); setLoopConfig(config); await loadAll({ reload: true });
  const session = Session.create('loop fixture'); session.setMode('auto-all');
  const context = createRunContext({ session, config, modelSelection: resolveModelSelection(), sandboxPolicy: { mode: 'off' }, allowedTools });
  return { root, session, seen, run: prompt => withRunContext(context, () => runTurn(session, prompt)),
    sequence: prompt => runSequence(session, prompt, [], { context }),
    resume: () => { const loaded = Session.load(session.id, session.directory); return withRunContext(context, () => runTurn(loaded, '', [], { resumeCheckpointId: taskRecoveryState(loaded).checkpointId })); },
    checkpoint: state => withRunContext(context, () => saveTaskCheckpoint(session, { ...state, turnId: session.entries().findLast(entry => entry.type === 'turn_start').turnId })) };
}

async function waitUntil(predicate, message, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail(message);
}

function addArchivedHistory(session) {
  for (let i = 0; i < 18; i++) {
    session.append({ type: 'message', role: 'assistant', text: `已检查第 ${i} 份资料`, toolCalls: [{ id: `archive-${i}`, name: 'read_file', args: { path: 'input.txt' } }] });
    session.append({ type: 'message', role: 'tool', toolCallId: `archive-${i}`, content: `历史证据 ${i} ` + '中文记录'.repeat(320), status: 'ok' });
  }
}

test('Agent Loop 端到端故障注入，摘要故障后继续工具链、保留历史并执行队列', { timeout: 20000 }, async t => {
  const validHeadings = '## Summary\n归档\n## Open TODOs\n核验\n## Risks\n未知\n';
  const faults = [
    ['bad-format', { text: '无结构的假成功' }],
    ['oversized', { text: validHeadings + '中文证据'.repeat(3000) }],
    ['truncated', { text: validHeadings, reason: 'length' }],
    ['timeout', { hang: true }],
    ['provider-error', { status: 401, error: { message: 'synthetic summary refusal' } }],
  ];
  for (const [name, fault] of faults) await t.test(name, async sub => {
    let main = 0;
    const contextWindow = 32000;
    const fixture = await loopFixture(sub, body => {
      if (body.stream === false) return fault;
      main++;
      if (main === 1) return { calls: [{ name: 'write_file', args: { path: 'result.txt', content: '仅执行一次' } }, { name: 'read_file', args: { path: 'result.txt' } }] };
      return { text: main === 2 ? '已执行并核对内容。' : '已处理队列消息。' };
    }, { contextWindow, agent: { compactionTimeoutMs: 220 }, maxDurationMs: null });
    addArchivedHistory(fixture.session);
    const goal = '将确切内容写入 result.txt，并读取核对。';
    const queued = fixture.session.enqueue('下一轮只回复文字');
    await fixture.sequence(goal);

    const loaded = Session.load(fixture.session.id, fixture.session.directory);
    assert.equal(loaded.entries().filter(e => e.type === 'turn_end' && e.reason === 'done').length, 2,
      JSON.stringify(loaded.entries().filter(e => e.type === 'turn_end').map(e => [e.reason, e.error])));
    assert.equal(loaded.entries().filter(e => e.type === 'tool_start' && e.name === 'write_file').length, 1);
    assert.equal(fs.readFileSync(path.join(fixture.root, 'result.txt'), 'utf8'), '仅执行一次');
    assert.ok(loaded.entries().some(e => e.toolCallId === 'archive-0'));
    assert.equal(loaded.queued().some(item => item.queueId === queued.queueId), false);
    assert.equal(activeSequences.has(loaded.id), false);
    assert.equal(isRunning(loaded.id), false);
    assert.equal(runningStep(loaded.id), null);
    const streams = fixture.seen.filter(body => body.stream);
    assert.equal(streams.length, 3);
    assert.ok(fixture.seen.some(body => !body.stream));
    for (const body of fixture.seen) assert.equal(requestBudget(body, { contextWindow }).fits, true);
    assert.ok(streams[0].messages.some(row => row.content === goal));
    assert.ok(streams[0].messages.some(row => String(row.content).includes('本地归档索引')));
    const rows = streams[1].messages;
    const batch = rows.findIndex(row => row.tool_calls?.some(call => call.function.name === 'write_file'));
    assert.ok(batch > 0);
    assert.deepEqual(rows.slice(batch + 1, batch + 3).map(row => row.tool_call_id), rows[batch].tool_calls.map(call => call.id));
  });
});

test('摘要悬挂期间立即调整，取消旧请求并保留最新指令', { timeout: 8000 }, async t => {
  let summaries = 0;
  const fixture = await loopFixture(t, body => {
    if (body.stream) return { text: '已按最新要求回答。' };
    return ++summaries === 1 ? { hang: true } : { text: '无结构' };
  }, { contextWindow: 32000, maxDurationMs: null });
  addArchivedHistory(fixture.session);
  const running = fixture.sequence('读取原始资料');
  await waitUntil(() => summaries === 1, '未收到摘要请求');
  const adjustment = fixture.session.enqueue('立即调整，保留这条纠正并停止写入', [], 'adjust');
  assert.equal(interruptRunForAdjustment(fixture.session.id), true);
  await running;
  const main = fixture.seen.find(body => body.stream);
  assert.ok(main.messages.some(row => row.content === adjustment.text));
  assert.equal(fixture.session.entries().filter(e => e.type === 'step_start').length, 1);
  assert.equal(fixture.session.entries().filter(e => e.type === 'compaction').length, 1);
  assert.equal(fixture.session.entries().at(-1).reason, 'done');
});

test('模型流在工具参数已完整时静默，恢复只执行下一次完整提交', { timeout: 8000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? {
    frames: [{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'stalled-write', function: {
      name: 'write_file', arguments: JSON.stringify({ path: 'must-not-exist.txt', content: 'partial' }),
    } }] } }] }],
    hang: true,
  } : n === 2 ? { call: { name: 'write_file', args: { path: 'recovered.txt', content: 'complete' } } }
    : { frames: [{ choices: [{ delta: { content: '核对完成' }, finish_reason: 'stop' }] }], hang: true },
  { agent: { modelIdleTimeoutMs: 220 }, maxDurationMs: null });
  await fixture.sequence('完成写入');
  assert.equal(fs.existsSync(path.join(fixture.root, 'must-not-exist.txt')), false);
  assert.equal(fs.readFileSync(path.join(fixture.root, 'recovered.txt'), 'utf8'), 'complete');
  assert.equal(fixture.session.entries().filter(e => e.type === 'tool_start').length, 1);
  assert.equal(fixture.session.entries().at(-1).reason, 'done');
  assert.ok(fixture.seen[1].messages.at(-1).content.includes('模型响应被截断'));
});

test('默认无任务时限时，连续空回复与未知工具各自有界退出', { timeout: 12000 }, async t => {
  let mode = 'empty';
  const fixture = await loopFixture(t, (_, n) => {
    if (mode === 'empty') return { text: '' };
    return { calls: [{ name: 'tool_that_does_not_exist', args: {} },
      ...(n === 9 ? [{ name: 'write_file', args: { path: 'skipped.txt', content: 'bad' } }] : []),
    ] };
  }, { maxSteps: null, maxDurationMs: null });
  await fixture.sequence('空回复必须重试');
  assert.equal(fixture.seen.length, 3);
  assert.equal(fixture.session.entries().at(-1).reason, 'model_output_incomplete');
  mode = 'unknown';
  await fixture.sequence('工具名称无法解析');
  assert.equal(fixture.seen.length, 9);
  assert.equal(fixture.session.entries().at(-1).reason, 'stalled');
  assert.equal(fs.existsSync(path.join(fixture.root, 'skipped.txt')), false);
  assert.deepEqual(taskRecoveryState(fixture.session).unknownActions, []);
});

test('运行截止取消待审批工具，关闭整个批次并允许下一轮', { timeout: 8000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? {
    calls: ['pending.txt', 'sibling.txt'].map(name => ({ name: 'write_file', args: { path: name, content: 'should not execute' } })),
  } : { text: '下一轮正常。' }, { maxDurationMs: 1000 });
  fixture.session.setMode('default');
  const running = fixture.sequence('两个写入都需要审批');
  await waitUntil(() => pendingRequest(fixture.session.id), '未产生审批');
  await running;
  assert.equal(fixture.session.entries().at(-1).reason, 'budget_exceeded');
  assert.equal(fixture.session.entries().filter(e => e.type === 'tool_end' && e.status === 'skipped').length, 2);
  assert.ok(!pendingRequest(fixture.session.id));
  assert.equal(isRunning(fixture.session.id), false);
  assert.equal(activeSequences.has(fixture.session.id), false);
  assert.deepEqual(taskRecoveryState(fixture.session).unknownActions, []);
  await fixture.sequence('回复一句话');
  assert.equal(fixture.session.entries().at(-1).reason, 'done');
});

test('授权和结果钩子挂起时按阶段恢复，已完成写入仅执行一次', { timeout: 8000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n < 3 ? {
    call: { name: 'write_file', args: { path: n === 1 ? 'blocked.txt' : 'written.txt', content: 'persistent' } },
  } : { text: '已核对结果。' }, { agent: { toolHookTimeoutMs: 120 }, maxDurationMs: null });
  const never = () => new Promise(() => {});
  getHooks().authorize_tool_call.push(({ args }) => args.path === 'blocked.txt' ? never() : true);
  getHooks().process_tool_result.push(never);
  await fixture.sequence('验证扩展钩子超时');
  assert.equal(fs.existsSync(path.join(fixture.root, 'blocked.txt')), false);
  assert.equal(fs.readFileSync(path.join(fixture.root, 'written.txt'), 'utf8'), 'persistent');
  assert.deepEqual(fixture.session.entries().filter(e => e.type === 'tool_end').map(e => e.status), ['denied', 'ok']);
  assert.equal(fixture.session.entries().at(-1).reason, 'done');
});

test('媒体下载悬挂时保留已完成的工具结果，继续下一步', { timeout: 8000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? {
    call: { name: 'write_file', args: { path: 'output.txt', content: 'completed' } },
  } : { text: '工具输出已核对。' }, { agent: { toolMediaTimeoutMs: 120 }, maxDurationMs: null });
  const provider = new URL(resolveModelSelection().provider.baseUrl);
  getHooks().process_tool_result.push(({ result }) => ({
    ...result, media: [{ type: 'image', url: new URL('/fixture-stalled-media', provider).href }],
  }));
  const events = [];
  t.after(onEvent(event => { if (event.sessionId === fixture.session.id) events.push(event); }));
  await fixture.sequence('写入文件并保存媒体');
  assert.equal(fs.readFileSync(path.join(fixture.root, 'output.txt'), 'utf8'), 'completed');
  assert.deepEqual(fixture.session.entries().filter(e => e.type === 'tool_end').map(e => e.status), ['ok']);
  assert.ok(events.some(e => e.type === 'status' && e.text === '下载工具媒体超时'));
  assert.ok(fixture.seen[1].messages.some(row => row.role === 'tool' && row.content.includes('下载工具媒体超时')));
  assert.equal(fixture.session.entries().at(-1).reason, 'done');
});

test('执行中的写入被取消后，检查点记录结果未知并跳过批内后续写入', { timeout: 8000 }, async t => {
  const fixture = await loopFixture(t, () => ({
    calls: ['possibly-written.txt', 'sibling.txt'].map(name => ({ name: 'write_file', args: { path: name, content: 'valid' } })),
  }), { maxDurationMs: null });
  const tool = getTool('write_file');
  const originalRun = tool.run;
  tool.run = async args => {
    fs.writeFileSync(path.join(fixture.root, args.path), 'partial effect');
    abortRun(fixture.session.id);
    return new Promise(() => {});
  };
  t.after(() => { tool.run = originalRun; });
  await fixture.sequence('执行两项写入');
  assert.equal(fs.readFileSync(path.join(fixture.root, 'possibly-written.txt'), 'utf8'), 'partial effect');
  assert.equal(fs.existsSync(path.join(fixture.root, 'sibling.txt')), false);
  const loaded = Session.load(fixture.session.id, fixture.session.directory);
  assert.equal(loaded.entries().at(-1).reason, 'aborted');
  assert.deepEqual(taskRecoveryState(loaded).unknownActions.map(e => e.name), ['write_file']);
  assert.equal(isRunning(fixture.session.id), false);
});

test('审批续执行保留模型、中文上下文与沟通规则，思考不混入正文', async t => {
  const before = '将保存内容，授权后继续核对。';
  const thinking = 'INTERNAL_REASONING_FIXTURE';
  const fixture = await loopFixture(t, (_, n) => n === 1 ? {
    frames: [{ choices: [{ delta: {
      reasoning_content: thinking, content: before,
      tool_calls: [{ index: 0, id: 'approved-write', type: 'function', function: {
        name: 'write_file', arguments: JSON.stringify({ path: 'approved.txt', content: '已授权内容' }),
      } }],
    }, finish_reason: 'tool_calls' }] }],
  } : { text: '已保存内容。' });
  fixture.session.setMode('default');
  let request;
  t.after(onEvent(event => {
    if (event.type === 'permission_request' && event.sessionId === fixture.session.id) request = event.request;
  }));
  const running = fixture.run('用中文说明，保存 approved.txt');
  try {
    await waitUntil(() => request, '未收到写入审批');
    assert.equal(fixture.seen.length, 1, '等待审批时不重发模型请求');
    assert.equal(fs.existsSync(path.join(fixture.root, 'approved.txt')), false);
    assert.equal(resolveRequest(request.reqId, 'allow', fixture.session.id), true);
    await running;
    assert.equal(fixture.seen.length, 2);
    assert.equal(fixture.seen[1].model, fixture.seen[0].model);
    const history = fixture.seen[1].messages;
    assert.ok(history.some(message => message.role === 'assistant' && message.content === before));
    assert.ok(history.some(message => message.role === 'tool' && message.tool_call_id === 'approved-write'));
    assert.ok(!JSON.stringify(history).includes(thinking), '思考不回灌为正文');
    for (const body of fixture.seen) {
      const system = body.messages.filter(message => message.role === 'system').map(message => message.content).join('\n');
      assert.match(system, /始终沿用用户要求的语言/);
      assert.match(system, /审批只决定待执行操作是否获准/);
    }
    assert.equal(fs.readFileSync(path.join(fixture.root, 'approved.txt'), 'utf8'), '已授权内容');
    const replies = fixture.session.entries().filter(entry => entry.type === 'message' && entry.role === 'assistant');
    assert.deepEqual(replies.map(entry => entry.text), [before, '已保存内容。']);
  } finally {
    if (request) resolveRequest(request.reqId, 'deny', fixture.session.id);
    abortRun(fixture.session.id);
    await running;
  }
});

test('会话统计由真实请求生成，累计 usage 不重复，事件和分页重载一致', async t => {
  const fixture = await loopFixture(t, () => ({ text: '统计完成', usages: [
    { prompt_tokens: 100, completion_tokens: 10 },
    { prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 25 } },
  ] }));
  const events = [];
  const dispose = onEvent(event => { if (event.sessionId === fixture.session.id) events.push(event); });
  t.after(dispose);
  await fixture.run('核对统计');
  const snapshot = Session.load(fixture.session.id, fixture.session.directory).snapshot(128000, { limit: 1 });
  assert.equal(snapshot.statistics.turns, 1);
  assert.equal(snapshot.statistics.steps, 1);
  assert.equal(snapshot.statistics.totalTokens, 120);
  assert.equal(snapshot.statistics.cacheHitPercent, 25);
  assert.ok(snapshot.statistics.tokensPerSecond > 0);
  assert.equal(fixture.session.entries().filter(e => e.type === 'model_usage').length, 1);
  assert.deepEqual(events.find(e => e.type === 'session_statistics').statistics, snapshot.statistics);
  assert.equal(events.find(e => e.type === 'message_start').statistics.steps, 1);
});

test('立即调整会中断模型流、丢弃半截工具调用，并在同一 turn 重发上下文', async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? {
    frames: [{ choices: [{ delta: { content: '旧回答', tool_calls: [{ index: 0, id: 'partial-call', type: 'function', function: { name: 'write_file', arguments: '{"path":' } }] }, finish_reason: null }] }],
    holdMs: 1000,
  } : { text: '已按新要求完成。' });
  const running = fixture.run('先执行原任务');
  await waitUntil(() => runningStep(fixture.session.id)?.text === '旧回答', '模型流未开始');
  const adjustment = fixture.session.enqueue('不要写文件，只回答新要求');
  fixture.session.adjustQueued(adjustment.queueId);
  assert.equal(interruptRunForAdjustment(fixture.session.id), true);
  await running;

  const entries = fixture.session.entries();
  assert.equal(entries.filter(entry => entry.type === 'turn_start').length, 1);
  assert.equal(entries.filter(entry => entry.type === 'step_end' && entry.status === 'adjusted').length, 1);
  assert.equal(entries.filter(entry => entry.type === 'tool_start').length, 0);
  assert.equal(entries.filter(entry => entry.type === 'message' && entry.queuedId === adjustment.queueId).length, 1);
  assert.equal(fixture.session.queued().length, 0);
  assert.ok(fixture.seen[1].messages.some(message => message.role === 'user' && String(message.content).includes('不要写文件，只回答新要求')));
  assert.equal(entries.findLast(entry => entry.type === 'turn_end').reason, 'done');
});

test('工具执行期间的立即调整不终止或重放工具，结果落盘后进入下一次上下文', async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? {
    calls: [
      { name: 'bash', args: { command: `node -e "setTimeout(()=>require('node:fs').writeFileSync('tool-ran.txt','once'),300)"` } },
      { name: 'bash', args: { command: `node -e "require('node:fs').writeFileSync('must-not-run.txt','bad')"` } },
    ],
  } : { text: '工具完成后已采用调整。' }, { allowedTools: ['bash'] });
  const running = fixture.run('运行一次工具');
  await waitUntil(() => fixture.session.entries().some(entry => entry.type === 'tool_start'), '工具未开始执行');
  const adjustment = fixture.session.enqueue('工具完成后直接总结，不要再次执行');
  fixture.session.adjustQueued(adjustment.queueId);
  assert.equal(interruptRunForAdjustment(fixture.session.id), false);
  await running;

  const entries = fixture.session.entries();
  assert.equal(entries.filter(entry => entry.type === 'tool_start' && entry.name === 'bash').length, 1);
  assert.equal(entries.filter(entry => entry.type === 'tool_end' && entry.name === 'bash' && entry.status === 'ok').length, 1);
  assert.equal(entries.filter(entry => entry.type === 'tool_end' && entry.name === 'bash' && entry.status === 'adjusted').length, 1);
  assert.equal(fs.readFileSync(path.join(fixture.root, 'tool-ran.txt'), 'utf8'), 'once');
  assert.equal(fs.existsSync(path.join(fixture.root, 'must-not-run.txt')), false);
  assert.ok(fixture.seen[1].messages.some(message => message.role === 'user' && String(message.content).includes('工具完成后直接总结，不要再次执行')));
  assert.equal(entries.findLast(entry => entry.type === 'turn_end').reason, 'done');
});

test('恢复重载会话沿用原 turn、用量和轮数，已写入文件不自动重放', async t => {
  let fixture;
  fixture = await loopFixture(t, async (_, n) => {
    if (n === 1) return { call: { name: 'write_file', args: { path: 'result.txt', content: 'DELIVERED' } }, usages: [{ prompt_tokens: 30, completion_tokens: 10 }] };
    if (n === 2) { setImmediate(() => abortRun(fixture.session.id)); await new Promise(resolve => setTimeout(resolve, 60)); return { text: '中断的输出' }; }
    if (n === 3) return { call: { name: 'read_file', args: { path: 'result.txt' } } };
    return { text: '已核对文件，无需重写。' };
  }, { maxSteps: 4 });
  await fixture.run('写入 result.txt 成品并核对');
  assert.equal(taskRecoveryState(fixture.session).stepCount, 2);
  await fixture.resume();
  const entries = fixture.session.entries(), summary = entries.findLast(entry => entry.type === 'task_summary');
  assert.equal(summary.reason, 'done'); assert.equal(summary.stepCount, 4);
  assert.equal(summary.runtimeControl.promptTokens, 30);
  assert.equal(entries.filter(entry => entry.type === 'turn_start').length, 1);
  assert.equal(entries.filter(entry => entry.type === 'turn_resume').length, 1);
  assert.equal(entries.filter(entry => entry.type === 'tool_end' && entry.name === 'write_file').length, 1);
  assert.equal(entries.filter(entry => entry.role === 'user' && !entry.source).length, 1);
  assert.equal(fs.readFileSync(path.join(fixture.root, 'result.txt'), 'utf8'), 'DELIVERED');
});

test('恢复不重置用户显式预算，时间已用尽时不再请求模型', async t => {
  const fixture = await loopFixture(t, () => ({ text: '继续' }), { maxSteps: 3, maxDurationMs: 1000 });
  fixture.session.append({ type: 'turn_start', turnId: 'saved-task', prompt: '原任务' });
  fixture.checkpoint({ phase: 'working', stepCount: 2, activeDurationMs: 1000 });
  await fixture.resume();
  assert.equal(fixture.seen.length, 0);
  assert.equal(fixture.session.entries().findLast(entry => entry.type === 'task_summary').reason, 'budget_exceeded');
});

test('恢复后仅剩显式轮数可用，不为补验收重新获得全部轮数', async t => {
  const fixture = await loopFixture(t, () => ({ call: { name: 'read_file', args: { path: 'input.txt' } } }), { maxSteps: 3 });
  fixture.session.append({ type: 'turn_start', turnId: 'saved-task', prompt: '持续核对' });
  fixture.checkpoint({ phase: 'working', stepCount: 2, activeDurationMs: 20 });
  await fixture.resume();
  assert.equal(fixture.seen.length, 1);
  assert.equal(fixture.session.entries().findLast(entry => entry.type === 'task_summary').reason, 'max_steps');
});

test('结果未知的副作用恢复时拦截盲目重放和 shell 绕过，再读取真实文件', async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? { call: { name: 'bash', args: { command: 'node mutation.cjs' } } } : n === 2 ? { call: { name: 'write_file', args: { path: 'result.txt', content: 'REPLAY' } } } : n === 3 ? { call: { name: 'read_file', args: { path: 'result.txt' } } } : { text: '已核对原操作，不重放。' }, { allowedTools: ['read_file', 'write_file', 'bash'] });
  fs.writeFileSync(path.join(fixture.root, 'result.txt'), 'SIDE_EFFECT_ALREADY_HAPPENED');
  fs.writeFileSync(path.join(fixture.root, 'mutation.cjs'), "require('node:fs').writeFileSync('result.txt','SHELL_REPLAY');");
  fixture.session.append({ type: 'turn_start', turnId: 'saved-task', prompt: '写入并核对文件' });
  fixture.session.append({ type: 'message', role: 'assistant', turnId: 'saved-task', toolCalls: [{ id: 'unknown', name: 'write_file', args: { path: 'result.txt', content: 'SIDE_EFFECT_ALREADY_HAPPENED' } }] });
  fixture.session.append({ type: 'tool_start', turnId: 'saved-task', callId: 'unknown', name: 'write_file' });
  fixture.checkpoint({ phase: 'tool_pending', activeDurationMs: 20 });
  await fixture.resume();
  assert.equal(fs.readFileSync(path.join(fixture.root, 'result.txt'), 'utf8'), 'SIDE_EFFECT_ALREADY_HAPPENED');
  const entries = fixture.session.entries();
  assert.ok(entries.some(entry => entry.type === 'tool_end' && entry.name === 'write_file' && entry.status === 'denied'));
  assert.ok(entries.some(entry => entry.type === 'tool_end' && entry.name === 'bash' && entry.status === 'denied'));
  assert.ok(entries.some(entry => entry.type === 'runtime_notice' && entry.kind === 'recovery_state_read'));
  assert.equal(entries.findLast(entry => entry.type === 'task_summary').reason, 'done');
});

test('恢复后不核对未知操作不能直接假报完成，用户仍可停止', async t => {
  const fixture = await loopFixture(t, () => ({ text: '已经完成全部操作' }));
  fixture.session.append({ type: 'turn_start', turnId: 'saved-task', prompt: '完成外部操作' });
  fixture.session.append({ type: 'tool_start', turnId: 'saved-task', callId: 'unknown', name: 'bash' });
  fixture.checkpoint({ phase: 'tool_pending', activeDurationMs: 20 });
  await fixture.resume();
  assert.equal(fixture.session.entries().findLast(entry => entry.type === 'task_summary').reason, 'needs_validation');
});

test('长任务超过旧 100 轮上限仍可正常完成，重复结果提示不强行终止', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n <= 101 ? { call: { name: 'read_file', args: { path: 'input.txt' } } } : { text: '已完成验证。' }, { maxSteps: null, maxDurationMs: null });
  await fixture.run('逐轮核对结果');
  const summary = fixture.session.entries().findLast(e => e.type === 'task_summary');
  assert.equal(summary.reason, 'done'); assert.equal(summary.stepCount, 102);
  assert.deepEqual(summary.runtimeControl.limits, { maxSteps: null, maxDurationMs: null });
  assert.ok(summary.runtimeControl.notices.some(n => n.kind === 'repeated_result'));
  assert.ok(!summary.runtimeControl.notices.some(n => n.kind === 'wrap_up'));
});

test('无限任务相同失败暂停、跳过批内写入，并可从重载检查点继续', async t => {
  const fixture = await loopFixture(t, (_, n) => n <= 6 ? { calls: [
    { name: 'read_file', args: { path: 'missing.txt' } },
    ...(n === 6 ? [{ name: 'write_file', args: { path: 'should-not-write.txt', content: 'unexpected' } }] : []),
  ] } : { text: '已检查前置条件，报告阻塞。' }, { maxSteps: null, maxDurationMs: null });
  await fixture.run('读取缺失文件并检查原因');
  const summary = fixture.session.entries().findLast(e => e.type === 'task_summary');
  assert.equal(summary.reason, 'stalled'); assert.match(summary.summaryText, /任务尚未完成/);
  assert.equal(fixture.seen.length, 6);
  assert.equal(fs.existsSync(path.join(fixture.root, 'should-not-write.txt')), false);
  const loaded = Session.load(fixture.session.id, fixture.session.directory);
  assert.equal(taskRecoveryState(loaded).available, true);
  assert.equal(taskRecoveryState(loaded).reason, 'stalled');
  assert.deepEqual(taskRecoveryState(loaded).unknownActions, []);
  assert.equal(loaded.messages().filter(m => m.role === 'tool' && m.content.includes('工具未执行')).length, 1);
  await fixture.resume();
  assert.equal(fixture.session.entries().findLast(e => e.type === 'task_summary').reason, 'done');
});

test('无限任务仍能在执行中被用户停止', async t => {
  let fixture;
  fixture = await loopFixture(t, (_, n) => {
    if (n === 5) setImmediate(() => abortRun(fixture.session.id));
    return { call: { name: 'read_file', args: { path: 'input.txt' } } };
  }, { maxSteps: null, maxDurationMs: null });
  await fixture.run('持续执行直到停止');
  assert.equal(fixture.session.entries().findLast(e => e.type === 'turn_end').reason, 'aborted');
  assert.equal(fixture.seen.length, 5);
});

test('显式时间预算仍会中止尚未完成的模型请求', async t => {
  const fixture = await loopFixture(t, async () => {
    await new Promise(resolve => setTimeout(resolve, 250));
    return { text: '完成。' };
  }, { maxSteps: null, maxDurationMs: 100 });
  await fixture.run('核对结果');
  assert.equal(fixture.session.entries().findLast(e => e.type === 'turn_end').reason, 'budget_exceeded');
});

test('累计 usage 帧在每次模型响应中只计最终值，多轮仍累加', async t => {
  const fixture = await loopFixture(t, (_, n) => ({
    ...(n === 1 ? { call: { name: 'read_file', args: { path: 'input.txt' } } } : { text: '已核对。' }),
    usages: [
      { prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 20 } },
      { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 30 } },
      { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 30 } },
    ],
  }));
  await fixture.run('核对 input.txt');
  const summary = fixture.session.entries().findLast(e => e.type === 'task_summary');
  assert.equal(summary.runtimeControl.promptTokens, 200);
  assert.equal(summary.runtimeControl.completionTokens, 20);
  assert.equal(summary.billing.promptTokens, 200);
  assert.equal(summary.billing.completionTokens, 20);
  assert.equal(summary.billing.cacheReadTokens, 60);
  assert.equal(summary.billing.cacheTokens, 60);
  assert.equal(summary.billing.requestCount, 2);
  assert.equal(summary.billing.official, false);
  assert.equal(summary.billing.pricingConfigured, false);
});

test('真实循环在相同结果预警后收尾，无额外用户消息', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, body => body.messages.at(-1).content.includes('相同参数和结果已出现') ? { text: '已核对，不再重复读取。' } : { call: { name: 'read_file', args: { path: 'input.txt' } } });
  await fixture.run('核对 input.txt 的内容，不修改文件');
  const summary = fixture.session.entries().findLast(e => e.type === 'task_summary');
  assert.equal(summary.reason, 'done'); assert.equal(summary.stepCount, 4);
  assert.equal(summary.runtimeControl.notices.filter(n => n.kind === 'repeated_result').length, 1);
  assert.equal(fixture.session.entries().filter(e => e.type === 'message' && e.role === 'user').length, 1);
});

test('真实循环收到收尾预算后正常结束；持续调用仍按原上限失败', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, body => body.messages.at(-1).content.includes('已进入收尾预算') ? { text: '已完成必要核对。' } : { call: { name: 'read_file', args: { path: 'input.txt' } } }, { maxSteps: 4 });
  await fixture.run('核对内容'); assert.equal(fixture.session.entries().findLast(e => e.type === 'task_summary').reason, 'done');
  assert.equal(fixture.seen.length, 4); assert.ok(fixture.session.entries().some(e => e.type === 'runtime_notice' && e.kind === 'wrap_up'));
  fixture.seen.length = 0;
  await fixture.run('仍核对内容'); assert.equal(fixture.seen.length, 4);
});

test('length 截断的合法工具参数也不能执行，恢复仍在同一原预算内', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? { call: { name: 'write_file', args: { path: 'result.txt', content: 'SHOULD_NOT_WRITE' } }, reason: 'length' } : n === 2 ? { call: { name: 'write_file', args: { path: 'result.txt', content: 'RECOVERED' } } } : { text: '操作已完成。' });
  await fixture.run('执行指定操作并报告');
  assert.equal(fs.readFileSync(path.join(fixture.root, 'result.txt'), 'utf8'), 'RECOVERED');
  assert.equal(fixture.session.entries().filter(e => e.type === 'tool_start' && e.name === 'write_file').length, 1);
  assert.equal(fixture.session.entries().findLast(e => e.type === 'task_summary').reason, 'done');
});

test('截断文本有界恢复，禁用运行提醒也不能误判完整，原步骤上限不增加', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, () => ({ text: '无法完整输出', reason: 'length' }), { maxSteps: 10, runControl: { enabled: false } });
  await fixture.run('回答问题');
  assert.equal(fixture.seen.length, 3); assert.equal(fixture.session.entries().findLast(e => e.type === 'task_summary').reason, 'model_output_incomplete');
  assert.match(fixture.seen[1].messages.at(-1).content, /模型响应被截断/);
});

test('收尾提醒不绕过质量门禁：无验证文字交付仍未完成', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1 ? { call: { name: 'write_file', args: { path: 'final.md', content: '未经核对的成品' } } } : { text: '全部完成。' }, { maxSteps: 10, quality: true });
  await fixture.run('保存为 final.md 文件并验证内容');
  assert.equal(fixture.session.entries().findLast(e => e.type === 'task_summary').reason, 'needs_validation');
});

test('旧配置未声明质量门禁时，完整最终答复立即停止', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1
    ? { call: { name: 'write_file', args: { path: 'unrequested.md', content: '模型自行扩大的交付物' } } }
    : { text: '统计总结已经完成。' }, { omitQualityConfig: true });
  await fixture.run('总结一下现在的大纲有多少');
  assert.equal(fixture.seen.length, 2);
  assert.equal(fixture.session.entries().filter(entry => entry.source === 'runtime' && entry.role === 'user').length, 0);
  assert.equal(fixture.session.entries().findLast(entry => entry.type === 'task_summary').reason, 'done');
});

test('原步骤上限真实生效，未完成摘要不显示成功', { timeout: 30000 }, async t => {
  const fixture = await loopFixture(t, () => ({ call: { name: 'read_file', args: { path: 'input.txt' } } }), { maxSteps: 3 });
  await fixture.run('持续检查');
  const summary = fixture.session.entries().findLast(e => e.type === 'task_summary');
  assert.equal(summary.reason, 'max_steps'); assert.match(summary.title, /任务未完成/); assert.equal(fixture.seen.length, 3);
});

test('shell 超长输出保留尾部失败证据，结构化退出码不会被裁掉', { timeout: 15000 }, async t => {
  const root = workspace(t); setConfig({ providers: [], models: [], agent: {}, memory: { enabled: false } }); await loadAll({ reload: true }); t.after(disposePlugins);
  fs.writeFileSync(path.join(root, 'large-output.cjs'), "process.stdout.write('x'.repeat(1200000)+'\\nTAIL_FAILURE'); process.exitCode=3;");
  const result = await withRunContext({ executionRoot: root, sandboxPolicy: { mode: 'off' } }, () => executeTool(getTool('bash'), { command: 'node large-output.cjs' }, { session: { id: 'test' }, timeoutMs: 10000 }));
  assert.equal(result.exitCode, 3); assert.match(result.content, /TAIL_FAILURE/); assert.equal(result.structuredContent.truncated, true);
  assert.ok(result.content.length < 1100000); const payload = prepareToolOutput(null, result); assert.match(payload.content, /TAIL_FAILURE/); assert.match(payload.content, /"exitCode":3/);
});


test('连续工具后在正常模型请求中提醒汇报，不新增请求或伪造进展', async t => {
  const fixture = await loopFixture(t, (_, n) => n === 1
    ? { call: { name: 'read_file', args: { path: 'input.txt' } } }
    : { text: '已核对文件，内容为 stable。' });
  await fixture.run('核对 input.txt 后回复');
  assert.equal(fixture.seen.length, 2);
  const system = body => body.messages.filter(message => message.role === 'system').map(message => message.content).join('\n');
  assert.equal(system(fixture.seen[0]), system(fixture.seen[1]), '动态状态不能改变历史前的系统提示');
  assert.doesNotMatch(system(fixture.seen[1]), /# 本轮运行控制|# 进展沟通提醒/);
  assert.doesNotMatch(fixture.seen[0].messages.at(-1).content, /# 进展沟通提醒/);
  assert.match(fixture.seen[1].messages.at(-1).content, /# 进展沟通提醒/);
  assert.match(system(fixture.seen[1]), /连续 6–8 次工具调用/);
  assert.deepEqual(fixture.seen[0].tools, fixture.seen[1].tools);
  const prefix = fixture.seen[0].messages.slice(0, -1);
  assert.deepEqual(fixture.seen[1].messages.slice(0, prefix.length), prefix, '已有历史前缀完整复用');
  assert.equal(fixture.seen[0].prompt_cache_key, fixture.seen[1].prompt_cache_key);
  assert.ok(!JSON.stringify(fixture.session.messages()).includes('<runtime_context>'), '临时状态不累积进入历史');
  const replies = fixture.session.entries().filter(entry => entry.type === 'message' && entry.role === 'assistant' && entry.text);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].text, '已核对文件，内容为 stable。');
});

const contextSummary = '## Summary\n归档历史读取结果，继续当前目标。\n## Open TODOs\n完成用户当前任务。\n## Risks\n未完成最终验证。';
const overflowResponse = { status: 400, error: { code: 'context_length_exceeded', message: "This model's maximum context length is 128000 tokens. However, you requested 130000 tokens." } };

test('主循环遇到上下文 400 后压缩恢复，完整保留当前目标和磁盘历史', async t => {
  const fixture = await loopFixture(t, (body, n) => n === 1 ? overflowResponse : { text: body.stream === false ? contextSummary : '已核对结果。' });
  for (let n = 0; n < 24; n++) {
    fixture.session.append({ type: 'message', role: 'assistant', toolCalls: [{ id: 'historic-' + n, name: 'read_file', args: { path: 'input.txt' } }] });
    fixture.session.append({ type: 'message', role: 'tool', toolCallId: 'historic-' + n, content: 'HISTORICAL-' + n + ':' + 'x'.repeat(2400) });
  }
  await fixture.run('当前目标：只解释历史中的真实结果，保留此要求');
  const streams = fixture.seen.filter(body => body.stream);
  assert.equal(streams.length, 2);
  assert.equal(fixture.seen.filter(body => !body.stream).length, 1);
  assert.ok(JSON.stringify(streams[1]).length < JSON.stringify(streams[0]).length);
  assert.ok(streams[1].messages.some(row => row.content === '当前目标：只解释历史中的真实结果，保留此要求'));
  assert.ok(fixture.session.entries().some(row => row.toolCallId === 'historic-0'));
  assert.equal(fixture.session.entries().findLast(row => row.type === 'turn_end').reason, 'done');
});

test('持续上下文超限最多恢复两次，普通 400 不触发压缩恢复', async t => {
  const fixture = await loopFixture(t, () => overflowResponse);
  await fixture.run('解释这个问题');
  assert.equal(fixture.seen.length, 3);
  assert.equal(fixture.session.entries().findLast(row => row.type === 'turn_end').reason, 'context_blocked');
  assert.equal(fixture.session.entries().filter(row => row.type === 'step_end' && row.status === 'context_overflow').length, 2);
});

test('普通模型参数错误只请求一次', async t => {
  const fixture = await loopFixture(t, () => ({ status: 400, error: { message: 'invalid tool schema' } }));
  await fixture.run('解释这个问题');
  assert.equal(fixture.seen.length, 1);
  assert.equal(fixture.session.entries().findLast(row => row.type === 'turn_end').reason, 'error');
});

test('超大原始要求在发出请求前阻塞，不丢指令、不生成摘要', async t => {
  const fixture = await loopFixture(t, () => ({ text: '不应调用模型' }));
  const prompt = '用户原始要求'.repeat(30000);
  await fixture.run(prompt);
  assert.equal(fixture.seen.length, 0);
  assert.ok(fixture.session.messages().some(row => row.content === prompt));
  assert.equal(fixture.session.entries().findLast(row => row.type === 'turn_end').reason, 'context_blocked');
});

test('工具执行后的模型超限恢复不会重放已执行写入', async t => {
  const fixture = await loopFixture(t, (body, n) => n === 1 ? { call: { name: 'write_file', args: { path: 'once.txt', content: 'written once' } } } : n === 2 ? overflowResponse : { text: '写入结果已核对。' });
  await fixture.run('写入 once.txt 并说明结果');
  assert.equal(fixture.seen.filter(body => body.stream).length, 3);
  assert.equal(fs.readFileSync(path.join(fixture.root, 'once.txt'), 'utf8'), 'written once');
  assert.equal(fixture.session.entries().filter(row => row.type === 'tool_end' && row.name === 'write_file').length, 1);
  assert.equal(fixture.session.entries().findLast(row => row.type === 'turn_end').reason, 'done');
});
