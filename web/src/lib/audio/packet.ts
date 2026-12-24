// Raw voice on the wire: sequence (u32), sample rate (u32) and 10 ms of 16-bit mono samples.
export const HEADER_BYTES = 8;

export function encodePacket(sequence: number, rate: number, samples: Int16Array): ArrayBuffer {
  const packet = new ArrayBuffer(HEADER_BYTES + samples.byteLength), view = new DataView(packet);
  view.setUint32(0, sequence);
  view.setUint32(4, rate);
  new Int16Array(packet, HEADER_BYTES).set(samples);
  return packet;
}
export function decodePacket(packet: ArrayBuffer) {
  const view = new DataView(packet);
  return { sequence: view.getUint32(0), rate: view.getUint32(4), samples: new Int16Array(packet, HEADER_BYTES) };
}
