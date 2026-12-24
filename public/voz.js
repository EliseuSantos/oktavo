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
/** Fila curta da voz crua: guarda só o que a rede oscila e devolve o excesso aos poucos. */
export class Fila {
  constructor(taxa, rajada = 0) {
    this.rajada = rajada; // TVs puxam o som em blocos grandes, vários de uma vez
    this.taxa = taxa; this.anel = new Float32Array(taxa); this.w = 0; this.r = 0; this.toca = false;
    this.guarda = 0.006 * taxa; this.minimo = Infinity; this.n = 0; this.calma = 0; this.falhas = 0; this.passo = 1; this.vol = 0; this.seq = -1; this.ultimo = 0;
  }
  get cheio() { return this.w - this.r; }
  por(seq, som, origem) {
    const falta = this.seq < 0 ? 0 : (seq - this.seq - 1) | 0;
    if (falta < 0 && falta > -500) return; // chegou depois da hora
    this.seq = seq;
    const passo = origem / this.taxa, total = Math.round(som.length / passo);
    if (falta > 0 && falta < 6) for (let i = 0; i < falta * total; i++) this.escrever((this.ultimo *= 0.98)); // pedaço perdido: some em vez de estalar
    for (let i = 0; i < total; i++) { const p = i * passo, k = p | 0, a = som[k] / 32768, b = (som[k + 1] ?? som[k]) / 32768; this.escrever((this.ultimo = a + (b - a) * (p - k))); }
    if (this.cheio > this.taxa * 0.25) this.r = this.w - this.guarda * 2 - this.rajada; // voltou de um engasgo longo
  }
  escrever(x) { this.anel[this.w++ % this.anel.length] = x; }
  ler(saida) {
    if (!this.toca && this.cheio >= saida.length + this.guarda + this.rajada) { this.toca = true; this.minimo = Infinity; this.n = 0; }
    for (let i = 0; i < saida.length; i++) {
      if (this.toca && this.cheio < 2) { this.toca = false; this.falhas++; this.calma = 0; this.guarda = Math.min(0.055 * this.taxa, this.guarda + 0.006 * this.taxa); }
      this.vol += ((this.toca ? 1 : 0) - this.vol) * 0.02;
      if (!this.toca) { saida[i] = this.ultimoLido * this.vol || 0; continue; }
      const k = Math.floor(this.r), f = this.r - k, a = this.anel[k % this.anel.length], b = this.anel[(k + 1) % this.anel.length];
      this.ultimoLido = a + (b - a) * f;
      saida[i] = this.ultimoLido * this.vol;
      this.r += this.passo;
    }
    this.minimo = Math.min(this.minimo, this.cheio);
    if (this.toca && (this.n += saida.length) > this.taxa * 0.4) {
      const sobra = this.minimo - this.guarda;
      if (sobra > 0.02 * this.taxa) { this.r += sobra; this.vol = 0; } // muito acumulado: salta, com entrada suave
      this.passo = sobra > 0.002 * this.taxa ? 1.005 : sobra < -0.002 * this.taxa ? 0.997 : 1; // desvio pequeno: ninguém percebe
      this.calma += this.n;
      if (this.calma > 4 * this.taxa) { this.guarda = Math.max(0.004 * this.taxa, this.guarda - 0.002 * this.taxa); this.calma = 3 * this.taxa; } // calm network: win the delay back
      this.minimo = Infinity; this.n = 0;
    }
  }
}
if (globalThis.registerProcessor) {
  registerProcessor("fila", class extends AudioWorkletProcessor {
    constructor(o) {
      super(); this.f = new Fila(sampleRate, (o.processorOptions?.rajada ?? 0) * sampleRate); this.n = 0; this.vivo = true;
      this.port.onmessage = ({ data }) => { if (!data) return (this.vivo = false); const v = new DataView(data); this.f.por(v.getUint32(0), new Int16Array(data, 8), v.getUint32(4)); };
    }
    process(_, [saida]) {
      this.f.ler(saida[0]);
      if ((this.n += 128) > sampleRate / 4) { this.port.postMessage({ fila: (this.f.cheio / sampleRate) * 1000, falhas: this.f.falhas, guarda: (this.f.guarda / sampleRate) * 1000 }); this.n = 0; }
      return this.vivo;
    }
  });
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
