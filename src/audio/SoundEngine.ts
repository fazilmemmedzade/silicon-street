// Pure Web Audio API procedural sound synthesizer (no external mp3 dependencies)

class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private muted = false;
  private sampleBuffers = new Map<string, AudioBuffer>();
  private sampleLoading = new Set<string>();
  private activeSirenSource: AudioBufferSourceNode | null = null;
  private lastCarPassKey = '';

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx) {
      this.preloadSamples(ctx);
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (m) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (this.activeSirenSource) {
        try {
          this.activeSirenSource.stop();
        } catch {
          // ignore
        }
        this.activeSirenSource = null;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    durationMs: number,
    type: OscillatorType = 'square',
    volume = 0.06,
    delayMs = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delayMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationMs / 1000 + 0.02);
  }

  public probeOk(): void {
    this.playTone(1760, 120, 'sine', 0.05);
  }

  public probeShort(): void {
    this.playTone(165, 280, 'sawtooth', 0.07);
    this.playTone(110, 260, 'square', 0.05, 80);
  }

  public biosPostOk(): void {
    this.playTone(980, 130, 'square', 0.045);
  }

  public biosPostFail(): void {
    this.playTone(440, 320, 'square', 0.05, 0);
    this.playTone(440, 320, 'square', 0.05, 420);
    this.playTone(390, 420, 'square', 0.05, 840);
  }

  public solderSizzle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2600;
    const gain = ctx.createGain();
    gain.gain.value = 0.055;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  public screwTurn(): void {
    this.playTone(320, 45, 'triangle', 0.05, 0);
    this.playTone(540, 40, 'triangle', 0.04, 45);
  }

  public fanSpinUp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.9);
    osc.frequency.exponentialRampToValueAtTime(220, now + 1.8);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.9);
  }

  public cashChime(): void {
    this.playTone(880, 90, 'sine', 0.05, 0);
    this.playTone(1320, 180, 'sine', 0.06, 70);
  }

  public auctionBid(): void {
    this.playTone(620, 70, 'triangle', 0.055);
  }

  public auctionGavel(): void {
    this.playTone(180, 120, 'square', 0.07, 0);
    this.playTone(140, 160, 'square', 0.07, 150);
  }

  public raidAlert(): void {
    this.playTone(680, 220, 'sawtooth', 0.05, 0);
    this.playTone(460, 220, 'sawtooth', 0.05, 220);
    this.playTone(680, 220, 'sawtooth', 0.05, 440);
  }

  public policeSiren(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const sample = this.sampleBuffers.get('siren');
    if (sample) {
      if (this.activeSirenSource) {
        try {
          this.activeSirenSource.stop();
        } catch {
          // ignore
        }
        this.activeSirenSource = null;
      }
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = sample;
      const gain = ctx.createGain();
      const dur = sample.duration;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.36, now + 0.08);
      if (dur > 0.35) {
        gain.gain.setValueAtTime(0.36, now + dur - 0.25);
      }
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(gain);
      gain.connect(ctx.destination);
      this.activeSirenSource = src;
      src.onended = () => {
        if (this.activeSirenSource === src) this.activeSirenSource = null;
      };
      src.start(now);
      return;
    }
    this.preloadSamples(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'square';
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1900, now);

    // Classic two-tone wail + Yelp sweep (~2.35s)
    const freqs: Array<[number, number]> = [
      [0.0, 620],
      [0.32, 1080],
      [0.64, 620],
      [0.96, 1080],
      [1.28, 620],
      [1.56, 1180],
      [1.82, 640],
      [2.08, 1180],
      [2.32, 660],
    ];
    osc.frequency.setValueAtTime(620, now);
    osc2.frequency.setValueAtTime(310, now);
    for (const [t, f] of freqs) {
      osc.frequency.linearRampToValueAtTime(f, now + t);
      osc2.frequency.linearRampToValueAtTime(f * 0.5, now + t);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.06);
    gain.gain.setValueAtTime(0.095, now + 2.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 2.45);
    osc2.stop(now + 2.45);
  }

  public parkWin(): void {
    this.playTone(587, 90, 'triangle', 0.055, 0);
    this.playTone(784, 90, 'triangle', 0.06, 85);
    this.playTone(1046, 200, 'triangle', 0.065, 170);
  }

  public waterSplash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const dur = 0.22;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + dur);
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    noise.stop(ctx.currentTime + dur);
    this.playTone(390, 70, 'sine', 0.04, 20);
    this.playTone(590, 80, 'sine', 0.04, 70);
  }

  public tick(): void {
    this.playTone(920, 22, 'triangle', 0.025);
  }

  public errorBuzz(): void {
    this.playTone(180, 160, 'sawtooth', 0.05);
  }

  public click(): void {
    this.playTone(740, 28, 'triangle', 0.03);
  }

  public doorBell(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Mechanical door latch click + wooden thud
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(165, now);
    clickOsc.frequency.exponentialRampToValueAtTime(62, now + 0.055);
    clickGain.gain.setValueAtTime(0.09, now);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.075);

    // 2. Soft door swing air whoosh
    const len = Math.floor(ctx.sampleRate * 0.18);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now + 0.02);
    filter.frequency.exponentialRampToValueAtTime(190, now + 0.2);
    filter.Q.value = 1.4;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.075;
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now + 0.02);

    // 3. Subtle brass shop-door bell shimmer
    this.playTone(1175, 110, 'sine', 0.022, 70);
    this.playTone(1568, 150, 'sine', 0.018, 120);
  }

  public customerLeave(): void {
    this.playTone(523, 85, 'triangle', 0.03, 0);
    this.playTone(392, 110, 'triangle', 0.025, 75);
  }

  public alarmDetector(): void {
    for (let i = 0; i < 4; i++) {
      this.playTone(1320, 110, 'sawtooth', 0.06, i * 210);
      this.playTone(980, 90, 'square', 0.05, i * 210 + 105);
    }
  }

  public phoneCall(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Realistic smartphone DTMF dial taps (1-0-2)
    const taps: Array<[number, number, number]> = [
      [0.0, 697, 1209],
      [0.11, 941, 1336],
      [0.22, 697, 1336],
    ];
    for (const [dt, f1, f2] of taps) {
      this.playTone(f1, 65, 'sine', 0.032, dt * 1000);
      this.playTone(f2, 65, 'sine', 0.032, dt * 1000);
    }

    // 2. Realistic 425Hz ringback tone (line ringing)
    this.playTone(425, 420, 'sine', 0.045, 380);
    this.playTone(425, 380, 'sine', 0.045, 920);

    // 3. Call connected click + brief police dispatch radio squelch
    const sqTime = now + 1.38;
    const len = Math.floor(ctx.sampleRate * 0.14);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.055;
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(sqTime);
    this.playTone(1520, 45, 'sine', 0.03, 1380);
  }

  public carBrake(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft low suspension/brake thud (no harsh white-noise hiss)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.22);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  private loadSample(ctx: AudioContext, key: string, url: string): void {
    if (this.sampleBuffers.has(key) || this.sampleLoading.has(key) || typeof fetch === 'undefined') return;
    this.sampleLoading.add(key);
    void fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('HTTP ' + res.status))))
      .then((arr) => ctx.decodeAudioData(arr))
      .then((buf) => {
        this.sampleBuffers.set(key, buf);
      })
      .catch(() => {
        this.sampleLoading.delete(key);
      });
  }

  private preloadSamples(ctx: AudioContext): void {
    this.loadSample(ctx, 'carPass1', './audio/car-pass-1.mp3');
    this.loadSample(ctx, 'carPass2', './audio/car-pass-2.mp3');
    this.loadSample(ctx, 'carPass3', './audio/car-pass-3.mp3');
    this.loadSample(ctx, 'carPass4', './audio/car-pass-4.mp3');
    this.loadSample(ctx, 'carHorn', './audio/car-horn.wav');
    this.loadSample(ctx, 'siren', './audio/police-siren.mp3');
  }

  public carHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const buf = this.sampleBuffers.get('carHorn');
    if (!buf) {
      this.preloadSamples(ctx);
      return;
    }
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.42, now);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public carPassBy(intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const keys = ['carPass1', 'carPass2', 'carPass3', 'carPass4'].filter((k) =>
      this.sampleBuffers.has(k)
    );
    if (keys.length === 0) {
      this.preloadSamples(ctx);
      return;
    }
    const pool = keys.length > 1 ? keys.filter((k) => k !== this.lastCarPassKey) : keys;
    const chosenKey = pool[Math.floor(Math.random() * pool.length)];
    this.lastCarPassKey = chosenKey;
    const buf = this.sampleBuffers.get(chosenKey)!;
    const now = ctx.currentTime;
    const vol = Math.max(0.28, Math.min(1, intensity)) * 0.44;
    const rate = 0.93 + Math.random() * 0.14;
    const dur = buf.duration / rate;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.14);
    if (dur > 0.45) {
      gain.gain.setValueAtTime(vol, now + dur - 0.28);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public mumble(mood: 'friendly' | 'stern' | 'angry' | 'shady' | 'thief' = 'friendly'): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Warm simulator-style human mumbling ("hm-hmm", no spoken words, mood-driven intonation)
    const syllables = mood === 'thief' ? 3 : mood === 'angry' ? 4 : 3;
    const basePitch =
      mood === 'angry'
        ? 112
        : mood === 'stern'
          ? 124
          : mood === 'shady'
            ? 138
            : mood === 'thief'
              ? 215
              : 168;
    const stepSec = mood === 'thief' ? 0.105 : mood === 'angry' ? 0.095 : 0.125;

    for (let i = 0; i < syllables; i++) {
      const now = ctx.currentTime + i * stepSec;
      const dur = mood === 'thief' ? 0.08 : 0.105;

      // Blend warm fundamental sine + soft triangle chest resonance (zero harsh synth buzz)
      const fund = ctx.createOscillator();
      const chest = ctx.createOscillator();
      fund.type = 'sine';
      chest.type = 'triangle';

      const jitter = (Math.random() - 0.5) * 10;
      const startF =
        mood === 'angry'
          ? basePitch + (syllables - i) * 6 + jitter
          : mood === 'friendly'
            ? basePitch + i * 11 + jitter
            : mood === 'thief'
              ? basePitch + (i % 2 === 0 ? 28 : -10)
              : basePitch + jitter;
      const endF =
        mood === 'friendly'
          ? startF * (i === syllables - 1 ? 1.18 : 1.06)
          : mood === 'angry'
            ? startF * 0.82
            : mood === 'thief'
              ? startF * 1.14
              : startF * 0.94;

      fund.frequency.setValueAtTime(startF, now);
      fund.frequency.exponentialRampToValueAtTime(Math.max(70, endF), now + dur);
      chest.frequency.setValueAtTime(startF * 2, now);
      chest.frequency.exponentialRampToValueAtTime(Math.max(140, endF * 2), now + dur);

      // Nasal/mouth formant lowpass so it sounds like muffled human humming ("mhm")
      const formant = ctx.createBiquadFilter();
      formant.type = 'lowpass';
      formant.frequency.setValueAtTime(mood === 'shady' ? 420 : mood === 'angry' ? 560 : 680, now);
      formant.Q.value = 1.8;

      const chestGain = ctx.createGain();
      chestGain.gain.value = 0.28;

      const master = ctx.createGain();
      const peak = mood === 'shady' ? 0.085 : 0.13;
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(peak, now + 0.022);
      master.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      fund.connect(formant);
      chest.connect(chestGain);
      chestGain.connect(formant);
      formant.connect(master);
      master.connect(ctx.destination);

      fund.start(now);
      chest.start(now);
      fund.stop(now + dur + 0.015);
      chest.stop(now + dur + 0.015);
    }
  }
}

export const soundEngine = new SoundEngineImpl();
