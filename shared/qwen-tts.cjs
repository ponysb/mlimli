const crypto = require('node:crypto');
const WebSocket = require('ws');
const ENDPOINTS = { beijing: 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime', singapore: 'wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime' };
const VOICES = [{ id: 'Cherry', name: '芊悦 · 女声' }, { id: 'Serena', name: '苏瑶 · 女声' }, { id: 'Ethan', name: '晨煦 · 男声' }, { id: 'Chelsie', name: '千雪 · 女声' }];
function validate(input) {
  if (typeof input.text !== 'string' || !input.text.trim() || [...input.text].length > 600) throw new Error('每次合成需要 1–600 字文本');
  if (!ENDPOINTS[input.region]) throw new Error('未知百炼地域');
  if (!/^qwen3-tts-flash-realtime(?:-\d{4}-\d{2}-\d{2})?$/.test(input.model)) throw new Error('仅支持 Qwen3-TTS Flash Realtime 模型');
  if (!VOICES.some(v => v.id === input.voice)) throw new Error('未知 Qwen3-TTS 音色');
  if (!Number.isFinite(input.speed) || input.speed < 0.5 || input.speed > 2) throw new Error('语速需要在 0.5–2 倍之间');
  return input;
}
function characters(text) { return [...text].reduce((n, c) => n + (/\p{Script=Han}/u.test(c) ? 2 : 1), 0); }
function price(count, per10k, multiplier = 1) {
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isFinite(per10k) || per10k < 0 || !Number.isFinite(multiplier) || multiplier <= 0) throw new Error('TTS 计价参数无效');
  const roundUp = value => value > 0 ? Math.max(1, Math.ceil(value * 1e6 - 1e-8)) / 1e6 : 0;
  const cost = roundUp(count * per10k / 10000);
  return { cost, amount: roundUp(cost * multiplier) };
}
// Exactly one upstream request. Never retry an uncertain, billable synthesis.
function synthesize(input, { signal, onAudio, onUsage = async () => {}, onMetadata = async () => {}, onDispatched = () => {}, socketFactory = (url, opts) => new WebSocket(url, opts) } = {}) {
  validate(input); signal?.throwIfAborted();
  if (!input.apiKey) throw new Error('请先配置百炼 API Key');
  return new Promise((resolve, reject) => {
    let settled = false, configured = false, sent = false, audioBytes = 0, usage = 0, responses = new Set(), queue = Promise.resolve();
    const socket = socketFactory(ENDPOINTS[input.region] + '?model=' + encodeURIComponent(input.model), { headers: { Authorization: 'Bearer ' + input.apiKey }, handshakeTimeout: 15000, maxPayload: 8 * 1024 * 1024 });
    const finish = error => {
      if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); socket.close();
      if (error) { error.dispatched = sent; error.characters = usage; error.audioBytes = audioBytes; reject(error); }
      else resolve({ characters: usage, audioBytes });
    };
    const abort = () => finish(signal.reason || new Error('语音已停止'));
    const timer = setTimeout(() => finish(new Error('百炼实时语音响应超时')), 90000);
    signal?.addEventListener('abort', abort, { once: true });
    const send = (type, fields = {}) => socket.send(JSON.stringify({ event_id: crypto.randomUUID(), type, ...fields }));
    socket.on('open', () => send('session.update', { session: { voice: input.voice, mode: 'commit', language_type: 'Auto', response_format: 'pcm', sample_rate: 24000, speech_rate: input.speed } }));
    socket.on('message', raw => {
      queue = queue.then(async () => {
        if (settled) return; const event = JSON.parse(raw.toString());
        if (event.type === 'session.created' && typeof event.session?.id === 'string') {
          await onMetadata({ upstreamSessionId: event.session.id.slice(0, 128) });
        } else if (event.type === 'session.updated' && !configured) {
          configured = true; await onDispatched(); if (settled) return; signal?.throwIfAborted(); sent = true;
          send('input_text_buffer.append', { text: input.text }); send('input_text_buffer.commit'); send('session.finish');
        } else if (event.type === 'response.audio.delta') {
          const data = Buffer.from(event.delta || '', 'base64'); audioBytes += data.length;
          if (audioBytes > 32 * 1024 * 1024) throw new Error('合成音频超出限制');
          if (data.length) await onAudio(data);
        } else if (event.type === 'response.done') {
          if (event.response?.status && event.response.status !== 'completed') throw new Error('上游语音合成未完成');
          const count = event.response?.usage?.characters, id = event.response?.id;
          if (!id || !Number.isSafeInteger(count) || count < 0 || count > characters(input.text) * 4 + 100) throw new Error('缺少有效的上游 TTS 计费字符数');
          if (!responses.has(id)) {
            if (usage + count > characters(input.text) * 4 + 100) throw new Error('累计 TTS 计费用量超出预留上限');
            responses.add(id); usage += count; await onUsage(usage); await onMetadata({ upstreamResponseId: String(id).slice(0, 128) });
          }
        } else if (event.type === 'session.finished') {
          if (!responses.size || !audioBytes) throw new Error('上游未返回完整语音和计费用量'); finish();
        } else if (event.type === 'error') {
          const error = new Error('百炼语音请求失败：' + String(event.error?.code || 'UPSTREAM_ERROR')); error.definiteFailure = audioBytes === 0; throw error;
        }
      }).catch(finish);
    });
    socket.on('error', () => finish(new Error('百炼语音连接失败，请检查地域、密钥和网络')));
    socket.on('close', () => { queue.then(() => { if (!settled) finish(new Error('百炼语音连接提前关闭')); }); });
  });
}
module.exports = { ENDPOINTS, VOICES, validate, characters, price, synthesize };
