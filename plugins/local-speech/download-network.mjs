import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ProxyAgent } from 'undici';
const run = promisify(execFile);

function bypassProxy(url, env) {
  const target = new URL(url);
  const noProxy = env.no_proxy ?? env.NO_PROXY ?? '';
  return noProxy.split(',').some(item => {
    const entry = item.trim().toLowerCase();
    if (!entry) return false;
    if (entry === '*') return true;
    const [host, port] = entry.replace(/^\*\./, '.').split(':');
    if (port && port !== (target.port || (target.protocol === 'https:' ? '443' : '80'))) return false;
    return target.hostname === host.replace(/^\./, '') || (host.startsWith('.') && target.hostname.endsWith(host));
  });
}
export function environmentProxy(url, env = process.env) {
  const target = new URL(url);
  if (bypassProxy(url, env)) return '';
  return target.protocol === 'https:'
    ? env.https_proxy || env.HTTPS_PROXY || env.all_proxy || env.ALL_PROXY || env.http_proxy || env.HTTP_PROXY || ''
    : env.http_proxy || env.HTTP_PROXY || env.all_proxy || env.ALL_PROXY || '';
}

// Read on every connection attempt: disabling a desktop proxy or changing the
// network must not leave an old proxy agent/pool attached to the whole install.
export async function requestProxy(url, { env = process.env, platform = process.platform, readRegistry = run } = {}) {
  const configured = environmentProxy(url, env);
  if (configured || bypassProxy(url, env) || platform !== 'win32') return configured;
  try {
    const { stdout } = await readRegistry('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { timeout: 2000, windowsHide: true, maxBuffer: 65536 });
    if (!/ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(stdout)) return '';
    const value = stdout.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i)?.[1]?.trim();
    if (!value) return '';
    const protocol = new URL(url).protocol.slice(0, -1);
    const selected = value.includes('=') ? value.split(';').map(v => v.split('=')).find(([key]) => key.trim() === protocol)?.[1]?.trim() : value;
    return selected ? (/^[a-z]+:\/\//i.test(selected) ? selected : 'http://' + selected) : '';
  } catch { return ''; }
}

export async function openDownload(url, options = {}) {
  const proxy = await requestProxy(url);
  let dispatcher;
  try {
    if (proxy) {
      if (!/^https?:\/\//i.test(proxy)) throw new Error('下载代理需要 HTTP/HTTPS 代理地址，请使用代理软件的 HTTP 或混合端口');
      const parsed = new URL(proxy);
      const token = parsed.username ? 'Basic ' + Buffer.from(decodeURIComponent(parsed.username) + ':' + decodeURIComponent(parsed.password)).toString('base64') : undefined;
      parsed.username = ''; parsed.password = '';
      dispatcher = new ProxyAgent({ uri: parsed.href, token });
    }
    const response = await fetch(url, { ...options, redirect: 'follow', ...(dispatcher ? { dispatcher } : {}) });
    return { response, close: () => dispatcher?.destroy().catch(() => {}) };
  } catch (error) { await dispatcher?.destroy().catch(() => {}); throw error; }
}

export async function pipProxyEnvironment(url, signal) {
  signal?.throwIfAborted();
  const proxy = await requestProxy(url);
  signal?.throwIfAborted();
  if (proxy && !/^https?:\/\//i.test(proxy)) throw new Error('依赖下载需要 HTTP/HTTPS 代理，请使用代理软件的 HTTP 或混合端口');
  return proxy ? { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, https_proxy: proxy, http_proxy: proxy } : {};
}
