import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function normalizeRemoteDirectoryPaths(value) {
  if (!Array.isArray(value) || value.length > 16) throw new Error('额外目录必须是最多 16 个绝对路径');
  return [...new Set(value.map(input => {
    if (typeof input !== 'string' || !input.startsWith('/') || input.includes('\\') || input.includes('\0') || input.length > 4096 || path.posix.normalize(input) !== input) throw new Error('远程目录必须使用规范的 POSIX 绝对路径');
    if (['/', '/home', '/root', '/etc', '/proc', '/sys', '/dev', '/var', '/tmp', '/usr', '/opt'].includes(input)) throw new Error('请选择具体远程项目目录，不能授权系统目录');
    return input;
  }))];
}

export function remoteSessionDirectories(session, workspace) {
  const grant = session.remoteDirectoryGrants;
  return grant && workspace?.connectionId && grant.connectionId === workspace.connectionId && grant.remotePath === workspace.remotePath ? normalizeRemoteDirectoryPaths(grant.directories) : [];
}

// These grants are set by the user, never by a model tool argument.
export function normalizeSessionDirectories(value) {
  if (!Array.isArray(value) || value.length > 16) throw new Error('额外目录必须是最多 16 个绝对路径');
  const roots = value.map(input => {
    if (typeof input !== 'string' || !input.trim() || input.includes('\0') || !path.isAbsolute(input)) throw new Error('额外目录必须使用绝对路径');
    const root = fs.realpathSync(input);
    if (process.platform === 'win32' && (!/^[a-z]:\\/i.test(root) || root.startsWith('\\\\'))) throw new Error('额外目录不支持设备或 UNC 路径');
    if (!fs.statSync(root).isDirectory()) throw new Error('额外路径必须是已存在的文件夹');
    if (root === path.parse(root).root || root === fs.realpathSync(os.homedir())) throw new Error('请选择具体项目目录，不能授权系统根目录或整个用户主目录');
    return root;
  });
  return [...new Set(roots)];
}
