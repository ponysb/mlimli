// Wall-clock time advances during system sleep, while client heartbeats stop.
// Give clients a fresh lease when the cleanup timer resumes after a long pause.
export class RuntimeLeases extends Map {
  constructor({ now = Date.now, ttlMs = 90000, pauseMs = 45000, onPause = () => {} } = {}) {
    super();
    this.now = now;
    this.ttlMs = ttlMs;
    this.pauseMs = pauseMs;
    this.onPause = onPause;
    this.lastCheck = this.idleGraceStarted = now();
  }

  touch(id) {
    this.prune();
    this.set(id, this.now());
  }

  prune() {
    const now = this.now();
    const gap = now - this.lastCheck;
    this.lastCheck = now;
    if (gap > this.pauseMs || gap < 0) {
      this.idleGraceStarted = now;
      for (const id of this.keys()) this.set(id, now);
      this.onPause(gap);
    }
    for (const [id, touched] of this) if (now - touched > this.ttlMs) this.delete(id);
  }

  idleExpired() {
    this.prune();
    return !this.size && this.now() - this.idleGraceStarted > this.ttlMs;
  }
}
