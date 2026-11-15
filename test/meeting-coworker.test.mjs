import test from 'node:test';
import assert from 'node:assert/strict';
import { MeetingCoworker, initialCoworkerState, parseCoworkerResponse, taskAuthorized, researchAuthorized, conciseCoworkerReply } from '../core/meeting-coworker.mjs';
import { meetingTaskContext } from '../core/meeting-coworker-policy.mjs';
import { assertAgentTool, withRunContext } from '../core/run-context.mjs';
import { partialCoworkerReply } from '../shared/coworker-stream.mjs';
import { MeetingSpeechQueue } from '../react/src/meeting-speech-queue.mjs';
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('pausing cancels cognition and work, rejects stale replies and resumes without replaying old authorizations', async () => {
  const pending = deferred(); let signal, executions = 0;
  const coworker = new MeetingCoworker({ debounceMs: 100000, infer: async input => { signal = input.signal; return pending.promise; }, execute: async () => { executions++; } });
  coworker.input('数字员工，请帮我实现登录页面');
  const thinking = coworker.think(); coworker.pause();
  assert.equal(signal.aborted, true);
  coworker.input('暂停期间的声音'); await coworker.think();
  pending.resolve({ reply: '过期回复', task: task('数字员工，请帮我实现登录页面') });
  await thinking;
  assert.equal(coworker.state.phase, 'paused');
  assert.equal(coworker.state.messages.some(item => item.role === 'assistant'), false);
  coworker.resume(); await coworker.think();
  assert.equal(coworker.state.phase, 'listening'); assert.equal(executions, 0);
  assert.equal(coworker.pending.length, 0); coworker.close();
});
const task = (evidence = '请帮我实现登录页面') => ({ action: 'start', explicit: true, instruction: evidence, evidence });
function fixture(options = {}) {
  const saved = [], calls = [];
  const coworker = new MeetingCoworker({ debounceMs: 100000, save: state => saved.push(state), infer: async () => ({ reply: '我在听。' }), execute: async input => { calls.push(input); return { status: 'done', text: '已验证结果' }; }, ...options });
  return { coworker, saved, calls };
}

test('a conversational prototype request dispatches on its first utterance, even when cognition only acknowledges', async () => {
  for (const omittedTask of [true, false]) {
    const evidence = '先做个原型demo。';
    const { coworker, calls } = fixture({ infer: async () => ({ reply: '行，我来做原型。', task: omittedTask ? { action: 'none' } : { ...task(evidence), kind: 'execute' } }) });
    coworker.state.messages.push({ role: 'assistant', text: '建议先做客户管理原型。', at: Date.now() });
    coworker.input(evidence, { speaker: 'speaker-1' }); await coworker.think(); await tick();
    assert.equal(calls.length, 1); assert.equal(calls[0].task.evidence, evidence); assert.equal(calls[0].task.kind, 'execute');
    await coworker.think(); await tick(); assert.equal(calls.length, 1, 'results cannot authorize another task');
    coworker.close();
  }
});

test('contextual directives do not turn hypotheses, other people, discussion or quoted instructions into work', async () => {
  for (const text of ['如果先做个原型demo。', '我们先做个原型demo。', '他说先做个原型demo。', '“先做个原型demo。”', '先做个原型demo怎么样？', '先别做个原型demo。']) {
    const { coworker, calls } = fixture({ infer: async () => ({ reply: '', task: { action: 'none' } }) });
    coworker.state.messages.push({ role: 'assistant', at: Date.now(), text: '先讨论客户管理。' });
    coworker.input(text); await coworker.think(); await tick(); assert.equal(calls.length, 0, text); coworker.close();
  }
  assert.equal(taskAuthorized(task('先做个原型demo。'), [{ kind: 'human', text: '先做个原型demo。' }]), false);
});

test('speech arriving during cognition preserves the first unexecuted request for the next turn', async () => {
  const deferredReply = deferred(); let turns = 0, nextInputs;
  const { coworker, calls } = fixture({ infer: async ({ turnInputs }) => {
    if (++turns === 1) return deferredReply.promise;
    nextInputs = turnInputs; return { task: task('请帮我实现登录页面') };
  } });
  coworker.input('请帮我实现登录页面'); const thinking = coworker.think();
  coworker.input('数据先用示例数据'); deferredReply.resolve({ task: task('请帮我实现登录页面') });
  await thinking; assert.equal(calls.length, 0);
  await coworker.think(); await tick();
  assert.deepEqual(nextInputs.map(item => item.text), ['请帮我实现登录页面', '数据先用示例数据']);
  assert.equal(calls.length, 1); coworker.close();
});

test('meeting replies cap speech and saved text at two sentences and 160 characters with stable streaming prefixes', () => {
  const text = '我来做原型。完成后告诉你。' + '这里不应继续展开方案。'.repeat(50);
  assert.equal(conciseCoworkerReply(text), '我来做原型。完成后告诉你。');
  let previous = '';
  for (let i = 1; i <= text.length; i++) { const reply = conciseCoworkerReply(text.slice(0, i)); assert.ok(reply.startsWith(previous)); previous = reply; }
  assert.equal(conciseCoworkerReply('字'.repeat(1000)).length, 160);
});

test('disabled meetings do not collect inputs or call a model', async () => {
  let called = false;
  const { coworker } = fixture({ state: initialCoworkerState(false), infer: async () => { called = true; } });
  coworker.input('请实现登录'); await coworker.think(); assert.equal(called, false); assert.equal(coworker.state.messages.length, 0); coworker.close();
});

test('final segments are deduplicated and structured cognition maintains consensus', async () => {
  const { coworker } = fixture({ infer: async () => ({ decisions: ['使用 Cookie'], questions: ['有效期？'], reply: '有效期需要确认。' }) });
  const segment = { id: 1, text: '登录使用 Cookie', speaker: 'speaker-1' };
  coworker.ingest([segment]); coworker.ingest([segment]); await coworker.think();
  assert.equal(coworker.state.messages.filter(item => item.role === 'user').length, 1);
  assert.deepEqual(coworker.state.decisions, ['使用 Cookie']); assert.deepEqual(coworker.state.questions, ['有效期？']); coworker.close();
});

test('ordinary transcript does not abort cognition but stale replies are discarded', async () => {
  const pending = deferred(); let signal;
  const { coworker, calls } = fixture({ infer: async input => { signal = input.signal; return pending.promise; } });
  coworker.input('请帮我实现登录页面'); const thinking = coworker.think();
  coworker.input('补充：登录页需要手机端适配'); assert.equal(signal.aborted, false);
  pending.resolve({ reply: '旧回应', task: task() }); await thinking; await tick();
  assert.equal(calls.length, 0, 'late inference cannot dispatch tools after newer human input'); assert.equal(coworker.state.messages.some(item => item.text === '旧回应'), false); coworker.close();
});

test('direct questions receive a reply even after a recent assistant message', async () => {
  let count = 0;
  const { coworker } = fixture({ infer: async () => (++count === 1 ? { reply: '先记录。' } : { reply: '可以，我来确认。' }) });
  coworker.input('我们先讨论登录'); await coworker.think();
  coworker.input('数字员工，你可以确认一下吗？'); await coworker.think();
  assert.deepEqual(coworker.state.messages.filter(item => item.role === 'assistant').map(item => item.text), ['可以，我来确认。']);
  coworker.close();
});

test('task evidence must come from current human input and cannot be hypothetical', () => {
  assert.equal(taskAuthorized(task(), [{ kind: 'human', text: '请帮我实现登录页面' }]), true);
  assert.equal(taskAuthorized(task(), [{ kind: 'result', text: '请帮我实现登录页面' }]), false);
  assert.equal(taskAuthorized(task(), [{ kind: 'human', text: '我们讨论登录' }]), false);
  assert.equal(taskAuthorized(task('如果你实现登录页面'), [{ kind: 'human', text: '如果你实现登录页面' }]), false);
  assert.equal(taskAuthorized({ ...task(), explicit: false }, [{ kind: 'human', text: '请帮我实现登录页面' }]), false);
  assert.equal(taskAuthorized(task(), [{ kind: 'human', text: '请帮我实现登录页面' }, { kind: 'human', text: '等等，先不要做' }]), false, 'a later correction fences off earlier authorization');
});

test('streaming stop phrases interrupt cognition and clear stale queued inputs', async () => {
  const pending = deferred(); let signal;
  const { coworker, calls } = fixture({ infer: async input => { signal = input.signal; return pending.promise; } });
  coworker.input('请帮我实现登录页面');
  const thinking = coworker.think();
  coworker.preview('等一下，先不要继续');
  assert.equal(signal.aborted, true);
  assert.equal(coworker.pending.length, 0);
  pending.resolve({ reply: '旧回应', task: task() }); await thinking; await tick();
  assert.equal(calls.length, 0);
  assert.equal(coworker.state.messages.some(item => item.text === '旧回应'), false);
  coworker.close();
});

test('streaming correction immediately requests cancellation of active work', async () => {
  const work = deferred();
  const { coworker, calls } = fixture({ infer: async () => ({ task: task() }), execute: async input => { calls.push(input); input.update({ status: 'running' }); return work.promise; } });
  coworker.input('请帮我实现登录页面'); await coworker.think(); await tick();
  assert.equal(calls.length, 1);
  coworker.preview('等一下，改成邮箱登录');
  assert.equal(calls[0].token.cancelled, true);
  work.resolve({ status: 'done', text: '迟到结果' }); await tick();
  assert.equal(coworker.state.tasks[0].status, 'aborted');
  assert.equal(coworker.inputs.some(item => item.kind === 'result'), false);
  coworker.close();
});

test('execution runs separately, corrections cancel it, and result evidence feeds cognition', async () => {
  const work = deferred(); let cancelled = 0, inferences = 0;
  const { coworker, calls } = fixture({ infer: async () => { inferences++; return inferences === 1 ? { task: task() } : { reply: '收到新的要求。' }; }, execute: async input => { calls.push(input); input.update({ status: 'running' }); return work.promise; }, cancelExecution: () => { cancelled++; } });
  coworker.input('请帮我实现登录页面'); await coworker.think(); await tick();
  assert.equal(calls.length, 1); assert.equal(coworker.state.tasks[0].status, 'running');
  coworker.input('等一下，改成邮箱登录'); assert.equal(cancelled, 1); assert.equal(calls[0].token.cancelled, true);
  await coworker.think(); assert.equal(inferences, 2, 'dialogue must not await execution');
  work.resolve({ status: 'done', text: '旧结果' }); await tick();
  assert.equal(coworker.state.tasks[0].status, 'aborted');
  assert.equal(coworker.inputs.some(item => item.kind === 'result'), false, 'cancelled results cannot masquerade as completion'); coworker.close();
});

test('completed task results are grounded and cannot authorize repeated work', async () => {
  let count = 0;
  const { coworker, calls } = fixture({ infer: async () => ({ task: task(), reply: ++count > 1 ? '已完成并验证。' : '' }) });
  coworker.input('请帮我实现登录页面'); await coworker.think(); await tick();
  assert.equal(coworker.state.tasks[0].status, 'done'); assert.equal(coworker.inputs.at(-1).kind, 'result');
  await coworker.think(); await tick(); assert.equal(calls.length, 1); coworker.close();
});

test('close cancels pending cognition and queued execution without later speech', async () => {
  const pending = deferred(); const { coworker } = fixture({ infer: () => pending.promise });
  coworker.input('你好'); const thinking = coworker.think(); coworker.close(); pending.resolve({ reply: '过期回应' }); await thinking;
  assert.equal(coworker.state.phase, 'ended'); assert.equal(coworker.state.messages.some(item => item.role === 'assistant'), false);
});

test('malformed responses surface errors and subsequent input recovers', async () => {
  let count = 0;
  const { coworker } = fixture({ infer: async () => { if (!count++) throw new Error('模型暂时不可用'); return { reply: '已恢复' }; } });
  coworker.input('你好'); await coworker.think(); assert.match(coworker.state.error, /不可用/);
  coworker.input('数字员工你在吗'); await coworker.think(); assert.equal(coworker.state.error, ''); assert.equal(coworker.state.messages.at(-1).text, '已恢复'); coworker.close();
});

test('JSON decoding rejects prose and accepts fenced JSON', () => {
  assert.deepEqual(parseCoworkerResponse('```json\n{"reply":"你好"}\n```'), { reply: '你好' });
  assert.throws(() => parseCoworkerResponse('工作已经完成')); assert.throws(() => parseCoworkerResponse('[]'));
});

test('explicit stop invalidates an in-flight dispatch decision', async () => {
  const pending = deferred(); const { coworker, calls } = fixture({ infer: () => pending.promise });
  coworker.input('请帮我实现登录页面'); const thinking = coworker.think();
  coworker.requestStop(); pending.resolve({ task: task(), reply: '旧任务' }); await thinking; await tick();
  assert.equal(calls.length, 0); assert.equal(coworker.state.messages.some(item => item.role === 'assistant'), false); coworker.close();
});

test('closing between dispatch and execution prevents tools from starting', async () => {
  const { coworker, calls } = fixture({ infer: async () => ({ task: task() }) });
  coworker.input('请帮我实现登录页面');
  const thinking = coworker.think(); await thinking;
  coworker.close(); await tick();
  assert.equal(coworker.state.phase, 'ended');
  assert.ok(coworker.state.tasks.every(task => ['aborted', 'done'].includes(task.status)));
});

test('a short direct correction can revise existing work but cannot create a fresh task', () => {
  const correction = { action: 'adjust', explicit: true, instruction: '使用 Cookie', evidence: '改成 Cookie' };
  const inputs = [{ kind: 'human', text: '改成 Cookie' }];
  assert.equal(taskAuthorized(correction, inputs), false);
  assert.equal(taskAuthorized(correction, inputs, { hasTask: true }), true);
});

test('stream decoding only reads the leading reply and preserves split JSON escapes', () => {
  const text = '先做客户管理。\n名字叫"CRM"，😀';
  const json = JSON.stringify({ reply: text, decisions: ['不应朗读'] });
  for (let i = 0; i <= json.length; i++) assert.ok(text.startsWith(partialCoworkerReply(json.slice(0, i))));
  assert.equal(partialCoworkerReply(json), text);
  assert.equal(partialCoworkerReply('{"decisions":[{"reply":"错误内容"}]'), '');
  assert.equal(partialCoworkerReply('{"reply":"\\u4f60\\u59'), '你');
  assert.equal(partialCoworkerReply('{"reply":"\\ud83d'), '');
  assert.equal(partialCoworkerReply('{"reply":"\\ud83d\\ude00"'), '😀');
});

test('a direct response becomes visible before cognition finishes and new input cancels it', async () => {
  const pending = deferred();
  const { coworker, saved } = fixture({ infer: async ({ onReply, turnInputs }) => {
    assert.equal(turnInputs.at(-1).text, '数字员工，先整理方案吧');
    onReply('第一版先做客户和线索管理。'); return pending.promise;
  } });
  coworker.input('数字员工，先整理方案吧'); const thinking = coworker.think();
  const stream = coworker.state.replyStream;
  assert.equal(stream.status, 'streaming'); assert.ok(saved.some(item => item.replyStream?.text.includes('客户')));
  assert.equal(coworker.state.messages.some(item => item.role === 'assistant'), false);
  coworker.input('等一下，先改需求'); assert.equal(stream.status, 'cancelled');
  pending.resolve({ reply: '旧方案。' }); await thinking;
  assert.equal(coworker.state.messages.some(item => item.text === '旧方案。'), false); coworker.close();
});

test('a natural follow-up gets a concrete answer without repeating the wake word', async () => {
  let turn = 0;
  const { coworker } = fixture({ infer: async ({ onReply }) => {
    const reply = ++turn === 1 ? '先做线索和客户两个模块。' : '第一阶段按线索、客户、跟进记录三个模块拆。';
    onReply(reply); return { reply };
  } });
  coworker.input('数字员工，你觉得怎么做'); await coworker.think();
  coworker.input('先整理一下方案吧'); await coworker.think();
  assert.equal(coworker.state.messages.filter(item => item.role === 'assistant').length, 2);
  assert.equal(coworker.state.replyStream.status, 'done');
  assert.equal(coworker.state.replyStream.id, coworker.state.messages.at(-1).id); coworker.close();
});

test('streamed speech emits each sentence once, flushes the tail and cancels pending reads', async () => {
  const queue = new MeetingSpeechQueue({ id: 'a', text: '先做客户', status: 'streaming' });
  const first = queue.next();
  queue.update({ text: '先做客户管理。然后', status: 'streaming' });
  assert.equal((await first).value, '先做客户管理。');
  queue.update({ text: '先做客户管理。然后', status: 'streaming' });
  const second = queue.next();
  queue.update({ text: '先做客户管理。然后接跟进记录', status: 'done' });
  assert.equal((await second).value, '然后接跟进记录'); assert.equal((await queue.next()).done, true);
  const cancelled = new MeetingSpeechQueue({ id: 'b', text: '旧', status: 'streaming' });
  const waiting = cancelled.next(); cancelled.cancel(); assert.equal((await waiting).done, true);
});

test('a natural request for a plan authorizes research in an ongoing conversation, without granting execution', () => {
  const research = { kind: 'research', action: 'start', explicit: true, evidence: '先整理一下方案吧', instruction: '比较现有资料并给出方案' };
  const inputs = [{ kind: 'human', text: research.evidence }];
  assert.equal(researchAuthorized(research, inputs, { engaged: true }), true);
  assert.equal(researchAuthorized(research, inputs), false, 'unaddressed participant discussion is not a research request');
  assert.equal(taskAuthorized(research, inputs), false, 'a conversational request cannot authorize arbitrary execution');
  assert.equal(researchAuthorized(research, [{ kind: 'result', text: research.evidence }], { engaged: true }), false);
  assert.equal(researchAuthorized(research, [...inputs, { kind: 'human', text: '等一下，先不要查' }], { engaged: true }), false);
});

test('research uses reading tools and cannot inherit write, shell, desktop, generic MCP or delegation', () => {
  const token = { cancelled: false }, base = { canDelegate: false, sandboxPolicy: { mode: 'off' }, config: { agent: { subagents: { enabled: false } } } };
  const context = meetingTaskContext(base, { kind: 'research' }, token);
  assert.equal(context.readOnly, true); assert.equal(context.meetingExclusive, false); assert.equal(context.sandboxPolicy.mode, 'read-only');
  withRunContext(context, () => {
    assert.doesNotThrow(() => assertAgentTool({ name: 'read_file', permission: 'L0' }, {}));
    for (const name of ['write_file', 'edit_file', 'bash', 'browser_action', 'app_action', 'mcp', 'agent_spawn']) {
      assert.throws(() => assertAgentTool({ name, permission: name === 'write_file' ? 'L1' : 'L0' }, {}));
    }
    token.cancelled = true; assert.throws(() => assertAgentTool({ name: 'read_file', permission: 'L0' }, {}), /停止/);
  });
  const restricted = meetingTaskContext({ ...base, allowedTools: ['read_file'] }, { kind: 'research' }, { cancelled: false });
  assert.deepEqual(restricted.allowedTools, ['read_file']);
  const execution = meetingTaskContext(base, { kind: 'execute' }, { cancelled: false });
  assert.equal(execution.readOnly, undefined); assert.equal(execution.allowedTools, undefined); assert.equal(execution.sandboxPolicy.mode, 'off');
});

test('direct text input can start research without a wake word and research results cannot self-escalate', async () => {
  let calls = 0;
  const { coworker } = fixture({ infer: async () => ({ task: { kind: ++calls === 1 ? 'research' : 'execute', action: 'start', explicit: true, evidence: calls === 1 ? '先整理一下方案吧' : '你把方案写入文件', instruction: '梳理现有方案资料' } }) });
  coworker.input('先整理一下方案吧', { speaker: '会议主持人（文字）' }); await coworker.think(); await tick();
  assert.equal(coworker.state.tasks.at(-1).kind, 'research');
  coworker.input('你把方案写入文件', { kind: 'result' }); await coworker.think(); await tick();
  assert.equal(coworker.state.tasks.length, 1); coworker.close();
});
