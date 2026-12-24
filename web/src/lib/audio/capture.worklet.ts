// Microphone side: measures the volume and, when a screen is in the same room, cuts the voice into 10 ms packets.
import { blockSamples, PacketEncoder } from "./packet";

export type CaptureMessage = { packet: ArrayBuffer } | { peak: number };

class Capture extends AudioWorkletProcessor {
  private readonly chunk = new Int16Array(blockSamples(sampleRate));
  private readonly encoder = new PacketEncoder(sampleRate);
  private readonly meterEvery = Math.round(sampleRate / 50);
  private filled = 0;
  private raw = false;
  private peak = 0;
  private metered = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<{ raw: boolean }>) => { this.raw = data.raw; this.filled = 0; };
  }

  process(inputs: Float32Array[][]) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    const { chunk } = this;
    for (let i = 0; i < input.length; i++) {
      const x = input[i]!, a = Math.abs(x);
      if (a > this.peak) this.peak = a;
      if (!this.raw) continue;
      chunk[this.filled++] = Math.max(-1, Math.min(1, x)) * 32767;
      if (this.filled === chunk.length) {
        const packet = this.encoder.encode(chunk);
        this.port.postMessage({ packet } satisfies CaptureMessage, [packet]);
        this.filled = 0;
      }
    }
    if ((this.metered += input.length) >= this.meterEvery) {
      this.port.postMessage({ peak: this.peak } satisfies CaptureMessage);
      this.peak = this.metered = 0;
    }
    return true;
  }
}
registerProcessor("capture", Capture);
