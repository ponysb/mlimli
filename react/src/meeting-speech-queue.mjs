// An append-only reply becomes speakable at phrase boundaries. All phrases
// share one playback session; polling snapshots never restart a sentence.
export class MeetingSpeechQueue {
  constructor(reply) {
    this.id = reply.id; this.at = reply.at; this.urgent = reply.urgent;
    this.text = ''; this.offset = 0; this.chunks = []; this.done = false;
    this.update(reply);
  }
  update(reply) {
    if (this.done) return;
    if (reply.status === 'cancelled' || !reply.text.startsWith(this.text.slice(0, this.offset))) { this.cancel(); return; }
    this.text = reply.text;
    let phrase = '';
    for (const character of this.text.slice(this.offset)) {
      phrase += character;
      if (/[。！？!?\n]/.test(character) || (phrase.length >= 24 && /[，,；;：:]/.test(character)) || phrase.length >= 80) {
        this.chunks.push(phrase); this.offset += phrase.length; phrase = '';
      }
    }
    if (reply.status === 'done') {
      if (phrase.trim()) this.chunks.push(phrase);
      this.offset = this.text.length; this.done = true;
    }
    this.wake?.();
  }
  cancel() { this.done = true; this.chunks = []; this.wake?.(); }
  [Symbol.asyncIterator]() { return this; }
  async next() {
    while (!this.chunks.length && !this.done) await new Promise(resolve => { this.wake = resolve; });
    return this.chunks.length ? { value: this.chunks.shift(), done: false } : { done: true };
  }
  async return() { this.cancel(); return { done: true }; }
}
