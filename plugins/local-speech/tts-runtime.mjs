import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { DATA_ROOT } from '../../core/paths.mjs';
import { TTS_MODEL, TTS_VOICES, QWEN_VOICES, ttsOptions } from './tts-models.mjs';
import { detectTtsHardware } from './tts-hardware.mjs';
import { installCosyVoice } from './cosyvoice-install.mjs';

const home = path.join(DATA_ROOT, 'local-tts'), source = path.dirname(fileURLToPath(import.meta.url));
const modelHome = path.join(home, TTS_MODEL.directory), receiptFile = path.join(home, 'installed.json'), settingsFile = path.join(home, 'settings.json');
let installation, installAbort, worker, idleTimer, busy = false, hardware = { eligible: false, reasons: ['正在检测电脑配置'], detecting: true }, hardwareJob;
let status = { state: 'not-installed', stage: '', error: '', fileDownloadedBytes: 0, fileTotalBytes: 0 };
let synthesisQueue = Promise.resolve(), pendingRequests = 0;
const readJSON = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
export function readTtsOptions() {
  try {
    const settings = readJSON(settingsFile);
    // The platform relay is hidden for this release. Keep existing online
    // voice preferences while using the available personal API configuration.
    if (settings.provider === 'platform') settings.provider = 'bailian';
    return ttsOptions(settings);
  } catch { return ttsOptions(); }
}
const atomicJSON = (file, value) => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(value), { mode: 0o600 }); fs.renameSync(file + '.tmp', file); };
export function localTtsReady() {
  const receipt = readJSON(receiptFile);
  return receipt.modelId === TTS_MODEL.id && receipt.platform === process.platform && receipt.arch === process.arch && receipt.metrics?.ready === true && receipt.python && fs.existsSync(receipt.python) && ['llm.pt', 'flow.pt', 'hift.pt', 'cosyvoice3.yaml', 'speech_tokenizer_v3.onnx', 'campplus.onnx'].every(name => fs.existsSync(path.join(modelHome, name)));
}
export async function checkTtsHardware() {
  hardwareJob ||= detectTtsHardware(DATA_ROOT).then(value => hardware = { ...value, detecting: false }).finally(() => { hardwareJob = null; });
  return hardwareJob;
}
checkTtsHardware().catch(() => {});
export function ttsStatus() {
  const settings = readTtsOptions(), ready = localTtsReady(), receipt = readJSON(receiptFile);
  return { ...status, state: installation ? 'installing' : ready ? 'ready' : status.state === 'error' ? 'error' : 'not-installed', ready, localReady: ready, performance: receipt.metrics?.performancePassed === false ? receipt.metrics : null, removable: [modelHome, path.join(home, 'cosyvoice-runtime'), path.join(home, 'cosyvoice-cache'), path.join(home, 'cosyvoice-source')].some(file => fs.existsSync(file)) || receipt.modelId === TTS_MODEL.id, legacyInstalled: receipt.modelId?.startsWith('kokoro-') || fs.existsSync(path.join(home, 'kokoro-int8-multi-lang-v1_0')), supported: hardware.eligible, hardware, busy, resident: Boolean(worker), model: TTS_MODEL, settings, voices: settings.provider === 'local' ? TTS_VOICES : QWEN_VOICES };
}
export function saveTtsSettings(body) {
  const previous = readTtsOptions();
  if (body.provider && body.provider !== previous.provider && body.voice === undefined) body = { ...body, voice: body.provider === 'local' ? 'default' : 'Cherry' };
  atomicJSON(settingsFile, ttsOptions({ ...previous, ...body }));
  shutdownTts();
  // Loading the 0.5B model is the largest one-time latency on the first
  // utterance. Start it as soon as local speech is selected so the next
  // request can begin streaming immediately.
  if (readTtsOptions().provider === 'local' && localTtsReady()) worker = new TtsWorker();
  return ttsStatus();
}
function removeWithinHome(file) {
  const resolved = path.resolve(file);
  if (!resolved.startsWith(path.resolve(home) + path.sep)) throw new Error('拒绝删除安装目录外的文件');
  fs.rmSync(resolved, { recursive: true, force: true });
}
export function removeTtsModel(id) {
  if (installation || busy) throw new Error('请等待安装结束或停止朗读后删除');
  if (id !== TTS_MODEL.id && id !== 'kokoro-int8-v1_0') throw new Error('未知朗读模型');
  shutdownTts();
  if (id === 'kokoro-int8-v1_0') {
    for (const name of ['kokoro-int8-multi-lang-v1_0', 'packages/72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653', 'packages/72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653.partial']) removeWithinHome(path.join(home, name));
    if (readJSON(receiptFile).modelId?.startsWith('kokoro-')) removeWithinHome(receiptFile);
  } else {
    for (const name of [TTS_MODEL.directory, 'cosyvoice-cache', 'cosyvoice-source', 'cosyvoice-runtime']) removeWithinHome(path.join(home, name));
    if (readJSON(receiptFile).modelId === TTS_MODEL.id) removeWithinHome(receiptFile);
  }
  status = { state: 'not-installed', stage: '', error: '' }; return ttsStatus();
}
export async function installTts() {
  if (installation) return ttsStatus();
  if (localTtsReady()) return ttsStatus();
  if (busy) throw new Error('请停止朗读后安装模型');
  const checked = await checkTtsHardware();
  if (!checked.eligible) throw new Error('拒绝安装：' + checked.reasons.join('；'));
  // Recheck after the awaited detection to avoid two simultaneous installers.
  if (installation) return ttsStatus();
  shutdownTts(); status = { state: 'installing', stage: '配置检测通过，准备安装 CosyVoice 3', error: '' };
  const controller = installAbort = new AbortController();
  installation = installCosyVoice({ home, modelHome, source, hardware: checked, signal: controller.signal, stage: (stage, detail = {}) => { if (!controller.signal.aborted) status = { ...status, stage, ...detail }; } }).then(prepared => {
    controller.signal.throwIfAborted();
    atomicJSON(receiptFile, { modelId: TTS_MODEL.id, platform: process.platform, arch: process.arch, ...prepared });
    status = { state: 'ready', stage: prepared.metrics.performancePassed === false ? 'CosyVoice 3 已安装，当前设备生成速度较慢' : 'CosyVoice 3 流式合成验证通过', error: '' };
    if (readTtsOptions().provider === 'local') worker = new TtsWorker();
  }).catch(error => { status = { ...status, state: 'error', error: controller.signal.aborted ? '安装已取消，已下载的数据保留，重试会自动续传' : error.message, stage: controller.signal.aborted ? '安装已取消，可重试' : '安装未完成，修复后可重试', networkState: 'idle' }; }).finally(() => { installation = undefined; installAbort = undefined; });
  return ttsStatus();
}
export async function cancelTtsInstallation() {
  installAbort?.abort(new Error('已取消安装'));
  await installation;
  return ttsStatus();
}
export class TtsWorker {
  constructor({ launch = spawn } = {}) {
    const receipt = readJSON(receiptFile); this.closed = false; this.sequence = 0;
    this.child = launch(receipt.python, ['-u', path.join(source, 'tts-worker.py'), modelHome, receipt.sourceHome, String(receipt.gpuIndex)], { windowsHide: true, env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
    this.ready = new Promise((resolve, reject) => { this.loaded = resolve; this.failed = reject; });
    this.ready.catch(() => {});
    this.timer = setTimeout(() => this.close(new Error('CosyVoice 模型加载超时')), 180000);
    this.child.stderr.on('data', () => {});
    this.child.on('error', e => this.close(e)); this.child.on('exit', () => this.close(new Error('CosyVoice 推理进程已停止')));
    createInterface({ input: this.child.stdout }).on('line', line => {
      let data; try { data = JSON.parse(line); } catch { return; }
      if (data.ready) { clearTimeout(this.timer); this.loaded(); return; }
      const task = this.task; if (!task || data.id !== task.id) return;
      task.queue = task.queue.then(async () => {
        if (data.error || data.type === 'done') {
          clearTimeout(this.timer); this.task = null;
          if (task.cancelled || data.error) task.reject(task.cancelled || new Error(data.error));
          else task.resolve();
        } else if (data.type === 'audio' && !task.cancelled) await task.onAudio(Buffer.from(data.audio, 'base64'), data.sampleRate);
      }).catch(error => this.close(error));
    });
  }
  async request(text, speed, onAudio, voice = 'default', signal) {
    await this.ready; if (this.closed) throw new Error('语音已停止');
    signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
      const id = ++this.sequence; this.task = { id, resolve, reject, onAudio, queue: Promise.resolve() };
      this.timer = setTimeout(() => this.close(new Error('CosyVoice 合成超时')), 120000);
      this.child.stdin.write(JSON.stringify({ id, text, speed, voice }) + '\n', error => { if (error) this.close(error); });
    });
  }
  cancel(reason = new Error('语音已停止')) {
    if (!this.task || this.task.cancelled || this.closed) return;
    this.task.cancelled = reason;
    this.child.stdin.write(JSON.stringify({ cancel: this.task.id }) + '\n', error => { if (error) this.close(error); });
  }
  close(error = new Error('语音已停止')) {
    if (this.closed) return; this.closed = true; clearTimeout(this.timer); this.failed(error); this.task?.reject(error); this.task = null;
    if (this.child.exitCode === null) this.child.kill(); if (worker === this) worker = null;
  }
}
export async function streamLocalTts(body, signal, onAudio) {
  const options = ttsOptions({ ...readTtsOptions(), ...body, provider: 'local' });
  if (typeof body.text !== 'string' || !body.text.trim() || [...body.text].length > 600) throw new Error('每次朗读需要 1–600 字文本');
  if (!localTtsReady()) throw new Error('请先安装并验证 CosyVoice 3');
  signal?.throwIfAborted(); pendingRequests++; busy = true; clearTimeout(idleTimer);
  const previous = synthesisQueue;
  let release; synthesisQueue = new Promise(resolve => { release = resolve; });
  let current, abort;
  try {
    await previous; signal?.throwIfAborted();
    current = worker ||= new TtsWorker();
    abort = () => current.cancel(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    await current.request(body.text, options.speed, onAudio, options.voice, signal);
  } finally {
    signal?.removeEventListener('abort', abort); release(); pendingRequests--; busy = pendingRequests > 0;
    if (!busy) { idleTimer = setTimeout(shutdownTts, 120000); idleTimer.unref(); }
  }
}
export function warmLocalTts() {
  if (readTtsOptions().provider === 'local' && localTtsReady() && !worker) {
    worker = new TtsWorker();
    clearTimeout(idleTimer); idleTimer = setTimeout(shutdownTts, 120000); idleTimer.unref();
  }
}
export function shutdownTts() { clearTimeout(idleTimer); worker?.close(); worker = null; }
