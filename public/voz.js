// Roda na thread de áudio da TV: volume automático, porta contra vazamento da música e limitador.
// Não olha para a frente no som, então não soma atraso.
export class Tratamento {
  constructor(taxa) {
    const k = (s) => 1 - Math.exp(-1 / (s * taxa));
    this.k = { sobe: k(0.002), desce: k(0.08), aprende: k(0.05), ganho: k(0.1), abre: k(0.003), fecha: k(0.15) };
    this.esquece = Math.pow(0.5, 1 / (40 * taxa)); // a referência cai pela metade em 40 s: pausa não vira ganho
    this.espera = 0.25 * taxa;
    this.env = 0; this.ref = 0.05; this.g = 1; this.porta = 0; this.aberta = 0; this.volume = 1; this.teto = 12;
  }
  amostra(x) {
    const a = Math.abs(x), k = this.k;
    this.env += (a - this.env) * (a > this.env ? k.sobe : k.desce);
    if (this.env > this.ref) this.ref += (this.env - this.ref) * k.aprende;
    else this.ref = Math.max(0.01, this.ref * this.esquece);
    if (this.env > this.ref * 0.12 && this.env > 0.0015) this.aberta = this.espera;
    else if (this.aberta > 0) this.aberta--;
    const alvo = this.aberta > 0 ? 1 : 0.3;
    this.porta += (alvo - this.porta) * (alvo > this.porta ? k.abre : k.fecha);
    this.g += (Math.max(1, Math.min(this.teto, 0.35 / this.ref)) - this.g) * k.ganho;
    const y = x * this.g * this.porta * this.volume, m = Math.abs(y);
    return m < 0.7 ? y : Math.sign(y) * (0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28));
  }
}
if (globalThis.registerProcessor) {
  registerProcessor("voz", class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.t = new Tratamento(sampleRate);
      this.pico = this.n = 0;
      this.port.onmessage = ({ data }) => Object.assign(this.t, data);
    }
    process([entrada], [saida]) {
      const e = entrada[0];
      if (e) for (let i = 0; i < e.length; i++) {
        this.pico = Math.max(this.pico, Math.abs(e[i]));
        const y = this.t.amostra(e[i]);
        for (const c of saida) c[i] = y;
      }
      if ((this.n += 128) > sampleRate / 20) { this.port.postMessage({ nivel: this.pico, ganho: this.t.g }); this.n = this.pico = 0; }
      return true;
    }
  });
}
