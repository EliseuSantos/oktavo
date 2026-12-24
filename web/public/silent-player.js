// A player with no video, for measuring a screen without YouTube (?player=none).
(() => {
  class Player {
    constructor(target, { events }) {
      this.events = events; this.duration = 60; this.position = 0; this.since = 0; this.rate = 1; this.state = -1;
      const node = document.createElement("div"); node.style.cssText = "position:absolute;inset:0;background:#24506a"; target.replaceWith(node); this.node = node;
      window.__player = this;
      this.clock = setInterval(() => { if (this.state === 1 && this.getCurrentTime() >= this.duration) this.go(0); }, 50);
      setTimeout(() => this.events.onReady?.({ target: this }), 20);
    }
    go(state) { this.position = this.getCurrentTime(); this.since = performance.now(); this.state = state; this.events.onStateChange?.({ data: state }); }
    // Loading and seeking take time, as in the real player; __delays adjusts it per device.
    after(ms) { clearTimeout(this.pending); this.go(3); this.pending = setTimeout(() => this.go(1), ms); }
    getCurrentTime() { return Math.min(this.duration, this.position + (this.state === 1 ? (performance.now() - this.since) / 1000 * this.rate : 0)); }
    getDuration() { return this.duration; } getPlayerState() { return this.state; } setVolume(v) { this.volume = v; } mute() { this.muted = true; } unMute() { this.muted = false; }
    loadVideoById({ startSeconds = 0 }) { this.duration = window.__duration ?? 60; this.state = 3; this.position = startSeconds; this.rate = 1; this.after(window.__delays?.load ?? 150); }
    playVideo() { if (this.state !== 1) this.after(20); } pauseVideo() { clearTimeout(this.pending); this.go(2); } stopVideo() { clearTimeout(this.pending); this.go(5); }
    // Ad: the player says it is playing, but the music neither moves nor accepts seeking.
    ad(ms) { this.position = this.getCurrentTime(); this.rate = 0; this.advert = true; setTimeout(() => { this.advert = false; this.since = performance.now(); this.rate = 1; }, ms); }
    seekTo(s) { if (this.advert) return; const wasPlaying = this.state === 1; this.state = wasPlaying ? 3 : this.state; this.position = s; if (wasPlaying) this.after(window.__delays?.seek ?? 20); }
    setPlaybackRate(v) { if (this.advert) return; this.position = this.getCurrentTime(); this.since = performance.now(); this.rate = v; }
    stall(ms) { this.after(ms); }
    destroy() { clearInterval(this.clock); this.node.remove(); }
  }
  window.YT = { Player, PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } };
  window.onYouTubeIframeAPIReady?.();
})();
