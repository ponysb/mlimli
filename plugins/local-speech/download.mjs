import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { openDownload } from './download-network.mjs';

async function verified(file, size, digest, signal) {
  if (!fs.existsSync(file) || (size && fs.statSync(file).size !== size)) return false;
  if (!digest) return true;
  const hash = crypto.createHash('sha256');
  for await (const data of fs.createReadStream(file)) { signal?.throwIfAborted(); hash.update(data); }
  return hash.digest('hex') === digest;
}

// Only idempotent model/package GETs use this retry policy. Paid inference does
// not use this module. Bytes from every mirror are checked against one digest.
export async function downloadFile(asset, destination, {
  signal, onProgress = () => {}, onState = () => {},
  connectTimeoutMs = 12000, idleTimeoutMs = 15000, rounds = 2,
  retryDelayMs = 500, request = openDownload,
} = {}) {
  signal?.throwIfAborted();
  const size = Number(asset.size || 0), digest = asset.sha256 || asset.digest?.replace(/^sha256:/, '');
  const sources = asset.sources?.length ? asset.sources : [{ name: '官方源', url: asset.url || asset.browser_download_url }];
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  if (await verified(destination, size, digest, signal)) { onProgress(fs.statSync(destination).size, size); return; }
  const temporary = destination + '.partial';
  if (size && fs.existsSync(temporary) && fs.statSync(temporary).size >= size) {
    if (await verified(temporary, size, digest, signal)) { fs.renameSync(temporary, destination); onProgress(size, size); return; }
    fs.rmSync(temporary, { force: true });
  }
  const failures = [];
  for (let round = 0; round < rounds; round++) {
    for (const candidate of sources) {
      signal?.throwIfAborted();
      // A connection may disappear after all bytes arrive but before EOF.
      if (size && fs.existsSync(temporary) && fs.statSync(temporary).size >= size) {
        if (await verified(temporary, size, digest, signal)) { fs.renameSync(temporary, destination); onProgress(size, size); return; }
        fs.rmSync(temporary, { force: true });
      }
      const controller = new AbortController(), abort = () => controller.abort(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
      let timer, connection, reader, descriptor, offset = fs.existsSync(temporary) ? fs.statSync(temporary).size : 0;
      const watchdog = (ms, message) => { clearTimeout(timer); timer = setTimeout(() => controller.abort(new Error(message)), ms); };
      try {
        onState({ networkState: 'connecting', currentSource: candidate.name, attempt: round + 1 });
        watchdog(connectTimeoutMs, '连接超时');
        connection = await request(candidate.url, { signal: controller.signal, headers: { 'Accept-Encoding': 'identity', ...(offset ? { Range: `bytes=${offset}-` } : {}) } });
        controller.signal.throwIfAborted();
        const response = connection.response;
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
        if (response.status === 206) {
          const range = response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
          if (!range || Number(range[1]) !== offset || (size && Number(range[3]) !== size)) throw new Error('断点范围无效');
        } else offset = 0; // Server ignores Range: replace rather than append.
        descriptor = fs.openSync(temporary, offset ? 'a' : 'w');
        let downloaded = offset;
        onProgress(downloaded, size || Number(response.headers.get('content-length') || 0) + offset);
        onState({ networkState: 'downloading', currentSource: candidate.name, attempt: round + 1 });
        reader = response.body.getReader();
        while (true) {
          watchdog(idleTimeoutMs, '网络中断或下载无响应');
          const { value, done } = await reader.read();
          controller.signal.throwIfAborted();
          if (done) break;
          if (!value.length) continue;
          downloaded += value.length;
          if (size && downloaded > size) { fs.closeSync(descriptor); descriptor = undefined; fs.rmSync(temporary, { force: true }); throw new Error('下载文件超过清单大小'); }
          fs.writeSync(descriptor, value);
          onProgress(downloaded, size || Number(response.headers.get('content-length') || 0) + offset);
        }
        clearTimeout(timer);
        fs.closeSync(descriptor); descriptor = undefined;
        if (size && downloaded !== size) throw new Error(`下载中断，已保留 ${downloaded}/${size} 字节`);
        if (!await verified(temporary, size, digest, signal)) { fs.rmSync(temporary, { force: true }); throw new Error('SHA-256 校验失败，已丢弃损坏数据'); }
        signal?.throwIfAborted();
        fs.renameSync(temporary, destination);
        onState({ networkState: 'complete', currentSource: candidate.name });
        return;
      } catch (error) {
        signal?.throwIfAborted();
        const detail = controller.signal.aborted ? controller.signal.reason?.message : error?.cause?.code || error.message;
        failures.push(`${candidate.name || '下载源'}：${detail || '连接失败'}`);
        onState({ networkState: 'retrying', currentSource: candidate.name, attempt: round + 1, detail: detail || '连接失败' });
      } finally {
        clearTimeout(timer); controller.abort();
        if (descriptor !== undefined) fs.closeSync(descriptor);
        await reader?.cancel().catch(() => {});
        if (!reader) await connection?.response.body?.cancel().catch(() => {});
        await connection?.close();
        signal?.removeEventListener('abort', abort);
      }
    }
    if (round + 1 < rounds) await delay(retryDelayMs, undefined, { signal });
  }
  throw new Error(`下载失败，已尝试备用源：${failures.slice(-sources.length).join('；')}。已保留下载进度，网络恢复后可重试。`);
}
