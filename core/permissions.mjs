// core/permissions.mjs —— 四级权限引擎：分类 → 规则 → 模式 → 请求/响应协议
// L0 只读 | L1 工作区写 | L2 系统执行 | L3 敏感操作（桌面/外发）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { emit } from './events.mjs';
import { getRunContext, assertAgentTool } from './run-context.mjs';
import { agentDataDir, getWorkspaceRoot } from './paths.mjs';
import { withOperationDeadline } from './operation-deadline.mjs';

export const LEVEL_INFO = {
  L0: '只读',
  L1: '工作区写入',
  L2: '系统执行',
  L3: '敏感操作',
};

const pending = new Map();
const sessionRules = new Map();
function sessionKey(sessionId) { return JSON.stringify([getWorkspaceRoot(), sessionId]); }

function rulesFile() { return path.join(agentDataDir(), 'rules.json'); }

function loadRules() {
  try { return JSON.parse(fs.readFileSync(rulesFile(), 'utf8')); } catch { return { allow: [] }; }
}
function saveRules(rules) {
  fs.mkdirSync(path.dirname(rulesFile()), { recursive: true });
  fs.writeFileSync(rulesFile(), JSON.stringify(rules, null, 2));
}

function ruleKey(tool, pattern = '') {
  return JSON.stringify({ tool, pattern });
}

export function addSessionRule(sessionId, tool, pattern = '') {
  const key = sessionKey(sessionId);
  if (!sessionRules.has(key)) sessionRules.set(key, new Set());
  sessionRules.get(key).add(ruleKey(tool, pattern));
}

// Rules saved from an approval ("永久允许") match that exact call only.
export function addPersistentRule(tool, pattern = '', { exact = false } = {}) {
  const rules = loadRules();
  if (!Array.isArray(rules.allow)) rules.allow = [];
  if (rules.allow.some(rule => rule.tool === tool && rule.pattern === pattern && Boolean(rule.exact) === exact)) return;
  rules.allow.push({ tool, pattern, ...(exact ? { exact: true } : {}), ts: Date.now() });
  saveRules(rules);
}

export function listPersistentRules() {
  return loadRules().allow ?? [];
}

export function replacePersistentRules(allow = []) {
  const cleaned = Array.isArray(allow) ? allow.filter((r) => r && typeof r.tool === 'string').map((r) => ({ tool: r.tool, pattern: String(r.pattern ?? ''), ...(r.exact === true ? { exact: true } : {}), ts: r.ts ?? Date.now() })) : [];
  saveRules({ allow: cleaned });
  return cleaned;
}

function globToRegExp(pattern) {
  // 支持 'git *' 这种简易 glob；若已是正则（含 ^ 或 .*）则原样编译
  if (!pattern) return null;
  if (pattern.startsWith('^') || pattern.includes('.*')) {
    try { return new RegExp(pattern); } catch { return null; }
  }
  const esc = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  try { return new RegExp('^' + esc); } catch { return null; }
}

// Shell control syntax lets one approved prefix carry arbitrary extra
// commands (`npm test & del ...`), so such commands only match exactly.
const SHELL_CHAINING = /[\r\n;&|<>`]|\$\(/;

function ruleMatch(rule, tool, argsStr) {
  if (rule.tool !== tool) return false;
  if (rule.exact) return rule.pattern === argsStr;
  if (!rule.pattern) return true;
  if (rule.pattern === argsStr) return true;
  if (tool === 'bash' && SHELL_CHAINING.test(argsStr)) return false;
  const re = globToRegExp(rule.pattern);
  if (!re) return false;
  // A bash glob covers the whole command, not just its beginning.
  if (tool === 'bash') return new RegExp(`(?:${re.source})$`, re.flags).test(argsStr);
  return re.test(argsStr);
}

function checkRules(session, tool, args, argsStr) {
  const sess = sessionRules.get(sessionKey(session.id));
  if (sess) {
    for (const key of sess) {
      try {
        const rule = JSON.parse(key);
        if (rule.tool === tool && rule.pattern === rememberPattern({ name: tool }, args)) return true;
      } catch { /* 旧格式 tool 或 tool|pattern */ }
      const [t, p] = key.includes('|') ? [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)] : [key, ''];
      if (ruleMatch({ tool: t, pattern: p }, tool, argsStr)) return true;
    }
  }
  // Approval-saved rules store rememberPattern(), e.g. `path:src/a.js` for
  // file writes, which never equals the JSON argument summary.
  const remembered = rememberPattern({ name: tool }, args);
  for (const rule of loadRules().allow ?? []) {
    if (rule.tool === tool && rule.pattern === remembered && rule.pattern) return true;
    if (ruleMatch(rule, tool, argsStr)) return true;
  }
  return false;
}

function argsSummary(toolName, args) {
  if (toolName === 'bash') return String(args?.command ?? '');
  const s = JSON.stringify(args ?? {});
  return s.length > 400 ? s.slice(0, 400) + '…' : s;
}

export function isReadOnlyCommand(value) {
  const command = String(value ?? '').trim();
  if (!command || /[\r\n;&|><`$%(){}!^]/.test(command)) return false;
  const parts = command.match(/(?:"[^"]*"|'[^']*'|[^\s"']+)/g) || [];
  const name = parts.shift()?.toLowerCase();
  if (!name) return false;
  if (['pwd', 'ls', 'dir', 'where', 'which', 'type', 'cat', 'rg', 'grep', 'findstr', 'head', 'tail', 'wc'].includes(name)) {
    return !parts.some((part) => /^(?:-e|--exec|--pre|--post|--replace|--files-with-matches|--mmap|--no-ignore|-f|--file)(?:[=-]|$)/i.test(part));
  }
  if (name === 'git') return ['status', 'diff', 'log', 'show', 'rev-parse'].includes(parts[0]?.toLowerCase()) && !parts.slice(1).some((part) => /^--(?:output|ext-diff|textconv|exec-path)(?:=|$)/i.test(part));
  return false;
}

function rememberPattern(tool, args) {
  if (tool.name === 'bash') return String(args?.command ?? '').trim();
  if (['write_file', 'edit_file', 'office_edit'].includes(tool.name) && args?.path) return `path:${String(args.path)}`;
  return JSON.stringify(args ?? {});
}

function buildPreview(tool, args) {
  if (tool.name === 'write_file') {
    const body = String(args?.content ?? '');
    return { kind: 'diff', path: args?.path, after: body.slice(0, 4000) };
  }
  if (tool.name === 'edit_file') {
    return { kind: 'diff', path: args?.path, before: String(args?.old_string ?? '').slice(0, 2000), after: String(args?.new_string ?? '').slice(0, 2000) };
  }
  if (tool.name === 'office_edit') {
    return { kind: 'json', data: { action: args?.action, path: args?.path, replacements: args?.replacements, cells: args?.cells } };
  }
  return null;
}

/**
 * 权限裁决。返回 {ok, reason, decision}。
 * - ok=false 时调用方应把拒绝原因作为工具结果回灌给模型。
 */
export async function authorize({ session, tool, args, timeoutMs, allowRemember = true, signal }) {
  signal?.throwIfAborted();
  try { assertAgentTool(tool, args); } catch (error) { return { ok: false, decision: 'blocked', reason: error.message }; }
  const level = tool.permission ?? 'L0';
  const argsStr = argsSummary(tool.name, args);

  if (tool.capability === 'desktop' && !session.desktopEnabled) {
    return { ok: false, reason: '宿主桌面能力未启用；网页及应用台任务请使用内置浏览器 app_* 工具。只有桌面任务需要开启「桌面会话」。', decision: 'blocked' };
  }

  if (level === 'L0') return { ok: true, decision: 'auto' };

  const cloudAuthorize = getRunContext()?.cloudAuthorize;
  if (typeof cloudAuthorize === 'function') {
    try {
      const approved = await withOperationDeadline(signal, timeoutMs ?? 120000, '审批请求超时', approvalSignal => cloudAuthorize({ tool: tool.name, args, level, signal: approvalSignal }));
      return approved === true ? { ok: true, decision: 'allow' } : { ok: false, decision: 'blocked', reason: 'Cloud approval denied or expired' };
    } catch { return { ok: false, decision: 'blocked', reason: 'Cloud approval unavailable' }; }
  }

  if (tool.name === 'bash' && isReadOnlyCommand(args?.command)) return { ok: true, decision: 'auto' };

  const mode = session.mode;
  // Fully trusted means wildcard approval for tools already exposed to this
  // run. Explicit capability gates and external-agent confirmation remain.
  if (mode === 'auto-all' && tool.requiresExplicitApproval !== true) return { ok: true, decision: 'auto' };

  if (allowRemember && tool.requiresExplicitApproval !== true && checkRules(session, tool.name, args, argsStr)) return { ok: true, decision: 'rule' };

  const reqId = crypto.randomUUID().slice(0, 12);
  const request = {
    reqId, sessionId: session.id, rootSessionId: getRunContext()?.rootSessionId, tool: tool.name,
    level, levelLabel: LEVEL_INFO[level] ?? level,
    summary: argsStr.slice(0, 500),
    rememberPattern: rememberPattern(tool, args),
    sessionScope: tool.name === 'bash' ? '当前任务中完全相同的命令' : ['write_file', 'edit_file', 'office_edit'].includes(tool.name) && args?.path ? `当前任务中 ${tool.name} 操作 ${args.path}` : `当前任务中完全相同的 ${tool.name} 调用`,
    preview: buildPreview(tool, args),
  };
  const decisionP = new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(reqId);
      resolve('timeout');
    }, timeoutMs ?? 120000);
    pending.set(reqId, { resolve, timer, request, session, tool });
  });
  const cancel = () => resolveRequest(reqId, 'cancelled', session.id);
  signal?.addEventListener('abort', cancel, { once: true });
  emit('permission_request', {
    sessionId: session.id,
    request,
  });
  let decision;
  try { decision = await decisionP; }
  finally { signal?.removeEventListener('abort', cancel); }
  emit('permission_resolved', { sessionId: session.id, reqId, decision });

  if (decision === 'auto_all') return { ok: true, decision: 'auto' };

  const pattern = rememberPattern(tool, args);
  if (!allowRemember && ['allow_session', 'allow_always'].includes(decision)) return { ok: true, decision: 'allow' };
  if (decision === 'allow') return { ok: true, decision };
  if (decision === 'allow_session') {
    addSessionRule(session.id, tool.name, pattern);
    return { ok: true, decision };
  }
  if (decision === 'allow_always') {
    addPersistentRule(tool.name, pattern, { exact: true });
    return { ok: true, decision };
  }
  // Only an explicit refusal is the user's; tell the model the difference so
  // it neither gives up on a task nobody refused nor retries a refusal.
  if (decision === 'timeout') return { ok: false, reason: `审批请求在 ${Math.round((timeoutMs ?? 120000) / 1000)} 秒内无人处理，本次 ${tool.name} 调用未执行（不是用户拒绝；需要时请稍后重新发起）`, decision };
  if (decision === 'cancelled') return { ok: false, reason: `审批请求已随任务停止而取消，本次 ${tool.name} 调用未执行`, decision };
  return { ok: false, reason: `用户拒绝了本次 ${tool.name} 调用（decision=${decision}）`, decision };
}

export function resolveRequest(reqId, decision, sessionId) {
  const p = pending.get(reqId);
  if (!p || (sessionId && p.request.sessionId !== sessionId)) return false;
  clearTimeout(p.timer);
  pending.delete(reqId);
  p.resolve(decision);
  return true;
}

export function setPermissionMode(session, mode) {
  session.setMode(mode);
  if (mode !== 'auto-all') return mode;
  for (const [reqId, item] of pending) {
    if (item.request.sessionId !== session.id || item.tool.requiresExplicitApproval === true) continue;
    if (item.tool.capability === 'desktop' && !session.desktopEnabled) continue;
    clearTimeout(item.timer);
    pending.delete(reqId);
    item.resolve('auto_all');
  }
  return mode;
}

export function pendingCount() { return pending.size; }

export function cancelRequests(sessionId) {
  for (const [id, item] of pending) {
    if (sessionId && item.request.sessionId !== sessionId) continue;
    clearTimeout(item.timer);
    pending.delete(id);
    item.resolve('cancelled');
  }
}

export function pendingRequest(sessionId) {
  for (const item of pending.values()) if (item.request?.sessionId === sessionId) return item.request;
  return null;
}

export { globToRegExp, ruleMatch, argsSummary, rememberPattern, buildPreview };
