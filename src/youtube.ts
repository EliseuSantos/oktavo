import { ErroSala, type Video } from "./sala";

export function idDoLink(texto: string): string | null {
  const t = texto.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  let u: URL;
  try { u = new URL(/^https?:\/\//.test(t) ? t : `https://${t}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null | undefined;
  if (host === "youtu.be") id = u.pathname.split("/")[1];
  else if (host === "youtube.com") {
    id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** Título e canal pelo oEmbed, que dispensa chave e recusa vídeo com incorporação bloqueada. */
export async function detalhes(id: string): Promise<Video> {
  const alvo = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${alvo}`, { signal: AbortSignal.timeout(8000) })
    .catch(() => { throw new ErroSala("O YouTube não respondeu. Tente de novo."); });
  if (r.status === 401 || r.status === 403) throw new ErroSala("Esse vídeo não pode tocar fora do YouTube. Escolha outro.");
  if (!r.ok) throw new ErroSala("Não achei esse vídeo.");
  const d = (await r.json()) as { title: string; author_name: string };
  return { id, titulo: d.title, canal: d.author_name };
}

const cache = new Map<string, Video[]>();
export const buscaLigada = () => Boolean(process.env.YOUTUBE_API_KEY);

export async function buscar(q: string): Promise<Video[]> {
  const termo = q.trim().toLowerCase().slice(0, 80);
  if (termo.length < 2) return [];
  const pronto = cache.get(termo);
  if (pronto) return pronto;
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.search = new URLSearchParams({
    part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "12",
    regionCode: "BR", q: `${termo} karaoke`, key: process.env.YOUTUBE_API_KEY ?? "",
  }).toString();
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
    .catch(() => { throw new ErroSala("A busca não respondeu. Tente de novo."); });
  if (!r.ok) {
    console.error("busca do YouTube falhou:", r.status);
    throw new ErroSala("A busca está fora do ar. Cole o link do vídeo.");
  }
  const d = (await r.json()) as { items: { id: { videoId: string }; snippet: { title: string; channelTitle: string } }[] };
  // A API devolve o título com entidades HTML.
  const limpo = (s: string) =>
    s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const lista = d.items.map((i) => ({ id: i.id.videoId, titulo: limpo(i.snippet.title), canal: limpo(i.snippet.channelTitle) }));
  if (cache.size > 500) cache.clear();
  cache.set(termo, lista);
  return lista;
}
