import React from 'react';
import { SILENT_WAVE, waveHeight } from './meeting-audio-meter.mjs';

const noSubscribe = () => () => {};
const silent = () => SILENT_WAVE;
export default function MeetingWave({ meter, active }) {
  const levels = React.useSyncExternalStore(active && meter ? meter.subscribe : noSubscribe, active && meter ? meter.getSnapshot : silent, silent);
  return <div className="meeting-wave" data-active={active} role="img" aria-label={active ? '实时录音音量波形' : '录音已停止或暂停'} title="录音实际音量 · 最近 2.4 秒">{levels.map((level, index) => <i key={index} style={{ '--wave-height': `${waveHeight(level)}px` }}/>)}</div>;
}
