import os from 'node:os';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
export function assessTtsHardware(hardware) {
  const reasons = [];
  if (!['win32', 'linux'].includes(hardware.platform) || hardware.arch !== 'x64') reasons.push('本地 CUDA 版仅支持 Windows/Linux x64；Mac 和纯 CPU 电脑请使用在线语音');
  if (hardware.memoryGB < 15.5) reasons.push('系统内存至少需要 16GB');
  if (hardware.freeMemoryGB < 6) reasons.push('可用系统内存至少需要 6GB，请关闭其他程序后重试');
  if (!Number.isFinite(hardware.freeDiskGB) || hardware.freeDiskGB < 25) reasons.push('安装目录所在磁盘至少需要 25GB 可用空间');
  const gpu = hardware.gpus?.find(g => g.memoryMB >= 8000 && g.freeMB >= 6000 && g.compute >= 7 && Number.parseFloat(g.driver) >= 530);
  if (!gpu) reasons.push('需要 NVIDIA GPU：至少 8GB 显存、6GB 空闲显存、计算能力 7.0+、驱动 530+');
  return { ...hardware, gpu: gpu || null, eligible: reasons.length === 0, reasons };
}
export async function detectTtsHardware(directory) {
  let gpus = [], freeDiskGB = null;
  try { const { stdout } = await run('nvidia-smi', ['--query-gpu=index,name,memory.total,memory.free,compute_cap,driver_version', '--format=csv,noheader,nounits'], { timeout: 5000, windowsHide: true });
    gpus = stdout.trim().split('\n').map(line => { const [index, name, total, free, compute, driver] = line.split(',').map(s => s.trim()); return { index: Number(index), name, memoryMB: Number(total), freeMB: Number(free), compute: Number(compute), driver }; });
  } catch {}
  try { const disk = fs.statfsSync(directory); freeDiskGB = disk.bavail * disk.bsize / 1024 ** 3; } catch {}
  return assessTtsHardware({ platform: os.platform(), arch: os.arch(), memoryGB: os.totalmem() / 1024 ** 3, freeMemoryGB: os.freemem() / 1024 ** 3, freeDiskGB, gpus });
}
