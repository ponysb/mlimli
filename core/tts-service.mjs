import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import qwen from '../shared/qwen-tts.cjs';
import { DATA_ROOT } from './paths.mjs';
import { accountToken, accountServerUrl, accountOrganizationId } from './account.mjs';
import { getRunContext } from './run-context.mjs';
import { ttsStatus, readTtsOptions, saveTtsSettings, streamLocalTts } from '../plugins/local-speech/tts-runtime.mjs';
import { ttsOptions } from '../plugins/local-speech/tts-models.mjs';
const require = createRequire(import.meta.url);
function vault() {
  const { AsyncEntry } = require('@napi-rs/keyring');
  return new AsyncEntry('MLI Agent TTS', crypto.createHash('sha256').update(path.resolve(DATA_ROOT)).digest('hex'));
}
async function key() { try { return await vault().getPassword() || ''; } catch { return ''; } }
export async function saveTtsConfiguration(body) {
  const { apiKey, clearKey, ...fields } = body;
  const previous = readTtsOptions();
  ttsOptions({ ...previous, ...fields, ...(fields.provider && fields.provider !== previous.provider && fields.voice === undefined ? { voice: fields.provider === 'local' ? 'default' : 'Cherry' } : {}) });
  if (apiKey !== undefined && (typeof apiKey !== 'string' || apiKey.length > 512 || /[\r\n]/.test(apiKey))) throw new Error('百炼 API Key 格式无效');
  if (clearKey === true) await vault().deleteCredential();
  if (apiKey?.trim()) { try { await vault().setPassword(apiKey.trim()); } catch { throw new Error('系统凭据库不可用，无法安全保存百炼密钥'); } }
  saveTtsSettings(fields);
  return ttsServiceStatus();
}
function platformHeaders() {
  if (getRunContext()?.cloudAccount) throw new Error('此云运行环境尚未提供 TTS 账户中转');
  const token = accountToken(); if (!token) throw Object.assign(new Error('请先登录平台账户'), { status: 401 });
  return { Authorization: `Bearer ${token}`, ...(accountOrganizationId() ? { 'x-mli-organization-id': accountOrganizationId() } : {}) };
}
export async function ttsServiceStatus() {
  const value = ttsStatus(), configured = Boolean(await key()); let platform = { enabled: false }, platformError = '';
  if (value.settings.provider === 'platform') {
    try {
      const response = await fetch(accountServerUrl() + '/api/v2/tts/status', { headers: platformHeaders(), signal: AbortSignal.timeout(5000) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || data.error || '平台 TTS 读取失败');
      platform = data.data;
    } catch (error) { platformError = error.message; }
  }
  const ready = value.settings.provider === 'local' ? value.localReady : value.settings.provider === 'bailian' ? configured : platform.enabled;
  return { ...value, ready, keyConfigured: configured, platform, platformError };
}
export async function streamTts(body, signal, onEvent) {
  const saved = readTtsOptions();
  // Provider and credentials are selected in settings, never overridden by a
  // synthesis payload or by a saved message.
  const options = ttsOptions({ ...saved, voice: body.voice ?? saved.voice, speed: body.speed ?? saved.speed });
  const input = { ...options, text: body.text };
  qwen.validate({ ...input, voice: options.provider === 'local' ? 'Cherry' : options.voice });
  if (options.provider === 'local') {
    await streamLocalTts(input, signal, async (pcm, sampleRate) => onEvent({ type: 'audio', audio: pcm.toString('base64'), sampleRate }));
    await onEvent({ type: 'done' }); return;
  }
  if (options.provider === 'bailian') {
    const result = await qwen.synthesize({ ...input, apiKey: await key() }, { signal, onAudio: async data => onEvent({ type: 'audio', audio: data.toString('base64'), sampleRate: 24000 }) });
    await onEvent({ type: 'done', characters: result.characters, billingSource: 'bailian' }); return;
  }
  const response = await fetch(accountServerUrl() + '/api/v2/tts/synthesize', { method: 'POST', headers: { ...platformHeaders(), 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ text: input.text, voice: input.voice, speed: input.speed }), signal });
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error?.message || data.error || '平台 TTS 合成失败'); }
  const reader = response.body.getReader(), decoder = new TextDecoder(); let buffer = '', completed = false;
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buffer += decoder.decode(value, { stream: true }); if (buffer.length > 4 * 1024 * 1024) throw new Error('TTS 数据帧过大');
      let newline; while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline); buffer = buffer.slice(newline + 1); if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === 'error') throw new Error(event.error);
        if (event.type === 'done') completed = true;
        await onEvent(event);
      }
    }
    if (!completed) throw new Error('平台语音流提前结束');
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
