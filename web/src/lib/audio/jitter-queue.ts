/**
 * Short queue for raw voice: holds only what the network oscillates and gives the excess back little by little.
 * Positions are in samples at the output rate.
 */
export class JitterQueue {
  /** Extra samples kept to survive the network. Grows on a miss, shrinks when calm. */
  guard: number;
  misses = 0;
  received = 0;
  lost = 0;
  private readonly ring: Float32Array;
  private write = 0;
  private read = 0;
  private playing = false;
  private lowest = Infinity;
  private elapsed = 0;
  private calm = 0;
  private step = 1;
  private fade = 0;
  private sequence = -1;
  private lastIn = 0;
  private lastOut = 0;

  /** `burst`: how many samples the device pulls at once. TVs ask for large blocks. */
  constructor(private readonly rate: number, private readonly burst = 0) {
    this.ring = new Float32Array(rate);
    this.guard = 0.006 * rate;
  }

  get filled() { return this.write - this.read; }

  /** Whether that packet is still missing and in time to be played. */
  lacks(sequence: number) { return this.sequence >= 0 && sequence > this.sequence; }

  push(sequence: number, samples: Int16Array, sourceRate: number) {
    const missing = this.sequence < 0 ? 0 : (sequence - this.sequence - 1) | 0;
    if (missing < 0 && missing > -500) return; // too late to be useful
    this.sequence = sequence;
    this.received++;
    const step = sourceRate / this.rate, count = Math.round(samples.length / step);
    if (missing > 0) this.lost += missing;
    if (missing > 0 && missing < 6) for (let i = missing * count; i > 0; i--) this.put((this.lastIn *= 0.98)); // fades out instead of clicking
    for (let i = 0; i < count; i++) {
      const p = i * step, k = p | 0, a = samples[k]! / 32768, b = (samples[k + 1] ?? samples[k]!) / 32768;
      this.put((this.lastIn = a + (b - a) * (p - k)));
    }
    if (this.filled > this.rate * 0.25) this.read = this.write - this.guard * 2 - this.burst; // back from a long stall
  }

  pull(out: Float32Array) {
    const { ring, rate } = this, size = ring.length;
    if (!this.playing && this.filled >= out.length + this.guard + this.burst) { this.playing = true; this.lowest = Infinity; this.elapsed = 0; }
    for (let i = 0; i < out.length; i++) {
      if (this.playing && this.filled < 2) {
        this.playing = false;
        this.misses++;
        this.calm = 0;
        this.guard = Math.min(0.055 * rate, this.guard + 0.006 * rate);
      }
      this.fade += ((this.playing ? 1 : 0) - this.fade) * 0.02;
      if (this.playing) {
        const k = Math.floor(this.read), a = ring[k % size]!, b = ring[(k + 1) % size]!;
        this.lastOut = a + (b - a) * (this.read - k);
        this.read += this.step;
      }
      out[i] = this.lastOut * this.fade;
    }
    this.lowest = Math.min(this.lowest, this.filled);
    if (this.playing && (this.elapsed += out.length) > rate * 0.4) this.adjust();
  }

  /** Every 0.4 s, compares the emptiest moment with the guard and drifts towards it. */
  private adjust() {
    const { rate } = this, excess = this.lowest - this.guard;
    if (excess > 0.02 * rate) { this.read += excess; this.fade = 0; } // too much piled up: skip, with a soft entry
    this.step = excess > 0.002 * rate ? 1.005 : excess < -0.002 * rate ? 0.997 : 1; // small drift: nobody notices
    this.calm += this.elapsed;
    if (this.calm > 4 * rate) { this.guard = Math.max(0.004 * rate, this.guard - 0.002 * rate); this.calm = 3 * rate; } // calm network: win the delay back
    this.lowest = Infinity;
    this.elapsed = 0;
  }

  private put(x: number) { this.ring[this.write++ % this.ring.length] = x; }
}
