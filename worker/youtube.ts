import type { Video } from "../shared/protocol";
import { PartyError } from "./party";

export function videoId(text: string): string | null {
  const t = text.trim();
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

/** Title and channel through oEmbed, which needs no key and refuses videos that cannot be embedded. */
export async function describe(id: string): Promise<Video> {
  const target = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${target}`, { signal: AbortSignal.timeout(8000) })
    .catch(() => { throw new PartyError("O YouTube não respondeu. Tente de novo."); });
  if (r.status === 401 || r.status === 403) throw new PartyError("Esse vídeo não pode tocar fora do YouTube. Escolha outro.");
  if (!r.ok) throw new PartyError("Não achei esse vídeo.");
  const d = (await r.json()) as { title: string; author_name: string };
  return { id, title: d.title, channel: d.author_name };
}

const cache = new Map<string, Video[]>();

export async function search(q: string, key: string): Promise<Video[]> {
  const term = q.trim().toLowerCase().slice(0, 80);
  if (term.length < 2) return [];
  const hit = cache.get(term);
  if (hit) return hit;
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.search = new URLSearchParams({
    part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "12",
    regionCode: "BR", q: `${term} karaoke`, key,
  }).toString();
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
    .catch(() => { throw new PartyError("A busca não respondeu. Tente de novo."); });
  if (!r.ok) {
    console.error("YouTube search failed:", r.status);
    throw new PartyError("A busca está fora do ar. Cole o link do vídeo.");
  }
  const d = (await r.json()) as { items: { id: { videoId: string }; snippet: { title: string; channelTitle: string } }[] };
  // The API returns titles with HTML entities.
  const decode = (s: string) =>
    s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const list = d.items.map((i) => ({ id: i.id.videoId, title: decode(i.snippet.title), channel: decode(i.snippet.channelTitle) }));
  if (cache.size > 500) cache.clear();
  cache.set(term, list);
  return list;
}
