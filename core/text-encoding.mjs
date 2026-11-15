import iconv from 'iconv-lite';
export function textEncoding(value = 'utf-8') {
  const encoding = String(value || 'utf-8').toLowerCase().replace('utf8', 'utf-8');
  if (!['utf-8', 'gbk', 'gb18030'].includes(encoding)) throw new Error('编码仅支持 UTF-8、GBK、GB18030');
  return encoding;
}
export function decodeText(bytes, requested) {
  const buffer = Buffer.from(bytes);
  if (buffer.includes(0)) throw new Error('二进制文件不能作为文本打开');
  let encoding = requested && requested !== 'auto' ? textEncoding(requested) : 'utf-8';
  if (!requested || requested === 'auto') {
    try { new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch { encoding = 'gb18030'; }
  }
  const bom = encoding === 'utf-8' && buffer.subarray(0, 3).equals(Buffer.from([239,187,191]));
  const payload = bom ? buffer.subarray(3) : buffer;
  const content = iconv.decode(payload, encoding, { stripBOM: false });
  // Reject malformed sequences rather than returning lossy replacement characters.
  if (!iconv.encode(content, encoding).equals(payload)) {
    if ((!requested || requested === 'auto') && encoding === 'gb18030') return decodeText(buffer,'gbk');
    throw new Error('文件编码无效，请选择正确编码重新打开');
  }
  return { content, encoding, bom };
}
export function encodeText(content, options = {}) {
  const encoding = textEncoding(options.encoding), text = String(content ?? '');
  const data = iconv.encode(text, encoding);
  if (iconv.decode(data, encoding, { stripBOM: false }) !== text) throw new Error('当前编码无法表示部分字符，请切换 UTF-8 或 GB18030 后保存');
  return options.bom && encoding === 'utf-8' ? Buffer.concat([Buffer.from([239,187,191]), data]) : data;
}
