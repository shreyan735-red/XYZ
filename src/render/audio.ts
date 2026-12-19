// Synthesised Web Audio: engine (two detuned oscillators through a low-pass),
// tyre squeal, scrape noise and crash hits. Started on the first touch / key.
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engA!: OscillatorNode;
  private engB!: OscillatorNode;
  private engGain!: GainNode;
  private engFilter!: BiquadFilterNode;
  private squealOsc!: OscillatorNode;
  private squealGain!: GainNode;
  private scrapeGain!: GainNode;
  private scrapeFilter!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private lastCrash = 0;

  get started(): boolean {
    return this.ctx !== null;
  }

  start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 600;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0.0;
    this.engA = ctx.createOscillator();
    this.engA.type = 'sawtooth';
    this.engB = ctx.createOscillator();
    this.engB.type = 'square';
    this.engA.connect(this.engFilter);
    this.engB.connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.master);
    this.engA.start();
    this.engB.start();

    this.squealOsc = ctx.createOscillator();
    this.squealOsc.type = 'triangle';
    this.squealOsc.frequency.value = 950;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    this.squealOsc.connect(this.squealGain).connect(this.master);
    this.squealOsc.start();

    // white noise buffer, reused for scrape and crashes
    const len = ctx.sampleRate * 1.5;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.scrapeFilter = ctx.createBiquadFilter();
    this.scrapeFilter.type = 'bandpass';
    this.scrapeFilter.frequency.value = 2500;
    this.scrapeFilter.Q.value = 2;
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0;
    src.connect(this.scrapeFilter).connect(this.scrapeGain).connect(this.master);
    src.start();
  }

  /** speed m/s, throttle 0..1, slip m/s, scrape m/s */
  update(speed: number, throttle: number, slip: number, scrape: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const v = Math.abs(speed);
    // fake 6-speed gearbox
    const gearTop = [0, 14, 24, 33, 42, 50, 60];
    let g = 1;
    while (g < 6 && v > gearTop[g]) g++;
    const lo = gearTop[g - 1];
    const frac = Math.min(1, (v - lo) / (gearTop[g] - lo));
    const rpm = 900 + frac * 5600 + throttle * 400;
    const f = rpm / 60;
    this.engA.frequency.setTargetAtTime(f, t, 0.03);
    this.engB.frequency.setTargetAtTime(f * 0.5 * 1.01, t, 0.03);
    this.engFilter.frequency.setTargetAtTime(400 + throttle * 1800 + frac * 600, t, 0.05);
    this.engGain.gain.setTargetAtTime(0.07 + throttle * 0.12, t, 0.05);
    this.squealGain.gain.setTargetAtTime(Math.min(0.12, Math.max(0, slip - 2.5) * 0.02), t, 0.05);
    this.squealOsc.frequency.setTargetAtTime(850 + Math.min(400, slip * 20), t, 0.1);
    this.scrapeGain.gain.setTargetAtTime(Math.min(0.5, Math.max(0, scrape - 1) * 0.05), t, 0.03);
  }

  /** Crash hit: noise burst + metallic clank, louder for harder impacts (m/s). */
  crash(strength: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (t - this.lastCrash < 0.08) return;
    this.lastCrash = t;
    const amp = Math.min(1, strength / 15);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.value = 900 + amp * 2500;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(amp * 0.9, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + amp * 0.6);
    src.connect(bp).connect(gn).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 1.2);
    for (const fr of [180, 247, 333, 412]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = fr * (0.9 + Math.random() * 0.2);
      const og = ctx.createGain();
      og.gain.setValueAtTime(amp * 0.07, t);
      og.gain.exponentialRampToValueAtTime(0.0005, t + 0.18 + amp * 0.4);
      o.connect(og).connect(this.master);
      o.start(t);
      o.stop(t + 0.8);
    }
  }

  glass(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5000;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.35, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    src.connect(hp).connect(gn).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.6);
  }
}
