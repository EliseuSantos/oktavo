import { FrequencyShifter } from "./frequency-shifter";
import { LoopGuard } from "./loop-guard";

const ECHOING = 0.015; // share returning from which the pauses close harder
const MIN_GAIN = 0.5; // the guard never silences the singer
const SHIFT_HZ = 3; // 13 cents at 400 Hz: under what an ear notices in a song, and enough to break the loop
const SHIFT_BONUS = 1.3; // a shifted loop takes 2 to 4 dB more before it howls (simulated rooms); half of that is spent

/**
 * Automatic volume, a gate against the music leaking into the microphone, and a limiter.
 * Runs per sample on the audio thread and never looks ahead, so it adds no delay.
 */
export class VoiceTreatment {
  volume = 1;
  maxGain = 12;
  gain = 1;
  readonly guard: LoopGuard;
  private readonly shifter: FrequencyShifter;
  private envelope = 0;
  reference = 0.05;
  gate = 0;
  private open = 0;
  private readonly rise: number;
  private readonly fall: number;
  private readonly learn: number;
  private readonly follow: number;
  private readonly gateOpen: number;
  private readonly gateClose: number;
  private readonly gateShut: number;
  private readonly forget: number;
  private readonly hold: number;

  constructor(rate: number) {
    const k = (seconds: number) => 1 - Math.exp(-1 / (seconds * rate));
    this.guard = new LoopGuard(rate);
    this.shifter = new FrequencyShifter(rate);
    this.rise = k(0.002);
    this.fall = k(0.08);
    this.learn = k(0.05);
    this.follow = k(0.1);
    this.gateOpen = k(0.003);
    this.gateClose = k(0.15);
    this.gateShut = k(0.04);
    this.forget = 0.5 ** (1 / (40 * rate)); // the reference halves in 40 s, so a pause does not become gain
    this.hold = 0.25 * rate;
  }

  /** Whether the pitch is being nudged to break a loop. */
  get shifting() { return this.shifter.shift !== 0; }

  process(x: number): number {
    const a = Math.abs(x);
    this.envelope += (a - this.envelope) * (a > this.envelope ? this.rise : this.fall);
    if (this.envelope > this.reference) this.reference += (this.envelope - this.reference) * this.learn;
    else this.reference = Math.max(0.01, this.reference * this.forget);
    const { guard } = this, echoing = guard.returning > ECHOING;
    if (this.envelope > this.reference * 0.12 && this.envelope > 0.0015 && this.envelope > Math.min(guard.expected, this.reference * 0.6)) this.open = echoing ? this.hold * 0.25 : this.hold;
    else if (this.open > 0) this.open--;
    const target = this.open > 0 ? 1 : echoing ? 0.06 : 0.3;
    this.gate += (target - this.gate) * (target > this.gate ? this.gateOpen : echoing ? this.gateShut : this.gateClose);
    // Only with the voice coming back from a speaker is there a loop to break; otherwise the pitch stays untouched.
    this.shifter.shift = echoing ? SHIFT_HZ : 0;
    this.gain += (Math.min(Math.max(1, Math.min(this.maxGain, 0.35 / this.reference)), Math.max(MIN_GAIN, (guard.limit * (echoing ? SHIFT_BONUS : 1)) / this.volume)) - this.gain) * this.follow;
    const y = this.shifter.process(x * this.gain * this.gate * this.volume), m = Math.abs(y);
    const out = m < 0.7 ? y : Math.sign(y) * (0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28));
    guard.hear(x, out);
    return out;
  }
}
