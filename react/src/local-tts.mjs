import { speechChunks } from './tts-text.mjs';
let state = { owner: null, phase: 'idle', error: '' }, active;
const listeners = new Set();
const publish = update => { state = { ...state, ...update }; for (const listener of listeners) listener(); };
export const subscribeTts = listener => { listeners.add(listener); return () => listeners.delete(listener); };
export const getTtsPlayback = () => state;
export function stopTts(owner) {
  if (owner && active?.owner !== owner) return;
  const previous = active; active = undefined;
  previous?.abort.abort();
  const close = () => previous?.context.close().catch(() => {});
  if (previous?.context.state === 'running' && previous.gains.size) {
    const now = previous.context.currentTime;
    for (const gain of previous.gains) {
      gain.gain.cancelAndHoldAtTime(now);
      gain.gain.linearRampToValueAtTime(0, now + 0.005);
    }
    setTimeout(close, 10);
  } else close();
  previous?.iterator?.return?.();
  previous?.wake(); publish({ owner: null, phase: 'idle', error: '' });
}
export async function playTts(owner, text, options = {}) {
  // Local CosyVoice prepares each segment before emitting its first PCM
  // frame. Smaller local segments reduce first-audio latency while the
  // scheduler keeps later segments queued for gap-free playback.
  const chunks = speechChunks(text, options.chunkLimit || 180);
  if (!chunks.length) { stopTts(); publish({ owner, phase: 'error', error: '这条回复没有可朗读的文字' }); return; }
  return playTtsStream(owner, chunks, options);
}
export async function playTtsStream(owner, chunks, options = {}) {
  stopTts();
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio) { publish({ owner, phase: 'error', error: '此环境暂不支持音频播放' }); return; }
  const current = { owner, abort: new AbortController(), context: new Audio({ sampleRate: 24000, latencyHint: 'interactive' }), sources: new Set(), gains: new Set(), next: 0, waiters: new Set(), iterator: chunks[Symbol.asyncIterator]?.() || chunks[Symbol.iterator]() };
  current.wake = () => { for (const resolve of current.waiters) resolve(); current.waiters.clear(); };
  const wait = () => new Promise(resolve => current.waiters.add(resolve));
  active = current; publish({ owner, phase: 'loading', error: '' });
  const schedule = async event => {
    if (active !== current) return;
    if (![8000, 16000, 22050, 24000, 44100, 48000].includes(event.sampleRate) || typeof event.audio !== 'string') throw new Error('语音流格式无效');
    const raw = atob(event.audio);
    if (!raw.length || raw.length % 2) throw new Error('语音 PCM 数据不完整');
    const buffer = current.context.createBuffer(1, raw.length / 2, event.sampleRate), channel = buffer.getChannelData(0);
    for (let index = 0; index < channel.length; index++) { let value = raw.charCodeAt(index * 2) | raw.charCodeAt(index * 2 + 1) << 8; if (value >= 32768) value -= 65536; channel[index] = value / 32768; }
    const source = current.context.createBufferSource(); source.buffer = buffer;
    if (current.next < current.context.currentTime + 0.005) current.next = current.context.currentTime + 0.08;
    // Smooth abrupt PCM boundaries and underrun restarts. Preserve the exact
    // sample timeline; inserting a delay on every frame creates audible gaps.
    if (current.context.createGain) {
      const gain = current.context.createGain(), fade = Math.min(0.002, buffer.duration / 2);
      gain.gain.setValueAtTime(0, current.next);
      gain.gain.linearRampToValueAtTime(1, current.next + fade);
      gain.gain.setValueAtTime(1, current.next + buffer.duration - fade);
      gain.gain.linearRampToValueAtTime(0, current.next + buffer.duration);
      source.connect(gain); gain.connect(current.context.destination);
      current.gains.add(gain);
      source.onended = () => { source.disconnect?.(); gain.disconnect(); current.gains.delete(gain); current.sources.delete(source); current.wake(); };
    } else source.connect(current.context.destination);
    current.sources.add(source); source.onended ||= () => { current.sources.delete(source); current.wake(); };
    source.start(current.next); current.next += buffer.duration; publish({ owner, phase: 'playing' });
    while (active === current && current.next - current.context.currentTime > 20 && current.sources.size) await wait();
  };
  try {
    await current.context.resume();
    while (active === current) {
      const item = await current.iterator.next();
      if (item.done) break;
      if (active !== current) return;
      const chunk = speechChunks(item.value, options.chunkLimit || 180).join('');
      if (!chunk) continue;
      const response = await fetch('/api/speech/tts/synthesize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: chunk, voice: options.voice, speed: options.speed }), signal: current.abort.signal });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || '语音合成失败'); }
      const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '', completed = false;
      try {
        while (active === current) {
          const { value, done } = await reader.read(); if (done) break;
          pending += decoder.decode(value, { stream: true }); if (pending.length > 4 * 1024 * 1024) throw new Error('语音数据帧过大');
          let newline; while ((newline = pending.indexOf('\n')) >= 0) {
            const line = pending.slice(0, newline); pending = pending.slice(newline + 1); if (!line) continue;
            const event = JSON.parse(line);
            if (event.type === 'audio') await schedule(event);
            else if (event.type === 'done') completed = true;
            else if (event.type === 'error') throw new Error(event.error);
          }
        }
        if (active !== current) return;
        if (!completed) throw new Error('语音流提前结束，请重试');
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    }
    while (active === current && current.sources.size) await wait();
    if (active === current) stopTts(owner);
  } catch (error) {
    if (active !== current) return;
    stopTts(owner); publish({ owner, phase: 'error', error: error.message });
  }
}
