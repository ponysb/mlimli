import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileText, LoaderCircle, LockKeyhole, Settings2, Share2, X } from 'lucide-react';
import './meeting-share.css';

export default function MeetingShare({ meeting }) {
  const [open, setOpen] = useState(false), [share, setShare] = useState(null), [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false);
  const [protectedShare, setProtected] = useState(false), [password, setPassword] = useState(''), [includeTranscript, setTranscript] = useState(true);
  const [editing, setEditing] = useState(false), [includeRecording, setRecording] = useState(true);
  const hasRecording = meeting.mediaBytes > 0;
  const alive = useRef(true), trigger = useRef(null);
  const panelId = React.useId();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const endpoint = `/api/speech/sessions/${meeting.id}/share`;
  async function request(method, body) {
    const response = await fetch(endpoint, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(method === 'POST' && includeRecording && hasRecording ? 30 * 60 * 1000 + 5000 : 35000) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `分享服务 HTTP ${response.status}`);
    return result;
  }
  async function show() {
    setOpen(true); setError(''); setCopied(false);
    if (loaded) return;
    setBusy(true);
    try {
      const result = await request('GET');
      if (!alive.current) return;
      setShare(result.share); setProtected(Boolean(result.share?.passwordProtected)); setTranscript(result.share?.includeTranscript !== false); setRecording(result.share ? Boolean(result.share.includeRecording) : true); setLoaded(true);
    } catch (reason) { if (alive.current) setError(reason.message); }
    finally { if (alive.current) setBusy(false); }
  }
  async function publish(event) {
    event.preventDefault(); setBusy(true); setError(''); setCopied(false);
    try {
      const result = await request('POST', { password: protectedShare ? password : '', includeTranscript, includeRecording: hasRecording && includeRecording });
      if (alive.current) { setShare(result.share); setPassword(''); setEditing(false); }
    } catch (reason) { if (alive.current) setError(reason.message); }
    finally { if (alive.current) setBusy(false); }
  }
  async function revoke() {
    setBusy(true); setError('');
    try { await request('DELETE'); if (alive.current) { setShare(null); setCopied(false); setPassword(''); setEditing(false); } }
    catch (reason) { if (alive.current) setError(reason.message); }
    finally { if (alive.current) setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(share.url); setCopied(true); setError(''); }
    catch { setError('复制失败，请选中上方链接手动复制'); }
  }
  function editSettings() { setProtected(Boolean(share?.passwordProtected)); setTranscript(share?.includeTranscript !== false); setRecording(Boolean(share?.includeRecording)); setPassword(''); setEditing(value => !value); setError(''); }
  function close() { if (busy) return; setOpen(false); setPassword(''); trigger.current?.focus(); }
  return <div className="meeting-share">
    <button ref={trigger} type="button" className="secondary-action" aria-expanded={open} aria-controls={panelId} onClick={open ? close : show}><Share2 size={15}/>分享会议</button>
    {open && <section id={panelId} className="meeting-share-panel" aria-label="分享会议设置" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
      <div className="meeting-share-heading"><strong>分享会议记录</strong><button type="button" className="icon-button" aria-label="关闭分享设置" disabled={busy} onClick={close}><X size={16}/></button></div>
      {!loaded && !busy && <button className="secondary-action" type="button" onClick={show}>重新加载</button>}
      {share && <div className="meeting-share-result">
        <div className="meeting-share-badges"><span><LockKeyhole size={13}/>{share.passwordProtected ? '密码保护' : '链接访问'}</span>{share.includeTranscript && <span><FileText size={13}/>含逐字稿</span>}{share.includeRecording && <span>含原始录制</span>}</div>
        <input aria-label="会议分享链接" readOnly value={share.url} onFocus={event => event.target.select()}/>
        <div className="meeting-share-result-actions"><button type="button" className="primary-action" disabled={busy} onClick={copy}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? '已复制' : '复制链接'}</button><button type="button" className="secondary-action" aria-expanded={editing} aria-controls={`${panelId}-options`} disabled={busy} onClick={editSettings}><Settings2 size={15}/>设置</button></div>
        <span className="meeting-share-announcement" role="status">{copied ? '链接已复制' : ''}</span>
      </div>}
      {loaded && (!share || editing) && <form id={`${panelId}-options`} onSubmit={publish}>
        <label className="meeting-share-option"><span><FileText size={16}/>包含逐字稿</span><input type="checkbox" role="switch" checked={includeTranscript} disabled={busy} onChange={event => setTranscript(event.target.checked)}/></label>
        <label className="meeting-share-option"><span><LockKeyhole size={16}/>密码保护</span><input type="checkbox" role="switch" checked={protectedShare} disabled={busy} onChange={event => setProtected(event.target.checked)}/></label>
        {hasRecording ? <label className="meeting-share-option"><span>包含原始录音{meeting.mode !== 'audio' && meeting.mode ? '与视频' : ''}</span><input type="checkbox" role="switch" checked={includeRecording} disabled={busy} onChange={event => setRecording(event.target.checked)}/></label> : <p className="meeting-share-announcement">本次会议没有可分享的原始录制文件。</p>}
        {protectedShare && <label className="meeting-share-password"><span className="meeting-share-announcement">{share?.passwordProtected ? '重新设置密码' : '访问密码'}</span><input type="password" autoComplete="new-password" value={password} minLength={4} maxLength={64} required disabled={busy} placeholder={share?.passwordProtected ? '重新设置密码（4–64 位）' : '输入密码（4–64 位）'} onChange={event => setPassword(event.target.value)}/></label>}
        <button className="primary-action" type="submit" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin"/> : <Share2 size={15}/>} {busy ? includeRecording && hasRecording ? '正在上传原始录制…' : '正在分享…' : share ? '更新分享' : '生成链接'}</button>
        {share && <button type="button" className="meeting-share-revoke" disabled={busy} onClick={revoke}>停止分享</button>}
      </form>}
      {busy && !loaded && <p role="status"><LoaderCircle size={15} className="spin"/> 正在加载分享设置…</p>}
      {error && <p className="voice-error" role="alert">{error}</p>}
    </section>}
  </div>;
}
