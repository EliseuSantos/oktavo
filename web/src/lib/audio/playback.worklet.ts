// Screen side: the queue for raw voice and the treatment every voice goes through.
import { JitterQueue } from "./jitter-queue";
import { PacketDecoder } from "./packet";
import { VoiceTreatment } from "./treatment";

export type QueueReport = { queueMs: number; guardMs: number; misses: number; received: number; lost: number };
export type VoiceReport = { peak: number; gain: number };
const toMs = (samples: number) => (samples / sampleRate) * 1000;

registerProcessor("queue", class extends AudioWorkletProcessor {
  private readonly queue: JitterQueue;
  private readonly decoder = new PacketDecoder();
  private elapsed = 0;
  private alive = true;

  constructor(options: AudioWorkletNodeOptions) {
    super();
    this.queue = new JitterQueue(sampleRate, ((options.processorOptions as { burst?: number })?.burst ?? 0) * sampleRate);
    this.port.onmessage = ({ data }: MessageEvent<ArrayBuffer | null>) => {
      if (!data) { this.alive = false; return; }
      const { queue, decoder } = this, { sequence, rate } = decoder.header(data);
      if (queue.lacks(sequence - 1)) queue.push(sequence - 1, decoder.block(data, rate, 1), rate); // lost on the way: use its copy
      queue.push(sequence, decoder.block(data, rate, 0), rate);
    };
  }

  process(_: Float32Array[][], outputs: Float32Array[][]) {
    const { queue } = this, out = outputs[0]![0]!;
    queue.pull(out);
    if ((this.elapsed += out.length) > sampleRate / 4) {
      this.elapsed = 0;
      this.port.postMessage({ queueMs: toMs(queue.filled), guardMs: toMs(queue.guard), misses: queue.misses, received: queue.received, lost: queue.lost } satisfies QueueReport);
    }
    return this.alive;
  }
});

registerProcessor("voice", class extends AudioWorkletProcessor {
  private readonly treatment = new VoiceTreatment(sampleRate);
  private peak = 0;
  private elapsed = 0;
  private alive = true;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<{ volume?: number; maxGain?: number } | null>) => {
      if (data) Object.assign(this.treatment, data); else this.alive = false;
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const input = inputs[0]?.[0], out = outputs[0]![0]!;
    if (input) for (let i = 0; i < input.length; i++) {
      const x = input[i]!, a = Math.abs(x);
      if (a > this.peak) this.peak = a;
      out[i] = this.treatment.process(x);
    }
    if ((this.elapsed += out.length) > sampleRate / 20) {
      this.port.postMessage({ peak: this.peak, gain: this.treatment.gain } satisfies VoiceReport);
      this.elapsed = this.peak = 0;
    }
    return this.alive;
  }
});
