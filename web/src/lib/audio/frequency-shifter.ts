// Two all-pass chains whose outputs stay 90 degrees apart from about 50 Hz to 20 kHz at 48 kHz (Olli Niemitalo's design).
const PATH_A = [0.6923878, 0.9360654322959, 0.988229522686, 0.9987488452737].map((a) => a * a);
const PATH_B = [0.4021921162426, 0.856171088242, 0.9722909545651, 0.9952884791278].map((a) => a * a);

/**
 * Moves every frequency up by the same few hertz (single-sideband modulation).
 * Sound that goes round the loop from speaker to microphone comes back a little higher each time, so it never adds up
 * on the same pitch for long enough to turn into a howl: the classic public-address remedy, worth several decibels of
 * volume before feedback. It costs a few cents of pitch on low notes, so it only runs while there is a loop to break.
 * No look-ahead: the delay is a couple of samples.
 */
export class FrequencyShifter {
  /** Hertz added to every frequency. Zero leaves only the all-pass phase, which nobody hears. */
  shift = 0;
  private readonly xa = new Float64Array(8);
  private readonly ya = new Float64Array(8);
  private readonly xb = new Float64Array(8);
  private readonly yb = new Float64Array(8);
  private held = 0;
  private phase = 0;
  private current = 0;
  private readonly turn: number;
  private readonly ease: number;

  constructor(rate: number) {
    this.turn = (2 * Math.PI) / rate;
    this.ease = 1 - Math.exp(-1 / (0.3 * rate)); // the shift comes and goes in a third of a second: no click, no jump in pitch
  }

  process(x: number): number {
    // Each section: y[n] = a² (x[n] + y[n-2]) - x[n-2]
    let a = x, b = x;
    const { xa, ya, xb, yb } = this;
    for (let s = 0, k = 0; s < 4; s++, k += 2) {
      const outA = PATH_A[s]! * (a + ya[k + 1]!) - xa[k + 1]!;
      xa[k + 1] = xa[k]!; xa[k] = a; ya[k + 1] = ya[k]!; ya[k] = outA; a = outA;
      const outB = PATH_B[s]! * (b + yb[k + 1]!) - xb[k + 1]!;
      xb[k + 1] = xb[k]!; xb[k] = b; yb[k + 1] = yb[k]!; yb[k] = outB; b = outB;
    }
    const inPhase = this.held; // path A carries one more sample of delay
    this.held = a;
    this.current += (this.shift - this.current) * this.ease;
    this.phase += this.current * this.turn;
    if (this.phase > Math.PI) this.phase -= 2 * Math.PI;
    return inPhase * Math.cos(this.phase) + b * Math.sin(this.phase);
  }
}
