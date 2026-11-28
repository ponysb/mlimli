import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './session-directories.css';

export default function SessionDirectories({ session, running, workspace, onSaved }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const grant = session?.remoteDirectoryGrants;
    const directories = workspace?.kind === 'ssh' ? (grant?.connectionId === workspace.connectionId && grant?.remotePath === workspace.remotePath ? grant.directories : []) : session?.additionalDirectories || [];
    setSaved(directories); setDraft(directories.join('\n')); setError(''); setOpen(false);
  }, [session?.id, workspace?.id, JSON.stringify(session?.additionalDirectories), JSON.stringify(session?.remoteDirectoryGrants)]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    document.getElementById('session-directories-input')?.focus();
    const keydown = event => {
      if (event.key === 'Escape' && !busy) { event.preventDefault(); setOpen(false); }
      if (event.key !== 'Tab') return;
      const nodes = [...document.querySelectorAll('.session-directories-panel textarea:not(:disabled), .session-directories-panel button:not(:disabled)')];
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); previous?.focus?.(); };
  }, [open, busy]);
  if (session?.parentSessionId) return null;
  async function save() {
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/session/${session.id}/directories`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ additionalDirectories: draft.split(/\r?\n/).map(value => value.trim()).filter(Boolean) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '保存失败');
      setSaved(result.additionalDirectories); setDraft(result.additionalDirectories.join('\n'));
      await onSaved?.(); setOpen(false);
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  return <div className="session-directories">
    <button type="button" className="working-directory" disabled={!session || running || busy} aria-expanded={open} aria-controls="session-directories-panel" title={session ? '配置当前会话可读写的额外工作目录' : '开始会话后可配置额外目录'} onClick={() => { setOpen(!open); setError(''); }}>额外目录{saved.length ? ` · ${saved.length}` : ''}</button>
    {open && createPortal(<div className="session-directories-overlay" onClick={() => { if (!busy) setOpen(false); }}><div id="session-directories-panel" className="session-directories-panel" role="dialog" aria-modal="true" aria-label="会话额外目录" onClick={event => event.stopPropagation()}>
      <strong>当前会话的额外目录</strong>
      <label htmlFor="session-directories-input">{workspace?.kind === 'ssh' ? '每行一个 SSH 服务器上已存在目录的绝对路径' : '每行一个已存在文件夹的绝对路径'}</label>
      <textarea id="session-directories-input" value={draft} onChange={event => setDraft(event.target.value)} disabled={running || busy} rows={4} spellCheck={false} placeholder={workspace?.kind === 'ssh' ? '/home/name/projects/backend' : '/Users/name/projects/backend'}/>
      <small>{workspace?.kind === 'ssh' ? '仅适用于当前 SSH 连接和项目，不挂载本机文件；远程 shell 仍按 SSH 账号权限执行。' : '保存后，Agent 可读写这些目录。'}清空并保存可撤销授权，最多 16 个目录。</small>
      {error && <p role="alert">{error}</p>}
      <div><button type="button" disabled={busy} onClick={() => { setDraft(saved.join('\n')); setOpen(false); }}>取消</button><button type="button" disabled={running || busy} onClick={save}>{busy ? '保存中…' : '保存授权'}</button></div>
    </div></div>, document.body)}
  </div>;
}
