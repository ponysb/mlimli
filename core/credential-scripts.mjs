import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveInWorkspace, getWorkspaceRoot } from './paths.mjs';

const DIRECTORY = 'mli-scripts';
const REGISTRY = 'credential-scripts.json';

function directory() {
  const target = resolveInWorkspace(DIRECTORY, { write: true });
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(target, 0o700); } catch {}
  return target;
}

function registryPath() { return path.join(directory(), REGISTRY); }

function readRegistry() {
  try {
    const value = JSON.parse(fs.readFileSync(registryPath(), 'utf8'));
    return value && Array.isArray(value.scripts) ? value : { version: 1, scripts: [] };
  } catch { return { version: 1, scripts: [] }; }
}

function writeRegistry(value) {
  const target = registryPath();
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  try { fs.chmodSync(temporary, 0o600); } catch {}
  fs.renameSync(temporary, target);
}

function text(value, label, max) {
  const result = String(value ?? '').trim();
  if (!result || result.length > max || /[\u0000-\u001f\u007f]/.test(result)) throw new Error(`${label}无效`);
  return result;
}

function safeVariables(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value);
  if (entries.length > 30) throw new Error('变量映射过多');
  const result = {};
  for (const [name, field] of entries) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || typeof field !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(field)) throw new Error('变量映射无效');
    result[name] = field;
  }
  return result;
}

function metadata(item) {
  return { id: item.id, name: item.name, description: item.description, path: item.path, command: item.command, credentialId: item.credentialId || '', variables: item.variables || {}, createdAt: item.createdAt, updatedAt: item.updatedAt, lastRunAt: item.lastRunAt || 0, lastStatus: item.lastStatus || '' };
}

export function listCredentialScripts() { return readRegistry().scripts.map(metadata); }

export function getCredentialScript(id) {
  const item = readRegistry().scripts.find(value => value.id === id);
  if (!item) throw new Error('保存的调用脚本不存在');
  return item;
}

export function saveCredentialScript(input = {}, { secrets = [] } = {}) {
  const store = readRegistry();
  const previous = input.id ? store.scripts.find(item => item.id === input.id) : null;
  if (input.id && !previous) throw new Error('保存的调用脚本不存在');
  const name = text(input.name, '脚本名称', 120);
  const command = text(input.command, '脚本命令', 4000);
  if (/\.env(?:\b|[\\/])|\bdotenv\b|\bgen-capy(?:\d+)?\.m?js\b/i.test(command)) throw new Error('脚本禁止读取 .env、dotenv 或旧版 gen-capy');
  const filePath = input.path ? text(input.path, '脚本路径', 1000) : '';
  if (filePath) {
    const absolute = resolveInWorkspace(filePath);
    const stat = fs.statSync(absolute);
    if (!stat.isFile() || stat.size > 512 * 1024) throw new Error('脚本文件不存在或过大');
    const source = fs.readFileSync(absolute, 'utf8');
    if (secrets.some(secret => secret && source.includes(String(secret)))) throw new Error('脚本中不能保存真实凭据，请改用环境变量');
  }
  if (secrets.some(secret => secret && command.includes(String(secret)))) throw new Error('脚本命令中不能保存真实凭据，请改用环境变量');
  const now = Date.now();
  const item = { id: previous?.id || crypto.randomUUID().slice(0, 12), name, description: String(input.description || '').trim().slice(0, 500), path: filePath, command, credentialId: String(input.credentialId || previous?.credentialId || '').trim().slice(0, 100), variables: safeVariables(input.variables || previous?.variables), createdAt: previous?.createdAt || now, updatedAt: now, lastRunAt: previous?.lastRunAt || 0, lastStatus: previous?.lastStatus || '' };
  store.scripts = previous ? store.scripts.map(value => value.id === item.id ? item : value) : [...store.scripts, item];
  writeRegistry(store);
  return metadata(item);
}

export function markCredentialScript(id, status) {
  const store = readRegistry();
  store.scripts = store.scripts.map(item => item.id === id ? { ...item, lastRunAt: Date.now(), lastStatus: status, updatedAt: Date.now() } : item);
  writeRegistry(store);
}

export function credentialScriptPath(item) {
  if (!item?.path) return '';
  const absolute = resolveInWorkspace(item.path);
  const root = path.resolve(getWorkspaceRoot());
  if (!absolute.toLowerCase().startsWith(`${root.toLowerCase()}${path.sep}`)) throw new Error('脚本路径必须位于当前工作区');
  return absolute;
}
