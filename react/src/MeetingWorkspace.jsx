import React from 'react';
import { Check, Download, FileText, LoaderCircle, Mic, Minimize2, Pause, Play, Square, Video, X } from 'lucide-react';
import MeetingWave from './MeetingWave.jsx';
import MeetingInsights from './MeetingInsights.jsx';
import MeetingCoworker from './MeetingCoworker.jsx';
import MeetingShare from './MeetingShare.jsx';
import { clock } from './voice-format.mjs';
import { useLogFollow } from './use-log-follow.mjs';

const speakerName = id => id === 'unknown' ? '待确认发言者' : id?.replace('speaker-', '说话人 ') || '识别中';
const modeLabel = { audio: '语音会议', screen: '屏幕会议', camera: '摄像头会议' };

export default function MeetingWorkspace({ audioMeter, insights, coworker, onOpenExecution, meeting, phase, mode, previewStream, status, elapsed, partial, speaking, speaker, error, notice, summarizing, speakers, onTogglePause, onFinish, onClose, onMinimize, onChangeParticipant, onRememberSpeaker, onDownloadTranscript, onSummarize, onRegenerate }) {
  const [optionsOpen, setOptionsOpen] = React.useState(false), [tab, setTab] = React.useState('summary');
  const dialog = React.useRef(null);
  const moreId = React.useId();
  const closeMoreOnLeave = event => {
    const focused = document.activeElement;
    if (event.currentTarget.contains(focused)) return;
    setOptionsOpen(false);
  };
  React.useEffect(() => {
    const previous = document.activeElement;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    if (root) root.inert = true;
    dialog.current?.focus();
    return () => { if (root) root.inert = wasInert; previous?.focus?.(); };
  }, []);
  const trapKeys = event => {
    if (event.key === 'Escape') { event.stopPropagation(); if (optionsOpen) setOptionsOpen(false); else onClose?.(); }
    if (event.key !== 'Tab') return;
    const nodes = [...dialog.current.querySelectorAll('button:not(:disabled), a[href], input, [tabindex="0"]')].filter(node => node.getClientRects().length);
    const first = nodes[0], last = nodes.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first?.focus(); }
  };
  const busy = ['starting', 'recording', 'pausing', 'paused', 'resuming', 'stopping', 'save-error'].includes(phase);
  const paused = phase === 'paused', transitioning = ['pausing', 'resuming'].includes(phase);
  const pauseLabel = paused ? '继续会议' : phase === 'pausing' ? '暂停中…' : phase === 'resuming' ? '继续中…' : '暂停会议';
  const ended = phase === 'finished';
  const hasCoworker = Boolean(meeting?.coworker?.enabled && coworker);
  const transcript = useLogFollow(meeting?.id, `${meeting?.segments?.length}:${meeting?.segments?.at(-1)?.text}:${partial || ''}`, { followOnScroll: true });
  const loadingModel = !ended && !paused && !transitioning && Boolean(meeting?.modelLoading);
  const modelName = status?.models?.find(item => item.id === meeting?.speechModelId)?.name || meeting?.speechModelId || status?.model || '本地语音';
  const loadingStage = elapsed < 5 ? '正在准备模型运行环境' : elapsed < 20 ? `正在加载 ${modelName}` : '大模型仍在加载，录音会继续保存';
  const liveVideo = React.useRef(null);
  React.useEffect(() => {
    if (!liveVideo.current) return;
    liveVideo.current.srcObject = previewStream || null;
    if (previewStream) liveVideo.current.play().catch(() => {});
  }, [previewStream]);
  const recordingUrl = meeting?.mediaBytes > 0 ? `/api/speech/sessions/${meeting.id}/recording` : '';
  return <div className="meeting-modal-layer"><div className="meeting-workspace" ref={dialog} tabIndex={-1} onKeyDown={trapKeys} role="dialog" aria-modal="true" aria-label="会议录制工作区">
    <header className="meeting-workspace-header">
      <button type="button" className="icon-button" title={busy ? "关闭会议窗口，继续录制" : "关闭会议窗口"} aria-label="关闭会议窗口" onClick={onClose}><X size={19}/></button>
      <div><h2>{meeting?.title || '会议录制'}</h2><p>{modelName} · {modeLabel[mode] || modeLabel.audio}</p></div>
      <span className={`meeting-state ${ended ? 'done' : busy && !paused && !transitioning ? 'live' : ''}`}><i/>{ended ? meeting?.state === 'interrupted' ? '已中断' : '已结束' : paused ? '已暂停' : transitioning ? pauseLabel : phase === 'stopping' ? '保存中' : phase === 'starting' ? '准备中' : loadingModel ? '录音中 · 转写准备' : speaking ? `${speakerName(speaker)}发言中` : '等待发言'}</span>
      <div className="meeting-workspace-actions">
        {ended && <MeetingShare key={meeting?.id} meeting={meeting}/>}
        {!ended && <button className="icon-button" type="button" title={paused ? "最小化会议窗口" : "最小化并继续录制"} aria-label={paused ? "最小化会议窗口" : "最小化并继续录制"} onClick={onMinimize}><Minimize2 size={18}/></button>}
        {busy && <button className="icon-button meeting-header-finish" type="button" title="结束会议" aria-label="结束会议" disabled={phase === 'stopping' || transitioning} onClick={onFinish}><Square size={17}/></button>}
      </div>
    </header>
    <main className="meeting-workspace-main">
      <div className="meeting-more-edge" data-open={optionsOpen} onPointerEnter={event => { if (event.pointerType === 'mouse') setOptionsOpen(true); }} onPointerLeave={closeMoreOnLeave} onFocus={() => setOptionsOpen(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOptionsOpen(false); }}>
        <button type="button" className="meeting-more-trigger" aria-label="会议设置与参会人" title="更多 · 会议设置与参会人" aria-controls={moreId} aria-expanded={optionsOpen} onClick={() => setOptionsOpen(true)}><span aria-hidden="true"/></button>
      <aside id={moreId} className="meeting-control-panel" hidden={!optionsOpen}><div className="meeting-options-heading"><strong>会议设置与参会人</strong><button type="button" className="icon-button" aria-label="收起会议设置" onClick={() => setOptionsOpen(false)}><X size={17}/></button></div>
        <section className="meeting-control-card meeting-timer-card"><span>{ended ? '会议时长' : '录制时长'}</span><strong>{clock(elapsed)}</strong><small>转写模型：{modelName}</small></section>
        <section className="meeting-control-card"><h3>录制状态</h3><p className="meeting-state-copy"><i className={phase === 'recording' ? 'active' : ''}/>{ended ? '录制已保存' : paused ? '会议已暂停，点击继续恢复录制' : transitioning ? pauseLabel : phase === 'stopping' ? '正在保存录音和逐字稿' : loadingModel ? '录音正常，正在准备转写' : speaking ? `${speakerName(speaker)}正在说话` : '等待麦克风声音'}</p>{loadingModel && <div className="meeting-loading-progress" role="status" aria-live="polite"><div className="done"><Check size={14}/><span>录音已启动 · {clock(elapsed)}</span></div><div className="current"><LoaderCircle size={14}/><span>{loadingStage}</span></div><div><FileText size={14}/><span>就绪后自动补写已录内容</span></div><small>首次加载大模型通常需要 20–40 秒，期间可以正常开会。</small></div>}{phase === 'recording' && <div className="meeting-level"><i/><i/><i/><i/><i/></div>}</section>
        <section className="meeting-control-card"><h3>会议选项</h3><div className="meeting-option-row"><span>录制方式</span><b>{modeLabel[mode] || modeLabel.audio}</b></div><div className="meeting-option-row"><span>识别说话人</span><b>自动识别</b></div></section>
        <div className="meeting-control-actions">{['recording', 'pausing', 'paused', 'resuming'].includes(phase) && <button className="secondary-action meeting-pause" disabled={transitioning} onClick={onTogglePause}>{transitioning ? <LoaderCircle size={16} className="spin"/> : paused ? <Play size={16}/> : <Pause size={16}/>} {pauseLabel}</button>}{busy && <button className="voice-stop meeting-finish" disabled={phase === 'stopping' || transitioning} onClick={onFinish}><Square size={16}/>{phase === 'stopping' ? '保存中…' : phase === 'starting' ? '取消启动' : '结束会议'}</button>}{ended && <><button className="primary-action" disabled={summarizing || !meeting?.segments?.length} onClick={onSummarize}><FileText size={15}/>{summarizing ? '生成中…' : meeting?.summarySessionId ? '查看会议纪要' : '生成会议纪要'}</button>{meeting?.summarySessionId && <button className="secondary-action" disabled={summarizing} onClick={onRegenerate}>重新生成纪要</button>}</>}</div>
        {ended && <div className="meeting-export-actions">{meeting?.mediaBytes > 0 && <a className="secondary-action" href={`/api/speech/sessions/${meeting.id}/recording?download=1`} download><Download size={15}/>下载录音</a>}<button className="secondary-action" onClick={onDownloadTranscript}><Download size={15}/>导出逐字稿</button></div>}
        {speakers.length > 0 && <section className="meeting-participants-section"><h3>参会人</h3><div className="meeting-participants">{speakers.map(id => <div className="meeting-participant" key={id}><b>{speakerName(id)}</b><input aria-label={`${speakerName(id)}姓名`} placeholder="姓名" maxLength={80} value={meeting?.participants?.[id]?.name || ''} onChange={event => onChangeParticipant(id, 'name', event.target.value)}/><input aria-label={`${speakerName(id)}角色`} placeholder="角色 / 职务" maxLength={80} value={meeting?.participants?.[id]?.role || ''} onChange={event => onChangeParticipant(id, 'role', event.target.value)}/><button className="voice-remember" disabled={!meeting?.participants?.[id]?.name?.trim() || !meeting?.rememberableSpeakers?.includes(id)} onClick={() => onRememberSpeaker(id)}>{meeting?.rememberedSpeakers?.[id] ? <><Check size={13}/>已记住</> : '记住全局'}</button></div>)}</div></section>}
        {notice && <p className="voice-notice" role="status">{notice}</p>}{error && <p className="voice-error" role="alert">{error}</p>}
      </aside></div>
      <section className="meeting-transcript-panel" aria-label="会议转写">
        {(previewStream || (recordingUrl && mode !== 'audio')) && <div className="meeting-media-preview"><video ref={liveVideo} src={previewStream ? undefined : recordingUrl} controls={ended} autoPlay={Boolean(previewStream)} muted={Boolean(previewStream)} playsInline preload="metadata"/><span>{previewStream ? mode === 'camera' ? '摄像头预览' : '共享画面预览' : '视频录制回放'}</span></div>}
        {ended && mode === 'audio' && <div className="meeting-audio-playback">{recordingUrl ? <><strong>原始录音</strong><audio key={meeting.id} controls preload="metadata" src={recordingUrl} aria-label="会议原始录音回放"/><a href={`${recordingUrl}?download=1`} download>下载录音</a></> : <p>本次会议未保存原始录音。</p>}</div>}
        <div className="meeting-transcript-header"><div><span className="eyebrow">{ended ? '会议逐字稿' : '实时转写'}</span><h3>{loadingModel ? '转写准备中' : `${meeting?.segments?.length || 0} 段发言`}</h3></div><div className="meeting-transcript-tools"><span className="meeting-transcript-note">{loadingModel ? `已录音 ${clock(elapsed)}` : speakers.length ? `${speakers.length} 位说话人` : ended ? '暂无说话人' : '正在识别说话人'}</span></div></div>
        <div className="meeting-transcript" ref={transcript.viewport} tabIndex={0} role="log" aria-label="会议逐字稿" aria-busy={loadingModel}><div ref={transcript.content}>{meeting?.segments?.map(segment => <article key={segment.id}><small>{clock(segment.start)} · {meeting?.participants?.[segment.speaker]?.name || speakerName(segment.speaker)}</small><p>{segment.text}</p></article>)}{partial && <article className="meeting-partial"><small>{speakerName(speaker)} · 正在转写</small><p>{partial}</p></article>}{loadingModel && !meeting?.segments?.length && !partial && <div className="meeting-transcript-loading" role="status"><LoaderCircle size={24}/><strong>正在准备实时转写</strong><p>声音正在持续录制，模型就绪后会从开头自动补写。</p><small>{loadingStage} · {clock(elapsed)}</small></div>}{!loadingModel && !meeting?.segments?.length && !partial && <p className="meeting-empty">{ended ? '本次会议暂无转写内容。' : paused ? '会议已暂停，继续会议后恢复转写。' : '开始说话后，转写内容会显示在这里。'}</p>}</div></div>
        <div className="meeting-recording-dock"><MeetingWave meter={audioMeter} active={phase === 'recording'}/><div className="meeting-recording-buttons"><strong>{clock(elapsed)}</strong><span>{ended ? '会议已保存' : paused ? '录制已暂停' : '正在录制'}</span>{['recording', 'pausing', 'paused', 'resuming'].includes(phase) && <button type="button" className="meeting-dock-pause" aria-label={pauseLabel} title={pauseLabel} disabled={transitioning} onClick={onTogglePause}>{transitioning ? <LoaderCircle size={19} className="spin"/> : paused ? <Play size={20} fill="currentColor" strokeWidth={0} aria-hidden="true"/> : <Pause size={20} fill="currentColor" strokeWidth={0} aria-hidden="true"/>}</button>}{busy && <button type="button" className="meeting-dock-stop" aria-label="结束会议" title="结束会议" disabled={phase === 'stopping' || transitioning} onClick={onFinish}><Square size={18} fill="currentColor" strokeWidth={0} aria-hidden="true"/></button>}{ended && <button type="button" className="secondary-action" disabled={summarizing || !meeting?.segments?.length} onClick={onSummarize}>{summarizing ? '生成中…' : meeting?.summarySessionId ? '查看纪要' : '生成纪要'}</button>}</div>{(error || notice) && <p className={error ? 'voice-error' : 'voice-notice'} role={error ? 'alert' : 'status'}>{error || notice}</p>}</div>
      </section>
      <aside className="meeting-analysis-panel"><nav className="meeting-analysis-tabs" aria-label="会议辅助视图">{[['summary', '实时总结'], ['charts', '图表'], ...(hasCoworker ? [['coworker', '数字员工']] : [])].map(([id, label]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</nav>{tab === 'coworker' && hasCoworker ? <div className="meeting-coworker-panel"><MeetingCoworker paused={paused || transitioning} controller={coworker} active={phase === 'recording'} participants={meeting?.participants} onOpenExecution={onOpenExecution}/></div> : <MeetingInsights controller={insights} meeting={meeting} phase={phase} charts={tab === 'charts'}/>}</aside>
    </main>
  </div></div>;
}
