import React from 'react';
import { Bot, Send, Square, Volume2, VolumeX } from 'lucide-react';
import './meeting-coworker.css';
import { useLogFollow } from './use-log-follow.mjs';
import { meetingSpeakerLabel } from './meeting-speaker-label.mjs';

const taskLabels = { queued: '等待执行', running: '执行中', waiting_permission: '等待授权', waiting_input: '等待补充信息', stopping: '正在停止', aborted: '已停止', interrupted: '已中断', done: '已完成', blocked: '未完成', error: '执行失败', needs_validation: '待验证' };
export default function MeetingCoworker({ controller, active, paused = false, participants, onOpenExecution }) {
  const { state, error, muted, setMuted, send, stopSpeech } = controller;
  const [text, setText] = React.useState(''), [sending, setSending] = React.useState(false), [failure, setFailure] = React.useState('');
  const [consensusOpen, setConsensusOpen] = React.useState(false), [taskOpen, setTaskOpen] = React.useState(false);
  const liveReply = state?.replyStream?.status === 'streaming' ? state.replyStream : null;
  const messages = [...(state?.messages || []), ...(liveReply?.text ? [{ ...liveReply, role: 'assistant' }] : [])];
  const log = useLogFollow(state?.sessionId, `${messages.length}:${messages.at(-1)?.id}:${messages.at(-1)?.text}`);
  if (!state?.enabled) return null;
  const task = state.tasks?.at(-1);
  const busy = ['queued', 'running', 'waiting_permission', 'waiting_input', 'stopping'].includes(task?.status);
  async function submit(event) {
    event.preventDefault(); if (!text.trim() || sending) return;
    setSending(true); setFailure('');
    try { await send({ text: text.trim() }); setText(''); } catch (error) { setFailure(error.message); } finally { setSending(false); }
  }
  async function stop() { try { await send({ action: 'stop' }); } catch (error) { setFailure(error.message); } }
  const model = state.model;
  const modelLabel = model ? `${model.provider || '服务商'} · ${model.name || '模型'}` : '未读取模型';
  const permissions = state.permissions;
  const permissionLabel = permissions?.executionMode === 'auto-all' ? '完全访问' : permissions ? '默认权限' : '未读取权限';
  return <section className="meeting-coworker" aria-label="数字员工">
    <header><div className="meeting-coworker-title"><Bot size={19}/><h3>数字员工</h3><span role="status">{paused ? '会议已暂停' : !active ? '会议已结束' : state.phase === 'thinking' ? '正在理解讨论' : busy ? task.kind === 'research' ? '正在研究' : '正在处理任务' : '正在聆听'}</span></div><div>{active && <><button type="button" className="icon-button" title={muted ? '开启语音回应' : '关闭语音回应'} aria-label={muted ? '开启语音回应' : '关闭语音回应'} aria-pressed={muted} onClick={() => setMuted(!muted)}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}<span>{muted ? '仅文字' : '语音回应'}</span></button><button type="button" className="secondary-action" onClick={stopSpeech}>停止播报</button></>}</div></header>
    <div className="meeting-coworker-context"><details className="meeting-coworker-consensus" open={consensusOpen} onToggle={event => setConsensusOpen(event.currentTarget.open)}><summary><span>会议要点</span><small>{(state.decisions?.length || 0) + (state.questions?.length || 0) || '暂无内容'}</small></summary><div><h4>当前共识</h4>{state.decisions?.length ? <ul>{state.decisions.map((text, index) => <li key={index}>{text}</li>)}</ul> : <p>讨论确认后，决定会更新在这里。</p>}</div><div><h4>待确认</h4>{state.questions?.length ? <ul>{state.questions.map((text, index) => <li key={index}>{text}</li>)}</ul> : <p>暂无待确认事项</p>}</div></details>
    {task && <details className="meeting-coworker-task" open={taskOpen} onToggle={event => setTaskOpen(event.currentTarget.open)}><summary><strong>{task.kind === 'research' ? '资料研究 · ' : ''}{taskLabels[task.status] || task.status}</strong><small>{task.instruction}</small></summary><div className="meeting-coworker-task-body"><p>{task.instruction}</p>{task.result ? <p className="meeting-coworker-result">{task.result}</p> : <small>{task.progress}</small>}<div>{(task.sessionId || state.sessionId) && <button type="button" className="secondary-action" onClick={() => onOpenExecution(task.sessionId || state.sessionId)}>查看执行详情</button>}{active && busy && <button type="button" className="secondary-action" disabled={task.status === 'stopping'} onClick={stop}><Square size={13}/>停止任务</button>}</div></div></details>}
    </div>
    <div className="meeting-coworker-log-heading"><h4>交流记录</h4><button type="button" className="meeting-follow-toggle" aria-pressed={log.following} onClick={() => log.setFollowing(!log.following)}>{log.following ? '自动跟随 · 暂停' : '回到最新回复'}</button></div>
    <div className="meeting-coworker-log" role="log" tabIndex={0} aria-label="与数字员工交流" ref={log.viewport}><div ref={log.content}>{messages.length ? messages.map(message => <article key={message.id} className={message.role === 'assistant' ? 'assistant' : 'human'}><small>{message.role === 'assistant' ? '数字员工' : meetingSpeakerLabel(message.speaker, participants)}</small><p>{message.text}</p></article>) : <p>我会持续聆听，在需要时参与。可以直接叫“数字员工”，也可以在下面补充要求。</p>}</div></div>
    {active && <form onSubmit={submit}><input aria-label="向数字员工补充要求" placeholder="提问、交办任务或纠正要求…" maxLength={6000} value={text} onChange={event => setText(event.target.value)}/><button className="primary-action" type="submit" disabled={sending || !text.trim()} aria-label="发送给数字员工"><Send size={15}/>{sending ? '发送中' : '发送'}</button></form>}
    {(failure || error || state.error) && <p className="voice-error" role="alert">{failure || error || state.error}</p>}
    <footer className="meeting-coworker-meta"><span className="meeting-coworker-model" title={modelLabel}>{modelLabel}</span><details><summary>{permissionLabel}</summary>{permissions && <p>资料研究只能读取资料和公开网页。执行任务沿用{permissionLabel}，仍受沙箱和应用授权限制。桌面操作{permissions.desktopEnabled ? '已开启' : '未开启'}；不派发子 Agent。</p>}</details></footer>
  </section>;
}
