/**
 * เสียงทั้งหมดสังเคราะห์ด้วย Web Audio (ไม่มีไฟล์เสียง → ไม่เพิ่มขนาดเว็บ ไม่ต้องโหลด)
 * เสียงมอเตอร์และเสียงกระทบประกอบจากคลื่นสังเคราะห์กับสัญญาณรบกวน
 * ต้องเรียก start() จากการกดปุ่มของผู้ใช้ก่อน (เบราว์เซอร์ไม่อนุญาตให้เล่นเสียงเอง)
 */
const VOLUME = 0.50;
export type FlightAudioState = "idle" | "running" | "blocked" | "unavailable";
// โน้ตเพนทาโทนิก: ติ๊งต่อเนื่องแล้วฟังไม่ขัดหู
const PENTA = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093];

const SPEED_OF_SOUND = 343; // m/s, approximate at 20 °C
const ROTOR_BLADES = 2;

export function bladePassingHz(rpm: number, blades = ROTOR_BLADES) {
  return blades * rpm / 60;
}

type RotorSound = {
  guarded?: boolean;
  radialSpeed?: number; // m/s, positive while moving away from the listener
  climb?: number; // m/s, positive while going up
  at?: number; // Web Audio time, used for offline rendering
};

export class FlightAudio {
  private ctx: BaseAudioContext | null = null;
  private liveContext: AudioContext | null = null;
  private onState?: (state: FlightAudioState) => void;
  private pendingTest = false;
  private master: GainNode | null = null;
  private bus: GainNode | null = null; // ทางเข้าของเอฟเฟกต์ (ผ่านเสียงสะท้อน)
  private motorGain: GainNode | null = null;
  private motorOscs: OscillatorNode[] = [];
  private motorRatio: number[] = [];
  private guardRotors: OscillatorNode[] = [];
  private guardGain: GainNode | null = null;
  private rotorPosition: StereoPannerNode | null = null;
  private whine: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;
  private motorFilter: BiquadFilterNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private airGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private tingStep = 0;
  muted = false;

  constructor(offline?: OfflineAudioContext) {
    if (offline) this.connect(offline);
  }

  get ready() { return !!this.ctx; }

  start(onState?: (state: FlightAudioState) => void) {
    if (onState) this.onState = onState;
    if (this.ctx && !this.liveContext) return;

    try {
      if (this.liveContext?.state === 'closed') {
        const report = this.onState;
        this.dispose();
        this.onState = report;
      }
      if (!this.liveContext) {
        const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) { this.onState?.('unavailable'); return; }
        this.liveContext = new Context();
        this.connect(this.liveContext);
        this.liveContext.onstatechange = () => this.reportState();
      }
      const context = this.liveContext;
      this.reportState();
      if (context.state !== 'running') {
        const report = () => { if (this.liveContext === context) this.reportState(); };
        void context.resume().then(report, report);
      }
    } catch {
      const report = this.onState;
      this.dispose();
      report?.('unavailable');
    }
  }

  private reportState() {
    if (!this.liveContext) return;
    const running = this.liveContext.state === 'running';
    this.onState?.(running ? 'running' : 'blocked');
    if (running && this.pendingTest) {
      this.pendingTest = false;
      this.tone(620, 0.32, { gain: 0.24, attack: 0.018 });
      this.tone(1240, 0.18, { gain: 0.035, attack: 0.018 });
    }
  }

  private connect(ctx: BaseAudioContext) {
    this.ctx = ctx;

    // ปลายทาง: ตัดเสียงสูง → คอมเพรสเซอร์เบาๆ → ลำโพง
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 6500;
    soften.Q.value = 0.4;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.ratio.value = 3;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : VOLUME;
    this.rotorPosition = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const rotorOutput = this.rotorPosition ?? this.master;
    this.rotorPosition?.connect(this.master);
    this.master.connect(soften).connect(comp).connect(ctx.destination);

    // เสียงสะท้อนบางๆ ให้เสียงนุ่ม (หน่วง 0.16 วิ ย้อนกลับ 25% ตัดเสียงสูงทุกรอบ)
    this.bus = ctx.createGain();
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.16;
    const fb = ctx.createGain();
    fb.gain.value = 0.25;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    const dampen = ctx.createBiquadFilter();
    dampen.type = 'lowpass';
    dampen.frequency.value = 2400;
    this.bus.connect(this.master);
    this.bus.connect(delay);
    delay.connect(dampen).connect(fb).connect(delay);
    dampen.connect(wet).connect(this.master);

    // ตัวอย่างสัญญาณรบกวนสีขาว 1 วินาที (ใช้ทำเสียงลม)
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // Blade loading is periodic at the blade-pass frequency. The guard ribs
    // disturb the flow near the tips and add sharper pulses at its harmonics.
    const FINE = [1, 1.019, 0.985, 1.035];
    const rotorWave = ctx.createPeriodicWave(new Float32Array(7), Float32Array.from([0, 1, 0.43, 0.22, 0.12, 0.06, 0.03]));
    const guardWave = ctx.createPeriodicWave(
      Float32Array.from([0, 0.11, 0.58, 0.82, 0.76, 0.58, 0.43, 0.32, 0.21, 0.13, 0.08, 0.04]),
      new Float32Array(12),
    );
    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 900;
    this.motorFilter.Q.value = 0.8;
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 780;
    body.Q.value = 1.1;
    body.gain.value = 3;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;
    this.guardGain = ctx.createGain();
    this.guardGain.gain.value = 0;
    this.guardGain.connect(this.motorFilter);
    const voices = ctx.createGain();
    voices.gain.value = 0.22;
    const jitter = ctx.createOscillator();
    jitter.frequency.value = 7.3;
    const jitterDepth = ctx.createGain();
    jitterDepth.gain.value = 14;
    jitter.connect(jitterDepth);
    for (const ratio of FINE) {
      const rotor = ctx.createOscillator();
      const interaction = ctx.createOscillator();
      rotor.setPeriodicWave(rotorWave);
      interaction.setPeriodicWave(guardWave);
      rotor.frequency.value = interaction.frequency.value = 200 * ratio;
      jitterDepth.connect(rotor.detune);
      jitterDepth.connect(interaction.detune);
      rotor.connect(voices);
      interaction.connect(this.guardGain);
      rotor.start();
      interaction.start();
      this.motorOscs.push(rotor);
      this.guardRotors.push(interaction);
      this.motorRatio.push(ratio);
    }
    jitter.start();
    voices.connect(this.motorFilter).connect(body).connect(this.motorGain).connect(rotorOutput);

    // เสียงหวีดของมอเตอร์ (ความถี่สูง เบามาก)
    this.whine = ctx.createOscillator();
    this.whine.type = 'sine';
    this.whine.frequency.value = 2600;
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whine.connect(this.whineGain).connect(rotorOutput);
    this.whine.start();

    // เสียงลมตีใบพัด: กว้างตั้งแต่ย่านกลางถึงสูง
    const air = ctx.createBufferSource();
    air.buffer = buf;
    air.loop = true;
    const airHp = ctx.createBiquadFilter();
    airHp.type = 'highpass';
    airHp.frequency.value = 450;
    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'lowpass';
    this.airFilter.frequency.value = 2500;
    this.airFilter.Q.value = 0.5;
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0;
    air.connect(airHp).connect(this.airFilter).connect(this.airGain).connect(rotorOutput);
    air.start();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : VOLUME, this.ctx.currentTime, 0.04);
  }

  /** Rotor level is simulated throttle, rather than measured RPM. */
  motor(level: number, speed: number, pan = 0, distance = 1, properties: RotorSound = {}) {
    if (!this.ctx || !this.motorGain || !this.motorFilter || !this.airGain || !this.airFilter) return;
    const now = properties.at ?? this.ctx.currentTime;
    const radialSpeed = Math.max(-25, Math.min(25, properties.radialSpeed ?? 0));
    const doppler = SPEED_OF_SOUND / (SPEED_OF_SOUND + radialSpeed);
    const proximity = 1 / Math.max(0.65, distance);
    const throttle = Math.max(0, Math.min(1, level));
    const climb = Math.max(-1, Math.min(2, properties.climb ?? 0));
    // Small two-bladed quad operating point. Actual RPM depends on battery,
    // propeller and controller. The reference revs are an audio calibration.
    const rpm = 1800 + throttle * (9900 + speed * 2300 + climb * 1100);
    const f = bladePassingHz(rpm) * doppler;
    const pressure = throttle ** 1.8 * (0.72 + 0.36 * speed + 0.10 * climb);
    const guards = properties.guarded ? 1 : 0;
    this.rotorPosition?.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.06);
    for (const [i, rotor] of this.motorOscs.entries()) {
      rotor.frequency.setTargetAtTime(f * this.motorRatio[i], now, 0.06);
      this.guardRotors[i].frequency.setTargetAtTime(f * this.motorRatio[i], now, 0.06);
    }
    this.guardGain?.gain.setTargetAtTime(guards * (0.19 + speed * 0.08), now, 0.065);
    this.motorFilter.frequency.setTargetAtTime((850 + throttle * 3200 + guards * 1050) / (1 + 0.055 * distance), now, 0.12);
    this.motorGain.gain.setTargetAtTime(proximity * pressure * 0.43, now, 0.10);
    this.airFilter.frequency.setTargetAtTime((1250 + throttle * 2900 + guards * 720) / (1 + 0.075 * distance), now, 0.15);
    this.airGain.gain.setTargetAtTime(proximity * pressure * (0.053 + speed * 0.035 + guards * 0.052), now, 0.13);
    if (this.whine && this.whineGain) {
      this.whine.frequency.setTargetAtTime(14 * rpm / 60 * doppler, now, 0.10);
      this.whineGain.gain.setTargetAtTime(proximity * pressure * 0.011, now, 0.12);
    }
  }

  private tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number; at?: number; attack?: number } = {}) {
    if (!this.ctx || !this.bus) return;
    const t0 = this.ctx.currentTime + (opts.at ?? 0);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.2, t0 + (opts.attack ?? 0.02));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.bus);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  private noise(dur: number, opts: { type?: BiquadFilterType; from: number; to?: number; gain?: number; q?: number; at?: number }) {
    if (!this.ctx || !this.bus || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + (opts.at ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.Q.value = opts.q ?? 0.7;
    f.frequency.setValueAtTime(opts.from, t0);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.15, t0 + Math.min(0.08, dur / 2.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.bus);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  /** "ติ๊ง" ระฆังเล็ก: ไซน์ + โอเวอร์โทนเบาๆ ค่อยๆ จาง · n = ลำดับ (ไล่โน้ตขึ้นตามเพนทาโทนิก) · bright = วงคะแนนสูงเสียงสูงขึ้น */
  ting(n = 0, soft = false, bright = 0) {
    if (!this.ctx) return;
    const f = PENTA[(this.tingStep + n) % PENTA.length] * (1 + bright * 0.01);
    const g = soft ? 0.06 : 0.16;
    this.tone(f, soft ? 0.7 : 1.1, { type: 'sine', gain: g, attack: 0.008 });
    this.tone(f * 2.01, soft ? 0.3 : 0.5, { type: 'sine', gain: g * 0.3, attack: 0.008 });
  }

  resetTing() { this.tingStep = 0; }

  /** เสียงเอฟเฟกต์ตามเหตุการณ์ในการบิน */
  sfx(kind: 'count' | 'go' | 'takeoff' | 'land' | 'load' | 'hold' | 'drop' | 'pop' | 'shot' | 'hit' | 'miss' | 'win' | 'error' | 'beep', n = 0) {
    if (!this.ctx) return;
    switch (kind) {
      case 'count': this.tone(523, 0.22, { gain: 0.1, attack: 0.03 }); break;
      case 'go': this.tone(784, 0.5, { gain: 0.12, attack: 0.03 }); this.tone(1175, 0.7, { gain: 0.09, at: 0.08, attack: 0.03 }); break;
      case 'takeoff': this.noise(1.2, { type: 'bandpass', from: 600, to: 2800, gain: 0.05, q: 0.5 }); break;
      case 'land': this.noise(0.9, { type: 'bandpass', from: 2400, to: 500, gain: 0.05, q: 0.5 }); break;
      case 'load': for (let i = 0; i < 4; i++) this.tone(330 + i * 40, 0.12, { type: 'triangle', gain: 0.05, at: i * 0.22, attack: 0.01 }); break;
      case 'beep': for (let i = 0; i < Math.max(1, Math.min(10, n)); i++) this.tone(880, 0.14, { type: 'square', gain: 0.055, at: i * 0.3, attack: 0.004 }); break;
      case 'hold': this.noise(0.35, { type: 'bandpass', from: 1100, to: 300, gain: 0.07, q: 0.7 }); this.tone(392, 0.35, { gain: 0.07, attack: 0.02 }); this.tone(587, 0.5, { gain: 0.07, at: 0.12, attack: 0.02 }); break;
      case 'drop': this.tone(520, 0.12, { to: 240, gain: 0.07, attack: 0.01 }); break;
      case 'pop': this.noise(0.18, { type: 'bandpass', from: 1400, to: 500, gain: 0.22, q: 0.9 }); this.tone(260, 0.16, { type: 'triangle', to: 120, gain: 0.1, attack: 0.005 }); break;
      case 'shot': this.noise(0.28, { type: 'bandpass', from: 500, to: 2600, gain: 0.1, q: 1 }); break;
      case 'hit': this.tone(170, 0.12, { type: 'triangle', to: 100, gain: 0.14, attack: 0.005 }); this.ting(0, false, n); break;
      case 'miss': this.tone(220, 0.4, { type: 'triangle', to: 130, gain: 0.07, attack: 0.03 }); break;
      case 'win': [523.3, 659.3, 784, 1046.5].forEach((f, i) => { this.tone(f, 0.9, { type: 'sine', gain: 0.1, at: i * 0.14, attack: 0.03 }); this.tone(f * 2, 0.5, { type: 'sine', gain: 0.025, at: i * 0.14, attack: 0.03 }); }); break;
      case 'error': this.tone(180, 0.6, { type: 'triangle', to: 110, gain: 0.1, attack: 0.04 }); break;
    }
  }

  testOutput(onState: (state: FlightAudioState) => void) {
    // Retry with a new device connection if the previous context never resumed.
    if (this.liveContext && this.liveContext.state !== 'running') this.dispose();
    this.setMuted(false);
    this.pendingTest = true;
    this.start(onState);
  }

  servo(at = 0) {
    this.noise(0.14, { from: 1400, to: 680, gain: 0.055, q: 2.7, at });
    this.tone(183, 0.035, { to: 88, gain: 0.045, attack: 0.003, at: at + 0.12 });
  }

  ballImpact(inBasket: boolean, strength = 1, at = 0) {
    const f = inBasket ? 460 + Math.random() * 145 : 230 + Math.random() * 90;
    this.noise(0.058, { from: f * 3, to: f * 1.4, gain: 0.09 * strength, q: 1.15, at });
    this.tone(f, 0.062, { to: f * 0.7, gain: 0.046 * strength, attack: 0.004, at });
  }

  contact(hard = false, at = 0) {
    this.noise(hard ? 0.32 : 0.12, { from: hard ? 1900 : 840, to: 230, gain: hard ? 0.32 : 0.14, q: 0.85, at });
    this.tone(hard ? 135 : 98, 0.15, { to: 49, gain: hard ? 0.27 : 0.115, attack: 0.004, at });
  }

  stopMotor() { this.motor(0, 0); }

  dispose() {
    this.pendingTest = false;
    [...this.motorOscs, ...this.guardRotors, this.whine].forEach((o) => { try { o?.stop(); } catch { /* หยุดไปแล้ว */ } });
    this.motorOscs = []; this.guardRotors = []; this.motorRatio = [];
    if (this.liveContext) {
      this.liveContext.onstatechange = null;
      if (this.liveContext.state !== 'closed') void this.liveContext.close().catch(() => {});
    }
    this.onState = undefined;
    this.liveContext = null;
    this.ctx = null;
  }
}
