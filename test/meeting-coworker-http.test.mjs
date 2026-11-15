import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-coworker-http-'));
process.env.MLI_AGENT_DATA_DIR = directory;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('optional meeting coworker invokes real cognition, executes tools, records evidence and stops independently', { timeout: 30000 }, async t => {
  const { speechRoute, shutdownSpeech } = await import('../core/speech.mjs');
  const { initializeRuntime, shutdownRuntime, Session, runSequence, contextForSession } = await import('../core/runtime.mjs');
  const { onEvent } = await import('../core/events.mjs');
  const { resolveRequest } = await import('../core/permissions.mjs');
  const { updateUiPreferences } = await import('../core/ui-preferences.mjs');
  let cognitionCalls = 0, executionCalls = 0, workerCalls = 0, finishCognition;
  let notifyPartial; const partialSent = new Promise(resolve => { notifyPartial = resolve; });
  const model = http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    const cognition = body.messages.some(message => message.role === 'system' && typeof message.content === 'string' && message.content.includes('只返回 JSON'));
    let delta, finish = 'stop';
    if (cognition) {
      cognitionCalls++;
      const payload = JSON.parse(body.messages.at(-1).content);
      const hasResult = payload.inputs.some(input => input.kind === 'result');
      const evidence = payload.inputs.find(input => input.kind === 'human')?.text;
      delta = { content: JSON.stringify({ reply: hasResult ? '文件已写入并核对。' : '结果文件会记录这次会议的决定。', decisions: ['输出会议结果文件'], questions: [], task: hasResult ? { action: 'none' } : { action: 'start', explicit: true, evidence, instruction: '创建 meeting-result.txt，内容为 MEETING_PROOF，然后读取核对。' } }) };
    } else {
      executionCalls++;
      const replies = body.messages.filter(message => message.role === 'tool');
      const tool = replies.length === 0 ? { name: 'write_file', args: { path: 'meeting-result.txt', content: 'MEETING_PROOF' } } : replies.length === 1 ? { name: 'read_file', args: { path: 'meeting-result.txt' } } : null;
      if (tool) { delta = { tool_calls: [{ index: 0, id: `call-${executionCalls}`, type: 'function', function: { name: tool.name, arguments: JSON.stringify(tool.args) } }] }; finish = 'tool_calls'; }
      else delta = { content: '已写入 meeting-result.txt 并读取验证 MEETING_PROOF。' };
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    if (cognition && cognitionCalls === 1) {
      const boundary = delta.content.indexOf(',"decisions"');
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: delta.content.slice(0, boundary) } }] })}\n\n`);
      notifyPartial();
      await new Promise(resolve => { finishCognition = resolve; });
      delta = { content: delta.content.slice(boundary) };
    }
    res.end(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`);
  });
  model.listen(0, '127.0.0.1'); await once(model, 'listening');
  const config = JSON.parse(fs.readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
  config.providers[0].protocol = 'openai-chat'; config.providers[0].baseUrl = `http://127.0.0.1:${model.address().port}`;
  config.memory = { enabled: false, autoLearn: false }; config.security.sandbox.mode = 'off';
  fs.writeFileSync(path.join(directory, 'config.json'), JSON.stringify(config));
  await initializeRuntime({ scheduler: false, channels: false, autoRecover: false });
  // A meeting started from the workbench inherits the shared permission mode.
  // In full-access mode its ordinary workspace writes should not fall back to
  // a fresh default-mode approval prompt.
  updateUiPreferences({ defaultPermissionMode: 'auto-all' });
  let permissionPrompts = 0;
  const remove = onEvent(event => { if (event.type === 'permission_request') { permissionPrompts++; resolveRequest(event.request.reqId, 'allow'); } });
  const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const readBody = async req => { const chunks = []; for await (const chunk of req) chunks.push(chunk); return JSON.parse(Buffer.concat(chunks).toString() || '{}'); };
  const server = http.createServer(async (req, res) => {
    try {
      const handled = await speechRoute(req, res, new URL(req.url, 'http://' + req.headers.host), { json, readBody, createWorker: () => ({ close() {}, request: async body => { workerCalls++; return { segments: body.finish ? [] : [{ id: workerCalls, text: '数字员工，请帮我创建会议结果文件', speaker: 'speaker-1', start: 0, end: 1 }], voiceprints: {}, matches: {}, partial: '', speaking: false }; } }) });
      if (!handled) json(res, 404, { error: 'not found' });
    } catch (error) { json(res, 400, { error: error.message }); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { finishCognition?.(); remove(); shutdownSpeech(); await shutdownRuntime(); server.closeAllConnections(); model.closeAllConnections(); await Promise.all([new Promise(resolve => server.close(resolve)), new Promise(resolve => model.close(resolve))]); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (route, body = {}) => fetch(base + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const plain = await (await post('/api/speech/sessions', {})).json(); assert.equal(plain.coworker, undefined);
  assert.equal((await post(`/api/speech/sessions/${plain.id}/coworker`, { text: '你好' })).status, 400);
  await post(`/api/speech/sessions/${plain.id}/finish`); assert.equal(cognitionCalls, 0);
  const meeting = await (await post('/api/speech/sessions', { coworkerEnabled: true })).json();
  assert.equal(meeting.coworker.enabled, true); assert.ok(meeting.coworker.model?.name, 'meeting exposes the bound model'); const endpoint = `/api/speech/sessions/${meeting.id}`;
  assert.equal(Session.load(meeting.coworker.sessionId).mode, 'auto-all');
  const original = Session.create('独立主聊天'); assert.notEqual(meeting.coworker.sessionId, original.id);
  const get = async () => (await fetch(base + endpoint)).json();
  const pcm = () => fetch(base + endpoint + '/pcm', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-speech-sequence': '0' }, body: Buffer.alloc(8000) });
  assert.equal((await pcm()).status, 200); assert.equal((await pcm()).status, 200);
  let state;
  await partialSent;
  for (let count = 0; count < 50; count++) { state = await get(); if (state.coworker.replyStream?.text) break; await sleep(10); }
  assert.equal(state.coworker.replyStream?.status, 'streaming', 'speech is available while the model is still generating JSON');
  assert.match(state.coworker.replyStream.text, /结果文件/);
  assert.equal(state.coworker.tasks.length, 0, 'partial JSON cannot dispatch execution');
  finishCognition();
  for (let count = 0; count < 150; count++) { state = await get(); if (state.coworker.tasks.at(-1)?.status === 'done' && cognitionCalls >= 2) break; await sleep(100); }
  assert.equal(state.coworker.tasks.at(-1)?.status, 'done', JSON.stringify(state.coworker));
  assert.equal(permissionPrompts, 0, 'meeting task must follow the configured full-access mode');
  assert.equal(fs.readFileSync(path.join(directory, 'workspace', 'meeting-result.txt'), 'utf8'), 'MEETING_PROOF');
  assert.equal(state.coworker.tasks.length, 1); assert.ok(executionCalls >= 3); assert.ok(cognitionCalls >= 2);
  assert.equal(original.entries().some(entry => entry.role === 'user'), false);
  assert.equal((await post(endpoint + '/coworker', { action: 'stop' })).status, 200);
  assert.equal((await get()).state, 'recording', 'stopping work must keep recording alive');
  assert.equal((await post(endpoint + '/coworker', { text: 'x'.repeat(6001) })).status, 400);
  const foreign = await fetch(base + endpoint + '/coworker', { method: 'POST', headers: { origin: 'https://untrusted.example', 'content-type': 'application/json' }, body: '{}' }); assert.equal(foreign.status, 403);
  // Admission protects a shared workspace in both directions.
  const a = Session.create('占用测试'), b = Session.create('主聊天测试');
  const aContext = { ...contextForSession(a), meetingExclusive: true };
  const run = runSequence(a, '只回复一句', [], { context: aContext });
  await assert.rejects(runSequence(b, '不能并发写入', []), /独占当前工作区/);
  await run;
  await post(endpoint + '/finish'); const ended = await get(); assert.equal(ended.coworker.phase, 'ended');
  const calls = cognitionCalls; await sleep(800); assert.equal(cognitionCalls, calls, 'meeting end must release inference timers');
});
