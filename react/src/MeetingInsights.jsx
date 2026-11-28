import React from 'react';
import { RefreshCw } from 'lucide-react';

const analysisTime = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}` : '时间待确认';
function MeetingEvidence({ item, quote = false }) {
  if (!item?.source && !quote) return null;
  return <details className="meeting-analysis-source"><summary>查看原文 · {analysisTime(item.start)}{item.speaker ? ` · ${item.speaker}` : ''}</summary><blockquote>{quote ? item.quote : item.source}</blockquote></details>;
}
function MeetingAnalysis({ value }) {
  return <>
    {!!value?.chapters?.length && <section className="meeting-insight-block"><h3>智能章节</h3><div className="meeting-chapters">{value.chapters.map((item, index) => <details key={index} open={index === 0}><summary><time>{analysisTime(item.start)}</time><strong>{item.title}</strong></summary><p>{item.summary}</p><MeetingEvidence item={item}/></details>)}</div></section>}
    {!!value?.decisionDetails?.length && <section className="meeting-insight-block"><h3>决策过程</h3>{value.decisionDetails.map((item, index) => <details className="meeting-analysis-detail" key={index}><summary>{item.decision}</summary><dl><dt>问题</dt><dd>{item.problem || '待确认'}</dd><dt>讨论方案</dt><dd>{item.options?.length ? <ul>{item.options.map((option, i) => <li key={i}>{option}</li>)}</ul> : '待确认'}</dd><dt>决策依据</dt><dd>{item.rationale || '待确认'}</dd></dl><MeetingEvidence item={item}/></details>)}</section>}
    {!!value?.risks?.length && <section className="meeting-insight-block"><h3>风险与分歧</h3>{value.risks.map((item, index) => <details className="meeting-analysis-detail is-risk" key={index}><summary>{item.risk}</summary><dl><dt>影响</dt><dd>{item.impact || '待确认'}</dd><dt>应对措施</dt><dd>{item.mitigation || '待确认'}</dd></dl><MeetingEvidence item={item}/></details>)}</section>}
    {!!value?.highlights?.length && <section className="meeting-insight-block"><h3>金句时刻</h3>{value.highlights.map((item, index) => <figure className="meeting-highlight" key={index}><blockquote>{item.quote}</blockquote><figcaption>{analysisTime(item.start)} · {item.speaker || '待确认发言者'}</figcaption>{item.reason && <p>{item.reason}</p>}</figure>)}</section>}
  </>;
}

function MeetingMindMap({ value, meeting, busy, error, ended }) {
  const branches = [
    ...(value?.topics || []).map(topic => ({ title: topic.title, points: topic.points, kind: 'topic' })),
    ...(value?.decisions?.length ? [{ title: '已确定的决定', points: value.decisions, kind: 'decision' }] : []),
    ...(value?.actions?.length ? [{ title: '行动项', points: value.actions.map(item => `${item.text} · ${item.owner || '待确认'} · ${item.deadline || '待确认'}`), kind: 'action' }] : []),
    ...(value?.questions?.length ? [{ title: '待确认', points: value.questions, kind: 'question' }] : []),
  ];
  const [collapsed, setCollapsed] = React.useState({});
  const pending = Math.max(0, (meeting?.segments?.length || 0) - (value?.segmentCount || 0));
  const status = error ? '更新失败，可重试' : busy ? ended ? '正在整理会议总结' : '正在处理最新讨论' : pending ? ended ? `尚有 ${pending} 段未整理，可手动更新` : `等待整理 ${pending} 段新发言` : value ? '已同步最新总结' : ended ? '会议已结束，可手动更新' : '等待会议发言';
  return <section className="meeting-insight-block meeting-mindmap" aria-label="实时思维导图">
    <div className="meeting-mindmap-heading"><h3>实时思维导图</h3><span className="meeting-mindmap-status" role="status"><i className={busy ? 'is-processing' : ''}/>{status}</span></div>
    <p className="meeting-insight-caption">{ended ? '会议已结束，可手动更新总结。点击分支展开或收起。' : '随转写自动整理，点击分支展开或收起。'}</p>
    {branches.length ? <div className="meeting-mindmap-canvas" tabIndex={0} role="region" aria-label="会议思维导图，可横向滚动">
      <div className="meeting-mindmap-tree"><strong className="meeting-mindmap-root">{meeting?.title || '会议讨论'}</strong>
        <ul className="meeting-mindmap-branches">{branches.map((branch, index) => {
          const key = `${branch.kind}:${branch.title}:${index}`, closed = !!collapsed[key];
          return <li className={`meeting-mindmap-branch is-${branch.kind}`} key={key}>
            <button type="button" className="meeting-mindmap-node" aria-expanded={!closed} onClick={() => setCollapsed(previous => ({ ...previous, [key]: !previous[key] }))}><span>{branch.title}</span><small>{branch.points.length}</small><span aria-hidden="true">{closed ? '+' : '−'}</span></button>
            <ul className="meeting-mindmap-leaves" hidden={closed}>{branch.points.map((point, i) => <li key={i}>{point}</li>)}</ul>
          </li>;
        })}</ul>
      </div>
    </div> : <div className="meeting-mindmap-empty"><strong>{meeting?.title || '会议讨论'}</strong><p>{busy ? '正在提取议题与讨论要点，生成首版思维导图…' : ended ? '会议已结束，点击「更新总结」生成思维导图。' : '有转写内容后，自动生成议题、要点与行动分支。'}</p></div>}
    {!!branches.length && busy && <p className="meeting-insight-caption">正在更新，当前展示上一次整理结果。</p>}
  </section>;
}

export default function MeetingInsights({ controller, meeting, phase, charts = false }) {
  const { value, error, busy, refresh } = controller || {};
  const ended = phase === 'finished';
  const totals = new Map();
  for (const segment of meeting?.segments || []) {
    const duration = Math.max(0, Number(segment.end) - Number(segment.start)) || 0;
    totals.set(segment.speaker, (totals.get(segment.speaker) || 0) + duration);
  }
  const total = [...totals.values()].reduce((sum, item) => sum + item, 0);
  const topics = value?.topics || [];
  return <section className="meeting-insights" aria-label={charts ? '会议图表' : '实时总结'}>
    <div className="meeting-insights-toolbar"><span>{busy ? ended ? '正在手动更新会议总结…' : '正在整理最新讨论…' : ended ? value ? `会议已结束 · 已整理 ${value.segmentCount} / ${meeting?.segments?.length || 0} 段发言` : '会议已结束，可手动更新总结' : value ? `已整理 ${value.segmentCount} 段发言` : '随讨论自动整理'}{value?.updatedAt && <small> · {new Date(value.updatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</small>}</span><button type="button" className="meeting-follow-toggle" disabled={busy || !meeting?.segments?.length} onClick={refresh}><RefreshCw size={13} className={busy ? 'spin' : ''}/>{busy ? '更新中' : '更新总结'}</button></div>
    {error && <p className="voice-error" role="alert">{error} <button type="button" onClick={refresh}>重试</button></p>}
    <div className="meeting-insights-scroll" aria-busy={busy}>
      {charts ? <>
        <MeetingMindMap key={meeting?.id || 'meeting'} value={value} meeting={meeting} busy={busy} error={error} ended={ended}/>
        {value?.charts?.map((chart, index) => { const max = Math.max(...chart.values.map(row => Math.abs(row.value)), 1), negative = chart.values.some(row => row.value < 0); return <div className="meeting-insight-block" key={index}><h3>{chart.title}</h3><div className="meeting-speaker-chart" role="img" aria-label={chart.title}>{chart.values.map((row, i) => { const width = Math.abs(row.value) / max * (negative ? 50 : 100); return <div key={i}><span>{row.label}</span><div className={negative ? 'has-zero-axis' : ''}><i className={row.value < 0 ? 'is-negative' : ''} style={{ width: `${width}%`, marginLeft: `${negative ? row.value < 0 ? 50 - width : 50 : 0}%` }}/></div><b>{row.value}{chart.unit}</b></div>; })}</div><details className="meeting-analysis-source"><summary>查看数值来源</summary>{chart.values.map((row, i) => <p key={i}><strong>{row.label} · {row.value}{chart.unit}</strong><br/>{row.source}</p>)}</details></div>; })}

        <div className="meeting-insight-block"><h3>发言时长分布</h3><p className="meeting-insight-caption">基于已转写片段时长统计，重叠发言可能重复计入。</p>{total ? <div className="meeting-speaker-chart" role="img" aria-label="各参会人的转写片段发言时长">{[...totals].map(([id, duration]) => <div key={id}><span>{meeting?.participants?.[id]?.name || (id === 'unknown' ? '待确认发言者' : id?.replace('speaker-', '说话人 '))}</span><div><i style={{ width: `${duration / total * 100}%` }}/></div><b>{Math.round(duration)}秒 · {Math.round(duration / total * 100)}%</b></div>)}</div> : <p className="meeting-insight-empty">识别到发言后显示时长分布。</p>}</div>
      </> : value ? <>
        {value.overview && <div className="meeting-insight-overview"><span>当前讨论</span><p>{value.overview}</p></div>}
        {!!value.objectives?.length && <div className="meeting-insight-block"><h3>目标与背景</h3><ul>{value.objectives.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
        {topics.map((topic, index) => <div className="meeting-insight-block" key={index}><h3><em>{String(index + 1).padStart(2, '0')}</em>{topic.title}</h3><ul>{topic.points.map((point, i) => <li key={i}>{point}</li>)}</ul></div>)}
        <div className="meeting-insight-block"><h3>已确定的决定</h3>{value.decisions?.length ? <ul>{value.decisions.map((item, i) => <li key={i}>{item}</li>)}</ul> : <p className="meeting-insight-empty">尚未形成明确决定。</p>}</div>
        <div className="meeting-insight-block"><h3>行动项</h3>{value.actions?.length ? value.actions.map((item, i) => <article className="meeting-action-item" key={i}><p>{item.text}</p><small>{item.owner} · {item.deadline}</small></article>) : <p className="meeting-insight-empty">待讨论明确事项、负责人和期限。</p>}</div>
        {!!value.questions?.length && <div className="meeting-insight-block"><h3>待确认</h3><ul>{value.questions.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
        <MeetingAnalysis value={value}/>
      </> : <div className="meeting-insights-placeholder"><span>让讨论逐渐清晰</span><p>{busy ? '正在梳理议题、决定和行动项…' : ended ? '会议已结束，点击「更新总结」整理本次会议。' : '有转写内容后自动生成实时总结，议题脉络和发言统计可在「图表」中查看。'}</p><small>无需开启数字员工 · 仅整理会议内容</small></div>}
    </div>
    <footer>AI 整理可能存在偏差，请结合左侧逐字稿核对。</footer>
  </section>;
}
