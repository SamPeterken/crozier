// WebAudio Warm Lo-Fi Vinyl Synth + Sound Effects + External Ubuntu playerctl Music State
(function () {
  const RECORDS = [
    {
      id: "wye-morning",
      title: "Wye Valley Morning",
      artist: "Crozier Field Ensemble",
      album: "St Briavels Sessions · Side A",
      year: "2026",
      bpm: "72 BPM · D Maj9",
      labelColor: "#143D6B",
      accentColor: "#C96442",
      chords: [
        [293.66, 369.99, 440.0, 554.37],
        [246.94, 329.63, 392.0, 493.88],
        [196.0, 293.66, 369.99, 440.0],
        [220.0, 329.63, 415.3, 493.88],
      ],
    },
    {
      id: "clifton-nocturnes",
      title: "Clifton Suspension Dub",
      artist: "Avon Brass & Tape",
      album: "Bristol Nocturnes · 180g",
      year: "2025",
      bpm: "84 BPM · F Min9",
      labelColor: "#C96442",
      accentColor: "#D9AE35",
      chords: [
        [174.61, 261.63, 311.13, 392.0],
        [155.56, 233.08, 293.66, 349.23],
        [138.59, 207.65, 261.63, 311.13],
        [130.81, 196.0, 246.94, 311.13],
      ],
    },
    {
      id: "botanical-studies",
      title: "Pteridium Study No. 4",
      artist: "Anna Atkins Quartet",
      album: "Cyanotype Loops Vol. II",
      year: "2026",
      bpm: "66 BPM · C Maj7",
      labelColor: "#4A6B22",
      accentColor: "#EEF2F4",
      chords: [
        [261.63, 329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 261.63, 329.63, 440.0],
        [196.0, 246.94, 329.63, 392.0],
      ],
    },
    {
      id: "foundry-hours",
      title: "Foundry After Hours",
      artist: "Cotswold Analog",
      album: "Late Shift Vinyl · Pressing 01",
      year: "2026",
      bpm: "76 BPM · A Min9",
      labelColor: "#2C241E",
      accentColor: "#E89A3C",
      chords: [
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 329.63],
        [146.83, 220.0, 261.63, 329.63],
        [164.81, 246.94, 293.66, 392.0],
      ],
    },
  ];

  class CrozierAudioEngine {
    constructor() {
      this.records = RECORDS;
      this.recordIndex = 0;
      this.playing = false;
      this.localPlaying = false;
      this.muted = false;
      this.ctx = null;
      this.masterGain = null;
      this.crackleSource = null;
      this.crackleGain = null;
      this.chordTimer = null;
      this.chordStep = 0;
      this.listeners = new Set();

      // External Ubuntu MPRIS (playerctl) metadata pushed by main.js from /api/state & SSE
      this.externalMusic = null;
      this.preferLocal = false;
      this.bridgeStatus = "standby"; // standby | connected
      this.bridgeMessage = "Offline lo-fi vinyl deck ready";
      this._lastExternalKey = "";
    }

    onChange(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    emit() {
      const snap = this.getState();
      this.listeners.forEach((fn) => fn(snap));
    }

    getState() {
      const localRec = this.records[this.recordIndex];
      const ext = this.externalMusic;
      const useExternal = Boolean(ext && ext.title && (ext.playing || (!this.localPlaying && !this.preferLocal)));
      const artUrl = useExternal && ext.artUrl ? ext.artUrl : null;
      return {
        recordIndex: this.recordIndex,
        record: localRec,
        playing: useExternal ? Boolean(ext.playing) : this.localPlaying,
        muted: this.muted,
        title: useExternal ? ext.title : localRec.title,
        artist: useExternal ? ext.artist || "" : localRec.artist,
        album: useExternal ? ext.album || "" : localRec.album,
        player: ext && ext.player ? ext.player : "",
        hasExternal: Boolean(ext && (ext.title || ext.available)),
        artUrl,
        albumArtDataUrl: artUrl,
        bridgeStatus: this.bridgeStatus,
        bridgeMessage: this.bridgeMessage,
        isRemote: useExternal,
      };
    }

    applyExternalMusic(info) {
      const music = info && typeof info === "object" ? info : {};
      const playing = Boolean(music.playing);
      const available = Boolean(music.available || music.title);
      const player = typeof music.player === "string" ? music.player.trim() : "";
      const title = typeof music.title === "string" ? music.title.trim() : "";
      const artist = typeof music.artist === "string" ? music.artist.trim() : "";
      const album = typeof music.album === "string" ? music.album.trim() : "";
      const artUrl = typeof music.artUrl === "string" ? music.artUrl.trim() : "";

      const key = `${playing ? 1 : 0}|${available ? 1 : 0}|${music.muted ? 1 : 0}|${player}|${title}|${artist}|${album}|${artUrl}`;
      if (key === this._lastExternalKey) return;
      this._lastExternalKey = key;

      if (typeof music.muted === "boolean" && (title || available)) {
        this.muted = music.muted;
      }

      if (title || available) {
        this.externalMusic = { playing, available, player, title: title || "TIDAL / System Media", artist, album, artUrl };
        this.bridgeStatus = "connected";
        this.bridgeMessage = playing
          ? `Playing via ${player || "system media"} (${artist || title})`
          : `${player || "System media"} paused`;
        if (playing) {
          // Avoid overlapping local lo-fi chords with real desktop audio
          this.preferLocal = false;
          this.localPlaying = false;
          this._stopSynthLoop();
        }
        this.playing = playing || this.localPlaying;
      } else {
        this.externalMusic = null;
        this.bridgeStatus = "standby";
        this.bridgeMessage = "Offline lo-fi vinyl deck ready";
        this.playing = this.localPlaying;
      }
      this.emit();
    }

    async controlRemote(action) {
      this.playMechanicalClick(460);
      try {
        const res = await fetch("/api/music/control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        if (res.status === 404) {
          return { ok: false, error: "Restart crozier-hq once to activate live TIDAL/MPRIS controls." };
        }
        const data = await res.json().catch(() => ({}));
        if (data && data.music) {
          this.preferLocal = false;
          this.applyExternalMusic(data.music);
        }
        return { ok: Boolean(data && data.ok), error: (data && data.error) || "" };
      } catch (err) {
        return { ok: false, error: String(err && err.message ? err.message : err) };
      }
    }

    toggleSource() {
      this.preferLocal = !this.preferLocal;
      if (!this.preferLocal && this.localPlaying) {
        this.localPlaying = false;
        this._stopSynthLoop();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.24, this.ctx.currentTime, 0.04);
      }
      this.playMechanicalClick(440);
      this.emit();
    }

    _ensureCtx() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
        return true;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0.0001 : 0.24;
        this.masterGain.connect(this.ctx.destination);
        return true;
      } catch (e) {
        return false;
      }
    }

    _startCrackle() {
      if (!this.ctx || this.crackleSource) return;
      const sr = this.ctx.sampleRate;
      const len = sr * 3;
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        // Gentle warm vinyl hiss + rare soft crackle pops
        let v = (Math.random() * 2 - 1) * 0.012;
        if (Math.random() < 0.00055) v += (Math.random() * 2 - 1) * 0.26;
        data[i] = v;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1800;
      bp.Q.value = 0.7;

      const g = this.ctx.createGain();
      g.gain.value = 0.28;

      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start();
      this.crackleSource = src;
      this.crackleGain = g;
    }

    _stopCrackle() {
      if (this.crackleSource) {
        try {
          this.crackleSource.stop();
        } catch (_) {}
        this.crackleSource = null;
      }
    }

    _triggerChord() {
      if (!this.ctx || !this.localPlaying) return;
      const rec = this.records[this.recordIndex];
      const freqs = rec.chords[this.chordStep % rec.chords.length];
      this.chordStep++;
      const now = this.ctx.currentTime;

      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(920, now);
      lp.frequency.exponentialRampToValueAtTime(540, now + 3.4);

      const chordGain = this.ctx.createGain();
      chordGain.gain.setValueAtTime(0.0001, now);
      chordGain.gain.linearRampToValueAtTime(0.16, now + 0.22);
      chordGain.gain.exponentialRampToValueAtTime(0.001, now + 3.6);

      lp.connect(chordGain);
      chordGain.connect(this.masterGain);

      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(f * (idx === 0 ? 0.5 : 1.0), now);
        osc.detune.setValueAtTime((Math.random() - 0.5) * 6, now);
        osc.connect(lp);
        osc.start(now);
        osc.stop(now + 3.7);
      });
    }

    _startSynthLoop() {
      this._stopSynthLoop();
      if (!this._ensureCtx()) return;
      this._startCrackle();
      this._triggerChord();
      this.chordTimer = setInterval(() => this._triggerChord(), 3400);
    }

    _stopSynthLoop() {
      if (this.chordTimer) {
        clearInterval(this.chordTimer);
        this.chordTimer = null;
      }
      this._stopCrackle();
    }

    playMechanicalClick(pitch = 420) {
      if (!this._ensureCtx() || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.35, now + 0.06);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playDoorRattle() {
      if (!this._ensureCtx() || this.muted) return;
      [0, 0.09, 0.17].forEach((offset, i) => {
        const now = this.ctx.currentTime + offset;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(160 - i * 18, now);
        osc.frequency.exponentialRampToValueAtTime(68, now + 0.065);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.08);
      });
    }

    playNotificationChime() {
      if (!this._ensureCtx() || this.muted) return;
      [
        [587.33, 0.0, 0.24],
        [880.0, 0.12, 0.36],
      ].forEach(([freq, offset, dur]) => {
        const now = this.ctx.currentTime + offset;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      });
    }

    togglePlay() {
      if (this.getState().isRemote) {
        return this.controlRemote("play-pause");
      }
      this.preferLocal = true;
      this.localPlaying = !this.localPlaying;
      this.playing = this.localPlaying;
      this.playMechanicalClick(this.localPlaying ? 520 : 320);
      if (this.localPlaying) {
        this._startSynthLoop();
      } else {
        this._stopSynthLoop();
      }
      this.emit();
      return Promise.resolve({ ok: true });
    }

    selectRecord(idx) {
      this.preferLocal = true;
      this.recordIndex = ((idx % this.records.length) + this.records.length) % this.records.length;
      this.chordStep = 0;
      this.playMechanicalClick(460);
      if (this.localPlaying) {
        this._startSynthLoop();
      }
      this.emit();
    }

    nextRecord() {
      if (this.getState().isRemote) {
        return this.controlRemote("next");
      }
      this.selectRecord(this.recordIndex + 1);
      return Promise.resolve({ ok: true });
    }

    prevRecord() {
      if (this.getState().isRemote) {
        return this.controlRemote("previous");
      }
      this.selectRecord(this.recordIndex - 1);
      return Promise.resolve({ ok: true });
    }

    toggleMute() {
      if (this.getState().isRemote) {
        return this.controlRemote("mute").then((res) => {
          if (res && res.ok) {
            if (this.masterGain && this.ctx) {
              this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.24, this.ctx.currentTime, 0.04);
            }
          }
          return res;
        });
      }
      this.muted = !this.muted;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.24, this.ctx.currentTime, 0.04);
      }
      this.emit();
      return Promise.resolve({ ok: true });
    }
  }

  window.CrozierAudio = new CrozierAudioEngine();
})();
