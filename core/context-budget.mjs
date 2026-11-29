// Conservative estimates are shared by compaction, replay and the wire request.
// These are not provider tokenizer counts; an explicit overflow recovery is still required.
export const DEFAULT_OUTPUT_TOKENS = 4096;
const IMAGE_TOKENS = 8192;
// Worker-only cache metadata uses a Symbol so JSON content cannot forge a token count.
export const cachedMediaTokens = Symbol('cachedMediaTokens');

export function estimateTextTokens(value) {
  const text = String(value ?? '');
  let ascii = text.length, bytes = 0;
  for (const chunk of text.match(/[^\x00-\x7f]+/g) || []) {
    ascii -= chunk.length;
    bytes += Buffer.byteLength(chunk, 'utf8');
  }
  return Math.ceil(ascii / 3) + bytes;
}

export function estimateValueTokens(value) {
  if (value == null) return 0;
  if (typeof value === 'string') return estimateTextTokens(value);
  if (Array.isArray(value)) return 2 + value.reduce((sum, item) => sum + estimateValueTokens(item) + 1, 0);
  if (typeof value !== 'object') return estimateTextTokens(String(value));
  if (value[cachedMediaTokens] != null) return value[cachedMediaTokens];
  if (['image', 'image_url', 'input_image'].includes(value.type)) return IMAGE_TOKENS;
  if (typeof value.inlineData?.mimeType === 'string' && value.inlineData.mimeType.startsWith('image/')) return IMAGE_TOKENS;
  return 2 + Object.entries(value).reduce((sum, [key, item]) => sum + estimateTextTokens(key) + estimateValueTokens(item) + 2, 0);
}

export function estimateMessagesTokens(messages = []) {
  return messages.reduce((sum, m) => sum + 8 + estimateValueTokens(m.content) + estimateTextTokens(m.text)
    + estimateValueTokens(m.toolCalls) + (m.media || []).filter(part => part.type === 'image').length * IMAGE_TOKENS, 0);
}

export function requestBudget(body, { contextWindow = 128000 } = {}) {
  const window = Number.isFinite(Number(contextWindow)) && Number(contextWindow) > 0 ? Math.floor(Number(contextWindow)) : 128000;
  const outputTokens = Math.max(128, Number(body.max_output_tokens || body.max_completion_tokens || body.max_tokens || body.generationConfig?.maxOutputTokens) || DEFAULT_OUTPUT_TOKENS);
  const safetyTokens = Math.max(256, Math.ceil(window * 0.05));
  const inputTokens = estimateValueTokens({ messages: body.messages, input: body.input, contents: body.contents, system: body.system, instructions: body.instructions, systemInstruction: body.systemInstruction, tools: body.tools });
  const inputLimit = Math.max(0, window - outputTokens - safetyTokens);
  return { contextWindow: window, inputTokens, outputTokens, safetyTokens, inputLimit, fits: inputTokens <= inputLimit };
}

export function contextBudgetError(budget) {
  return Object.assign(new Error(`完整模型请求超过上下文预算：输入估算 ${budget.inputTokens}，输出预留 ${budget.outputTokens}，安全余量 ${budget.safetyTokens}，窗口 ${budget.contextWindow}`),
    { code: 'CONTEXT_LENGTH_EXCEEDED', contextBudget: budget });
}

export function contextOverflow(value) {
  const text = typeof value === 'string' ? value : value?.message || '';
  if (!/context_length_exceeded|maximum context length|context (?:window|length).*(?:exceed|too (?:long|large))|(?:input|prompt)(?: is)? too long|exceed[^\n]*(?:context|token limit)/i.test(text)) return null;
  const limit = text.match(/maximum context length (?:is|of)\s*([\d,]+)/i) || text.match(/>\s*([\d,]+)\s*(?:maximum|tokens)/i);
  const requested = text.match(/requested\s*([\d,]+)\s*tokens/i);
  return { ...(limit ? { contextWindow: Number(limit[1].replaceAll(',', '')) } : {}), ...(requested ? { requestedTokens: Number(requested[1].replaceAll(',', '')) } : {}) };
}
