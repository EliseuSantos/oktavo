import { expect, test } from "bun:test";
import { Sala } from "./sala";
import { idDoLink } from "./youtube";

const v = (titulo: string) => ({ id: titulo.padEnd(11, "a"), titulo, canal: "c" });
const festa = (...nomes: string[]) => {
  const s = new Sala("ABCDE", "tv", () => {}, { chamada: 30, votacao: 30 });
  return { s, ids: nomes.map((n) => s.entrar(`token-${n}`, n).id) };
};
const titulos = (s: Sala) => s.fila.map((m) => m.titulo);

test("a fila alterna as pessoas mesmo se alguém pede várias seguidas", () => {
  const { s, ids: [a, b, c] } = festa("Ana", "Bia", "Caio");
  for (const t of ["a1", "a2", "a3"]) s.adicionar(a!, v(t));
  s.adicionar(b!, v("b1"));
  s.adicionar(c!, v("c1"));
  s.adicionar(b!, v("b2"));
  expect(s.atual?.titulo).toBe("a1");
  expect(titulos(s)).toEqual(["b1", "c1", "a2", "b2", "a3"]);
  s.encerrar();
});

test("remover uma música adianta as seguintes da mesma pessoa", () => {
  const { s, ids: [a, b] } = festa("Ana", "Bia");
  for (const t of ["a1", "a2", "a3"]) s.adicionar(a!, v(t));
  for (const t of ["b1", "b2", "b3"]) s.adicionar(b!, v(t));
  s.remover(b!, s.fila.find((m) => m.titulo === "b1")!.chave);
  expect(titulos(s)).toEqual(["b2", "a2", "b3", "a3"]);
  s.encerrar();
});

test("só o anfitrião, a TV ou o dono mexem na música", () => {
  const { s, ids: [a, b, c] } = festa("Ana", "Bia", "Caio");
  s.adicionar(b!, v("b1"));
  s.adicionar(b!, v("b2"));
  expect(() => s.pular(c!)).toThrow();
  expect(() => s.remover(c!, s.fila[0]!.chave)).toThrow();
  s.comecar(b!);
  expect(() => s.pausar(b!, true)).toThrow();
  s.pausar(a!, true);
  expect(s.pausado).toBe(true);
  s.encerrar();
});

test("a votação fecha quando todos votam, sem contar quem cantou", () => {
  const { s, ids: [a, b, c] } = festa("Ana", "Bia", "Caio");
  s.adicionar(a!, v("a1"));
  s.comecar(a!);
  s.terminou(s.atual!.chave);
  s.votar(a!, 5);
  s.votar(b!, 4);
  expect(s.fase).toBe("votacao");
  s.votar(c!, 1);
  expect(s.fase).toBe("espera");
  expect(s.resultado?.nota).toBe(2.5);
});

test("aviso atrasado da TV não encerra a música seguinte", () => {
  const { s, ids: [a] } = festa("Ana");
  s.adicionar(a!, v("a1"));
  s.adicionar(a!, v("a2"));
  const velha = s.atual!.chave;
  s.pular("tv");
  s.comecar(a!);
  s.terminou(velha);
  expect(s.fase).toBe("cantando");
});

test("a chamada começa sozinha e o anfitrião ausente é trocado", async () => {
  const { s, ids: [a, b] } = festa("Ana", "Bia");
  s.adicionar(a!, v("a1"));
  await Bun.sleep(50);
  expect(s.fase).toBe("cantando");
  s.sair(a!);
  s.trocarAnfitriaoAusente();
  expect(s.anfitriao).toBe(b!);
});

test("voltar com o mesmo token recupera a pessoa e não vaza tokens", () => {
  const { s, ids: [a] } = festa("Ana");
  s.sair(a!);
  expect(s.entrar("token-Ana", "Ana").id).toBe(a!);
  expect(JSON.stringify(s.estado(a))).not.toContain("token-");
});

test("reconhece os formatos de link do YouTube", () => {
  const id = "aqz-KE-bpKQ";
  for (const l of [id, `https://youtu.be/${id}?si=x`, `https://www.youtube.com/watch?v=${id}&t=3`, `m.youtube.com/watch?v=${id}`, `https://youtube.com/shorts/${id}`])
    expect(idDoLink(l)).toBe(id);
  for (const l of ["oi", "https://evil.com/watch?v=" + id, "https://youtube.com/"]) expect(idDoLink(l)).toBeNull();
});

test("antecipar troca só as músicas da própria pessoa", () => {
  const { s, ids: [a, b] } = festa("Ana", "Bia");
  for (const t of ["a1", "a2", "a3"]) s.adicionar(a!, v(t));
  for (const t of ["b1", "b2"]) s.adicionar(b!, v(t));
  expect(titulos(s)).toEqual(["b1", "a2", "b2", "a3"]);
  const a3 = s.fila.find((m) => m.titulo === "a3")!.chave;
  s.antecipar(b!, a3); // não é dela: nada muda
  expect(titulos(s)).toEqual(["b1", "a2", "b2", "a3"]);
  s.antecipar(a!, a3);
  expect(titulos(s)).toEqual(["b1", "a3", "b2", "a2"]);
  expect(() => s.adicionar(a!, v("a2"))).toThrow("já pediu");
  s.encerrar();
});

test("tirar alguém leva as músicas, passa o palco e impede a volta", () => {
  const { s, ids: [a, b, c] } = festa("Ana", "Bia", "Caio");
  s.adicionar(b!, v("b1"));
  s.adicionar(b!, v("b2"));
  s.adicionar(c!, v("c1"));
  expect(() => s.tirar(c!, b!)).toThrow();
  expect(() => s.tirar(a!, a!)).toThrow();
  s.tirar(a!, b!);
  expect(s.atual?.titulo).toBe("c1");
  expect(s.fila).toEqual([]);
  expect(() => s.entrar("token-Bia", "Bia")).toThrow("retirado");
  s.passarComando(a!, c!);
  expect(() => s.pular(a!)).toThrow();
  s.sairDeVez(c!);
  expect(s.anfitriao).toBe(a!);
  expect(s.fase).toBe("espera");
  s.encerrar();
});

test("a festa encerrada guarda o resumo e reabre com um novo pedido", () => {
  const { s, ids: [a, b] } = festa("Ana", "Bia");
  s.adicionar(a!, v("a1"));
  s.comecar(a!);
  s.terminou(s.atual!.chave);
  s.votar(b!, 4);
  expect(() => s.encerrarFesta(b!)).toThrow();
  s.encerrarFesta(a!);
  expect(s.estado()).toMatchObject({ fim: true, fase: "espera", cantadas: 1, historico: [{ titulo: "a1", nome: "Ana", nota: 4 }] });
  s.adicionar(b!, v("b1"));
  expect(s.estado()).toMatchObject({ fim: false, fase: "chamada" });
  s.encerrar();
});

test("a festa sobrevive a um reinício em cada fase", async () => {
  const tempos = { chamada: 30, votacao: 30 };
  const { s, ids: [a, b] } = festa("Ana", "Bia");
  s.adicionar(a!, v("a1"));
  s.adicionar(b!, v("b1"));
  const reiniciar = (x: Sala) => { x.encerrar(); return Sala.retomar(JSON.parse(JSON.stringify(x.guardar())), () => {}, tempos); };
  let r = reiniciar(s);
  expect(r.fase).toBe("chamada");
  await Bun.sleep(50);
  expect(r.fase).toBe("cantando"); // a contagem recomeça sozinha
  expect(r.entrar("token-Bia", "Bia").id).toBe(b!); // a pessoa volta como ela mesma
  r.terminou(r.atual!.chave);
  r.votar(b!, 5);
  r = reiniciar(r);
  expect(r.atual?.titulo).toBe("b1");
  expect(r.estado().pessoas.find((p) => p.id === a)?.media).toBe(5);
  r.adicionar(a!, v("a2"));
  expect(titulos(r)).toEqual(["a2"]);
  r.encerrar();
});

test("dueto: convite aceito, a dupla não vota e as duas pessoas levam a nota", () => {
  const { s, ids: [a, b, c] } = festa("Ana", "Bia", "Caio");
  s.adicionar(a!, v("a1"));
  s.convidar(c!, s.atual!.chave, b!); // só o dono convida
  expect(s.atual?.convite).toBeFalsy();
  s.convidar(a!, s.atual!.chave, b!);
  expect(s.canta(b!)).toBe(false);
  s.responder(c!, s.atual!.chave, true); // o convite não é dele
  s.responder(b!, s.atual!.chave, true);
  expect(s.canta(b!)).toBe(true);
  s.comecar(b!);
  expect(() => s.pular(b!)).toThrow();
  s.terminou(s.atual!.chave);
  s.votar(b!, 1);
  expect(s.fase).toBe("votacao");
  s.votar(c!, 5);
  expect(s.resultado).toMatchObject({ nome: "Ana e Bia", nota: 5 });
  expect(s.estado().pessoas.map((p) => p.media)).toEqual([5, 5, null]);
  s.encerrar();
});

test("dueto: quem sai da festa desfaz a dupla sem derrubar a música", () => {
  const { s, ids: [a, b] } = festa("Ana", "Bia");
  s.adicionar(a!, v("a1"));
  s.convidar(a!, s.atual!.chave, b!);
  s.responder(b!, s.atual!.chave, true);
  s.sairDeVez(b!);
  expect(s.estado().atual).toMatchObject({ nome: "Ana", par: null });
  s.encerrar();
});

test("emblemas: cada um recebe um livre, pode trocar, e valor inválido é ignorado", () => {
  const s = new Sala("AAAAA", "tv");
  const a = s.entrar("a", "Ana"), b = s.entrar("b", "Bia"), c = s.entrar("c", "Caio", 7);
  expect(new Set([a.selo, b.selo, c.selo]).size).toBe(3);
  expect(c.selo).toBe(7);
  s.renomear(c.id, "Caio", 3);
  s.renomear(c.id, "Caio", 99);
  s.renomear(c.id, "Caio", "2");
  expect(c.selo).toBe(3);
});

test("luzes: só a plateia acende, só durante a música, e apagam no fim", () => {
  const s = new Sala("AAAAA", "tv");
  const a = s.entrar("a", "Ana"), b = s.entrar("b", "Bia"), c = s.entrar("c", "Caio");
  s.acender(b.id, true);
  expect(s.estado().luzes).toEqual([]);
  s.adicionar(a.id, { id: "x", titulo: "X", canal: "c" });
  s.comecar(a.id);
  for (const p of [a, b, c]) s.acender(p.id, true);
  expect(s.estado().luzes).toEqual([b.id, c.id]);
  s.sair(c.id);
  expect(s.estado().luzes).toEqual([b.id]);
  s.terminou(s.atual!.chave);
  expect(s.estado().luzes).toEqual([]);
  s.votar(b.id, 5);
  expect(s.historico.at(-1)).toMatchObject({ quem: [a.id], selos: [a.selo], nota: 5 });
  s.encerrar();
});
