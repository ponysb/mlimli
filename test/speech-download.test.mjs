import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import test from 'node:test';
import { downloadFile } from '../plugins/local-speech/download.mjs';
import { environmentProxy, requestProxy } from '../plugins/local-speech/download-network.mjs';
import { assetSources } from '../plugins/local-speech/sources.mjs';
import { runCommand } from '../plugins/local-speech/cosyvoice-install.mjs';

const content = Buffer.from('verified model bytes after switching networks '.repeat(128));
const digest = crypto.createHash('sha256').update(content).digest('hex');
const quick = { connectTimeoutMs: 200, idleTimeoutMs: 100, retryDelayMs: 1 };
async function fixture(context, handler) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-speech-download-'));
  const server = http.createServer(handler), sockets = new Set();
  server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  context.after(async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); fs.rmSync(directory, { recursive: true, force: true }); });
  const url = 'http://127.0.0.1:' + server.address().port;
  return { server, directory, destination: path.join(directory, 'model'), url, asset: { size: content.length, sha256: digest, sources: [{ name: 'first', url: url + '/first' }, { name: 'second', url: url + '/second' }] } };
}
// Ordinary tests deliberately bypass any proxy configured on the developer's
// machine. The CONNECT test below exercises an isolated proxy explicitly.
const direct = async (url, options) => ({ response: await fetch(url, options), close() {} });

test('TTS inherits ASR GitHub accelerators and HF mirror, with pinned revisions intact', async () => {
  const git = await assetSources({ sourceURL: 'https://codeload.github.com/FunAudioLLM/CosyVoice/zip/abcdef012345' });
  assert.equal(git.length, 3); assert.match(git[0].url, /^https:\/\/ghfast.top\/https:\/\/github.com\/FunAudioLLM\/CosyVoice\/archive\/abcdef012345.zip$/);
  assert.equal(git.at(-1).url, 'https://github.com/FunAudioLLM/CosyVoice/archive/abcdef012345.zip');
  const hf = await assetSources({ sourceURL: 'https://huggingface.co/owner/model/resolve/revision/flow.pt' });
  assert.equal(hf[0].url, 'https://hf-mirror.com/owner/model/resolve/revision/flow.pt'); assert.equal(hf.length, 2);
  const cosyvoice = await assetSources({ sourceURL: 'https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/resolve/revision/flow.pt' });
  assert.equal(cosyvoice[0].url, 'https://www.modelscope.cn/models/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/resolve/master/flow.pt');
  assert.equal(cosyvoice.length, 3);
});

test('environment and Windows proxy configuration are re-read, including NO_PROXY', async () => {
  assert.equal(environmentProxy('https://huggingface.co/file', { HTTPS_PROXY: 'http://proxy:123' }), 'http://proxy:123');
  assert.equal(environmentProxy('http://localhost/file', { HTTP_PROXY: 'http://proxy:123', NO_PROXY: 'localhost' }), '');
  assert.equal(environmentProxy('https://cdn.example.com/file', { HTTPS_PROXY: 'http://proxy:123', NO_PROXY: '.example.com' }), '');
  let enabled = true, calls = 0;
  const options = { env: { NO_PROXY: 'localhost' }, platform: 'win32', readRegistry: async () => { calls++; return { stdout: 'ProxyEnable    REG_DWORD    ' + (enabled ? '0x1' : '0x0') + '\nProxyServer    REG_SZ    http=127.0.0.1:7890;https=127.0.0.1:7891' }; } };
  assert.equal(await requestProxy('https://huggingface.co/file', options), 'http://127.0.0.1:7891'); enabled = false;
  assert.equal(await requestProxy('https://huggingface.co/file', options), ''); assert.equal(calls, 2);
});

test('a stalled body switches sources and resumes its partial bytes', async context => {
  const ranges = [], states = [];
  const f = await fixture(context, (req, res) => {
    ranges.push(req.headers.range);
    if (req.url === '/first') { res.writeHead(200, { 'content-length': content.length }); res.write(content.subarray(0, 1000)); return; }
    assert.equal(req.headers.range, 'bytes=1000-');
    res.writeHead(206, { 'content-range': `bytes 1000-${content.length - 1}/${content.length}` }); res.end(content.subarray(1000));
  });
  await downloadFile(f.asset, f.destination, { ...quick, request: direct, onState: state => states.push(state.networkState) });
  assert.deepEqual(fs.readFileSync(f.destination), content); assert.deepEqual(ranges, [undefined, 'bytes=1000-']); assert.ok(states.includes('retrying'));
  assert.equal(fs.existsSync(f.destination + '.partial'), false);
});

test('an unresponsive connection has a short deadline and advances to the backup', async context => {
  const f = await fixture(context, (req, res) => { if (req.url === '/second') res.end(content); });
  const start = Date.now(); await downloadFile(f.asset, f.destination, { ...quick, request: direct });
  assert.ok(Date.now() - start < 1500); assert.deepEqual(fs.readFileSync(f.destination), content);
});

test('a server ignoring Range restarts safely, and wrong mirror bytes never become installed', async context => {
  const f = await fixture(context, (req, res) => res.end(req.url === '/first' ? Buffer.alloc(content.length, 1) : content));
  fs.writeFileSync(f.destination + '.partial', content.subarray(0, 100));
  const states = [];
  await downloadFile(f.asset, f.destination, { ...quick, request: direct, onState: state => states.push(state) });
  assert.ok(states.some(state => state.detail?.includes('SHA-256'))); assert.deepEqual(fs.readFileSync(f.destination), content);
});

test('complete failure is bounded, preserves resumable data, and retry recovers', async context => {
  let healthy = false;
  const f = await fixture(context, (req, res) => {
    const offset = Number(req.headers.range?.match(/\d+/)?.[0] || 0);
    if (offset) res.writeHead(206, { 'content-range': `bytes ${offset}-${content.length - 1}/${content.length}` });
    else res.writeHead(200, { 'content-length': content.length });
    if (healthy) res.end(content.subarray(offset)); else res.write(content.subarray(offset, offset + 500));
  });
  await assert.rejects(downloadFile(f.asset, f.destination, { ...quick, rounds: 1, request: direct }), /已保留下载进度/);
  assert.equal(fs.existsSync(f.destination), false); assert.equal(fs.statSync(f.destination + '.partial').size, 1000);
  healthy = true; await downloadFile(f.asset, f.destination, { ...quick, request: direct }); assert.deepEqual(fs.readFileSync(f.destination), content);
});

test('cancellation releases a hung download and retains bytes for a later attempt', async context => {
  const f = await fixture(context, (_req, res) => { res.writeHead(200, { 'content-length': content.length }); res.write(content.subarray(0, 100)); });
  const abort = new AbortController();
  await assert.rejects(downloadFile(f.asset, f.destination, { ...quick, request: direct, signal: abort.signal, onProgress: n => { if (n) abort.abort(new Error('cancelled')); } }), /cancelled/);
  assert.equal(fs.statSync(f.destination + '.partial').size, 100); assert.equal(fs.existsSync(f.destination), false);
});

test('a connection lost after the final byte is completed by checksum without another request', async context => {
  let requests = 0;
  const f = await fixture(context, (_req, res) => { requests++; res.writeHead(200); res.write(content); });
  await downloadFile(f.asset, f.destination, { ...quick, request: direct });
  assert.equal(requests, 1); assert.deepEqual(fs.readFileSync(f.destination), content);
});

test('proxy disconnects reconnect through the new proxy and keep the download offset', async context => {
  const previous = { ...process.env }, keys = ['http_proxy','HTTP_PROXY','https_proxy','HTTPS_PROXY','all_proxy','ALL_PROXY','no_proxy','NO_PROXY'];
  for (const key of keys) delete process.env[key];
  context.after(() => { for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } });
  let requested = 0;
  const f = await fixture(context, (req, res) => {
    requested++;
    if (requested === 1) { res.writeHead(200, { 'content-length': content.length }); res.write(content.subarray(0, 500)); }
    else { assert.equal(req.headers.range, 'bytes=500-'); res.writeHead(206, { 'content-range': `bytes 500-${content.length - 1}/${content.length}` }); res.end(content.subarray(500)); }
  });
  const connects = [0, 0], proxies = [], sockets = new Set();
  for (let i = 0; i < 2; i++) {
    const proxy = http.createServer(); proxies.push(proxy);
    proxy.on('connect', (_req, client, head) => {
      connects[i]++; const upstream = net.connect(f.server.address().port, '127.0.0.1');
      for (const socket of [client, upstream]) { sockets.add(socket); socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket)); }
      upstream.on('connect', () => { client.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head.length) upstream.write(head); client.pipe(upstream); upstream.pipe(client); });
      client.on('close', () => upstream.destroy()); upstream.on('close', () => client.destroy());
    });
    await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  }
  context.after(async () => { for (const socket of sockets) socket.destroy(); await Promise.all(proxies.map(proxy => new Promise(resolve => proxy.close(resolve)))); });
  process.env.HTTP_PROXY = 'http://127.0.0.1:' + proxies[0].address().port;
  const asset = { ...f.asset, sources: [{ name: 'fixture origin', url: 'http://download-fixture.invalid/model' }] };
  await downloadFile(asset, f.destination, { ...quick, connectTimeoutMs: 1000, onProgress: n => { if (n >= 500) process.env.HTTP_PROXY = 'http://127.0.0.1:' + proxies[1].address().port; } });
  assert.deepEqual(fs.readFileSync(f.destination), content); assert.deepEqual(connects, [1, 1]);
});

test('cancelled installation subprocess closes before its promise settles', async () => {
  const abort = new AbortController(); let pid;
  await assert.rejects(runCommand(process.execPath, ['-e', 'console.log(process.pid);setInterval(()=>{},1000)'], { signal: abort.signal, onOutput: data => { pid = Number(data.trim()); abort.abort(new Error('cancel subprocess')); } }), /cancel subprocess/);
  assert.ok(pid > 0); assert.throws(() => process.kill(pid, 0));
});
