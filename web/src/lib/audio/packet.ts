// Nearby voice on the wire, 10 ms per packet: sequence (u32), sample rate (u32), this block and a copy of the one before.
// Blocks are IMA ADPCM: 4 bits per sample, no added delay. Two of them weigh half of one raw block, which keeps the
// data channel's congestion control calm, and the copy repairs any single lost packet.
const HEADER_BYTES = 8, BLOCK_HEADER = 4;

const STEPS = new Int16Array([
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449,
  494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493,
  10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
]);
const INDEX_CHANGE = new Int8Array([-1, -1, -1, -1, 2, 4, 6, 8]);

/** Samples in 10 ms: both ends derive the block size from the rate. */
export const blockSamples = (rate: number) => Math.round(rate / 100);
const blockBytes = (samples: number) => BLOCK_HEADER + ((samples + 1) >> 1);

/** The step shared by both ends: they stay equal because they run the same arithmetic. */
class Adpcm {
  predicted = 0;
  index = 0;

  apply(code: number) {
    const step = STEPS[this.index]!;
    let change = step >> 3;
    if (code & 4) change += step;
    if (code & 2) change += step >> 1;
    if (code & 1) change += step >> 2;
    this.predicted = Math.max(-32768, Math.min(32767, this.predicted + (code & 8 ? -change : change)));
    this.index = Math.max(0, Math.min(88, this.index + INDEX_CHANGE[code & 7]!));
    return this.predicted;
  }
  encode(sample: number) {
    const step = STEPS[this.index]!;
    let rest = sample - this.predicted, code = 0;
    if (rest < 0) { code = 8; rest = -rest; }
    if (rest >= step) { code |= 4; rest -= step; }
    if (rest >= step >> 1) { code |= 2; rest -= step >> 1; }
    if (rest >= step >> 2) code |= 1;
    this.apply(code);
    return code;
  }
}

export class PacketEncoder {
  private readonly state = new Adpcm();
  private readonly size: number;
  private sequence = 0;
  private previous: Uint8Array;

  constructor(private readonly rate: number) {
    this.size = blockBytes(blockSamples(rate));
    this.previous = new Uint8Array(this.size); // silence
  }

  encode(samples: Int16Array): ArrayBuffer {
    const { state, size } = this, packet = new ArrayBuffer(HEADER_BYTES + size * 2), view = new DataView(packet);
    view.setUint32(0, this.sequence++);
    view.setUint32(4, this.rate);
    const block = new Uint8Array(packet, HEADER_BYTES, size);
    // Each block carries where it starts from, so it plays even when everything before it was lost.
    view.setInt16(HEADER_BYTES, state.predicted);
    block[2] = state.index;
    for (let i = 0; i < samples.length; i += 2) {
      const low = state.encode(samples[i]!), high = i + 1 < samples.length ? state.encode(samples[i + 1]!) : 0;
      block[BLOCK_HEADER + (i >> 1)] = low | (high << 4);
    }
    new Uint8Array(packet, HEADER_BYTES + size).set(this.previous);
    this.previous.set(block);
    return packet;
  }
}

export class PacketDecoder {
  private readonly state = new Adpcm();
  private samples = new Int16Array(0);

  header(packet: ArrayBuffer) {
    const view = new DataView(packet);
    return { sequence: view.getUint32(0), rate: view.getUint32(4) };
  }
  /** Decodes this packet's block (0) or the copy of the one before (1). The result is reused by the next call. */
  block(packet: ArrayBuffer, rate: number, which: 0 | 1): Int16Array {
    const count = blockSamples(rate), size = blockBytes(count), start = HEADER_BYTES + which * size, { state } = this;
    if (this.samples.length !== count) this.samples = new Int16Array(count);
    const bytes = new Uint8Array(packet, start, size), out = this.samples;
    state.predicted = new DataView(packet).getInt16(start);
    state.index = Math.min(88, bytes[2]!);
    for (let i = 0; i < count; i++) {
      const pair = bytes[BLOCK_HEADER + (i >> 1)]!;
      out[i] = state.apply(i & 1 ? pair >> 4 : pair & 15);
    }
    return out;
  }
}
