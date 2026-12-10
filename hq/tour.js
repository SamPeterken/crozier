// Crozier · Cotswold Barn HQ
// Personal Helper-Guided 6-Stop Facility Tour & Front-Door Welcome Card
(function () {
  const _curScript = document.currentScript;
  const SCRIPT_BASE = (() => {
    if (window.CROZIER_BASE_URL) return String(window.CROZIER_BASE_URL);
    if (_curScript && _curScript.src) {
      try {
        return new URL("./", _curScript.src).href;
      } catch (_) {}
    }
    try {
      return new URL("./", window.location.href).href;
    } catch (_) {}
    return "./";
  })();

  function resolveAssetUrl(relPath) {
    const raw = String(relPath || "").trim();
    if (!raw) return "";
    if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
    const clean = raw.replace(/^\/+/, "");
    try {
      return new URL(clean, SCRIPT_BASE).href;
    } catch (_) {
      return clean;
    }
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function shortestAngle(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function computeLookAngles(fromPos, targetPos) {
    const dx = targetPos.x - fromPos.x;
    const dy = (targetPos.y || 1.45) - (fromPos.y || 1.66);
    const dz = targetPos.z - fromPos.z;
    const horiz = Math.hypot(dx, dz) || 0.0001;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = clamp(Math.atan2(dy, horiz), -1.15, 1.15);
    return { yaw, pitch };
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function buildPolyline(points) {
    const pts = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      if (pts.length > 0 && Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) < 0.02) {
        continue;
      }
      pts.push({ x: p.x, z: p.z });
    }
    if (pts.length === 0) {
      return { pts: [{ x: 0, z: 0 }], cum: [0], totalLen: 0 };
    }
    const cum = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      cum.push(total);
    }
    return { pts, cum, totalLen: total };
  }

  function samplePolyline(poly, dist) {
    const { pts, cum, totalLen } = poly;
    if (pts.length <= 1 || totalLen <= 1e-4) {
      return { x: pts[0].x, z: pts[0].z, dirX: 0, dirZ: -1 };
    }
    const d = clamp(dist, 0, totalLen);
    for (let i = 1; i < pts.length; i++) {
      if (d <= cum[i] || i === pts.length - 1) {
        const segLen = Math.max(1e-5, cum[i] - cum[i - 1]);
        const t = clamp((d - cum[i - 1]) / segLen, 0, 1);
        const a = pts[i - 1];
        const b = pts[i];
        return {
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          dirX: (b.x - a.x) / segLen,
          dirZ: (b.z - a.z) / segLen,
        };
      }
    }
    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    const segLen = Math.max(1e-5, Math.hypot(last.x - prev.x, last.z - prev.z));
    return {
      x: last.x,
      z: last.z,
      dirX: (last.x - prev.x) / segLen,
      dirZ: (last.z - prev.z) / segLen,
    };
  }

  function pathLength(points) {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    }
    return total;
  }

  // =========================================================================
  // 6 CHOREOGRAPHED STOPS (verified clear of all furniture colliders)
  // =========================================================================
  const STOPS = [
    {
      id: "gallery",
      title: "The Botanical Gallery",
      shortLabel: "Gallery",
      landmarkId: "gallery",
      helperPos: { x: 0.45, z: -1.2 },
      camPos: { x: 0.2, y: 1.66, z: 2.6 },
      lookAt: { x: 0.38, y: 1.46, z: -1.6 },
      exhibitPos: { x: -1.8, z: -2.4 },
      audio: "assets/audio/tour/tour_01_gallery.mp3",
      fallbackDuration: 18,
      fallbackCaption:
        "Welcome to Crozier HQ in St Briavels, Gloucestershire. This restored Cotswold barn is home to Crozier — a quiet autonomous robot built to trim invasive bracken while sparing native wildflowers.",
    },
    {
      id: "studio",
      title: "Foundry Studio & Agent Workroom",
      shortLabel: "Foundry Studio",
      landmarkId: "studio",
      helperPos: { x: 7.4, z: -1.6 },
      camPos: { x: 5.3, y: 1.66, z: -1.2 },
      lookAt: { x: 7.65, y: 1.38, z: -1.68 },
      exhibitPos: { x: 8.6, z: -2.9 },
      audio: "assets/audio/tour/tour_02_studio.mp3",
      fallbackDuration: 19,
      fallbackCaption:
        "Through the archway lies the Foundry Studio. Here our engineering leads work across mechanical design, computer vision, hardware, and field ecology — turning Gloucestershire field trials into weekly hardware and policy upgrades.",
    },
    {
      id: "fab",
      title: "The Fabrication Bay & Celery Rig",
      shortLabel: "Fabrication",
      landmarkId: "fabrication",
      helperPos: { x: 15.2, z: -1.8 },
      camPos: { x: 13.6, y: 1.66, z: -0.7 },
      lookAt: { x: 15.35, y: 1.34, z: -2.05 },
      exhibitPos: { x: 15.6, z: -3.2 },
      audio: "assets/audio/tour/tour_03_fab.mp3",
      fallbackDuration: 20,
      fallbackCaption:
        "Step into the Fabrication Bay. On the oak bench sits our robotic arm and the Celery Trial Rig — where we prove every stem cut indoors on crisp celery stalks before taking the cutter back out to the hillside.",
    },
    {
      id: "garden",
      title: "Glass Conservatory & Wye Valley Meadow",
      shortLabel: "Meadow Garden",
      landmarkId: "garden",
      helperPos: { x: 9.8, z: 12.2 },
      camPos: { x: 8.8, y: 1.66, z: 10.6 },
      lookAt: { x: 10.4, y: 1.28, z: 13.5 },
      exhibitPos: { x: 12.6, z: 15.6 },
      audio: "assets/audio/tour/tour_04_garden.mp3",
      fallbackDuration: 21,
      fallbackCaption:
        "Out through the Glass Conservatory we step onto the sunny terrace overlooking the Wye Valley meadow. Out here, autonomous Crozier rovers trim young bracken fronds in late spring and midsummer so bluebells and dog-violets can return.",
    },
    {
      id: "library",
      title: "The Crozier Library",
      shortLabel: "Library",
      landmarkId: "library",
      helperPos: { x: -6.8, z: -4.4 },
      camPos: { x: -5.2, y: 1.66, z: -3.6 },
      lookAt: { x: -7.1, y: 1.36, z: -4.55 },
      exhibitPos: { x: -8.3, z: -4.8 },
      audio: "assets/audio/tour/tour_05_library.mp3",
      fallbackDuration: 18,
      fallbackCaption:
        "Back beneath the north skylight is the Crozier Library. Our illustrated engineering broadsheets, field logs, and build guides rest on this oak Reading Table — click any volume later to read it right inside the barn.",
    },
    {
      id: "snug",
      title: "The Walnut Screening Snug",
      shortLabel: "Screening Snug",
      landmarkId: "snug",
      helperPos: { x: -10.45, z: 2.95 },
      camPos: { x: -7.54, y: 1.19, z: 4.4 },
      seatId: "snug-sofa-center",
      lookAt: { x: -11.1, y: 1.42, z: 4.05 },
      exhibitPos: { x: -11.6, z: 4.4 },
      audio: "assets/audio/tour/tour_06_snug.mp3",
      fallbackDuration: 19,
      fallbackCaption:
        "Finally, take a seat on the velvet Chesterfield in the Walnut Screening Snug. Watch field trial reels on the Barn TV or listen to spoken briefings on the Walnut Wireless. Stay seated as long as you like, or stand up to explore freely.",
    },
  ];

  const LONG_HOP_METERS = 18.0;
  const DEFAULT_WALK_SPEED = 2.55;
  const BRISK_WALK_SPEED = 3.2;

  function createTourController(host) {
    const stops = STOPS.map((s) => Object.assign({}, s));
    let scriptsLoaded = false;

    const state = {
      active: false,
      welcomeOpen: false,
      stopIndex: 0,
      phase: "idle", // "idle" | "fade_out" | "walking" | "settling" | "speaking" | "completed"
      paused: false,
      muted: false,
      autoplayBlocked: false,
      audioFallback: false,
      audioPlaying: false,
      progress: 0,
      fallbackElapsed: 0,
      advanceTimer: 0,
      walkElapsed: 0,
      walkSpeed: DEFAULT_WALK_SPEED,
      camPoly: null,
      camDist: 0,
      helperTotalDist: 0,
      helperArrived: false,
      settleElapsed: 0,
      settleDuration: 0.75,
      settleStart: null,
      fadeElapsed: 0,
      fadeCallback: null,
      pendingStopIndex: 0,
      seatTriggered: false,
    };

    // Dedicated tour narration audio element
    const audioEl = document.createElement("audio");
    audioEl.id = "crozier-tour-audio";
    audioEl.preload = "auto";
    audioEl.style.display = "none";
    document.body.appendChild(audioEl);

    // Subtle dissolve veil + Welcome Card + Bottom Tour Bar
    let elVeil = null;
    let elWelcome = null;
    let elBar = null;
    let elBarProgressFill = null;
    let elBarCaption = null;
    let elBarTitle = null;
    let elBarCount = null;
    let elBarStatus = null;
    let elBarPips = null;
    let elBtnPrev = null;
    let elBtnPause = null;
    let elBtnNext = null;
    let elBtnMute = null;
    let elBtnAudioUnlock = null;
    let elBarTransport = null;
    let elBarComplete = null;

    function ensureDom() {
      if (!elVeil) {
        elVeil = document.createElement("div");
        elVeil.id = "tour-fade-veil";
        elVeil.className = "tour-fade-veil";
        elVeil.setAttribute("aria-hidden", "true");
        document.body.appendChild(elVeil);
      }

      if (!elWelcome) {
        elWelcome = document.createElement("div");
        elWelcome.id = "tour-welcome-overlay";
        elWelcome.className = "tour-welcome-overlay";
        elWelcome.hidden = true;
        elWelcome.setAttribute("role", "dialog");
        elWelcome.setAttribute("aria-modal", "true");
        elWelcome.setAttribute("aria-labelledby", "tour-welcome-heading");
        elWelcome.innerHTML = `
          <div class="tour-welcome-backdrop" data-tour-explore></div>
          <section class="tour-welcome-card">
            <button type="button" class="tour-welcome-close" data-tour-explore aria-label="Close welcome card">×</button>
            <div class="tour-welcome-eyebrow">St Briavels, Gloucestershire</div>
            <h1 id="tour-welcome-heading" class="tour-welcome-title">Welcome to Crozier HQ</h1>
            <p class="tour-welcome-intro">
              Step inside our restored Cotswold barn to explore <strong>Crozier</strong> — an autonomous robot designed to cut invasive bracken while sparing native wildflowers.
            </p>
            <div class="tour-welcome-actions">
              <button type="button" id="tour-welcome-start" class="tour-cta-primary">
                <span class="tour-cta-main">Take the Guided Tour</span>
                <span class="tour-cta-sub">Personal Helper walks you through all 6 spaces · ~2 min audio</span>
              </button>
              <button type="button" id="tour-welcome-explore" class="tour-cta-secondary" data-tour-explore>
                <span class="tour-cta-main">Explore Freely</span>
                <span class="tour-cta-sub">Walk around with WASD, mouse, or Xbox controller</span>
              </button>
            </div>
            <div class="tour-welcome-foot">
              <span>Press <kbd>1</kbd>–<kbd>7</kbd> to glide between rooms</span>
              <span aria-hidden="true">·</span>
              <span>Click books, TV, or plinths to inspect</span>
            </div>
          </section>
        `;
        document.body.appendChild(elWelcome);

        const startBtn = elWelcome.querySelector("#tour-welcome-start");
        if (startBtn) {
          startBtn.addEventListener("click", () => {
            closeWelcome();
            startTour(0);
          });
        }
        elWelcome.querySelectorAll("[data-tour-explore]").forEach((el) => {
          el.addEventListener("click", () => {
            closeWelcome();
          });
        });
      }

      if (!elBar) {
        elBar = document.createElement("aside");
        elBar.id = "tour-hud-bar";
        elBar.className = "tour-hud-bar";
        elBar.hidden = true;
        elBar.setAttribute("role", "region");
        elBar.setAttribute("aria-label", "Guided Facility Tour");
        elBar.innerHTML = `
          <div class="tour-bar-top">
            <div class="tour-bar-meta">
              <span id="tour-bar-count" class="tour-bar-count">Stop 1 of 6</span>
              <span id="tour-bar-title" class="tour-bar-title">The Botanical Gallery</span>
              <span id="tour-bar-status" class="tour-bar-status">Walking</span>
            </div>
            <div id="tour-bar-pips" class="tour-bar-pips" role="tablist" aria-label="Tour stops"></div>
            <div id="tour-bar-transport" class="tour-bar-controls">
              <button type="button" id="tour-btn-unlock" class="tour-ctrl-btn is-brass" hidden>Play Audio</button>
              <button type="button" id="tour-btn-prev" class="tour-ctrl-btn" title="Previous stop (Left Arrow / LB)">Prev</button>
              <button type="button" id="tour-btn-pause" class="tour-ctrl-btn is-primary" title="Pause or resume (Space / A)">Pause</button>
              <button type="button" id="tour-btn-next" class="tour-ctrl-btn" title="Next stop (Right Arrow / RB)">Next</button>
              <button type="button" id="tour-btn-mute" class="tour-ctrl-btn" title="Mute narration">Mute</button>
              <button type="button" id="tour-btn-exit" class="tour-ctrl-btn is-exit" title="Exit tour (Esc / B)">Exit Tour</button>
            </div>
          </div>
          <p id="tour-bar-caption" class="tour-bar-caption"></p>
          <div id="tour-bar-complete" class="tour-bar-complete" hidden>
            <button type="button" id="tour-done-explore" class="tour-done-btn is-brass">Explore Freely</button>
            <button type="button" id="tour-done-seated" class="tour-done-btn">Stay Seated</button>
            <button type="button" id="tour-done-replay" class="tour-done-btn">Replay Tour</button>
          </div>
          <div class="tour-bar-progress" aria-hidden="true">
            <div id="tour-bar-progress-fill" class="tour-bar-progress-fill"></div>
          </div>
        `;
        document.body.appendChild(elBar);

        elBarCount = elBar.querySelector("#tour-bar-count");
        elBarTitle = elBar.querySelector("#tour-bar-title");
        elBarStatus = elBar.querySelector("#tour-bar-status");
        elBarPips = elBar.querySelector("#tour-bar-pips");
        elBarCaption = elBar.querySelector("#tour-bar-caption");
        elBarProgressFill = elBar.querySelector("#tour-bar-progress-fill");
        elBarTransport = elBar.querySelector("#tour-bar-transport");
        elBarComplete = elBar.querySelector("#tour-bar-complete");
        elBtnPrev = elBar.querySelector("#tour-btn-prev");
        elBtnPause = elBar.querySelector("#tour-btn-pause");
        elBtnNext = elBar.querySelector("#tour-btn-next");
        elBtnMute = elBar.querySelector("#tour-btn-mute");
        elBtnAudioUnlock = elBar.querySelector("#tour-btn-unlock");

        elBarPips.innerHTML = stops
          .map(
            (s, idx) =>
              `<button type="button" class="tour-pip" data-tour-pip="${idx}" title="${idx + 1}. ${escapeHtml(s.title)}" aria-label="Jump to stop ${idx + 1}: ${escapeHtml(s.title)}"></button>`
          )
          .join("");
        elBarPips.querySelectorAll("[data-tour-pip]").forEach((pip) => {
          pip.addEventListener("click", () => {
            const idx = Number(pip.getAttribute("data-tour-pip"));
            if (!Number.isNaN(idx)) goToStop(idx);
          });
        });

        elBtnPrev.addEventListener("click", () => prevStop());
        elBtnPause.addEventListener("click", () => togglePause());
        elBtnNext.addEventListener("click", () => nextStop());
        elBtnMute.addEventListener("click", () => toggleMute());
        elBtnAudioUnlock.addEventListener("click", () => retryPlayCurrentAudio());
        elBar.querySelector("#tour-btn-exit").addEventListener("click", () => stopTour({ standUp: false }));

        elBar.querySelector("#tour-done-explore").addEventListener("click", () => {
          stopTour({ standUp: true });
        });
        elBar.querySelector("#tour-done-seated").addEventListener("click", () => {
          stopTour({ standUp: false });
        });
        elBar.querySelector("#tour-done-replay").addEventListener("click", () => {
          startTour(0);
        });
      }
    }

    function pauseConflictingAudio() {
      // Automatically pause Walnut Wireless Radio & vinyl synth so narration is crystal clear
      if (window.CrozierRadio && typeof window.CrozierRadio.pause === "function") {
        try {
          window.CrozierRadio.pause();
        } catch (_) {}
      }
      if (window.CrozierAudio && typeof window.CrozierAudio.getState === "function") {
        try {
          const st = window.CrozierAudio.getState();
          if (st && st.playing && !st.isRemote && typeof window.CrozierAudio.togglePlay === "function") {
            window.CrozierAudio.togglePlay();
          }
        } catch (_) {}
      }
    }

    async function loadTourScripts() {
      if (scriptsLoaded) return;
      scriptsLoaded = true;
      try {
        const url = resolveAssetUrl("assets/audio/tour/tour_scripts.json");
        const res = await fetch(url, { cache: "no-cache" });
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data)
          ? data
          : data && Array.isArray(data.stops)
          ? data.stops
          : null;
        if (list) {
          list.forEach((item, idx) => {
            if (!item || typeof item !== "object") return;
            const target =
              (item.id && stops.find((s) => s.id === item.id)) || stops[idx];
            if (!target) return;
            const caption = item.caption || item.text || item.script || item.narration;
            if (typeof caption === "string" && caption.trim()) {
              target.caption = caption.trim();
            }
            if (typeof item.title === "string" && item.title.trim()) {
              target.title = item.title.trim();
            }
            const audioFile = item.audio || item.file || item.url;
            if (typeof audioFile === "string" && audioFile.trim()) {
              target.audio = audioFile.includes("/")
                ? audioFile.replace(/^\/+/, "")
                : `assets/audio/tour/${audioFile}`;
            }
            if (typeof item.duration === "number" && item.duration > 2) {
              target.fallbackDuration = item.duration;
            }
          });
        } else if (data && typeof data === "object") {
          stops.forEach((s) => {
            const entry = data[s.id];
            if (!entry) return;
            if (typeof entry === "string" && entry.trim()) {
              s.caption = entry.trim();
            } else if (typeof entry === "object") {
              const caption = entry.caption || entry.text || entry.script || entry.narration;
              if (typeof caption === "string" && caption.trim()) s.caption = caption.trim();
              if (typeof entry.title === "string" && entry.title.trim()) s.title = entry.title.trim();
              if (typeof entry.audio === "string" && entry.audio.trim()) s.audio = entry.audio;
              if (typeof entry.duration === "number" && entry.duration > 2) {
                s.fallbackDuration = entry.duration;
              }
            }
          });
        }
        if (state.active) syncBarUi();
      } catch (_) {
        // Built-in fallback captions remain active cleanly
      }
    }

    function getStop(idx = state.stopIndex) {
      return stops[clamp(idx, 0, stops.length - 1)] || stops[0];
    }

    function getStopCaption(stop) {
      return (stop && (stop.caption || stop.fallbackCaption)) || "";
    }

    function getNpcs() {
      const w = host && typeof host.getWorld === "function" ? host.getWorld() : null;
      return w && w.npcs ? w.npcs : null;
    }

    function getGroundY(x, z) {
      const w = host && typeof host.getWorld === "function" ? host.getWorld() : null;
      return w && typeof w.getGroundY === "function" ? w.getGroundY(x, z) : 0;
    }

    function emitStateChange() {
      if (host && typeof host.onStateChange === "function") {
        try {
          host.onStateChange(getState());
        } catch (_) {}
      }
    }

    function syncBarUi() {
      if (!elBar) return;
      const stop = getStop();
      elBar.hidden = !state.active;
      document.body.classList.toggle("tour-active", state.active);
      if (!state.active) return;

      elBarCount.textContent = `Stop ${state.stopIndex + 1} of ${stops.length}`;
      elBarTitle.textContent = stop.title;

      let statusText = "Guiding";
      if (state.phase === "completed") statusText = "Tour Complete";
      else if (state.paused) statusText = "Paused";
      else if (state.phase === "walking" || state.phase === "fade_out") statusText = "Walking to Stop…";
      else if (state.phase === "settling") statusText = "Arriving…";
      else if (state.phase === "speaking") statusText = state.muted ? "Captions (Muted)" : "Speaking";
      elBarStatus.textContent = statusText;
      elBarStatus.classList.toggle("is-speaking", state.phase === "speaking" && !state.paused);

      elBarCaption.textContent =
        state.phase === "walking" || state.phase === "fade_out"
          ? `Following your Personal Helper to ${stop.title}…`
          : getStopCaption(stop);

      if (elBarPips) {
        elBarPips.querySelectorAll("[data-tour-pip]").forEach((pip, idx) => {
          pip.classList.toggle("is-active", idx === state.stopIndex);
          pip.classList.toggle("is-done", idx < state.stopIndex || state.phase === "completed");
          pip.setAttribute("aria-selected", String(idx === state.stopIndex));
        });
      }

      const isDone = state.phase === "completed";
      if (elBarTransport) elBarTransport.hidden = isDone;
      if (elBarComplete) elBarComplete.hidden = !isDone;

      if (elBtnPrev) elBtnPrev.disabled = state.stopIndex <= 0;
      if (elBtnNext) elBtnNext.disabled = state.stopIndex >= stops.length - 1;
      if (elBtnPause) elBtnPause.textContent = state.paused ? "Resume" : "Pause";
      if (elBtnMute) elBtnMute.textContent = state.muted ? "Unmute" : "Mute";
      if (elBtnAudioUnlock) {
        elBtnAudioUnlock.hidden = !(state.autoplayBlocked && state.phase === "speaking" && !state.paused);
      }

      if (elBarProgressFill) {
        elBarProgressFill.style.width = `${Math.round(clamp(state.progress, 0, 1) * 100)}%`;
      }
    }

    // Audio event listeners
    audioEl.addEventListener("playing", () => {
      state.audioPlaying = true;
      state.audioFallback = false;
      state.autoplayBlocked = false;
      syncBarUi();
    });

    audioEl.addEventListener("timeupdate", () => {
      if (state.phase === "speaking" && !state.audioFallback && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        state.progress = clamp(audioEl.currentTime / audioEl.duration, 0, 1);
        if (elBarProgressFill) {
          elBarProgressFill.style.width = `${Math.round(state.progress * 100)}%`;
        }
      }
    });

    audioEl.addEventListener("ended", () => {
      state.audioPlaying = false;
      if (state.active && state.phase === "speaking" && !state.audioFallback) {
        state.progress = 1;
        onStopNarrationComplete();
      }
    });

    audioEl.addEventListener("error", () => {
      state.audioPlaying = false;
      if (state.active && state.phase === "speaking") {
        // Missing MP3 or network error -> fall back cleanly to timed caption reading
        state.audioFallback = true;
        state.autoplayBlocked = false;
        syncBarUi();
      }
    });

    function stopAudio() {
      try {
        audioEl.pause();
        audioEl.currentTime = 0;
      } catch (_) {}
      state.audioPlaying = false;
      state.autoplayBlocked = false;
    }

    function retryPlayCurrentAudio() {
      if (!state.active || state.phase !== "speaking") return;
      pauseConflictingAudio();
      state.autoplayBlocked = false;
      state.audioFallback = false;
      audioEl.muted = state.muted;
      const p = audioEl.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {
          state.audioFallback = true;
          syncBarUi();
        });
      }
      syncBarUi();
    }

    function startStopNarration(stop) {
      state.phase = "speaking";
      state.progress = 0;
      state.fallbackElapsed = 0;
      state.advanceTimer = 0;
      state.audioFallback = false;
      state.autoplayBlocked = false;

      pauseConflictingAudio();

      const npcs = getNpcs();
      if (npcs && typeof npcs.setHelperTourMode === "function") {
        npcs.setHelperTourMode(true, {
          speaking: true,
          facePos: stop.camPos,
          exhibitPos: stop.exhibitPos,
          pill: {
            title: "Personal Helper",
            status: `${state.stopIndex + 1}/${stops.length} · ${stop.shortLabel}`,
            dot: "#C96442",
          },
        });
      }

      if (host && typeof host.highlightLandmark === "function") {
        host.highlightLandmark(stop.landmarkId);
      }

      // Stop 6: gently sit down on the Chesterfield sofa facing Helper & Barn TV
      if (stop.seatId && !state.seatTriggered && host && typeof host.sitOnSeat === "function") {
        state.seatTriggered = true;
        host.sitOnSeat(stop.seatId, { duration: 0.78 });
      }

      const audioUrl = resolveAssetUrl(stop.audio);
      if (audioUrl) {
        try {
          audioEl.src = audioUrl;
          audioEl.muted = state.muted;
          audioEl.load();
          const p = audioEl.play();
          if (p && typeof p.catch === "function") {
            p.catch((err) => {
              if (!state.active || state.phase !== "speaking") return;
              if (err && err.name === "NotAllowedError") {
                state.autoplayBlocked = true;
                state.audioFallback = true;
              } else {
                state.audioFallback = true;
              }
              syncBarUi();
            });
          }
        } catch (_) {
          state.audioFallback = true;
        }
      } else {
        state.audioFallback = true;
      }

      syncBarUi();
      emitStateChange();
    }

    function onStopNarrationComplete() {
      const npcs = getNpcs();
      if (state.stopIndex >= stops.length - 1) {
        state.phase = "completed";
        state.progress = 1;
        if (npcs && typeof npcs.setHelperTourMode === "function") {
          npcs.setHelperTourMode(true, {
            speaking: false,
            facePos: getStop().camPos,
            pill: {
              title: "Personal Helper",
              status: "Tour Complete",
              dot: "#7FA650",
            },
          });
        }
        syncBarUi();
        emitStateChange();
        return;
      }

      // Brief natural 0.85s breath before heading to the next room
      state.advanceTimer = 0.85;
      if (npcs && typeof npcs.setHelperSpeaking === "function") {
        npcs.setHelperSpeaking(false);
      }
    }

    function beginArrivalSettle(stop) {
      const player = host && typeof host.getPlayer === "function" ? host.getPlayer() : null;
      if (stop.seatId && host && typeof host.sitOnSeat === "function") {
        state.seatTriggered = true;
        host.sitOnSeat(stop.seatId, { duration: 0.78 });
        startStopNarration(stop);
        return;
      }
      state.phase = "settling";
      state.settleElapsed = 0;
      state.settleDuration = 0.7;
      state.settleStart = player
        ? {
            x: player.pos.x,
            y: player.pos.y,
            z: player.pos.z,
            yaw: player.yaw,
            pitch: player.pitch,
          }
        : {
            x: stop.camPos.x,
            y: stop.camPos.y,
            z: stop.camPos.z,
            yaw: 0,
            pitch: 0,
          };
      syncBarUi();
    }

    function startWalkLegToStop(stop, { instantStart = false } = {}) {
      const npcs = getNpcs();
      const player = host && typeof host.getPlayer === "function" ? host.getPlayer() : null;
      const hPos =
        npcs && typeof npcs.getHelperPosition === "function"
          ? npcs.getHelperPosition()
          : { x: 0.65, z: -1.6 };
      const cPos = player ? { x: player.pos.x, z: player.pos.z } : { x: 0.15, z: 5.2 };

      const helperWaypoints =
        npcs && typeof npcs.computeRoomPath === "function"
          ? npcs.computeRoomPath(hPos.x, hPos.z, stop.helperPos.x, stop.helperPos.z)
          : [{ x: stop.helperPos.x, z: stop.helperPos.z }];
      const fullHelperPts = [{ x: hPos.x, z: hPos.z }, ...helperWaypoints];
      const totalHelperLen = pathLength(fullHelperPts);

      // Stop 0 instant start (or instant jump option): place Helper right in front & glide smoothly
      if (instantStart) {
        if (npcs && typeof npcs.guideHelperTo === "function") {
          npcs.guideHelperTo(stop.helperPos.x, stop.helperPos.z, {
            instant: true,
            facePos: stop.camPos,
            exhibitPos: stop.exhibitPos,
            pill: {
              title: "Personal Helper",
              status: `${state.stopIndex + 1}/${stops.length} · ${stop.shortLabel}`,
              dot: "#D9AE35",
            },
          });
        }
        if (stop.seatId && host && typeof host.sitOnSeat === "function") {
          host.setCameraPose(stop.camPos.x, 1.66, stop.camPos.z, Math.PI / 2, -0.02);
          state.seatTriggered = true;
          host.sitOnSeat(stop.seatId, { duration: 0.65 });
          startStopNarration(stop);
          return;
        }
        // If visitor is already in the same room (e.g. starting at Gallery), smoothly glide to framing pos
        const distCam = Math.hypot(cPos.x - stop.camPos.x, cPos.z - stop.camPos.z);
        if (distCam > 6.5 && host && typeof host.setCameraPose === "function") {
          const ang = computeLookAngles(stop.camPos, stop.lookAt);
          host.setCameraPose(stop.camPos.x, stop.camPos.y, stop.camPos.z, ang.yaw, ang.pitch);
          startStopNarration(stop);
        } else {
          beginArrivalSettle(stop);
        }
        return;
      }

      // Long cross-barn hop (> 18m, e.g. Garden -> Library): crisp 0.4s cinematic fade-dissolve
      // to an approach point just inside the destination doorway, then a lively short walk in!
      if (totalHelperLen > LONG_HOP_METERS && elVeil) {
        state.phase = "fade_out";
        state.fadeElapsed = 0;
        elVeil.classList.add("is-visible");
        state.fadeCallback = () => {
          const approachPoly = buildPolyline(fullHelperPts);
          const helperApproachDist = Math.max(0, approachPoly.totalLen - 2.6);
          const helperApproach = samplePolyline(approachPoly, helperApproachDist);
          const camApproachDist = Math.max(0, approachPoly.totalLen - 4.7);
          const camApproach = samplePolyline(approachPoly, camApproachDist);

          if (npcs && typeof npcs.guideHelperTo === "function") {
            npcs.guideHelperTo(helperApproach.x, helperApproach.z, {
              instant: true,
              facePos: stop.helperPos,
            });
          }
          if (host && typeof host.setCameraPose === "function") {
            const gY = getGroundY(camApproach.x, camApproach.z);
            const look = computeLookAngles(
              { x: camApproach.x, y: gY + 1.66, z: camApproach.z },
              { x: helperApproach.x, y: gY + 1.48, z: helperApproach.z }
            );
            host.setCameraPose(camApproach.x, gY + 1.66, camApproach.z, look.yaw, look.pitch);
          }

          elVeil.classList.remove("is-visible");
          launchContinuousWalk(stop);
        };
        syncBarUi();
        return;
      }

      launchContinuousWalk(stop);
    }

    function launchContinuousWalk(stop) {
      const npcs = getNpcs();
      const player = host && typeof host.getPlayer === "function" ? host.getPlayer() : null;
      const hPos =
        npcs && typeof npcs.getHelperPosition === "function"
          ? npcs.getHelperPosition()
          : { x: 0.65, z: -1.6 };
      const cPos = player ? { x: player.pos.x, z: player.pos.z } : { x: 0.15, z: 5.2 };

      const helperWps =
        npcs && typeof npcs.computeRoomPath === "function"
          ? npcs.computeRoomPath(hPos.x, hPos.z, stop.helperPos.x, stop.helperPos.z)
          : [{ x: stop.helperPos.x, z: stop.helperPos.z }];
      const hLen = pathLength([{ x: hPos.x, z: hPos.z }, ...helperWps]);

      const camWps =
        npcs && typeof npcs.computeRoomPath === "function"
          ? npcs.computeRoomPath(cPos.x, cPos.z, stop.camPos.x, stop.camPos.z)
          : [{ x: stop.camPos.x, z: stop.camPos.z }];
      const camPoly = buildPolyline([{ x: cPos.x, z: cPos.z }, ...camWps]);

      const speed = hLen > 12.0 ? BRISK_WALK_SPEED : DEFAULT_WALK_SPEED;
      state.phase = "walking";
      state.walkElapsed = 0;
      state.walkSpeed = speed;
      state.camPoly = camPoly;
      state.camDist = 0;
      state.helperTotalDist = Math.max(0.01, hLen);
      state.helperArrived = false;

      if (npcs && typeof npcs.setHelperTourMode === "function") {
        npcs.setHelperTourMode(true, {
          speaking: false,
          speed,
          facePos: stop.camPos,
          exhibitPos: stop.exhibitPos,
          pill: {
            title: "Personal Helper",
            status: `Heading to ${stop.shortLabel}…`,
            dot: "#D9AE35",
          },
        });
      }

      if (npcs && typeof npcs.guideHelperTo === "function") {
        npcs.guideHelperTo(stop.helperPos.x, stop.helperPos.z, {
          speed,
          facePos: stop.camPos,
          exhibitPos: stop.exhibitPos,
          pill: {
            title: "Personal Helper",
            status: `Heading to ${stop.shortLabel}…`,
            dot: "#D9AE35",
          },
          onArrive: () => {
            if (!state.active || state.phase !== "walking") return;
            state.helperArrived = true;
          },
        });
      } else {
        state.helperArrived = true;
      }

      syncBarUi();
      emitStateChange();
    }

    function goToStop(index, opts = {}) {
      ensureDom();
      const idx = clamp(Number(index) || 0, 0, stops.length - 1);
      const stop = stops[idx];
      stopAudio();
      state.stopIndex = idx;
      state.paused = false;
      state.advanceTimer = 0;
      state.seatTriggered = false;
      state.progress = 0;

      // Always stand up cleanly before moving away from a seated stop
      const player = host && typeof host.getPlayer === "function" ? host.getPlayer() : null;
      if (player && player.seatState && player.seatState.mode !== "standing" && host && typeof host.standUp === "function") {
        host.standUp({ instant: true });
      }

      const npcs = getNpcs();
      if (npcs && typeof npcs.setHelperTourMode === "function") {
        npcs.setHelperTourMode(true, {
          speaking: false,
          paused: false,
          facePos: stop.camPos,
          exhibitPos: stop.exhibitPos,
        });
      }

      startWalkLegToStop(stop, { instantStart: Boolean(opts.instant) });
      return getState();
    }

    function openWelcome() {
      ensureDom();
      if (state.active) return false;
      state.welcomeOpen = true;
      elWelcome.hidden = false;
      document.body.classList.add("tour-welcome-open");
      if (host && typeof host.closeOverlays === "function") {
        host.closeOverlays();
      }
      emitStateChange();
      return true;
    }

    function closeWelcome() {
      if (!elWelcome) return false;
      state.welcomeOpen = false;
      elWelcome.hidden = true;
      document.body.classList.remove("tour-welcome-open");
      emitStateChange();
      return true;
    }

    function startTour(startIndex = 0, opts = {}) {
      ensureDom();
      loadTourScripts();
      closeWelcome();
      if (host && typeof host.closeOverlays === "function") {
        host.closeOverlays();
      }
      pauseConflictingAudio();
      state.active = true;
      state.paused = false;
      const idx = clamp(Number(startIndex) || 0, 0, stops.length - 1);
      // At Stop 0 (Gallery), position Helper right in front cleanly on start
      const useInstant = typeof opts.instant === "boolean" ? opts.instant : idx === 0;
      goToStop(idx, { instant: useInstant });
      return getState();
    }

    function stopTour(opts = {}) {
      if (!state.active) {
        closeWelcome();
        return false;
      }
      stopAudio();
      state.active = false;
      state.phase = "idle";
      state.paused = false;
      state.advanceTimer = 0;
      state.fadeCallback = null;
      if (elVeil) elVeil.classList.remove("is-visible");
      if (elBar) elBar.hidden = true;
      document.body.classList.remove("tour-active");

      const npcs = getNpcs();
      if (npcs && typeof npcs.setHelperTourMode === "function") {
        npcs.setHelperTourMode(false);
      }

      if (opts && opts.standUp && host && typeof host.standUp === "function") {
        host.standUp();
      }

      emitStateChange();
      return true;
    }

    function nextStop() {
      if (!state.active) return false;
      if (state.stopIndex < stops.length - 1) {
        goToStop(state.stopIndex + 1);
        return true;
      }
      return false;
    }

    function prevStop() {
      if (!state.active) return false;
      if (state.stopIndex > 0) {
        goToStop(state.stopIndex - 1);
        return true;
      }
      return false;
    }

    function togglePause() {
      if (!state.active || state.phase === "completed") return false;
      state.paused = !state.paused;
      const npcs = getNpcs();
      if (state.paused) {
        try {
          if (!audioEl.paused) audioEl.pause();
        } catch (_) {}
        if (npcs && typeof npcs.setHelperTourMode === "function") {
          npcs.setHelperTourMode(true, { speaking: false, paused: true });
        }
      } else {
        pauseConflictingAudio();
        if (npcs && typeof npcs.setHelperTourMode === "function") {
          npcs.setHelperTourMode(true, {
            speaking: state.phase === "speaking",
            paused: false,
          });
        }
        if (state.phase === "speaking") {
          if (!state.audioFallback && audioEl.src) {
            const p = audioEl.play();
            if (p && typeof p.catch === "function") p.catch(() => {});
          }
        }
      }
      syncBarUi();
      emitStateChange();
      return state.paused;
    }

    function toggleMute() {
      state.muted = !state.muted;
      audioEl.muted = state.muted;
      syncBarUi();
      return state.muted;
    }

    function update(dt, elapsed) {
      if (!state.active) return false;
      const safeDt = Math.min(dt || 0.016, 0.05);
      const stop = getStop();
      const player = host && typeof host.getPlayer === "function" ? host.getPlayer() : null;
      const npcs = getNpcs();

      // Fade-dissolve transition for long hops (>18m)
      if (state.phase === "fade_out") {
        if (state.paused) return true;
        state.fadeElapsed += safeDt;
        if (state.fadeElapsed >= 0.42 && typeof state.fadeCallback === "function") {
          const cb = state.fadeCallback;
          state.fadeCallback = null;
          cb();
        }
        return true;
      }

      // Walking phase: smoothly follow Helper along wall-safe doorway polyline
      if (state.phase === "walking") {
        if (state.paused) return true;
        state.walkElapsed += safeDt;
        const poly = state.camPoly;
        const hPos =
          npcs && typeof npcs.getHelperPosition === "function"
            ? npcs.getHelperPosition()
            : stop.helperPos;

        if (poly && poly.totalLen > 0.05) {
          const hRemain = Math.hypot(stop.helperPos.x - hPos.x, stop.helperPos.z - hPos.z);
          const hFrac = state.helperArrived
            ? 1
            : clamp(1 - hRemain / Math.max(0.5, state.helperTotalDist), 0, 1);

          // Keep camera trailing naturally ~2.2-2.7m behind Helper along the exact same doorway route
          const desiredCamDist = state.helperArrived
            ? poly.totalLen
            : clamp(poly.totalLen * hFrac - 0.35, 0, poly.totalLen);
          const maxStep = state.walkSpeed * (state.helperArrived ? 1.35 : 1.12) * safeDt;
          const delta = desiredCamDist - state.camDist;
          if (delta > 0) {
            state.camDist += Math.min(delta, maxStep);
          } else if (state.helperArrived) {
            state.camDist = Math.min(poly.totalLen, state.camDist + maxStep);
          }

          const pt = samplePolyline(poly, state.camDist);
          const aheadPt = samplePolyline(poly, Math.min(poly.totalLen, state.camDist + 2.2));
          const gY = getGroundY(pt.x, pt.z);
          const bob = Math.sin(state.walkElapsed * 6.5) * 0.013;
          const camY = gY + 1.66 + bob;

          // Look warmly at Helper's shoulders/face blended subtly toward doorway direction
          const lookTarget = {
            x: hPos.x * 0.78 + aheadPt.x * 0.22,
            y: gY + 1.48,
            z: hPos.z * 0.78 + aheadPt.z * 0.22,
          };
          const targetAng = computeLookAngles({ x: pt.x, y: camY, z: pt.z }, lookTarget);
          const curYaw = player ? player.yaw : targetAng.yaw;
          const curPitch = player ? player.pitch : targetAng.pitch;
          const kRot = Math.min(1, safeDt * 4.4);
          const nextYaw = curYaw + shortestAngle(curYaw, targetAng.yaw) * kRot;
          const nextPitch = curPitch + (targetAng.pitch - curPitch) * kRot;

          if (host && typeof host.setCameraPose === "function") {
            host.setCameraPose(pt.x, camY, pt.z, nextYaw, nextPitch);
          }

          const camDone = poly.totalLen - state.camDist <= 0.14;
          if ((state.helperArrived && camDone) || state.walkElapsed > 12.0) {
            beginArrivalSettle(stop);
          }
        } else {
          if (state.helperArrived || state.walkElapsed > 6.0) {
            beginArrivalSettle(stop);
          }
        }
        return true;
      }

      // Settling phase: smooth 0.7s framing glide into exact stop camPos + lookAt
      if (state.phase === "settling") {
        if (state.paused) return true;
        state.settleElapsed += safeDt;
        const t = clamp(state.settleElapsed / Math.max(0.1, state.settleDuration), 0, 1);
        const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const s = state.settleStart;
        const targetAng = computeLookAngles(stop.camPos, stop.lookAt);
        const gY = getGroundY(stop.camPos.x, stop.camPos.z);
        const targetY = stop.seatId ? stop.camPos.y : gY + 1.66;
        const x = s.x + (stop.camPos.x - s.x) * ease;
        const y = s.y + (targetY - s.y) * ease;
        const z = s.z + (stop.camPos.z - s.z) * ease;
        const yaw = s.yaw + shortestAngle(s.yaw, targetAng.yaw) * ease;
        const pitch = s.pitch + (targetAng.pitch - s.pitch) * ease;

        if (host && typeof host.setCameraPose === "function") {
          host.setCameraPose(x, y, z, yaw, pitch);
        }
        if (t >= 1) {
          startStopNarration(stop);
        }
        return true;
      }

      // Speaking phase: keep framing gently steady (unless seated on Chesterfield, where seatState owns pose)
      if (state.phase === "speaking") {
        if (!state.paused) {
          if (state.advanceTimer > 0) {
            state.advanceTimer -= safeDt;
            if (state.advanceTimer <= 0) {
              goToStop(state.stopIndex + 1);
              return true;
            }
          } else if (state.audioFallback) {
            const dur = Math.max(6, stop.fallbackDuration || 18);
            state.fallbackElapsed += safeDt;
            state.progress = clamp(state.fallbackElapsed / dur, 0, 1);
            if (elBarProgressFill) {
              elBarProgressFill.style.width = `${Math.round(state.progress * 100)}%`;
            }
            if (state.fallbackElapsed >= dur) {
              onStopNarrationComplete();
            }
          }
        }
        return true;
      }

      return true;
    }

    function handleKeyDown(e) {
      if (state.welcomeOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeWelcome();
          return true;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          closeWelcome();
          startTour(0);
          return true;
        }
        return false;
      }

      if (!state.active) return false;
      if (e.key === "Escape") {
        e.preventDefault();
        stopTour({ standUp: false });
        return true;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (state.phase === "completed") stopTour({ standUp: true });
        else togglePause();
        return true;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        nextStop();
        return true;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevStop();
        return true;
      }
      return false;
    }

    function handleGamepad(btns) {
      if (!btns) return false;
      if (state.welcomeOpen) {
        if (btns.a) {
          closeWelcome();
          startTour(0);
        } else if (btns.b) {
          closeWelcome();
        }
        return true;
      }

      if (!state.active) return false;

      if (state.phase === "completed") {
        if (btns.a) stopTour({ standUp: true });
        else if (btns.b) stopTour({ standUp: false });
        else if (btns.x) startTour(0);
        return true;
      }

      if (btns.b) {
        stopTour({ standUp: false });
        return true;
      }
      if (btns.rb) {
        nextStop();
        return true;
      }
      if (btns.lb) {
        prevStop();
        return true;
      }
      if (btns.a) {
        togglePause();
        return true;
      }
      return true;
    }

    function getState() {
      const stop = getStop();
      return {
        active: state.active,
        welcomeOpen: state.welcomeOpen,
        stopIndex: state.stopIndex,
        stopCount: stops.length,
        stopId: stop.id,
        stopTitle: stop.title,
        phase: state.phase,
        paused: state.paused,
        muted: state.muted,
        audioFallback: state.audioFallback,
        autoplayBlocked: state.autoplayBlocked,
        progress: Number(state.progress.toFixed(3)),
      };
    }

    return {
      openWelcome,
      closeWelcome,
      isWelcomeOpen: () => state.welcomeOpen,
      startTour,
      stopTour,
      goToStop,
      nextStop,
      prevStop,
      togglePause,
      toggleMute,
      isActive: () => state.active,
      getState,
      update,
      handleKeyDown,
      handleGamepad,
    };
  }

  window.CrozierTour = {
    createTourController,
    STOPS,
    resolveAssetUrl,
  };
})();
