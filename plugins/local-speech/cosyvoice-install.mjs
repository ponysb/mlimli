import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { STT_CATALOG } from './catalog.mjs';
import { assetSources, sourcePolicy } from './sources.mjs';
import { downloadFile } from './download.mjs';
import { pipProxyEnvironment } from './download-network.mjs';
const SOURCE_COMMIT = '074ca6dc9e80a2f424f1f74b48bdd7d3fea531cc';
const MATCHA_COMMIT = 'dd9105b34bf2be2230f4aa1e4769fb586a3c824e';
const manifest = JSON.parse(fs.readFileSync(new URL('./cosyvoice-model-files.json', import.meta.url)));
export function runCommand(exe, args, { timeout = 1800000, env = {}, signal, onOutput = () => {} } = {}) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PIP_DISABLE_PIP_VERSION_CHECK: '1', ...env } });
    let output = ''; const collect = data => { const text = data.toString(); output = (output + text).slice(-8000); onOutput(text); };
    child.stdout.on('data', collect); child.stderr.on('data', collect);
    let failure;
    const stop = error => {
      if (failure) return; failure = error;
      // pip may spawn build helpers. Keep the installation locked until the
      // whole child tree closes, so retry/delete cannot race those writes.
      if (process.platform === 'win32') {
        const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.on('error', () => child.kill());
        killer.on('exit', () => { if (child.exitCode === null) child.kill(); });
      } else { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }
    };
    const abort = () => stop(signal.reason || new Error('已取消安装'));
    const timer = setTimeout(() => stop(new Error('CosyVoice 安装或验证超时')), timeout);
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    child.on('error', error => { cleanup(); reject(failure || error); });
    child.on('close', code => { cleanup(); failure ? reject(failure) : code === 0 ? resolve(output) : reject(new Error(output.slice(-1500) || `安装进程退出 ${code}`)); });
  });
}
export async function downloadVerified(asset, destination, progress = () => {}, options = {}) {
  const sources = asset.sources || await assetSources({ sourceURL: asset.url });
  return downloadFile({ ...asset, sources }, destination, { ...options, onProgress: progress });
}
export async function installCosyVoice({ home, modelHome, source, hardware, stage, signal }) {
  const cache = path.join(home, 'cosyvoice-cache'), runtimeHome = path.join(home, 'cosyvoice-runtime'), sourceHome = path.join(home, 'cosyvoice-source');
  const runtime = STT_CATALOG.runtimes.find(r => r.platform === hardware.platform && r.arch === 'x64');
  if (!runtime) throw new Error('没有适用于此系统的 CosyVoice 运行环境');
  const pythonFile = STT_CATALOG.files[runtime.python.sha256];
  const command = (exe, args, options = {}) => runCommand(exe, args, { ...options, signal });
  const download = async (asset, target) => {
    const label = asset.path || path.basename(target);
    stage(`下载 ${label}`, { fileDownloadedBytes: 0, fileTotalBytes: asset.size, currentSource: '', networkState: 'connecting' });
    await downloadVerified(asset, target, (done, total) => stage(`下载 ${label}`, { fileDownloadedBytes: done, fileTotalBytes: total }), { signal, onState: state => stage(state.networkState === 'retrying' ? `${label} 连接中断，正在切换备用源续传` : `下载 ${label}`, state) });
  };
  const pip = async (args, indexes = sourcePolicy.pypi.map(s => s.url)) => {
    for (let i = 0; i < indexes.length; i++) {
      const index = indexes[i];
      signal?.throwIfAborted();
      stage(`安装推理依赖 · ${new URL(index).hostname}`, { currentSource: new URL(index).hostname, networkState: 'connecting', fileDownloadedBytes: 0, fileTotalBytes: 0 });
      try {
        const env = await pipProxyEnvironment(index, signal);
        await command(python, ['-m', 'pip', 'install', '--timeout', '15', '--retries', '1', '--index-url', index, ...args], { env });
        return;
      } catch (error) {
        signal?.throwIfAborted();
        if (i + 1 === indexes.length) throw new Error('依赖下载失败，已尝试备用源。请检查网络后重试；已完成的模型下载会保留。');
      }
    }
  };
  const pythonArchive = path.join(cache, 'python.tar.gz');
  await download({ ...pythonFile, url: pythonFile.sourceURL }, pythonArchive);
  fs.mkdirSync(runtimeHome, { recursive: true });
  stage('解包独立 Python 环境');
  await command('tar', ['-xzf', pythonArchive, '-C', runtimeHome]);
  const basePython = path.join(runtimeHome, runtime.python.executable);
  const environment = path.join(runtimeHome, 'env');
  await command(basePython, ['-m', 'venv', environment]);
  const python = path.join(environment, hardware.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  for (const asset of [
    { path: 'CosyVoice 源码', url: `https://codeload.github.com/FunAudioLLM/CosyVoice/zip/${SOURCE_COMMIT}`, size: 1633232, sha256: '4e7b1ce909f97abcc8afa0a890f92ccf2839ff435c698d4f04a1ba7aa71a022f', target: sourceHome, name: 'source.zip' },
    { path: 'Matcha 依赖源码', url: `https://codeload.github.com/shivammehta25/Matcha-TTS/zip/${MATCHA_COMMIT}`, size: 525858, sha256: '75701744385a813822b2561b02562e4efe5e241d0142c21969642fcb15f61c15', target: path.join(sourceHome, 'third_party/Matcha-TTS'), name: 'matcha.zip' }
  ]) {
    const archive = path.join(cache, asset.name); await download(asset, archive);
    await command(python, [path.join(source, 'cosyvoice-unpack.py'), archive, asset.target]);
  }
  stage('安装 CUDA 推理依赖（仅写入独立环境）');
  await pip(['setuptools==75.8.0', 'wheel==0.45.1', 'numpy==1.26.4']);
  await pip(['--report', path.join(home, 'cosyvoice-torch-report.json'), 'torch==2.3.1', 'torchaudio==2.3.1'], ['https://download.pytorch.org/whl/cu121', ...sourcePolicy.pypi.map(s => s.url)]);
  await pip(['--no-build-isolation', '--report', path.join(home, 'cosyvoice-dependencies-report.json'), 'numpy==1.26.4', 'conformer==0.3.2', 'diffusers==0.29.0', 'HyperPyYAML==1.2.2', 'ruamel.yaml==0.18.6', 'inflect==7.3.1', 'librosa==0.10.2', 'lightning==2.2.4', 'modelscope==1.20.0', 'onnxruntime==1.18.0', 'openai-whisper==20231117', 'transformers==4.51.3', 'x-transformers==2.11.24', 'soundfile==0.12.1', 'omegaconf==2.3.0', 'hydra-core==1.3.2', 'torchdiffeq==0.2.4', 'wetext==0.0.4', 'gdown==5.1.0', 'rich==13.7.1', 'matplotlib==3.9.4', 'wget==3.2', 'tensorboard==2.14.0', 'protobuf==4.25.3', 'pyworld==0.3.5', 'pyarrow==18.1.0']);
  fs.mkdirSync(modelHome, { recursive: true });
  for (const asset of manifest.files) {
    const destination = path.join(modelHome, asset.path);
    if (!destination.startsWith(modelHome + path.sep)) throw new Error('模型清单路径无效');
    await download(asset, destination);
  }
  stage('中文流式合成测试（性能仅供参考）');
  const output = await command(python, [path.join(source, 'tts-worker.py'), modelHome, sourceHome, String(hardware.gpu.index), '--check'], { timeout: 600000 });
  const metrics = output.split('\n').map(line => { try { return JSON.parse(line); } catch { return null; } }).find(v => v?.ready);
  if (!metrics) throw new Error('CosyVoice 真实合成验证未通过');
  fs.writeFileSync(path.join(home, 'cosyvoice-benchmark.json'), JSON.stringify(metrics));
  return { python, sourceHome, gpuIndex: hardware.gpu.index, sourceCommit: SOURCE_COMMIT, modelRevision: manifest.revision, metrics };
}
