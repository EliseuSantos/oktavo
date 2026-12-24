const FRAME_S = 0.01;
const FIRST_LAG = 3, LAGS = 40; // frames: the sound takes from 30 to 420 ms to leave the speaker and come back
const BUCKETS = 5, BUCKET_FRAMES = 60; // looks at the last 3 s
const AUDIBLE = 0.02; // below this the speaker is too quiet to tell anything
const SAFE = 0.18; // share of the way to a howl the loop may reach
const VARIED = 0.4; // the sound must have dipped this low: a long steady note looks the same at every lag and proves nothing
const ENOUGH = 60; // frames of evidence before believing it
const COVER = 6; // the estimate is a floor, and echoes have peaks: margin when predicting them

/**
 * Finds out how much of the speaker returns to the microphone, before it turns into a howl.
 * The microphone never picks up less than what returns. So, at the right lag, the smallest ratio between what comes in
 * and what had gone out is the most that can be returning.
 */
export class LoopGuard {
  /** The most the voice may be amplified, volume included. */
  limit = Infinity;
  /** Level the return alone can reach in the microphone right now. Anything above it is the singer. */
  expected = 0;
  /** Share of the speaker's sound that comes back. */
  returning = 0;
  /** Frames of 10 ms the sound takes to come back. */
  lag = FIRST_LAG;
  private evidence = 0;
  private readonly size: number;
  private input = 0;
  private output = 0;
  private samples = 0;
  private frame = 0;
  private readonly sent = new Float32Array(64);
  private readonly smallest = new Float32Array(LAGS * BUCKETS).fill(Infinity);
  private readonly quietest = new Float32Array(BUCKETS).fill(Infinity);
  private readonly loudest = new Float32Array(BUCKETS);

  constructor(rate: number) { this.size = Math.round(FRAME_S * rate); }

  /** What came from the microphone and what goes to the speaker, sample by sample. */
  hear(input: number, output: number) {
    this.input += input * input;
    this.output += output * output;
    if (++this.samples === this.size) this.close();
  }

  private close() {
    const { size, sent, smallest } = this, heard = Math.sqrt(this.input / size), frame = this.frame++;
    sent[frame & 63] = Math.sqrt(this.output / size);
    this.input = this.output = this.samples = 0;
    const position = frame % (BUCKETS * BUCKET_FRAMES), bucket = Math.floor(position / BUCKET_FRAMES);
    if (position % BUCKET_FRAMES === 0) {
      if (frame) this.judge();
      smallest.fill(Infinity, bucket * LAGS, (bucket + 1) * LAGS);
      this.quietest[bucket] = Infinity;
      this.loudest[bucket] = 0;
    }
    // Only counts as a dip while there is sound on the way back at every lag: that is when it proves something.
    if (sent[(frame - FIRST_LAG) & 63]! > AUDIBLE && sent[(frame - FIRST_LAG - LAGS) & 63]! > AUDIBLE) {
      this.evidence++;
      if (heard < this.quietest[bucket]!) this.quietest[bucket] = heard;
      if (heard > this.loudest[bucket]!) this.loudest[bucket] = heard;
    }
    for (let i = 0; i < LAGS; i++) {
      const lag = i + FIRST_LAG, before = Math.max(sent[(frame - lag) & 63]!, sent[(frame - lag - 1) & 63]!);
      if (before > AUDIBLE && heard < smallest[bucket * LAGS + i]! * before) smallest[bucket * LAGS + i] = heard / before;
    }
    this.predict();
  }

  private predict() {
    let recent = 0;
    for (let lag = Math.max(1, this.lag - 2); lag <= this.lag + 8; lag++) recent = Math.max(recent, this.sent[(this.frame - lag) & 63]!); // the room's tail included
    this.expected = this.returning * COVER * recent;
  }

  private judge() {
    const { smallest } = this;
    if (this.evidence < ENOUGH || Math.min(...this.quietest) > Math.max(...this.loudest) * VARIED) return;
    let returning = 0, at = this.lag;
    for (let i = 0; i < LAGS; i++) {
      let low = Infinity;
      for (let b = 0; b < BUCKETS; b++) low = Math.min(low, smallest[b * LAGS + i]!);
      if (low !== Infinity && low > returning) { returning = low; at = i + FIRST_LAG; }
    }
    // Up at once, down slowly: with less volume the return hides, but it is still there.
    this.returning = Math.max(returning, this.returning * 0.93);
    if (returning === this.returning) this.lag = at;
    this.limit = SAFE / this.returning;
  }
}
