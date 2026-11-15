export function speechText(value) {
  return String(value || '')
    .replace(/```[^\n]*\n[\s\S]*?(?:```|$)/g, '\n')
    .replace(/~~~[^\n]*\n[\s\S]*?(?:~~~|$)/g, '\n')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/[^\s<>]+/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/[`*_~|]/g, '')
    .replace(/\bsk-[\w-]{12,}\b/g, '密钥已隐藏')
    .replace(/\n{2,}/g, '。\n')
    .replace(/([。！？.!?])。/g, '$1')
    .replace(/[ \t]+/g, ' ').trim();
}
export function speechChunks(value, limit = 220) {
  const text = speechText(value), chunks = []; let chunk = '';
  for (const character of text) {
    if (chunk.length + character.length > limit) { if (chunk.trim()) chunks.push(chunk.trim()); chunk = ''; }
    chunk += character;
    if (/[。！？!?\n]/.test(character) || (character === '.' && chunk.length > 40)) { if (chunk.trim()) chunks.push(chunk.trim()); chunk = ''; }
  }
  if (chunk.trim()) chunks.push(chunk.trim());
  return chunks;
}
