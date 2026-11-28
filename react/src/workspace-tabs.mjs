// Preserve opening order across the different workspace content types.
export function reconcileTabOrder(previous, ids) {
  const available = new Set(ids);
  return [...previous.filter(id => available.delete(id)), ...available];
}

export function tabAfterClose(ids, activeId, closingId) {
  if (activeId !== closingId) return activeId;
  const index = ids.indexOf(closingId);
  return ids[index + 1] || ids[index - 1] || 'conversation';
}

export function workspaceTabId(view, activeId, terminalOwner) {
  if (view === 'terminal') return terminalOwner?.id || 'conversation';
  if (view === 'app-center') return 'app-center';
  if (['task', 'workbench'].includes(view)) return 'conversation';
  if (['browser', 'file', 'film-canvas'].includes(view)) return activeId;
  return null;
}
