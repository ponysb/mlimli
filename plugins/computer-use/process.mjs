import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { stopProcessTree } from '../../core/process-tree.mjs';

// Resolve only after the process closes: a timed out keystroke must not keep
// running after the Agent releases its desktop lease and starts another action.
export function powershell(script, { signal, timeoutMs = 12000, spawnProcess = spawn, stopProcess = stopProcessTree, maxOutputBytes = 2 * 1024 * 1024 } = {}) {
  signal?.throwIfAborted();
  const file = path.join(os.tmpdir(), `mli-agent-dt-${randomUUID()}.ps1`);
  fs.writeFileSync(file, '\uFEFF[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false\n' + script, 'utf8');
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawnProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true }); }
    catch (error) { fs.rmSync(file, { force: true }); reject(error); return; }
    const out = [], err = [];
    let bytes = 0, failure, timer;
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); fs.rmSync(file, { force: true }); };
    const stop = error => { if (failure) return; failure = error; stopProcess(child); };
    const abort = () => stop(new Error('桌面操作已停止；请先核对当前界面，不自动重放输入或点击'));
    const collect = target => data => {
      bytes += data.length;
      if (bytes > maxOutputBytes) { stop(new Error('桌面操作输出超过上限，已终止；请缩小读取范围')); return; }
      target.push(data);
    };
    child.stdout.on('data', collect(out)); child.stderr.on('data', collect(err));
    child.once('error', error => { cleanup(); reject(error); });
    child.once('close', code => {
      cleanup();
      const stdout = Buffer.concat(out).toString('utf8').trim();
      const stderr = Buffer.concat(err).toString('utf8').trim();
      if (failure) reject(failure);
      else if (code === 0) resolve(stdout);
      else reject(new Error(stderr || stdout || `powershell 退出码 ${code}`));
    });
    timer = setTimeout(() => stop(new Error(`桌面操作超时（${timeoutMs}ms），已终止进程；请核对界面后更换策略，不盲目重试`)), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}
