export const SILENT_WAVE = Object.freeze(Array(48).fill(0));

// Only measured RMS values enter this history. No audio or timers are retained.
export class MeetingAudioMeter {
  snapshot = SILENT_WAVE;
  listeners = new Set();
  subscribe = listener => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  getSnapshot = () => this.snapshot;
  push(level) {
    if (!Number.isFinite(level)) return;
    this.snapshot = [...this.snapshot.slice(1), Math.min(1, Math.max(0, level))];
    for (const listener of this.listeners) listener();
  }
  reset() {
    this.snapshot = SILENT_WAVE;
    for (const listener of this.listeners) listener();
  }
}

// A fixed -60..0 dBFS scale makes quiet speech visible without auto-gain
// amplifying silence. Each bar represents 50 ms from the recording audio bus.
export function waveHeight(rms) {
  if (!Number.isFinite(rms) || rms <= 0.001) return 2;
  return 2 + Math.min(1, Math.max(0, (20 * Math.log10(rms) + 60) / 60)) * 26;
}
