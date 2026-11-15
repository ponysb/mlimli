import crypto from 'node:crypto';

const clip = (value, max = 1000) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export function initialCoworkerState(enabled = false) {
  return { enabled, phase: enabled ? 'listening' : 'disabled', revision: 0, decisions: [], questions: [], messages: [], tasks: [], error: '' };
}
export function parseCoworkerResponse(text) {
  const raw = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const result = JSON.parse(raw);
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('数字员工返回了无效的会议判断');
  return result;
}
export function conciseCoworkerReply(value) {
  const text = clip(value, 160);
  // Use the same monotonic prefix for streamed speech and the saved reply.
  const ends = [...text.matchAll(/[。！？!?](?:[”」"])?/g)];
  return ends.length >= 2 ? text.slice(0, ends[1].index + ends[1][0].length) : text;
}
function conversationalDirective(text, engaged) {
  if (!engaged || /如果|假设|比如|例如|要不要|先别|不要|暂不|别做|[？?]|怎么样|你觉得|我们|他们|他说|她说|原话|引用/.test(text)) return false;
  const directive = text.trim().replace(/^[“「"].*$/, '').replace(/^(?:(?:行|好|好的|嗯|那|那么|就|可以)[，,、\s]*)+/, '');
  return /^(?:(?:数字员工|魔力|小魔)[，,、\s]*)?(?:(?:你|帮我|请|麻烦你)[，,、\s]*)*(?:先|现在|直接|赶紧)?(?:做|开发|搭建|制作|生成|写|画)(?:一?个|一?版|份|一下|出|起来)?[^。！？?]{0,100}(?:原型|demo|页面|网站|应用|文件|文档|表格|报告|代码|吧|起来|出来)[。.!！\s]*$/i.test(directive);
}
// Execution needs an explicit instruction from the current human input, not an
// instruction invented by the model or quoted from an earlier task result.
export function taskAuthorized(task, inputs, { hasTask = false, engaged = false } = {}) {
  const evidence = clip(task?.evidence, 2000);
  const humanInputs = inputs.filter(item => item.kind === 'human');
  const evidenceIndex = humanInputs.findLastIndex(item => item.text.includes(evidence));
  // A follow-up may span several finalized ASR segments, so accept evidence
  // from this cognition batch unless a later segment corrects or stops it.
  const superseded = humanInputs.slice(evidenceIndex + 1).some(item => /停一下|停下来|停止|暂停|先别|不要|别执行|别做|取消任务|等一下|改成|改为|换成|换用|先不做/.test(item.text));
  return task?.explicit === true && evidence.length >= 4 && evidenceIndex >= 0 && !superseded &&
    (/数字员工|魔力|小魔|\bAI\b|你|帮我|请|开始|执行|实现|修改|创建|修复|调整/i.test(evidence) || conversationalDirective(evidence, engaged) || (hasTask && task.action === 'adjust' && /改成|改为|换成|换用|先做|优先|改一下/.test(evidence))) &&
    !/如果|假设|比如|例如|要不要|先别|不要|别执行|暂不/.test(evidence);
}

export function researchAuthorized(task, inputs, { engaged = false } = {}) {
  if (task?.kind !== 'research') return false;
  if (taskAuthorized(task, inputs)) return true;
  const evidence = clip(task.evidence, 2000), humans = inputs.filter(item => item.kind === 'human');
  const index = humans.findLastIndex(item => item.text.includes(evidence));
  return task.explicit === true && engaged && evidence.length >= 4 && index >= 0 &&
    /整理|方案|分析|对比|比较|研究|查|看|梳理|评估|思考|建议/.test(evidence) &&
    !/如果|假设|比如|例如|要不要|先别|不要|暂不/.test(evidence) &&
    !humans.slice(index + 1).some(item => /停|暂停|取消|不要|先别|等一下|改成|改为/.test(item.text));
}

export class MeetingCoworker {
  constructor({ state, infer, execute, cancelExecution, save = () => {}, debounceMs = 250, now = Date.now }) {
    this.state = state || initialCoworkerState(true);
    Object.assign(this, { infer, execute, cancelExecution, save, debounceMs, now });
    this.inputs = []; this.pending = []; this.seen = new Set(); this.closed = false;
  }
  publish() { this.save(structuredClone(this.state)); }
  cancelReply() {
    if (this.state.replyStream) this.state.replyStream.status = 'cancelled';
  }
  ingest(segments = []) {
    for (const segment of segments) {
      const key = String(segment.id);
      if (this.seen.has(key)) continue;
      this.seen.add(key); this.input(segment.text, { speaker: segment.speaker });
    }
    if (segments.length) this.preview('');
  }
  preview(text, { speaker = '参会人' } = {}) {
    if (!this.state.enabled || this.closed || this.paused) return;
    text = clip(text, 2000);
    this.state.liveInput = text ? { text, speaker, at: this.now() } : null;
    // Clear, high-confidence stop/correction phrases cancel work as soon as
    // streaming ASR recognizes them. The provisional text itself can never
    // authorize a new task; final transcript remains the authorization gate.
    const stop = /停一下|停下来|停止|暂停(?:一下)?|先别|不要(?:继续|做|执行)|别做|取消任务|等一下|先不做/.test(text);
    const correction = this.state.tasks.some(task => ['queued', 'running', 'waiting_permission', 'waiting_input'].includes(task.status)) &&
      text.length >= 5 && /改成|改为|换成|换用|先做|优先|改一下/.test(text);
    if ((stop || correction) && !this.previewInterruptActive) {
      this.previewInterruptActive = true;
      this.state.revision++;
      this.controller?.abort();
      this.cancelReply();
      // Do not re-run an older queued authorization after cancelling the
      // cognition that was processing it. The finalized correction will be
      // queued as a fresh input when ASR closes the utterance.
      this.pending = [];
      this.stopTask('识别到停止或纠正要求，已请求停止；请核对已发生操作');
    }
    this.publish();
  }
  input(text, { kind = 'human', speaker = '参会人' } = {}) {
    text = clip(text, 6000);
    if (!this.state.enabled || this.closed || this.paused || !text) return;
    const entry = { id: crypto.randomUUID(), kind, speaker, text, at: this.now() };
    if (kind === 'human') this.previewInterruptActive = false;
    this.cancelReply();
    this.inputs.push(entry); this.inputs = this.inputs.slice(-60);
    this.pending.push(entry); this.pending = this.pending.slice(-60);
    this.state.revision++;
    // Keep ordinary transcript flowing through cognition in order. Explicit
    // corrections and stop requests still fence off stale task dispatch.
    const interrupts = kind === 'human' && /停一下|停下来|停止|暂停|先别|不要继续|取消任务|等一下|改成|改为|先不做/.test(text);
    if (interrupts) this.controller?.abort();
    // A correction fences off the next tool action immediately, before slower
    // cognition decides which replacement instruction should follow.
    if (interrupts) this.stopTask('收到纠正，已请求停止；正在运行的操作需核对结果');
    if (kind === 'human') {
      this.state.messages.push({ ...entry, role: 'user', revision: this.state.revision });
      this.state.messages = this.state.messages.slice(-80);
    }
    this.publish(); this.schedule();
  }
  schedule(delay = this.debounceMs) {
    clearTimeout(this.timer);
    // The active turn's finally block schedules the queued transcript once;
    // don't wake up every debounce interval while a slow model is still busy.
    if (!this.closed && !this.paused && !this.thinking) { this.timer = setTimeout(() => this.think(), delay); this.timer.unref?.(); }
  }
  async think() {
    if (this.closed || this.paused || !this.pending.length) return;
    if (this.thinking) { this.schedule(); return; }
    this.thinking = true;
    const revision = this.state.revision, count = this.pending.length;
    const inputs = this.pending.slice(0, count), controller = new AbortController(); this.controller = controller;
    this.state.phase = 'thinking'; this.state.error = ''; this.publish();
    const lastReply = this.state.messages.findLast(item => item.role === 'assistant');
    const direct = inputs.some(item => item.kind === 'human' && (item.speaker === '会议主持人（文字）' || /数字员工|魔力|小魔|\bAI\b|[？?]|请问|能否|可以吗|怎么|为什么|是否|有没有|你觉得|你的意见|需要你|帮我|你直接/i.test(item.text)));
    const followup = lastReply && this.now() - lastReply.at < 45000 && inputs.some(item => item.kind === 'human');
    const stream = { id: crypto.randomUUID(), revision, text: '', at: this.now(), status: 'streaming' };
    let publishedLength = 0, publishedAt = 0;
    try {
      const result = await this.infer({ state: structuredClone(this.state), inputs: structuredClone(this.inputs), turnInputs: structuredClone(inputs), signal: controller.signal, onReply: text => {
        if (this.closed || controller.signal.aborted || revision !== this.state.revision || !(direct || followup)) return;
        text = conciseCoworkerReply(text);
        if (!text || text === stream.text) return;
        if (!stream.text) stream.at = this.now();
        stream.text = text; this.state.replyStream = stream;
        if (text.length - publishedLength >= 12 || /[。！？!?，,；;：:]$/.test(text) || this.now() - publishedAt >= 100) {
          publishedLength = text.length; publishedAt = this.now(); this.publish();
        }
      } });
      if (this.closed || controller.signal.aborted) return;
      // Reconsider the whole pending batch on the next turn when more speech
      // arrived; otherwise an unexecuted human instruction gets silently lost.
      const currentTurn = revision === this.state.revision;
      if (currentTurn) this.pending.splice(0, count);
      if (Array.isArray(result.decisions)) this.state.decisions = result.decisions.map(item => clip(item, 600)).filter(Boolean).slice(0, 20);
      if (Array.isArray(result.questions)) this.state.questions = result.questions.map(item => clip(item, 600)).filter(Boolean).slice(0, 20);
      const reply = conciseCoworkerReply(result.reply);
      const addressed = inputs.some(item => item.kind === 'human' && /数字员工|魔力|小魔|\bAI\b/i.test(item.text));
      const directQuestion = inputs.some(item => item.kind === 'human' && /[？?]|请问|能否|可以吗|怎么|为什么|是否|有没有|你觉得|你的意见|需要你|帮我确认/i.test(item.text));
      if (currentTurn && reply && reply !== lastReply?.text && (addressed || directQuestion || direct || followup || result.urgent === true || result.speak === true)) {
        this.state.replyStream = { ...stream, at: stream.text ? stream.at : this.now(), text: reply, status: 'done', urgent: result.urgent === true };
        this.state.messages.push({ id: stream.id, role: 'assistant', text: reply, revision, at: this.now(), urgent: result.urgent === true });
        this.state.messages = this.state.messages.slice(-80);
      } else if (this.state.replyStream?.id === stream.id) this.cancelReply();
      // Any newer input makes this cognition stale. A newer turn will be
      // processed from the accumulated transcript after this call completes.
      if (currentTurn && result.task?.action === 'stop' && taskAuthorized(result.task, inputs)) this.stopTask();
      let instruction = result.task;
      const engaged = Boolean(direct || followup);
      const running = this.state.tasks.some(task => ['queued', 'running', 'waiting_permission', 'waiting_input', 'stopping'].includes(task.status));
      // A clearly addressed imperative is itself authorization. If cognition
      // only acknowledges it, submit the human request rather than require the
      // person to repeat it. Context supplies scope, never extra permissions.
      if (currentTurn && !running && (!instruction || instruction.action === 'none')) {
        const human = inputs.findLast(item => item.kind === 'human' && conversationalDirective(item.text, engaged));
        if (human) instruction = { kind: 'execute', action: 'start', explicit: true, evidence: human.text, instruction: human.text };
      }
      const kind = instruction?.kind ?? 'execute';
      const authorized = kind === 'research'
        ? researchAuthorized(instruction, inputs, { engaged })
        : kind === 'execute' && taskAuthorized(instruction, inputs, { hasTask: this.state.tasks.length > 0, engaged });
      if (currentTurn && ['start', 'adjust'].includes(instruction?.action) && authorized) this.startTask(instruction, revision);
    } catch (error) {
      if (this.state.replyStream?.id === stream.id) this.cancelReply();
      if (!this.closed && !controller.signal.aborted) {
        this.state.error = clip(error.message); this.pending.splice(0, count);
      }
    } finally {
      this.thinking = false;
      if (!this.closed) { this.state.phase = this.paused ? 'paused' : 'listening'; this.publish(); if (this.pending.length) this.schedule(); }
    }
  }
  startTask(instruction, revision) {
    const text = clip(instruction.instruction, 6000), evidence = clip(instruction.evidence, 2000);
    const kind = instruction.kind === 'research' ? 'research' : 'execute';
    if (!text || this.state.tasks.some(task => task.evidence === evidence && (task.kind || 'execute') === kind && task.instruction === text)) return;
    this.stopTask('新任务替代了上一项工作，已请求停止');
    const task = { id: crypto.randomUUID(), kind, instruction: text, evidence, revision, status: 'queued', at: this.now() };
    this.state.tasks.push(task); this.state.tasks = this.state.tasks.slice(-30);
    const token = { cancelled: false }; this.execution = { task, token };
    const update = patch => { if (!this.closed) { Object.assign(task, patch); this.publish(); } };
    this.execution.promise = Promise.resolve().then(() => {
      if (token.cancelled || this.closed) return;
      return this.execute({ task: structuredClone(task), token, update });
    }).then(result => {
      if (token.cancelled || this.closed) return;
      const status = result?.status || 'done'; update({ status, result: clip(result?.text, 5000) });
      this.input(`任务类型：${kind}；任务状态：${status}；任务：${text}；实际结果：${task.result || '无结果，请勿声称已完成'}`, { kind: 'result', speaker: '执行引擎' });
    }).catch(error => {
      if (token.cancelled || this.closed) return;
      update({ status: 'error', result: clip(error.message) });
      this.input(`执行失败：${error.message}`, { kind: 'result', speaker: '执行引擎' });
    });
    this.publish();
  }
  requestStop() {
    this.state.revision++; this.controller?.abort(); this.pending = [];
    this.cancelReply();
    this.stopTask(); this.publish();
  }
  pause() {
    if (this.closed || this.paused) return;
    this.paused = true; clearTimeout(this.timer);
    this.requestStop(); this.state.liveInput = null;
    this.state.phase = 'paused'; this.publish();
  }
  resume() {
    if (this.closed || !this.paused) return;
    this.paused = false; this.state.phase = 'listening'; this.publish();
  }
  stopTask(reason = '已请求停止；请核对已发生操作的结果') {
    const execution = this.execution;
    if (!execution || execution.token.cancelled || ['done', 'error', 'aborted', 'blocked', 'needs_validation'].includes(execution.task.status)) return;
    execution.token.cancelled = true; execution.task.status = 'stopping'; execution.task.progress = ''; execution.task.result = reason;
    this.cancelExecution?.(execution.task);
    Promise.resolve(execution.promise).finally(() => {
      if (!this.closed) { execution.task.status = 'aborted'; this.publish(); }
    });
    this.publish();
  }
  close() {
    if (this.closed) return;
    this.stopTask('会议已结束，已请求停止后台任务');
    this.closed = true; clearTimeout(this.timer); this.controller?.abort();
    this.cancelReply();
    for (const task of this.state.tasks) if (['queued', 'running', 'waiting_permission', 'waiting_input', 'stopping'].includes(task.status)) { task.status = 'aborted'; task.result = '会议已结束，已发出停止请求；请在执行详情核对已发生的操作'; }
    this.state.phase = 'ended'; this.publish();
  }
}
