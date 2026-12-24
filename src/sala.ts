// Regras da festa. Sem rede aqui: quem usa a Sala recebe avisos por `aoMudar`.
export type Video = { id: string; titulo: string; canal: string };
export type Musica = Video & { chave: number; dono: string; rodada: number; par?: string | null; convite?: string | null };
export type Fase = "espera" | "chamada" | "cantando" | "votacao";
export type Pessoa = {
  id: string;
  token: string;
  nome: string;
  selo: number; // emblema escolhido, de 0 a SELOS - 1
  foto?: string; // versão da foto; o arquivo fica com o servidor
  conexoes: number;
  ultimaRodada: number;
  notas: number[];
};
/** O emblema (número) ou, com foto, "emblema|sala/pessoa?versão". */
export type Rosto = number | string;
type Quem = { nome: string; quem: string[]; selos: Rosto[] };
export type Cantada = Video & Quem & { nota: number | null };
export type Tempos = { chamada: number; votacao: number };

export const SELOS = 12;
export const LIMITE_FILA = 5;
export const LIMITE_PESSOAS = 60;

export class ErroSala extends Error {}
const ehSelo = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < SELOS;

export class Sala {
  pessoas = new Map<string, Pessoa>(); // por id público
  anfitriao: string | null = null;
  fila: Musica[] = [];
  atual: Musica | null = null;
  fase: Fase = "espera";
  pausado = false;
  resultado: (Quem & { titulo: string; nota: number | null }) | null = null;
  historico: Cantada[] = [];
  cantadas = 0;
  fim = false; // o anfitrião encerrou a festa; um novo pedido a reabre
  ultimoUso = Date.now();
  private luzes = new Set<string>(); // quem está com a luz do celular acesa para quem canta
  private banidos = new Set<string>();
  private votos = new Map<string, number>();
  private proximaChave = 1;
  private rodadaAtual = 1;
  private prazo = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly codigo: string,
    readonly tokenTv: string,
    private aoMudar: () => void = () => {},
    private tempos: Tempos = { chamada: 20_000, votacao: 12_000 },
  ) {}

  entrar(token: string, nomeBruto: string, selo?: unknown): Pessoa {
    const nome = nomeBruto.replace(/\s+/g, " ").trim().slice(0, 20);
    if (!nome) throw new ErroSala("Diga seu nome para entrar.");
    if (this.banidos.has(token)) throw new ErroSala("Você foi retirado desta festa.");
    let p = [...this.pessoas.values()].find((x) => x.token === token);
    if (p) p.nome = nome;
    else {
      if (this.pessoas.size >= LIMITE_PESSOAS) throw new ErroSala("A sala está lotada.");
      p = { id: crypto.randomUUID().slice(0, 8), token, nome, selo: this.seloLivre(), conexoes: 0, ultimaRodada: 0, notas: [] };
      this.pessoas.set(p.id, p);
    }
    if (ehSelo(selo)) p.selo = selo;
    this.anfitriao ??= p.id;
    p.conexoes++;
    this.mudou();
    return p;
  }

  sair(id: string) {
    const p = this.pessoas.get(id);
    if (!p) return;
    p.conexoes = Math.max(0, p.conexoes - 1);
    if (!p.conexoes) this.luzes.delete(id);
    this.encerrarVotacaoSeCompleta();
    this.mudou();
  }

  /** Se o anfitrião sumiu, passa o comando para quem está há mais tempo na sala. */
  trocarAnfitriaoAusente() {
    if (!this.anfitriao || this.pessoas.get(this.anfitriao)?.conexoes) return;
    const novo = [...this.pessoas.values()].find((p) => p.conexoes > 0);
    if (!novo) return;
    this.anfitriao = novo.id;
    this.mudou();
  }

  renomear(id: string, nomeBruto: string, selo?: unknown) {
    const nome = nomeBruto.replace(/\s+/g, " ").trim().slice(0, 20);
    if (!nome) throw new ErroSala("Diga seu nome.");
    const p = this.pessoa(id);
    p.nome = nome;
    if (ehSelo(selo)) p.selo = selo;
    this.mudou();
  }

  porToken(token: string) { return [...this.pessoas.values()].find((p) => p.token === token); }
  /** Guarda só a versão da foto; null volta ao emblema. */
  definirFoto(id: string, versao: string | null) {
    const p = this.pessoa(id);
    if (versao) p.foto = versao; else delete p.foto;
    this.mudou();
  }

  passarComando(quem: string, para: string) {
    this.exigirComando(quem);
    if (!this.pessoa(para).conexoes) throw new ErroSala("Essa pessoa não está na sala agora.");
    this.anfitriao = para;
    this.mudou();
  }

  tirar(quem: string, id: string) {
    this.exigirComando(quem);
    if (id === quem) throw new ErroSala("Para sair, use “Sair da festa”.");
    this.banidos.add(this.pessoa(id).token);
    this.sairDeVez(id);
  }

  /** A pessoa deixa a festa e leva as músicas dela. */
  sairDeVez(id: string) {
    if (!this.pessoas.delete(id)) return;
    this.fila = this.fila.filter((m) => m.dono !== id);
    this.votos.delete(id);
    this.luzes.delete(id);
    for (const m of [this.atual, ...this.fila]) {
      if (m?.par === id) m.par = null;
      if (m?.convite === id) m.convite = null;
    }
    if (this.anfitriao === id) {
      const outros = [...this.pessoas.values()];
      this.anfitriao = (outros.find((p) => p.conexoes > 0) ?? outros[0])?.id ?? null;
    }
    if (this.atual?.dono === id) this.chamarProxima();
    else if (!this.encerrarVotacaoSeCompleta()) this.mudou();
  }

  encerrarFesta(quem: string) {
    this.exigirComando(quem);
    this.fila = [];
    this.chamarProxima();
    this.fim = true;
    this.mudou();
  }

  adicionar(dono: string, video: Video) {
    const p = this.pessoa(dono);
    const minhas = this.fila.filter((m) => m.dono === dono);
    if (minhas.length >= LIMITE_FILA) throw new ErroSala(`Você já tem ${LIMITE_FILA} músicas na fila.`);
    if (minhas.some((m) => m.id === video.id)) throw new ErroSala("Você já pediu essa música.");
    this.fim = false;
    // Cada pessoa ocupa uma vaga por rodada; quem chega agora entra na rodada em curso.
    const ultima = Math.max(p.ultimaRodada, ...minhas.map((m) => m.rodada));
    const rodada = Math.max(this.rodadaAtual, ultima + 1);
    this.fila.push({ ...video, chave: this.proximaChave++, dono, rodada });
    this.ordenar();
    if (this.fase === "espera") this.chamarProxima();
    else this.mudou();
  }

  remover(quem: string, chave: number) {
    const alvo = this.fila.find((m) => m.chave === chave);
    if (!alvo) return;
    if (alvo.dono !== quem && !this.manda(quem)) throw new ErroSala("Essa música não é sua.");
    // As músicas seguintes da pessoa avançam uma posição, para ela não perder a vez.
    let vaga = alvo.rodada;
    for (const m of this.fila.filter((m) => m.dono === alvo.dono && m.rodada > alvo.rodada)) {
      [m.rodada, vaga] = [vaga, m.rodada];
    }
    this.fila = this.fila.filter((m) => m !== alvo);
    this.ordenar();
    this.mudou();
  }

  /** Troca a música com a anterior da mesma pessoa. A ordem entre pessoas não muda. */
  antecipar(quem: string, chave: number) {
    const minhas = this.fila.filter((m) => m.dono === quem);
    const i = minhas.findIndex((m) => m.chave === chave);
    if (i < 1) return;
    const [a, b] = [minhas[i - 1]!, minhas[i]!];
    [a.rodada, b.rodada] = [b.rodada, a.rodada];
    [a.chave, b.chave] = [b.chave, a.chave];
    this.ordenar();
    this.mudou();
  }

  canta(id: string | undefined) {
    return Boolean(id && this.atual && (this.atual.dono === id || this.atual.par === id));
  }

  /** O dono chama alguém para cantar junto; `id` nulo desfaz o convite ou a dupla. */
  convidar(quem: string, chave: number, id: string | null) {
    const m = [this.atual, ...this.fila].find((m) => m?.chave === chave);
    if (!m || m.dono !== quem) return;
    if (m === this.atual && this.fase !== "chamada") throw new ErroSala("A música já começou. Combinem a próxima.");
    if (id === quem) return;
    if (id && !this.pessoa(id).conexoes) throw new ErroSala("Essa pessoa não está na sala agora.");
    const primeiro = m === this.atual && !m.par && !m.convite;
    m.par = null;
    m.convite = id;
    // Chamou já no palco: a contagem recomeça, para dar tempo de a outra pessoa aceitar.
    if (id && primeiro) this.irPara("chamada", this.tempos.chamada, () => this.irPara("cantando"));
    else this.mudou();
  }

  /** Aceita ou recusa o convite. Recusar depois de aceitar desfaz a dupla. */
  responder(quem: string, chave: number, sim: boolean) {
    const m = [this.atual, ...this.fila].find((m) => m?.chave === chave);
    if (!m || (m.convite !== quem && m.par !== quem)) return;
    if (m === this.atual && !["chamada", "cantando"].includes(this.fase)) return;
    m.par = sim ? quem : null;
    m.convite = null;
    this.mudou();
  }

  comecar(quem: string) {
    if (this.fase !== "chamada") return;
    if (!this.canta(quem)) this.exigirComando(quem);
    this.irPara("cantando");
  }

  pausar(quem: string, pausado: boolean) {
    this.exigirComando(quem);
    if (this.fase !== "cantando") return;
    this.pausado = pausado;
    this.mudou();
  }

  pular(quem: string) {
    if (quem !== this.atual?.dono) this.exigirComando(quem);
    if (this.fase !== "espera") this.chamarProxima();
  }

  /** A TV avisa que o vídeo acabou. A chave evita que um aviso atrasado encerre a música seguinte. */
  terminou(chave: number) {
    if (this.fase !== "cantando" || this.atual?.chave !== chave) return;
    this.votos.clear();
    if (this.eleitores().length === 0) this.fecharVotacao();
    else this.irPara("votacao", this.tempos.votacao, () => this.fecharVotacao());
  }

  falhou(chave: number) {
    if (this.atual?.chave === chave && this.fase === "cantando") this.chamarProxima();
  }

  /** A plateia levanta a luz do celular; ela apaga sozinha quando a música acaba. */
  acender(quem: string, acesa: boolean) {
    if (acesa && (this.fase !== "cantando" || this.canta(quem) || !this.pessoas.has(quem))) return;
    if (acesa === this.luzes.has(quem)) return;
    if (acesa) this.luzes.add(quem); else this.luzes.delete(quem);
    this.mudou();
  }

  votar(quem: string, nota: number) {
    if (this.fase !== "votacao" || this.canta(quem)) return;
    if (!Number.isInteger(nota) || nota < 1 || nota > 5) return;
    this.pessoa(quem);
    this.votos.set(quem, nota);
    if (!this.encerrarVotacaoSeCompleta()) this.mudou();
  }

  estado(paraQuem?: string) {
    const nome = (id: string) => this.pessoas.get(id)?.nome ?? "?";
    const publica = (m: Musica) => ({
      chave: m.chave, id: m.id, titulo: m.titulo, canal: m.canal, dono: m.dono, nome: this.nomes(m), selos: this.selos(m), rodada: m.rodada,
      par: m.par ?? null, convite: m.convite ?? null,
    });
    return {
      codigo: this.codigo,
      fase: this.fase,
      pausado: this.pausado,
      restaMs: this.prazo ? Math.max(0, this.prazo - Date.now()) : 0,
      atual: this.atual && publica(this.atual),
      fila: this.fila.map(publica),
      resultado: this.resultado,
      historico: this.historico.slice(-30),
      cantadas: this.cantadas,
      fim: this.fim,
      luzes: [...this.luzes],
      votos: this.votos.size,
      eleitores: this.fase === "votacao" ? this.eleitores().length : 0,
      meuVoto: paraQuem ? (this.votos.get(paraQuem) ?? null) : null,
      eu: paraQuem ?? null,
      anfitriao: this.anfitriao,
      pessoas: [...this.pessoas.values()].map((p) => ({
        id: p.id, nome: p.nome, selo: p.selo, rosto: this.rosto(p), presente: p.conexoes > 0, cantou: p.notas.length,
        media: p.notas.length ? p.notas.reduce((a, b) => a + b, 0) / p.notas.length : null,
      })),
    };
  }

  /** Tudo o que precisa sobreviver a um reinício do servidor. */
  guardar() {
    const { codigo, tokenTv, anfitriao, fila, atual, fase, pausado, resultado, historico, cantadas, fim, ultimoUso, proximaChave, rodadaAtual } = this;
    return {
      codigo, tokenTv, anfitriao, fila, atual, fase, pausado, resultado, historico, cantadas, fim, ultimoUso, proximaChave, rodadaAtual,
      pessoas: [...this.pessoas.values()], votos: [...this.votos], banidos: [...this.banidos],
    };
  }
  static retomar(g: ReturnType<Sala["guardar"]>, aoMudar: () => void, tempos?: Tempos) {
    const s = new Sala(g.codigo, g.tokenTv, aoMudar, tempos);
    const { pessoas, votos, banidos, codigo: _c, tokenTv: _t, ...resto } = g;
    Object.assign(s, resto);
    s.pessoas = new Map(pessoas.map((p, i) => [p.id, { ...p, selo: p.selo ?? i % SELOS, conexoes: 0 }]));
    s.votos = new Map(votos);
    s.banidos = new Set(banidos);
    if (s.fase === "chamada") s.esperar(s.tempos.chamada, () => s.irPara("cantando"));
    if (s.fase === "votacao") s.esperar(s.tempos.votacao, () => s.fecharVotacao());
    return s;
  }

  encerrar() {
    clearTimeout(this.timer);
  }

  private quem(m: Musica) {
    return [m.dono, m.par].filter((id): id is string => Boolean(id));
  }
  private rosto(p?: Pessoa): Rosto {
    return p?.foto ? `${p.selo}|${this.codigo}/${p.id}?${p.foto}` : (p?.selo ?? 0);
  }
  private selos(m: Musica) {
    return this.quem(m).map((id) => this.rosto(this.pessoas.get(id)));
  }
  /** Um emblema que ninguém usa ainda ou, com a sala cheia, um dos menos usados. */
  private seloLivre() {
    const usos = Array<number>(SELOS).fill(0);
    for (const p of this.pessoas.values()) usos[p.selo]!++;
    return usos.indexOf(Math.min(...usos));
  }
  private nomes(m: Musica) {
    return this.quem(m).map((id) => this.pessoas.get(id)?.nome ?? "?").join(" e ");
  }
  private pessoa(id: string) {
    const p = this.pessoas.get(id);
    if (!p) throw new ErroSala("Entre na sala primeiro.");
    return p;
  }
  private manda(quem: string) {
    return quem === "tv" || quem === this.anfitriao;
  }
  private exigirComando(quem: string) {
    if (!this.manda(quem)) throw new ErroSala("Só quem comanda a festa pode fazer isso.");
  }
  private ordenar() {
    this.fila.sort((a, b) => a.rodada - b.rodada || a.chave - b.chave);
  }
  private eleitores() {
    return [...this.pessoas.values()].filter((p) => p.conexoes > 0 && !this.canta(p.id));
  }
  private encerrarVotacaoSeCompleta() {
    if (this.fase !== "votacao" || !this.eleitores().every((p) => this.votos.has(p.id))) return false;
    this.fecharVotacao();
    return true;
  }
  private fecharVotacao() {
    const m = this.atual!;
    const notas = [...this.votos.values()];
    const nota = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
    const quem = { nome: this.nomes(m), quem: this.quem(m), selos: this.selos(m) };
    if (nota !== null) for (const id of quem.quem) this.pessoas.get(id)?.notas.push(nota);
    this.cantadas++;
    this.historico.push({ id: m.id, titulo: m.titulo, canal: m.canal, ...quem, nota });
    if (this.historico.length > 100) this.historico.shift();
    this.chamarProxima({ ...quem, titulo: m.titulo, nota });
  }
  private chamarProxima(resultado: Sala["resultado"] = null) {
    this.resultado = resultado;
    this.votos.clear();
    this.atual = this.fila.shift() ?? null;
    if (!this.atual) return this.irPara("espera");
    this.rodadaAtual = Math.max(this.rodadaAtual, this.atual.rodada);
    const dono = this.pessoas.get(this.atual.dono);
    if (dono) dono.ultimaRodada = this.atual.rodada;
    this.irPara("chamada", this.tempos.chamada, () => this.irPara("cantando"));
  }
  private irPara(fase: Fase, ms = 0, depois?: () => void) {
    clearTimeout(this.timer);
    this.fase = fase;
    this.pausado = false;
    this.luzes.clear();
    this.prazo = 0;
    if (depois) this.esperar(ms, depois);
    this.mudou();
  }
  private esperar(ms: number, depois: () => void) {
    this.prazo = Date.now() + ms;
    this.timer = setTimeout(depois, ms);
  }
  private mudou() {
    this.ultimoUso = Date.now();
    this.aoMudar();
  }
}
