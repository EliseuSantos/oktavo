// Roda na thread de áudio: reduz para 24 kHz, comprime em mu-law e mede o volume.
const TAXA = 24000, AMOSTRAS = 480; // 20 ms por pacote
function muLaw(x) {
  let s = Math.max(-1, Math.min(1, x)) * 32635;
  const sinal = s < 0 ? 0x80 : 0;
  s = Math.abs(s) + 132;
  const exp = Math.max(0, Math.floor(Math.log2(s)) - 7);
  return ~(sinal | (exp << 4) | ((s >> (exp + 3)) & 0x0f)) & 0xff;
}
class Captura extends AudioWorkletProcessor {
  pacote = new Uint8Array(AMOSTRAS);
  // Na mesma sala: som cru, na taxa do aparelho, em pedaços de 10 ms.
  cru = new Int16Array(Math.round(sampleRate / 100)); m = 0; direto = false;
  constructor() { super(); this.port.onmessage = ({ data }) => { this.direto = data.direto; this.m = 0; }; }
  n = 0; soma = 0; qtd = 0; fase = 0; pico = 0;
  process([entrada]) {
    for (const x of entrada[0] ?? []) {
      if (this.direto) {
        this.cru[this.m++] = Math.max(-1, Math.min(1, x)) * 32767;
        if (this.m === this.cru.length) { const cru = this.cru.slice(); this.port.postMessage({ cru, taxa: sampleRate }, [cru.buffer]); this.m = 0; }
      }
      this.soma += x; this.qtd++;
      this.fase += TAXA / sampleRate;
      if (this.fase < 1) continue;
      this.fase -= 1;
      const v = this.soma / this.qtd;
      this.soma = this.qtd = 0;
      this.pico = Math.max(this.pico, Math.abs(v));
      this.pacote[this.n++] = muLaw(v);
      if (this.n === AMOSTRAS) {
        this.port.postMessage({ som: this.pacote.slice(), pico: this.pico });
        this.n = this.pico = 0;
      }
    }
    return true;
  }
}
registerProcessor("captura", Captura);
