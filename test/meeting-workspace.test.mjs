import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';
import { transformWithOxc } from 'vite';
import { clock, meetingDuration } from '../react/src/voice-format.mjs';
import { SILENT_WAVE, waveHeight } from '../react/src/meeting-audio-meter.mjs';
import { useLogFollow } from '../react/src/use-log-follow.mjs';

const waveSource = readFileSync(new URL('../react/src/MeetingWave.jsx', import.meta.url), 'utf8').replace(/^import .*;$/gm, '').replace('export default function', 'function');
const waveTransformed = await transformWithOxc(waveSource, 'wave-fixture.jsx', { jsx: { runtime: 'classic' } });
const MeetingWave = new Function('React', 'SILENT_WAVE', 'waveHeight', `${waveTransformed.code}; return MeetingWave;`)(React, SILENT_WAVE, waveHeight);
const source = readFileSync(new URL('../react/src/MeetingWorkspace.jsx', import.meta.url), 'utf8').replace(/^import .*;$/gm, '').replace('export default function', 'function');
const insightsSource = readFileSync(new URL('../react/src/MeetingInsights.jsx', import.meta.url), 'utf8').replace(/^import .*;$/gm, '').replace('export default function', 'function');
const insightsTransformed = await transformWithOxc(insightsSource, 'insights-fixture.jsx', { jsx: { runtime: 'classic' } });
const MeetingInsights = new Function('React', 'RefreshCw', `${insightsTransformed.code}; return MeetingInsights;`)(React, icons.RefreshCw);
const transformed = await transformWithOxc(source, 'meeting-fixture.jsx', { jsx: { runtime: 'classic' } });
const shareSource = readFileSync(new URL('../react/src/MeetingShare.jsx', import.meta.url), 'utf8').replace(/^import .*;$/gm, '').replace('export default function', 'function');
const shareTransformed = await transformWithOxc(shareSource, 'share-fixture.jsx', { jsx: { runtime: 'classic' } });
const MeetingShare = new Function('React', 'icons', `const { useEffect, useRef, useState } = React; const { Check, Copy, FileText, LoaderCircle, LockKeyhole, Settings2, Share2, X } = icons; ${shareTransformed.code}; return MeetingShare;`)(React, icons);
const MeetingWorkspace = new Function('React', 'icons', 'clock', 'useLogFollow', 'MeetingInsights', 'MeetingWave', 'MeetingShare', `const { ArrowLeft, Settings2, Check, Download, FileText, LoaderCircle, Mic, Minimize2, Monitor, Pause, Play, Square, Video, X } = icons; ${transformed.code}; return MeetingWorkspace;`)(React, icons, clock, useLogFollow, MeetingInsights, MeetingWave, MeetingShare);

test('participant names and roles sit below actions in the left panel and saved transcripts stay visible', () => {
  const markup = renderToStaticMarkup(React.createElement(MeetingWorkspace, { meeting: { id: 'saved-meeting', title: '需求评审', speechModelId: 'sensevoice', participants: { 'speaker-1': { name: '小李', role: '开发' } }, segments: [{ id: 1, text: '周五交付', speaker: 'speaker-1', start: 1 }] }, phase: 'finished', status: { model: '当前已切换的模型', models: [{ id: 'sensevoice', name: 'SenseVoice' }] }, mode: 'audio', elapsed: 35, speakers: ['speaker-1'] }));
  const controls = markup.slice(markup.indexOf('meeting-control-panel'), markup.indexOf('meeting-transcript-panel'));
  const transcript = markup.slice(markup.indexOf('meeting-transcript-panel'));
  assert.match(controls, /说话人 1姓名|说话人 1角色/);
  assert.ok(controls.indexOf('meeting-participants-section') > controls.indexOf('meeting-export-actions'));
  assert.doesNotMatch(transcript, /<input|meeting-participant/);
  assert.match(transcript, /会议逐字稿|周五交付/);
  assert.match(markup, /SenseVoice/); assert.doesNotMatch(markup, /当前已切换的模型/);
  assert.match(markup, /关闭会议窗口/);
  assert.match(markup, /分享会议/);
});

test('saved durations prefer the complete recording duration and support interrupted historical records', () => {
  assert.equal(meetingDuration({ durationSeconds: 40, createdAt: 1000, endedAt: 36000 }), 40);
  assert.equal(meetingDuration({ createdAt: 1000, endedAt: 36000 }), 35);
  assert.equal(meetingDuration({ segments: [{ end: 4 }, { end: 12 }] }), 12);
  assert.equal(meetingDuration({}), 0);
});

test('model cold start clearly says recording is preserved and avoids a misleading zero-segment state', () => {
  const markup = renderToStaticMarkup(React.createElement(MeetingWorkspace, { meeting: { id: 'live-meeting', title: '产品讨论', speechModelId: 'qwen17', modelLoading: true, participants: {}, segments: [] }, phase: 'recording', status: { models: [{ id: 'qwen17', name: 'Qwen3-ASR 1.7B' }] }, mode: 'audio', elapsed: 31, speakers: [] }));
  assert.match(markup, /录音正常，正在准备转写/);
  assert.match(markup, /就绪后自动补写已录内容/);
  assert.match(markup, /声音正在持续录制/);
  assert.match(markup, /转写准备中/);
  assert.doesNotMatch(markup, /0 段发言/);
  assert.match(markup, /最小化并继续录制/);
  assert.match(markup, /结束会议/);
});


test('meeting modal includes independent summary and charts without a coworker', () => {
  const markup = renderToStaticMarkup(React.createElement(MeetingWorkspace, { meeting: { id: 'without-coworker', segments: [] }, phase: 'recording', speakers: [], elapsed: 10 }));
  assert.match(markup, /meeting-modal-layer/);
  assert.match(markup, /实时总结/);
  assert.match(markup, /图表/);
  assert.match(markup, /无需开启数字员工/);
  assert.match(markup, /meeting-control-panel" hidden/);
  assert.match(markup, /meeting-recording-dock/);
});

test('charts render topic relationships and real transcript duration totals', () => {
  const markup = renderToStaticMarkup(React.createElement(MeetingInsights, { charts: true, controller: { value: { topics: [{ title: '交付计划', points: ['周五交付'] }] } }, meeting: { title: '评审', participants: { 'speaker-1': { name: '小李' } }, segments: [{ speaker: 'speaker-1', start: 0, end: 12 }, { speaker: 'speaker-2', start: 12, end: 16 }] } }));
  assert.match(markup, /交付计划/);
  assert.match(markup, /小李/);
  assert.match(markup, /12秒 · 75%/);
  assert.match(markup, /4秒 · 25%/);
});


test('live mind map includes discussion, decisions, actions and pending work while retaining previous results', () => {
  const markup = renderToStaticMarkup(React.createElement(MeetingInsights, { charts: true, controller: { busy: true, value: { segmentCount: 1, topics: [{ title: '交付计划', points: ['周五验收'] }], decisions: ['优先交付'], actions: [{ text: '测试核心流程', owner: '小李', deadline: '周五' }], questions: ['确认范围'] } }, meeting: { id: 'map', title: '评审', segments: [{}, {}] } }));
  assert.match(markup, /实时思维导图/);
  assert.match(markup, /正在处理最新讨论/);
  assert.match(markup, /当前展示上一次整理结果/);
  assert.match(markup, /aria-expanded="true"/);
  assert.match(markup, /周五验收/);
  assert.match(markup, /测试核心流程 · 小李 · 周五/);
  assert.match(markup, /确认范围/);
});

test('mind map shows empty, pending and failed states', () => {
  const render = controller => renderToStaticMarkup(React.createElement(MeetingInsights, { charts: true, controller, meeting: { segments: [{}, {}] } }));
  assert.match(render({}), /等待整理 2 段新发言/);
  assert.match(render({ busy: true }), /生成首版思维导图/);
  assert.match(render({ value: { segmentCount: 1 }, error: '服务不可用' }), /更新失败，可重试/);
  assert.match(render({}), /自动生成议题、要点与行动分支/);
});


test('ended meetings clearly show saved coverage and offer manual summary updates', () => {
  const props = { phase: 'finished', meeting: { id: 'ended', segments: [{}, {}, {}] }, controller: { value: { overview: '已有结果', segmentCount: 2, topics: [] } } };
  const markup = renderToStaticMarkup(React.createElement(MeetingInsights, props));
  assert.match(markup, /会议已结束 · 已整理 2 \/ 3 段发言/);
  assert.doesNotMatch(markup, /正在整理最新讨论|更新中/);
  const charts = renderToStaticMarkup(React.createElement(MeetingInsights, { ...props, charts: true }));
  assert.match(charts, /尚有 1 段未整理，可手动更新/);
  assert.doesNotMatch(charts, /等待整理|等待会议发言/);
  const empty = renderToStaticMarkup(React.createElement(MeetingInsights, { phase: 'finished', meeting: { segments: [] } }));
  assert.match(empty, /会议已结束，点击「更新总结」整理本次会议/);
});


test('saved audio exposes replay directly, including interrupted history, with an honest missing-recording state', () => {
  const render = meeting => renderToStaticMarkup(React.createElement(MeetingWorkspace, { meeting: { id: 'recording', segments: [], ...meeting }, phase: 'finished', mode: 'audio', speakers: [], elapsed: 30 }));
  const saved = render({ state: 'interrupted', mediaBytes: 500 });
  assert.match(saved, /<audio/); assert.match(saved, /aria-label="会议原始录音回放"/);
  assert.match(saved, /recording\?download=1/); assert.match(saved, /已中断/);
  const missing = render({ mediaBytes: 0 });
  assert.ok(!missing.includes('<audio')); assert.match(missing, /未保存原始录音/);
});
