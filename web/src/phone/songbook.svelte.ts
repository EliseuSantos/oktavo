import type { SongView, Video } from "../../../shared/protocol";

const KEY = "oktavo.songs", LIMIT = 30;
/** A fixed video to check sound and microphone without looking for a song (Big Buck Bunny, free license). */
export const TEST_VIDEO = "aqz-KE-bpKQ";

/** Songs the person has already asked for, kept on this device to repeat with one tap. */
export class Songbook {
  songs = $state.raw<Video[]>(JSON.parse(localStorage.getItem(KEY) ?? "[]"));

  remember(requested: SongView[]) {
    const fresh = requested.filter((s) => s.id !== TEST_VIDEO && !this.songs.some((v) => v.id === s.id));
    if (!fresh.length) return;
    this.songs = [...fresh.map(({ id, title, channel }) => ({ id, title, channel })), ...this.songs].slice(0, LIMIT);
    localStorage.setItem(KEY, JSON.stringify(this.songs));
  }
}
