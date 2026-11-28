import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_ROOT } from './paths.mjs';

const directory = path.join(DATA_ROOT, '.security', 'credentials');
const storeFile = path.join(directory, 'vault.json');
const keyFile = path.join(directory, 'master.key');
const service = `mli.credentials.${crypto.createHash('sha256').update(path.resolve(DATA_ROOT)).digest('hex').slice(0, 16)}`;
const FIELD_TYPES = ['text', 'password', 'url', 'number', 'boolean', 'secret'];

export const CREDENTIAL_TEMPLATES = [
  { id: 'website-login', name: '网站账号密码', description: '网站登录地址、用户名和密码', fields: [{ name: 'login_url', label: '登录地址', type: 'url', description: '登录页面地址' }, { name: 'username', label: '账号', type: 'text', description: '网站登录账号' }, { name: 'password', label: '密码', type: 'password', description: '网站登录密码' }] },
  { id: 'aigc-service', name: 'AIGC 服务调用配置', description: '适用于图片、视频、音频等没有统一协议的模型服务，由 Skill 提供调用方法', fields: [{ name: 'base_url', label: 'Base URL', type: 'url', description: '服务基础地址或网关地址' }, { name: 'api_key', label: 'API Key', type: 'secret', description: '服务调用密钥' }, { name: 'model_id', label: '模型 ID', type: 'text', description: '服务商使用的模型标识' }, { name: 'endpoint', label: '调用端点', type: 'text', description: '具体路径或端点名称，可按服务商填写' }] },
];

let keyringPromise;
async function keyring() {
  if (!keyringPromise) keyringPromise = import('@napi-rs/keyring').then(mod => mod.AsyncEntry).catch(() => null);
  return keyringPromise;
}

function ensureDirectory() {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(directory, 0o700); } catch {}
}

async function encryptionKey() {
  const Entry = await keyring();
  if (Entry) {
    try {
      const entry = new Entry(service, 'master');
      let value = await entry.getPassword();
      if (!value) { value = crypto.randomBytes(32).toString('base64'); await entry.setPassword(value); }
      return Buffer.from(value, 'base64');
    } catch {}
  }
  ensureDirectory();
  if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
  try { fs.chmodSync(keyFile, 0o600); } catch {}
  const value = fs.readFileSync(keyFile);
  if (value.length !== 32) throw new Error('本地凭据主密钥损坏，请重新初始化凭据托管');
  return value;
}

function readStore() {
  try {
    const value = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
    return value && typeof value === 'object' && Array.isArray(value.entries) ? value : { version: 1, entries: [] };
  } catch { return { version: 1, entries: [] }; }
}

function writeStore(value) {
  ensureDirectory();
  const temporary = `${storeFile}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  try { fs.chmodSync(temporary, 0o600); } catch {}
  fs.renameSync(temporary, storeFile);
}

function encrypt(value, key) {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), data: data.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

function decrypt(record, key) {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(record.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(record.data, 'base64')), decipher.final()]).toString('utf8'));
  } catch { throw new Error('凭据无法解密，请重新保存该条目'); }
}

function cleanText(value, label, max = 200) {
  const result = String(value ?? '').trim();
  if (!result || result.length > max || /[\u0000-\u001f\u007f]/.test(result)) throw new Error(`${label}无效`);
  return result;
}

function normalizeFields(fields) {
  if (!Array.isArray(fields) || !fields.length || fields.length > 50) throw new Error('至少需要一个字段，最多 50 个');
  const seen = new Set();
  return fields.map(field => {
    const name = cleanText(field.name, '字段名', 80);
    if (!/^[A-Za-z_][\w.-]*$/.test(name) || seen.has(name)) throw new Error(`字段名无效或重复：${name}`);
    seen.add(name);
    const type = FIELD_TYPES.includes(field.type) ? field.type : 'text';
    const label = cleanText(field.label || name, '字段标签', 100);
    const description = String(field.description || '').trim().slice(0, 500);
    return { name, label, type, description, exposeToAgent: field.exposeToAgent === true };
  });
}

function metadata(item) {
  return { id: item.id, name: item.name, description: item.description, templateId: item.templateId || null, fields: item.fields, createdAt: item.createdAt, updatedAt: item.updatedAt };
}

export function listCredentialTemplates() { return CREDENTIAL_TEMPLATES; }
export function listCredentials() { return readStore().entries.map(metadata); }

export async function saveCredential(input = {}) {
  const store = readStore();
  const previous = input.id ? store.entries.find(item => item.id === input.id) : null;
  if (input.id && !previous) throw new Error('凭据条目不存在');
  const id = previous?.id || crypto.randomUUID().slice(0, 12);
  const name = cleanText(input.name, '条目名称', 100);
  const description = String(input.description || '').trim().slice(0, 500);
  const fields = normalizeFields(input.fields);
  const values = { ...(previous ? decrypt(previous.encrypted, await encryptionKey()) : {}), ...(input.values && typeof input.values === 'object' ? input.values : {}) };
  for (const field of fields) {
    if (values[field.name] === undefined || values[field.name] === null) values[field.name] = '';
    if (field.type === 'number' && values[field.name] !== '') {
      const number = Number(values[field.name]);
      if (!Number.isFinite(number)) throw new Error(`字段必须是数字：${field.label}`);
      values[field.name] = number;
    } else if (field.type === 'boolean' && values[field.name] !== '') {
      if (![true, false, 'true', 'false'].includes(values[field.name])) throw new Error(`字段必须是布尔值：${field.label}`);
      values[field.name] = values[field.name] === true || values[field.name] === 'true';
    } else if (typeof values[field.name] !== 'string') values[field.name] = String(values[field.name]);
    if (String(values[field.name]).length > 20000) throw new Error(`字段值过长：${field.label}`);
  }
  const now = Date.now();
  const item = { id, name, description, templateId: input.templateId || null, fields, encrypted: encrypt(Object.fromEntries(fields.map(field => [field.name, values[field.name]])), await encryptionKey()), createdAt: previous?.createdAt || now, updatedAt: now };
  store.entries = previous ? store.entries.map(value => value.id === id ? item : value) : [...store.entries, item];
  writeStore(store);
  return metadata(item);
}

export async function readCredential(id, requestedFields = []) {
  const item = readStore().entries.find(value => value.id === id);
  if (!item) throw new Error('凭据条目不存在');
  const fields = requestedFields.length ? requestedFields : item.fields.filter(field => field.exposeToAgent).map(field => field.name);
  if (!Array.isArray(fields) || fields.length > 50) throw new Error('字段列表无效');
  const allowed = new Map(item.fields.map(field => [field.name, field]));
  for (const name of fields) if (!allowed.get(name)) throw new Error(`字段不存在：${name}`); else if (!allowed.get(name).exposeToAgent) throw new Error(`字段未允许 Agent 读取：${name}`);
  const values = decrypt(item.encrypted, await encryptionKey());
  return { id: item.id, name: item.name, values: Object.fromEntries(fields.map(name => [name, values[name] ?? ''])) };
}

// Variable injection is the default safe path. A field does not need to be
// marked exposeToAgent because its value is placed only in the child process
// environment and is never returned to the model.
export async function readCredentialVariables(id, requestedFields = []) {
  const item = readStore().entries.find(value => value.id === id);
  if (!item) throw new Error('凭据条目不存在');
  const fields = requestedFields.length ? requestedFields : item.fields.map(field => field.name);
  if (!Array.isArray(fields) || fields.length > 50) throw new Error('字段列表无效');
  const allowed = new Map(item.fields.map(field => [field.name, field]));
  for (const name of fields) if (!allowed.has(name)) throw new Error(`字段不存在：${name}`);
  const values = decrypt(item.encrypted, await encryptionKey());
  return { id: item.id, name: item.name, values: Object.fromEntries(fields.map(name => [name, values[name] ?? ''])) };
}

export async function revealCredential(id) {
  const item = readStore().entries.find(value => value.id === id);
  if (!item) throw new Error('凭据条目不存在');
  const values = decrypt(item.encrypted, await encryptionKey());
  return { id: item.id, values: Object.fromEntries(item.fields.map(field => [field.name, values[field.name] ?? ''])) };
}

export async function deleteCredential(id) {
  const store = readStore();
  if (!store.entries.some(item => item.id === id)) throw new Error('凭据条目不存在');
  store.entries = store.entries.filter(item => item.id !== id);
  writeStore(store);
  return true;
}
