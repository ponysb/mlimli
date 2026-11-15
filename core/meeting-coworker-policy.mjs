// Research uses the main Agent loop with a fixed set of reading tools. A
// general shell, MCP proxy or browser action would bypass this distinction.
export const MEETING_RESEARCH_TOOLS = Object.freeze([
  'read_file', 'grep', 'find', 'read_attachment', 'list_assets', 'read_asset',
  'list_memories', 'read_memory', 'search_memories', 'search_history',
  'read_team_memory', 'search_team_memories', 'read_tool_output',
  'web_fetch', 'open_url', 'browser_snapshot', 'browser_close', 'office_read',
]);

export function meetingTaskContext(base, task, token) {
  const research = task.kind === 'research';
  const allowedTools = research ? MEETING_RESEARCH_TOOLS.filter(name => !base.allowedTools || base.allowedTools.includes(name)) : base.allowedTools;
  return Object.freeze({
    ...base,
    meetingExclusive: !research,
    ...(research ? { readOnly: true, allowedTools, desktopTaskExplicit: false, sandboxPolicy: { ...base.sandboxPolicy, mode: 'read-only' } } : {}),
    assertResource: (tool, args) => {
      if (token.cancelled) throw new Error('会议任务已停止或已被新要求替代');
      if (research && (!allowedTools.includes(tool.name) || tool.permission !== 'L0')) throw new Error('会议研究只能使用已开放的只读资料工具');
      base.assertResource?.(tool, args);
    },
  });
}
