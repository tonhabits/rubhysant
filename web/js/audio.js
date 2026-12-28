// Procedural WebAudio soundscape — no audio files, pure synthesis.

export class Sound {
  constructor() {
    this.enabled = localStorage.getItem('rubhysant_sound') !== 'off';
    this.volume = 0.8;
    this.ctx = null;
    this.cfg = { wave: 'sine', base_hz: 392, scale: [0, 2, 4, 7, 9, 12, 14, 16], tempo: 96, decay: 0.9 };
  }
  setConfig(cfg) {
    if (cfg && typeof cfg === 'object') this.cfg = { ...this.cfg, ...cfg };
  }
  setEnabled(v) {
    this.enabled = !!v;
    localStorage.setItem('rubhysant_sound', this.enabled ? 'on' : 'off');
  }
  setVolume(v) {
    const n = Number(v);
    this.volume = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.8;
  }
  _ctx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch { return null; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  _tone(freq, dur, type = 'sine', vol = 0.05, when = 0) {
    if (!this.enabled) return;
    const ctx = this._ctx();
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    vol *= this.volume;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.05, dur));
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + Math.max(0.06, dur) + 0.03);
  }
  note(i) {
    const sc = Array.isArray(this.cfg.scale) && this.cfg.scale.length ? this.cfg.scale : [0, 2, 4, 7, 9];
    const semi = sc[((i % sc.length) + sc.length) % sc.length];
    return (Number(this.cfg.base_hz) || 392) * Math.pow(2, semi / 12);
  }
  move(i = 0) { this._tone(this.note(i), 0.16 + 0.12 * (Number(this.cfg.decay) || 1), this.cfg.wave || 'sine', 0.04); }
  click() { this._tone(660, 0.05, 'triangle', 0.025); }
  error() { this._tone(170, 0.2, 'sawtooth', 0.03); }
  solved() { [0, 4, 7, 12, 16].forEach((s, i) => this._tone(392 * Math.pow(2, s / 12), 0.55, 'sine', 0.055, i * 0.09)); }
  reward() { [0, 7, 12].forEach((s, i) => this._tone(523.25 * Math.pow(2, s / 12), 0.36, 'triangle', 0.045, i * 0.07)); }
  chat() { this._tone(880, 0.07, 'sine', 0.022); }
}

export const sound = new Sound();
