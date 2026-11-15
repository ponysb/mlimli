// Only the first top-level property may be spoken before the JSON is complete.
// Never match a nested or quoted "reply" in the meeting data.
export function partialCoworkerReply(value) {
  const match = /^\s*(?:```(?:json)?\s*)?\{\s*"reply"\s*:\s*"/i.exec(value);
  if (!match) return '';
  let encoded = '', index = match[0].length;
  for (; index < value.length; index++) {
    const character = value[index];
    if (character === '"') break;
    if (character === '\\') {
      const escape = value[index + 1];
      if (!escape) break;
      const length = escape === 'u' ? 6 : 2;
      if (index + length > value.length) break;
      encoded += value.slice(index, index + length); index += length - 1;
    } else encoded += character;
  }
  try {
    const text = JSON.parse('"' + encoded + '"');
    return /[\uD800-\uDBFF]$/.test(text) ? text.slice(0, -1) : text;
  } catch { return ''; }
}
