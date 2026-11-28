import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { normalizeSessionDirectories, normalizeRemoteDirectoryPaths, remoteSessionDirectories } from './session-directories.mjs';
import { launchesExternalBrowser } from './desktop-policy.mjs';
import { assertMemoryTool } from './memory-policy.mjs';

const runs = new AsyncLocalStorage();
export function getRunContext() { return runs.getStore(); }
export function withRunContext(context, fn) { return runs.run(context, fn); }

export function executionEnvironment(value) {
  if (!value || typeof value !== 'object') return undefined;
  const clean = { type: ['host', 'container', 'browser', 'desktop', 'remote'].includes(value.type) ? value.type : 'remote' };
  for (const key of ['id', 'platform', 'cwd', 'network', 'description']) if (typeof value[key] === 'string') clean[key] = value[key].replace(/[\r\n]/g, ' ').slice(0, 500);
  if (Array.isArray(value.runtimes)) clean.runtimes = Object.freeze(value.runtimes.filter(item => typeof item === 'string').slice(0, 16).map(item => item.replace(/[\r\n]/g, ' ').slice(0, 80)));
  return Object.freeze(clean);
}

export function createRunContext({ session, executionRoot, modelSelection, config = {}, ...options }) {
  const storageRoot = path.resolve(path.dirname(session.file), '..', '..');
  return Object.freeze({
    agentId: session.id, rootSessionId: session.rootSessionId || session.id,
    sessionStorageRoot: storageRoot, executionRoot: path.resolve(executionRoot || storageRoot),
    modelSelection, config: structuredClone(config), profileOwnerId: options.profileOwnerId || 'local', ...options,
    additionalDirectories: Object.freeze(options.isolatedWorkspace ? [] : options.remoteWorkspace?.kind === 'ssh' ? normalizeRemoteDirectoryPaths(options.additionalDirectories ?? remoteSessionDirectories(session, options.remoteWorkspace)) : normalizeSessionDirectories(options.additionalDirectories ?? session.additionalDirectories ?? [])),
    executionEnvironment: executionEnvironment(options.executionEnvironment),
  });
}

export function assertAgentTool(tool, args = {}) {
  assertMemoryTool(tool.name);
  const context = getRunContext();
  if (context?.remoteWorkspace?.kind === 'ssh') {
    const supported = new Set(['read_file', 'write_file', 'edit_file', 'bash', 'grep', 'find', 'list_memories', 'read_memory', 'search_memories', 'search_history', 'write_memory', 'delete_memory', 'read_team_memory', 'search_team_memories', 'web_fetch', 'list_credentials', 'run_with_credentials', 'list_credential_scripts', 'run_credential_script', 'save_credential_script']);
    if (!supported.has(tool.name)) throw new Error(`SSH 远程工作区暂不支持 ${tool.name}，不会改用本机路径执行；请使用 read_file、write_file、edit_file、grep、find 或 bash。`);
    if (['run_with_credentials', 'run_credential_script', 'save_credential_script'].includes(tool.name)) throw new Error('密码存储脚本只允许在本机工作区执行，不能把本机凭据发送到 SSH 远程工作区');
    if (tool.name === 'bash' && (context.readOnly || context.sandboxPolicy?.mode === 'read-only')) throw new Error('只读 Agent 禁止在 SSH 服务器执行 shell 命令');
  }
  if (context?.allowedTools && !context.allowedTools.includes(tool.name)) throw new Error(`当前 Agent 无权调用 ${tool.name}`);
  if (tool.name === 'bash' && context?.desktopTaskExplicit === false && launchesExternalBrowser(args.command)) throw new Error('网页任务请使用内置浏览器 open_url/browser_snapshot/browser_action；应用台使用 app_*。未明确要求外部浏览器，不能通过 shell 启动默认浏览器。');
  if (tool.capability === 'desktop' && context?.desktopTaskExplicit === false) throw new Error('当前任务没有请求操作系统界面或原生桌面软件；网页和已登录应用请使用内置浏览器工具。');
  if (context?.readOnly && (tool.pi || tool.name.startsWith('command:'))) throw new Error('只读 Agent 禁止通用 pi 插件执行');
  if (context?.readOnly && tool.permission === 'L1') throw new Error('只读 Agent 禁止修改文件');
  if (context?.readOnly && ['app_action', 'browser_action'].includes(tool.name)) throw new Error('只读 Agent 禁止修改应用页面或外发操作');
  if (context?.readOnly && (tool.name === 'mcp' || tool.name.startsWith('mcp_'))) throw new Error('只读 Agent 未开放通用 MCP 执行代理');
  context?.assertResource?.(tool, args);
}
