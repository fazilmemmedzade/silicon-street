// Pure Web Audio API procedural sound synthesizer (no external mp3 dependencies)

class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private muted = false;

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
    this.ensureContext();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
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
}

export const soundEngine = new SoundEngineImpl();
