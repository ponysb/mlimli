import crypto from 'node:crypto';

export const PROTOCOLS = [
  { id: 'openai-chat', name: 'OpenAI Chat Completions', endpoint: '/chat/completions' },
  { id: 'openai-responses', name: 'OpenAI Responses', endpoint: '/responses' },
  { id: 'anthropic', name: 'Anthropic Messages', endpoint: '/messages' },
  { id: 'gemini', name: 'Google Gemini', endpoint: '/models/{model}:generateContent' },
];

export function createId(prefix) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function keyHint(key) {
  const value = String(key ?? '');
  if (value.length < 8) return value ? '已配置' : '';
  return `${value.slice(0, 3)}…${value.slice(-4)}`;
}

export function defaultBaseUrl(protocol) {
  if (protocol === 'anthropic') return 'https://api.anthropic.com/v1';
  if (protocol === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
  return 'https://api.openai.com/v1';
}

export function normalizeProtocol(value) {
  if (value === 'mock' || PROTOCOLS.some((item) => item.id === value)) return value;
  return value === 'anthropic' ? 'anthropic' : value === 'gemini' ? 'gemini' : 'openai-chat';
}
