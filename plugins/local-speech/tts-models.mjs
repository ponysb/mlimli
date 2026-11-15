import qwen from '../../shared/qwen-tts.cjs';
export const TTS_MODEL = { id: 'cosyvoice3-0.5b-2512', name: 'CosyVoice 3 · 0.5B', directory: 'cosyvoice3-0.5b-2512', version: '2512', license: 'Apache-2.0', source: 'https://github.com/FunAudioLLM/CosyVoice' };
// CosyVoice 3 base models are zero-shot models. They do not contain a fixed
// speaker catalogue; these entries are backed by the reference recordings
// shipped with the official CosyVoice source package.
export const TTS_VOICES = [
  { id: 'default', name: '中文示例音色', language: '中文', gender: '女声' },
  { id: 'cross-lingual', name: '跨语言示例音色', language: '多语言', gender: '未知' }
];
export const QWEN_VOICES = qwen.VOICES;
export function ttsOptions(body = {}) {
  const provider = body.provider ?? 'bailian';
  if (!['local', 'platform', 'bailian'].includes(provider)) throw new Error('未知语音合成来源');
  const voice = body.voice ?? (provider === 'local' ? 'default' : 'Cherry');
  if (!(provider === 'local' ? TTS_VOICES : QWEN_VOICES).some(v => v.id === voice)) throw new Error('未知朗读音色');
  // CosyVoice 3 only supports speed changes in non-streaming inference.
  const speed = provider === 'local' ? 1 : body.speed ?? 1;
  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2) throw new Error('朗读语速需要在 0.5–2 倍之间');
  const region = body.region ?? 'beijing', model = body.model ?? 'qwen3-tts-flash-realtime';
  qwen.validate({ text: '测试', region, model, speed, voice: provider === 'local' ? 'Cherry' : voice });
  return { provider, voice, speed, region, model };
}
