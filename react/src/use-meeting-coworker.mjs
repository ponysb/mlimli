import { useEffect, useRef, useState } from 'react';
import { getTtsPlayback, playTtsStream, stopTts } from './local-tts.mjs';
import { MeetingSpeechQueue } from './meeting-speech-queue.mjs';

export function useMeetingCoworker(meeting, phase) {
  const [state, setState] = useState(null), [error, setError] = useState(''), [muted, updateMuted] = useState(meeting?.coworker?.speechEnabled === false);
  const runtime = useRef({});
  const id = meeting?.id, enabled = meeting?.coworker?.enabled === true;
  const active = enabled && phase === 'recording';
  const owner = id ? `meeting:${id}` : '';
  runtime.current.active = active;
  runtime.current.muted = muted;
  const cancelSpeech = () => {
    const current = runtime.current;
    if (current.reply) { current.seen.add(current.reply.id); current.reply.cancel(); current.reply = null; }
    current.pending = null; stopTts(owner);
  };
  useEffect(() => {
    setState(meeting?.coworker || null); setError(''); updateMuted(meeting?.coworker?.speechEnabled === false);
    runtime.current = { id, seen: new Set((meeting?.coworker?.messages || []).map(item => item.id)), lastVoice: Date.now(), active, muted: meeting?.coworker?.speechEnabled === false };
    return () => { if (owner) cancelSpeech(); };
  }, [id]);
  useEffect(() => { if (['finished', 'paused'].includes(phase)) setState(meeting?.coworker || null); }, [id, phase, meeting?.coworker]);
  useEffect(() => {
    if (!active) { if (owner) cancelSpeech(); return; }
    let disposed = false, timer;
    const controller = new AbortController();
    const poll = async () => {
      try {
        const response = await fetch(`/api/speech/sessions/${id}/coworker`, { signal: controller.signal });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error || '数字员工状态读取失败');
        if (!disposed) {
          setState(value); setError('');
          const latest = value.messages?.findLast(item => item.role === 'assistant');
          const reply = value.replyStream || (latest && { ...latest, status: 'done' });
          const current = runtime.current;
          if (current.muted && reply?.id) current.seen.add(reply.id);
          if (reply?.status === 'cancelled' && current.reply?.id === reply.id) cancelSpeech();
          else if (reply && reply.status !== 'cancelled' && !current.seen.has(reply.id) && (current.reply?.id === reply.id || Date.now() - reply.at < 15000) && !current.muted) {
            if (current.reply?.id !== reply.id) {
              if (current.reply) cancelSpeech();
              current.reply = new MeetingSpeechQueue(reply); current.pending = current.reply;
            } else current.reply.update(reply);
          }
          // The server cancels stale reply IDs; microphone activity also
          // interrupts locally before the next transcript round trip.
        }
      } catch (failure) { if (!disposed) setError(failure.message); }
      finally { if (!disposed) timer = setTimeout(poll, 200); }
    };
    poll();
    return () => { disposed = true; clearTimeout(timer); controller.abort(); cancelSpeech(); };
  }, [id, active]);
  useEffect(() => {
    if (!active || muted) { if (owner) cancelSpeech(); return; }
    const timer = setInterval(() => {
      const current = runtime.current, reply = current.pending;
      if (!reply || !reply.chunks.length || Date.now() - current.lastVoice < (reply.urgent ? 300 : 500)) return;
      current.pending = null;
      if (Date.now() - reply.at > 15000 || (getTtsPlayback().owner && getTtsPlayback().owner !== owner)) { reply.cancel(); current.seen.add(reply.id); return; }
      playTtsStream(owner, reply).then(() => {
        current.seen.add(reply.id);
        if (current.reply === reply) current.reply = null;
        const playback = getTtsPlayback();
        if (playback.owner === owner && playback.phase === 'error') setError(`语音未播出：${playback.error}。文字回应已保留。`);
      });
    }, 80);
    return () => clearInterval(timer);
  }, [id, active, muted]);
  const setMuted = next => {
    runtime.current.muted = next;
    if (next) cancelSpeech();
    updateMuted(next);
    fetch(`/api/speech/sessions/${id}/coworker`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ speechEnabled: !next }) }).then(async response => {
      if (!response.ok) { const value = await response.json(); throw new Error(value.error || '语音设置保存失败'); }
    }).catch(failure => setError(failure.message));
  };
  const hear = data => {
    if (!runtime.current.active) return;
    const owner = `meeting:${runtime.current.id}`;
    // Local energy detection cancels playback before a network ASR round trip.
    const samples = new Int16Array(data); let energy = 0;
    for (let index = 0; index < samples.length; index += 8) energy += (samples[index] / 32768) ** 2;
    if (Math.sqrt(energy / Math.max(1, Math.ceil(samples.length / 8))) > 0.025) {
      runtime.current.lastVoice = Date.now();
      if (runtime.current.reply) {
        runtime.current.seen.add(runtime.current.reply.id); runtime.current.reply.cancel(); runtime.current.reply = null;
      }
      runtime.current.pending = null;
      if (getTtsPlayback().owner === owner) stopTts(owner);
    }
  };
  const send = async body => {
    cancelSpeech();
    const response = await fetch(`/api/speech/sessions/${id}/coworker`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || '数字员工操作失败');
    setState(value);
  };
  return { state: state || meeting?.coworker, error, muted, setMuted, hear, send, stopSpeech: cancelSpeech };
}
