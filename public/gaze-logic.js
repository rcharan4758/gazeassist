(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GazeLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const QWORDS = /^(what|why|how|when|where|who|which|can|could|do|does|did|is|are|was|were|will|would|should|explain|describe|tell me|define|compare)\b/i;

  function isQuestion(text) {
    const t = String(text || '').trim();
    if (t.length < 4) return false;
    return /\?\s*$/.test(t) || QWORDS.test(t);
  }

  // Average of the last n gaze points; gaze estimates are noisy, so a raw point is never trusted.
  function smooth(points, n = 8) {
    const p = points.slice(-n);
    if (!p.length) return null;
    let x = 0, y = 0;
    for (const q of p) { x += q.x; y += q.y; }
    return { x: x / p.length, y: y / p.length };
  }

  // Fires once when the gaze rests on the same block long enough. A short glance away
  // (graceMs) does not reset the timer, because estimates jitter across block edges.
  class DwellTracker {
    constructor({ dwellMs = 1200, graceMs = 300 } = {}) {
      this.dwellMs = dwellMs; this.graceMs = graceMs;
      this.cur = null; this.since = 0; this.lastSeen = 0; this.fired = false;
    }
    update(id, now) {
      if (id === this.cur) {
        this.lastSeen = now;
      } else if (this.cur !== null && now - this.lastSeen < this.graceMs) {
        /* brief blip: keep the current block */
      } else {
        this.cur = id; this.since = now; this.lastSeen = now; this.fired = false;
      }
      let progress = 0, fire = false;
      if (this.cur !== null) {
        progress = Math.min(1, (now - this.since) / this.dwellMs);
        if (progress >= 1 && !this.fired) { this.fired = true; fire = true; }
      }
      return { id: this.cur, progress, fire };
    }
    reset() { this.cur = null; this.fired = false; }
  }

  // Rolling per-session limiter for the serverless function.
  function makeLimiter(max, windowMs) {
    const hits = new Map();
    return function allow(key, now = Date.now()) {
      const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return false; }
      arr.push(now); hits.set(key, arr);
      if (hits.size > 5000) hits.clear();
      return true;
    };
  }

  return { isQuestion, smooth, DwellTracker, makeLimiter };
});
