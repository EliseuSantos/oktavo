/**
 * Automatic volume, a gate against the music leaking into the microphone, and a limiter.
 * Runs per sample on the audio thread and never looks ahead, so it adds no delay.
 */
export class VoiceTreatment {
  volume = 1;
  maxGain = 12;
  gain = 1;
  private envelope = 0;
  private reference = 0.05;
  private gate = 0;
  private open = 0;
  private readonly rise: number;
  private readonly fall: number;
  private readonly learn: number;
  private readonly follow: number;
  private readonly gateOpen: number;
  private readonly gateClose: number;
  private readonly forget: number;
  private readonly hold: number;

  constructor(rate: number) {
    const k = (seconds: number) => 1 - Math.exp(-1 / (seconds * rate));
    this.rise = k(0.002);
    this.fall = k(0.08);
    this.learn = k(0.05);
    this.follow = k(0.1);
    this.gateOpen = k(0.003);
    this.gateClose = k(0.15);
    this.forget = 0.5 ** (1 / (40 * rate)); // the reference halves in 40 s, so a pause does not become gain
    this.hold = 0.25 * rate;
  }

  process(x: number): number {
    const a = Math.abs(x);
    this.envelope += (a - this.envelope) * (a > this.envelope ? this.rise : this.fall);
    if (this.envelope > this.reference) this.reference += (this.envelope - this.reference) * this.learn;
    else this.reference = Math.max(0.01, this.reference * this.forget);
    if (this.envelope > this.reference * 0.12 && this.envelope > 0.0015) this.open = this.hold;
    else if (this.open > 0) this.open--;
    const target = this.open > 0 ? 1 : 0.3;
    this.gate += (target - this.gate) * (target > this.gate ? this.gateOpen : this.gateClose);
    this.gain += (Math.max(1, Math.min(this.maxGain, 0.35 / this.reference)) - this.gain) * this.follow;
    const y = x * this.gain * this.gate * this.volume, m = Math.abs(y);
    return m < 0.7 ? y : Math.sign(y) * (0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28));
  }
}
