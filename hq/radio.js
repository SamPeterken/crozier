/* Crozier · Cotswold Barn HQ
   Walnut Wireless — Unified Spoken Audio & BBC Radio 4 Debrief Controller
   Cleanly ducks local vinyl synth when playing; drives 3D radio dial glow. */

(function () {
  class CrozierRadioController {
    constructor() {
      this.tracks = [];
      this.currentTrack = null;
      this.playing = false;
      this.muted = false;
      this.volume = 0.92;
      this.playbackRate = 1.0;
      this.currentTime = 0;
      this.duration = 0;
      this.listeners = new Set();
      this._lastRoomSrc = "";
      this._lastRoomUpdatedAt = "";
      this._phase = 0;

      this.el = document.createElement("audio");
      this.el.id = "crozier-radio-el";
      this.el.preload = "metadata";
      this.el.crossOrigin = "anonymous";
      this.el.style.display = "none";
      this.el.volume = this.volume;
      document.body.appendChild(this.el);
      this.lastError = "";

      this.el.addEventListener("play", () => {
        this.playing = true;
        this.lastError = "";
        // Pause any embedded <audio> inside the Edition Reader iframe so voices never double up
        try {
          const frame = document.getElementById("edition-reader-frame");
          if (frame && frame.contentDocument) {
            frame.contentDocument.querySelectorAll("audio, video").forEach((m) => {
              if (m && !m.paused) m.pause();
            });
          }
        } catch (_) {}
        // Cleanly pause local lo-fi vinyl turntable so spoken debriefs are crystal clear
        if (window.CrozierAudio) {
          try {
            const st = window.CrozierAudio.getState();
            if (st && st.playing && !st.isRemote && typeof window.CrozierAudio.togglePlay === "function") {
              window.CrozierAudio.togglePlay();
            }
          } catch (_) {}
        }
        this.emit();
      });

      this.el.addEventListener("pause", () => {
        this.playing = false;
        this.emit();
      });

      this.el.addEventListener("ended", () => {
        this.playing = false;
        this.currentTime = 0;
        this.emit();
      });

      this.el.addEventListener("loadedmetadata", () => {
        this.duration = Number.isFinite(this.el.duration) ? this.el.duration : 0;
        this.emit();
      });

      this.el.addEventListener("timeupdate", () => {
        this.currentTime = this.el.currentTime || 0;
        this.duration = Number.isFinite(this.el.duration) ? this.el.duration : this.duration;
        this.emit();
      });

      this.el.addEventListener("error", () => {
        this.playing = false;
        this.emit();
      });
    }

    onChange(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    emit() {
      const snap = this.getState();
      this.listeners.forEach((fn) => {
        try {
          fn(snap);
        } catch (_) {}
      });
    }

    getState() {
      const cur = this.currentTrack || this.tracks[0] || null;
      return {
        tracks: this.tracks.slice(),
        currentTrack: cur,
        playing: this.playing,
        muted: this.muted,
        volume: this.volume,
        playbackRate: this.playbackRate,
        currentTime: this.currentTime,
        duration: this.duration,
        title: cur ? cur.title || cur.filename || "Walnut Wireless" : "Walnut Wireless · Standby",
        caption: cur ? cur.caption || cur.date || "BBC Radio 4 · Crozier Debriefs" : "No debrief audio indexed",
        url: cur ? cur.url || "" : "",
        absPath: cur ? cur.absPath || "" : "",
        lastError: this.lastError || "",
      };
    }

    syncTracks(list) {
      if (!Array.isArray(list)) return;
      this.tracks = list.slice();
      if (!this.currentTrack && this.tracks.length > 0) {
        this.currentTrack = this.tracks[0];
        if (this.currentTrack.url && !this.el.getAttribute("src")) {
          this.el.src = this.currentTrack.url;
        }
      } else if (this.currentTrack && this.currentTrack.url) {
        const refreshed = this.tracks.find((t) => t.url === this.currentTrack.url);
        if (refreshed) {
          this.currentTrack = Object.assign({}, this.currentTrack, refreshed);
        }
      }
      this.emit();
    }

    applyRoomRadio(radioState) {
      if (!radioState || typeof radioState !== "object") return;
      const src = String(radioState.src || "").trim();
      const updatedAt = String(radioState.updatedAt || "");
      if (!src) return;

      const isNewPush = updatedAt && updatedAt !== this._lastRoomUpdatedAt;
      const srcChanged = src !== this._lastRoomSrc;
      if (!srcChanged && !isNewPush) return;

      this._lastRoomSrc = src;
      this._lastRoomUpdatedAt = updatedAt;

      const match = this.tracks.find((t) => t.url === src);
      const track = match
        ? Object.assign({}, match, {
            title: radioState.title || match.title,
            caption: radioState.caption || match.caption || match.date || "",
          })
        : {
            url: src,
            title: radioState.title || "Spoken Briefing",
            caption: radioState.caption || "Walnut Wireless",
            filename: src.split("/").pop() || "audio",
            absPath: radioState.absPath || "",
          };

      this.loadTrack(track, { autoplay: Boolean(radioState.playing && isNewPush) });
    }

    loadTrack(track, { autoplay = false } = {}) {
      if (!track || !track.url) return;
      const sameUrl = this.currentTrack && this.currentTrack.url === track.url && this.el.getAttribute("src") === track.url;
      this.currentTrack = track;
      if (!sameUrl) {
        this.el.src = track.url;
        this.el.playbackRate = this.playbackRate;
        this.el.muted = this.muted;
        this.el.load();
        this.currentTime = 0;
        this.duration = 0;
      }
      if (autoplay) {
        this.lastError = "";
        const p = this.el.play();
        if (p && typeof p.catch === "function") {
          p.catch((err) => {
            this.playing = false;
            this.lastError = err && err.name === "NotAllowedError"
              ? "Browser blocked autoplay — click once on the page, then press Play / LT."
              : (err && err.message) || "Audio playback failed";
            this.emit();
          });
        }
      }
      this.emit();
    }

    playTrack(trackOrUrl, opts = {}) {
      if (!trackOrUrl) return;
      let track = null;
      if (typeof trackOrUrl === "string") {
        track =
          this.tracks.find((t) => t.url === trackOrUrl || t.filename === trackOrUrl || t.absPath === trackOrUrl) || {
            url: trackOrUrl,
            title: opts.title || trackOrUrl.split("/").pop() || "Spoken Audio",
            caption: opts.caption || "Walnut Wireless",
            absPath: opts.absPath || "",
          };
      } else {
        track = trackOrUrl;
      }
      this.loadTrack(track, { autoplay: true });
    }

    togglePlay() {
      const cur = this.currentTrack || this.tracks[0];
      if (!cur || !cur.url) return false;
      if (!this.el.getAttribute("src")) {
        this.loadTrack(cur, { autoplay: true });
        return true;
      }
      if (this.el.paused) {
        this.lastError = "";
        const p = this.el.play();
        if (p && typeof p.catch === "function") {
          p.catch((err) => {
            this.playing = false;
            this.lastError = err && err.name === "NotAllowedError"
              ? "Browser blocked autoplay — click once on the page, then press Play / LT."
              : (err && err.message) || "Audio playback failed";
            this.emit();
          });
        }
        return true;
      } else {
        this.el.pause();
        return false;
      }
    }

    pause() {
      try {
        this.el.pause();
      } catch (_) {}
    }

    seek(seconds) {
      if (!Number.isFinite(seconds)) return;
      const maxT = Number.isFinite(this.el.duration) && this.el.duration > 0 ? this.el.duration : seconds;
      try {
        this.el.currentTime = Math.max(0, Math.min(maxT, seconds));
        this.currentTime = this.el.currentTime;
        this.emit();
      } catch (_) {}
    }

    skip(deltaSec) {
      this.seek((this.el.currentTime || 0) + deltaSec);
    }

    stepTrack(delta = 1, autoplay = true) {
      if (!this.tracks.length) return;
      const curUrl = this.currentTrack ? this.currentTrack.url : "";
      const curIdx = this.tracks.findIndex((t) => t.url === curUrl);
      const nextIdx = ((curIdx < 0 ? 0 : curIdx) + delta + this.tracks.length) % this.tracks.length;
      this.loadTrack(this.tracks[nextIdx], { autoplay });
    }

    nextTrack() {
      this.stepTrack(1, true);
    }

    prevTrack() {
      this.stepTrack(-1, true);
    }

    cycleSpeed() {
      const speeds = [1.0, 1.2, 1.4, 1.6];
      const idx = speeds.findIndex((s) => Math.abs(s - this.playbackRate) < 0.05);
      this.playbackRate = speeds[(idx + 1) % speeds.length];
      this.el.playbackRate = this.playbackRate;
      this.emit();
      return this.playbackRate;
    }

    toggleMute() {
      this.muted = !this.muted;
      this.el.muted = this.muted;
      this.emit();
      return this.muted;
    }

    findMatchingDebrief(book) {
      if (!book || !this.tracks.length) return null;
      const fname = String(book.filename || "").toLowerCase();
      const dateMatch = fname.match(/(\d{4}-\d{2}-\d{2})/);
      if (dateMatch) {
        const d = dateMatch[1];
        const byDate = this.tracks.find((t) => (t.filename || "").toLowerCase().includes(d) || t.date === d);
        if (byDate) return byDate;
      }
      const stem = fname.replace(/\.[^.]+$/, "");
      if (stem) {
        const byStem = this.tracks.find((t) => (t.filename || "").toLowerCase().includes(stem));
        if (byStem) return byStem;
      }
      return null;
    }

    getEnergy(dt = 0.016) {
      if (!this.playing || this.muted) return 0;
      this._phase += dt * 7.5;
      return 0.45 + 0.35 * Math.abs(Math.sin(this._phase)) + 0.2 * Math.abs(Math.sin(this._phase * 2.3 + 0.8));
    }

    formatTime(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const m = Math.floor(s / 60);
      const r = s % 60;
      return `${m}:${r < 10 ? "0" : ""}${r}`;
    }
  }

  window.CrozierRadio = new CrozierRadioController();
})();
