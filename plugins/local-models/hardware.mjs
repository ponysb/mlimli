import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { controlAsset } from './catalog.mjs';
const run = promisify(execFile);
const command = async (file, args) => { try { return (await run(file, args, { timeout: 6000, maxBuffer: 512000, windowsHide: true })).stdout; } catch { return ''; } };
export function diskInfo(directory) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || directory.includes('\0')) throw new Error('请选择绝对路径的本地目录');
  let existing = path.resolve(directory);
  while (!fs.existsSync(existing) && existing !== path.dirname(existing)) existing = path.dirname(existing);
  const stats = fs.statfsSync(existing);
  fs.accessSync(existing, fs.constants.W_OK);
  return { path: path.resolve(directory), freeBytes: Number(stats.bavail) * Number(stats.bsize), totalBytes: Number(stats.blocks) * Number(stats.bsize), fat32: Number(stats.type) === 0x4d44 };
}
export function assessHardware(hw, model) {
  const reasons = [];
  if (!hw.supported) reasons.push(hw.reason || '当前平台不支持');
  if (hw.gpu?.backend === 'hip' && model.amdSupported === false) reasons.push('此模型的 PolyStrata 引擎尚不支持 AMD');
  const archCompatible = !(model.engine === 'strata-poly' && hw.platform !== 'darwin' && hw.arch && hw.arch !== 'x64');
  if (!archCompatible) reasons.push('此 PolyStrata 引擎需要 x64 处理器');
  const compatible = archCompatible && !(hw.gpu?.backend === 'hip' && model.amdSupported === false) && !(model.nvidiaOnly && hw.gpu?.backend !== 'cuda') && !(hw.platform === 'darwin' && model.macSupported === false);
  if (model.nvidiaOnly && hw.gpu?.backend !== 'cuda') reasons.push('此量化版本仅支持 NVIDIA CUDA 显卡');
  if (hw.platform === 'darwin' && model.macSupported === false) reasons.push('当前 PolyStrata 版本未为 macOS 提供此模型的安装支持');
  if (hw.memoryGB < model.ramGB) reasons.push(`建议至少 ${model.ramGB} GB 内存，当前 ${hw.memoryGB} GB`);
  if (hw.gpu?.memoryGB != null && hw.gpu.memoryGB < model.vramGB && hw.platform !== 'darwin') reasons.push(`建议至少 ${model.vramGB} GB 显存`);
  return { supported: hw.supported && compatible, recommended: hw.supported && compatible && reasons.length === 0, reasons };
}
export async function detectHardware() {
  const platform = process.platform, arch = process.arch;
  const hw = { platform, arch, cpu: os.cpus()[0]?.model || arch, cores: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 1024 ** 3), availableGB: Math.round(os.freemem() / 1024 ** 3), gpu: null,
    supported: Boolean(controlAsset()), reason: '', dependencies: [] };
  if (platform === 'darwin') {
    const version = (await command('sw_vers', ['-productVersion'])).trim();
    hw.osVersion = version;
    hw.supported = arch === 'arm64' && Number(version.split('.')[0]) >= 15;
    hw.gpu = arch === 'arm64' ? { name: 'Apple Silicon · 统一内存', memoryGB: hw.memoryGB, backend: 'metal' } : null;
    if (!hw.supported) hw.reason = 'PolyStrata Mac 运行时需要 Apple Silicon 和 macOS 15 或更新版本';
  } else {
    const nvidia = await command('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits']);
    if (nvidia.trim()) {
      const [name, memory, driver] = nvidia.trim().split('\n')[0].split(',').map(s => s.trim());
      hw.gpu = { name, memoryGB: Math.round(Number(memory) / 1024), driver, backend: 'cuda' };
      if (Number(driver?.split('.')[0]) < 580) { hw.supported = false; hw.reason = '此固定版本的 CUDA 包需要 NVIDIA 580 或更新驱动，请先更新驱动'; }
    } else {
      const raw = platform === 'win32'
        ? await command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion | ConvertTo-Json -Compress'])
        : await command('lspci', ['-mm']);
      let gpuName = '';
      if (platform === 'win32') {
        try { const items = JSON.parse(raw); gpuName = [items].flat().map(item => item.Name).find(name => /Radeon|AMD/i.test(name)) || ''; } catch {}
      }
      const amd = gpuName || raw.match(/(?:AMD|Radeon)[^"\r\n,]*/i)?.[0];
      if (amd) hw.gpu = { name: amd, memoryGB: null, backend: 'hip' };
      hw.supported = false;
      hw.reason = amd ? '已发现 AMD 显卡，需由 PolyStrata 检查具体型号、显存与 HIP 驱动后部署' : '未检测到可用 GPU 或驱动；请先安装显卡驱动，Intel Arc 还需额外的模型准备步骤';
      if (amd && /(?:RX\s*(?:6[89]\d\d|7[789]\d\d|90[67]\d)|R9700|Ryzen\s+AI\s+Max)/i.test(amd)) {
        hw.supported = true; hw.reason = ''; hw.gpu.note = '具体显存、HIP 运行库与模型兼容性由 PolyStrata 启动前复核';
      }
    }
    if (platform === 'win32' && Number(os.release().split('.')[0]) < 10) { hw.supported = false; hw.reason = '需要 Windows 10 或更新系统'; }
  }
  if (!controlAsset()) { hw.supported = false; hw.reason = '此操作系统或处理器架构没有可用的 PolyStrata 运行时'; }
  const tool = process.platform === 'win32' ? 'tar.exe' : 'tar';
  const tar = await command(tool, ['--version']);
  const compiler = platform === 'darwin' ? await command('xcrun', ['--find', 'clang']) : '';
  hw.dependencies = [{ name: 'Python', state: 'automatic', detail: '自动安装固定版本独立 Python，为每个模型创建受管虚拟环境' },
    { name: 'GPU 运行库', state: 'automatic', detail: 'PolyStrata 按显卡下载；硬件驱动需由操作系统安装' },
    { name: '归档解压', state: tar ? 'ready' : 'missing', detail: tar ? '系统 tar 可用' : '缺少 tar，请安装系统归档工具' }];
  if (platform === 'darwin') {
    hw.dependencies.push({ name: 'Apple 编译工具', state: compiler ? 'ready' : 'missing', detail: compiler ? 'Command Line Tools 可用，Metal 引擎由官方安装器构建' : '需要先运行 xcode-select --install 安装 Apple Command Line Tools' });
    if (!compiler) { hw.supported = false; hw.reason = 'PolyStrata Metal 引擎需要 Apple Command Line Tools，请先运行 xcode-select --install'; }
  }
  if (!tar) { hw.supported = false; hw.reason = '未找到系统 tar 解压工具'; }
  return hw;
}
