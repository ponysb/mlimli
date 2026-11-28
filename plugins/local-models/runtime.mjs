import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { downloadFile } from '../local-speech/download.mjs';
import { MODELS, modelById, controlAsset, release, catalog, validateContext, setupArgs } from './catalog.mjs';
import { detectHardware, assessHardware, diskInfo } from './hardware.mjs';
import { DEFAULT_ROUTES, validateRoutes, sourcesFor, rankSources, createDownloadGateway } from './network.mjs';

const busyStates = new Set(['checking', 'testing', 'downloading', 'installing', 'starting', 'verifying', 'pausing']);
function allocatedBytes(directory) {
  let total = 0, count = 0;
  const walk = folder => {
    if (!fs.existsSync(folder)) return;
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      if (++count > 100000) throw new Error('模型目录包含过多文件，请检查安装目录');
      if (item.isSymbolicLink()) continue;
      const file = path.join(folder, item.name);
      if (item.isDirectory()) walk(file);
      else { const stat = fs.statSync(file); total += stat.blocks == null ? stat.size : stat.blocks * 512; }
    }
  };
  walk(directory); return total;
}
async function cachedAsset(file, asset, signal) {
  if (!fs.existsSync(file) || fs.statSync(file).size !== asset.size) return false;
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) { signal.throwIfAborted(); hash.update(chunk); }
  return `sha256:${hash.digest('hex')}` === asset.digest;
}
function writeJSON(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}
export function ownedPath(root, relative) {
  if (!root || !path.isAbsolute(root) || !relative || path.isAbsolute(relative)) throw new Error('无效的安装路径');
  const candidate = path.resolve(root, relative), realRoot = fs.realpathSync(root);
  if (!candidate.startsWith(path.resolve(root) + path.sep)) throw new Error('安装路径越界');
  let current = candidate;
  while (!fs.existsSync(current)) {
    try { if (fs.lstatSync(current).isSymbolicLink()) throw new Error('安装路径包含失效链接'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    current = path.dirname(current);
  }
  const real = fs.realpathSync(current);
  if (real !== realRoot && !real.startsWith(realRoot + path.sep)) throw new Error('安装路径的符号链接指向外部目录');
  return candidate;
}
async function freePort() {
  const socket = net.createServer();
  await new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve); });
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}
export function runProcess(file, args, { cwd, env, signal, onLine = () => {}, timeoutMs = 0 } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const child = spawn(file, args, { cwd, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', ended = false;
    const stop = () => {
      if (!child.pid || ended) return;
      if (process.platform === 'win32') {
        const killer = spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
        killer.on('error', () => { try { child.kill(); } catch {} });
      } else { try { process.kill(-child.pid, 'SIGTERM'); } catch {} }
    };
    const abort = () => stop();
    signal?.addEventListener('abort', abort, { once: true });
    let expired = false;
    const timer = timeoutMs ? setTimeout(() => { expired = true; escalate(); }, timeoutMs) : undefined;
    let killTimer;
    const escalate = () => {
      stop();
      killTimer = setTimeout(() => { if (!ended && process.platform !== 'win32') { try { process.kill(-child.pid, 'SIGKILL'); } catch {} } }, 3000);
    };
    signal?.removeEventListener('abort', abort); signal?.addEventListener('abort', escalate, { once: true });
    const clean = () => { ended = true; clearTimeout(timer); clearTimeout(killTimer); signal?.removeEventListener('abort', escalate); };
    for (const [stream, name] of [[child.stdout, 'out'], [child.stderr, 'err']]) stream.on('data', bytes => {
      const text = bytes.toString('utf8');
      if (name === 'out') stdout = (stdout + text).slice(-512000); else stderr = (stderr + text).slice(-64000);
      for (const line of text.split(/[\r\n]+/).filter(Boolean)) onLine(line);
    });
    child.once('error', error => { clean(); reject(error); });
    child.once('close', code => {
      clean();
      if (signal?.aborted) return reject(signal.reason || new Error('已暂停'));
      if (expired) return reject(new Error('PolyStrata 命令超时，已停止本次操作'));
      if (code !== 0) return reject(new Error(`PolyStrata 执行失败（${code}）：${(stderr || stdout).slice(-2500)}`));
      resolve(stdout);
    });
  });
}
export function parseResult(text) {
  for (const line of String(text).trim().split('\n').reverse()) { try { const data = JSON.parse(line); if (typeof data === 'object' && data) return data; } catch {} }
  throw new Error('PolyStrata 没有返回可识别的结果，请查看部署日志');
}
function runtimeEntry(directory) {
  const candidates = [directory, ...fs.readdirSync(directory, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(directory, e.name))];
  for (const root of candidates) {
    const python = path.join(root, 'python', ...(process.platform === 'win32' ? ['python.exe'] : ['bin', 'python3']));
    if (fs.existsSync(python)) return { root, python };
  }
  throw new Error('PolyStrata 运行时缺少内置 Python，请修复运行环境');
}

export class LocalModelManager {
  constructor({ registryFile, defaultDirectory = path.join(os.homedir(), 'MLI Models'), register = async () => {}, unregister = async () => {}, hardware = detectHardware, run = runProcess, disk = diskInfo } = {}) {
    this.registryFile = registryFile; this.defaultDirectory = defaultDirectory;
    this.register = register; this.unregister = unregister; this.hardware = hardware; this.run = run; this.disk = disk;
    this.children = new Map(); this.active = null; this.gateway = null; this.closed = false;
    this.data = fs.existsSync(registryFile) ? JSON.parse(fs.readFileSync(registryFile, 'utf8')) : { version: 1, owner: crypto.randomUUID(), models: {}, routes: DEFAULT_ROUTES };
    if (this.data.version !== 1 || !this.data.owner || !this.data.models) throw new Error('自部署模型清单损坏，请检查 local-models.json');
    for (const entry of Object.values(this.data.models)) {
      if (busyStates.has(entry.state)) { entry.state = 'paused'; entry.stage = '上次操作中断，可继续部署'; }
      else if (entry.state === 'ready') { entry.state = 'stopped'; entry.stage = '服务已停止，点击启动'; }
    }
  }
  persist() { writeJSON(this.registryFile, this.data); }
  update(entry, patch) { Object.assign(entry, patch, { updatedAt: Date.now() }); this.persist(); }
  assertRoot() {
    const root = this.data.root;
    if (!root || fs.realpathSync(root) !== root) throw new Error('安装目录已移动或被链接替换');
    const marker = JSON.parse(fs.readFileSync(path.join(root, '.mli-owned.json'), 'utf8'));
    if (marker.owner !== this.data.owner) throw new Error('安装目录归属不匹配，拒绝修改');
    return root;
  }
  async status() {
    if (!this.hardwareCache || Date.now() - this.hardwareCache.time > 60000) this.hardwareCache = { time: Date.now(), value: await this.hardware() };
    const hardware = this.hardwareCache.value;
    for (const entry of Object.values(this.data.models)) {
      if (!this.active && entry.state === 'ready' && Date.now() - (entry.healthCheckedAt || 0) > 15000) {
        entry.healthCheckedAt = Date.now();
        try {
          const response = await fetch(entry.baseUrl + '/models', { headers: { Authorization: `Bearer ${entry.apiKey}` }, signal: AbortSignal.timeout(2500), redirect: 'error' });
          if (!response.ok || !(await response.json()).data?.some(model => model.id === entry.modelName)) throw new Error('模型服务已离线');
        } catch { this.update(entry, { state: 'error', stage: '服务已离线，模型文件保留', error: '无法连接已部署的模型服务，请点击启动。' }); }
      }
    }
    return { release: release.release, repository: release.repository, directory: this.data.root || '', defaultDirectory: this.defaultDirectory,
      routes: this.data.routes, hardware, busy: Boolean(this.active || this.maintenance), models: MODELS.map(model => {
        const { apiKey, ...entry } = this.data.models[model.id] || {};
        return { ...model, ...assessHardware(hardware, model), ...entry, id: model.id };
      }) };
  }
  preflight({ directory, modelIds, context = 32768 }) {
    if (!Array.isArray(modelIds) || !modelIds.length || modelIds.length > MODELS.length) throw new Error('请至少选择一个模型');
    const models = [...new Set(modelIds)].map(modelById);
    validateContext(context, models);
    if (directory && !path.isAbsolute(directory)) throw new Error('请选择绝对路径的存储目录');
    const root = this.data.root || path.join(directory || this.defaultDirectory, 'mli-polystrata');
    const disk = this.disk(root);
    if (disk.fat32) throw new Error('模型文件超过 FAT32 的 4 GB 限制，请选择 NTFS、APFS 或 ext4 磁盘');
    // Conservative peak: weights, prepared packs, archive extraction and headroom.
    if (this.data.root) this.assertRoot();
    const requiredBytes = models.reduce((sum, m) => sum + (this.data.models[m.id]?.installed ? 0 : Math.max(0, Math.max(m.downloadGB * 2, m.downloadGB + (m.prepareGB || 0)) * 1e9 - (this.data.root ? allocatedBytes(ownedPath(root, 'models/' + m.id)) : 0))), 8 * 1024 ** 3);
    if (disk.freeBytes < requiredBytes) throw new Error(`磁盘空间不足：建议预留 ${Math.ceil(requiredBytes / 1024 ** 3)} GiB，当前可用 ${Math.floor(disk.freeBytes / 1024 ** 3)} GiB`);
    return { root, disk, requiredBytes, models, context: Number(context) };
  }
  prepareRoot(root) {
    if (this.data.root) return this.assertRoot();
    if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error('目标 mli-polystrata 目录已存在且非空，请选择其他目录');
    fs.mkdirSync(root, { recursive: true });
    this.data.root = fs.realpathSync(root);
    writeJSON(path.join(this.data.root, '.mli-owned.json'), { owner: this.data.owner, repository: release.repository });
    this.persist();
    return this.data.root;
  }
  environment(entry, gateway) {
    const root = this.assertRoot(), place = ownedPath(root, `models/${entry.id}`);
    const env = { ...process.env, PYTHONNOUSERSITE: '1', PYTHONDONTWRITEBYTECODE: '1', PYTHONUNBUFFERED: '1',
      STRATA_HOME: path.join(place, 'home'), STRATA_INSTALL_DIR: path.join(place, 'install'), STRATA_DATA_DIR: path.join(place, 'data'),
      STRATA_COMPONENTS_DIR: path.join(root, 'components'), STRATA_SETTINGS_FILE: path.join(place, 'settings.json'),
      STRATA_LAUNCH_PRESET_DIR: path.join(place, 'presets'), XDG_CONFIG_HOME: path.join(place, 'config'), XDG_STATE_HOME: path.join(place, 'state'),
      XDG_DATA_HOME: path.join(place, 'xdg-data'), LOCALAPPDATA: path.join(place, 'localappdata'), APPDATA: path.join(place, 'appdata'),
      STRATA_ALLOW_UNPINNED: '0', STRATA_FEED_MODELS: '0', STRATA_SOURCE: 'huggingface', STRATA_NO_PROMPT: '1',
      STRATA_EXIT_WITH_PARENT: '1', MLI_STRATA_API_KEY: entry.apiKey,
      NO_PROXY: '127.0.0.1,localhost,::1', no_proxy: '127.0.0.1,localhost,::1',
      ...(gateway ? { HF_ENDPOINT: gateway.base, STRATA_UPDATE_FEED: gateway.feed, STRATA_POLY_PREBUILT_URL: `${gateway.base}/simplexai-labs/PolyStrata/releases/download/${release.release}/`,
        ...Object.fromEntries([['STRATA_HY4_SOURCE', 'hy4'], ].map(([key, kind]) => {
          const source = catalog.nativeSources[kind];
          return [key, `${gateway.base}/${source.repository}/resolve/${source.revision}`];
        })) } : {}) };
    for (const key of ['PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV', 'STRATA_UPDATE_TRUSTED_KEYS', 'STRATA_ALLOW_NO_ENGINE']) delete env[key];
    fs.mkdirSync(place, { recursive: true });
    return env;
  }
  log(entry, line) {
    const safe = String(line).replaceAll(entry.apiKey || '\0', '[密钥]').slice(0, 1000);
    entry.logs = [...(entry.logs || []), safe].slice(-80);
    // File progress comes from the transport; textual setup progress is retained as logs.
  }
  async ensureRuntime(entry, signal) {
    const root = this.assertRoot(), destination = ownedPath(root, 'runtime');
    let existing;
    try { existing = runtimeEntry(destination); await this.run(existing.python, ['-B', '-c', 'import ssl,venv,pip; print("ok")'], { cwd: existing.root, env: this.environment(entry), signal, timeoutMs: 30000 }); return existing; } catch (error) { signal.throwIfAborted(); }
    const asset = controlAsset(); if (!asset?.digest?.startsWith('sha256:')) throw new Error('缺少此平台已校验的运行时安装包');
    this.update(entry, { state: 'testing', stage: '测试运行时下载线路' });
    const archive = ownedPath(root, 'cache/' + asset.name);
    const ranked = await cachedAsset(archive, asset, signal) ? [] : await rankSources(sourcesFor(asset.browser_download_url, this.data.routes), { signal, onChecks: rows => this.update(entry, { sourceChecks: rows }) });
    if (!ranked.length && !await cachedAsset(archive, asset, signal)) throw new Error('运行时下载线路全部不可用，请调整网络或下载线路后继续');
    this.update(entry, { state: 'downloading', stage: '下载内置 Python 与 PolyStrata 运行时', currentFile: asset.name, progressKind: 'file' });
    await downloadFile({ ...asset, sources: ranked }, archive, { signal,
      onState: data => Object.assign(entry, data), onProgress: (done, total) => { Object.assign(entry, { fileDownloadedBytes: done, fileTotalBytes: total }); } });
    this.update(entry, { state: 'installing', stage: '安装并检测运行依赖', fileDownloadedBytes: 0, fileTotalBytes: 0 });
    const incoming = ownedPath(root, 'runtime.incoming'); fs.rmSync(incoming, { recursive: true, force: true }); fs.mkdirSync(incoming);
    const tar = process.platform === 'win32' ? 'tar.exe' : 'tar';
    const listed = await this.run(tar, ['-tf', archive], { signal, timeoutMs: 30000 });
    if (listed.split(/\r?\n/).some(name => name && (/^[\\/]|^[a-z]:/i.test(name) || name.split(/[\\/]/).includes('..')))) throw new Error('运行时归档包含不安全路径');
    await this.run(tar, ['-xf', archive, '-C', incoming], { signal, timeoutMs: 180000 });
    const fresh = runtimeEntry(incoming);
    await this.run(fresh.python, ['-B', '-c', 'import ssl,venv,pip; print("ok")'], { cwd: fresh.root, env: this.environment(entry), signal, timeoutMs: 30000 });
    signal.throwIfAborted();
    fs.rmSync(destination, { recursive: true, force: true }); fs.renameSync(incoming, destination);
    return runtimeEntry(destination);
  }
  async ensureSource(entry, signal) {
    const root = this.assertRoot(), destination = ownedPath(root, 'source');
    const stamp = path.join(destination, '.mli-source.json');
    if (fs.existsSync(stamp) && JSON.parse(fs.readFileSync(stamp, 'utf8')).commit === release.sourceCommit) return destination;
    const asset = release.sourceAsset, archive = ownedPath(root, 'cache/' + asset.name);
    const complete = await cachedAsset(archive, asset, signal);
    const sources = complete ? [] : await rankSources(sourcesFor(asset.browser_download_url, this.data.routes), { signal, timeoutMs: 20000,
      onChecks: sourceChecks => this.update(entry, { sourceChecks }) });
    if (!sources.length && !complete) throw new Error('PolyStrata 源码下载线路全部不可用');
    this.update(entry, { state: 'downloading', stage: '下载固定版本 PolyStrata', progressKind: 'file', currentFile: asset.name });
    await downloadFile({ ...asset, sources }, archive, { signal, onProgress: (fileDownloadedBytes, fileTotalBytes) => Object.assign(entry, { fileDownloadedBytes, fileTotalBytes }) });
    const incoming = ownedPath(root, 'source.incoming');
    fs.rmSync(incoming, { recursive: true, force: true }); fs.mkdirSync(incoming);
    const tar = process.platform === 'win32' ? 'tar.exe' : 'tar';
    const listing = await this.run(tar, ['-tf', archive], { signal, timeoutMs: 30000 });
    if (listing.split(/\r?\n/).some(name => name && (/^[\\/]|^[a-z]:/i.test(name) || name.split(/[\\/]/).includes('..')))) throw new Error('PolyStrata 归档包含不安全路径');
    await this.run(tar, ['-xf', archive, '-C', incoming, '--strip-components=1'], { signal, timeoutMs: 180000 });
    if (!fs.existsSync(path.join(incoming, 'terminal', 'setup.py'))) throw new Error('PolyStrata 安装源码缺失');
    writeJSON(path.join(incoming, '.mli-source.json'), { commit: release.sourceCommit });
    fs.rmSync(destination, { recursive: true, force: true }); fs.renameSync(incoming, destination);
    return destination;
  }
  spawnServer(python, args, options) { return spawn(python, args, options); }
  async installAndStart(model, entry, runtime, env, signal) {
    const source = await this.ensureSource(entry, signal);
    const place = ownedPath(this.assertRoot(), `models/${entry.id}`), app = path.join(place, 'application');
    if (!fs.existsSync(path.join(app, '.mli-source.json'))) {
      const incoming = app + '.incoming';
      fs.rmSync(incoming, { recursive: true, force: true });
      fs.cpSync(source, incoming, { recursive: true });
      fs.renameSync(incoming, app);
    }
    const terminal = path.join(app, 'terminal');
    const localEnv = { ...env, STRATA_CONTROL_INSTALL: '0', PIP_CONFIG_FILE: os.devNull, PIP_REQUIRE_VIRTUALENV: '1', PIP_DISABLE_PIP_VERSION_CHECK: '1', PIP_EXTRA_INDEX_URL: 'https://mirrors.aliyun.com/pypi/simple https://pypi.org/simple', PIP_INDEX_URL: 'https://pypi.tuna.tsinghua.edu.cn/simple', PIP_DEFAULT_TIMEOUT: '20', PIP_RETRIES: '2', PIP_CACHE_DIR: path.join(place, 'pip-cache') };
    for (const key of ['PIP_TARGET', 'PIP_PREFIX', 'PIP_USER', 'PIP_NO_INDEX', 'PYTHONHOME', 'PYTHONPATH']) delete localEnv[key];
    const venv = path.join(place, 'venv');
    if (!fs.existsSync(path.join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python3'))) {
      await this.run(runtime.python, ['-m', 'venv', '--copies', venv], { env: localEnv, signal, timeoutMs: 120000 });
    }
    const python = path.join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python3');
    localEnv.VIRTUAL_ENV = venv;
    localEnv.PATH = path.dirname(python) + path.delimiter + (localEnv.PATH || '');
    const requirementsStamp = path.join(place, 'dependencies.json');
    let dependenciesReady = false;
    try {
      await this.run(python, ['-B', '-c', 'import jinja2,yaml,regex,psutil,requests,numpy,PIL,tqdm,textual; print("ok")'], { env: localEnv, signal, timeoutMs: 30000 });
      dependenciesReady = fs.existsSync(requirementsStamp);
    } catch { signal.throwIfAborted(); }
    if (!dependenciesReady) {
      this.update(entry, { state: 'installing', stage: '补全 PolyStrata 锁定的 Python 依赖' });
      let installed = false, failure;
      for (const index of ['https://pypi.tuna.tsinghua.edu.cn/simple', 'https://mirrors.aliyun.com/pypi/simple', 'https://pypi.org/simple']) {
        try {
          await this.run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-warn-script-location', '--timeout', '20', '--retries', '2', '--index-url', index,
            '--upgrade', '-r', path.join(terminal, 'requirements.txt'), '-r', path.join(terminal, 'requirements-monitor.txt')], { env: localEnv, signal, onLine: line => this.log(entry, line) });
          localEnv.PIP_INDEX_URL = index; installed = true; break;
        } catch (error) { signal.throwIfAborted(); failure = error; }
      }
      if (!installed) throw failure;
      writeJSON(requirementsStamp, { commit: release.sourceCommit });
    }
    if (model.engine === 'strata-poly' && process.platform !== 'darwin' && env.STRATA_POLY_PREBUILT_URL && !fs.existsSync(path.join(terminal, 'engine-poly', 'BUILD.json'))) {
      const asset = release.engineAssets.find(a => a.name.includes(process.platform === 'win32' ? '-windows-x64-' : '-linux-x64-'));
      if (!asset) throw new Error('此平台没有已校验的 PolyStrata 引擎');
      const archive = ownedPath(this.assertRoot(), 'cache/' + asset.name);
      const complete = await cachedAsset(archive, asset, signal);
      const sources = complete ? [] : await rankSources(sourcesFor(asset.browser_download_url, this.data.routes), { signal, onChecks: sourceChecks => this.update(entry, { sourceChecks }) });
      if (!sources.length && !complete) throw new Error('PolyStrata 引擎下载线路全部不可用');
      await downloadFile({ ...asset, sources }, archive, { signal, onProgress: (fileDownloadedBytes, fileTotalBytes) => Object.assign(entry, { fileDownloadedBytes, fileTotalBytes }) });
      localEnv.STRATA_POLY_PREBUILT_URL = path.dirname(archive);
    }
    this.update(entry, { state: 'starting', stage: '安装 PolyStrata 引擎并准备模型' });
    // Each model owns a checkout: upstream setup writes configs and engines beside its source.
    await this.run(python, ['-B', path.join(terminal, 'setup.py'), ...setupArgs(model, { dataDir: env.STRATA_DATA_DIR, port: entry.port, context: entry.context })],
      { cwd: terminal, env: localEnv, signal, onLine: line => this.log(entry, line) });
    const configs = fs.readdirSync(terminal).filter(name => /^strata-.+\.json$/.test(name));
    if (configs.length !== 1) throw new Error('PolyStrata 未生成唯一的模型启动配置');
    const configFile = path.join(terminal, configs[0]), config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    writeJSON(configFile, { ...config, host: '127.0.0.1', port: entry.port, api_key: entry.apiKey, open_browser: false, parallel: 1 });
    signal.throwIfAborted();
    entry.processError = '';
    const child = this.spawnServer(python, ['-B', fileURLToPath(new URL('./serve.py', import.meta.url)), path.join(terminal, 'serve', 'server.py'), '--engine', 'strata', '--config', configFile, '--host', '127.0.0.1', '--port', String(entry.port)],
      { cwd: terminal, env: localEnv, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.children.set(entry.id, child);
    child.stdout.on('data', chunk => this.log(entry, chunk.toString()));
    child.stderr.on('data', chunk => this.log(entry, chunk.toString()));
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    child.once('close', code => { entry.processError = `PolyStrata 模型进程已退出（${code}）`; this.children.delete(entry.id); if (entry.state === 'ready') this.update(entry, { state: 'error', running: false, error: `模型服务退出（${code}）` }); });
    entry.running = true;
  }
  async deploy(options = {}) {
    if (this.closed || this.active || this.maintenance) throw new Error('已有自部署操作进行中，请等待完成或暂停');
    const plan = this.preflight(options), routes = validateRoutes(options.routes || this.data.routes);
    const hw = await this.hardware();
    if (!hw.supported) throw new Error(hw.reason || '本机硬件尚未通过检测');
    for (const model of plan.models) {
      const fit = assessHardware(hw, model);
      if (!fit.supported) throw new Error(`${model.name}：${fit.reasons.join('；')}`);
    }
    if (this.active || this.maintenance) throw new Error('已有自部署操作进行中');
    this.prepareRoot(plan.root); this.data.routes = routes;
    const controller = new AbortController();
    this.active = { controller, ids: plan.models.map(m => m.id), promise: null };
    for (const model of plan.models) {
      const old = this.data.models[model.id];
      this.data.models[model.id] = { ...old, id: model.id, context: plan.context, state: 'checking', stage: '等待部署', error: '', logs: [], networkBytes: 0, apiKey: old?.apiKey || crypto.randomBytes(32).toString('hex') };
    }
    this.persist();
    const operation = this.active;
    operation.promise = this.perform(plan.models, controller.signal).finally(() => { if (this.active === operation) this.active = null; this.persist(); });
    // API returns immediately. The status endpoint reports all background failures.
    operation.promise.catch(() => {});
    return { accepted: true };
  }
  async perform(models, signal) {
    let gateway, current;
    try {
      gateway = await createDownloadGateway({ routes: this.data.routes, signal,
        onChecks: ({ file, sources }) => { if (current) Object.assign(current, { currentFile: file, sourceChecks: sources }); },
        onProgress: ({ transferred = 0, ...patch }) => { if (current) { Object.assign(current, patch); current.networkBytes = (current.networkBytes || 0) + transferred; } } });
      this.gateway = gateway;
      for (const model of models) {
        signal.throwIfAborted(); current = this.data.models[model.id];
        // A single active model avoids silently exhausting the user's VRAM.
        for (const entry of Object.values(this.data.models)) if (entry.running || entry.state === 'ready') await this.stopEntry(entry);
        const runtime = await this.ensureRuntime(current, signal), env = this.environment(current, gateway);
        current.port = await freePort(); current.baseUrl = `http://127.0.0.1:${current.port}/v1`;
        this.update(current, { state: 'starting', stage: '检查 GPU、补全引擎并下载或准备模型', installed: Boolean(current.installed) });
        await this.installAndStart(model, current, runtime, env, signal);
        this.update(current, { state: 'verifying', stage: '验证本地模型 API' });
        const headers = { Authorization: `Bearer ${current.apiKey}` }, endpoint = current.baseUrl;
        let modelName;
        for (let attempt = 0; attempt < 300; attempt++) {
          signal.throwIfAborted();
          if (current.processError) throw new Error(current.processError);
          try {
            const response = await fetch(endpoint + '/models', { headers, signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]), redirect: 'error' });
            if (response.ok) { const data = await response.json(); modelName = data.data?.[0]?.id; if (typeof modelName === 'string' && modelName.trim()) break; }
          } catch { signal.throwIfAborted(); }
          await delay(1000, undefined, { signal });
        }
        if (!modelName) throw new Error('服务未返回可用模型；尚未自动添加 API 配置');
        const health = await fetch(endpoint + '/chat/completions', { method: 'POST', redirect: 'error', headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ model: modelName, messages: [{ role: 'user', content: 'Hi' }], max_tokens: 1, stream: false }), signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]) });
        if (!health.ok) throw new Error(`推理检查失败（HTTP ${health.status}），尚未自动添加 API 配置`);
        const answer = await health.json();
        if (!Array.isArray(answer.choices) || !answer.choices.length) throw new Error('推理响应格式无效，尚未自动添加 API 配置');
        signal.throwIfAborted();
        current.modelName = modelName;
        await this.register({ ...current, name: model.name, owner: this.data.owner });
        this.update(current, { state: 'ready', stage: '已部署，API 已自动配置', installed: true, running: true, error: '', currentFile: '', fileDownloadedBytes: 0, fileTotalBytes: 0 });
      }
    } catch (error) {
      if (current) {
        try { await this.stopEntry(current, false); } catch (stopError) { this.log(current, `停止失败：${stopError.message}`); }
      }
      for (const model of models) {
        const entry = this.data.models[model.id];
        if (busyStates.has(entry.state) || entry === current) this.update(entry, { state: signal.aborted ? 'paused' : 'error', stage: signal.aborted ? '已暂停，下载文件保留' : '部署失败，可继续重试', error: signal.aborted ? '' : error.message });
      }
    } finally { await gateway?.close(); this.gateway = null; }
  }
  async pause() {
    const operation = this.active; if (!operation) return { paused: false };
    for (const id of operation.ids) if (busyStates.has(this.data.models[id]?.state)) this.update(this.data.models[id], { state: 'pausing', stage: '正在停止后台任务…' });
    operation.controller.abort(new Error('用户暂停部署'));
    await operation.promise;
    return { paused: true };
  }
  async stopEntry(entry, persist = true) {
    const root = this.assertRoot();
    const child = this.children.get(entry.id);
    if (child) {
      await new Promise((resolve, reject) => {
        if (child.exitCode !== null || child.signalCode !== null) return resolve();
        const timer = setTimeout(() => reject(new Error('服务停止超时，请重试')), 20000);
        const escalation = setTimeout(() => { if (child.exitCode === null && child.signalCode === null && process.platform !== 'win32') { try { process.kill(-child.pid, 'SIGKILL'); } catch {} } }, 10000);
        escalation.unref();
        child.once('close', () => { clearTimeout(timer); clearTimeout(escalation); resolve(); });
        if (process.platform === 'win32') {
          const killer = spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
          killer.on('error', () => child.kill());
        } else { try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') reject(e); else { clearTimeout(timer); resolve(); } } }
      });
      this.children.delete(entry.id);
    }
    entry.running = false;
    if (persist) this.update(entry, { state: 'stopped', stage: '服务已停止，模型文件保留' });
  }
  async stop(id) {
    if (this.active || this.maintenance) throw new Error('请先暂停当前部署任务');
    modelById(id); const entry = this.data.models[id]; if (!entry) throw new Error('模型尚未部署');
    this.maintenance = true;
    try { await this.stopEntry(entry); return { stopped: true }; } finally { this.maintenance = false; }
  }
  async remove({ modelId, kind = 'model' }) {
    if (this.active || this.maintenance) throw new Error('请先暂停当前部署任务');
    if (!['model', 'cache', 'runtime', 'all'].includes(kind)) throw new Error('无效的清理操作');
    const root = this.assertRoot();
    if (kind === 'model') modelById(modelId);
    const entries = kind === 'model' ? [this.data.models[modelId]].filter(Boolean) : Object.values(this.data.models);
    this.maintenance = true;
    try {
    if (kind !== 'cache') for (const entry of entries) {
      if (fs.existsSync(ownedPath(root, 'runtime'))) await this.stopEntry(entry);
      if (kind === 'model' || kind === 'all') {
        await this.unregister({ ...entry, owner: this.data.owner });
        fs.rmSync(ownedPath(root, 'models/' + entry.id), { recursive: true, force: true });
        delete this.data.models[entry.id]; this.persist();
      }
    }
    if (kind === 'cache') for (const entry of entries) fs.rmSync(ownedPath(root, `models/${entry.id}/pip-cache`), { recursive: true, force: true });
    if (['cache', 'all'].includes(kind)) fs.rmSync(ownedPath(root, 'cache'), { recursive: true, force: true });
    if (kind === 'runtime') for (const entry of entries) {
      for (const item of ['application', 'application.incoming', 'venv', 'dependencies.json', 'pip-cache']) fs.rmSync(ownedPath(root, `models/${entry.id}/${item}`), { recursive: true, force: true });
    }
    if (['runtime', 'all'].includes(kind)) for (const folder of ['runtime', 'runtime.incoming', 'components', 'source', 'source.incoming']) fs.rmSync(ownedPath(root, folder), { recursive: true, force: true });
    if (kind === 'all') {
      // The user's chosen parent is never removed. Unknown files in the managed
      // root are kept too; only the known subtrees above belong to this manager.
      const modelsDir = ownedPath(root, 'models');
      if (fs.existsSync(modelsDir) && !fs.readdirSync(modelsDir).length) fs.rmdirSync(modelsDir);
      if (fs.readdirSync(root).every(name => name === '.mli-owned.json')) {
        fs.rmSync(path.join(root, '.mli-owned.json')); fs.rmdirSync(root); delete this.data.root;
      }
    }
    this.persist(); return { removed: true };
    } finally { this.maintenance = false; }
  }
  async shutdown() {
    this.closed = true; await this.pause();
    for (const entry of Object.values(this.data.models)) if (entry.state === 'ready') { try { await this.stopEntry(entry); } catch {} }
  }
}
