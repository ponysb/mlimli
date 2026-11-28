import fs from 'node:fs';
import { accountToken, accountServerUrl } from './account.mjs';

export function meetingShareSnapshot(meeting, includeTranscript = true) {
  const name = id => meeting.participants?.[id]?.name || (id === 'unknown' ? '待确认发言者' : String(id || '').replace('speaker-', '说话人 '));
  const insight = meeting.insights;
  const items = (value, max = 12) => Array.isArray(value) ? value.slice(0, max) : [];
  const string = (value, max = 600) => typeof value === 'string' ? value.slice(0, max) : '';
  const strings = (value, max = 12) => items(value, max).map(item => string(item)).filter(Boolean);
  const time = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  const evidence = item => ({ source: string(item?.source), start: time(item?.start), speaker: string(item?.speaker, 80) });
  const speakers = new Map();
  let durationSegments = 0;
  for (const segment of meeting.segments || []) {
    const valid = time(segment.start) !== null && time(segment.end) !== null && segment.end >= segment.start;
    const duration = valid ? segment.end - segment.start : 0;
    if (valid && duration > 0) durationSegments++;
    const id = segment.speaker || 'unknown', previous = speakers.get(id) || { speaker: string(name(id), 80), duration: 0, segments: 0 };
    previous.duration += duration; previous.segments++; speakers.set(id, previous);
  }
  return {
    id: meeting.id, title: meeting.title, createdAt: meeting.createdAt, durationSeconds: meeting.durationSeconds,
    participants: Object.values(meeting.participants || {}).map(p => ({ name: p.name, role: p.role })),
    statistics: { segmentCount: meeting.segments?.length || 0, durationSegments, speakers: [...speakers.values()].slice(0, 100) },
    insights: insight ? {
      overview: string(insight.overview, 12000), topics: items(insight.topics, 8).map(item => ({ title: string(item?.title, 100), points: strings(item?.points, 5) })), decisions: strings(insight.decisions),
      actions: items(insight.actions).map(item => ({ text: string(item?.text), owner: string(item?.owner, 80), deadline: string(item?.deadline, 80) })), questions: strings(insight.questions), objectives: strings(insight.objectives, 6),
      charts: items(insight.charts, 3).map(item => ({ title: string(item?.title, 100), unit: string(item?.unit, 30), values: items(item?.values, 10).filter(row => typeof row?.value === 'number' && Number.isFinite(row.value)).map(row => ({ label: string(row.label, 80), value: row.value, source: string(row.source) })) })),
      chapters: items(insight.chapters).map(item => ({ title: string(item?.title, 100), summary: string(item?.summary), ...evidence(item) })),
      decisionDetails: items(insight.decisionDetails, 8).map(item => ({ decision: string(item?.decision), problem: string(item?.problem), options: strings(item?.options, 5), rationale: string(item?.rationale), ...evidence(item) })),
      risks: items(insight.risks, 8).map(item => ({ risk: string(item?.risk), impact: string(item?.impact), mitigation: string(item?.mitigation), ...evidence(item) })),
      highlights: items(insight.highlights, 6).map(item => ({ quote: string(item?.quote), reason: string(item?.reason), start: time(item?.start), speaker: string(item?.speaker, 80) })),
    } : undefined,
    segments: includeTranscript ? (meeting.segments || []).map(s => ({ start: s.start, end: s.end, speaker: name(s.speaker), text: s.text })) : [],
  };
}
export async function meetingShareRequest(pathname, { method = 'GET', body, recording } = {}) {
  const token = accountToken();
  if (!token || token === 'task-scoped-relay') throw Object.assign(new Error('请先登录账户后分享会议'), { status: 401 });
  const base = accountServerUrl();
  let upload;
  if (recording) {
    upload = new FormData();
    upload.set('payload', JSON.stringify(body));
    upload.set('recording', await fs.openAsBlob(recording.file, { type: recording.mime }), recording.filename);
  }
  const response = await fetch(`${base}/api/v2/meeting-shares${pathname}`, { method, headers: { authorization: `Bearer ${token}`, ...(!upload ? { 'content-type': 'application/json' } : {}) }, ...(upload ? { body: upload } : body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(recording ? 30 * 60 * 1000 : 30000) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error?.message || result.error || `分享服务 HTTP ${response.status}`), { status: response.status });
  if (result.share) result.share.url = result.share.url || new URL(result.share.path, base).href;
  return result;
}
