/* Crozier · Cotswold Barn HQ
   Procedural Web Audio Spatial Soundscape & Surface-Aware Footstep Foley Engine
   100% procedural (zero external audio files, zero 404s, autoplay-safe).
   Exposes window.CrozierSoundscape. */

(function () {
  "use strict";

  const STORAGE_KEY = "crozier_soundscape_v1";
  const DEFAULT_ENABLED = true;
  const DEFAULT_VOLUME = 0.65;
  const VALID_MOODS = ["morning", "mist", "dusk", "rain"];
  const DUCK_GAIN = 0.45; // -7 dB when Radio 4 narrator or Barn TV is playing

  // Celery Trials & 3D Arm-Ghost Bench position in Room 6 Fabrication Bay (fab_bay.js)
  const CELERY_BENCH_POS = { x: 15.25, z: -4.15 };

  // =========================================================================
  // 1. EXACT GRAVEL PATH POLYLINES (mirrored from barn.js for O(N) foley)
  // =========================================================================
  const GRAVEL_PATH_DEFS = [
    // South Cotswold Flower Garden gravel loop (width 1.55m)
    {
      halfWidth: 0.92,
      pts: [
        [9.25, 11.85],
        [9.55, 14.9],
        [12.6, 17.8],
        [16.8, 15.8],
        [18.1, 10.6],
        [14.85, 7.5],
      ],
    },
    // South-West border walk connecting Conservatory loop to West track (width 1.25m)
    {
      halfWidth: 0.78,
      pts: [
        [9.25, 14.5],
        [4.4, 16.2],
        [-2.2, 15.4],
        [-8.8, 14.4],
      ],
    },
    // East perimeter track -> North dry-stone gate (0.65, -23.5) (width 1.45m)
    {
      halfWidth: 0.88,
      pts: [
        [17.8, 12.6],
        [18.2, 10.6],
        [19.6, 8.0],
        [20.4, 5.5],
        [20.6, -2.5],
        [19.6, -11.8],
        [15.2, -17.8],
        [9.2, -20.8],
        [3.4, -21.2],
        [0.65, -23.5],
        [1.4, -29.5],
        [0.2, -37.0],
      ],
    },
    // West perimeter track -> North dry-stone gate (0.65, -23.5) (width 1.20m)
    {
      halfWidth: 0.76,
      pts: [
        [-8.8, 14.4],
        [-14.8, 12.2],
        [-15.8, 3.0],
        [-15.5, -7.5],
        [-13.2, -14.8],
        [-8.8, -20.6],
        [-2.8, -21.2],
        [0.65, -23.5],
      ],
    },
  ];

  // Pure JS Catmull-Rom sampler (zero Three.js dependency, built once at startup)
  function sampleCatmullRom2D(pts, subdivisionsPerSeg) {
    const out = [];
    const n = pts.length;
    if (n < 2) return pts.slice();
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(n - 1, i + 2)];
      for (let s = 0; s < subdivisionsPerSeg; s++) {
        const t = s / subdivisionsPerSeg;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const z =
          0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        out.push([x, z]);
      }
    }
    out.push(pts[n - 1]);
    return out;
  }

  const SAMPLED_GRAVEL_PATHS = GRAVEL_PATH_DEFS.map((def) => ({
    halfWidthSq: def.halfWidth * def.halfWidth,
    samples: sampleCatmullRom2D(def.pts, 4),
  }));

  function distSqPointToSegment(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-8) {
      const dx = px - ax;
      const dz = pz - az;
      return dx * dx + dz * dz;
    }
    let t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + t * abx;
    const cz = az + t * abz;
    const dx = px - cx;
    const dz = pz - cz;
    return dx * dx + dz * dz;
  }

  function isOnGravelPath(x, z) {
    for (let p = 0; p < SAMPLED_GRAVEL_PATHS.length; p++) {
      const path = SAMPLED_GRAVEL_PATHS[p];
      const hwSq = path.halfWidthSq;
      const pts = path.samples;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (distSqPointToSegment(x, z, a[0], a[1], b[0], b[1]) <= hwSq) {
          return true;
        }
      }
    }
    return false;
  }

  // =========================================================================
  // 2. MATH & SPATIAL CLASSIFICATION HELPERS
  // =========================================================================
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function randRange(lo, hi) {
    return lo + Math.random() * (hi - lo);
  }

  function isValidPos(pos) {
    return Boolean(pos && typeof pos.x === "number" && typeof pos.z === "number" && Number.isFinite(pos.x) && Number.isFinite(pos.z));
  }

  function normalizeMood(mood) {
    const m = String(mood || "").trim().toLowerCase();
    return VALID_MOODS.includes(m) ? m : "morning";
  }

  function normalizeZoneId(zoneIdOrName, pos) {
    if (typeof zoneIdOrName === "string" && zoneIdOrName.trim()) {
      const z = zoneIdOrName.trim().toLowerCase();
      if (z === "gallery" || z.includes("gallery") || z.includes("meadow hall")) return "gallery";
      if (z === "library" || z.includes("library")) return "library";
      if (z === "snug" || z.includes("snug") || z.includes("screening")) return "snug";
      if (z === "studio" || z.includes("foundry") || z.includes("studio")) return "studio";
      if (z === "conservatory" || z.includes("conservatory") || z.includes("loggia")) return "conservatory";
      if (z === "fabrication" || z.includes("fabrication") || z.includes("fab")) return "fabrication";
      if (z === "meadow" || z.includes("wye valley meadow")) return "meadow";
      if (z === "garden" || z.includes("flower garden") || z.includes("terrace")) return "garden";
      if (z === "exterior" || z.includes("garden walk") || z.includes("courtyard")) return "exterior";
    }
    if (isValidPos(pos)) {
      const px = pos.x;
      const pz = pos.z;
      if (pz > 9.55 || (px > 11.45 && pz > 3.65)) return "garden";
      if (pz < -9.55) return "meadow";
      if (px < -12.2 || px > 18.7) return "exterior";
      if (px < -4.2) return pz <= -0.6 ? "library" : "snug";
      if (px > 12.4) return "fabrication";
      if (px > 4.2) return pz <= 3.6 ? "studio" : "conservatory";
      return "gallery";
    }
    return "gallery";
  }

  function isOutsideBarn(pos, zone) {
    if (isValidPos(pos)) {
      const x = pos.x;
      const z = pos.z;
      const inMainBarn = x >= -12.2 && x <= 11.45 && z >= -9.55 && z <= 9.55;
      const inEastWing = x >= 4.2 && x <= 18.7 && z >= -9.55 && z <= 3.65;
      return !(inMainBarn || inEastWing);
    }
    return zone === "garden" || zone === "meadow" || zone === "exterior";
  }

  function classifySurface(pos, zoneId) {
    const zone = normalizeZoneId(zoneId, pos);

    if (isValidPos(pos)) {
      const x = pos.x;
      const z = pos.z;

      // 1. Interior floors (exact footprints from barn.js & fab_bay.js)
      if (!isOutsideBarn(pos, zone)) {
        if (x > 12.4 && z <= 3.65) return "concrete"; // Room 6 Fabrication Bay concrete slab
        if (x < -4.2) return "oak"; // Room 3 Library & Room 4 Screening Snug smoked oak
        if (x > 4.2 && z <= 3.6) return "oak"; // Room 2 Foundry Studio smoked oak
        return "flagstone"; // Room 1 Botanical Gallery & Room 5 Glass Conservatory flagstones
      }

      // 2. Exterior Cotswold limestone flagstones: Conservatory terrace, garden steps,
      //    North drip apron, & South entrance stone threshold
      const onSouthPatio = x >= 4.15 && x <= 14.6 && z > 9.55 && z <= 11.6;
      const onEastPatio = x > 11.45 && x <= 14.6 && z >= 3.6 && z <= 11.6;
      const onSouthSteps = x >= 7.8 && x <= 10.7 && z > 11.6 && z <= 12.15;
      const onEastSteps = x > 14.6 && x <= 15.15 && z >= 6.2 && z <= 8.8;
      const onNorthDripApron = x >= -4.35 && x <= 4.35 && z >= -10.55 && z < -9.55;
      const onSouthEntryStone = x >= -2.2 && x <= 2.2 && z > 9.55 && z <= 10.55;
      if (onSouthPatio || onEastPatio || onSouthSteps || onEastSteps || onNorthDripApron || onSouthEntryStone) {
        return "flagstone";
      }

      // 3. Exterior Cotswold limestone-gravel tracks & North dry-stone gate corridor
      if (isOnGravelPath(x, z)) {
        return "gravel";
      }

      // 4. Exterior Flower Garden lawn & Wye Valley Meadow grass
      return "grass";
    }

    // Fallback when called without coordinates
    if (zone === "fabrication") return "concrete";
    if (zone === "library" || zone === "snug" || zone === "studio") return "oak";
    if (zone === "gallery" || zone === "conservatory") return "flagstone";
    return "grass";
  }

  function computeOpenness(pos, zoneId) {
    const zone = normalizeZoneId(zoneId, pos);
    if (isOutsideBarn(pos, zone)) return 1.0;

    let open = 0.08; // Deep indoors behind Cotswold stone walls
    if (!isValidPos(pos)) {
      if (zone === "conservatory") return 0.48;
      return open;
    }

    const x = pos.x;
    const z = pos.z;

    // Twin North Arches in Botanical Gallery (z < -5.5 -> ramps to ~0.42 near z < -7.5)
    if (x >= -4.6 && x <= 4.6 && z < -5.2) {
      const t = clamp((-5.2 - z) / 3.8, 0, 1);
      open = Math.max(open, 0.08 + t * 0.38);
    }

    // Conservatory glasshouse + wide open South French Doors (x: 7.9..10.6, z = 9.5)
    if (zone === "conservatory" || (x >= 3.8 && x <= 11.45 && z >= 3.2)) {
      let consOpen = 0.34;
      if (z > 6.5) {
        const doorT = clamp((z - 6.5) / 3.05, 0, 1);
        consOpen = 0.42 + doorT * 0.36;
      }
      // Extra bloom right in front of the open French Doors
      const distFrenchDoor = Math.hypot(x - 9.25, z - 9.5);
      if (distFrenchDoor < 3.4) {
        consOpen = Math.max(consOpen, 0.42 + (1 - distFrenchDoor / 3.4) * 0.44);
      }
      open = Math.max(open, consOpen);
    }

    // Gallery South double-oak entrance reveal
    if (x >= -2.8 && x <= 2.8 && z > 6.8) {
      const t = clamp((z - 6.8) / 2.75, 0, 1);
      open = Math.max(open, 0.08 + t * 0.18);
    }

    // Library North window seat facing Wye Valley Meadow
    if (x < -4.2 && z < -6.8) {
      const t = clamp((-6.8 - z) / 2.75, 0, 1);
      open = Math.max(open, 0.08 + t * 0.2);
    }

    // Fabrication Bay East/North glazing
    if (zone === "fabrication" && (x > 16.5 || z < -7.2)) {
      open = Math.max(open, 0.2);
    }

    return clamp(open, 0.08, 1.0);
  }

  // =========================================================================
  // 3. PROCEDURAL BUFFER GENERATORS (built once on AudioContext init)
  // =========================================================================
  function createSeamlessPinkNoiseBuffer(ctx, durationSec) {
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * durationSec));
    const buf = ctx.createBuffer(2, len, sr);
    const fadeLen = Math.floor(sr * 0.18);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      const raw = new Float32Array(len + fadeLen);
      for (let i = 0; i < raw.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.048;
        b6 = white * 0.115926;
      }
      for (let i = 0; i < len; i++) {
        data[i] = raw[i];
      }
      // Crossfade loop seam cleanly so there is zero wrap pop
      for (let i = 0; i < fadeLen; i++) {
        const t = i / fadeLen;
        data[i] = data[i] * t + raw[len + i] * (1 - t);
      }
    }
    return buf;
  }

  function createSeamlessBrownNoiseBuffer(ctx, durationSec) {
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * durationSec));
    const buf = ctx.createBuffer(2, len, sr);
    const fadeLen = Math.floor(sr * 0.18);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let last = 0;
      const raw = new Float32Array(len + fadeLen);
      for (let i = 0; i < raw.length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.028 * white) / 1.028;
        raw[i] = clamp(last * 2.8, -0.9, 0.9);
      }
      for (let i = 0; i < len; i++) {
        data[i] = raw[i];
      }
      for (let i = 0; i < fadeLen; i++) {
        const t = i / fadeLen;
        data[i] = data[i] * t + raw[len + i] * (1 - t);
      }
    }
    return buf;
  }

  function createWhiteNoiseBuffer(ctx, durationSec) {
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * durationSec));
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  // =========================================================================
  // 4. SPATIAL SOUNDSCAPE & FOLEY ENGINE
  // =========================================================================
  class CrozierSoundscapeEngine {
    constructor() {
      const saved = this._loadPrefs();
      this.enabled = saved.enabled;
      this.volume = saved.volume;

      this.ctx = null;
      this.unlocked = false;
      this._graphReady = false;
      this.listeners = new Set();

      // Live acoustic state
      this.currentZone = "gallery";
      this.currentSurface = "flagstone";
      this.currentMood = "morning";
      this.outdoorOpenness = 0.08;
      this.rainLevel = 0.0;
      this.duckFactor = 1.0;
      this.footstepCount = 0;
      this.lastSurface = "flagstone";
      this._footSide = 1; // alternates -1 (left) / +1 (right)
      this._hasUpdated = false;
      this._lastPos = { x: 0.15, z: 5.2 };
      this._radioPlaying = false;
      this._tvPlaying = false;
      this._conservatoryWeight = 0.0;
      this._libraryClockWeight = 0.0;
      this._hearthWeight = 0.0;
      this._fabServoWeight = 0.0;

      // Scheduler countdowns (driven smoothly by update(dt, state))
      this._birdTimer = randRange(1.4, 3.2);
      this._owlTimer = randRange(9.0, 18.0);
      this._clockTimer = 1.0;
      this._clockTick = true;
      this._crackleTimer = randRange(0.7, 1.9);
      this._outdoorDropTimer = 0.18;
      this._glassDropTimer = 0.12;
      this._lastBirdSpecies = -1;

      // Audio graph handles (created lazily on unlock)
      this.nodes = {};
      this.buffers = {};
    }

    _loadPrefs() {
      let enabled = DEFAULT_ENABLED;
      let volume = DEFAULT_VOLUME;
      try {
        if (typeof localStorage !== "undefined" && localStorage) {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.enabled === "boolean") enabled = parsed.enabled;
            if (parsed && typeof parsed.volume === "number" && Number.isFinite(parsed.volume)) {
              volume = clamp(parsed.volume, 0, 1);
            }
          }
        }
      } catch (_) {}
      return { enabled, volume };
    }

    _savePrefs() {
      try {
        if (typeof localStorage !== "undefined" && localStorage) {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              enabled: this.enabled,
              volume: Number(this.volume.toFixed(3)),
            })
          );
        }
      } catch (_) {}
    }

    onChange(fn) {
      if (typeof fn !== "function") return () => {};
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    _emit() {
      const snap = this.getState();
      this.listeners.forEach((fn) => {
        try {
          fn(snap);
        } catch (_) {}
      });
    }

    getState() {
      return {
        enabled: this.enabled,
        volume: this.volume,
        unlocked: this.unlocked,
        currentZone: this.currentZone,
        currentSurface: this.currentSurface,
        currentMood: this.currentMood,
      };
    }

    getDebugState() {
      const birdsActive = Boolean(this.enabled && (this.currentMood === "morning" || this.currentMood === "mist"));
      return {
        unlocked: this.unlocked,
        enabled: this.enabled,
        volume: Number(this.volume.toFixed(3)),
        currentZone: this.currentZone,
        currentSurface: this.currentSurface,
        currentMood: this.currentMood,
        outdoorOpenness: Number(this.outdoorOpenness.toFixed(3)),
        rainLevel: Number(this.rainLevel.toFixed(3)),
        duckFactor: Number(this.duckFactor.toFixed(3)),
        footstepCount: this.footstepCount,
        lastSurface: this.lastSurface,
        birdsActive,
      };
    }

    getZoneAt(pos, zoneId) {
      return normalizeZoneId(zoneId, pos);
    }

    getSurfaceAt(pos, zoneId) {
      return classifySurface(pos, zoneId);
    }

    computeOutdoorOpenness(pos, zoneId) {
      return computeOpenness(pos, zoneId);
    }

    // =========================================================================
    // 5. AUTOPLAY-SAFE LIFECYCLE & AUDIO GRAPH BUILDER
    // =========================================================================
    unlock() {
      if (typeof window === "undefined") return false;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;

      try {
        if (!this.ctx) {
          this.ctx = new AC();
          if (typeof this.ctx.addEventListener === "function") {
            this.ctx.addEventListener("statechange", () => {
              const wasUnlocked = this.unlocked;
              this.unlocked = Boolean(this.ctx && this.ctx.state === "running");
              if (this.unlocked !== wasUnlocked) {
                this._applyMasterGain(0.12);
                this._emit();
              }
            });
          }
        }
        if (!this._graphReady) {
          this._buildGraph();
        }
        if (this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
          const p = this.ctx.resume();
          if (p && typeof p.then === "function") {
            p.then(() => {
              this.unlocked = Boolean(this.ctx && this.ctx.state === "running");
              this._applyMasterGain(0.15);
              this._applyAcousticMix(0.15);
              this._emit();
            }).catch(() => {});
          }
        }
        const nowUnlocked = Boolean(this.ctx && this.ctx.state === "running");
        if (nowUnlocked !== this.unlocked) {
          this.unlocked = nowUnlocked;
          this._applyMasterGain(0.15);
          this._applyAcousticMix(0.15);
          this._emit();
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    setEnabled(bool) {
      const next = Boolean(bool);
      if (next === this.enabled) {
        if (next && !this.unlocked) this.unlock();
        return this.enabled;
      }
      this.enabled = next;
      this._savePrefs();
      if (this.enabled) {
        this.unlock();
      }
      this._applyMasterGain(0.14);
      this._emit();
      return this.enabled;
    }

    toggleEnabled() {
      return this.setEnabled(!this.enabled);
    }

    setVolume(v) {
      if (typeof v !== "number" || !Number.isFinite(v)) return this.volume;
      this.volume = clamp(v, 0, 1);
      this._savePrefs();
      this._applyMasterGain(0.08);
      this._emit();
      return this.volume;
    }

    setMood(moodId, opts) {
      const next = normalizeMood(moodId);
      const changed = next !== this.currentMood;
      this.currentMood = next;
      if (!this._hasUpdated || (opts && opts.immediate)) {
        this.rainLevel = next === "rain" ? 1.0 : 0.0;
      }
      if (this._graphReady) {
        this._applyAcousticMix(0.45);
      }
      if (changed && opts && opts.playTransition) {
        this.playMoodTransition(next);
      }
      if (changed) this._emit();
      return this.currentMood;
    }

    _canPlay() {
      return Boolean(this.enabled && this.volume > 0.001 && this.ctx && this._graphReady && this.ctx.state === "running");
    }

    _createStereoPanner(panValue) {
      if (!this.ctx) return null;
      if (typeof this.ctx.createStereoPanner === "function") {
        const p = this.ctx.createStereoPanner();
        p.pan.value = clamp(panValue, -1, 1);
        return p;
      }
      const g = this.ctx.createGain();
      g.gain.value = 1.0;
      return g;
    }

    _buildGraph() {
      if (!this.ctx || this._graphReady) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;

      // Pre-bake reusable procedural noise buffers
      this.buffers.pink = createSeamlessPinkNoiseBuffer(ctx, 5.5);
      this.buffers.brown = createSeamlessBrownNoiseBuffer(ctx, 5.5);
      this.buffers.white = createWhiteNoiseBuffer(ctx, 1.4);

      // Master bus
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(this.enabled ? this.volume : 0.0001, now);
      masterGain.connect(ctx.destination);

      // Ambient ducking bus (smoothly ducks to -7 dB / 0.45x when Radio 4 or TV speaks)
      const ambientDuckGain = ctx.createGain();
      ambientDuckGain.gain.setValueAtTime(this.duckFactor, now);
      ambientDuckGain.connect(masterGain);

      // Foley bus (footsteps — lightly tamed during narration so they stay subtle)
      const foleyGain = ctx.createGain();
      foleyGain.gain.setValueAtTime(1.0, now);
      foleyGain.connect(masterGain);

      // Tactile UI/World SFX bus (chimes, page turns, mood transitions)
      const sfxGain = ctx.createGain();
      sfxGain.gain.setValueAtTime(1.0, now);
      sfxGain.connect(masterGain);

      // Outdoor acoustic occlusion bus (520 Hz deep indoors -> 6500 Hz outdoors)
      const outdoorOcclusionLP = ctx.createBiquadFilter();
      outdoorOcclusionLP.type = "lowpass";
      outdoorOcclusionLP.frequency.setValueAtTime(520, now);
      outdoorOcclusionLP.Q.value = 0.65;

      const outdoorBusGain = ctx.createGain();
      outdoorBusGain.gain.setValueAtTime(0.32, now);
      outdoorOcclusionLP.connect(outdoorBusGain);
      outdoorBusGain.connect(ambientDuckGain);

      // --- Layer A: Cotswold Oak-Leaf Breeze ---
      const breezeSrc = ctx.createBufferSource();
      breezeSrc.buffer = this.buffers.pink;
      breezeSrc.loop = true;

      const breezeLP = ctx.createBiquadFilter();
      breezeLP.type = "lowpass";
      breezeLP.frequency.setValueAtTime(280, now);
      breezeLP.Q.value = 0.85;

      const breezeBP = ctx.createBiquadFilter();
      breezeBP.type = "peaking";
      breezeBP.frequency.setValueAtTime(340, now);
      breezeBP.Q.value = 0.9;
      breezeBP.gain.value = 2.5;

      // Gentle slow LFO breathing the oak canopy filter cutoff
      const breezeLfo = ctx.createOscillator();
      breezeLfo.type = "sine";
      breezeLfo.frequency.setValueAtTime(0.11, now);
      const breezeLfoDepth = ctx.createGain();
      breezeLfoDepth.gain.setValueAtTime(95, now);
      breezeLfo.connect(breezeLfoDepth);
      breezeLfoDepth.connect(breezeLP.frequency);

      const breezeGain = ctx.createGain();
      breezeGain.gain.setValueAtTime(0.03, now);

      breezeSrc.connect(breezeLP);
      breezeLP.connect(breezeBP);
      breezeBP.connect(breezeGain);
      breezeGain.connect(ambientDuckGain);
      breezeSrc.start(now);
      breezeLfo.start(now);

      // --- Layer B: Wye Valley Birdsong Bus (feeds into outdoor occlusion LP) ---
      const birdsongGain = ctx.createGain();
      birdsongGain.gain.setValueAtTime(1.0, now);
      birdsongGain.connect(outdoorOcclusionLP);

      // --- Layer C: Twilight Dusk Cricket Shimmer Bed (feeds into outdoor occlusion LP) ---
      const cricketGain = ctx.createGain();
      cricketGain.gain.setValueAtTime(0.0001, now);

      const cricketBP = ctx.createBiquadFilter();
      cricketBP.type = "bandpass";
      cricketBP.frequency.setValueAtTime(3980, now);
      cricketBP.Q.value = 4.5;

      const cricketOsc1 = ctx.createOscillator();
      cricketOsc1.type = "sine";
      cricketOsc1.frequency.setValueAtTime(3860, now);

      const cricketOsc2 = ctx.createOscillator();
      cricketOsc2.type = "sine";
      cricketOsc2.frequency.setValueAtTime(4190, now);

      // Gentle warm rhythmic AM chirp shimmer
      const cricketPulse = ctx.createGain();
      cricketPulse.gain.setValueAtTime(0.55, now);
      const cricketLfo = ctx.createOscillator();
      cricketLfo.type = "sine";
      cricketLfo.frequency.setValueAtTime(4.1, now);
      const cricketLfoGain = ctx.createGain();
      cricketLfoGain.gain.setValueAtTime(0.42, now);
      cricketLfo.connect(cricketLfoGain);
      cricketLfoGain.connect(cricketPulse.gain);

      cricketOsc1.connect(cricketBP);
      cricketOsc2.connect(cricketBP);
      cricketBP.connect(cricketPulse);
      cricketPulse.connect(cricketGain);
      cricketGain.connect(outdoorOcclusionLP);
      cricketOsc1.start(now);
      cricketOsc2.start(now);
      cricketLfo.start(now);

      // --- Layer D: Outdoor Rain Bed (feeds into outdoor occlusion LP) ---
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = this.buffers.pink;
      rainSrc.loop = true;

      const rainHP = ctx.createBiquadFilter();
      rainHP.type = "highpass";
      rainHP.frequency.setValueAtTime(420, now);

      const rainGain = ctx.createGain();
      rainGain.gain.setValueAtTime(0.0001, now);

      rainSrc.connect(rainHP);
      rainHP.connect(rainGain);
      rainGain.connect(outdoorOcclusionLP);
      rainSrc.start(now);

      // --- Layer E: Conservatory Glass-Roof Rain Bed & Droplet Bus ---
      const glassRainSrc = ctx.createBufferSource();
      glassRainSrc.buffer = this.buffers.pink;
      glassRainSrc.loop = true;

      const glassRainBP = ctx.createBiquadFilter();
      glassRainBP.type = "bandpass";
      glassRainBP.frequency.setValueAtTime(1950, now);
      glassRainBP.Q.value = 1.05;

      const glassRainWashGain = ctx.createGain();
      glassRainWashGain.gain.setValueAtTime(0.0001, now);

      const glassRainBus = ctx.createGain();
      glassRainBus.gain.setValueAtTime(0.0001, now);

      glassRainSrc.connect(glassRainBP);
      glassRainBP.connect(glassRainWashGain);
      glassRainWashGain.connect(glassRainBus);
      glassRainBus.connect(ambientDuckGain);
      glassRainSrc.start(now);

      // --- Layer F: Snug & Dusk/Rain Cosy Hearth Room Warmth ---
      const hearthSrc = ctx.createBufferSource();
      hearthSrc.buffer = this.buffers.brown;
      hearthSrc.loop = true;

      const hearthLP = ctx.createBiquadFilter();
      hearthLP.type = "lowpass";
      hearthLP.frequency.setValueAtTime(145, now);

      const hearthGain = ctx.createGain();
      hearthGain.gain.setValueAtTime(0.0001, now);

      hearthSrc.connect(hearthLP);
      hearthLP.connect(hearthGain);
      hearthGain.connect(ambientDuckGain);
      hearthSrc.start(now);

      // --- Layer G: Fabrication Bay Celery Bench Precision Stepper/Servo Micro-Whirr ---
      const servoOsc1 = ctx.createOscillator();
      servoOsc1.type = "triangle";
      servoOsc1.frequency.setValueAtTime(274, now);

      const servoOsc2 = ctx.createOscillator();
      servoOsc2.type = "sine";
      servoOsc2.frequency.setValueAtTime(342, now);

      // Gentle slow harmonic sweep mimicking SO-101 arm micro-articulation
      const servoLfo = ctx.createOscillator();
      servoLfo.type = "sine";
      servoLfo.frequency.setValueAtTime(0.36, now);
      const servoLfoDepth1 = ctx.createGain();
      servoLfoDepth1.gain.setValueAtTime(26, now);
      const servoLfoDepth2 = ctx.createGain();
      servoLfoDepth2.gain.setValueAtTime(32, now);
      servoLfo.connect(servoLfoDepth1);
      servoLfo.connect(servoLfoDepth2);
      servoLfoDepth1.connect(servoOsc1.frequency);
      servoLfoDepth2.connect(servoOsc2.frequency);

      const servoBP = ctx.createBiquadFilter();
      servoBP.type = "bandpass";
      servoBP.frequency.setValueAtTime(305, now);
      servoBP.Q.value = 1.8;

      const servoGain = ctx.createGain();
      servoGain.gain.setValueAtTime(0.0001, now);

      servoOsc1.connect(servoBP);
      servoOsc2.connect(servoBP);
      servoBP.connect(servoGain);
      servoGain.connect(ambientDuckGain);
      servoOsc1.start(now);
      servoOsc2.start(now);
      servoLfo.start(now);

      this.nodes = {
        masterGain,
        ambientDuckGain,
        foleyGain,
        sfxGain,
        outdoorOcclusionLP,
        outdoorBusGain,
        breezeLP,
        breezeGain,
        birdsongGain,
        cricketGain,
        rainGain,
        glassRainWashGain,
        glassRainBus,
        hearthGain,
        servoGain,
        // Keep references for clean dispose
        sources: [breezeSrc, breezeLfo, cricketOsc1, cricketOsc2, cricketLfo, rainSrc, glassRainSrc, hearthSrc, servoOsc1, servoOsc2, servoLfo],
      };

      this._graphReady = true;
      this._applyMasterGain(0.15);
      this._applyAcousticMix(0.15);
    }

    _applyMasterGain(tc) {
      if (!this.ctx || !this._graphReady) return;
      const now = this.ctx.currentTime;
      const target = this.enabled ? clamp(this.volume, 0, 1) : 0.0001;
      this.nodes.masterGain.gain.setTargetAtTime(target, now, Math.max(0.02, tc || 0.1));
    }

    _applyAcousticMix(tc) {
      if (!this.ctx || !this._graphReady) return;
      const now = this.ctx.currentTime;
      const smooth = Math.max(0.04, tc || 0.16);
      const open = this.outdoorOpenness;
      const mood = this.currentMood;
      const rain = this.rainLevel;

      // Smart ducking (-7 dB / 0.45x over ~0.35s when Radio 4 or Barn TV plays)
      this.nodes.ambientDuckGain.gain.setTargetAtTime(this.duckFactor, now, 0.115);
      this.nodes.foleyGain.gain.setTargetAtTime(this.duckFactor < 0.7 ? 0.78 : 1.0, now, 0.12);

      // Outdoor occlusion filter: 520 Hz muted indoors -> 6500 Hz bright open sky outdoors
      const occNorm = clamp((open - 0.08) / 0.92, 0, 1);
      const occFreq = 520 * Math.pow(6500 / 520, occNorm);
      this.nodes.outdoorOcclusionLP.frequency.setTargetAtTime(occFreq, now, smooth);
      this.nodes.outdoorBusGain.gain.setTargetAtTime(0.26 + occNorm * 0.74, now, smooth);

      // Cotswold Oak-Leaf Breeze modulation by openness & mood
      let breezeBaseHz = 210;
      let breezeSpanHz = 290;
      let breezeMinGain = 0.018;
      let breezeSpanGain = 0.085;
      if (mood === "mist") {
        breezeBaseHz = 240;
        breezeSpanHz = 330;
        breezeMinGain = 0.024;
        breezeSpanGain = 0.105;
      } else if (mood === "rain") {
        breezeBaseHz = 270;
        breezeSpanHz = 340;
        breezeMinGain = 0.03;
        breezeSpanGain = 0.125;
      } else if (mood === "dusk") {
        breezeBaseHz = 180;
        breezeSpanHz = 195;
        breezeMinGain = 0.012;
        breezeSpanGain = 0.052;
      }
      this.nodes.breezeLP.frequency.setTargetAtTime(breezeBaseHz + occNorm * breezeSpanHz, now, smooth);
      this.nodes.breezeGain.gain.setTargetAtTime(breezeMinGain + occNorm * breezeSpanGain, now, smooth);

      // Birdsong bus gain (strong in morning, softer in mist, silent in dusk/rain)
      const birdTarget = mood === "morning" ? 1.0 : mood === "mist" ? 0.68 : 0.0001;
      this.nodes.birdsongGain.gain.setTargetAtTime(birdTarget, now, 0.35);

      // Dusk cricket bed (only in dusk mood, richer outdoors)
      const cricketTarget = mood === "dusk" ? 0.004 + occNorm * 0.015 : 0.0001;
      this.nodes.cricketGain.gain.setTargetAtTime(cricketTarget, now, 0.35);

      // Outdoor rain bed (1.0 outdoors, softly muffled 0.22 indoors via occlusion)
      const rainOutdoorGain = rain > 0.005 ? rain * (0.045 + occNorm * 0.165) : 0.0001;
      this.nodes.rainGain.gain.setTargetAtTime(rainOutdoorGain, now, 0.25);

      // Conservatory glass-roof rain layer (blooms in Conservatory during rain)
      const glassMix = rain * this._conservatoryWeight;
      this.nodes.glassRainBus.gain.setTargetAtTime(glassMix > 0.005 ? glassMix : 0.0001, now, 0.22);
      this.nodes.glassRainWashGain.gain.setTargetAtTime(glassMix > 0.005 ? 0.075 : 0.0001, now, 0.22);

      // Screening Snug & Dusk/Rain hearth warmth
      const hearthTarget = this._hearthWeight > 0.01 ? 0.028 * this._hearthWeight : 0.0001;
      this.nodes.hearthGain.gain.setTargetAtTime(hearthTarget, now, 0.28);

      // Fabrication Bay Celery bench precision stepper/servo micro-whirr
      const servoTarget = this._fabServoWeight > 0.01 ? 0.016 * this._fabServoWeight : 0.0001;
      this.nodes.servoGain.gain.setTargetAtTime(servoTarget, now, 0.22);
    }

    // =========================================================================
    // 6. PER-FRAME UPDATE & PROXIMITY WEIGHTING
    // =========================================================================
    update(dtOrState, stateOpt) {
      let dt = 0.016;
      let st = stateOpt;
      if (dtOrState && typeof dtOrState === "object") {
        st = dtOrState;
      } else if (typeof dtOrState === "number" && Number.isFinite(dtOrState)) {
        dt = clamp(dtOrState, 0, 0.1);
      }
      st = st && typeof st === "object" ? st : {};
      this._hasUpdated = true;

      const pos = isValidPos(st.pos) ? st.pos : this._lastPos;
      if (isValidPos(pos)) {
        this._lastPos = { x: pos.x, z: pos.z };
      }

      const zoneInput = st.zoneId != null ? st.zoneId : st.zone;
      this.currentZone = normalizeZoneId(zoneInput, pos);
      this.currentSurface = classifySurface(pos, this.currentZone);

      if (st.mood != null) {
        this.currentMood = normalizeMood(st.mood);
      }

      // Compute smooth outdoor openness
      const targetOpenness = computeOpenness(pos, this.currentZone);
      const openAlpha = clamp(dt * 4.5, 0, 1);
      this.outdoorOpenness += (targetOpenness - this.outdoorOpenness) * openAlpha;

      // Smooth rain intensity
      const targetRain = this.currentMood === "rain" ? 1.0 : 0.0;
      const rainAlpha = clamp(dt * 1.8, 0, 1);
      this.rainLevel += (targetRain - this.rainLevel) * rainAlpha;
      if (Math.abs(this.rainLevel - targetRain) < 0.002) this.rainLevel = targetRain;

      // Smart audio ducking (check explicit flags + auto-detect CrozierRadio if omitted)
      let radioPlaying = Boolean(st.radioPlaying);
      if (st.radioPlaying === undefined && typeof window !== "undefined" && window.CrozierRadio) {
        try {
          const rs = window.CrozierRadio.getState();
          radioPlaying = Boolean(rs && rs.playing && !rs.muted);
        } catch (_) {}
      }
      const tvPlaying = Boolean(st.tvPlaying);
      this._radioPlaying = radioPlaying;
      this._tvPlaying = tvPlaying;

      const targetDuck = radioPlaying || tvPlaying ? DUCK_GAIN : 1.0;
      const duckAlpha = clamp(dt / 0.14, 0, 1);
      this.duckFactor += (targetDuck - this.duckFactor) * duckAlpha;
      if (Math.abs(this.duckFactor - targetDuck) < 0.002) this.duckFactor = targetDuck;

      // Compute room-local architectural presence weights
      const x = pos.x;
      const z = pos.z;

      // 1. Conservatory glass-roof rain bloom
      if (this.currentZone === "conservatory") {
        this._conservatoryWeight = 1.0;
      } else if (!isOutsideBarn(pos, this.currentZone) && x > 2.2 && z > 2.0) {
        const distCons = Math.hypot(Math.max(0, 4.2 - x), Math.max(0, 3.6 - z));
        this._conservatoryWeight = clamp(1 - distCons / 2.6, 0, 0.35);
      } else {
        this._conservatoryWeight = 0.0;
      }

      // 2. Library antique brass wall-clock weight
      if (this.currentZone === "library") {
        this._libraryClockWeight = 1.0;
      } else if (this.currentZone === "gallery" || this.currentZone === "snug") {
        const dxLib = Math.max(0, x - -4.2);
        const dzLib = Math.max(0, z - -0.6);
        const dLib = Math.hypot(dxLib, dzLib);
        this._libraryClockWeight = clamp((1 - dLib / 3.8) * 0.32, 0, 0.32);
      } else {
        this._libraryClockWeight = 0.0;
      }

      // 3. Screening Snug & Dusk/Rain cosy hearth warmth
      const indoors = !isOutsideBarn(pos, this.currentZone);
      if (this.currentZone === "snug") {
        this._hearthWeight = this.currentMood === "dusk" || this.currentMood === "rain" ? 1.0 : 0.78;
      } else if (indoors && (this.currentMood === "dusk" || this.currentMood === "rain")) {
        this._hearthWeight = 0.42;
      } else {
        this._hearthWeight = 0.0;
      }

      // 4. Fabrication Bay Celery Trials bench servo micro-whirr
      if (this.currentZone === "fabrication") {
        const dBench = Math.hypot(x - CELERY_BENCH_POS.x, z - CELERY_BENCH_POS.z);
        this._fabServoWeight = clamp(1 - (dBench - 2.0) / 4.8, 0, 1);
      } else {
        this._fabServoWeight = 0.0;
      }

      // Apply audio parameters & step procedural schedulers when audio is live
      if (this._graphReady) {
        this._applyAcousticMix(0.14);
      }
      if (this._canPlay() && dt > 0) {
        this._stepSchedulers(dt);
      }
    }

    _stepSchedulers(dt) {
      // 1. Wye Valley Birdsong (morning & gentler in mist)
      if (this.currentMood === "morning" || this.currentMood === "mist") {
        this._birdTimer -= dt;
        if (this._birdTimer <= 0) {
          this._triggerProceduralBird();
          this._birdTimer = this.currentMood === "morning" ? randRange(3.5, 8.8) : randRange(5.5, 11.0);
        }
      }

      // 2. Distant Tawny Owl (dusk mood only)
      if (this.currentMood === "dusk") {
        this._owlTimer -= dt;
        if (this._owlTimer <= 0) {
          this._triggerTawnyOwl();
          this._owlTimer = randRange(18.0, 35.0);
        }
      }

      // 3. Outdoor Rain Droplet Transients
      if (this.rainLevel > 0.08) {
        this._outdoorDropTimer -= dt;
        if (this._outdoorDropTimer <= 0) {
          this._triggerOutdoorRainDrop();
          this._outdoorDropTimer = randRange(0.08, 0.24);
        }
      }

      // 4. Conservatory Glass-Roof Rain Pitter-Patter
      if (this.rainLevel > 0.08 && this._conservatoryWeight > 0.08) {
        this._glassDropTimer -= dt;
        if (this._glassDropTimer <= 0) {
          this._triggerGlassRoofDrop();
          this._glassDropTimer = randRange(0.065, 0.21);
        }
      }

      // 5. Library Antique Brass Wall-Clock 1.0 Hz Tick-Tock
      if (this._libraryClockWeight > 0.05) {
        this._clockTimer -= dt;
        if (this._clockTimer <= 0) {
          this._clockTimer += 1.0;
          if (this._clockTimer < 0) this._clockTimer = 1.0;
          this._triggerLibraryClockTick(this._clockTick, this._libraryClockWeight);
          this._clockTick = !this._clockTick;
        }
      }

      // 6. Snug / Dusk-Rain Soft Dry-Wood Hearth Crackle
      if (this._hearthWeight > 0.12) {
        this._crackleTimer -= dt;
        if (this._crackleTimer <= 0) {
          this._triggerHearthCrackle(this._hearthWeight);
          this._crackleTimer = randRange(0.65, 2.6);
        }
      }
    }

    // =========================================================================
    // 7. PROCEDURAL UK COUNTRYSIDE BIRDSONG, OWL & RAIN VOICES
    // =========================================================================
    _triggerProceduralBird() {
      if (!this._canPlay()) return;
      // Pick among 3 UK countryside birds avoiding immediate repeats
      const weights = [0.42, 0.36, 0.22]; // Woodpigeon, Blackbird, Wren/Robin
      let pick = 0;
      const r = Math.random();
      if (r < weights[0]) pick = 0;
      else if (r < weights[0] + weights[1]) pick = 1;
      else pick = 2;
      if (pick === this._lastBirdSpecies && Math.random() < 0.65) {
        pick = (pick + 1) % 3;
      }
      this._lastBirdSpecies = pick;

      const pan = randRange(-0.68, 0.68);
      if (pick === 0) this._playWoodpigeon(pan);
      else if (pick === 1) this._playBlackbird(pan);
      else this._playWrenTrill(pan);
    }

    // Classic 5-note UK Woodpigeon: "coo-COOO-coo, coo-coo" (410-510 Hz)
    _playWoodpigeon(pan) {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + 0.02;
      const pitchShift = randRange(0.96, 1.04);
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.birdsongGain);

      // [offsetSec, durSec, startHz, endHz, peakGain]
      const notes = [
        [0.0, 0.24, 422, 456, 0.032],
        [0.29, 0.44, 504, 462, 0.05],
        [0.77, 0.23, 456, 418, 0.032],
        [1.06, 0.26, 482, 434, 0.038],
        [1.36, 0.16, 424, 408, 0.024],
      ];

      notes.forEach(([off, dur, fStart, fEnd, amp]) => {
        const s = t0 + off;
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(fStart * pitchShift, s);
        osc.frequency.exponentialRampToValueAtTime(fEnd * pitchShift, s + dur);

        // Subtle warm 2nd harmonic for hollow wooden coo body
        const harm = ctx.createOscillator();
        harm.type = "sine";
        harm.frequency.setValueAtTime(fStart * pitchShift * 2.0, s);
        harm.frequency.exponentialRampToValueAtTime(fEnd * pitchShift * 2.0, s + dur);
        const harmG = ctx.createGain();
        harmG.gain.value = 0.11;

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, s);
        env.gain.linearRampToValueAtTime(amp, s + dur * 0.28);
        env.gain.exponentialRampToValueAtTime(0.0001, s + dur);

        osc.connect(env);
        harm.connect(harmG);
        harmG.connect(env);
        env.connect(panner);

        osc.start(s);
        harm.start(s);
        osc.stop(s + dur + 0.03);
        harm.stop(s + dur + 0.03);
      });
    }

    // Wye Valley Blackbird: slow warm flutey descending phrase (1.8-2.6 kHz)
    _playBlackbird(pan) {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + 0.02;
      const panner = this._createStereoPanner(pan);
      const softLP = ctx.createBiquadFilter();
      softLP.type = "lowpass";
      softLP.frequency.value = 3400;
      softLP.connect(panner);
      panner.connect(this.nodes.birdsongGain);

      const phrases = [
        [2480, 2240, 2060, 1840],
        [2320, 2560, 2180, 1920, 1810],
        [2590, 2380, 2120, 1960],
      ];
      const seq = phrases[Math.floor(Math.random() * phrases.length)];
      const scale = randRange(0.95, 1.04);

      let cursor = t0;
      for (let i = 0; i < seq.length; i++) {
        const f = seq[i] * scale;
        const dur = randRange(0.24, 0.38);
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f * randRange(0.97, 1.02), cursor);
        osc.frequency.exponentialRampToValueAtTime(f * randRange(0.94, 0.99), cursor + dur);

        // Gentle flute-like vibrato
        const vib = ctx.createOscillator();
        vib.type = "sine";
        vib.frequency.value = 5.4;
        const vibG = ctx.createGain();
        vibG.gain.value = 14;
        vib.connect(vibG);
        vibG.connect(osc.frequency);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, cursor);
        env.gain.linearRampToValueAtTime(0.022, cursor + 0.045);
        env.gain.exponentialRampToValueAtTime(0.0001, cursor + dur);

        osc.connect(env);
        env.connect(softLP);
        osc.start(cursor);
        vib.start(cursor);
        osc.stop(cursor + dur + 0.03);
        vib.stop(cursor + dur + 0.03);

        cursor += dur + randRange(0.04, 0.11);
      }
    }

    // Distant Wren / Robin: delicate quiet high-register trill (3.1-4.4 kHz)
    _playWrenTrill(pan) {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + 0.02;
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.birdsongGain);

      const notes = 5 + Math.floor(Math.random() * 4);
      const baseFreq = randRange(3250, 3950);
      let cursor = t0;

      for (let i = 0; i < notes; i++) {
        const dur = randRange(0.055, 0.085);
        const f0 = clamp(baseFreq + (i % 2 === 0 ? 180 : -140) - i * 45, 3100, 4400);
        const f1 = clamp(f0 * randRange(0.92, 1.07), 3100, 4400);

        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f0, cursor);
        osc.frequency.exponentialRampToValueAtTime(f1, cursor + dur);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, cursor);
        env.gain.linearRampToValueAtTime(0.011, cursor + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, cursor + dur);

        osc.connect(env);
        env.connect(panner);
        osc.start(cursor);
        osc.stop(cursor + dur + 0.02);

        cursor += dur + randRange(0.02, 0.045);
      }
    }

    // Distant Soft Tawny Owl ("too-wit / too-woooo") in Dusk mood
    _triggerTawnyOwl() {
      if (!this._canPlay()) return;
      const ctx = this.ctx;
      const t0 = ctx.currentTime + 0.05;
      const pan = Math.random() < 0.5 ? randRange(-0.78, -0.35) : randRange(0.35, 0.78);
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.outdoorOcclusionLP);

      // Call 1: soft brief "too-wit"
      {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(615, t0);
        osc.frequency.exponentialRampToValueAtTime(575, t0 + 0.24);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.028, t0 + 0.05);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        osc.connect(env);
        env.connect(panner);
        osc.start(t0);
        osc.stop(t0 + 0.32);
      }

      // Call 2: resonant drawn-out "too-woooo" with gentle tremolo
      {
        const s = t0 + 0.85;
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(542, s);
        osc.frequency.exponentialRampToValueAtTime(492, s + 0.95);

        const vib = ctx.createOscillator();
        vib.type = "sine";
        vib.frequency.value = 4.6;
        const vibG = ctx.createGain();
        vibG.gain.value = 8.5;
        vib.connect(vibG);
        vibG.connect(osc.frequency);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, s);
        env.gain.linearRampToValueAtTime(0.036, s + 0.14);
        env.gain.exponentialRampToValueAtTime(0.0001, s + 1.02);

        osc.connect(env);
        env.connect(panner);
        osc.start(s);
        vib.start(s);
        osc.stop(s + 1.06);
        vib.stop(s + 1.06);
      }
    }

    _triggerOutdoorRainDrop() {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.white;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = randRange(1200, 3400);
      bp.Q.value = 3.2;

      const env = ctx.createGain();
      const peak = 0.022 * this.rainLevel;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

      const panner = this._createStereoPanner(randRange(-0.85, 0.85));
      src.connect(bp);
      bp.connect(env);
      env.connect(panner);
      panner.connect(this.nodes.outdoorOcclusionLP);

      src.start(now, randRange(0, 0.9), 0.035);
    }

    // Conservatory glass-roof micro-pings (1.6-4.2 kHz high-Q damped glass resonance)
    _triggerGlassRoofDrop() {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const freq = randRange(1600, 4200);
      const decay = randRange(0.018, 0.044);

      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.93, now + decay);

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = freq;
      bp.Q.value = randRange(9, 15);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(randRange(0.016, 0.034), now + 0.0025);
      env.gain.exponentialRampToValueAtTime(0.0001, now + decay);

      const panner = this._createStereoPanner(randRange(-0.75, 0.75));
      osc.connect(bp);
      bp.connect(env);
      env.connect(panner);
      panner.connect(this.nodes.glassRainBus);

      osc.start(now);
      osc.stop(now + decay + 0.015);
    }

    // =========================================================================
    // 8. ROOM-LOCAL ARCHITECTURAL PRESENCE TRANSIENTS
    // =========================================================================
    _triggerLibraryClockTick(isTick, weight) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const freq = isTick ? 2100 : 1850;
      const amp = 0.02 * clamp(weight, 0, 1);

      const src = ctx.createBufferSource();
      src.buffer = this.buffers.white;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = freq;
      bp.Q.value = 6.5;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(amp, now + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

      // Gentle wood-damped resonant body ping
      const body = ctx.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(isTick ? 620 : 560, now);
      body.frequency.exponentialRampToValueAtTime(280, now + 0.014);
      const bodyG = ctx.createGain();
      bodyG.gain.setValueAtTime(amp * 0.45, now);
      bodyG.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

      src.connect(bp);
      bp.connect(env);
      env.connect(this.nodes.ambientDuckGain);
      body.connect(bodyG);
      bodyG.connect(this.nodes.ambientDuckGain);

      src.start(now, randRange(0, 0.8), 0.024);
      body.start(now);
      body.stop(now + 0.02);
    }

    _triggerHearthCrackle(weight) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pops = Math.random() < 0.35 ? 2 : 1;

      for (let i = 0; i < pops; i++) {
        const s = now + i * randRange(0.018, 0.055);
        const src = ctx.createBufferSource();
        src.buffer = this.buffers.white;

        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = randRange(2200, 4600);
        bp.Q.value = 2.8;

        const env = ctx.createGain();
        const peak = randRange(0.01, 0.022) * clamp(weight, 0, 1);
        env.gain.setValueAtTime(0.0001, s);
        env.gain.linearRampToValueAtTime(peak, s + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0001, s + randRange(0.012, 0.026));

        const panner = this._createStereoPanner(randRange(-0.4, 0.4));
        src.connect(bp);
        bp.connect(env);
        env.connect(panner);
        panner.connect(this.nodes.ambientDuckGain);

        src.start(s, randRange(0, 0.9), 0.032);
      }
    }

    // =========================================================================
    // 9. SURFACE-AWARE FOOTSTEP FOLEY
    // =========================================================================
    triggerFootstep(pos, zoneId, isSprinting) {
      const surface = classifySurface(pos, zoneId);
      const zone = normalizeZoneId(zoneId, pos);
      this.currentZone = zone;
      this.currentSurface = surface;
      this.lastSurface = surface;
      this.footstepCount += 1;

      if (isValidPos(pos)) {
        this._lastPos = { x: pos.x, z: pos.z };
      }

      if (!this.enabled) return surface;
      if (!this.unlocked) {
        this.unlock();
      }
      if (!this._canPlay()) return surface;

      this._footSide = -this._footSide;
      const sidePitch = this._footSide > 0 ? 1.03 : 0.97;
      const pitchVar = sidePitch * randRange(0.92, 1.08);
      const intensity = isSprinting ? 1.25 : 0.85;
      const pan = this._footSide * 0.1;

      if (surface === "flagstone") {
        this._playStepFlagstone(pitchVar, intensity, pan);
      } else if (surface === "oak") {
        this._playStepOak(pitchVar, intensity, pan);
      } else if (surface === "gravel") {
        this._playStepGravel(pitchVar, intensity, pan);
      } else if (surface === "grass") {
        this._playStepGrass(pitchVar, intensity, pan);
      } else {
        this._playStepConcrete(pitchVar, intensity, pan);
      }

      return surface;
    }

    _playStepFlagstone(pitchVar, intensity, pan) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.foleyGain);

      // Short damped bandpass stone click
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.white;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1320 * pitchVar;
      bp.Q.value = 2.2;

      const clickEnv = ctx.createGain();
      clickEnv.gain.setValueAtTime(0.0001, now);
      clickEnv.gain.linearRampToValueAtTime(0.075 * intensity, now + 0.003);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

      src.connect(bp);
      bp.connect(clickEnv);
      clickEnv.connect(panner);
      src.start(now, randRange(0, 0.8), 0.045);

      // Subtle low leather heel thump
      const thump = ctx.createOscillator();
      thump.type = "sine";
      thump.frequency.setValueAtTime(98 * pitchVar, now);
      thump.frequency.exponentialRampToValueAtTime(56, now + 0.045);

      const thumpEnv = ctx.createGain();
      thumpEnv.gain.setValueAtTime(0.085 * intensity, now);
      thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);

      thump.connect(thumpEnv);
      thumpEnv.connect(panner);
      thump.start(now);
      thump.stop(now + 0.055);
    }

    _playStepOak(pitchVar, intensity, pan) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.foleyGain);

      // Warm resonant hollow timber thump (110-155 Hz)
      const thump = ctx.createOscillator();
      thump.type = "triangle";
      thump.frequency.setValueAtTime(132 * pitchVar, now);
      thump.frequency.exponentialRampToValueAtTime(76 * pitchVar, now + 0.068);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 340;

      const thumpEnv = ctx.createGain();
      thumpEnv.gain.setValueAtTime(0.0001, now);
      thumpEnv.gain.linearRampToValueAtTime(0.115 * intensity, now + 0.005);
      thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.078);

      thump.connect(lp);
      lp.connect(thumpEnv);
      thumpEnv.connect(panner);
      thump.start(now);
      thump.stop(now + 0.085);

      // Soft wooden sole tap
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.white;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 540 * pitchVar;
      bp.Q.value = 1.6;
      const tapEnv = ctx.createGain();
      tapEnv.gain.setValueAtTime(0.0001, now);
      tapEnv.gain.linearRampToValueAtTime(0.048 * intensity, now + 0.004);
      tapEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

      src.connect(bp);
      bp.connect(tapEnv);
      tapEnv.connect(panner);
      src.start(now, randRange(0, 0.8), 0.045);

      // 18% chance of an ultra-subtle Cotswold oak floorboard creak
      if (Math.random() < 0.18) {
        const creakStart = now + 0.022;
        const creak = ctx.createOscillator();
        creak.type = "sine";
        const f0 = randRange(275, 335);
        creak.frequency.setValueAtTime(f0, creakStart);
        creak.frequency.linearRampToValueAtTime(f0 * 1.14, creakStart + 0.055);
        creak.frequency.exponentialRampToValueAtTime(f0 * 0.88, creakStart + 0.13);

        const cEnv = ctx.createGain();
        cEnv.gain.setValueAtTime(0.0001, creakStart);
        cEnv.gain.linearRampToValueAtTime(0.014 * intensity, creakStart + 0.035);
        cEnv.gain.exponentialRampToValueAtTime(0.0001, creakStart + 0.135);

        creak.connect(cEnv);
        cEnv.connect(panner);
        creak.start(creakStart);
        creak.stop(creakStart + 0.145);
      }
    }

    _playStepGravel(pitchVar, intensity, pan) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.foleyGain);

      // 4-6 staggered micro-grain Cotswold limestone pebble crunches across 90 ms
      const grains = 4 + Math.floor(Math.random() * 3);
      for (let i = 0; i < grains; i++) {
        const off = (i / grains) * 0.072 + randRange(0, 0.016);
        const s = now + off;
        const dur = randRange(0.014, 0.026);

        const src = ctx.createBufferSource();
        src.buffer = this.buffers.white;

        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = randRange(1450, 3700) * pitchVar;
        bp.Q.value = randRange(1.5, 2.8);

        const env = ctx.createGain();
        const grainAmp = (0.048 - i * 0.004) * intensity * randRange(0.8, 1.15);
        env.gain.setValueAtTime(0.0001, s);
        env.gain.linearRampToValueAtTime(Math.max(0.012, grainAmp), s + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, s + dur);

        src.connect(bp);
        bp.connect(env);
        env.connect(panner);
        src.start(s, randRange(0, 0.8), dur + 0.01);
      }

      // Subtle low pebble-bed heel settle
      const settle = ctx.createOscillator();
      settle.type = "sine";
      settle.frequency.setValueAtTime(115 * pitchVar, now);
      settle.frequency.exponentialRampToValueAtTime(62, now + 0.04);
      const sEnv = ctx.createGain();
      sEnv.gain.setValueAtTime(0.045 * intensity, now);
      sEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      settle.connect(sEnv);
      sEnv.connect(panner);
      settle.start(now);
      settle.stop(now + 0.05);
    }

    _playStepGrass(pitchVar, intensity, pan) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.foleyGain);

      // Soft hushed high-passed meadow grass brush swish (85 ms)
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.white;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 950 * pitchVar;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3400 * pitchVar;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.046 * intensity, now + 0.022);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.088);

      src.connect(hp);
      hp.connect(lp);
      lp.connect(env);
      env.connect(panner);
      src.start(now, randRange(0, 0.8), 0.1);

      // Soft damped turf pad
      const pad = ctx.createOscillator();
      pad.type = "sine";
      pad.frequency.setValueAtTime(76 * pitchVar, now);
      pad.frequency.exponentialRampToValueAtTime(48, now + 0.042);
      const padEnv = ctx.createGain();
      padEnv.gain.setValueAtTime(0.038 * intensity, now);
      padEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
      pad.connect(padEnv);
      padEnv.connect(panner);
      pad.start(now);
      pad.stop(now + 0.055);
    }

    _playStepConcrete(pitchVar, intensity, pan) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const panner = this._createStereoPanner(pan);
      panner.connect(this.nodes.foleyGain);

      // Crisp dry workshop sole tap (40 ms)
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.white;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1120 * pitchVar;
      bp.Q.value = 2.8;

      const tapEnv = ctx.createGain();
      tapEnv.gain.setValueAtTime(0.0001, now);
      tapEnv.gain.linearRampToValueAtTime(0.068 * intensity, now + 0.0025);
      tapEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

      src.connect(bp);
      bp.connect(tapEnv);
      tapEnv.connect(panner);
      src.start(now, randRange(0, 0.8), 0.04);

      const heel = ctx.createOscillator();
      heel.type = "sine";
      heel.frequency.setValueAtTime(118 * pitchVar, now);
      heel.frequency.exponentialRampToValueAtTime(70, now + 0.038);
      const heelEnv = ctx.createGain();
      heelEnv.gain.setValueAtTime(0.072 * intensity, now);
      heelEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
      heel.connect(heelEnv);
      heelEnv.connect(panner);
      heel.start(now);
      heel.stop(now + 0.048);
    }

    // =========================================================================
    // 10. TACTILE MICRO-FOLEY HELPERS
    // =========================================================================
    // Warm Westminster-inspired 2-tone Cotswold brass bell chime
    playClockChime() {
      if (!this.enabled) return false;
      if (!this.unlocked) this.unlock();
      if (!this._canPlay()) return false;

      const ctx = this.ctx;
      const now = ctx.currentTime + 0.01;
      const tones = [
        { freq: 659.25, off: 0.0, dur: 1.35, amp: 0.085 }, // E5
        { freq: 523.25, off: 0.36, dur: 1.85, amp: 0.095 }, // C5
      ];

      tones.forEach(({ freq, off, dur, amp }) => {
        const s = now + off;
        // Fundamental + warm brass bell partials (2.0x octave, 2.756x metallic overtone)
        const partials = [
          [1.0, 1.0, dur],
          [2.0, 0.28, dur * 0.65],
          [2.756, 0.11, dur * 0.42],
        ];
        partials.forEach(([mult, weight, pDur]) => {
          const osc = ctx.createOscillator();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq * mult, s);

          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, s);
          env.gain.linearRampToValueAtTime(amp * weight, s + 0.008);
          env.gain.exponentialRampToValueAtTime(0.0001, s + pDur);

          osc.connect(env);
          env.connect(this.nodes.sfxGain);
          osc.start(s);
          osc.stop(s + pDur + 0.03);
        });
      });
      return true;
    }

    // Crisp tactile archival paper rustle for field notes & editions
    playPageTurn() {
      if (!this.enabled) return false;
      if (!this.unlocked) this.unlock();
      if (!this._canPlay()) return false;

      const ctx = this.ctx;
      const now = ctx.currentTime + 0.005;

      // Two overlapping shaped paper-fiber sweeps (lift + settle)
      const sweeps = [
        { off: 0.0, dur: 0.12, f0: 1550, f1: 3450, amp: 0.075 },
        { off: 0.065, dur: 0.13, f0: 2900, f1: 1250, amp: 0.055 },
      ];

      sweeps.forEach(({ off, dur, f0, f1, amp }) => {
        const s = now + off;
        const src = ctx.createBufferSource();
        src.buffer = this.buffers.white;

        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(f0, s);
        bp.frequency.exponentialRampToValueAtTime(f1, s + dur);
        bp.Q.value = 1.4;

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, s);
        env.gain.linearRampToValueAtTime(amp, s + dur * 0.28);
        env.gain.exponentialRampToValueAtTime(0.0001, s + dur);

        src.connect(bp);
        bp.connect(env);
        env.connect(this.nodes.sfxGain);
        src.start(s, randRange(0, 0.7), dur + 0.02);
      });
      return true;
    }

    // Gentle musical harmonic breath / wind swell when switching atmosphere moods
    playMoodTransition(moodId) {
      const mood = normalizeMood(moodId || this.currentMood);
      if (moodId != null) {
        this.currentMood = mood;
        if (this._graphReady) this._applyAcousticMix(0.45);
      }

      if (!this.enabled) return false;
      if (!this.unlocked) this.unlock();
      if (!this._canPlay()) return false;

      const ctx = this.ctx;
      const now = ctx.currentTime + 0.01;

      const CHORDS = {
        morning: [293.66, 440.0, 587.33], // Warm sunlit D open fifth
        mist: [261.63, 392.0, 440.0], // Airy suspended C6/9
        dusk: [220.0, 329.63, 493.88], // Warm amber A minor-9
        rain: [246.94, 369.99, 440.0], // Cool Cotswold slate B-min7
      };
      const freqs = CHORDS[mood] || CHORDS.morning;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(1150, now);
      lp.frequency.exponentialRampToValueAtTime(520, now + 1.15);
      lp.connect(this.nodes.sfxGain);

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(f, now);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.028 / (idx === 0 ? 1.0 : 1.15), now + 0.22);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 1.18);

        osc.connect(env);
        env.connect(lp);
        osc.start(now);
        osc.stop(now + 1.24);
      });

      // Soft airy wind-swell breath accompanying the chord
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.pink;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(320, now);
      bp.frequency.exponentialRampToValueAtTime(mood === "rain" ? 950 : 620, now + 0.45);
      bp.frequency.exponentialRampToValueAtTime(280, now + 1.05);
      bp.Q.value = 1.1;

      const wEnv = ctx.createGain();
      wEnv.gain.setValueAtTime(0.0001, now);
      wEnv.gain.linearRampToValueAtTime(0.065, now + 0.32);
      wEnv.gain.exponentialRampToValueAtTime(0.0001, now + 1.08);

      src.connect(bp);
      bp.connect(wEnv);
      wEnv.connect(this.nodes.sfxGain);
      src.start(now, randRange(0, 2.0), 1.12);
      return true;
    }

    dispose() {
      if (this.nodes && Array.isArray(this.nodes.sources)) {
        this.nodes.sources.forEach((node) => {
          try {
            node.stop();
          } catch (_) {}
        });
      }
      if (this.ctx && typeof this.ctx.close === "function") {
        try {
          this.ctx.close();
        } catch (_) {}
      }
      this.ctx = null;
      this.unlocked = false;
      this._graphReady = false;
      this.nodes = {};
    }
  }

  if (typeof window !== "undefined") {
    window.CrozierSoundscape = new CrozierSoundscapeEngine();
  }
})();
