const BLOCKS = 100; // one second of voice
const CALM = 4, MAX_CALM = 32;
/**
 * How many 0.4 s windows the queue looks back before giving delay away. Some screens (an LG TV on Wi-Fi) get the
 * network in bursts: nothing for 200 ms, then everything at once, once or twice a second. A window with no pause in
 * it looks like excess; cutting it makes the next pause a hole in the voice.
 */
const MEMORY = 12;
const LONG_STALL = 0.6; // seconds piled up that can only be a frozen page, not a network pause
const RESTART = 50; // a jump this big in the numbering is a new recording, not a loss

/**
 * Short queue for raw voice: holds only what the network oscillates and gives the excess back little by little.
 * Every block has its own place, so one that arrives late or out of order still plays if its turn has not come.
 * Positions are in samples at the output rate, counted from block zero.
 */
export class JitterQueue {
  /** Extra samples kept to survive the network. Grows on a miss, shrinks when calm. */
  guard: number;
  misses = 0;
  received = 0;
  lost = 0;
  private ring = new Float32Array(0);
  private readonly holds = new Int32Array(BLOCKS).fill(-1); // which block each place has
  private block = 0; // samples per block
  private newest = -1;
  private read = 0;
  private current = -1; // block being played, and whether it and the next one arrived
  private present = false;
  private follows = false;
  private playing = false;
  private lowest = Infinity;
  private elapsed = 0;
  private calm = 0;
  private patience = CALM; // seconds without a miss before trying a shorter wait
  private shrunk = 0;
  private step = 1;
  private fade = 0;
  private last = 0;
  private readonly lows = new Float64Array(MEMORY).fill(Infinity); // emptiest moment of each recent window
  private window = 0;
  private waited = 0; // samples since voice showed up again

  /** `burst`: how many samples the device pulls at once. TVs ask for large blocks. `memory`: windows looked back, at most MEMORY. */
  constructor(private readonly rate: number, private readonly burst = 0, private readonly memory = MEMORY) {
    this.guard = 0.006 * rate;
  }

  get filled() { return this.newest < 0 ? 0 : (this.newest + 1) * this.block - this.read; }

  /** Whether that block is still missing and in time to be played. */
  lacks(sequence: number) {
    return this.newest >= 0 && sequence >= 0 && this.newest - sequence < RESTART && this.holds[sequence % BLOCKS] !== sequence && (sequence + 1) * this.block > this.read;
  }

  push(sequence: number, samples: Int16Array, sourceRate: number) {
    const size = Math.round((samples.length * this.rate) / sourceRate);
    if (this.newest < 0 || size !== this.block || Math.abs(sequence - this.newest) > RESTART) this.restart(sequence, size);
    else if (!this.lacks(sequence)) return; // repeated, or too late to be useful
    const { ring } = this, start = (sequence % BLOCKS) * size, step = samples.length / size, end = samples.length - 1;
    if (step === 1) for (let i = 0; i < size; i++) ring[start + i] = samples[i]! / 32768;
    else for (let i = 0; i < size; i++) {
      const p = i * step, k = p | 0, a = samples[k]!;
      ring[start + i] = (a + (samples[k < end ? k + 1 : k]! - a) * (p - k)) / 32768;
    }
    this.holds[sequence % BLOCKS] = sequence;
    this.received++;
    if (sequence > this.newest) this.newest = sequence;
    this.current = -1; // what was missing may have just arrived
    if (this.filled > this.rate * LONG_STALL) this.read = (this.newest + 1) * size - this.guard * 2 - this.burst; // back from a long stall
  }

  pull(out: Float32Array) {
    const { ring, rate, block } = this, total = ring.length, end = (this.newest + 1) * block;
    // After a dry spell everything may land at once: the guard is then counted in time waited, or the queue would
    // restart with exactly one pause's worth and run dry at the end of the next.
    if (!this.playing && this.filled > 0 && (this.waited += out.length) >= this.guard && this.filled >= out.length + this.guard + this.burst) {
      this.playing = true; this.lowest = Infinity; this.elapsed = 0; this.waited = 0; this.step = 1;
    }
    for (let i = 0; i < out.length; i++) {
      if (this.playing && end - this.read < 2) {
        this.playing = false;
        this.misses++;
        this.patience = this.calm < this.patience * rate * 2 ? Math.min(MAX_CALM, this.patience * 2) : CALM; // it tried too soon: insist less
        this.calm = this.shrunk = 0;
        this.guard = Math.min(0.055 * rate, this.guard + 0.006 * rate);
        this.lows.fill(0); // it just ran dry: no delay is given away until every window has been seen again
      }
      if (this.playing) {
        const k = Math.floor(this.read), n = Math.floor(k / block);
        if (n !== this.current) this.enter(n);
        if (this.present) {
          const at = k % total, a = ring[at]!;
          this.fade += (1 - this.fade) * 0.02;
          this.last = a + (k + 1 < (n + 1) * block || this.follows ? (ring[at + 1 === total ? 0 : at + 1]! - a) * (this.read - k) : 0);
        } else this.fade *= 0.98;
        this.read += this.step;
      } else this.fade *= 0.98; // fades out instead of clicking
      out[i] = this.last * this.fade;
    }
    this.lowest = Math.min(this.lowest, this.filled);
    if (this.playing && (this.elapsed += out.length) > rate * 0.4) this.adjust();
  }

  private restart(sequence: number, size: number) {
    if (size !== this.block) { this.block = size; this.ring = new Float32Array(size * BLOCKS); }
    this.holds.fill(-1);
    this.newest = sequence;
    this.read = sequence * size;
    this.current = -1;
    this.playing = false;
  }

  private lastEntered = -1;
  private enter(n: number) {
    this.present = this.holds[n % BLOCKS] === n;
    this.follows = this.holds[(n + 1) % BLOCKS] === n + 1;
    if (!this.present && n !== this.lastEntered) this.lost++;
    this.current = this.lastEntered = n;
  }

  /** Every 0.4 s, compares the emptiest moment with the guard and drifts towards it. */
  private adjust() {
    const { rate, lows } = this;
    lows[this.window++ % this.memory] = this.lowest;
    let floor = Infinity;
    for (let i = 0; i < this.memory; i++) if (lows[i]! < floor) floor = lows[i]!;
    const excess = floor - this.guard, short = this.lowest - this.guard;
    if (excess > 0.02 * rate) { this.read += excess; this.fade = 0; for (let i = 0; i < MEMORY; i++) lows[i]! -= excess; } // too much piled up: skip, with a soft entry
    this.step = short < -0.002 * rate ? 0.997 : excess > 0.002 * rate ? 1.005 : 1; // small drift: nobody notices
    this.calm += this.elapsed;
    // Calm network: win the delay back, a little every second.
    if (this.calm > this.patience * rate && this.shrunk + rate < this.calm) { this.guard = Math.max(0.004 * rate, this.guard - 0.002 * rate); this.shrunk = this.calm; }
    this.lowest = Infinity;
    this.elapsed = 0;
  }
}
