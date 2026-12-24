// Carregado antes do servidor só na gravação: dá nome às músicas fictícias sem consultar o YouTube.
const musica = await Bun.file(`video/${process.env.VARIANTE ?? "musica"}.json`).json(), id = (musica.link ?? "https://youtu.be/festaoktavo").split("/").pop();
const real = globalThis.fetch;
globalThis.fetch = Object.assign(async (u: any, o?: any) => String(u).includes("youtube.com/oembed")
  ? Response.json(String(u).includes(id) ? { title: musica.titulo, author_name: musica.canal } : { title: "Beira do mar (karaokê)", author_name: "Oktavo" })
  : real(u, o), real);
