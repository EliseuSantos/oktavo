// The small part of the YouTube player API the stage uses.
export const PlayerState = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

export interface YouTubePlayer {
  loadVideoById(options: { videoId: string; startSeconds: number }): void;
  playVideo(): void; pauseVideo(): void; stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void; unMute(): void; isMuted?(): boolean;
  setVolume(volume: number): void; setPlaybackRate(rate: number): void;
  getPlayerState?(): number; getCurrentTime?(): number; getDuration?(): number; getVideoLoadedFraction?(): number;
  destroy(): void;
}
type PlayerOptions = {
  width: string; height: string; playerVars: Record<string, string | number>;
  events: { onReady(): void; onStateChange(e: { data: number }): void; onError(): void };
};
type YouTubeApi = { Player: new (target: HTMLElement, options: PlayerOptions) => YouTubePlayer };
declare global { interface Window { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void } }

let loading: Promise<YouTubeApi> | null = null;
export function loadYouTube(): Promise<YouTubeApi> {
  return (loading ??= new Promise<YouTubeApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement("script");
    // `?player=none` swaps YouTube for a silent clock: tells what the video costs the voice on a given TV.
    script.src = /[?&]player=none/.test(location.search) ? "/silent-player.js" : "https://www.youtube.com/iframe_api";
    script.onerror = () => { loading = null; script.remove(); reject(new Error("player")); };
    document.head.append(script);
  }));
}
