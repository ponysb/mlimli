import React, { useEffect, useId, useSyncExternalStore } from 'react';
import { Volume2, Square, LoaderCircle } from 'lucide-react';
import { getTtsPlayback, subscribeTts, playTts, stopTts } from './local-tts.mjs';
import './tts.css';

export default function SpeakMessageButton({ text, options, label = '朗读', disabled = false }) {
  const owner = useId(), state = useSyncExternalStore(subscribeTts, getTtsPlayback);
  const mine = state.owner === owner, playing = mine && ['loading', 'playing'].includes(state.phase);
  useEffect(() => () => stopTts(owner), [owner]);
  return <span className="tts-control"><button type="button" className={`tts-play ${playing ? 'active' : ''}`} disabled={disabled} onClick={() => playing ? stopTts(owner) : playTts(owner, text, options)} title={playing ? '停止朗读' : label} aria-label={playing ? '停止朗读' : label} aria-pressed={playing}>
    {playing ? state.phase === 'loading' ? <LoaderCircle size={14} className="spin"/> : <Square size={13}/> : <Volume2 size={14}/>}
    <span>{playing ? state.phase === 'loading' ? '合成中 · 停止' : '停止朗读' : label}</span>
  </button>{mine && state.error && <span className="tts-error" role="alert">{state.error}</span>}</span>;
}
