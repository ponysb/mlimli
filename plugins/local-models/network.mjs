import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { openDownload } from '../local-speech/download-network.mjs';
import { release, catalog } from './catalog.mjs';

export const DEFAULT_ROUTES = Object.freeze({
  github: ['https://github.com', 'https://ghfast.top/https://github.com', 'https://gh-proxy.com/https://github.com'],
  huggingface: ['https://hf-mirror.com', 'https://huggingface.co', 'https://www.modelscope.cn'],
});
export function validateRoutes(input = DEFAULT_ROUTES) {
  const result = {};
  for (const kind of ['github', 'huggingface']) {
    const values = input[kind];
    if (!Array.isArray(values) || !values.length || values.length > 6) throw new Error('每类下载线路需要 1–6 个 HTTPS 地址');
    result[kind] = [...new Set(values.map(value => {
      const url = new URL(String(value).trim());
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('下载线路必须为无凭据的 HTTPS 地址');
      return url.href.replace(/\/+$/, '');
    }))];
  }
  return result;
}
export function sourcesFor(url, routes = DEFAULT_ROUTES) {
  const parsed = new URL(url);
  if (parsed.hostname === 'github.com' && (/^\/(?:Niko1221\/Strata|simplexai-labs\/PolyStrata|astral-sh\/python-build-standalone)\/releases\/download\//.test(parsed.pathname) || parsed.pathname === new URL(release.sourceAsset.browser_download_url).pathname)) {
    return routes.github.map(base => ({ name: new URL(base).hostname, url: base + parsed.pathname }));
  }
  if (parsed.hostname === 'huggingface.co' && /^\/([a-z0-9_.-]+)\/[^/]+\/resolve\/[a-f\d]{40}\//i.test(parsed.pathname)) {
    const repository = parsed.pathname.split('/').slice(1, 3).join('/');
    if (!catalog.modelRepositories[repository] && !Object.values(catalog.nativeSources).some(s => s.repository === repository) && !/^(unsloth|Maximilian228)\//.test(repository)) throw new Error('不支持的模型仓库');
    return routes.huggingface.map(base => ({ name: new URL(base).hostname,
      url: base.includes('modelscope.cn') ? base + '/models' + parsed.pathname.replace(/\/resolve\/[a-f\d]{40}\//i, '/resolve/master/') : base + parsed.pathname }));
  }
  throw new Error('下载路径不属于 PolyStrata 的固定发布包或已支持的模型仓库');
}

// Bounded range reads test the actual asset, rather than the mirror homepage.
export async function rankSources(sources, { signal, request = openDownload, timeoutMs = 6500, sampleBytes = 65536, onChecks = () => {} } = {}) {
  const results = await Promise.all(sources.map(async source => {
    const started = performance.now();
    const controller = new AbortController(), abort = () => controller.abort(signal.reason);
    const timer = setTimeout(() => controller.abort(new Error('线路测试超时')), timeoutMs);
    let connection, reader;
    signal?.addEventListener('abort', abort, { once: true });
    try {
      signal?.throwIfAborted();
      connection = await request(source.url, { signal: controller.signal, headers: { Range: `bytes=0-${sampleBytes - 1}`, 'Accept-Encoding': 'identity' } });
      const response = connection.response, latencyMs = performance.now() - started;
      if (!response.ok || !response.body || /text\/html/i.test(response.headers.get('content-type') || '')) throw new Error(`HTTP ${response.status} 或返回了网页`);
      reader = response.body.getReader();
      let received = 0;
      while (received < sampleBytes) { const { done, value } = await reader.read(); if (done) break; received += value.length; }
      if (!received) throw new Error('未收到文件内容');
      const elapsedMs = Math.max(1, performance.now() - started);
      return { ...source, available: true, latencyMs: Math.round(latencyMs), speedBps: Math.round(Math.min(received, sampleBytes) * 1000 / elapsedMs) };
    } catch (error) {
      signal?.throwIfAborted();
      return { ...source, available: false, error: controller.signal.aborted ? '连接或读取超时' : error.message };
    } finally {
      clearTimeout(timer); controller.abort(); signal?.removeEventListener('abort', abort);
      await reader?.cancel().catch(() => {}); await connection?.close();
    }
  }));
  onChecks(results);
  return results.filter(r => r.available).sort((a, b) => b.speedBps - a.speedBps || a.latencyMs - b.latencyMs);
}

// The official Control keeps its Range ledger and verifies its pinned hashes.
// This loopback transport preserves the original repository/revision path so
// setup.file_pin still matches; a prefix in HF_ENDPOINT would break pin lookup.
export async function createDownloadGateway({ routes, signal, onChecks = () => {}, onProgress = () => {}, request = openDownload }) {
  const ranked = new Map(), failed = new Map(), sockets = new Set();
  const server = http.createServer(async (req, res) => {
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    res.on('close', () => controller.abort());
    let connection, timer, selectedSource;
    const resetIdle = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(new Error('线路读取超时')), 20000); };
    try {
      if (!['GET', 'HEAD'].includes(req.method) || req.headers.origin) throw new Error('不支持的请求');
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      let official;
      if ((/^\/(?:Niko1221\/Strata|simplexai-labs\/PolyStrata|astral-sh\/python-build-standalone)\/(?:releases\/download|archive)\//.test(pathname))) {
        if (!/^\/(?:Niko1221\/Strata|simplexai-labs\/PolyStrata|astral-sh\/python-build-standalone)\/(?:releases\/download\/[\w.+%-]+\/[\w.+%-]+|archive\/[a-f0-9]{40}\.tar\.gz)$/.test(pathname)) throw new Error('无效发布包路径');
        official = 'https://github.com' + pathname;
      } else official = 'https://huggingface.co' + pathname;
      const candidates = sourcesFor(official, routes);
      let promise = ranked.get(official);
      if (!promise) {
        promise = rankSources(candidates, { signal: controller.signal, request, onChecks: rows => onChecks({ file: pathname.split('/').pop(), sources: rows }) });
        ranked.set(official, promise);
      }
      let ordered;
      try { ordered = await promise; } catch (e) { ranked.delete(official); throw e; }
      if (!ordered.length) { ranked.delete(official); throw new Error('所有线路暂时不可用，请检查网络后继续'); }
      ordered = [...ordered].sort((a, b) => (failed.get(a.url) || 0) - (failed.get(b.url) || 0));
      const errors = [];
      for (const candidate of ordered) {
        controller.signal.throwIfAborted();
        const connecting = new AbortController();
        const connectTimer = setTimeout(() => connecting.abort(new Error('连接超时')), 12000);
        try {
          connection = await request(candidate.url, { method: req.method, signal: AbortSignal.any([controller.signal, connecting.signal]),
            headers: { 'Accept-Encoding': 'identity', ...(req.headers.range ? { Range: req.headers.range } : {}) } });
          if (!connection.response.ok || /text\/html/i.test(connection.response.headers.get('content-type') || '')) throw new Error(`HTTP ${connection.response.status}`);
          selectedSource = candidate.url;
          onProgress({ currentFile: pathname.split('/').pop(), currentSource: candidate.name, progressKind: 'transfer' });
          break;
        } catch (error) { failed.set(candidate.url, (failed.get(candidate.url) || 0) + 1); errors.push(error.message); await connection?.close(); connection = undefined; }
        finally { clearTimeout(connectTimer); }
      }
      if (!connection) throw new Error(errors.join('；'));
      const response = connection.response;
      for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
        const value = response.headers.get(name); if (value) res.setHeader(name, value);
      }
      res.writeHead(response.status);
      if (req.method === 'HEAD') { res.end(); return; }
      let bytes = Number(response.headers.get('content-range')?.match(/^bytes (\d+)-/)?.[1] || 0);
      const total = Number(response.headers.get('content-range')?.split('/')[1] || response.headers.get('content-length') || 0);
      resetIdle();
      const stream = Readable.fromWeb(response.body);
      stream.on('data', chunk => { resetIdle(); bytes += chunk.length; onProgress({ fileDownloadedBytes: bytes, fileTotalBytes: total, transferred: chunk.length }); });
      await pipeline(stream, res, { signal: controller.signal });
    } catch (error) {
      if (selectedSource) failed.set(selectedSource, (failed.get(selectedSource) || 0) + 1);
      if (!res.headersSent) { res.writeHead(502, { 'content-type': 'text/plain' }); res.end('Strata 下载线路不可用'); }
      else res.destroy(error);
      // A dropped stream is retried by Control with its exact Range ledger.
    } finally { clearTimeout(timer); controller.abort(); await connection?.close(); signal?.removeEventListener('abort', abort); }
  });
  server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, feed: `${base}/Niko1221/Strata/releases/download/${release.strataEngine.release}`,
    close: async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); } };
}
