// Crozier · Cotswold Barn HQ — Main 3D Interaction Loop, Controls & Live SSE Wiring
(function () {
  // Public / GitHub Pages Showcase Mode detection & base-path resolution
  const _mainScript = document.currentScript;
  const MAIN_SCRIPT_BASE = (() => {
    if (window.CROZIER_BASE_URL) return String(window.CROZIER_BASE_URL);
    if (_mainScript && _mainScript.src) {
      try {
        return new URL("./", _mainScript.src).href;
      } catch (_) {}
    }
    try {
      return new URL("./", window.location.href).href;
    } catch (_) {}
    return "./";
  })();

  function resolveRelativeAssetUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (/^(https?:|data:|blob:|\/)/i.test(raw)) return raw;
    try {
      return new URL(raw, MAIN_SCRIPT_BASE).href;
    } catch (_) {
      return raw;
    }
  }

  const IS_LOCAL_HOST =
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "::1";

  let IS_PUBLIC_MODE = Boolean(
    window.CROZIER_PUBLIC_MODE ||
      /[?&]public=1\b/.test(window.location.search) ||
      (/github\.io$/i.test(window.location.hostname) &&
        window.location.hostname !== "127.0.0.1" &&
        window.location.hostname !== "localhost")
  );
  const AUTO_TOUR_WELCOME = /[?&]tour=1\b/.test(window.location.search);
  const SUPPRESS_TOUR_WELCOME = /[?&]tour=0\b/.test(window.location.search);

  // 5-Room Crozier House landmark camera presets (YXZ: yaw=0 -> -Z North, +PI/2 -> -X West, -PI/2 -> +X East)
  const LANDMARKS = [
    {
      id: "gallery",
      label: "Gallery",
      pos: [0.15, 1.66, 5.2],
      yaw: 0.0,
      pitch: -0.02,
    },
    {
      id: "snug",
      label: "Screening Snug",
      pos: [-6.4, 1.58, 4.4],
      yaw: Math.PI / 2,
      pitch: -0.03,
    },
    {
      id: "library",
      label: "Library",
      pos: [-6.35, 1.66, -4.9],
      yaw: Math.PI / 2,
      pitch: -0.02,
    },
    {
      id: "studio",
      label: "Foundry Studio",
      pos: [5.0, 1.66, 2.85],
      yaw: -0.44,
      pitch: -0.04,
    },
    {
      id: "conservatory",
      label: "Conservatory",
      pos: [5.35, 1.66, 5.95],
      yaw: -1.1,
      pitch: -0.02,
    },
    {
      id: "fabrication",
      label: "Fabrication",
      pos: [13.45, 1.66, -1.0],
      yaw: -1.28,
      pitch: -0.04,
    },
    {
      id: "garden",
      label: "Garden",
      pos: [14.4, 1.58, 16.8],
      yaw: 0.72,
      pitch: -0.05,
    },
  ];

  // Additional named QA / editorial camera angles reachable via ?cam=<name> or __crozierHQ.jump(<name>)
  const EXTRA_CAMERAS = {
    archway: {
      id: "archway",
      label: "Gallery Archway",
      pos: [0.25, 1.66, -2.1],
      yaw: -Math.PI / 2,
      pitch: -0.02,
      landmarkIndex: 0,
    },
    masterpiece: {
      id: "masterpiece",
      label: "Entrance Masterpiece",
      pos: [0.65, 1.72, 7.25],
      yaw: Math.PI / 2,
      pitch: 0.11,
      landmarkIndex: 0,
    },
    entrance: {
      id: "entrance",
      label: "Through the Front Door",
      pos: [0.55, 1.70, 8.75],
      yaw: 0.68,
      pitch: 0.07,
      landmarkIndex: 0,
    },
    turntable: {
      id: "turntable",
      label: "Walnut Hi-Fi Turntable",
      pos: [1.55, 1.48, 2.02],
      yaw: -Math.PI / 2,
      pitch: -0.25,
      landmarkIndex: 0,
    },
    celery: {
      id: "celery",
      label: "Celery Trials & 3D Arm-Ghost Bench",
      pos: [14.72, 1.48, -2.55],
      yaw: -0.32,
      pitch: -0.20,
      landmarkIndex: 5,
    },
  };

  // Cotswold Stone Foundry + Fabrication Bay + walkable South Flower Garden & Wye Valley Meadow bounds
  const BARN_BOUNDS = { minX: -20.0, maxX: 25.0, minZ: -28.0, maxZ: 24.5 };
  const PLAYER_RADIUS = 0.38;
  const EYE_HEIGHT = 1.66;

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function normalizeAngle(a) {
    let out = a;
    while (out > Math.PI) out -= Math.PI * 2;
    while (out < -Math.PI) out += Math.PI * 2;
    return out;
  }

  function computeLookAngles(fromPos, targetPos) {
    const dx = targetPos[0] - fromPos[0];
    const dy = targetPos[1] - fromPos[1];
    const dz = targetPos[2] - fromPos[2];
    const horiz = Math.hypot(dx, dz) || 0.0001;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = clamp(Math.atan2(dy, horiz), -1.18, 1.18);
    return { yaw, pitch };
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  // =========================================================================
  // 1. REAL BRAND MARK & DOM REFS
  // =========================================================================
  const brandImg = document.getElementById("brand-mark-img");
  if (brandImg && window.CROZIER_BRAND_SVGS && window.CROZIER_BRAND_SVGS.mark) {
    brandImg.src = window.CROZIER_BRAND_SVGS.mark;
  }

  const canvas = document.getElementById("viewport");
  const elIntrayPill = document.getElementById("intray-pill");
  const elIntrayLabel = document.getElementById("intray-pill-label");
  const elTourPill = document.getElementById("tour-pill");
  const elTourPillLabel = document.getElementById("tour-pill-label");
  const elRadioPill = document.getElementById("radio-pill");
  const elRadioLabel = document.getElementById("radio-pill-label");
  const elStagePill = document.getElementById("stage-pill");
  const elMusicPill = document.getElementById("music-pill");
  const elMusicLabel = document.getElementById("music-pill-label");
  const elHelpBtn = document.getElementById("help-btn");
  const elFolioPill = document.getElementById("folio-pill");
  const elFieldFolio = document.getElementById("field-folio");
  const elFolioSub = document.getElementById("folio-sub");
  const elFolioBody = document.getElementById("folio-body");
  const elFolioFoot = document.getElementById("folio-foot");
  const elDpadCompass = document.getElementById("dpad-compass");
  const elDpadIntrayCount = document.getElementById("dpad-intray-count");
  const elDpadLeftBtn = document.getElementById("dpad-left-btn");
  const elDpadLeftLabel = document.getElementById("dpad-left-label");
  const elDpadRadioDot = document.getElementById("dpad-radio-dot");
  const elDpadVinylDot = document.getElementById("dpad-vinyl-dot");
  const elHelpPopover = document.getElementById("help-popover");
  const elFpsToggleBtn = document.getElementById("fps-toggle-btn");
  const elGraphicsModeDesc = document.getElementById("graphics-mode-desc");
  const graphicsButtons = Array.from(document.querySelectorAll(".gfx-seg-btn[data-gfx-mode]"));
  const elMoodPill = document.getElementById("mood-pill");
  const elMoodPillIcon = document.getElementById("mood-pill-icon");
  const elMoodPillLabel = document.getElementById("mood-pill-label");
  const elAtmosphereDesc = document.getElementById("atmosphere-mode-desc");
  const moodButtons = Array.from(document.querySelectorAll(".mood-seg-btn[data-mood]"));
  const elSoundscapeToggleBtn = document.getElementById("soundscape-toggle-btn");
  const elSoundscapeSlider = document.getElementById("soundscape-vol-slider");
  const elSoundscapeDesc = document.getElementById("soundscape-desc");
  const elToastStack = document.getElementById("toast-stack");
  const elHoverPrompt = document.getElementById("hover-prompt");
  const elSeatedHint = document.getElementById("seated-hint");
  const elContextDock = document.getElementById("context-dock");
  const elLightbox = document.getElementById("lightbox");
  const elLightboxReaderBar = document.getElementById("lightbox-reader-bar");
  const elLightboxMedia = document.getElementById("lightbox-media");
  const elLightboxCaption = document.getElementById("lightbox-caption");
  const landmarkButtons = Array.from(document.querySelectorAll(".landmark-pill[data-landmark]"));

  // =========================================================================
  // 2. THREE.JS SCENE, RENDERER & BARN WORLD INIT
  // =========================================================================
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdce7ef);

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.08, 180);
  camera.rotation.order = "YXZ";

  const GRAPHICS_MODES = ["performance", "balanced", "studio"];
  const GRAPHICS_META = {
    performance: {
      label: "Performance",
      desc: "Direct render · DPR 1.0 · max speed & battery",
    },
    balanced: {
      label: "Balanced",
      desc: "Direct render · HDR reflections · volumetric sun shafts",
    },
    studio: {
      label: "Studio",
      desc: "Selective filmic bloom & studio colour grade",
    },
  };
  let currentGraphicsQuality =
    window.CrozierPostFX && typeof window.CrozierPostFX.readSavedQuality === "function"
      ? window.CrozierPostFX.readSavedQuality()
      : "studio";

  function getTargetPixelRatio() {
    if (currentGraphicsQuality === "performance") return 1.0;
    const raw = window.devicePixelRatio || 1;
    // HiDPI/OLED laptop panels (>=2x) render 4x pixels at full DPR; 1.25x stays crisp & smooth on iGPU
    return raw >= 2 ? 1.25 : Math.min(raw, 1.5);
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(getTargetPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  // Explicitly release WebGL GPU buffers on reload/close so Firefox on Intel Arc never leaks GEM shmem
  window.addEventListener("pagehide", () => {
    try {
      renderer.renderLists && renderer.renderLists.dispose && renderer.renderLists.dispose();
      renderer.dispose();
      renderer.forceContextLoss && renderer.forceContextLoss();
    } catch (_) {}
  });
  if ("outputColorSpace" in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else if ("outputEncoding" in renderer && THREE.sRGBEncoding) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const postfx =
    window.CrozierPostFX && typeof window.CrozierPostFX.create === "function"
      ? window.CrozierPostFX.create(renderer)
      : null;

  const worldBuilder =
    typeof window.buildCrozierWorld === "function"
      ? window.buildCrozierWorld
      : window.CrozierBarn && typeof window.CrozierBarn.buildBarnWorld === "function"
      ? window.CrozierBarn.buildBarnWorld
      : null;

  const world = worldBuilder
    ? worldBuilder(scene, renderer)
    : {
        interactables: [],
        colliders: [],
        seats: [],
        update: () => {},
      };

  const playerBody =
    window.CrozierPlayerBody && typeof window.CrozierPlayerBody.create === "function"
      ? window.CrozierPlayerBody.create(scene)
      : null;

  function renderMainScene() {
    if (postfx) {
      postfx.render(scene, camera);
    } else {
      renderer.render(scene, camera);
    }
  }

  function updateGraphicsUi() {
    const meta = GRAPHICS_META[currentGraphicsQuality] || GRAPHICS_META.studio;
    if (elGraphicsModeDesc) elGraphicsModeDesc.textContent = meta.desc;
    graphicsButtons.forEach((btn) => {
      const active = btn.getAttribute("data-gfx-mode") === currentGraphicsQuality;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }

  function setGraphicsQuality(mode, opts = {}) {
    const norm = String(mode || "").toLowerCase();
    if (!GRAPHICS_MODES.includes(norm)) return currentGraphicsQuality;
    currentGraphicsQuality = norm;
    if (postfx) postfx.setQuality(norm);
    renderer.setPixelRatio(getTargetPixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    if (postfx) postfx.setSize(window.innerWidth, window.innerHeight);
    if (world && typeof world.setQualityMode === "function") {
      world.setQualityMode(norm);
    }
    updateGraphicsUi();
    if (opts.notify) {
      const meta = GRAPHICS_META[norm] || GRAPHICS_META.studio;
      showToast({
        title: `Graphics · ${meta.label}`,
        sub: meta.desc,
        tone: "moss",
        duration: 2400,
      });
    }
    return currentGraphicsQuality;
  }

  function cycleGraphicsQuality(opts = {}) {
    const idx = GRAPHICS_MODES.indexOf(currentGraphicsQuality);
    const next = GRAPHICS_MODES[(idx + 1) % GRAPHICS_MODES.length];
    return setGraphicsQuality(next, opts);
  }

  // Apply initial saved graphics mode right after world init
  setGraphicsQuality(currentGraphicsQuality);

  // =========================================================================
  // 2B. WYE VALLEY ATMOSPHERE MOODS & SPATIAL SOUNDSCAPE WIRING
  // =========================================================================
  const ATMOSPHERE_META = {
    morning: { id: "morning", label: "Wye Golden Morning", shortLabel: "Morning", icon: "☀", desc: "Warm raking Cotswold dawn light & butterflies" },
    mist: { id: "mist", label: "Wye Valley Mist", shortLabel: "Mist", icon: "🌫", desc: "Silvery river mist drifting across the meadow" },
    dusk: { id: "dusk", label: "Amber Dusk", shortLabel: "Dusk", icon: "🌆", desc: "Twilight ridge glow, warm hearth & garden lanterns" },
    rain: { id: "rain", label: "Soft Cotswold Rain", shortLabel: "Rain", icon: "🌧", desc: "Gentle rain outside & ripples on Conservatory glass" },
  };
  let currentAtmosphereMood = "morning";

  function updateAtmosphereUi(moodId) {
    const id = ATMOSPHERE_META[moodId] ? moodId : currentAtmosphereMood;
    const meta = ATMOSPHERE_META[id] || ATMOSPHERE_META.morning;
    if (elMoodPill) {
      elMoodPill.setAttribute("data-mood", id);
      elMoodPill.title = `${meta.label} · Click or press [M] to cycle`;
    }
    if (elMoodPillIcon) elMoodPillIcon.textContent = meta.icon;
    if (elMoodPillLabel) elMoodPillLabel.textContent = meta.shortLabel;
    if (elAtmosphereDesc) elAtmosphereDesc.textContent = meta.desc;
    moodButtons.forEach((btn) => {
      const active = btn.getAttribute("data-mood") === id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }

  function setAtmosphereMood(id, opts = {}) {
    const norm = String(id || "").toLowerCase();
    if (!ATMOSPHERE_META[norm]) return currentAtmosphereMood;
    currentAtmosphereMood = norm;
    if (world && typeof world.setAtmosphereMood === "function") {
      world.setAtmosphereMood(norm, opts);
    } else if (window.CrozierAtmosphere && typeof window.CrozierAtmosphere.setMood === "function") {
      window.CrozierAtmosphere.setMood(norm, opts);
    }
    if (window.CrozierSoundscape && typeof window.CrozierSoundscape.setMood === "function") {
      window.CrozierSoundscape.setMood(norm, { silent: Boolean(opts.immediate || opts.silent) });
    }
    updateAtmosphereUi(norm);
    if (opts.notify) {
      const meta = ATMOSPHERE_META[norm];
      showToast({
        title: `${meta.icon} ${meta.label}`,
        detail: meta.desc,
        tone: norm === "dusk" ? "ochre" : norm === "rain" || norm === "mist" ? "sky" : "moss",
        durationMs: 2600,
      });
    }
    return currentAtmosphereMood;
  }

  function cycleAtmosphereMood(opts = {}) {
    const order = ["morning", "mist", "dusk", "rain"];
    const idx = order.indexOf(currentAtmosphereMood);
    const next = order[(idx + 1) % order.length];
    return setAtmosphereMood(next, opts);
  }

  // Optional ?mood=morning|mist|dusk|rain URL param (defaults to Wye Golden Morning)
  try {
    const urlMood = new URLSearchParams(window.location.search).get("mood");
    if (urlMood && ATMOSPHERE_META[urlMood.toLowerCase()]) {
      setAtmosphereMood(urlMood.toLowerCase(), { immediate: true, silent: true });
    } else {
      updateAtmosphereUi(currentAtmosphereMood);
    }
  } catch (_) {
    updateAtmosphereUi(currentAtmosphereMood);
  }

  function syncSoundscapeUi() {
    if (!window.CrozierSoundscape || typeof window.CrozierSoundscape.getState !== "function") return;
    const st = window.CrozierSoundscape.getState();
    if (elSoundscapeToggleBtn) {
      elSoundscapeToggleBtn.setAttribute("aria-pressed", String(Boolean(st.enabled)));
      elSoundscapeToggleBtn.textContent = st.enabled ? "On" : "Muted";
    }
    if (elSoundscapeSlider) {
      elSoundscapeSlider.value = String(Math.round((Number(st.volume) || 0) * 100));
    }
    if (elSoundscapeDesc) {
      elSoundscapeDesc.textContent = st.enabled
        ? `Wye birdsong, footsteps & room acoustics (${Math.round((Number(st.volume) || 0) * 100)}%)`
        : "Spatial ambience & footsteps muted";
    }
  }

  function unlockSoundscapeOnce() {
    if (window.CrozierSoundscape && typeof window.CrozierSoundscape.unlock === "function") {
      window.CrozierSoundscape.unlock();
    }
  }
  window.addEventListener("pointerdown", unlockSoundscapeOnce, { once: true, passive: true });
  window.addEventListener("keydown", unlockSoundscapeOnce, { once: true, passive: true });

  if (window.CrozierSoundscape && typeof window.CrozierSoundscape.onChange === "function") {
    window.CrozierSoundscape.onChange(syncSoundscapeUi);
    syncSoundscapeUi();
  }

  // =========================================================================
  // 3. SHARED LIVE STATE
  // =========================================================================
  const appState = {
    roomState: {
      tv: { src: "", title: "", caption: "", playing: true, muted: true },
      workbench: { modelUrl: "", label: "Crozier No. 1 (Option C)" },
      radio: { src: "", title: "", caption: "", playing: false },
      critWall: { pins: [] },
      stage: { title: "", stops: [], activeIndex: 0, updatedAt: "" },
      easel: { cameraUrl: "", label: "St Briavels Field & Bench", note: "" },
      activeThreadId: "",
      helperName: "Main Personal Helper",
    },
    bookshelf: [],
    videos: [],
    audio: [],
    images: [],
    models: [],
    intray: [],
    conservatory: {},
    conversations: [],
    subagents: [],
    defaultThreadId: "",
    activeLandmark: 0,
    activeCard: null, // "tv" | "book" | "selector" | "turntable" | "radio" | "intray" | "easel" | "info" | null
    activeBook: null,
    cardFocusIndex: 0,
    tvCursorIndex: 0,
    tvFocusArea: "list", // "list" | "actions"
    tvLastLocalMutationTs: 0,
    tvRenderedListKey: "",
    radioCursorIndex: 0,
    selectorFilter: "editions", // "editions" | "crozier" | "personal" | "all"
    selectorIndex: 0,
    selectorKicker: "Library Reading Table",
    intrayIndex: 0,
    readerMode: false,
    readerBook: null,
    lightboxMode: "", // "reader" | "video" | "critwall" | "inspector3d" | "artwork" | ""
    activeVideoObj: null,
    stageActiveIdx: 0,
    stageDismissedAt: "",
    stageVisitedStamp: "",
    lastWorkbenchModelUrl: "__init__",
    lastTvKey: "",
    fpsModeEnabled: false,
    hoveredMeta: null,
  };

  // =========================================================================
  // 4. PLAYER RIG, CAMERA & SMOOTH GLIDE
  // =========================================================================
  function getLandmarkAngles(lm) {
    if (typeof lm.yaw === "number" && typeof lm.pitch === "number") {
      return { yaw: lm.yaw, pitch: lm.pitch };
    }
    if (Array.isArray(lm.lookAt)) {
      return computeLookAngles(lm.pos, lm.lookAt);
    }
    return { yaw: 0, pitch: -0.02 };
  }

  const startLm = LANDMARKS[0];
  const startAngles = getLandmarkAngles(startLm);

  const JUMP_IMPULSE = 4.65;
  const GRAVITY = -13.8;
  const MAX_JUMP_HEIGHT = 1.05;
  const WALK_SPEED = 3.2;
  const SPRINT_MULT = 1.72;

  const player = {
    pos: new THREE.Vector3(startLm.pos[0], startLm.pos[1] || EYE_HEIGHT, startLm.pos[2]),
    yaw: startAngles.yaw,
    pitch: startAngles.pitch,
    bobPhase: 0,
    jumpOffset: 0,
    velY: 0,
    grounded: true,
    landingDip: 0,
    landingDipVel: 0,
    baseFov: 58,
    currentFov: 58,
    glide: null, // { startPos, endPos, startYaw, endYaw, startPitch, endPitch, elapsed, duration }
    seatState: {
      mode: "standing", // "standing" | "sitting_down" | "seated" | "standing_up"
      seat: null,
      elapsed: 0,
      duration: 0.55,
      seatedAge: 0,
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      startYaw: 0,
      endYaw: 0,
      startPitch: 0,
      endPitch: 0,
      sitBlend: 0,
    },
  };

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function getSeats() {
    const raw = world && Array.isArray(world.seats) ? world.seats : [];
    return raw.map((s, index) => ({
      index,
      id: s.id,
      label: s.label,
      room: s.room,
      seatPos: s.seatPos.slice(),
      seatY: s.seatY,
      floorY: s.floorY,
      bodyYaw: s.bodyYaw,
      faceYaw: s.faceYaw,
      facePitch: s.facePitch,
      exitPos: s.exitPos.slice(),
    }));
  }

  function resolveSeat(idOrIndexOrObj) {
    const list = world && Array.isArray(world.seats) ? world.seats : [];
    if (!list.length) return null;
    if (idOrIndexOrObj && typeof idOrIndexOrObj === "object") {
      if (idOrIndexOrObj.seat && idOrIndexOrObj.seat.id) {
        return list.find((s) => s.id === idOrIndexOrObj.seat.id) || idOrIndexOrObj.seat;
      }
      if (idOrIndexOrObj.id) {
        return list.find((s) => s.id === idOrIndexOrObj.id) || idOrIndexOrObj;
      }
    }
    if (typeof idOrIndexOrObj === "number") {
      return list[idOrIndexOrObj] || null;
    }
    if (typeof idOrIndexOrObj === "string") {
      const q = idOrIndexOrObj.trim().toLowerCase();
      if (/^\d+$/.test(q)) {
        return list[Number(q)] || null;
      }
      return (
        list.find((s) => s.id.toLowerCase() === q) ||
        list.find((s) => s.id.toLowerCase().includes(q) || s.label.toLowerCase().includes(q)) ||
        null
      );
    }
    return null;
  }

  function getSeatEyePos(seat) {
    const fwdX = -Math.sin(seat.bodyYaw);
    const fwdZ = -Math.cos(seat.bodyYaw);
    return new THREE.Vector3(
      seat.seatPos[0] + fwdX * 0.05,
      seat.seatY + 0.72,
      seat.seatPos[2] + fwdZ * 0.05
    );
  }

  function resolveSafeExitPos(seat) {
    if (seat && Array.isArray(seat.exitPos) && !collidesAt(seat.exitPos[0], seat.exitPos[1])) {
      return [seat.exitPos[0], seat.exitPos[1]];
    }
    const baseX = seat && Array.isArray(seat.seatPos) ? seat.seatPos[0] : player.pos.x;
    const baseZ = seat && Array.isArray(seat.seatPos) ? seat.seatPos[2] : player.pos.z;
    const yaw = seat && typeof seat.bodyYaw === "number" ? seat.bodyYaw : player.yaw;
    const angles = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, Math.PI];
    const dists = [1.05, 1.25, 1.45, 0.85];
    for (let d = 0; d < dists.length; d++) {
      for (let a = 0; a < angles.length; a++) {
        const ang = yaw + angles[a];
        const cx = clamp(baseX - Math.sin(ang) * dists[d], BARN_BOUNDS.minX, BARN_BOUNDS.maxX);
        const cz = clamp(baseZ - Math.cos(ang) * dists[d], BARN_BOUNDS.minZ, BARN_BOUNDS.maxZ);
        if (!collidesAt(cx, cz)) return [cx, cz];
      }
    }
    return seat && Array.isArray(seat.exitPos) ? [seat.exitPos[0], seat.exitPos[1]] : [player.pos.x, player.pos.z];
  }

  function syncSeatedHint() {
    if (!elSeatedHint) return;
    const ss = player.seatState;
    const show = ss.mode === "seated" || ss.mode === "sitting_down";
    if (!show) {
      elSeatedHint.hidden = true;
      return;
    }
    if (hasGamepadBodyClass) {
      elSeatedHint.innerHTML =
        '<span>Seated</span> · <span class="gp-badge gp-b">B</span> or <kbd>LS</kbd> <span>to stand</span>';
    } else {
      elSeatedHint.innerHTML =
        "<span>Seated</span> · <kbd>Space</kbd> / <kbd>E</kbd> <span>or move to stand</span>";
    }
    elSeatedHint.hidden = false;
  }

  function clearSeatImmediately() {
    const ss = player.seatState;
    ss.mode = "standing";
    ss.seat = null;
    ss.elapsed = 0;
    ss.seatedAge = 0;
    ss.sitBlend = 0;
    syncSeatedHint();
  }

  function sitOnSeat(idOrIndexOrObj, opts = {}) {
    const seat = resolveSeat(idOrIndexOrObj);
    if (!seat) return false;
    const ss = player.seatState;
    const eyeTarget = getSeatEyePos(seat);
    const yawDelta = normalizeAngle(seat.faceYaw - player.yaw);
    const targetPitch = typeof seat.facePitch === "number" ? seat.facePitch : -0.04;

    player.glide = null;
    player.jumpOffset = 0;
    player.velY = 0;
    player.grounded = true;
    player.landingDip = 0;
    player.landingDipVel = 0;

    if (opts && opts.instant) {
      ss.seat = seat;
      ss.mode = "seated";
      ss.elapsed = ss.duration;
      ss.seatedAge = 0.5;
      ss.sitBlend = 1;
      player.pos.copy(eyeTarget);
      player.yaw = seat.faceYaw;
      player.pitch = targetPitch;
      syncCameraTransform(0);
      syncSeatedHint();
      if (typeof updateSpatialNow === "function") {
        try { updateSpatialNow(); } catch (_) {}
      }
      return true;
    }

    ss.seat = seat;
    ss.mode = "sitting_down";
    ss.elapsed = 0;
    ss.duration = typeof opts.duration === "number" ? opts.duration : 0.55;
    ss.seatedAge = 0;
    ss.startPos.copy(player.pos);
    ss.endPos.copy(eyeTarget);
    ss.startYaw = player.yaw;
    ss.endYaw = player.yaw + yawDelta;
    ss.startPitch = player.pitch;
    ss.endPitch = targetPitch;
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(320);
    syncSeatedHint();
    return true;
  }

  function standUp(opts = {}) {
    const ss = player.seatState;
    if (ss.mode === "standing" || ss.mode === "standing_up" || !ss.seat) return false;
    const [ex, ez] = resolveSafeExitPos(ss.seat);
    const exitGroundY =
      world && typeof world.getGroundY === "function" ? world.getGroundY(ex, ez) : 0;
    const endPos = new THREE.Vector3(ex, exitGroundY + EYE_HEIGHT, ez);

    if (opts && opts.instant) {
      player.pos.copy(endPos);
      clearSeatImmediately();
      syncCameraTransform(0);
      if (typeof updateSpatialNow === "function") {
        try { updateSpatialNow(); } catch (_) {}
      }
      return true;
    }

    ss.mode = "standing_up";
    ss.elapsed = 0;
    ss.duration = typeof opts.duration === "number" ? opts.duration : 0.55;
    ss.seatedAge = 0;
    ss.startPos.copy(player.pos);
    ss.endPos.copy(endPos);
    ss.startYaw = player.yaw;
    ss.endYaw = player.yaw;
    ss.startPitch = player.pitch;
    ss.endPitch = player.pitch;
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(380);
    syncSeatedHint();
    return true;
  }

  function getSeatState() {
    const ss = player.seatState;
    return {
      mode: ss.mode,
      seatId: ss.seat ? ss.seat.id : null,
      seatLabel: ss.seat ? ss.seat.label : null,
      room: ss.seat ? ss.seat.room : null,
      sitBlend: Number(ss.sitBlend.toFixed(3)),
      seatedAge: Number(ss.seatedAge.toFixed(3)),
      exitPos: ss.seat ? resolveSafeExitPos(ss.seat) : null,
    };
  }

  if (elSeatedHint) {
    elSeatedHint.addEventListener("click", () => {
      standUp();
    });
  }

  function playLandingThud(impactSpeed = 4.5) {
    const a = window.CrozierAudio;
    if (!a || a.muted) return;
    try {
      if (typeof a._ensureCtx === "function" && a._ensureCtx() && a.ctx && a.masterGain) {
        const now = a.ctx.currentTime;
        const osc = a.ctx.createOscillator();
        const g = a.ctx.createGain();
        const strength = clamp(impactSpeed / JUMP_IMPULSE, 0.35, 1.15);
        osc.type = "sine";
        osc.frequency.setValueAtTime(102, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.085);
        g.gain.setValueAtTime(0.12 * strength, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        osc.connect(g);
        g.connect(a.masterGain);
        osc.start(now);
        osc.stop(now + 0.1);
      }
    } catch (_) {}
  }

  function triggerJump() {
    if (!player.grounded) return false;
    player.glide = null;
    player.grounded = false;
    player.velY = JUMP_IMPULSE;
    return true;
  }

  function summonHelperWithToast() {
    if (world && world.npcs && typeof world.npcs.summonHelper === "function") {
      world.npcs.summonHelper(player.pos, player.yaw);
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(470);
      showToast({ title: "Personal Helper", detail: "Walking over to meet you…", tone: "moss", durationMs: 2600 });
      return true;
    }
    return false;
  }

  function syncCameraTransform(bobOffset = 0) {
    camera.position.set(player.pos.x, player.pos.y + bobOffset, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
  }
  syncCameraTransform(0);

  function highlightLandmarkPill(index) {
    appState.activeLandmark = index;
    const activeId = LANDMARKS[index] ? LANDMARKS[index].id : "";
    landmarkButtons.forEach((btn, idx) => {
      const key = btn.getAttribute("data-landmark");
      btn.classList.toggle("is-active", key === activeId || idx === index);
    });
  }

  function jump(indexOrId, opts = {}) {
    if (opts === true) opts = { instant: true };
    else if (!opts || typeof opts !== "object") opts = {};
    let idx = typeof indexOrId === "number" ? indexOrId : -1;
    let lm = null;

    if (idx >= 0 && idx < LANDMARKS.length) {
      lm = LANDMARKS[idx];
    } else if (typeof indexOrId === "string") {
      const key = indexOrId.trim().toLowerCase();
      if (/^\d+$/.test(key)) {
        const n = Number(key);
        if (n >= 0 && n < LANDMARKS.length) {
          idx = n;
          lm = LANDMARKS[idx];
        }
      }
      if (!lm) {
        idx = LANDMARKS.findIndex(
          (l) => l.id === key || l.label.toLowerCase().includes(key)
        );
        if (idx >= 0) {
          lm = LANDMARKS[idx];
        } else if (EXTRA_CAMERAS[key]) {
          lm = EXTRA_CAMERAS[key];
          idx = typeof lm.landmarkIndex === "number" ? lm.landmarkIndex : 0;
        }
      }
    }
    if (!lm) return false;

    const targetAngles = getLandmarkAngles(lm);
    const targetY = typeof lm.pos[1] === "number" ? lm.pos[1] : EYE_HEIGHT;
    highlightLandmarkPill(idx);
    clearSeatImmediately();
    player.jumpOffset = 0;
    player.velY = 0;
    player.grounded = true;
    player.landingDip = 0;
    player.landingDipVel = 0;

    if (opts.instant) {
      player.glide = null;
      player.pos.set(lm.pos[0], targetY, lm.pos[2]);
      player.yaw = targetAngles.yaw;
      player.pitch = targetAngles.pitch;
      syncCameraTransform(0);
      if (typeof updateSpatialNow === "function") {
        try { updateSpatialNow(); } catch (_) {}
      }
      return true;
    }

    const yawDelta = normalizeAngle(targetAngles.yaw - player.yaw);
    player.glide = {
      startPos: player.pos.clone(),
      endPos: new THREE.Vector3(lm.pos[0], targetY, lm.pos[2]),
      startYaw: player.yaw,
      endYaw: player.yaw + yawDelta,
      startPitch: player.pitch,
      endPitch: targetAngles.pitch,
      elapsed: 0,
      duration: 0.72,
    };
    return true;
  }

  landmarkButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-landmark");
      jump(key);
    });
  });

  // =========================================================================
  // 5. COLLISION RESOLUTION
  // =========================================================================
  function collidesAt(nx, nz) {
    if (
      nx < BARN_BOUNDS.minX ||
      nx > BARN_BOUNDS.maxX ||
      nz < BARN_BOUNDS.minZ ||
      nz > BARN_BOUNDS.maxZ
    ) {
      return true;
    }
    const cols = world && Array.isArray(world.colliders) ? world.colliders : [];
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.active && typeof c.active === "function" && !c.active()) continue;
      if (
        nx + PLAYER_RADIUS > c.minX &&
        nx - PLAYER_RADIUS < c.maxX &&
        nz + PLAYER_RADIUS > c.minZ &&
        nz - PLAYER_RADIUS < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  function tryMovePlayer(dx, dz) {
    if (Math.abs(dx) > 1e-6) {
      const candX = clamp(player.pos.x + dx, BARN_BOUNDS.minX, BARN_BOUNDS.maxX);
      if (!collidesAt(candX, player.pos.z)) {
        player.pos.x = candX;
      }
    }
    if (Math.abs(dz) > 1e-6) {
      const candZ = clamp(player.pos.z + dz, BARN_BOUNDS.minZ, BARN_BOUNDS.maxZ);
      if (!collidesAt(player.pos.x, candZ)) {
        player.pos.z = candZ;
      }
    }
  }

  // =========================================================================
  // 6. SPATIAL CONTEXT (Near Room / Zone + Looking At)
  // =========================================================================
  function getFallbackRoomName(pos) {
    if (pos.z > 9.55 || (pos.x > 11.45 && pos.z > 3.65)) {
      return "Cotswold Flower Garden";
    }
    if (pos.z < -9.55) {
      return "Wye Valley Meadow";
    }
    if (pos.x < -12.2 || pos.x > 18.7) {
      return "Wye Valley Garden Walk";
    }
    if (pos.x < -4.2) {
      return pos.z < -0.6 ? "Crozier Library" : "Walnut Screening Snug";
    }
    if (pos.x > 12.4) {
      return "The Fabrication Bay";
    }
    if (pos.x > 4.2) {
      return pos.z < 3.6 ? "Foundry Studio" : "Glass Conservatory";
    }
    return "Botanical Gallery";
  }

  function getSpatialContext() {
    let bestZone = "";
    if (world && typeof world.getZoneAt === "function") {
      try {
        bestZone = world.getZoneAt(player.pos) || "";
      } catch (_) {}
    }
    if (!bestZone) {
      bestZone = getFallbackRoomName(player.pos);
    }

    let lookingAt = "";
    if (appState.hoveredMeta) {
      lookingAt = appState.hoveredMeta.title || appState.hoveredMeta.label || "";
    } else {
      const centerHit = raycastAtNdc(0, 0, 8.5);
      if (centerHit) {
        lookingAt = centerHit.title || centerHit.label || "";
      }
    }
    lookingAt = String(lookingAt).replace(/^(Click|Inspect|Talk to|Open|Chat)\s*·\s*/i, "").trim();
    return { near: bestZone, lookingAt };
  }

  // =========================================================================
  // 7. NON-BLOCKING TOASTS, FLOATING CARDS & MINIMAL LIGHTBOX
  // =========================================================================
  function showToast({ title, detail = "", tone = "accent", actionLabel = "", onAction = null, href = "", durationMs = 4600 }) {
    const el = document.createElement("div");
    el.className = `toast is-${tone}`;

    const body = document.createElement("div");
    body.className = "toast-body";
    if (title) {
      const t = document.createElement("div");
      t.className = "toast-title";
      t.textContent = title;
      body.appendChild(t);
    }
    if (detail) {
      const d = document.createElement("div");
      d.className = "toast-sub";
      d.textContent = detail;
      body.appendChild(d);
    }
    el.appendChild(body);

    let timer = null;
    function dismiss() {
      if (timer) clearTimeout(timer);
      if (el.parentNode) el.parentNode.removeChild(el);
    }

    const actions = document.createElement("div");
    actions.className = "toast-actions";
    if (actionLabel && href) {
      const a = document.createElement("a");
      a.className = "toast-btn";
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.innerHTML = `<span class="gp-badge gp-a">A</span><span>${escapeHtml(actionLabel)}</span>`;
      actions.appendChild(a);
      el._toastAction = () => {
        try { window.open(href, "_blank", "noopener,noreferrer"); } catch (_) {}
        dismiss();
      };
    } else if (actionLabel && typeof onAction === "function") {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "toast-btn";
      b.innerHTML = `<span class="gp-badge gp-a">A</span><span>${escapeHtml(actionLabel)}</span>`;
      const runAct = () => {
        onAction();
        dismiss();
      };
      b.addEventListener("click", runAct);
      actions.appendChild(b);
      el._toastAction = runAct;
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "mini-close";
    closeBtn.setAttribute("aria-label", "Dismiss");
    closeBtn.innerHTML = `<span class="gp-badge gp-b">B</span><span>×</span>`;
    actions.appendChild(closeBtn);
    el.appendChild(actions);

    closeBtn.addEventListener("click", dismiss);

    // Keep at most 3 visible toasts
    while (elToastStack.children.length >= 3) {
      elToastStack.removeChild(elToastStack.firstChild);
    }
    elToastStack.appendChild(el);
    if (durationMs > 0) {
      timer = setTimeout(dismiss, durationMs);
    }
    return dismiss;
  }

  function triggerLatestActionToast() {
    if (!elToastStack || !elToastStack.children.length) return false;
    for (let i = elToastStack.children.length - 1; i >= 0; i--) {
      const child = elToastStack.children[i];
      if (child && typeof child._toastAction === "function") {
        if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(520);
        child._toastAction();
        return true;
      }
    }
    return false;
  }

  function setChatOpen(open) {
    if (IS_PUBLIC_MODE && open) return;
    if (!chat) return;
    if (typeof chat.setOpen === "function") {
      chat.setOpen(open);
    } else if (open && typeof chat.open === "function") {
      chat.open();
    } else if (!open && typeof chat.close === "function") {
      chat.close();
    } else if (typeof chat.toggle === "function") {
      chat.toggle(Boolean(open));
    }
  }

  function setSplitView(enabled) {
    if (IS_PUBLIC_MODE) return;
    const next = Boolean(enabled) && !elLightbox.hidden;
    if (chat && typeof chat.setSplitMode === "function") {
      chat.setSplitMode(next);
    }
    if (next && chat && !chat.isOpen()) {
      setChatOpen(true);
    } else if (!next && !elLightbox.hidden && chat && chat.isOpen()) {
      setChatOpen(false);
    }
    // Refresh toolbar active state on open viewers
    const splitBtns = elLightboxReaderBar
      ? elLightboxReaderBar.querySelectorAll("#reader-split-btn, #video-split-btn")
      : [];
    splitBtns.forEach((b) => b.classList.toggle("is-primary", next));
    if (window.CrozierCritWall && window.CrozierCritWall.isActive()) {
      window.CrozierCritWall.refreshToolbar();
    }
    if (window.CrozierInspector3D && window.CrozierInspector3D.isActive()) {
      window.CrozierInspector3D.refreshToolbar();
    }
  }

  function toggleSplitView(force) {
    if (elLightbox.hidden) {
      chat.toggle(typeof force === "boolean" ? force : undefined);
      return;
    }
    const isSplit = Boolean(chat && typeof chat.isSplitMode === "function" && chat.isSplitMode());
    setSplitView(typeof force === "boolean" ? force : !isSplit);
  }

  function openAgyDiscuss(promptText, contextOpts = null) {
    if (IS_PUBLIC_MODE) return;
    if (!chat) return;
    if (typeof chat.openWithContext === "function" && contextOpts) {
      chat.openWithContext(contextOpts);
      return;
    }
    const wantSplit = !elLightbox.hidden;
    if (wantSplit) setSplitView(true);
    if (typeof chat.prefill === "function" && promptText) {
      chat.prefill(promptText, { split: wantSplit });
    } else {
      setChatOpen(true);
    }
  }

  async function stageLocalFile(rawPath) {
    if (IS_PUBLIC_MODE || !rawPath) return;
    try {
      const res = await fetch("/api/resolve-path", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: rawPath }),
      });
      if (!res.ok) {
        showToast({ title: "Link Not Found", detail: rawPath, tone: "clay", durationMs: 3200 });
        return;
      }
      const item = await res.json();
      if (!item || !item.ok) return;
      const keepSplit = Boolean(chat && chat.isOpen());
      stageResolvedItem(item, { keepSplit });
    } catch (_) {
      showToast({ title: "Could not open path", detail: rawPath, tone: "clay", durationMs: 3000 });
    }
  }

  function stageResolvedItem(item, { keepSplit = false } = {}) {
    if (!item || !item.url) return;
    const kind = item.kind || "";
    if (kind === "html" || kind === "pdf") {
      openEditionReader({
        title: item.title || item.filename,
        filename: item.filename || "",
        url: item.url,
        absPath: item.absPath || "",
        kind,
        isCrozierEdition: false,
      });
      if (keepSplit) setSplitView(true);
    } else if (kind === "video") {
      const tvObj = {
        src: item.url,
        title: item.title || item.filename,
        caption: item.absPath || "Staged from agy",
        absPath: item.absPath || "",
        playing: true,
        muted: false,
      };
      postRoomPatch({ tv: { src: item.url, title: tvObj.title, caption: tvObj.caption, playing: true, muted: true } });
      openVideoLightbox(tvObj);
      if (keepSplit) setSplitView(true);
    } else if (kind === "image") {
      openCritWall({
        initialUrl: item.url,
        initialTitle: item.title || item.filename,
        initialAbsPath: item.absPath || "",
      });
      if (keepSplit) setSplitView(true);
    } else if (kind === "model") {
      postRoomPatch({ workbench: { modelUrl: item.url, label: item.title || item.filename } });
      openInspector3D({
        url: item.url,
        title: item.title || item.filename,
        absPath: item.absPath || "",
      });
      if (keepSplit) setSplitView(true);
    } else if (kind === "audio") {
      if (window.CrozierRadio) {
        window.CrozierRadio.playTrack({
          url: item.url,
          title: item.title || item.filename,
          absPath: item.absPath || "",
          caption: "Walnut Wireless · Staged from agy",
        });
      }
      showToast({
        title: "Walnut Wireless Playing",
        detail: item.title || item.filename,
        tone: "ochre",
        actionLabel: "Radio Deck",
        onAction: () => openRadioCard(),
      });
    }
  }

  function closeContextCard() {
    appState.activeCard = null;
    appState.activeBook = null;
    appState.cardFocusIndex = 0;
    elContextDock.classList.remove("is-wide");
    elContextDock.innerHTML = "";
  }

  function getContextActionButtons() {
    return Array.from(elContextDock.querySelectorAll("[data-gp-action]"));
  }

  function setContextFocusIndex(index) {
    const actions = getContextActionButtons();
    if (!actions.length) {
      appState.cardFocusIndex = 0;
      return;
    }
    const wrapped = ((index % actions.length) + actions.length) % actions.length;
    appState.cardFocusIndex = wrapped;
    actions.forEach((btn, idx) => {
      btn.classList.toggle("is-gp-focus", idx === wrapped);
    });
  }

  function initContextFocus(preferredIndex = -1) {
    const actions = getContextActionButtons();
    if (!actions.length) {
      appState.cardFocusIndex = 0;
      return;
    }
    let idx = preferredIndex;
    if (idx < 0 || idx >= actions.length) {
      idx = actions.findIndex((el) => el.hasAttribute("data-gp-primary"));
      if (idx < 0) idx = 0;
    }
    setContextFocusIndex(idx);
  }

  function moveContextFocus(delta) {
    const actions = getContextActionButtons();
    if (!actions.length) return;
    setContextFocusIndex(appState.cardFocusIndex + delta);
  }

  function activateContextPrimary() {
    const actions = getContextActionButtons();
    if (!actions.length) return false;
    const target = actions[appState.cardFocusIndex] || actions.find((el) => el.hasAttribute("data-gp-primary")) || actions[0];
    if (!target) return false;
    target.click();
    return true;
  }

  function activateContextSecondaryX() {
    const xBtn = elContextDock.querySelector("[data-gp-x]");
    if (!xBtn) return false;
    xBtn.click();
    return true;
  }

  function postRoomPatch(patch) {
    if (IS_PUBLIC_MODE) {
      if (patch && typeof patch === "object") {
        if (patch.tv && typeof patch.tv === "object") {
          appState.roomState.tv = Object.assign({}, appState.roomState.tv, patch.tv);
        }
        if (patch.workbench && typeof patch.workbench === "object") {
          appState.roomState.workbench = Object.assign({}, appState.roomState.workbench, patch.workbench);
        }
        if (patch.radio && typeof patch.radio === "object") {
          appState.roomState.radio = Object.assign({}, appState.roomState.radio, patch.radio);
        }
      }
      return Promise.resolve(null);
    }
    return fetch("/api/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }).catch(() => null);
  }

  // --- Barn TV helpers ---
  function applyTvToWorld(tv) {
    if (!tv || !world || !world.tvState) return;
    const tvs = world.tvState;
    const key = `${tv.src || ""}|${tv.title || ""}|${tv.playing !== false ? 1 : 0}|${tv.muted !== false ? 1 : 0}`;
    if (key === appState.lastTvKey) return;
    appState.lastTvKey = key;

    if (typeof tvs.setVideo === "function") {
      try {
        tvs.setVideo(
          tv.src || "",
          tv.title || "Crozier Field Reel",
          tv.caption || "Barn TV Playback",
          tv.playing !== false,
          tv.muted !== false
        );
      } catch (_) {}
    }
    if (typeof tvs.setPlaying === "function") {
      try { tvs.setPlaying(tv.playing !== false); } catch (_) {}
    }
    if (typeof tvs.setMuted === "function") {
      try { tvs.setMuted(tv.muted !== false); } catch (_) {}
    }
  }

  function getTvListKey(videos) {
    if (!Array.isArray(videos) || !videos.length) return "";
    return `${videos.length}:${videos[0].url || ""}:${videos[videos.length - 1].url || ""}`;
  }

  function updateTvFocusUi(scrollHighlighted = false) {
    if (appState.activeCard !== "tv") return;
    const actions = getContextActionButtons();
    const inActions = appState.tvFocusArea === "actions";
    actions.forEach((btn, idx) => {
      btn.classList.toggle("is-gp-focus", inActions && idx === appState.cardFocusIndex);
    });
    const rows = elContextDock.querySelectorAll(".tv-video-row[data-tv-idx]");
    if (!rows.length) return;
    appState.tvCursorIndex = clamp(appState.tvCursorIndex, 0, rows.length - 1);
    rows.forEach((row, idx) => {
      const hi = !inActions && idx === appState.tvCursorIndex;
      row.classList.toggle("is-highlighted", hi);
      if (hi && scrollHighlighted && typeof row.scrollIntoView === "function") {
        try { row.scrollIntoView({ block: "nearest", behavior: "auto" }); } catch (_) {}
      }
    });
  }

  function moveTvSelection(delta) {
    const videos = Array.isArray(appState.videos) ? appState.videos : [];
    if (!videos.length) return;
    appState.tvFocusArea = "list";
    const cur = clamp(appState.tvCursorIndex, 0, videos.length - 1);
    appState.tvCursorIndex = ((cur + delta) % videos.length + videos.length) % videos.length;
    updateTvFocusUi(true);
  }

  function syncTvRemoteCardInPlace() {
    if (appState.activeCard !== "tv") return;
    const videos = Array.isArray(appState.videos) ? appState.videos : [];
    const listEl = elContextDock.querySelector("#tv-video-list");
    if (!listEl || getTvListKey(videos) !== appState.tvRenderedListKey) {
      openTvRemoteCard(true);
      return;
    }

    const tv = appState.roomState.tv || {};
    const playing = tv.playing !== false;
    const muted = tv.muted !== false;

    const titleEl = elContextDock.querySelector(".float-card-title");
    if (titleEl) titleEl.textContent = tv.title || "Crozier Run Feed";
    const metaEl = elContextDock.querySelector(".float-card-meta");
    if (metaEl && tv.caption) metaEl.textContent = tv.caption;

    const playBtn = elContextDock.querySelector("#tv-play-btn");
    if (playBtn) {
      playBtn.classList.toggle("is-active", playing);
      playBtn.textContent = playing ? "Pause" : "Play";
    }
    const muteBtn = elContextDock.querySelector("#tv-mute-btn");
    if (muteBtn) {
      muteBtn.innerHTML = `<span class="gp-badge gp-x">X</span>${muted ? "Unmute" : "Mute"}`;
    }

    const rows = listEl.querySelectorAll(".tv-video-row[data-tv-idx]");
    rows.forEach((row) => {
      const idx = Number(row.getAttribute("data-tv-idx"));
      const v = videos[idx];
      const sel = Boolean(v && v.url === tv.src);
      row.classList.toggle("is-selected", sel);
      let badge = row.querySelector(".tv-video-badge");
      if (sel && !badge) {
        badge = document.createElement("span");
        badge.className = "tv-video-badge";
        badge.textContent = "Playing";
        const sizeEl = row.querySelector(".tv-video-size");
        if (sizeEl) row.insertBefore(badge, sizeEl);
        else row.appendChild(badge);
      } else if (!sel && badge) {
        badge.remove();
      }
    });

    updateTvFocusUi(false);
  }

  function selectTvVideoByIndex(videoIdx, { syncCursor = true } = {}) {
    const videos = Array.isArray(appState.videos) ? appState.videos : [];
    if (!videos.length) return;
    const idx = ((videoIdx % videos.length) + videos.length) % videos.length;
    const v = videos[idx];
    if (!v || !v.url) return;
    const title = v.title || v.filename || "Crozier Run Video";
    const nextTv = Object.assign({}, appState.roomState.tv, {
      src: v.url,
      title,
      caption: "Selected from Barn TV Remote",
      playing: true,
    });
    appState.tvLastLocalMutationTs = performance.now();
    appState.roomState.tv = nextTv;
    appState.lastTvKey = "";
    applyTvToWorld(nextTv);
    postRoomPatch({ tv: { src: v.url, title, caption: nextTv.caption, playing: true } });
    if (syncCursor) {
      appState.tvCursorIndex = idx;
      appState.tvFocusArea = "list";
    }
    if (appState.activeCard === "tv") {
      syncTvRemoteCardInPlace();
      if (syncCursor) updateTvFocusUi(true);
    }
  }

  function stepTvVideo(delta) {
    const videos = Array.isArray(appState.videos) ? appState.videos : [];
    if (!videos.length) return;
    const curSrc = (appState.roomState.tv && appState.roomState.tv.src) || "";
    let curIdx = videos.findIndex((v) => v.url === curSrc);
    if (curIdx < 0) curIdx = 0;
    selectTvVideoByIndex(curIdx + delta, { syncCursor: true });
  }

  function openTvRemoteCard(preserveFocus = false) {
    const prevFocus = preserveFocus ? appState.cardFocusIndex : -1;
    const prevListEl = preserveFocus ? elContextDock.querySelector("#tv-video-list") : null;
    const prevScrollTop = prevListEl ? prevListEl.scrollTop : -1;
    appState.activeCard = "tv";
    elContextDock.classList.remove("is-wide");
    const tv = appState.roomState.tv || {};
    const playing = tv.playing !== false;
    const muted = tv.muted !== false;
    const videos = Array.isArray(appState.videos) ? appState.videos : [];
    appState.tvRenderedListKey = getTvListKey(videos);

    const playingIdx = videos.findIndex((v) => v.url === tv.src);
    if (!preserveFocus) {
      appState.tvCursorIndex = playingIdx >= 0 ? playingIdx : 0;
      appState.tvFocusArea = videos.length ? "list" : "actions";
    } else if (videos.length) {
      appState.tvCursorIndex = clamp(appState.tvCursorIndex, 0, videos.length - 1);
    }

    const rowsHtml = videos.length
      ? videos
          .map((v, idx) => {
            const isSel = v.url === tv.src;
            const sel = isSel ? " is-selected" : "";
            const hi = appState.tvFocusArea === "list" && idx === appState.tvCursorIndex ? " is-highlighted" : "";
            const size = v.sizeMb ? `${v.sizeMb} MB` : "";
            return `
              <button type="button" class="tv-video-row${sel}${hi}" data-tv-idx="${idx}">
                <span class="tv-video-name">${escapeHtml(v.title || v.filename)}</span>
                ${isSel ? `<span class="tv-video-badge">Playing</span>` : ""}
                ${size ? `<span class="tv-video-size">${escapeHtml(size)}</span>` : ""}
              </button>
            `;
          })
          .join("")
      : `<div class="edition-empty">No run videos found in /home/sam/Crozier/run-videos/</div>`;

    elContextDock.innerHTML = `
      <div class="float-card">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">Barn TV</div>
            <div class="float-card-title">${escapeHtml(tv.title || "Crozier Run Feed")}</div>
            ${tv.caption ? `<div class="float-card-meta">${escapeHtml(tv.caption)}</div>` : ""}
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close TV remote">×</button>
        </div>

        <div class="float-controls">
          <button type="button" class="pill-action ${playing ? "is-active" : ""}" id="tv-play-btn" data-gp-action>${playing ? "Pause" : "Play"}</button>
          <button type="button" class="pill-action" id="tv-mute-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span>${muted ? "Unmute" : "Mute"}</button>
          <button type="button" class="pill-action is-primary" id="tv-expand-btn" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span>Theatre Expand</button>
        </div>

        <div class="tv-select-wrap">
          <div class="tv-select-label">
            <span>Run videos (${videos.length})</span>
            <span class="gp-only-hint"><span class="gp-badge gp-dpad">↕</span> Browse · <span class="gp-badge gp-a">A</span> Play</span>
          </div>
          <div class="tv-video-list" id="tv-video-list">${rowsHtml}</div>
        </div>

        <div class="card-gp-hint gp-only-hint">
          <span><span class="gp-badge gp-dpad">↕</span> Browse</span>
          <span><span class="gp-badge gp-dpad">↔</span> Actions</span>
          <span><span class="gp-badge gp-a">A</span> Play / Expand</span>
          <span><span class="gp-badge gp-b">B</span> Close</span>
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);

    elContextDock.querySelector("#tv-play-btn").addEventListener("click", () => {
      const nextPlaying = !(appState.roomState.tv.playing !== false);
      appState.tvLastLocalMutationTs = performance.now();
      appState.roomState.tv.playing = nextPlaying;
      if (world.tvState && typeof world.tvState.togglePlay === "function") {
        world.tvState.togglePlay();
      } else {
        appState.lastTvKey = "";
        applyTvToWorld(appState.roomState.tv);
      }
      postRoomPatch({ tv: { playing: nextPlaying } });
      syncTvRemoteCardInPlace();
    });

    elContextDock.querySelector("#tv-mute-btn").addEventListener("click", () => {
      const nextMuted = !(appState.roomState.tv.muted !== false);
      appState.tvLastLocalMutationTs = performance.now();
      appState.roomState.tv.muted = nextMuted;
      if (world.tvState && typeof world.tvState.toggleMute === "function") {
        world.tvState.toggleMute();
      } else {
        appState.lastTvKey = "";
        applyTvToWorld(appState.roomState.tv);
      }
      postRoomPatch({ tv: { muted: nextMuted } });
      syncTvRemoteCardInPlace();
    });

    elContextDock.querySelector("#tv-expand-btn").addEventListener("click", () => {
      const cur = appState.roomState.tv || {};
      if (!cur.src) {
        showToast({ title: "Barn TV", detail: "No video selected yet.", tone: "ochre" });
        return;
      }
      openVideoLightbox(cur);
    });

    elContextDock.querySelectorAll(".tv-video-row[data-tv-idx]").forEach((row) => {
      row.addEventListener("click", () => {
        const idx = Number(row.getAttribute("data-tv-idx"));
        if (!Number.isNaN(idx)) selectTvVideoByIndex(idx, { syncCursor: true });
      });
    });

    const newListEl = elContextDock.querySelector("#tv-video-list");
    if (prevScrollTop >= 0 && newListEl) {
      newListEl.scrollTop = prevScrollTop;
    } else {
      const targetRow =
        elContextDock.querySelector(".tv-video-row.is-highlighted") ||
        elContextDock.querySelector(".tv-video-row.is-selected");
      if (targetRow && typeof targetRow.scrollIntoView === "function") {
        try { targetRow.scrollIntoView({ block: "nearest", behavior: "auto" }); } catch (_) {}
      }
    }

    initContextFocus(prevFocus);
    updateTvFocusUi(false);
  }

  // --- Crozier Edition, Bookshelf & Reading Table Selector Cards ---
  function getLatestEdition() {
    const list = appState.bookshelf || [];
    return list.find((b) => b.isCrozierEdition) || list[0] || null;
  }

  function getFilteredEditions(filter = appState.selectorFilter) {
    const all = Array.isArray(appState.bookshelf) ? appState.bookshelf : [];
    const editions = all.filter((b) => b && b.isCrozierEdition);
    const crozier = all.filter((b) => b && (b.wing === "crozier" || !b.wing));
    const personal = all.filter((b) => b && (b.wing === "house" || b.wing === "docs"));
    const counts = {
      editionsCount: editions.length,
      crozierCount: crozier.length,
      personalCount: personal.length,
      allCount: all.length,
    };
    if (filter === "editions" && editions.length > 0) {
      return Object.assign({ list: editions, effectiveFilter: "editions" }, counts);
    }
    if (filter === "crozier" && crozier.length > 0) {
      return Object.assign({ list: crozier, effectiveFilter: "crozier" }, counts);
    }
    if (filter === "personal" && personal.length > 0) {
      return Object.assign({ list: personal, effectiveFilter: "personal" }, counts);
    }
    return Object.assign({ list: all, effectiveFilter: "all" }, counts);
  }

  function getSelectedEdition() {
    const { list } = getFilteredEditions(appState.selectorFilter);
    if (!list.length) return null;
    const idx = clamp(appState.selectorIndex, 0, list.length - 1);
    return list[idx] || list[0] || null;
  }

  function selectEditionIndex(nextIndex, scroll = true) {
    const { list } = getFilteredEditions(appState.selectorFilter);
    if (!list.length) return;
    const wrapped = ((nextIndex % list.length) + list.length) % list.length;
    appState.selectorIndex = wrapped;
    const rows = elContextDock.querySelectorAll(".edition-row[data-edition-idx]");
    rows.forEach((row, idx) => {
      const sel = idx === wrapped;
      row.classList.toggle("is-selected", sel);
      row.setAttribute("aria-selected", String(sel));
      if (sel && scroll && typeof row.scrollIntoView === "function") {
        try { row.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (_) {}
      }
    });
  }

  function moveEditionSelection(delta) {
    selectEditionIndex(appState.selectorIndex + delta, true);
  }

  function setSelectorFilter(nextFilter) {
    const counts = getFilteredEditions("all");
    let resolved = "all";
    if (nextFilter === "editions" && counts.editionsCount > 0) resolved = "editions";
    else if (nextFilter === "crozier" && counts.crozierCount > 0) resolved = "crozier";
    else if (nextFilter === "personal" && counts.personalCount > 0) resolved = "personal";
    if (appState.selectorFilter === resolved && appState.activeCard === "selector") return;
    appState.selectorFilter = resolved;
    appState.selectorIndex = 0;
    openEditionSelectorCard({ kicker: appState.selectorKicker, preserveIndex: false });
  }

  function toggleSelectorFilter(dirOrValue) {
    if (["editions", "crozier", "personal", "all"].includes(dirOrValue)) {
      setSelectorFilter(dirOrValue);
      return;
    }
    const order = ["editions", "crozier", "personal", "all"].filter((f) => {
      const c = getFilteredEditions("all");
      if (f === "editions") return c.editionsCount > 0;
      if (f === "crozier") return c.crozierCount > 0;
      if (f === "personal") return c.personalCount > 0;
      return true;
    });
    const cur = order.indexOf(appState.selectorFilter);
    const step = dirOrValue === -1 ? -1 : 1;
    const next = order[((cur < 0 ? 0 : cur) + step + order.length) % order.length] || "all";
    setSelectorFilter(next);
  }

  function openEditionSelectorCard(opts = {}) {
    const kicker = (opts && opts.kicker) || appState.selectorKicker || "Library Reading Table";
    appState.selectorKicker = kicker;
    appState.activeCard = "selector";
    appState.activeBook = null;
    elContextDock.classList.add("is-wide");

    const { list, effectiveFilter, editionsCount, crozierCount, personalCount, allCount } = getFilteredEditions(appState.selectorFilter);
    appState.selectorFilter = effectiveFilter;
    if (!opts.preserveIndex || appState.selectorIndex >= list.length) {
      appState.selectorIndex = clamp(appState.selectorIndex, 0, Math.max(0, list.length - 1));
    }

    const latest = getLatestEdition();
    const latestFilename = latest ? latest.filename : "";

    const rowsHtml = list.length
      ? list
          .map((book, idx) => {
            const isSel = idx === appState.selectorIndex;
            const isLatest = Boolean(latestFilename && book.filename === latestFilename);
            const isPdf = book.kind === "pdf" || String(book.filename || "").toLowerCase().endsWith(".pdf");
            const datePart = book.editionLabel || book.date || "";
            const sizePart = book.sizeKb ? `${book.sizeKb} KB` : "";
            const wingLabel = book.wing === "house" ? "House" : book.wing === "docs" ? "Docs" : "";
            return `
              <div class="edition-row${isSel ? " is-selected" : ""}" role="option" aria-selected="${isSel}" data-edition-idx="${idx}">
                <div class="edition-row-main">
                  <div class="edition-row-title">${escapeHtml(book.title || book.filename || "Document")}</div>
                  <div class="edition-row-meta">
                    ${isLatest ? `<span class="edition-badge-latest">Latest</span>` : ""}
                    ${isPdf ? `<span class="pdf-badge">PDF</span>` : ""}
                    ${wingLabel ? `<span class="edition-meta-pill">${escapeHtml(wingLabel)}</span>` : ""}
                    ${datePart ? `<span class="edition-meta-pill">${escapeHtml(datePart)}</span>` : ""}
                    ${sizePart ? `<span class="edition-meta-pill">${escapeHtml(sizePart)}</span>` : ""}
                  </div>
                </div>
                <button type="button" class="edition-row-open" data-open-edition-idx="${idx}">Open</button>
              </div>
            `;
          })
          .join("")
      : `<div class="edition-empty">No documents indexed in this Library wing yet.</div>`;

    elContextDock.innerHTML = `
      <div class="float-card is-selector">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">${escapeHtml(kicker)}</div>
            <div class="float-card-title">The Crozier Library · All Wings</div>
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close edition selector">×</button>
        </div>

        <div class="selector-tabs" role="tablist" aria-label="Library wing filter">
          <button type="button" class="selector-tab${effectiveFilter === "editions" ? " is-active" : ""}" role="tab" aria-selected="${effectiveFilter === "editions"}" data-filter="editions">
            Editions <span class="selector-tab-count">${editionsCount}</span>
          </button>
          <button type="button" class="selector-tab${effectiveFilter === "crozier" ? " is-active" : ""}" role="tab" aria-selected="${effectiveFilter === "crozier"}" data-filter="crozier">
            Crozier <span class="selector-tab-count">${crozierCount}</span>
          </button>
          ${
            personalCount > 0
              ? `<button type="button" class="selector-tab${effectiveFilter === "personal" ? " is-active" : ""}" role="tab" aria-selected="${effectiveFilter === "personal"}" data-filter="personal">
                   House &amp; Docs <span class="selector-tab-count">${personalCount}</span>
                 </button>`
              : ""
          }
          <button type="button" class="selector-tab${effectiveFilter === "all" ? " is-active" : ""}" role="tab" aria-selected="${effectiveFilter === "all"}" data-filter="all">
            All <span class="selector-tab-count">${allCount}</span>
          </button>
          <span class="gp-only-hint"><span class="gp-badge gp-dpad">◀ ▶</span></span>
        </div>

        <div class="edition-list" id="edition-selector-list" role="listbox" aria-label="Crozier editions">
          ${rowsHtml}
        </div>

        <div class="selector-footer">
          <div class="selector-footer-actions">
            <button type="button" class="pill-action is-primary" id="selector-open-btn" data-gp-action data-gp-primary>
              <span class="gp-badge gp-a">A</span> Open Edition
            </button>
            <button type="button" class="pill-action" id="selector-discuss-btn" data-gp-action data-gp-x>
              <span class="gp-badge gp-x">X</span> Discuss in agy
            </button>
            <button type="button" class="pill-action" id="selector-close-btn" data-gp-action>
              <span class="gp-badge gp-b">B</span> Close
            </button>
          </div>
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    elContextDock.querySelector("#selector-close-btn").addEventListener("click", closeContextCard);

    elContextDock.querySelectorAll(".selector-tab[data-filter]").forEach((tab) => {
      tab.addEventListener("click", () => {
        setSelectorFilter(tab.getAttribute("data-filter"));
      });
    });

    elContextDock.querySelectorAll(".edition-row[data-edition-idx]").forEach((row) => {
      const idx = Number(row.getAttribute("data-edition-idx"));
      row.addEventListener("click", (e) => {
        if (e.target && e.target.closest && e.target.closest("[data-open-edition-idx]")) return;
        selectEditionIndex(idx, false);
      });
      row.addEventListener("dblclick", () => {
        selectEditionIndex(idx, false);
        const book = list[idx];
        if (book) openEditionReader(book);
      });
    });

    elContextDock.querySelectorAll("[data-open-edition-idx]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.getAttribute("data-open-edition-idx"));
        selectEditionIndex(idx, false);
        const book = list[idx];
        if (book) openEditionReader(book);
      });
    });

    elContextDock.querySelector("#selector-open-btn").addEventListener("click", () => {
      const book = getSelectedEdition();
      if (book) openEditionReader(book);
    });

    elContextDock.querySelector("#selector-discuss-btn").addEventListener("click", () => {
      const book = getSelectedEdition();
      if (!book) return;
      const title = book.title || book.filename || "this edition";
      openAgyDiscuss(`Let's discuss "${title}" `);
    });

    const selectedRow = elContextDock.querySelector(".edition-row.is-selected");
    if (selectedRow && typeof selectedRow.scrollIntoView === "function") {
      try { selectedRow.scrollIntoView({ block: "nearest", behavior: "auto" }); } catch (_) {}
    }

    initContextFocus(0);
  }


  function openBookCard(book) {
    if (!book) {
      openEditionSelectorCard({ kicker: "Crozier Bookshelf" });
      return;
    }
    appState.activeCard = "book";
    appState.activeBook = book;
    elContextDock.classList.remove("is-wide");
    const metaParts = [book.editionLabel || book.date, book.sizeKb ? `${book.sizeKb} KB` : ""].filter(Boolean);

    elContextDock.innerHTML = `
      <div class="float-card">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">${book.isCrozierEdition ? "Crozier Edition" : "Barn Library"}</div>
            <div class="float-card-title">${escapeHtml(book.title || book.filename || "Crozier Edition")}</div>
            ${metaParts.length ? `<div class="float-card-meta">${escapeHtml(metaParts.join(" · "))}</div>` : ""}
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close edition card">×</button>
        </div>

        <div class="float-controls">
          ${
            book.url
              ? `<button type="button" class="pill-action is-primary" id="book-open-btn" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> Open Edition</button>`
              : ""
          }
          <button type="button" class="pill-action" id="book-discuss-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Discuss in agy</button>
          <button type="button" class="pill-action" id="book-browse-btn" data-gp-action>All Editions</button>
        </div>

        <div class="card-gp-hint gp-only-hint">
          <span>Press <span class="gp-badge gp-a">A</span> again to read</span>
          <span><span class="gp-badge gp-dpad">↔</span> Actions</span>
          <span><span class="gp-badge gp-b">B</span> Close</span>
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);

    const openBtn = elContextDock.querySelector("#book-open-btn");
    if (openBtn) {
      openBtn.addEventListener("click", () => openEditionReader(book));
    }

    elContextDock.querySelector("#book-discuss-btn").addEventListener("click", () => {
      const title = book.title || book.filename || "this edition";
      openAgyDiscuss(`Let's discuss "${title}" `);
    });

    elContextDock.querySelector("#book-browse-btn").addEventListener("click", () => {
      openEditionSelectorCard({ kicker: "Crozier Bookshelf" });
    });

    initContextFocus(-1);
  }

  // --- Turntable Deck Card ---
  function openTurntableCard(preserveFocus = false) {
    const prevFocus = preserveFocus ? appState.cardFocusIndex : -1;
    appState.activeCard = "turntable";
    elContextDock.classList.remove("is-wide");
    const a = window.CrozierAudio ? window.CrozierAudio.getState() : null;
    if (!a) return;

    const playerTag = a.player ? ` · ${a.player}` : "";
    const kicker = a.isRemote
      ? `TIDAL / System Media${playerTag} · Live MPRIS`
      : "Walnut Turntable · 33⅓ RPM";
    const subMeta = a.isRemote
      ? ([a.artist, a.album].filter(Boolean).join(" · ") || "Controlling live Ubuntu MPRIS media player")
      : ([a.artist, a.album].filter(Boolean).join(" · ") + " · Tip: start a track in TIDAL to link live controls");

    const coverThumbHtml = a.artUrl
      ? `<img src="${escapeHtml(a.artUrl)}" alt="Album cover" style="width:58px;height:58px;border-radius:8px;object-fit:cover;flex:0 0 58px;border:1px solid rgba(255,255,255,0.16);box-shadow:0 4px 12px rgba(0,0,0,0.35);" />`
      : "";

    elContextDock.innerHTML = `
      <div class="float-card">
        <div class="float-card-head">
          <div style="display:flex;align-items:center;gap:12px;min-width:0;">
            ${coverThumbHtml}
            <div style="min-width:0;">
              <div class="float-card-kicker">${escapeHtml(kicker)}</div>
              <div class="float-card-title">${escapeHtml(a.title || "Vinyl Deck")}</div>
              <div class="float-card-meta">${escapeHtml(subMeta)}</div>
            </div>
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close turntable deck">×</button>
        </div>

        <div class="float-controls">
          <button type="button" class="pill-action" id="deck-prev-btn" data-gp-action><span class="gp-badge gp-dpad">LB</span>${a.isRemote ? "Prev Track" : "Prev LP"}</button>
          <button type="button" class="pill-action is-primary" id="deck-play-btn" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span>${a.playing ? "Pause" : "Play"}</button>
          <button type="button" class="pill-action" id="deck-next-btn" data-gp-action><span class="gp-badge gp-dpad">RB</span>${a.isRemote ? "Next Track" : "Next LP"}</button>
          <button type="button" class="pill-action" id="deck-mute-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span>${a.muted ? "Unmute" : "Mute"}</button>
          ${
            a.isRemote
              ? `<button type="button" class="pill-action" id="deck-vol-down" data-gp-action>Vol −</button>
                 <button type="button" class="pill-action" id="deck-vol-up" data-gp-action>Vol +</button>
                 <button type="button" class="pill-action" id="deck-src-btn" data-gp-action>Local Vinyl</button>`
              : `<button type="button" class="pill-action" id="deck-tidal-btn" data-gp-action>Control TIDAL</button>`
          }
        </div>

        <div class="card-gp-hint gp-only-hint">
          <span><span class="gp-badge gp-dpad">LB / RB</span> ${a.isRemote ? "Prev/Next Track" : "Prev/Next LP"}</span>
          <span><span class="gp-badge gp-dpad">↔</span> Select</span>
          <span><span class="gp-badge gp-a">A</span> Press</span>
          <span><span class="gp-badge gp-b">B</span> Close</span>
        </div>
      </div>
    `;

    const runAudio = (promise) => {
      Promise.resolve(promise).then((res) => {
        if (res && res.ok === false && res.error) {
          showToast({ title: "Media Control", body: res.error, tone: "ochre" });
        }
      });
    };

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    elContextDock.querySelector("#deck-prev-btn").addEventListener("click", () => runAudio(window.CrozierAudio.prevRecord()));
    elContextDock.querySelector("#deck-play-btn").addEventListener("click", () => runAudio(window.CrozierAudio.togglePlay()));
    elContextDock.querySelector("#deck-next-btn").addEventListener("click", () => runAudio(window.CrozierAudio.nextRecord()));
    elContextDock.querySelector("#deck-mute-btn").addEventListener("click", () => runAudio(window.CrozierAudio.toggleMute()));

    const vDown = elContextDock.querySelector("#deck-vol-down");
    if (vDown) vDown.addEventListener("click", () => runAudio(window.CrozierAudio.controlRemote("vol-down")));
    const vUp = elContextDock.querySelector("#deck-vol-up");
    if (vUp) vUp.addEventListener("click", () => runAudio(window.CrozierAudio.controlRemote("vol-up")));
    const srcBtn = elContextDock.querySelector("#deck-src-btn");
    if (srcBtn) srcBtn.addEventListener("click", () => window.CrozierAudio.toggleSource());
    const tidalBtn = elContextDock.querySelector("#deck-tidal-btn");
    if (tidalBtn) {
      tidalBtn.addEventListener("click", () => runAudio(window.CrozierAudio.controlRemote("play-pause")));
    }

    initContextFocus(prevFocus);
  }

  function openStoryNoteCard(meta) {
    appState.activeCard = "story_note";
    elContextDock.classList.remove("is-wide");
    const title = meta.title || meta.label || "Wye Valley Field Note";
    const subtitle = meta.subtitle || "";
    const room = meta.room || "St Briavels · Cotswold Barn";
    const body = meta.body || "";
    const imageUrl = meta.imageUrl || "";

    elContextDock.innerHTML = `
      <div class="float-card story-note-card">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">${escapeHtml(room)}</div>
            <div class="float-card-title">${escapeHtml(title)}</div>
            ${subtitle ? `<div class="float-card-meta">${escapeHtml(subtitle)}</div>` : ""}
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close field note">×</button>
        </div>
        ${imageUrl ? `<img class="story-note-thumb" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" />` : ""}
        ${body ? `<p class="story-note-body">${escapeHtml(body)}</p>` : ""}
        <div class="float-controls">
          ${imageUrl ? `<button type="button" class="pill-action is-primary" id="story-note-view-btn" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> Inspect Plate</button>` : ""}
          <button type="button" class="pill-action" id="story-note-ask-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Discuss in agy</button>
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    const viewBtn = elContextDock.querySelector("#story-note-view-btn");
    if (viewBtn && imageUrl) {
      viewBtn.addEventListener("click", () => {
        openArtworkLightbox({
          title,
          subtitle: subtitle || room,
          imageUrl,
          url: imageUrl,
        });
      });
    }
    const askBtn = elContextDock.querySelector("#story-note-ask-btn");
    if (askBtn) {
      askBtn.addEventListener("click", () => {
        closeContextCard();
        setChatOpen(true);
        if (chat && typeof chat.insertText === "function") {
          chat.insertText(`[Field Note: ${title} (${room})] `);
        }
      });
    }
  }

  function openInfoCard(meta) {
    appState.activeCard = "info";
    elContextDock.classList.remove("is-wide");
    const title = meta.title || meta.label || "Barn Object";
    const sub = meta.subtitle || "";
    const specs = Array.isArray(meta.specs) ? meta.specs.slice(0, 3).join(" · ") : "";
    const modelUrl =
      meta.modelUrl ||
      (appState.roomState && appState.roomState.workbench && appState.roomState.workbench.modelUrl) ||
      "./assets/models/crozier_cad/crozier_no1_system.glb";

    elContextDock.innerHTML = `
      <div class="float-card">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">${escapeHtml(meta.type === "workbench" ? "Workshop Workbench" : "Museum Plinth")}</div>
            <div class="float-card-title">${escapeHtml(title)}</div>
            ${sub ? `<div class="float-card-meta">${escapeHtml(sub)}</div>` : ""}
            ${specs ? `<div class="float-card-meta">${escapeHtml(specs)}</div>` : ""}
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close card">×</button>
        </div>
        <div class="float-controls">
          <button type="button" class="pill-action is-primary" id="info-inspect3d-btn" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> Inspect 3D</button>
          <button type="button" class="pill-action" id="info-benchtwin-btn" data-gp-action>Bench Replay Twin</button>
          ${
            meta.hasSunshadeToggle
              ? `<button type="button" class="pill-action" id="info-sunshade-btn" data-gp-action>Toggle Sunshade</button>`
              : ""
          }
          <button type="button" class="pill-action" id="info-ask-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Ask agy</button>
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    elContextDock.querySelector("#info-inspect3d-btn").addEventListener("click", () => {
      closeContextCard();
      openInspector3D({ url: modelUrl, title });
    });
    const btBtn = elContextDock.querySelector("#info-benchtwin-btn");
    if (btBtn) {
      btBtn.addEventListener("click", () => {
        closeContextCard();
        openBenchTwin();
      });
    }
    const sunBtn = elContextDock.querySelector("#info-sunshade-btn");
    if (sunBtn) {
      sunBtn.addEventListener("click", () => {
        let visible = null;
        if (typeof meta.toggleSunshade === "function") visible = meta.toggleSunshade();
        else if (world && world.crozierMuseum && typeof world.crozierMuseum.toggleSunshade === "function") {
          visible = world.crozierMuseum.toggleSunshade();
        }
        if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(520);
        showToast({
          title: "Crozier No. 1 · Sunshade Canopy",
          detail: visible === false ? "Correx sunshade removed — optical deck exposed" : "Correx sunshade mounted — matte glare shield active",
          tone: "moss",
        });
      });
    }
    elContextDock.querySelector("#info-ask-btn").addEventListener("click", () => {
      openAgyDiscuss(`Tell me about "${title}" `);
    });

    initContextFocus(0);
  }


  // --- Walnut Wireless Radio Card (Unified Spoken Audio & BBC Radio 4 Debriefs) ---
  function updateRadioFocusUi(scrollHighlighted = false) {
    if (appState.activeCard !== "radio") return;
    const r = window.CrozierRadio ? window.CrozierRadio.getState() : null;
    const rows = elContextDock.querySelectorAll(".edition-row[data-radio-idx]");
    if (rows.length) {
      appState.radioCursorIndex = clamp(appState.radioCursorIndex, 0, rows.length - 1);
      rows.forEach((row, idx) => {
        const hi = idx === appState.radioCursorIndex;
        row.classList.toggle("is-highlighted", hi);
        if (hi && scrollHighlighted && typeof row.scrollIntoView === "function") {
          try { row.scrollIntoView({ block: "nearest", behavior: "auto" }); } catch (_) {}
        }
      });
    }
    const pBtn = elContextDock.querySelector("#radio-play-btn");
    if (pBtn && r) {
      const target = r.tracks && r.tracks[appState.radioCursorIndex];
      const onCurrent = !target || (r.currentTrack && r.currentTrack.url === target.url);
      pBtn.innerHTML = `<span class="gp-badge gp-a">A</span> ${onCurrent ? (r.playing ? "Pause" : "Play") : "Play Selected"}`;
    }
  }

  function moveRadioSelection(delta) {
    const r = window.CrozierRadio ? window.CrozierRadio.getState() : null;
    const tracks = (r && Array.isArray(r.tracks)) ? r.tracks : [];
    if (!tracks.length) return;
    const cur = clamp(appState.radioCursorIndex, 0, tracks.length - 1);
    appState.radioCursorIndex = ((cur + delta) % tracks.length + tracks.length) % tracks.length;
    updateRadioFocusUi(true);
  }

  function activateRadioCursor() {
    const r = window.CrozierRadio ? window.CrozierRadio.getState() : null;
    if (!r) return;
    const tracks = Array.isArray(r.tracks) ? r.tracks : [];
    const target = tracks[clamp(appState.radioCursorIndex, 0, Math.max(0, tracks.length - 1))];
    if (target && (!r.currentTrack || r.currentTrack.url !== target.url)) {
      window.CrozierRadio.playTrack(target);
    } else {
      window.CrozierRadio.togglePlay();
    }
    updateRadioFocusUi(false);
  }

  function openRadioCard(preserveFocus = false) {
    const prevFocus = preserveFocus ? appState.cardFocusIndex : -1;
    appState.activeCard = "radio";
    elContextDock.classList.add("is-wide");
    const r = window.CrozierRadio ? window.CrozierRadio.getState() : null;
    if (!r) return;

    const tracks = Array.isArray(r.tracks) ? r.tracks : [];
    if (!preserveFocus) {
      const curIdx = r.currentTrack ? tracks.findIndex((t) => t.url === r.currentTrack.url) : 0;
      appState.radioCursorIndex = curIdx >= 0 ? curIdx : 0;
    } else {
      appState.radioCursorIndex = clamp(appState.radioCursorIndex, 0, Math.max(0, tracks.length - 1));
    }

    const rowsHtml = tracks.length
      ? tracks
          .map((t, idx) => {
            const isCur = r.currentTrack && r.currentTrack.url === t.url;
            const isHi = idx === appState.radioCursorIndex;
            return `
              <div class="edition-row${isCur ? " is-selected" : ""}${isHi ? " is-highlighted" : ""}" data-radio-idx="${idx}">
                <div class="edition-row-main">
                  <div class="edition-row-title">${escapeHtml(t.title || t.filename)}</div>
                  <div class="edition-row-meta">
                    ${t.isRadio4 ? `<span class="edition-badge-latest">Radio 4</span>` : ""}
                    ${t.editionLabel || t.date ? `<span class="edition-meta-pill">${escapeHtml(t.editionLabel || t.date)}</span>` : ""}
                    ${t.sizeMb ? `<span class="edition-meta-pill">${t.sizeMb} MB</span>` : ""}
                  </div>
                </div>
                <button type="button" class="edition-row-open" data-radio-play="${idx}">${isCur && r.playing ? "Playing" : isCur ? "Paused" : "Play"}</button>
              </div>
            `;
          })
          .join("")
      : `<div class="edition-empty">No spoken debriefs indexed yet in ~/Crozier/.</div>`;

    elContextDock.innerHTML = `
      <div class="float-card is-selector">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">Walnut Wireless · Spoken Debriefs &amp; Radio 4 · ${tracks.length} episode${tracks.length === 1 ? "" : "s"}</div>
            <div class="float-card-title" id="radio-card-title">${escapeHtml(r.title)}</div>
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close radio">×</button>
        </div>

        <div class="radio-progress-wrap">
          <span>${window.CrozierRadio.formatTime(r.currentTime)}</span>
          <input type="range" id="radio-scrub" min="0" max="${Math.max(1, Math.floor(r.duration || 100))}" value="${Math.floor(r.currentTime || 0)}" aria-label="Seek briefing audio" />
          <span>${r.duration ? window.CrozierRadio.formatTime(r.duration) : "--:--"}</span>
        </div>

        <div class="float-controls">
          <button type="button" class="pill-action" id="radio-back-btn" data-gp-action>-15s</button>
          <button type="button" class="pill-action is-primary" id="radio-play-btn" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> ${r.playing ? "Pause" : "Play"}</button>
          <button type="button" class="pill-action" id="radio-fwd-btn" data-gp-action>+15s</button>
          <button type="button" class="pill-action" id="radio-speed-btn" data-gp-action>${r.playbackRate.toFixed(1)}×</button>
          <button type="button" class="pill-action" id="radio-discuss-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Ask agy</button>
        </div>

        <div class="edition-list" id="radio-track-list" style="max-height:220px;margin-top:8px;">
          ${rowsHtml}
        </div>
        <div class="float-card-hint" style="margin-top:8px;font-size:11px;color:var(--glass-muted);">
          Stick / D-Pad ↑↓ Browse · A Play / Pause · LB / RB Prev / Next · ◀▶ ±15s · R3 Speed · B Close
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    elContextDock.querySelector("#radio-play-btn").addEventListener("click", () => activateRadioCursor());
    elContextDock.querySelector("#radio-back-btn").addEventListener("click", () => window.CrozierRadio.skip(-15));
    elContextDock.querySelector("#radio-fwd-btn").addEventListener("click", () => window.CrozierRadio.skip(15));
    elContextDock.querySelector("#radio-speed-btn").addEventListener("click", () => window.CrozierRadio.cycleSpeed());
    elContextDock.querySelector("#radio-discuss-btn").addEventListener("click", () => {
      const latest = window.CrozierRadio ? window.CrozierRadio.getState() : r;
      const hiTrack = latest.tracks && latest.tracks[appState.radioCursorIndex];
      const focus = hiTrack || latest.currentTrack || latest;
      openAgyDiscuss(`Regarding the spoken debrief "${focus.title || focus.filename || latest.title}" (${focus.absPath || focus.url || ""}): `);
    });
    const scrub = elContextDock.querySelector("#radio-scrub");
    if (scrub) {
      scrub.addEventListener("input", () => window.CrozierRadio.seek(Number(scrub.value)));
    }
    elContextDock.querySelectorAll("[data-radio-play], .edition-row[data-radio-idx]").forEach((el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const idx = Number(el.getAttribute("data-radio-play") ?? el.getAttribute("data-radio-idx"));
        appState.radioCursorIndex = idx;
        const tr = tracks[idx];
        if (tr) window.CrozierRadio.playTrack(tr);
        updateRadioFocusUi(false);
      });
    });

    initContextFocus(prevFocus >= 0 ? prevFocus : 1);
    updateRadioFocusUi(true);
  }

  // --- Walnut In-Tray Card (Morning Briefing Stepper for Async Agent Deliverables) ---
  async function markIntraySeen(itemId, markAll = false) {
    if (IS_PUBLIC_MODE) return;
    try {
      const res = await fetch("/api/intray/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(markAll ? { all: true } : { id: itemId }),
      });
      if (res.ok) {
        const data = await res.json();
        applyRoomData(data);
      }
    } catch (_) {}
  }

  function markIntraySeenByUrl(url) {
    if (!url || !Array.isArray(appState.intray) || !appState.intray.length) return;
    const match = appState.intray.find((it) => it && (it.url === url || (it.filename && url.endsWith("/" + it.filename))));
    if (match && match.id) {
      markIntraySeen(match.id, false);
    }
  }

  function openIntrayCard() {
    appState.activeCard = "intray";
    elContextDock.classList.add("is-wide");
    const items = Array.isArray(appState.intray) ? appState.intray : [];
    if (!items.length) {
      elContextDock.innerHTML = `
        <div class="float-card">
          <div class="float-card-head">
            <div>
              <div class="float-card-kicker">Walnut In-Tray</div>
              <div class="float-card-title">All Caught Up</div>
              <div class="float-card-meta">New Crozier editions, run videos, STLs, and debriefs will stack here automatically.</div>
            </div>
            <button type="button" class="mini-close" data-close-dock aria-label="Close In-Tray">×</button>
          </div>
        </div>
      `;
      elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
      return;
    }

    appState.intrayIndex = clamp(appState.intrayIndex, 0, items.length - 1);
    const cur = items[appState.intrayIndex];

    elContextDock.innerHTML = `
      <div class="float-card is-selector">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">Walnut In-Tray · Item ${appState.intrayIndex + 1} of ${items.length} · ${escapeHtml(cur.roomHint || "")}</div>
            <div class="float-card-title">${escapeHtml(cur.title)}</div>
            <div class="float-card-meta">
              <span class="intray-kind-badge">${escapeHtml(cur.kind)}</span>
              ${cur.date ? ` · ${escapeHtml(cur.date)}` : ""}
            </div>
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close In-Tray">×</button>
        </div>

        <div class="float-controls">
          <button type="button" class="pill-action is-primary" id="intray-open-btn" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> Open &amp; Review</button>
          <button type="button" class="pill-action" id="intray-discuss-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Discuss in agy</button>
          <button type="button" class="pill-action" id="intray-seen-btn" data-gp-action>Mark Seen</button>
          ${items.length > 1 ? `<button type="button" class="pill-action" id="intray-next-btn" data-gp-action><span class="gp-badge gp-dpad">RB</span> Next</button>` : ""}
          <button type="button" class="pill-action" id="intray-clear-btn" data-gp-action>Clear All</button>
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    elContextDock.querySelector("#intray-open-btn").addEventListener("click", () => {
      markIntraySeen(cur.id, false);
      closeContextCard();
      stageResolvedItem(cur, { keepSplit: false });
    });
    elContextDock.querySelector("#intray-discuss-btn").addEventListener("click", () => {
      markIntraySeen(cur.id, false);
      stageResolvedItem(cur, { keepSplit: true });
      openAgyDiscuss(`Reviewing In-Tray deliverable "${cur.title}" (${cur.absPath || cur.url}): `);
    });
    elContextDock.querySelector("#intray-seen-btn").addEventListener("click", () => {
      markIntraySeen(cur.id, false);
    });
    const nextBtn = elContextDock.querySelector("#intray-next-btn");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        appState.intrayIndex = (appState.intrayIndex + 1) % items.length;
        openIntrayCard();
      });
    }
    elContextDock.querySelector("#intray-clear-btn").addEventListener("click", () => {
      markIntraySeen("", true);
      closeContextCard();
      showToast({ title: "Walnut In-Tray Cleared", detail: "Marked all current deliverables reviewed.", tone: "moss" });
    });

    initContextFocus(0);
  }


  // --- Glass Conservatory Field & Bench Easel Card ---
  function openEaselCard() {
    appState.activeCard = "easel";
    elContextDock.classList.add("is-wide");
    const c = appState.conservatory || {};
    const easel = (appState.roomState && appState.roomState.easel) || {};

    elContextDock.innerHTML = `
      <div class="float-card is-selector">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">Glass Conservatory · ${escapeHtml(c.dateLabel || "St Briavels")} · ${escapeHtml(c.localTime || "")}</div>
            <div class="float-card-title">${escapeHtml(c.seasonStage || "Field & Bench Slate")}</div>
            <div class="float-card-meta">${escapeHtml(c.phenologyNote || "")}</div>
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close easel">×</button>
        </div>

        <div class="float-card-meta" style="margin:6px 0 10px;">
          <strong>Host:</strong> ${escapeHtml(c.hostSlots || "0/4 idle")} ·
          <strong>Agents:</strong> ${c.activeAgents || 0} active ·
          <strong>Latest Bench:</strong> ${escapeHtml(c.latestBench || "—")}
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">
          <input id="easel-note-input" type="text" placeholder="Pin a short bench/field status note…" value="${escapeHtml(easel.note || "")}"
            style="width:100%;padding:7px 10px;border-radius:8px;border:1px solid var(--glass-border);background:rgba(10,24,38,0.72);color:var(--paper);font-family:var(--font-ui);font-size:13px;" />
          <input id="easel-cam-input" type="text" placeholder="Optional Jetson / bench camera snapshot URL (http://…)" value="${escapeHtml(easel.cameraUrl || "")}"
            style="width:100%;padding:7px 10px;border-radius:8px;border:1px solid var(--glass-border);background:rgba(10,24,38,0.72);color:var(--paper);font-family:var(--font-ui);font-size:12px;" />
        </div>

        <div class="float-controls">
          <button type="button" class="pill-action is-primary" id="easel-save-btn" data-gp-action data-gp-primary>Update Easel</button>
          <button type="button" class="pill-action" id="easel-ask-btn" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Discuss Field Status</button>
        </div>
      </div>
    `;

    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    elContextDock.querySelector("#easel-save-btn").addEventListener("click", () => {
      const note = (elContextDock.querySelector("#easel-note-input").value || "").trim();
      const cameraUrl = (elContextDock.querySelector("#easel-cam-input").value || "").trim();
      postRoomPatch({ easel: { note, cameraUrl } });
      showToast({ title: "Conservatory Easel Updated", detail: note || (cameraUrl ? "Live camera URL saved" : "Slate refreshed"), tone: "moss" });
      closeContextCard();
    });
    elContextDock.querySelector("#easel-ask-btn").addEventListener("click", () => {
      openAgyDiscuss(`Checking in from the Glass Conservatory (St Briavels · ${c.seasonStage || ""} · latest bench: ${c.latestBench || ""}): `);
    });

    initContextFocus(0);
  }

  // --- Room 6: Fabrication Bay Contextual Cards (Real Local Sheets, CAD, PCB Plates & Sign-Off Airlock) ---
  function openBookByRelUrl(relUrl, fallbackTitle) {
    const match = (appState.bookshelf || []).find(
      (b) => b && (b.url === relUrl || (b.url && b.url.endsWith(relUrl)))
    );
    openEditionReader(
      match || {
        url: relUrl,
        title: fallbackTitle || relUrl.split("/").pop(),
        filename: relUrl.split("/").pop(),
        absPath: relUrl.replace("/media/crozier/", "/home/sam/Crozier/"),
      }
    );
  }

  function openFabricationCard(kind, meta = {}) {
    exitPointerLockIfNeeded();
    appState.activeCard = `fab_${kind}`;

    if (kind === "plywood") {
      elContextDock.innerHTML = `
        <div class="float-card">
          <div class="float-card-head">
            <div>
              <div class="float-card-kicker">Room 6 · Fabrication Bay · Birch-Ply Rack</div>
              <div class="float-card-title">12 mm Birch-Ply Drive Mule</div>
              <div class="float-card-meta">Flat-pack nesting build sheet &amp; full 3D plywood chassis assembly</div>
            </div>
            <button type="button" class="mini-close" data-close-dock aria-label="Close">×</button>
          </div>
          <div class="float-controls">
            <button type="button" class="pill-action is-primary" id="fab-ply-sheet" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> Open Build Sheet</button>
            <button type="button" class="pill-action" id="fab-ply-3d" data-gp-action>Inspect 3D Mule</button>
            <button type="button" class="pill-action" id="fab-ply-ask" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Ask agy</button>
          </div>
        </div>
      `;
      elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
      elContextDock.querySelector("#fab-ply-sheet").addEventListener("click", () => {
        closeContextCard();
        openBookByRelUrl("/media/crozier/crozier_plywood_chassis_build_sheet.html", "Crozier Plywood Chassis Build Sheet");
      });
      elContextDock.querySelector("#fab-ply-3d").addEventListener("click", () => {
        closeContextCard();
        openInspector3D({
          url: "./assets/models/crozier_cad/crozier_plywood_mule.glb",
          title: "Crozier Plywood Mule · Full CAD",
        });
      });
      elContextDock.querySelector("#fab-ply-ask").addEventListener("click", () => {
        openAgyDiscuss("[Fabrication Bay · 12mm Birch-Ply Drive Mule] Regarding crozier_plywood_chassis_build_sheet.html: ");
      });
      initContextFocus(0);
      return;
    }

    if (kind === "pcb") {
      elContextDock.innerHTML = `
        <div class="float-card">
          <div class="float-card-head">
            <div>
              <div class="float-card-kicker">Room 6 · Fabrication Bay · Electronics Bench</div>
              <div class="float-card-title">Arbiter PCB Rev F.2.1 · Bring-Up</div>
              <div class="float-card-meta">UBEC-8A 6.00 V check · 6.75–7.11 V crowbar · Top/Bottom Gerber renders</div>
            </div>
            <button type="button" class="mini-close" data-close-dock aria-label="Close">×</button>
          </div>
          <div class="float-controls">
            <button type="button" class="pill-action is-primary" id="fab-pcb-bringup" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> A4 Bring-Up Sheet</button>
            <button type="button" class="pill-action" id="fab-pcb-plates" data-gp-action>PCB Plates (Crit Wall)</button>
            <button type="button" class="pill-action" id="fab-pcb-3d" data-gp-action>3D PCB</button>
            <button type="button" class="pill-action" id="fab-pcb-companion" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Bench Companion</button>
          </div>
        </div>
      `;
      elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
      elContextDock.querySelector("#fab-pcb-bringup").addEventListener("click", () => {
        closeContextCard();
        openBookByRelUrl("/media/crozier/crozier_bench_bringup_a4.html", "Crozier Bench Bring-Up A4 Checklist");
      });
      elContextDock.querySelector("#fab-pcb-plates").addEventListener("click", () => {
        closeContextCard();
        openCritWall({
          pins: [
            {
              url: "./assets/fab/crozier_surge_master_3000_top.png",
              title: "Arbiter Rev F.2.1 · Top Copper & Silk",
              absPath: "/home/sam/Crozier/gate2_order_pack/crozier_surge_master_3000_top.png",
            },
            {
              url: "./assets/fab/crozier_surge_master_3000_bottom.png",
              title: "Arbiter Rev F.2.1 · Bottom Copper & Silk",
              absPath: "/home/sam/Crozier/gate2_order_pack/crozier_surge_master_3000_bottom.png",
            },
          ],
          mode: "side",
        });
      });
      elContextDock.querySelector("#fab-pcb-3d").addEventListener("click", () => {
        closeContextCard();
        openInspector3D({
          url: "./assets/models/crozier_cad/bb_arbiter_pcb.glb",
          title: "Arbiter PCB Rev F.2.1",
        });
      });
      elContextDock.querySelector("#fab-pcb-companion").addEventListener("click", () => {
        closeContextCard();
        openBookByRelUrl("./bench.html", "Hands-Free Garage & Bench Companion");
      });
      initContextFocus(0);
      return;
    }

    if (kind === "bom") {
      const sum = (world && world.fabBay && world.fabBay.getBomSummary && world.fabBay.getBomSummary()) || {};
      const skuTxt = sum.skuCount ? `${sum.skuCount} verified SKUs · ${sum.safetyCount} safety-critical fuses/TVS/relays · ${sum.unitCount} total parts` : "Reading gate2_order_pack/tme_eu_option_c_plus_bom.csv…";
      elContextDock.innerHTML = `
        <div class="float-card">
          <div class="float-card-head">
            <div>
              <div class="float-card-kicker">Room 6 · Fabrication Bay · Oak Parts Trays</div>
              <div class="float-card-title">Gate 2 · Option C+ Real BOM</div>
              <div class="float-card-meta">${escapeHtml(skuTxt)}</div>
            </div>
            <button type="button" class="mini-close" data-close-dock aria-label="Close">×</button>
          </div>
          <div class="float-controls">
            <button type="button" class="pill-action is-primary" id="fab-bom-checkout" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> Quick Checkout Card</button>
            <button type="button" class="pill-action" id="fab-bom-audit" data-gp-action>Live Carts Audit</button>
            <button type="button" class="pill-action" id="fab-bom-ask" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Check BOM in agy</button>
          </div>
        </div>
      `;
      elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
      elContextDock.querySelector("#fab-bom-checkout").addEventListener("click", () => {
        closeContextCard();
        openBookByRelUrl("./assets/fab/Gate2_Quick_Checkout_Card.html", "Gate 2 Quick Checkout Card");
      });
      elContextDock.querySelector("#fab-bom-audit").addEventListener("click", () => {
        closeContextCard();
        openBookByRelUrl("/media/crozier/Crozier_Gate2_Live_Carts_Audit_2026-12-05.html", "Gate 2 Live Carts Audit");
      });
      elContextDock.querySelector("#fab-bom-ask").addEventListener("click", () => {
        openAgyDiscuss("[Fabrication Bay · Gate 2 BOM Trays] Checking /home/sam/Crozier/gate2_order_pack/tme_eu_option_c_plus_bom.csv: ");
      });
      initContextFocus(0);
      return;
    }

    // Default: Brass Sign-Off Lectern (3-Layer Adversarial Hardware Review Gate)
    elContextDock.innerHTML = `
      <div class="float-card" style="max-width:540px;">
        <div class="float-card-head">
          <div>
            <div class="float-card-kicker">Room 6 · Brass Sign-Off Lectern · 3-Layer Hardware Gate</div>
            <div class="float-card-title">Print &amp; Order Release Airlock</div>
            <div class="float-card-meta">Builder Artefact → Independent Opus 5.5 Auditor → Physical Invariants</div>
          </div>
          <button type="button" class="mini-close" data-close-dock aria-label="Close">×</button>
        </div>
        <div class="float-card-meta" style="margin:6px 0 10px;line-height:1.55;">
          <div><strong style="color:#a7d176;">✓</strong> <strong>58 V DC Fuses:</strong> Littelfuse 0997xxx MINI only (never 32 V automotive)</div>
          <div><strong style="color:#a7d176;">✓</strong> <strong>UBEC-8A Rail:</strong> Verify 6.00 V ± 0.10 V unloaded before plugging servos</div>
          <div><strong style="color:#a7d176;">✓</strong> <strong>Drive Pack:</strong> Genuine XT90-S anti-spark + SW80 contactor + 1.5KE51A</div>
          <div><strong style="color:#a7d176;">✓</strong> <strong>Print Envelope:</strong> Every Cutter v2.3 STL checked ≤ 180 mm A1 mini cube</div>
          <div><strong style="color:#a7d176;">✓</strong> <strong>Blade Safety:</strong> No auto-close on E-stop; live actuation stays wired teleop only</div>
        </div>
        <div class="float-controls">
          <button type="button" class="pill-action is-primary" id="fab-so-audit" data-gp-action data-gp-primary><span class="gp-badge gp-a">A</span> Open Gate 2 Audit</button>
          <button type="button" class="pill-action" id="fab-so-a1" data-gp-action>180mm STL Check</button>
          <button type="button" class="pill-action" id="fab-so-opus" data-gp-action data-gp-x><span class="gp-badge gp-x">X</span> Run Opus Audit → agy</button>
        </div>
      </div>
    `;
    elContextDock.querySelector("[data-close-dock]").addEventListener("click", closeContextCard);
    elContextDock.querySelector("#fab-so-audit").addEventListener("click", () => {
      closeContextCard();
      openBookByRelUrl("/media/crozier/Crozier_Gate2_Live_Carts_Audit_2026-12-05.html", "Gate 2 Live Carts Audit");
    });
    elContextDock.querySelector("#fab-so-a1").addEventListener("click", () => {
      closeContextCard();
      const firstStl = (appState.models || []).find((m) => String(m.url || "").toLowerCase().includes(".stl"));
      openInspector3D({
        url: (firstStl && firstStl.url) || "/media/crozier/cutter_v22_to_print/head_clamp_plate.stl",
        title: (firstStl && firstStl.title) || "Head Clamp Plate (STL)",
        showA1Mini: true,
      });
    });
    elContextDock.querySelector("#fab-so-opus").addEventListener("click", () => {
      openAgyDiscuss("[Brass Sign-Off Lectern · Layer 2 Adversarial Review Gate] Run an independent Claude Opus 5.5 audit (ask-opus) on the latest hardware / order release pack before I click buy or print: ");
    });
    initContextFocus(0);
  }

  // --- Xbox All-HQ Quick Menu (View Button from Any Room) ---
  function getQuickMenuItems() {
    const items = [];
    const st = appState.roomState && appState.roomState.stage;
    const stops = st && Array.isArray(st.stops) ? st.stops : [];
    if (stops.length) {
      const idx = clamp(appState.stageActiveIdx, 0, stops.length - 1);
      items.push({
        id: "stage",
        title: `Show & Tell · ${st.title || stops[idx].title || "Walkthrough"}`,
        meta: `Stop ${idx + 1}/${stops.length} · ${stops[idx].room || ""}`,
        run: () => { closeContextCard(); goToStageStop(idx); },
      });
    }
    const intrayN = (appState.intray || []).length;
    items.push({
      id: "new_thread",
      title: "+ New agy Thread",
      meta: "Spin up a fresh live agy session (or press Menu / LT+RB in Chat)",
      run: () => {
        closeContextCard();
        chat.startNewThread();
      },
    });
    items.push({
      id: "intray",
      title: "Walnut In-Tray",
      meta: intrayN ? `${intrayN} new deliverable${intrayN === 1 ? "" : "s"} waiting` : "All caught up",
      run: () => openIntrayCard(),
    });
    const r = window.CrozierRadio ? window.CrozierRadio.getState() : { tracks: [], playing: false, title: "" };
    items.push({
      id: "radio",
      title: "Walnut Wireless · Spoken Debriefs & Radio 4",
      meta: r.playing ? `Playing · ${r.title}` : `${(r.tracks || []).length} spoken tracks`,
      run: () => openRadioCard(),
    });
    items.push({
      id: "library",
      title: "The Crozier Library · All Wings",
      meta: `${(appState.bookshelf || []).length} docs (Editions, Crozier, House & Docs PDFs)`,
      run: () => openEditionSelectorCard({ kicker: "Crozier Library" }),
    });
    items.push({
      id: "critwall",
      title: "Foundry Crit Wall · Light Table & A/B Compare",
      meta: `${(appState.images || []).length} visual plates`,
      run: () => { closeContextCard(); openCritWall(); },
    });
    items.push({
      id: "inspector3d",
      title: "3D Plinth Inspector · CAD Turntable",
      meta: `${(appState.models || []).length} GLB & STL assemblies`,
      run: () => { closeContextCard(); openInspector3D(); },
    });
    items.push({
      id: "benchtwin",
      title: "Live Bench-Run Replay Twin · 50 Hz Telemetry",
      meta: "Real SO-101 ticks.jsonl + synced wrist/tripod video",
      run: () => { closeContextCard(); openBenchTwin(); },
    });
    items.push({
      id: "benchcompanion",
      title: "Hands-Free Garage & Bench Companion",
      meta: "Zero-WebGL 20-step bring-up, voice readout & photo → Crit Wall",
      run: () => { closeContextCard(); openBookByRelUrl("./bench.html", "Hands-Free Garage & Bench Companion"); },
    });
    items.push({
      id: "tv",
      title: "Barn TV Remote & Video Theatre",
      meta: `${(appState.videos || []).length} run videos`,
      run: () => openTvRemoteCard(),
    });
    const c = appState.conservatory || {};
    items.push({
      id: "easel",
      title: "Glass Conservatory · Field & Bench Easel",
      meta: `${c.seasonStage || "St Briavels"} · ${c.hostSlots || "0/4 idle"}`,
      run: () => openEaselCard(),
    });
    items.push({
      id: "turntable",
      title: "Walnut Vinyl Turntable",
      meta: "Ambient Barn LPs",
      run: () => openTurntableCard(),
    });
    items.push({
      id: "pov_shot",
      title: "Snap 3D POV Screenshot → agy",
      meta: "Captures current view + coordinates straight into agy (Back / View button or P)",
      run: () => {
        closeContextCard();
        captureBarnViewToAgy();
      },
    });
    items.push({
      id: "helper",
      title: "Summon Main Personal Helper",
      meta: "Brings your helper into the current room",
      run: () => { closeContextCard(); summonHelperWithToast(); },
    });
    items.push({
      id: "controls_help",
      title: "Controls & Xbox Cheat Sheet",
      meta: "Full keyboard & Xbox mapping (or LT+Menu)",
      run: () => { closeContextCard(); setHelpOpen(true); },
    });
    return items;
  }

  // =========================================================================
  // FIELD FOLIO (4-TAB ICON-FIRST GAME MENU) & QUIET D-PAD COMPASS
  // =========================================================================
  const FOLIO_TABS = ["desk", "rooms", "threads", "controls"];
  const FOLIO_ICONS = {
    inbox: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>`,
    radio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg>`,
    music: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
    library: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
    video: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="14" rx="2"/><polygon points="10 8.5 15.5 11 10 13.5 10 8.5" fill="currentColor"/><line x1="8" y1="21" x2="16" y2="21"/></svg>`,
    compare: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="4" x2="12" y2="20"/><polyline points="8 9 5 12 8 15"/><polyline points="16 9 19 12 16 15"/></svg>`,
    cube3d: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 20.5 7v10L12 22 3.5 17V7L12 2z"/><polyline points="3.5 7 12 12 20.5 7"/><line x1="12" y1="12" x2="12" y2="22"/></svg>`,
    bench: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 12 19 5"/><circle cx="12" cy="12" r="2"/></svg>`,
    camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    helper: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/></svg>`,
    tour: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15 9 22 9.5 16.5 14 18.2 21 12 17.3 5.8 21 7.5 14 2 9.5 9 9 12 2"/></svg>`,
    plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    chat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
    redraw: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="14" rx="2"/><polyline points="7 9 10 12 7 15"/><line x1="13" y1="15" x2="17" y2="15"/></svg>`,
    restart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
    stop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><rect x="9" y="9" width="6" height="6" fill="currentColor"/></svg>`,
    gallery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
    snug: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="13" rx="2"/><polygon points="10 8 15 10.5 10 13 10 8" fill="currentColor"/><line x1="7" y1="20" x2="17" y2="20"/></svg>`,
    studio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="12" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="15" x2="12" y2="21"/></svg>`,
    conservatory: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`,
    mouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="6"/><line x1="12" y1="6" x2="12" y2="10"/></svg>`,
  };
  const ROOM_META = [
    { icon: "gallery", tone: "tone-ochre", desc: "Plinths, 3D hardware & Helper" },
    { icon: "snug", tone: "tone-sky", desc: "Barn TV & video theatre" },
    { icon: "library", tone: "tone-clay", desc: "Docs, PDFs, Inbox & Radio" },
    { icon: "studio", tone: "tone-moss", desc: "Agent desks & Crit Wall" },
    { icon: "conservatory", tone: "tone-moss", desc: "Field notes & bench load" },
    { icon: "cube3d", tone: "tone-ochre", desc: "A1 Mini, Ply, Arbiter PCB & Gate 2" },
  ];

  const folioState = {
    open: false,
    tab: "desk",
    index: 0,
    items: [],
    holdActive: false,
    holdStartTs: 0,
    holdFired: false,
    holdDurationMs: 800,
    holdRaf: 0,
  };

  function isFieldFolioOpen() {
    return Boolean(folioState.open && elFieldFolio && !elFieldFolio.hidden);
  }

  function flashDpadPetal(dir) {
    if (!elDpadCompass) return;
    const btn = elDpadCompass.querySelector(`[data-dpad="${dir}"]`);
    if (!btn) return;
    elDpadCompass.classList.add("is-active");
    btn.classList.add("is-lit");
    setTimeout(() => {
      btn.classList.remove("is-lit");
      elDpadCompass.classList.remove("is-active");
    }, 240);
  }

  function syncDpadCompass() {
    if (elDpadIntrayCount) {
      const n = (appState.intray || []).length;
      elDpadIntrayCount.hidden = n <= 0;
      elDpadIntrayCount.textContent = String(n);
    }
    if (elDpadRadioDot && window.CrozierRadio) {
      const rs = window.CrozierRadio.getState();
      elDpadRadioDot.hidden = !(rs && rs.playing);
    }
    if (elDpadVinylDot && window.CrozierAudio) {
      const as = window.CrozierAudio.getState();
      elDpadVinylDot.hidden = !(as && as.playing);
    }
    if (elDpadLeftBtn && elDpadLeftLabel) {
      const st = appState.roomState && appState.roomState.stage;
      const hasTour = Boolean(st && Array.isArray(st.stops) && st.stops.length && st.updatedAt !== appState.stageDismissedAt);
      elDpadLeftBtn.classList.toggle("is-tour", hasTour);
      if (hasTour) {
        const visited = appState.stageVisitedStamp === (st.updatedAt || "__visited__");
        const nextNum = visited ? ((appState.stageActiveIdx + 1) % st.stops.length) + 1 : 1;
        elDpadLeftLabel.textContent = visited && st.stops.length > 1 ? `Next ${nextNum}/${st.stops.length}` : "Tour";
      } else {
        elDpadLeftLabel.textContent = "Library";
      }
    }
  }

  function resetFolioHold(msg = "") {
    folioState.holdActive = false;
    folioState.holdStartTs = 0;
    folioState.holdFired = false;
    if (folioState.holdRaf) {
      cancelAnimationFrame(folioState.holdRaf);
      folioState.holdRaf = 0;
    }
    const fill = elFolioBody ? elFolioBody.querySelector("#folio-interrupt-fill") : null;
    if (fill) fill.style.width = "0%";
    const meta = elFolioBody ? elFolioBody.querySelector("#folio-interrupt-meta") : null;
    if (meta && msg) meta.textContent = msg;
  }

  function fireFolioInterrupt() {
    folioState.holdFired = true;
    folioState.holdActive = false;
    if (folioState.holdRaf) {
      cancelAnimationFrame(folioState.holdRaf);
      folioState.holdRaf = 0;
    }
    const fill = elFolioBody ? elFolioBody.querySelector("#folio-interrupt-fill") : null;
    if (fill) fill.style.width = "100%";
    if (chat && typeof chat.sendRaw === "function") {
      chat.sendRaw("\x1b");
    }
    showToast({
      title: "agy · Sent Esc / Stop",
      detail: "Safely confirmed via 0.8 s hold in Field Folio.",
      tone: "ochre",
      durationMs: 2400,
    });
    setTimeout(() => {
      resetFolioHold("Protected action — hold A (or click-hold) for 0.8 s to send Esc / Stop");
    }, 900);
  }

  function updateFolioHoldProgress(nowTs) {
    if (!folioState.holdActive || folioState.holdFired) return;
    const elapsed = Math.max(0, nowTs - folioState.holdStartTs);
    const pct = Math.min(100, (elapsed / folioState.holdDurationMs) * 100);
    const fill = elFolioBody ? elFolioBody.querySelector("#folio-interrupt-fill") : null;
    if (fill) fill.style.width = `${pct.toFixed(1)}%`;
    const meta = elFolioBody ? elFolioBody.querySelector("#folio-interrupt-meta") : null;
    if (meta) meta.textContent = `Holding… ${(elapsed / 1000).toFixed(1)}s / 0.8s`;
    if (pct >= 100) {
      fireFolioInterrupt();
    }
  }

  function buildViewerPinnedTools() {
    if (elLightbox.hidden) return [];
    const list = [];
    if (appState.lightboxMode === "inspector3d" && window.CrozierInspector3D && window.CrozierInspector3D.isActive()) {
      list.push(
        {
          id: "v_3d_explode",
          title: "Toggle Explode View (0% ↔ 45%)",
          meta: "Pull apart CAD sub-assemblies · also R3",
          tag: "3D Plinth",
          run: () => { closeFieldFolio(); window.CrozierInspector3D.toggleExplode(); },
        },
        {
          id: "v_3d_explode_step",
          title: "Increase Explode (+20%)",
          meta: "Step assembly separation further apart",
          tag: "3D Plinth",
          run: () => { window.CrozierInspector3D.stepExplode(0.2); showToast({ title: "3D Plinth", detail: "Stepped explode +20%", tone: "ochre", durationMs: 1400 }); },
        },
        {
          id: "v_3d_ghost",
          title: "Cycle Ghost Comparison Overlay",
          meta: "Overlay another CAD assembly in translucent wireframe",
          tag: "Ghost",
          run: () => { closeFieldFolio(); window.CrozierInspector3D.cycleGhost(1); },
        },
        {
          id: "v_3d_wire",
          title: "Toggle Wireframe Mesh",
          meta: "Inspect triangle topology · also X",
          tag: "3D Plinth",
          run: () => { closeFieldFolio(); window.CrozierInspector3D.toggleWireframe(); },
        },
        {
          id: "v_3d_pin",
          title: "Pin Center Point → agy",
          meta: "Send 3D mm coordinates & snapshot to agy · also A / ⧉",
          tag: "Send",
          run: () => { closeFieldFolio(); window.CrozierInspector3D.pinCenterToAgy(); },
        }
      );
    } else if (appState.lightboxMode === "critwall" && window.CrozierCritWall && window.CrozierCritWall.isActive()) {
      list.push(
        {
          id: "v_cw_stepb",
          title: "Next Plate B (Right Side)",
          meta: "Cycle comparison image on right side of A/B wipe",
          tag: "Crit Wall",
          run: () => { closeFieldFolio(); window.CrozierCritWall.step(1, "b"); },
        },
        {
          id: "v_cw_pickb",
          title: "Pick Plate B as Winner → agy",
          meta: "Send Plate B selection straight to agy",
          tag: "Winner B",
          run: () => { closeFieldFolio(); window.CrozierCritWall.pickWinner("b"); },
        },
        {
          id: "v_cw_picka",
          title: "Pick Plate A as Winner → agy",
          meta: "Send Plate A selection straight to agy · also ⧉",
          tag: "Winner A",
          run: () => { closeFieldFolio(); window.CrozierCritWall.pickWinner("a"); },
        },
        {
          id: "v_cw_mode",
          title: "Toggle Loupe ↔ A/B Compare",
          meta: "Switch light-table mode · also A",
          tag: "Crit Wall",
          run: () => { closeFieldFolio(); window.CrozierCritWall.toggleMode(); },
        }
      );
    } else if (appState.readerMode && appState.readerBook) {
      list.push(
        {
          id: "v_rd_quote",
          title: "Quote Current Edition → agy",
          meta: "Open Split-View discussing this document · also ⧉",
          tag: "Reader",
          run: () => { closeFieldFolio(); openAgyDiscuss(extractReaderQuote(appState.readerBook)); },
        },
        {
          id: "v_rd_radio",
          title: "Play / Pause Matching Radio 4 Debrief",
          meta: "Listen on Walnut Wireless while reading · also A",
          tag: "Radio 4",
          run: () => {
            closeFieldFolio();
            if (window.CrozierRadio) {
              const match = window.CrozierRadio.findMatchingDebrief(appState.readerBook);
              if (match) {
                const curR = window.CrozierRadio.getState();
                if (curR.url === match.url) window.CrozierRadio.togglePlay();
                else window.CrozierRadio.playTrack(match);
              }
            }
          },
        }
      );
    } else if (elLightboxMedia && elLightboxMedia.querySelector("video")) {
      list.push(
        {
          id: "v_vid_frame",
          title: "Capture Video Frame → agy",
          meta: "Freeze frame & attach PNG to agy · also ⧉",
          tag: "Video",
          run: () => {
            closeFieldFolio();
            const vid = elLightboxMedia.querySelector("video");
            if (vid) {
              if (!vid.paused) vid.pause();
              captureVideoFrameToAgy(vid, appState.activeVideoObj || appState.roomState.tv || {});
            }
          },
        },
        {
          id: "v_vid_split",
          title: "Toggle Split-View with agy",
          meta: "Watch video beside live agy · also Y",
          tag: "Split",
          run: () => { closeFieldFolio(); toggleSplitView(); },
        }
      );
    }
    return list;
  }

  function buildFolioItems(tab) {
    const items = [];
    if (tab === "desk") {
      const st = appState.roomState && appState.roomState.stage;
      if (st && Array.isArray(st.stops) && st.stops.length && st.updatedAt !== appState.stageDismissedAt) {
        items.push({
          id: "stage_tour",
          span: true,
          variant: "is-banner",
          title: `Show & Tell · ${st.title || "Guided Walkthrough"}`,
          meta: `Jump to stop ${(appState.stageActiveIdx || 0) + 1} of ${st.stops.length} (also D-Pad ←)`,
          tag: "Tour",
          tagClass: "is-ochre",
          run: () => { closeFieldFolio(); goToStageStop(appState.stageActiveIdx || 0); },
        });
      }

      const viewerTools = buildViewerPinnedTools();
      if (viewerTools.length) {
        viewerTools.forEach((vt) => {
          items.push({ ...vt, group: "This Viewer", tagClass: "is-clay" });
        });
      }

      const intrayN = (appState.intray || []).length;
      const r = window.CrozierRadio ? window.CrozierRadio.getState() : { tracks: [], playing: false, title: "" };
      const a = window.CrozierAudio ? window.CrozierAudio.getState() : { playing: false, title: "Vinyl Deck" };
      const c = appState.conservatory || {};

      items.push(
        {
          id: "intray",
          group: "Barn Tools",
          tile: true,
          icon: "inbox",
          tone: "tone-clay",
          title: "Inbox",
          meta: intrayN ? `${intrayN} unread` : "All caught up",
          tag: intrayN ? `${intrayN} new` : "↑",
          tagClass: intrayN ? "is-clay" : "",
          run: () => { closeFieldFolio(); openIntrayCard(); },
        },
        {
          id: "radio",
          group: "Barn Tools",
          tile: true,
          icon: "radio",
          tone: "tone-ochre",
          title: "Radio 4",
          meta: r.playing ? "Playing now" : `${(r.tracks || []).length} debriefs`,
          tag: r.playing ? "▶ Live" : "→",
          tagClass: r.playing ? "is-live" : "",
          run: () => { closeFieldFolio(); openRadioCard(); },
        },
        {
          id: "turntable",
          group: "Barn Tools",
          tile: true,
          icon: "music",
          tone: "tone-plum",
          title: "Music",
          meta: a.playing ? (a.title || "Playing") : "Ambient LPs",
          tag: a.playing ? "Playing" : "↓",
          tagClass: a.playing ? "is-ochre" : "",
          run: () => { closeFieldFolio(); openTurntableCard(); },
        },
        {
          id: "library",
          group: "Barn Tools",
          tile: true,
          icon: "library",
          tone: "tone-sky",
          title: "Library",
          meta: `${(appState.bookshelf || []).length} docs & PDFs`,
          tag: "←",
          run: () => { closeFieldFolio(); openEditionSelectorCard({ kicker: "Crozier Library" }); },
        },
        {
          id: "tv",
          group: "Barn Tools",
          tile: true,
          icon: "video",
          tone: "tone-sky",
          title: "Videos",
          meta: `${(appState.videos || []).length} recordings`,
          tag: "TV",
          run: () => { closeFieldFolio(); openTvRemoteCard(); },
        },
        {
          id: "critwall",
          group: "Barn Tools",
          tile: true,
          icon: "compare",
          tone: "tone-ochre",
          title: "Crit Wall",
          meta: `${(appState.images || []).length} plates · A/B`,
          tag: "A/B",
          run: () => { closeFieldFolio(); openCritWall(); },
        },
        {
          id: "inspector3d",
          group: "Barn Tools",
          tile: true,
          icon: "cube3d",
          tone: "tone-clay",
          title: "3D Models",
          meta: `${(appState.models || []).length} CAD assemblies`,
          tag: "CAD",
          run: () => { closeFieldFolio(); openInspector3D(); },
        },
        {
          id: "benchtwin",
          group: "Barn Tools",
          tile: true,
          icon: "bench",
          tone: "tone-ochre",
          title: "Bench Twin",
          meta: "50 Hz runs + video",
          tag: "Twin",
          run: () => { closeFieldFolio(); openBenchTwin(); },
        },
        {
          id: "benchcompanion",
          group: "Barn Tools",
          tile: true,
          icon: "bench",
          tone: "tone-moss",
          title: "Bench Phone",
          meta: "Bring-up + photo pin",
          tag: "Field",
          run: () => { closeFieldFolio(); openBookByRelUrl("./bench.html", "Hands-Free Garage & Bench Companion"); },
        },
        {
          id: "easel",
          group: "Barn Tools",
          tile: true,
          icon: "bench",
          tone: "tone-moss",
          title: "Field & Bench",
          meta: c.hostSlots || "0/4 idle",
          tag: "Live",
          run: () => { closeFieldFolio(); openEaselCard(); },
        },
        {
          id: "pov_shot",
          group: "Barn Tools",
          tile: true,
          icon: "camera",
          tone: "tone-clay",
          title: "Screenshot",
          meta: "POV → agy",
          tag: "⧉",
          run: () => { closeFieldFolio(); captureBarnViewToAgy(); },
        },
        {
          id: "atmosphere",
          group: "Barn Tools",
          tile: true,
          icon: "gallery",
          tone: currentAtmosphereMood === "dusk" ? "tone-ochre" : currentAtmosphereMood === "rain" || currentAtmosphereMood === "mist" ? "tone-sky" : "tone-moss",
          title: "Atmosphere",
          meta: (ATMOSPHERE_META[currentAtmosphereMood] || ATMOSPHERE_META.morning).label,
          tag: "M",
          run: () => {
            cycleAtmosphereMood({ notify: true });
            renderFieldFolio();
          },
        },
        {
          id: "soundscape",
          group: "Barn Tools",
          tile: true,
          icon: "radio",
          tone: "tone-moss",
          title: "Soundscape",
          meta: window.CrozierSoundscape && window.CrozierSoundscape.getState().enabled ? "Birdsong & footsteps On" : "Muted",
          tag: window.CrozierSoundscape && window.CrozierSoundscape.getState().enabled ? "On" : "Off",
          run: () => {
            if (window.CrozierSoundscape) {
              window.CrozierSoundscape.unlock();
              window.CrozierSoundscape.toggleEnabled();
            }
            renderFieldFolio();
          },
        },
        {
          id: "helper",
          group: "Barn Tools",
          tile: true,
          icon: "helper",
          tone: "tone-moss",
          title: "Call Helper",
          meta: "Bring to room",
          tag: "X",
          run: () => { closeFieldFolio(); summonHelperWithToast(); },
        }
      );
    } else if (tab === "rooms") {
      LANDMARKS.forEach((lm, idx) => {
        const isHere = idx === appState.activeLandmark;
        const rm = ROOM_META[idx] || { icon: "gallery", tone: "tone-sky", desc: "" };
        items.push({
          id: `room_${lm.id}`,
          tile: true,
          icon: rm.icon,
          tone: rm.tone,
          variant: isHere ? "is-here" : "",
          title: lm.label,
          meta: rm.desc,
          tag: isHere ? "Here" : `${idx + 1}`,
          tagClass: isHere ? "is-live" : "",
          run: () => {
            closeFieldFolio();
            jump(idx);
          },
        });
      });
    } else if (tab === "threads") {
      items.push({
        id: "new_thread",
        span: true,
        icon: "plus",
        tone: "tone-clay",
        variant: "is-primary",
        title: "New agy Chat",
        meta: "Start a fresh live terminal session",
        tag: "New",
        tagClass: "is-clay",
        run: () => {
          closeFieldFolio();
          const created = chat.startNewThread();
          showToast({ title: "New agy Chat", detail: created ? created.title : "Started fresh session", tone: "moss", durationMs: 2000 });
        },
      });

      const tlist = typeof chat.getThreadList === "function" ? chat.getThreadList() : [];
      tlist.forEach((t) => {
        const stateLabel = t.pinned
          ? "Main Helper · Pinned"
          : t.deskState === "needs_input"
          ? "Needs Input"
          : t.deskState === "working" || t.status === "active"
          ? "Live Chat"
          : "Open Tab";
        items.push({
          id: `th_${t.mode}_${t.id || t.key}`,
          span: true,
          icon: t.pinned ? "helper" : "chat",
          tone: t.active ? "tone-moss" : t.deskState === "needs_input" ? "tone-clay" : "tone-sky",
          thread: t,
          title: t.title,
          meta: t.active ? `${stateLabel} · Open now` : stateLabel,
          tag: t.active ? "Active" : t.pinned ? "Pinned" : "",
          tagClass: t.active ? "is-live" : "",
          canClose: !t.pinned,
          run: () => {
            closeFieldFolio();
            if (t.mode === "main") chat.openMainHelper();
            else if (t.mode === "new" && typeof chat.openNewSession === "function") chat.openNewSession(t.key);
            else chat.openThread(t.id, t.title);
          },
          closeAction: !t.pinned
            ? () => {
                const res = chat.closeThread(
                  t.mode === "new"
                    ? { mode: "new", key: t.key, title: t.title }
                    : { mode: "thread", id: t.id, title: t.title }
                );
                if (res && res.closed) {
                  showToast({
                    title: "Chat Closed",
                    detail: `Closed "${res.title}" and vacated its desk.`,
                    tone: "moss",
                    durationMs: 2200,
                  });
                  renderFieldFolio();
                }
              }
            : null,
        });
      });

      items.push(
        {
          id: "term_redraw",
          icon: "redraw",
          tone: "tone-sky",
          title: "Redraw Terminal",
          meta: "Refresh screen cleanly",
          tag: "PTY",
          run: () => {
            closeFieldFolio();
            if (typeof chat.redraw === "function") chat.redraw();
            showToast({ title: "Terminal Redrawn", detail: "Forced clean agy redraw.", tone: "moss", durationMs: 1600 });
          },
        },
        {
          id: "term_restart",
          icon: "restart",
          tone: "tone-ochre",
          title: "Restart Terminal",
          meta: "Re-attach fresh PTY",
          tag: "PTY",
          run: () => {
            closeFieldFolio();
            if (typeof chat.restartActiveSession === "function") chat.restartActiveSession();
            showToast({ title: "Terminal Restarted", detail: "Re-attached live agy PTY.", tone: "ochre", durationMs: 1800 });
          },
        },
        {
          id: "term_interrupt",
          span: true,
          icon: "stop",
          tone: "tone-clay",
          variant: "is-danger",
          isHoldInterrupt: true,
          title: "Stop Active Agent (Esc)",
          meta: "Hold A (or click-hold) for 0.8 s to stop safely",
          tag: "Hold A · 0.8s",
          tagClass: "is-clay",
          run: () => {
            showToast({
              title: "Hold to Stop",
              detail: "Press and hold A (or click-hold) for 0.8 s to stop the active agent safely.",
              tone: "ochre",
              durationMs: 2400,
            });
          },
        }
      );
    } else if (tab === "controls") {
      const fpsOn = Boolean(document.pointerLockElement === canvas || appState.fpsModeEnabled);
      const gfxMeta = GRAPHICS_META[currentGraphicsQuality] || GRAPHICS_META.studio;
      items.push({
        id: "ctrl_graphics",
        span: true,
        icon: "eye",
        tone: currentGraphicsQuality === "studio" ? "tone-ochre" : currentGraphicsQuality === "balanced" ? "tone-moss" : "tone-sky",
        title: `Graphics: ${gfxMeta.label}`,
        meta: `${gfxMeta.desc} (Press A / Click to cycle)`,
        tag: gfxMeta.label,
        tagClass: currentGraphicsQuality === "studio" ? "is-live" : "",
        run: () => {
          cycleGraphicsQuality({ notify: true });
          renderFieldFolio();
        },
      });
      items.push({
        id: "ctrl_fps",
        span: true,
        icon: "mouse",
        tone: fpsOn ? "tone-moss" : "tone-sky",
        title: `FPS Mouse Look: ${fpsOn ? "On" : "Off"}`,
        meta: "Optional desktop pointer-lock walk (or press F)",
        tag: fpsOn ? "On" : "Off",
        tagClass: fpsOn ? "is-live" : "",
        run: () => {
          closeFieldFolio();
          toggleFpsMode();
        },
      });
    }
    return items;
  }

  function renderFieldFolio() {
    if (!elFieldFolio || !elFolioBody || !elFolioFoot) return;
    resetFolioHold();

    const tab = folioState.tab;
    elFieldFolio.querySelectorAll("[data-folio-tab]").forEach((btn) => {
      const active = btn.getAttribute("data-folio-tab") === tab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    if (elFolioSub) {
      const roomName = (LANDMARKS[appState.activeLandmark] && LANDMARKS[appState.activeLandmark].label) || "Gallery";
      elFolioSub.textContent = `${roomName} · Zero-chord Xbox & Mouse Menu`;
    }

    const items = buildFolioItems(tab);
    folioState.items = items;
    folioState.index = clamp(folioState.index || 0, 0, Math.max(0, items.length - 1));

    const isSingle = tab === "rooms" || tab === "controls";
    let bodyHtml = "";

    if (tab === "controls") {
      bodyHtml += `
        <div class="folio-controls-grid">
          <div class="folio-ctrl-card">
            <h4>Explore (3D Barn)</h4>
            <ul class="folio-ctrl-list">
              <li><span>☰ Menu</span><span>Open Field Folio</span></li>
              <li><span>⧉ View / Share</span><span>Snap 3D POV → agy</span></li>
              <li><span>D-Pad ↑ → ↓ ←</span><span>In-Tray · Radio · Vinyl · Library</span></li>
              <li><span>LB / RB</span><span>Glide between 5 rooms</span></li>
              <li><span>A / R3 / X</span><span>Interact · Jump · Helper</span></li>
              <li><span>LS (LT/L3) · RS</span><span>Walk (Sprint) · Look</span></li>
            </ul>
          </div>
          <div class="folio-ctrl-card">
            <h4>Live agy Chat &amp; Voice</h4>
            <ul class="folio-ctrl-list">
              <li><span>RT</span><span>Start / Stop Voice (F5)</span></li>
              <li><span>A</span><span>Send (or Stop &amp; Send Voice)</span></li>
              <li><span>B</span><span>Discard Voice → Exit Split → Hide</span></li>
              <li><span>☰ Menu</span><span>Threads (+New · Close · Hold Interrupt)</span></li>
              <li><span>⧉ View</span><span>Stage Latest File into Split-View</span></li>
              <li><span>LB/RB · X · RS/R3</span><span>Threads · Context · Scroll / Bottom</span></li>
            </ul>
          </div>
          <div class="folio-ctrl-card">
            <h4>Viewers (Reader · TV · Crit · 3D)</h4>
            <ul class="folio-ctrl-list">
              <li><span>Y</span><span>Toggle Split-View ("Spread &amp; Talk")</span></li>
              <li><span>☰ Menu</span><span>Pinned Viewer Tools (Ghost · Plate B)</span></li>
              <li><span>⧉ View</span><span>Quote · Frame · Pick · 3D Pin → agy</span></li>
              <li><span>LB / RB</span><span>Prev / Next Doc · Video · Model</span></li>
              <li><span>R3</span><span>Zoom (Crit) · Explode (3D Plinth)</span></li>
              <li><span>B</span><span>Close Viewer</span></li>
            </ul>
          </div>
          <div class="folio-ctrl-card">
            <h4>Field Folio &amp; Cards</h4>
            <ul class="folio-ctrl-list">
              <li><span>LB / RB</span><span>Switch Folio Tabs &amp; Wings</span></li>
              <li><span>D-Pad / LS</span><span>Navigate grid &amp; rows</span></li>
              <li><span>A</span><span>Open / Select (Hold 0.8s Interrupt)</span></li>
              <li><span>X</span><span>Close Thread (in Threads tab)</span></li>
              <li><span>Y</span><span>Jump to Live agy Chat</span></li>
              <li><span>B / ☰ Menu</span><span>Close &amp; return</span></li>
            </ul>
          </div>
        </div>
      `;
    }

    if (items.length) {
      let lastGroup = "";
      let openGrid = false;
      const gridClassFor = (it) => {
        if (tab === "rooms") return "folio-grid is-room-tiles";
        if (tab === "desk" && it.tile) return "folio-grid is-tiles";
        if (isSingle) return "folio-grid is-single";
        return "folio-grid";
      };

      items.forEach((it, idx) => {
        const grpKey = it.group || (it.tile ? "__tiles__" : "__rows__");
        if (grpKey !== lastGroup) {
          if (openGrid) bodyHtml += `</div>`;
          if (it.group) bodyHtml += `<div class="folio-section-label">${escapeHtml(it.group)}</div>`;
          bodyHtml += `<div class="${gridClassFor(it)}">`;
          lastGroup = grpKey;
          openGrid = true;
        } else if (!openGrid) {
          bodyHtml += `<div class="${gridClassFor(it)}">`;
          openGrid = true;
        }

        const selCls = idx === folioState.index ? " is-selected" : "";
        const spanCls = it.span ? " is-span" : "";
        const varCls = it.variant ? ` ${it.variant}` : "";
        const tileCls = it.tile ? " is-tile" : "";
        const fillHtml = it.isHoldInterrupt ? `<div id="folio-interrupt-fill" class="folio-hold-fill"></div>` : "";
        const metaId = it.isHoldInterrupt ? ` id="folio-interrupt-meta"` : "";
        const iconSvg = it.icon && FOLIO_ICONS[it.icon] ? FOLIO_ICONS[it.icon] : "";
        const toneCls = it.tone ? ` ${it.tone}` : "";
        const closeHtml = it.canClose
          ? `<span class="folio-close-chip" data-folio-close="${idx}" title="Close chat &amp; vacate desk"><span class="gp-badge gp-x">X</span> Close</span>`
          : "";
        const tagHtml = it.tag
          ? `<span class="folio-pill-tag${it.tagClass ? ` ${it.tagClass}` : ""}">${escapeHtml(it.tag)}</span>`
          : "";

        if (it.tile) {
          bodyHtml += `
            <button type="button" class="folio-item${tileCls}${selCls}${varCls}" data-folio-idx="${idx}">
              <div class="folio-tile-top">
                <span class="folio-icon-well${toneCls}" aria-hidden="true">${iconSvg}</span>
                ${tagHtml}
              </div>
              <div class="folio-item-copy">
                <div class="folio-item-title">${escapeHtml(it.title)}</div>
                <div class="folio-item-meta">${escapeHtml(it.meta || "")}</div>
              </div>
            </button>
          `;
        } else {
          const rowIconHtml = iconSvg
            ? `<span class="folio-icon-well is-sm${toneCls}" aria-hidden="true">${iconSvg}</span>`
            : "";
          bodyHtml += `
            <button type="button" class="folio-item${selCls}${spanCls}${varCls}" data-folio-idx="${idx}">
              ${fillHtml}
              <div class="folio-row-lead">
                ${rowIconHtml}
                <div class="folio-item-copy">
                  <div class="folio-item-title">${escapeHtml(it.title)}</div>
                  <div class="folio-item-meta"${metaId}>${escapeHtml(it.meta || "")}</div>
                </div>
              </div>
              <div class="folio-item-right">${tagHtml}${closeHtml}</div>
            </button>
          `;
        }
      });
      if (openGrid) bodyHtml += `</div>`;
    }

    elFolioBody.innerHTML = bodyHtml;

    elFolioBody.querySelectorAll("[data-folio-idx]").forEach((btn) => {
      const idx = Number(btn.getAttribute("data-folio-idx"));
      const item = items[idx];
      if (!item) return;

      const closeChip = btn.querySelector("[data-folio-close]");
      if (closeChip && typeof item.closeAction === "function") {
        closeChip.addEventListener("click", (ev) => {
          ev.stopPropagation();
          item.closeAction();
        });
      }

      if (item.isHoldInterrupt) {
        btn.addEventListener("pointerdown", () => {
          folioState.index = idx;
          updateFolioSelectionUi(false);
          folioState.holdActive = true;
          folioState.holdFired = false;
          folioState.holdStartTs = performance.now();
          const tick = (now) => {
            if (!folioState.holdActive || folioState.holdFired) return;
            updateFolioHoldProgress(now);
            if (folioState.holdActive && !folioState.holdFired) {
              folioState.holdRaf = requestAnimationFrame(tick);
            }
          };
          folioState.holdRaf = requestAnimationFrame(tick);
        });
        const cancelPtr = () => {
          if (folioState.holdActive && !folioState.holdFired) {
            resetFolioHold("Released early — agent kept running undisturbed!");
          }
        };
        btn.addEventListener("pointerup", cancelPtr);
        btn.addEventListener("pointerleave", cancelPtr);
      } else {
        btn.addEventListener("click", () => {
          folioState.index = idx;
          item.run();
        });
      }
    });

    const extraX =
      tab === "threads"
        ? `<span><span class="gp-badge gp-x">X</span> Close Thread</span>`
        : "";
    elFolioFoot.innerHTML = `
      <div class="folio-foot-group">
        <span><span class="gp-badge gp-dpad">↕↔</span> Navigate</span>
        <span><span class="gp-badge gp-a">A</span> Select</span>
        ${extraX}
        <span><span class="gp-badge gp-bumper">LB/RB</span> Switch Tab</span>
      </div>
      <div class="folio-foot-group">
        <span><span class="gp-badge gp-y">Y</span> Live agy</span>
        <span><span class="gp-badge gp-b">B</span> / <span class="gp-badge gp-sys">☰</span> Close</span>
      </div>
    `;
    updateFolioSelectionUi(true);
  }

  function updateFolioSelectionUi(scrollIntoView = true) {
    if (!elFolioBody) return;
    const nodes = elFolioBody.querySelectorAll("[data-folio-idx]");
    nodes.forEach((el) => {
      const idx = Number(el.getAttribute("data-folio-idx"));
      const sel = idx === folioState.index;
      el.classList.toggle("is-selected", sel);
      if (sel && scrollIntoView && typeof el.scrollIntoView === "function") {
        try { el.scrollIntoView({ block: "nearest" }); } catch (_) {}
      }
    });
  }

  function moveFolioSelection(delta) {
    if (!folioState.items.length) return;
    resetFolioHold();
    folioState.index = (folioState.index + delta + folioState.items.length) % folioState.items.length;
    updateFolioSelectionUi(true);
  }

  function switchFolioTab(tabOrDelta) {
    resetFolioHold();
    if (typeof tabOrDelta === "number") {
      const cur = FOLIO_TABS.indexOf(folioState.tab);
      folioState.tab = FOLIO_TABS[(cur + tabOrDelta + FOLIO_TABS.length) % FOLIO_TABS.length];
    } else if (FOLIO_TABS.includes(tabOrDelta)) {
      folioState.tab = tabOrDelta;
    }
    folioState.index = 0;
    renderFieldFolio();
  }

  function openFieldFolio(preferredTab = "") {
    if (!elFieldFolio) return;
    exitPointerLockIfNeeded();
    setHelpOpen(false);
    const resolvedTab = FOLIO_TABS.includes(preferredTab)
      ? preferredTab
      : chat && chat.isOpen()
      ? "threads"
      : "desk";
    folioState.open = true;
    folioState.tab = resolvedTab;
    folioState.index = 0;
    elFieldFolio.hidden = false;
    if (elFolioPill) {
      elFolioPill.classList.add("is-open");
      elFolioPill.setAttribute("aria-expanded", "true");
    }
    renderFieldFolio();
    syncUiOverlayClass();
  }

  function closeFieldFolio() {
    resetFolioHold();
    folioState.open = false;
    if (elFieldFolio) elFieldFolio.hidden = true;
    if (elFolioPill) {
      elFolioPill.classList.remove("is-open");
      elFolioPill.setAttribute("aria-expanded", "false");
    }
    syncUiOverlayClass();
  }

  function toggleFieldFolio(preferredTab = "") {
    if (isFieldFolioOpen()) closeFieldFolio();
    else openFieldFolio(preferredTab);
  }

  function openQuickMenuCard() {
    openFieldFolio("desk");
  }

  let lastUiOverlayOpen = null;
  function syncUiOverlayClass() {
    const isOverlayOpen = Boolean(
      isFieldFolioOpen() ||
        (chat && typeof chat.isOpen === "function" && chat.isOpen()) ||
        (elLightbox && !elLightbox.hidden) ||
        appState.activeCard ||
        (elHelpPopover && !elHelpPopover.hidden) ||
        (tour && (tour.isActive() || tour.isWelcomeOpen()))
    );
    if (isOverlayOpen !== lastUiOverlayOpen) {
      lastUiOverlayOpen = isOverlayOpen;
      document.body.classList.toggle("is-ui-overlay-open", isOverlayOpen);
    }
  }

  if (elFolioPill) {
    elFolioPill.addEventListener("click", () => toggleFieldFolio());
  }
  if (elFieldFolio) {
    elFieldFolio.querySelectorAll("[data-close-folio]").forEach((el) => {
      el.addEventListener("click", closeFieldFolio);
    });
    elFieldFolio.querySelectorAll("[data-folio-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchFolioTab(btn.getAttribute("data-folio-tab")));
    });
  }
  if (elDpadCompass) {
    elDpadCompass.querySelectorAll("[data-dpad]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dir = btn.getAttribute("data-dpad");
        flashDpadPetal(dir);
        if (dir === "up") openIntrayCard();
        else if (dir === "right") openRadioCard();
        else if (dir === "down") openTurntableCard();
        else if (dir === "left") {
          if (hasActiveStage()) {
            advanceStageStop(1);
          } else {
            openEditionSelectorCard({ kicker: "Crozier Library" });
          }
        }
      });
    });
  }

  function stageLatestAgyFile() {
    let rawPath = chat && typeof chat.getLatestFileLink === "function" ? chat.getLatestFileLink() : "";
    if (!rawPath) {
      const activeId = chat && typeof chat.getActiveThreadId === "function" ? chat.getActiveThreadId() : "";
      const conv = (appState.conversations || []).find((c) => c && c.id === activeId) || (appState.conversations || [])[0];
      if (conv && conv.lastArtifact && conv.lastArtifact.absPath) {
        rawPath = conv.lastArtifact.absPath;
      }
    }
    if (!rawPath) {
      showToast({ title: "No File Link Found", detail: "No recent local file path in the active agy output.", tone: "ochre" });
      return;
    }
    stageLocalFile(rawPath);
  }

  // --- Show & Tell Walkthrough Pill (Agent-Cued via `hq-show stage`) ---
  function hasActiveStage() {
    const st = appState.roomState && appState.roomState.stage;
    return Boolean(st && Array.isArray(st.stops) && st.stops.length && st.updatedAt !== appState.stageDismissedAt);
  }

  function advanceStageStop(delta = 1) {
    const st = appState.roomState && appState.roomState.stage;
    if (!st || !Array.isArray(st.stops) || !st.stops.length) return;
    const stamp = st.updatedAt || "__visited__";
    if (appState.stageVisitedStamp !== stamp) {
      goToStageStop(0);
    } else {
      goToStageStop(appState.stageActiveIdx + delta);
    }
  }

  function goToStageStop(idx) {
    const st = appState.roomState && appState.roomState.stage;
    if (!st || !Array.isArray(st.stops) || !st.stops.length) return;
    const wrapped = ((idx % st.stops.length) + st.stops.length) % st.stops.length;
    appState.stageActiveIdx = wrapped;
    appState.stageVisitedStamp = st.updatedAt || "__visited__";
    if (!elLightbox.hidden) closeLightbox();
    if (appState.activeCard) closeContextCard();
    const stop = st.stops[wrapped];
    if (stop.landmark) jump(stop.landmark);
    renderStagePill();
    syncDpadCompass();
    setTimeout(() => {
      if (stop.kind === "critwall") openCritWall();
      else stageResolvedItem(stop, { keepSplit: Boolean(chat && chat.isOpen()) });
    }, 520);
  }

  function renderStagePill() {
    if (!elStagePill) return;
    const st = appState.roomState && appState.roomState.stage;
    const stops = st && Array.isArray(st.stops) ? st.stops : [];
    if (!stops.length || (st.updatedAt && st.updatedAt === appState.stageDismissedAt)) {
      elStagePill.hidden = true;
      elStagePill.innerHTML = "";
      return;
    }
    const idx = clamp(appState.stageActiveIdx, 0, stops.length - 1);
    const stop = stops[idx];
    const stamp = st.updatedAt || "__visited__";
    const started = appState.stageVisitedStamp === stamp;
    elStagePill.innerHTML = `
      <span class="stage-pill-kicker">Show &amp; Tell · ${idx + 1}/${stops.length}</span>
      <span class="stage-pill-title">${escapeHtml(st.title || stop.title || "Review")} — ${escapeHtml(stop.room || "")}</span>
      <button type="button" class="pill-action is-primary" id="stage-go-btn">${!started ? `<span class="gp-badge gp-dpad">D-Pad ←</span> ` : ""}View Stop</button>
      ${stops.length > 1 ? `<button type="button" class="pill-action" id="stage-next-btn">${started ? `<span class="gp-badge gp-dpad">D-Pad ←</span> ` : ""}Next →</button>` : ""}
      <button type="button" class="mini-close" id="stage-close-btn" aria-label="Dismiss walkthrough">×</button>
    `;
    elStagePill.hidden = false;
    elStagePill.querySelector("#stage-go-btn").addEventListener("click", () => goToStageStop(idx));
    const nBtn = elStagePill.querySelector("#stage-next-btn");
    if (nBtn) nBtn.addEventListener("click", () => goToStageStop(idx + 1));
    elStagePill.querySelector("#stage-close-btn").addEventListener("click", () => {
      appState.stageDismissedAt = st.updatedAt || "__dismissed__";
      elStagePill.hidden = true;
      postRoomPatch({ stage: { title: "", stops: [], activeIndex: 0, updatedAt: "" } });
    });
  }

  // --- Crit Wall & 3D Plinth Inspector Launchers ---
  function openCritWall(opts = {}) {
    if (!window.CrozierCritWall) return;
    exitPointerLockIfNeeded();
    if (window.CrozierInspector3D && window.CrozierInspector3D.isActive()) window.CrozierInspector3D.close();
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(460);

    appState.readerMode = false;
    appState.readerBook = null;
    appState.lightboxMode = "critwall";
    elLightbox.classList.remove("is-reader");
    elLightbox.classList.add("is-rich");
    document.body.classList.add("is-lightbox-open");
    document.body.classList.remove("is-reader-open");
    elLightbox.hidden = false;

    const pins = (appState.roomState && appState.roomState.critWall && appState.roomState.critWall.pins) || [];
    window.CrozierCritWall.open(elLightboxMedia, elLightboxReaderBar, elLightboxCaption, Object.assign({
      pins,
      allImages: appState.images || [],
      isSplit: () => Boolean(chat && chat.isSplitMode && chat.isSplitMode()),
      onToggleSplit: toggleSplitView,
      onDiscuss: (prompt) => openAgyDiscuss(prompt),
      onPickWinner: (prompt) => openAgyDiscuss(prompt),
      onClose: closeLightbox,
    }, opts));
  }

  function openInspector3D(opts = {}) {
    if (!window.CrozierInspector3D) return;
    exitPointerLockIfNeeded();
    if (window.CrozierCritWall && window.CrozierCritWall.isActive()) window.CrozierCritWall.close();
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(490);

    appState.readerMode = false;
    appState.readerBook = null;
    appState.lightboxMode = "inspector3d";
    elLightbox.classList.remove("is-reader");
    elLightbox.classList.add("is-rich");
    document.body.classList.add("is-lightbox-open");
    document.body.classList.remove("is-reader-open");
    elLightbox.hidden = false;

    window.CrozierInspector3D.open(elLightboxMedia, elLightboxReaderBar, elLightboxCaption, Object.assign({
      models: appState.models || [],
      isSplit: () => Boolean(chat && chat.isSplitMode && chat.isSplitMode()),
      onToggleSplit: toggleSplitView,
      onPinToAgy: (prompt) => openAgyDiscuss(prompt),
      onClose: closeLightbox,
    }, opts));
  }

  function openBenchTwin(opts = {}) {
    if (!window.CrozierBenchTwin) return;
    exitPointerLockIfNeeded();
    if (window.CrozierCritWall && window.CrozierCritWall.isActive()) window.CrozierCritWall.close();
    if (window.CrozierInspector3D && window.CrozierInspector3D.isActive()) window.CrozierInspector3D.close();
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(510);

    appState.readerMode = false;
    appState.readerBook = null;
    appState.lightboxMode = "benchtwin";
    elLightbox.classList.remove("is-reader");
    elLightbox.classList.add("is-rich");
    document.body.classList.add("is-lightbox-open");
    document.body.classList.remove("is-reader-open");
    elLightbox.hidden = false;

    window.CrozierBenchTwin.open(elLightboxMedia, elLightboxReaderBar, elLightboxCaption, Object.assign({
      isSplit: () => Boolean(chat && chat.isSplitMode && chat.isSplitMode()),
      onToggleSplit: toggleSplitView,
      onSendToAgy: (prompt) => openAgyDiscuss(prompt),
      onClose: closeLightbox,
    }, opts));
  }

  // --- Minimal Lightbox (Artwork, TV Theatre & In-Page Crozier Edition Reader) ---
  function scrollEditionReader(deltaY) {
    const frame = elLightboxMedia.querySelector("#edition-reader-frame");
    if (!frame || !frame.contentWindow) return;
    try {
      frame.contentWindow.scrollBy({ top: deltaY, left: 0, behavior: "auto" });
    } catch (_) {
      try { frame.contentWindow.scrollBy(0, deltaY); } catch (_) {}
    }
  }

  function closeLightbox() {
    if (elLightbox.hidden) return;
    const vid = elLightboxMedia.querySelector("video");
    if (vid) {
      try { vid.pause(); } catch (_) {}
    }
    if (window.CrozierCritWall && window.CrozierCritWall.isActive()) {
      window.CrozierCritWall.close();
    }
    if (window.CrozierInspector3D && window.CrozierInspector3D.isActive()) {
      window.CrozierInspector3D.close();
    }
    if (window.CrozierBenchTwin && window.CrozierBenchTwin.isActive()) {
      window.CrozierBenchTwin.close();
    }
    if (chat && typeof chat.setSplitMode === "function" && chat.isSplitMode()) {
      chat.setSplitMode(false);
    }
    appState.readerMode = false;
    appState.readerBook = null;
    appState.lightboxMode = "";
    appState.activeVideoObj = null;
    hideReaderVirtualCursor();
    elLightbox.classList.remove("is-reader", "is-rich");
    if (elLightboxReaderBar) {
      elLightboxReaderBar.hidden = true;
      elLightboxReaderBar.innerHTML = "";
    }
    elLightboxMedia.innerHTML = "";
    elLightboxCaption.innerHTML = "";
    elLightbox.hidden = true;
    document.body.classList.remove("is-lightbox-open", "is-reader-open");
  }

  function extractReaderQuote(book) {
    const ref = (book && (book.absPath || book.title || book.filename)) || "this document";
    let selText = "";
    let heading = "";
    try {
      const frame = elLightboxMedia.querySelector("#edition-reader-frame");
      if (frame && frame.contentWindow) {
        const sel = frame.contentWindow.getSelection && frame.contentWindow.getSelection();
        if (sel && sel.toString().trim()) {
          selText = sel.toString().trim().replace(/\s+/g, " ").slice(0, 420);
          let node = sel.anchorNode;
          while (node && node !== frame.contentDocument) {
            if (node.nodeType === 1) {
              const h = node.querySelector && node.querySelector("h1,h2,h3");
              if (h && h.textContent) {
                heading = h.textContent.trim().slice(0, 80);
                break;
              }
              let prev = node.previousElementSibling;
              while (prev) {
                if (/^H[1-3]$/.test(prev.tagName) && prev.textContent) {
                  heading = prev.textContent.trim().slice(0, 80);
                  break;
                }
                prev = prev.previousElementSibling;
              }
              if (heading) break;
            }
            node = node.parentNode;
          }
        }
      }
    } catch (_) {}

    if (selText) {
      const secPart = heading ? ` § "${heading}"` : "";
      return `[Reading ${ref}${secPart}] "${selText}" — `;
    }
    return `Let's discuss "${book.title || book.filename || "this document"}" (${ref}): `;
  }

  function openEditionReader(book) {
    if (!book || !book.url) {
      showToast({ title: "Crozier Reader", detail: "This document has no readable URL.", tone: "ochre" });
      return;
    }
    markIntraySeenByUrl(book.url);
    exitPointerLockIfNeeded();
    if (window.CrozierCritWall && window.CrozierCritWall.isActive()) window.CrozierCritWall.close();
    if (window.CrozierInspector3D && window.CrozierInspector3D.isActive()) window.CrozierInspector3D.close();
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(500);

    appState.readerMode = true;
    appState.readerBook = book;
    appState.lightboxMode = "reader";
    elLightbox.classList.remove("is-rich");
    elLightbox.classList.add("is-reader");
    document.body.classList.add("is-lightbox-open", "is-reader-open");

    const title = book.title || book.filename || "Crozier Edition";
    const isPdf = book.kind === "pdf" || String(book.filename || "").toLowerCase().endsWith(".pdf");
    const matchingAudio = window.CrozierRadio ? window.CrozierRadio.findMatchingDebrief(book) : null;
    const isSplit = Boolean(chat && typeof chat.isSplitMode === "function" && chat.isSplitMode());
    const metaBits = [
      isPdf ? "PDF Document" : book.isCrozierEdition ? "Crozier Edition" : "Barn Library",
      book.editionLabel || book.date,
      book.sizeKb ? `${book.sizeKb} KB` : "",
    ].filter(Boolean);

    if (elLightboxReaderBar) {
      elLightboxReaderBar.innerHTML = `
        <div class="reader-bar-title-wrap">
          <div class="reader-bar-kicker">${escapeHtml(metaBits.join(" · "))}</div>
          <div class="reader-bar-title">${escapeHtml(title)}</div>
        </div>
        <div class="reader-bar-actions">
          ${
            matchingAudio
              ? `<button type="button" class="pill-action" id="reader-radio-btn" title="Play matching BBC Radio 4 debrief on Walnut Wireless"><span class="gp-badge gp-lt">LT</span> ▶ Radio 4</button>`
              : ""
          }
          <button type="button" class="pill-action${isSplit ? " is-primary" : ""}" id="reader-split-btn" title="Toggle Split View with live agy"><span class="gp-badge gp-y">Y</span> Split View<span class="kb-only-hint"> [S]</span></button>
          <button type="button" class="pill-action" id="reader-discuss-btn" title="Quote highlighted text (or whole edition) into split-view agy"><span class="gp-badge gp-x">X</span> Quote → agy</button>
          <a class="pill-action" href="${escapeHtml(book.url)}" target="_blank" rel="noopener noreferrer" id="reader-newtab-btn" title="Open document in a new browser tab"><span class="gp-badge gp-r3">R3</span> ↗ New Tab</a>
          <button type="button" class="pill-action is-primary" id="reader-close-btn"><span class="gp-badge gp-b">B</span> Close</button>
        </div>
      `;
      elLightboxReaderBar.hidden = false;

      elLightboxReaderBar.querySelector("#reader-close-btn").addEventListener("click", closeLightbox);
      elLightboxReaderBar.querySelector("#reader-split-btn").addEventListener("click", toggleSplitView);
      elLightboxReaderBar.querySelector("#reader-discuss-btn").addEventListener("click", () => {
        openAgyDiscuss(extractReaderQuote(book));
      });
      const rBtn = elLightboxReaderBar.querySelector("#reader-radio-btn");
      if (rBtn && matchingAudio && window.CrozierRadio) {
        rBtn.addEventListener("click", () => {
          window.CrozierRadio.playTrack(matchingAudio);
          showToast({ title: "Walnut Wireless · Radio 4", detail: matchingAudio.title, tone: "ochre" });
        });
      }
    }

    hideReaderVirtualCursor();
    elLightboxCaption.innerHTML = `
      <div class="reader-gp-footer">
        <span><span class="gp-badge gp-dpad">LS</span> Cursor</span>
        <span><span class="gp-badge gp-a">A</span> Click</span>
        <span><span class="gp-badge gp-dpad">RS</span> Scroll</span>
        ${matchingAudio ? `<span><span class="gp-badge gp-lt">LT</span> Radio 4</span>` : ""}
        <span><span class="gp-badge gp-x">X</span> Quote → agy</span>
        <span><span class="gp-badge gp-y">Y</span> Split</span>
        <span><span class="gp-badge gp-r3">R3</span> ↗ New Tab</span>
        <span><span class="gp-badge gp-dpad">LB/RB</span> Docs</span>
        ${hasActiveStage() ? `<span><span class="gp-badge gp-dpad">◀▶</span> Tour</span>` : ""}
        <span><span class="gp-badge gp-b">B</span> Close</span>
      </div>
    `;
    elLightboxMedia.innerHTML = `
      <iframe id="edition-reader-frame" class="reader-iframe" src="${escapeHtml(book.url)}" title="${escapeHtml(title)}"></iframe>
    `;

    const frame = elLightboxMedia.querySelector("#edition-reader-frame");
    if (frame) {
      frame.addEventListener("load", () => {
        try {
          if (frame.contentWindow) {
            frame.contentWindow.addEventListener("keydown", (ev) => {
              if (ev.key === "Escape") {
                ev.preventDefault();
                if (chat.isOpen()) setChatOpen(false);
                else closeLightbox();
              } else if ((ev.ctrlKey && ev.code === "Backquote") || (ev.altKey && ev.code === "Space")) {
                ev.preventDefault();
                chat.toggle();
              } else if ((ev.key === "s" || ev.key === "S") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
                if (!isEditableTarget(ev.target)) {
                  ev.preventDefault();
                  toggleSplitView();
                }
              }
            });
          }
        } catch (_) {}
      });
    }

    elLightbox.hidden = false;
  }

  function openArtworkLightbox(art) {
    if (!art) return;
    exitPointerLockIfNeeded();
    if (window.CrozierCritWall && window.CrozierCritWall.isActive()) window.CrozierCritWall.close();
    if (window.CrozierInspector3D && window.CrozierInspector3D.isActive()) window.CrozierInspector3D.close();
    if (window.CrozierBenchTwin && window.CrozierBenchTwin.isActive()) window.CrozierBenchTwin.close();
    appState.readerMode = false;
    appState.readerBook = null;
    appState.lightboxMode = "artwork";
    elLightbox.classList.remove("is-reader", "is-rich");
    document.body.classList.remove("is-reader-open");
    if (elLightboxReaderBar) {
      elLightboxReaderBar.hidden = true;
      elLightboxReaderBar.innerHTML = "";
    }

    let src = "";
    if (typeof art.getDataUrl === "function") {
      try {
        src = art.getDataUrl() || "";
      } catch (_) {}
    }
    if (!src) {
      src = art.dataUrl || art.imageUrl || art.url || art.src || "";
    }
    if (!src && art.canvas && typeof art.canvas.toDataURL === "function") {
      try {
        src = art.canvas.toDataURL("image/png");
      } catch (_) {}
    }

    elLightboxMedia.innerHTML = src
      ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(art.title || "Gallery artwork")}" />`
      : `<div style="padding:32px;color:#CBD8E4;">Artwork preview unavailable</div>`;

    const metaBits = [art.medium, art.dimensions, art.year].filter(Boolean).join(" · ");
    elLightboxCaption.innerHTML = `
      ${art.kicker ? `<div class="lightbox-kicker">${escapeHtml(art.kicker)}</div>` : ""}
      <h3 class="lightbox-title">${escapeHtml(art.title || "Gallery Plate")}</h3>
      ${art.description ? `<p class="lightbox-desc">${escapeHtml(art.description)}</p>` : ""}
      ${metaBits ? `<div class="lightbox-meta">${escapeHtml(metaBits)}</div>` : ""}
    `;
    elLightbox.hidden = false;
    document.body.classList.add("is-lightbox-open");
  }

  async function captureBarnViewToAgy() {
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(700);
    try {
      const flash = document.createElement("div");
      flash.className = "pov-shutter-flash";
      document.body.appendChild(flash);
      setTimeout(() => flash.parentNode && flash.parentNode.removeChild(flash), 240);
    } catch (_) {}

    let snapPath = "";
    let snapName = "";
    if (IS_PUBLIC_MODE) return { ok: false, absPath: "", near: "", lookingAt: "" };
    try {
      renderMainScene();
      const srcW = canvas.width || 1280;
      const srcH = canvas.height || 720;
      const scale = Math.min(1, 1280 / Math.max(srcW, 1));
      const c = document.createElement("canvas");
      c.width = Math.max(320, Math.round(srcW * scale));
      c.height = Math.max(180, Math.round(srcH * scale));
      const ctx2d = c.getContext("2d");
      ctx2d.drawImage(canvas, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL("image/png");
      const resp = await fetch("/api/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl, label: "barn_pov" }),
      });
      if (resp.ok) {
        const j = await resp.json();
        if (j && j.absPath) {
          snapPath = j.absPath;
          snapName = j.filename || "";
        }
      }
    } catch (_) {}

    const sp = getSpatialContext();
    const lookBit = sp.lookingAt ? ` · looking at ${sp.lookingAt}` : "";
    const px = player.pos.x.toFixed(2);
    const py = player.pos.y.toFixed(2);
    const pz = player.pos.z.toFixed(2);
    const pyaw = player.yaw.toFixed(2);
    const ppitch = player.pitch.toFixed(2);
    const snapBit = snapPath ? ` · screenshot: ${snapPath}` : "";

    showToast({
      title: "POV Screenshot → agy",
      detail: snapName ? `${sp.near} · ${snapName}` : `${sp.near} (context ready in agy)`,
      tone: "moss",
      durationMs: 2600,
    });
    openAgyDiscuss(
      `[Barn POV · ${sp.near}${lookBit} · pos(${px}, ${py}, ${pz}) yaw=${pyaw} pitch=${ppitch}${snapBit}] `
    );
    return { ok: Boolean(snapPath), absPath: snapPath, near: sp.near, lookingAt: sp.lookingAt };
  }

  async function captureVideoFrameToAgy(vid, tv) {
    if (IS_PUBLIC_MODE || !vid) return;
    const tSec = Number(vid.currentTime || 0);
    const mins = Math.floor(tSec / 60);
    const secs = (tSec % 60).toFixed(1).padStart(4, "0");
    const tsStr = `${String(mins).padStart(2, "0")}:${secs}`;
    let snapPath = "";

    try {
      const vw = vid.videoWidth || 960;
      const vh = vid.videoHeight || 540;
      const scale = Math.min(1, 1280 / Math.max(vw, 1));
      const c = document.createElement("canvas");
      c.width = Math.max(160, Math.round(vw * scale));
      c.height = Math.max(90, Math.round(vh * scale));
      const ctx = c.getContext("2d");
      ctx.drawImage(vid, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL("image/png");
      const resp = await fetch("/api/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl, label: `video_${mins}m${Math.floor(tSec % 60)}s` }),
      });
      if (resp.ok) {
        const j = await resp.json();
        if (j && j.absPath) snapPath = j.absPath;
      }
    } catch (_) {}

    const matchedVid = (appState.videos || []).find((v) => v.url === tv.src);
    const ref = (tv && tv.absPath) || (matchedVid && matchedVid.absPath) || (tv && tv.title) || "run video";
    const snapBit = snapPath ? ` · snapshot: ${snapPath}` : "";
    openAgyDiscuss(`[Video Frame @ ${tsStr} from "${tv.title || "Run Video"}" (${ref})${snapBit}] `);
  }

  function openVideoLightbox(tv) {
    if (tv && (tv.src || tv.url)) markIntraySeenByUrl(tv.src || tv.url);
    exitPointerLockIfNeeded();
    if (window.CrozierCritWall && window.CrozierCritWall.isActive()) window.CrozierCritWall.close();
    if (window.CrozierInspector3D && window.CrozierInspector3D.isActive()) window.CrozierInspector3D.close();
    if (window.CrozierBenchTwin && window.CrozierBenchTwin.isActive()) window.CrozierBenchTwin.close();
    appState.readerMode = false;
    appState.readerBook = null;
    appState.lightboxMode = "video";
    appState.activeVideoObj = tv;
    elLightbox.classList.remove("is-reader");
    elLightbox.classList.add("is-rich");
    document.body.classList.remove("is-reader-open");

    const isSplit = Boolean(chat && typeof chat.isSplitMode === "function" && chat.isSplitMode());
    if (elLightboxReaderBar) {
      elLightboxReaderBar.innerHTML = `
        <div class="reader-bar-title-wrap">
          <div class="reader-bar-kicker">Barn TV · Theatre View</div>
          <div class="reader-bar-title">${escapeHtml(tv.title || "Crozier Run Video")}</div>
        </div>
        <div class="reader-bar-actions">
          <button type="button" class="pill-action" id="video-prev-btn">◀ Prev</button>
          <button type="button" class="pill-action" id="video-next-btn">Next ▶</button>
          <button type="button" class="pill-action" id="video-twin-btn" title="Open 3D Bench-Run Replay Twin with 50 Hz ticks.jsonl telemetry">3D Replay Twin</button>
          <button type="button" class="pill-action is-primary" id="video-frame-btn" title="Capture current paused frame PNG + timestamp directly into agy">📸 Frame → agy</button>
          <button type="button" class="pill-action${isSplit ? " is-primary" : ""}" id="video-split-btn"><span class="gp-badge gp-y">Y</span> Split View<span class="kb-only-hint"> [S]</span></button>
          <button type="button" class="pill-action" id="video-close-btn"><span class="gp-badge gp-b">B</span> Close</button>
        </div>
      `;
      elLightboxReaderBar.hidden = false;
    }

    elLightboxMedia.innerHTML = `
      <video id="theatre-video-el" src="${escapeHtml(tv.src)}" controls autoplay playsinline crossorigin="anonymous"></video>
    `;
    elLightboxCaption.innerHTML = `
      <div class="cw-caption-line">
        <span>${escapeHtml(tv.caption || tv.title || "Crozier Run Video")}</span>
        <span class="cw-caption-hint">Pause at any snag &amp; hit Frame → agy to send exact timestamp + PNG</span>
      </div>
    `;

    const vidEl = elLightboxMedia.querySelector("#theatre-video-el");
    if (elLightboxReaderBar) {
      elLightboxReaderBar.querySelector("#video-close-btn").addEventListener("click", closeLightbox);
      elLightboxReaderBar.querySelector("#video-split-btn").addEventListener("click", toggleSplitView);
      const twinBtn = elLightboxReaderBar.querySelector("#video-twin-btn");
      if (twinBtn) {
        twinBtn.addEventListener("click", () => {
          const m = String(tv.src || tv.title || "").match(/run[_ ]?0*(\d+)/i);
          openBenchTwin(m ? { runId: Number(m[1]) } : {});
        });
      }
      elLightboxReaderBar.querySelector("#video-frame-btn").addEventListener("click", () => {
        if (vidEl && !vidEl.paused) vidEl.pause();
        captureVideoFrameToAgy(vidEl, tv);
      });
      elLightboxReaderBar.querySelector("#video-prev-btn").addEventListener("click", () => {
        stepTvVideo(-1);
        if (appState.roomState.tv && appState.roomState.tv.src) openVideoLightbox(appState.roomState.tv);
      });
      elLightboxReaderBar.querySelector("#video-next-btn").addEventListener("click", () => {
        stepTvVideo(1);
        if (appState.roomState.tv && appState.roomState.tv.src) openVideoLightbox(appState.roomState.tv);
      });
    }

    elLightbox.hidden = false;
    document.body.classList.add("is-lightbox-open");
  }

  elLightbox.querySelectorAll("[data-close-lightbox]").forEach((el) => {
    el.addEventListener("click", closeLightbox);
  });

  // =========================================================================
  // 8. TRANSLUCENT CHAT CONTROLLER INIT
  // =========================================================================
  const chat = window.CrozierChat.createChatController({
    getSpatialContext,
    onFileLink: stageLocalFile,
    onOpenChange(isOpen) {
      if (isOpen) {
        exitPointerLockIfNeeded();
        elHelpPopover.hidden = true;
        elHelpBtn.setAttribute("aria-expanded", "false");
      }
    },
    onSpeakingChange(isSpeaking) {
      if (world && world.npcs && typeof world.npcs.setHelperSpeaking === "function") {
        world.npcs.setHelperSpeaking(isSpeaking);
      }
    },
    onActiveThreadChange(threadId) {
      syncFoundryNpcsFromState(threadId || appState.defaultThreadId);
    },
    onClosedThreadsChange() {
      syncFoundryNpcsFromState();
    },
    onNotify({ title, detail }) {
      if (window.CrozierAudio && typeof window.CrozierAudio.playNotificationChime === "function") {
        window.CrozierAudio.playNotificationChime();
      }
      showToast({
        title: `${title || "Helper"} replied`,
        detail,
        tone: "moss",
        actionLabel: "Open Chat",
        onAction: () => setChatOpen(true),
      });
    },
  });

  function syncFoundryNpcsFromState(activeOverride = null) {
    if (!world || !world.npcs) return;
    const activeId = activeOverride || (chat && chat.getActiveThreadId()) || appState.defaultThreadId || null;
    const mainId = appState.defaultThreadId || null;

    if (typeof world.npcs.syncThreads === "function") {
      // Only seat threads that haven't been closed/dismissed AND are genuinely live (or selected)
      const visibleStudioConvs = (appState.conversations || []).filter((c) => {
        if (!c || !c.id) return false;
        if (c.id === mainId || c.isMainHelper || c.isMain) return true;
        if (chat && typeof chat.isClosedThread === "function" && chat.isClosedThread(c.id)) return false;
        const st = String(c.status || "").toLowerCase();
        const ds = String(c.deskState || "").toLowerCase();
        const isLive =
          st === "active" ||
          st === "running" ||
          st === "working" ||
          st === "waiting" ||
          ds === "working" ||
          ds === "needs_input" ||
          ds === "done" ||
          Boolean(c.active);
        return isLive || (activeId && c.id === activeId);
      });
      try {
        world.npcs.syncThreads(visibleStudioConvs, activeId, mainId);
      } catch (_) {}
    }

    if (typeof world.npcs.syncSubagents === "function") {
      // Only seat genuinely running sub-agents + fresh handoffs (<= 15 min)
      const liveSubagents = (appState.subagents || []).filter((s) => {
        if (!s) return false;
        const st = String(s.state || s.status || "").toLowerCase();
        if (st === "working" || st === "running" || st === "active") return true;
        const age = typeof s.ageSeconds === "number" ? s.ageSeconds : Infinity;
        return (st === "completed" || st === "done") && age <= 900;
      });
      try {
        world.npcs.syncSubagents(liveSubagents);
      } catch (_) {}
    }
  }

  function updateSpatialNow() {
    chat.updateSpatialContext(getSpatialContext());
  }

  // =========================================================================
  // 8B. PERSONAL HELPER-GUIDED FACILITY TOUR CONTROLLER
  // =========================================================================
  let tour = null;
  if (window.CrozierTour && typeof window.CrozierTour.createTourController === "function") {
    tour = window.CrozierTour.createTourController({
      getWorld: () => world,
      getPlayer: () => player,
      setCameraPose: (x, y, z, yaw, pitch) => {
        player.pos.set(x, y, z);
        player.yaw = yaw;
        player.pitch = clamp(pitch, -1.36, 1.22);
        player.glide = null;
        syncCameraTransform(0);
      },
      sitOnSeat: (seatId, opts) => sitOnSeat(seatId, opts),
      standUp: (opts) => standUp(opts),
      highlightLandmark: (landmarkId) => {
        const idx = LANDMARKS.findIndex((l) => l.id === landmarkId);
        if (idx >= 0) highlightLandmarkPill(idx);
      },
      closeOverlays: () => {
        exitPointerLockIfNeeded();
        if (isFieldFolioOpen()) closeFieldFolio();
        if (elLightbox && !elLightbox.hidden) closeLightbox();
        if (elHelpPopover && !elHelpPopover.hidden) setHelpOpen(false);
        if (chat && chat.isOpen()) setChatOpen(false);
        if (appState.activeCard) closeContextCard();
      },
      showToast,
      isPublicMode: () => IS_PUBLIC_MODE,
      onStateChange: (st) => {
        if (elTourPill) elTourPill.classList.toggle("is-active", Boolean(st && st.active));
        if (elTourPillLabel) {
          elTourPillLabel.textContent = st && st.active ? "Exit Tour" : "Guided Tour";
        }
        syncUiOverlayClass();
      },
    });
  }

  if (elTourPill) {
    elTourPill.addEventListener("click", () => {
      if (!tour) return;
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(470);
      if (tour.isActive()) {
        tour.stopTour({ standUp: false });
      } else {
        tour.startTour(0);
      }
    });
  }

  // Optional URL query camera jump (?cam=gallery|snug|library|studio|conservatory|archway) for instant room entry / QA
  try {
    const camParam = new URLSearchParams(window.location.search).get("cam");
    if (camParam && camParam.trim()) {
      jump(camParam.trim(), { instant: true });
    }
  } catch (_) {}

  // =========================================================================
  // 9. AUDIO / VINYL PILL WIRING
  // =========================================================================
  function syncAudioHud(audioSnap) {
    if (!audioSnap) return;
    elMusicPill.classList.toggle("is-playing", Boolean(audioSnap.playing));
    elMusicLabel.textContent = audioSnap.title || "Vinyl Deck";
    elMusicPill.title = audioSnap.isRemote
      ? `System media: ${audioSnap.title}${audioSnap.artist ? " — " + audioSnap.artist : ""}`
      : `${audioSnap.playing ? "Pause" : "Play"} · ${audioSnap.title}`;

    if (world && typeof world.syncRecordArtwork === "function") {
      try {
        world.syncRecordArtwork(
          audioSnap.recordIndex,
          audioSnap.record,
          audioSnap.albumArtDataUrl || audioSnap.artUrl || null
        );
      } catch (_) {}
    }

    if (appState.activeCard === "turntable") {
      openTurntableCard(true);
    }
    syncDpadCompass();
  }

  if (window.CrozierAudio) {
    window.CrozierAudio.onChange(syncAudioHud);
    syncAudioHud(window.CrozierAudio.getState());
  }

  elMusicPill.addEventListener("click", () => {
    if (appState.activeCard === "turntable") {
      closeContextCard();
    } else {
      openTurntableCard();
    }
  });

  // Wire Walnut Wireless Radio top-bar pill & live updates
  function syncRadioHud(rSnap) {
    if (!elRadioPill || !rSnap) return;
    const hasTracks = (rSnap.tracks && rSnap.tracks.length > 0) || Boolean(rSnap.url);
    elRadioPill.hidden = !hasTracks;
    elRadioPill.classList.toggle("is-playing", Boolean(rSnap.playing));
    syncDpadCompass();
    if (elRadioLabel) {
      const timeStr = rSnap.playing && rSnap.duration
        ? ` · ${window.CrozierRadio.formatTime(rSnap.currentTime)}`
        : "";
      elRadioLabel.textContent = (rSnap.playing ? "▶ " : "Radio 4 · ") + String(rSnap.title || "Debrief").slice(0, 20) + timeStr;
    }
    if (appState.activeCard === "radio") {
      // Update header, active track rows, progress bar & play label smoothly in-place without losing scroll
      const titleEl = elContextDock.querySelector("#radio-card-title");
      if (titleEl && rSnap.title) titleEl.textContent = rSnap.title;
      const tracks = Array.isArray(rSnap.tracks) ? rSnap.tracks : [];
      const rows = elContextDock.querySelectorAll(".edition-row[data-radio-idx]");
      rows.forEach((row, idx) => {
        const t = tracks[idx];
        const isCur = Boolean(t && rSnap.currentTrack && rSnap.currentTrack.url === t.url);
        row.classList.toggle("is-selected", isCur);
        const btn = row.querySelector("[data-radio-play]");
        if (btn) btn.textContent = isCur && rSnap.playing ? "Playing" : isCur ? "Paused" : "Play";
      });
      const sBtn = elContextDock.querySelector("#radio-speed-btn");
      if (sBtn) sBtn.textContent = `${rSnap.playbackRate.toFixed(1)}×`;
      const scrub = elContextDock.querySelector("#radio-scrub");
      if (scrub && document.activeElement !== scrub) {
        scrub.max = String(Math.max(1, Math.floor(rSnap.duration || 100)));
        scrub.value = String(Math.floor(rSnap.currentTime || 0));
      }
      const progWrap = elContextDock.querySelector(".radio-progress-wrap");
      if (progWrap) {
        const spans = progWrap.querySelectorAll("span");
        if (spans[0]) spans[0].textContent = window.CrozierRadio.formatTime(rSnap.currentTime);
        if (spans[1]) spans[1].textContent = rSnap.duration ? window.CrozierRadio.formatTime(rSnap.duration) : "--:--";
      }
      updateRadioFocusUi(false);
    }
  }

  if (window.CrozierRadio) {
    window.CrozierRadio.onChange(syncRadioHud);
  }
  if (elRadioPill) {
    elRadioPill.addEventListener("click", () => openRadioCard());
  }
  if (elIntrayPill) {
    elIntrayPill.addEventListener("click", () => openIntrayCard());
  }

  // =========================================================================
  // 10. HELP POPOVER & OPTIONAL FPS LOOK
  // =========================================================================
  function setHelpOpen(open) {
    elHelpPopover.hidden = !open;
    elHelpBtn.setAttribute("aria-expanded", String(open));
  }

  elHelpBtn.addEventListener("click", () => {
    setHelpOpen(elHelpPopover.hidden);
  });

  elHelpPopover.querySelector("[data-close-help]").addEventListener("click", () => {
    setHelpOpen(false);
  });

  function exitPointerLockIfNeeded() {
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
  }

  function updateFpsButtonUi() {
    const locked = document.pointerLockElement === canvas;
    document.body.classList.toggle("is-fps-locked", locked);
    elFpsToggleBtn.setAttribute("aria-pressed", String(locked || appState.fpsModeEnabled));
    elFpsToggleBtn.textContent = locked ? "Active" : appState.fpsModeEnabled ? "Armed" : "Off";
  }

  function toggleFpsMode() {
    if (document.pointerLockElement === canvas) {
      appState.fpsModeEnabled = false;
      exitPointerLockIfNeeded();
      updateFpsButtonUi();
      return;
    }
    appState.fpsModeEnabled = true;
    setChatOpen(false);
    setHelpOpen(false);
    if (canvas.requestPointerLock) {
      try { canvas.requestPointerLock(); } catch (_) {}
    }
    updateFpsButtonUi();
  }

  elFpsToggleBtn.addEventListener("click", toggleFpsMode);
  graphicsButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      setGraphicsQuality(btn.getAttribute("data-gfx-mode"), { notify: true });
    });
  });
  if (elMoodPill) {
    elMoodPill.addEventListener("click", () => {
      unlockSoundscapeOnce();
      cycleAtmosphereMood({ notify: true });
    });
  }
  moodButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      unlockSoundscapeOnce();
      setAtmosphereMood(btn.getAttribute("data-mood"), { notify: true });
    });
  });
  if (elSoundscapeToggleBtn) {
    elSoundscapeToggleBtn.addEventListener("click", () => {
      if (!window.CrozierSoundscape) return;
      window.CrozierSoundscape.unlock();
      const on = window.CrozierSoundscape.toggleEnabled();
      syncSoundscapeUi();
      showToast({
        title: on ? "Barn Soundscape · On" : "Barn Soundscape · Muted",
        detail: on ? "Wye Valley birdsong, footsteps & room acoustics active" : "Ambient soundscape & footsteps silenced",
        tone: on ? "moss" : "accent",
        durationMs: 2200,
      });
    });
  }
  if (elSoundscapeSlider) {
    elSoundscapeSlider.addEventListener("input", () => {
      if (!window.CrozierSoundscape) return;
      window.CrozierSoundscape.unlock();
      window.CrozierSoundscape.setVolume(Number(elSoundscapeSlider.value) / 100);
      syncSoundscapeUi();
    });
  }
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement !== canvas) {
      appState.fpsModeEnabled = false;
    }
    updateFpsButtonUi();
  });

  // =========================================================================
  // 11. 3D RAYCASTING & OBJECT INTERACTION
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();

  function getInteractableRoots() {
    const list = world && Array.isArray(world.interactables) ? world.interactables : [];
    const roots = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;
      const obj = item.obj || item;
      if (obj && obj.visible !== false) roots.push(obj);
    }
    return roots;
  }

  function findInteractMeta(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.interactable) {
        return cur.userData.interactable;
      }
      cur = cur.parent;
    }
    return null;
  }

  function raycastAtNdc(ndcX, ndcY, maxDist = 18) {
    const roots = getInteractableRoots();
    if (!roots.length) return null;
    ndcVec.set(ndcX, ndcY);
    raycaster.setFromCamera(ndcVec, camera);
    raycaster.far = maxDist;
    const hits = raycaster.intersectObjects(roots, true);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      // Skip hidden ancestors
      let vis = true;
      let p = hit.object;
      while (p) {
        if (p.visible === false) {
          vis = false;
          break;
        }
        p = p.parent;
      }
      if (!vis) continue;
      const meta = findInteractMeta(hit.object);
      if (
        meta &&
        meta.type === "seat" &&
        player.seatState.mode !== "standing" &&
        player.seatState.seat &&
        meta.seatId === player.seatState.seat.id
      ) {
        continue;
      }
      if (meta) return meta;
    }
    return null;
  }

  function handleInteract(meta) {
    if (!meta) return;

    // 0. Interactive Seats (Sofas, Armchairs, Window Seat & Garden Oak Bench)
    if (meta.type === "seat") {
      sitOnSeat(meta.seat || meta.seatId);
      return;
    }

    // 1. Plinth 3 / Museum Plinth with 3D Inspector + optional Correx Sunshade Toggle
    if (meta.hasSunshadeToggle) {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(460);
      openInfoCard(meta);
      return;
    }

    // 1b. New HQ 2.0 Tactile Props (Walnut Wireless Radio, In-Tray, Crit Wall, Conservatory Easel, Living Desk Artifact)
    if (meta.type === "radio") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(470);
      openRadioCard();
      return;
    }
    if (meta.type === "intray") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(490);
      openIntrayCard();
      return;
    }
    if (meta.type === "benchtwin") {
      closeContextCard();
      openBenchTwin();
      return;
    }
    if (meta.type === "fab_a1mini") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(500);
      const firstStl =
        (appState.models || []).find((m) => String(m.url || "").toLowerCase().includes(".stl")) || {
          url: "/media/crozier/cutter_v22_to_print/head_clamp_plate.stl",
          title: "Head Clamp Plate (STL)",
          absPath: "/home/sam/Crozier/cutter_v22_to_print/head_clamp_plate.stl",
        };
      openInspector3D({
        url: firstStl.url,
        title: firstStl.title,
        absPath: firstStl.absPath || "",
        showA1Mini: true,
      });
      return;
    }
    if (meta.type === "fab_plywood") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(470);
      openFabricationCard("plywood", meta);
      return;
    }
    if (meta.type === "fab_pcb") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(480);
      openFabricationCard("pcb", meta);
      return;
    }
    if (meta.type === "fab_bom") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(480);
      openFabricationCard("bom", meta);
      return;
    }
    if (meta.type === "fab_signoff") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(520);
      openFabricationCard("signoff", meta);
      return;
    }
    if (meta.type === "critwall") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(450);
      openCritWall();
      return;
    }
    if (meta.type === "easel") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(440);
      openEaselCard();
      return;
    }
    if (meta.type === "desk_artifact" && meta.artifact && meta.artifact.url) {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(500);
      stageResolvedItem(meta.artifact, { keepSplit: false });
      return;
    }

    // 2. Main Personal Helper & Team Lead NPCs
    if (meta.type === "lead_npc" || meta.type === "helper" || meta.type === "assistant") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(460);
      if (IS_PUBLIC_MODE) {
        if (meta.isMainHelper || meta.type === "helper" || meta.type === "assistant") {
          if (tour) {
            if (tour.isActive()) tour.togglePause();
            else tour.openWelcome();
          }
        } else {
          const role = meta.publicRole || meta.title || "Crozier Studio Lead";
          const sub = meta.publicSubtitle || "Foundry Studio";
          const bio =
            meta.publicBio ||
            "Part of the St Briavels engineering team designing Crozier, our autonomous bracken-cutting robot.";
          showToast({
            title: `${role} · ${sub}`,
            detail: bio,
            tone: "moss",
            durationMs: 7500,
          });
        }
        return;
      }
      if (meta.isMainHelper || meta.type === "helper" || meta.type === "assistant") {
        chat.openThread(meta.conversationId || "", meta.title || appState.roomState.helperName);
      } else if (meta.conversationId) {
        chat.openThread(meta.conversationId, meta.title || "Team Lead");
      } else {
        chat.startNewThread();
        setChatOpen(true);
        showToast({
          title: "Open Studio Desk",
          detail: "Send a message to spin up a fresh team thread here.",
          tone: "ochre",
        });
      }
      return;
    }

    // 3. Ambient Sub-Agent NPC (toast only — does NOT open chat!)
    if (meta.type === "subagent_npc") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(390);
      const sub = meta.subagent || meta;
      const role = sub.role || meta.title || "Sub-Agent Coworker";
      const st = sub.state || "working";
      const steps = typeof sub.steps === "number" ? sub.steps : 0;
      const summary = sub.summary || "Working quietly in the background.";
      showToast({
        title: `${role} · ${st} (${steps} steps)`,
        detail: summary,
        tone: st === "working" ? "ochre" : "moss",
        durationMs: 6200,
      });
      return;
    }

    // 4. Barn TV
    if (meta.type === "tv") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(440);
      openTvRemoteCard();
      return;
    }

    // 5. Individual Book on Crozier Bookshelf
    if (meta.type === "book") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(480);
      const book =
        meta.book ||
        (meta.filename && appState.bookshelf.find((b) => b.filename === meta.filename)) || {
          title: meta.title || meta.label || "Crozier Edition",
          filename: meta.filename || "",
          url: meta.url || "",
          date: meta.date || "",
          editionLabel: meta.editionLabel || "",
          sizeKb: meta.sizeKb || 0,
          isCrozierEdition: meta.isCrozierEdition !== false,
        };
      openBookCard(book);
      return;
    }

    // 6. Bookshelf Frame & Library Reading Table (Crozier Edition Selector)
    if (meta.type === "press" || meta.type === "bookshelf") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(meta.type === "press" ? 450 : 430);
      const labelStr = String(meta.label || "");
      const kicker =
        meta.type === "bookshelf"
          ? "Crozier Bookshelf"
          : /botanical|specimen/i.test(labelStr)
          ? "Conservatory Field Table"
          : "Library Reading Table";
      openEditionSelectorCard({ kicker, preserveIndex: false });
      return;
    }

    // 7. Walnut Turntable
    if (meta.type === "turntable") {
      if (window.CrozierAudio) {
        window.CrozierAudio.togglePlay();
      }
      openTurntableCard();
      return;
    }

    // 8. Wall Artwork -> Minimal Lightbox
    if (meta.type === "artwork") {
      if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(410);
      openArtworkLightbox(meta.artwork || meta);
      return;
    }

    // 8B. Live-Time Cotswold Brass Wall Clock
    if (meta.type === "clock") {
      if (window.CrozierSoundscape && typeof window.CrozierSoundscape.playClockChime === "function") {
        window.CrozierSoundscape.unlock();
        window.CrozierSoundscape.playClockChime();
      } else if (window.CrozierAudio) {
        window.CrozierAudio.playMechanicalClick(540);
      }
      const now = new Date();
      const timeStr = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      const dateStr = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const moodMeta = ATMOSPHERE_META[currentAtmosphereMood] || ATMOSPHERE_META.morning;
      showToast({
        title: `Cotswold Barn Clock · ${timeStr}`,
        detail: `${dateStr} · St Briavels (${moodMeta.label})`,
        tone: "ochre",
        durationMs: 4200,
      });
      return;
    }

    // 8C. Interactive Wye Valley Field Notes & Archival Plates
    if (meta.type === "story_note") {
      if (window.CrozierSoundscape && typeof window.CrozierSoundscape.playPageTurn === "function") {
        window.CrozierSoundscape.unlock();
        window.CrozierSoundscape.playPageTurn();
      } else if (window.CrozierAudio) {
        window.CrozierAudio.playMechanicalClick(430);
      }
      openStoryNoteCard(meta);
      return;
    }

    // 9. Workbench / Museum Plinth fallback
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(400);
    openInfoCard(meta);
  }

  // =========================================================================
  // 12. POINTER, KEYBOARD & XBOX GAMEPAD INPUT
  // =========================================================================
  const keysDown = new Set();
  let dragActive = false;
  let dragMoved = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let hoverThrottleTs = 0;
  let lastPointerMoveTs = 0;
  let centerTargetMeta = null;

  let lastHoverText = "";
  let lastHoverHidden = true;
  let lastCanvasHovering = false;
  let lastBodyCenterTarget = false;
  let lastBodyFpsTarget = false;

  function syncCenterTargetClasses(hasTarget) {
    const wantCenter = Boolean(hasTarget);
    if (wantCenter !== lastBodyCenterTarget) {
      lastBodyCenterTarget = wantCenter;
      document.body.classList.toggle("is-center-target", wantCenter);
    }
    const wantFps = wantCenter && document.pointerLockElement === canvas;
    if (wantFps !== lastBodyFpsTarget) {
      lastBodyFpsTarget = wantFps;
      document.body.classList.toggle("is-fps-target", wantFps);
    }
  }

  function setHoverMeta(meta, source = "pointer") {
    appState.hoveredMeta = meta;
    const wantHovering = Boolean(meta) && !dragActive && source === "pointer";
    if (wantHovering !== lastCanvasHovering) {
      lastCanvasHovering = wantHovering;
      canvas.classList.toggle("is-hovering", wantHovering);
    }
    if (source === "center") {
      centerTargetMeta = meta;
      syncCenterTargetClasses(Boolean(meta));
    }

    let nextText = "";
    let nextHidden = true;
    if (meta && meta.label) {
      nextText = meta.label;
      nextHidden = false;
    } else if (meta && meta.title) {
      nextText = `Click · ${meta.title}`;
      nextHidden = false;
    }

    if (!nextHidden && nextText !== lastHoverText) {
      lastHoverText = nextText;
      elHoverPrompt.textContent = nextText;
    }
    if (nextHidden !== lastHoverHidden) {
      lastHoverHidden = nextHidden;
      elHoverPrompt.hidden = nextHidden;
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (document.pointerLockElement === canvas) {
      const hit = raycastAtNdc(0, 0);
      if (hit) handleInteract(hit);
      return;
    }
    dragActive = true;
    dragMoved = 0;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    canvas.classList.add("is-dragging");
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (document.pointerLockElement === canvas) {
      player.glide = null;
      player.yaw -= (e.movementX || 0) * 0.0023;
      player.pitch = clamp(player.pitch - (e.movementY || 0) * 0.0023, -1.36, 1.22);
      return;
    }

    if (dragActive) {
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      dragMoved += Math.hypot(dx, dy);
      if (dragMoved > 3) {
        const tourBusy = tour && tour.isActive() && tour.getState().phase !== "completed";
        if (!tourBusy) {
          player.glide = null;
          player.yaw -= dx * 0.0034;
          player.pitch = clamp(player.pitch - dy * 0.0034, -1.36, 1.22);
        }
      }
      return;
    }

    // Gentle hover raycast
    const now = performance.now();
    lastPointerMoveTs = now;
    if (now - hoverThrottleTs > 45) {
      hoverThrottleTs = now;
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const ptrHit = raycastAtNdc(nx, ny);
      if (ptrHit) {
        setHoverMeta(ptrHit, "pointer");
      } else {
        setHoverMeta(centerTargetMeta, "center");
      }
    }
  });

  function finishPointerDrag(e) {
    if (!dragActive) return;
    dragActive = false;
    canvas.classList.remove("is-dragging");
    if (dragMoved < 6 && e) {
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hit = raycastAtNdc(nx, ny);
      if (hit) handleInteract(hit);
    }
  }

  canvas.addEventListener("pointerup", finishPointerDrag);
  canvas.addEventListener("pointercancel", () => {
    dragActive = false;
    canvas.classList.remove("is-dragging");
  });

  window.addEventListener("keydown", (e) => {
    // Global quick-toggle for the frosted live `agy` PTY overlay (works even while focused inside agy)
    if ((e.ctrlKey && e.code === "Backquote") || (e.altKey && e.code === "Space")) {
      if (IS_PUBLIC_MODE) return;
      e.preventDefault();
      chat.toggle();
      return;
    }

    // Global F5 Voice Record shortcut (never accidentally reload the 3D Barn page on plain F5)
    if ((e.code === "F5" || e.key === "F5") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (IS_PUBLIC_MODE) return;
      e.preventDefault();
      if (!e.repeat && typeof chat.triggerVoiceToggle === "function") {
        chat.triggerVoiceToggle();
      }
      return;
    }

    // When the live `agy` terminal is focused, pass Escape, /, Tab, and every key straight through to `agy`
    const activeEl = document.activeElement;
    const inChatOverlay = Boolean(activeEl && activeEl.closest && activeEl.closest("#chat-overlay"));
    if (chat.isOpen() && inChatOverlay) {
      return;
    }

    // Personal Helper Guided Tour & Front-Door Welcome Card keyboard shortcuts
    if (!isEditableTarget(activeEl) && tour && tour.handleKeyDown(e)) {
      return;
    }

    if (e.key === "Escape") {
      if (isFieldFolioOpen()) {
        closeFieldFolio();
        return;
      }
      if (!elLightbox.hidden && chat.isOpen()) {
        setChatOpen(false);
        return;
      }
      if (!elLightbox.hidden) {
        closeLightbox();
        return;
      }
      if (!elHelpPopover.hidden) {
        setHelpOpen(false);
        return;
      }
      if (chat.isOpen()) {
        setChatOpen(false);
        return;
      }
      if (appState.activeCard) {
        closeContextCard();
        return;
      }
      return;
    }

    // Do not hijack typing inside inputs/textareas/selects
    if (isEditableTarget(activeEl)) return;

    // Snap 3D POV screenshot + coordinates straight into agy with [P]
    if (!IS_PUBLIC_MODE && elLightbox.hidden && (e.key === "p" || e.key === "P") && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      captureBarnViewToAgy();
      return;
    }

    // Toggle Split-View ("Spread & Talk") with [S] whenever a viewer lightbox is open
    if (!IS_PUBLIC_MODE && !elLightbox.hidden && (e.key === "s" || e.key === "S") && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      toggleSplitView();
      return;
    }

    // Keyboard scroll support while Edition Reader is open
    if (!elLightbox.hidden && appState.readerMode && !chat.isOpen()) {
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        scrollEditionReader(e.key === "PageDown" ? 420 : 120);
        return;
      }
      if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        scrollEditionReader(e.key === "PageUp" ? -420 : -120);
        return;
      }
    }

    // Keyboard navigation inside the Library Reading Table Edition Selector
    if (appState.activeCard === "selector" && elLightbox.hidden && !chat.isOpen()) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        moveEditionSelection(1);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        moveEditionSelection(-1);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSelectorFilter("editions");
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setSelectorFilter("all");
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const selected = getSelectedEdition();
        if (selected) openEditionReader(selected);
        return;
      }
    }

    if (e.key === "/" || e.key === "Tab") {
      if (IS_PUBLIC_MODE) return;
      e.preventDefault();
      chat.toggle();
      return;
    }

    if (e.key >= "1" && e.key <= String(LANDMARKS.length) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      jump(Number(e.key) - 1);
      return;
    }

    if ((e.key === "h" || e.key === "H") && !e.metaKey && !e.ctrlKey) {
      summonHelperWithToast();
      return;
    }

    if (e.code === "Space" && !e.metaKey && !e.ctrlKey && !e.altKey && elLightbox.hidden && !chat.isOpen()) {
      const tag = activeEl ? activeEl.tagName : "";
      if (tag !== "BUTTON" && tag !== "A") {
        e.preventDefault();
        if (player.seatState.mode === "seated" || player.seatState.mode === "sitting_down") {
          standUp();
        } else if (player.seatState.mode === "standing") {
          triggerJump();
        }
        return;
      }
    }

    if ((e.key === "e" || e.key === "E") && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const hit = centerTargetMeta || raycastAtNdc(0, 0);
      if (hit) {
        e.preventDefault();
        handleInteract(hit);
      } else if (player.seatState.mode === "seated" || player.seatState.mode === "sitting_down") {
        e.preventDefault();
        standUp();
      }
      return;
    }

    if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey) {
      toggleFpsMode();
      return;
    }

    if ((e.key === "m" || e.key === "M") && !e.metaKey && !e.ctrlKey && !e.altKey) {
      unlockSoundscapeOnce();
      cycleAtmosphereMood({ notify: true });
      return;
    }

    keysDown.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    keysDown.delete(e.code);
  });

  window.addEventListener("blur", () => {
    keysDown.clear();
    dragActive = false;
    canvas.classList.remove("is-dragging");
  });

  // Xbox / Gamepad mode-aware controller (Explore + Voice F5 + agy PTY + Reader + Cards)
  const prevPadButtons = new Map();
  const dpadRepeatNextTs = new Map();
  const DPAD_REPEAT_INITIAL_MS = 320;
  const DPAD_REPEAT_INTERVAL_MS = 110;
  let hasGamepadBodyClass = false;
  let gamepadCursorHidden = false;
  let lastCursorRevealX = -1;
  let lastCursorRevealY = -1;
  let smoothMoveX = 0;

  // Virtual Left-Stick Pointer Cursor inside the HTML / PDF Edition Reader
  const readerCursor = {
    el: null,
    tagEl: null,
    active: false,
    x: 0,
    y: 0,
    hoverEl: null,
    hoverInFrame: false,
    clickTimer: 0,
  };

  function ensureReaderCursorEl() {
    if (readerCursor.el) return readerCursor.el;
    const div = document.createElement("div");
    div.id = "reader-gp-cursor";
    div.className = "reader-gp-cursor";
    div.hidden = true;
    const tag = document.createElement("span");
    tag.className = "reader-gp-cursor-tag";
    tag.innerHTML = `<span class="gp-badge gp-a" style="display:inline-flex;min-width:15px;height:15px;font-size:10px;">A</span> <span class="reader-gp-cursor-label">Click</span>`;
    div.appendChild(tag);
    document.body.appendChild(div);
    readerCursor.el = div;
    readerCursor.tagEl = tag.querySelector(".reader-gp-cursor-label");
    return div;
  }

  function hideReaderVirtualCursor() {
    readerCursor.active = false;
    readerCursor.hoverEl = null;
    readerCursor.hoverInFrame = false;
    if (readerCursor.el) {
      readerCursor.el.hidden = true;
      readerCursor.el.classList.remove("is-hover", "is-click");
    }
  }

  function resolveReaderCursorTarget(cx, cy) {
    const interactiveSel = "a[href], button, input, select, textarea, label, summary, audio, [role='button'], [tabindex]:not([tabindex='-1']), [onclick]";
    // 1. Check top reader bar controls first (Split View, Quote -> agy, New Tab, Radio 4, Close)
    if (elLightboxReaderBar && !elLightboxReaderBar.hidden) {
      const barRect = elLightboxReaderBar.getBoundingClientRect();
      if (cx >= barRect.left && cx <= barRect.right && cy >= barRect.top && cy <= barRect.bottom) {
        const hit = document.elementFromPoint(cx, cy);
        const btn = hit && hit.closest ? hit.closest("a, button") : null;
        if (btn && elLightboxReaderBar.contains(btn)) {
          return { el: btn, inFrame: false, label: (btn.textContent || "Click").replace(/\s+/g, " ").trim().slice(0, 22) };
        }
      }
    }
    // 2. Check inside the edition iframe
    const frame = document.getElementById("edition-reader-frame");
    if (frame) {
      const r = frame.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
        try {
          const doc = frame.contentDocument;
          if (doc && typeof doc.elementFromPoint === "function") {
            const raw = doc.elementFromPoint(cx - r.left, cy - r.top);
            if (raw) {
              const target = raw.closest ? raw.closest(interactiveSel) : null;
              if (target) {
                let lbl = "Click";
                if (target.tagName === "AUDIO") lbl = target.paused ? "Play Audio" : "Pause Audio";
                else if (target.tagName === "INPUT" && target.type === "checkbox") lbl = target.checked ? "Uncheck" : "Check";
                else if (target.tagName === "SELECT") lbl = "Next Option";
                else if (target.tagName === "A") lbl = "Open Link";
                else if (target.tagName === "SUMMARY") lbl = "Toggle";
                else if (target.textContent) {
                  const t = target.textContent.replace(/\s+/g, " ").trim();
                  if (t) lbl = t.slice(0, 20);
                }
                return { el: target, inFrame: true, label: lbl };
              }
            }
          }
        } catch (_) {}
      }
    }
    return { el: null, inFrame: false, label: "" };
  }

  function moveReaderVirtualCursor(dx, dy, dt) {
    const card = elLightbox && !elLightbox.hidden ? (elLightbox.querySelector(".lightbox-frame") || elLightbox) : null;
    if (!card) return;
    const bounds = card.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const el = ensureReaderCursorEl();
    if (!readerCursor.active) {
      readerCursor.x = bounds.left + bounds.width * 0.5;
      readerCursor.y = bounds.top + bounds.height * 0.45;
      readerCursor.active = true;
    }
    const speed = 780;
    readerCursor.x = clamp(readerCursor.x + dx * speed * dt, bounds.left + 8, bounds.right - 8);
    readerCursor.y = clamp(readerCursor.y + dy * speed * dt, bounds.top + 8, bounds.bottom - 8);

    // Gentle edge auto-scroll when pushing cursor against top/bottom of iframe
    const frame = document.getElementById("edition-reader-frame");
    if (frame) {
      const fr = frame.getBoundingClientRect();
      if (dy > 0.25 && readerCursor.y >= fr.bottom - 38) {
        scrollEditionReader(dy * 640 * dt);
      } else if (dy < -0.25 && readerCursor.y <= fr.top + 38 && readerCursor.y >= fr.top) {
        scrollEditionReader(dy * 640 * dt);
      }
    }

    el.hidden = false;
    el.style.left = `${Math.round(readerCursor.x)}px`;
    el.style.top = `${Math.round(readerCursor.y)}px`;

    const hit = resolveReaderCursorTarget(readerCursor.x, readerCursor.y);
    readerCursor.hoverEl = hit.el;
    readerCursor.hoverInFrame = hit.inFrame;
    el.classList.toggle("is-hover", Boolean(hit.el));
    if (readerCursor.tagEl && hit.label) {
      readerCursor.tagEl.textContent = hit.label;
    }
  }

  function clickReaderVirtualCursor() {
    if (!readerCursor.active) return false;
    const hit = resolveReaderCursorTarget(readerCursor.x, readerCursor.y);
    const el = ensureReaderCursorEl();
    el.classList.add("is-click");
    clearTimeout(readerCursor.clickTimer);
    readerCursor.clickTimer = setTimeout(() => el.classList.remove("is-click"), 140);

    if (!hit.el) return false;
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(560);
    const target = hit.el;
    try {
      if (target.tagName === "AUDIO") {
        if (target.paused) target.play().catch(() => {});
        else target.pause();
        showToast({
          title: target.paused ? "Audio Paused" : "Audio Playing",
          detail: appState.readerBook ? appState.readerBook.title : "Embedded debrief",
          tone: "ochre",
          durationMs: 1800,
        });
        return true;
      }
      if (target.tagName === "SELECT" && target.options && target.options.length) {
        target.selectedIndex = (target.selectedIndex + 1) % target.options.length;
        target.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
      if (target.tagName === "A" && target.target === "_blank" && target.href) {
        const win = window.open(target.href, "_blank", "noopener,noreferrer");
        if (!win) {
          showToast({ title: "New Tab Blocked", detail: "Allow popups for 127.0.0.1 once, or click ↗ with mouse.", tone: "ochre" });
        }
        return true;
      }
      if (typeof target.focus === "function") target.focus({ preventScroll: true });
      const win = target.ownerDocument && target.ownerDocument.defaultView ? target.ownerDocument.defaultView : window;
      const evOpts = { bubbles: true, cancelable: true, view: win };
      target.dispatchEvent(new win.MouseEvent("mousedown", evOpts));
      target.dispatchEvent(new win.MouseEvent("mouseup", evOpts));
      target.click();
      return true;
    } catch (_) {
      return false;
    }
  }

  function openReaderBookInNewTab() {
    if (!appState.readerBook || !appState.readerBook.url) return;
    if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(540);
    const win = window.open(appState.readerBook.url, "_blank", "noopener,noreferrer");
    if (win) {
      showToast({
        title: "Opened in New Tab",
        detail: appState.readerBook.title || appState.readerBook.filename || "Document",
        tone: "moss",
        durationMs: 2200,
      });
    } else {
      showToast({
        title: "Popup Blocked by Browser",
        detail: "Allow popups for 127.0.0.1 once so R3 can open new tabs cleanly.",
        tone: "ochre",
        durationMs: 3200,
      });
    }
  }

  function toggleReaderMatchingRadio4() {
    if (!appState.readerBook || !window.CrozierRadio) return;
    const match = window.CrozierRadio.findMatchingDebrief(appState.readerBook);
    if (match) {
      const curR = window.CrozierRadio.getState();
      if (curR.url === match.url) window.CrozierRadio.togglePlay();
      else window.CrozierRadio.playTrack(match);
      showToast({ title: "Walnut Wireless · Radio 4", detail: match.title, tone: "ochre", durationMs: 2400 });
    } else {
      showToast({ title: "Walnut Wireless", detail: "No matching Radio 4 debrief for this doc.", tone: "ochre", durationMs: 2000 });
    }
  }

  function setGamepadCursorHidden(hidden) {
    const next = Boolean(hidden);
    if (!next) hideReaderVirtualCursor();
    if (next !== gamepadCursorHidden) {
      gamepadCursorHidden = next;
      document.body.classList.toggle("is-gamepad-active", next);
    }
  }

  window.addEventListener(
    "pointermove",
    (e) => {
      if (!gamepadCursorHidden) return;
      if (lastCursorRevealX < 0) {
        lastCursorRevealX = e.clientX;
        lastCursorRevealY = e.clientY;
        return;
      }
      if (Math.hypot(e.clientX - lastCursorRevealX, e.clientY - lastCursorRevealY) > 6) {
        setGamepadCursorHidden(false);
        lastCursorRevealX = -1;
        lastCursorRevealY = -1;
      }
    },
    { passive: true }
  );
  window.addEventListener("pointerdown", () => setGamepadCursorHidden(false), { passive: true });
  let smoothMoveY = 0;
  let smoothLookX = 0;
  let smoothLookY = 0;
  let chatScrollAccum = 0;

  function setHasGamepadClass(active) {
    const next = Boolean(active);
    if (next !== hasGamepadBodyClass) {
      hasGamepadBodyClass = next;
      document.body.classList.toggle("has-gamepad", next);
      syncSeatedHint();
    }
  }

  window.addEventListener("gamepadconnected", () => setHasGamepadClass(true));
  window.addEventListener("gamepaddisconnected", () => {
    if (!navigator.getGamepads) {
      setHasGamepadClass(false);
      return;
    }
    const pads = navigator.getGamepads();
    let any = false;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        any = true;
        break;
      }
    }
    setHasGamepadClass(any);
  });

  function shapeStick(raw, dz = 0.16, quadBlend = 0.65) {
    const v = raw || 0;
    const abs = Math.abs(v);
    if (abs <= dz) return 0;
    const norm = (abs - dz) / (1 - dz);
    const curved = norm * (1 - quadBlend) + norm * norm * quadBlend;
    return Math.sign(v) * curved;
  }

  // Keep screen awake while actively using the Xbox controller (GNOME/Wayland ignores evdev gamepad for idle dim)
  let screenWakeLock = null;
  let lastGamepadActivityTs = 0;
  let wakeLockRequestPending = false;
  const WAKE_LOCK_IDLE_MS = 5 * 60 * 1000;

  function ensureGamepadWakeLock() {
    if (!navigator.wakeLock || typeof navigator.wakeLock.request !== "function") return;
    if (document.visibilityState !== "visible") return;
    if (screenWakeLock || wakeLockRequestPending) return;
    wakeLockRequestPending = true;
    navigator.wakeLock
      .request("screen")
      .then((sentinel) => {
        screenWakeLock = sentinel;
        sentinel.addEventListener("release", () => {
          if (screenWakeLock === sentinel) screenWakeLock = null;
        });
      })
      .catch(() => {})
      .finally(() => {
        wakeLockRequestPending = false;
      });
  }

  function releaseGamepadWakeLock() {
    if (!screenWakeLock) return;
    const s = screenWakeLock;
    screenWakeLock = null;
    try { s.release(); } catch (_) {}
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      releaseGamepadWakeLock();
    } else if (lastGamepadActivityTs && performance.now() - lastGamepadActivityTs < WAKE_LOCK_IDLE_MS) {
      ensureGamepadWakeLock();
    }
  });

  function pollGamepad(dt) {
    if (!navigator.getGamepads) {
      setHasGamepadClass(false);
      return { moveF: 0, moveR: 0, sprint: false };
    }
    const pads = navigator.getGamepads();
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) {
      setHasGamepadClass(false);
      setGamepadCursorHidden(false);
      releaseGamepadWakeLock();
      smoothMoveX = 0;
      smoothMoveY = 0;
      smoothLookX = 0;
      smoothLookY = 0;
      chatScrollAccum = 0;
      return { moveF: 0, moveR: 0, sprint: false };
    }

    setHasGamepadClass(true);

    const now = performance.now();
    const isPressed = (idx, triggerThresh = 0, wasPressed = false) => {
      const b = pad.buttons[idx];
      if (!b) return false;
      if (triggerThresh > 0) {
        if (typeof b.value === "number") {
          // Schmitt-trigger hysteresis prevents analog finger wobble from firing RT twice
          return wasPressed ? b.value > triggerThresh * 0.45 : b.value > triggerThresh;
        }
        return Boolean(b.pressed);
      }
      return Boolean(b.pressed);
    };

    const sampleBtn = (idx, { triggerThresh = 0, repeat = false } = {}) => {
      const prev = Boolean(prevPadButtons.get(idx));
      const cur = isPressed(idx, triggerThresh, prev);
      prevPadButtons.set(idx, cur);
      if (!cur) {
        if (repeat) dpadRepeatNextTs.delete(idx);
        return { held: false, just: false, rep: false };
      }
      if (!prev) {
        if (repeat) dpadRepeatNextTs.set(idx, now + DPAD_REPEAT_INITIAL_MS);
        return { held: true, just: true, rep: true };
      }
      let rep = false;
      if (repeat) {
        const nextTs = dpadRepeatNextTs.get(idx) || 0;
        if (now >= nextTs) {
          dpadRepeatNextTs.set(idx, now + DPAD_REPEAT_INTERVAL_MS);
          rep = true;
        }
      }
      return { held: true, just: false, rep };
    };

    const sampleVirtual = (key, cur, repeat = false) => {
      const prev = Boolean(prevPadButtons.get(key));
      prevPadButtons.set(key, Boolean(cur));
      if (!cur) {
        if (repeat) dpadRepeatNextTs.delete(key);
        return { held: false, just: false, rep: false };
      }
      if (!prev) {
        if (repeat) dpadRepeatNextTs.set(key, now + DPAD_REPEAT_INITIAL_MS);
        return { held: true, just: true, rep: true };
      }
      let rep = false;
      if (repeat) {
        const nextTs = dpadRepeatNextTs.get(key) || 0;
        if (now >= nextTs) {
          dpadRepeatNextTs.set(key, now + DPAD_REPEAT_INTERVAL_MS);
          rep = true;
        }
      }
      return { held: true, just: false, rep };
    };

    // Sample all buttons up front every frame so mode transitions never leak stale edges
    const btnA = sampleBtn(0);
    const btnB = sampleBtn(1);
    const btnX = sampleBtn(2);
    const btnY = sampleBtn(3);
    const btnLB = sampleBtn(4);
    const btnRB = sampleBtn(5);
    const btnLT = sampleBtn(6, { triggerThresh: 0.4 });
    const btnRT = sampleBtn(7, { triggerThresh: 0.45 });
    const btnView = sampleBtn(8);
    const btnMenu = sampleBtn(9);
    const btnL3 = sampleBtn(10);
    const btnR3 = sampleBtn(11);
    const btnShare = sampleBtn(17); // Xbox Series X|S Share button (when exposed by browser)
    // Support both W3C standard D-Pad buttons[12..15] AND Linux Firefox evdev hat axes[6..7]
    const hatX = pad.axes && pad.axes.length > 6 ? pad.axes[6] : 0;
    const hatY = pad.axes && pad.axes.length > 7 ? pad.axes[7] : 0;
    const dpadUp = sampleVirtual("dpadUp", isPressed(12) || hatY < -0.5, true);
    const dpadDown = sampleVirtual("dpadDown", isPressed(13) || hatY > 0.5, true);
    const dpadLeft = sampleVirtual("dpadLeft", isPressed(14) || hatX < -0.5, true);
    const dpadRight = sampleVirtual("dpadRight", isPressed(15) || hatX > 0.5, true);

    // Smoothly shaped analog sticks (quadratic blend for crisp micro-aim on book spines)
    const rawMoveX = shapeStick(pad.axes[0], 0.16, 0.45);
    const rawMoveY = shapeStick(pad.axes[1], 0.16, 0.45);
    const rawLookX = shapeStick(pad.axes[2], 0.15, 0.68);
    const rawLookY = shapeStick(pad.axes[3], 0.15, 0.68);
    const lsLeft = sampleVirtual("lsLeft", rawMoveX < -0.55, true);
    const lsRight = sampleVirtual("lsRight", rawMoveX > 0.55, true);
    const lsUp = sampleVirtual("lsUp", rawMoveY < -0.55, true);
    const lsDown = sampleVirtual("lsDown", rawMoveY > 0.55, true);

    // Hide mouse cursor / grab hand automatically whenever the Xbox controller is actively used
    const anyPadInput =
      Math.abs(rawMoveX) > 0.01 ||
      Math.abs(rawMoveY) > 0.01 ||
      Math.abs(rawLookX) > 0.01 ||
      Math.abs(rawLookY) > 0.01 ||
      btnA.held || btnB.held || btnX.held || btnY.held ||
      btnLB.held || btnRB.held || btnLT.held || btnRT.held ||
      btnView.held || btnMenu.held || btnL3.held || btnR3.held ||
      dpadUp.held || dpadDown.held || dpadLeft.held || dpadRight.held;
    if (anyPadInput) {
      setGamepadCursorHidden(true);
      lastGamepadActivityTs = now;
      ensureGamepadWakeLock();
    } else if (screenWakeLock && lastGamepadActivityTs && now - lastGamepadActivityTs > WAKE_LOCK_IDLE_MS) {
      releaseGamepadWakeLock();
    }

    const moveAlpha = 1 - Math.exp(-dt * 16);
    const lookAlpha = 1 - Math.exp(-dt * 20);
    smoothMoveX += (rawMoveX - smoothMoveX) * moveAlpha;
    smoothMoveY += (rawMoveY - smoothMoveY) * moveAlpha;
    smoothLookX += (rawLookX - smoothLookX) * lookAlpha;
    smoothLookY += (rawLookY - smoothLookY) * lookAlpha;

    // -----------------------------------------------------------------
    // MODE 0A: GUIDED FACILITY TOUR OR FRONT-DOOR WELCOME CARD
    // -----------------------------------------------------------------
    if (tour && (tour.isActive() || tour.isWelcomeOpen())) {
      tour.handleGamepad({
        a: btnA.just,
        b: btnB.just,
        x: btnX.just,
        lb: btnLB.just,
        rb: btnRB.just,
      });
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // -----------------------------------------------------------------
    // GLOBAL CONTROLS (consistent across EVERY mode!)
    // -----------------------------------------------------------------
    // [Menu ☰] Always toggles the tabbed Field Folio (Threads tab when in Chat; pinned Viewer tools in Viewers)
    if (btnMenu.just) {
      if (!elHelpPopover.hidden) {
        setHelpOpen(false);
      } else {
        toggleFieldFolio();
      }
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // [RT] Toggle built-in agy Voice Record (F5) — opens Split-View if a viewer is open!
    if (!IS_PUBLIC_MODE && btnRT.just) {
      if (isFieldFolioOpen()) closeFieldFolio();
      if (!elLightbox.hidden && !chat.isOpen()) {
        setSplitView(true);
      }
      const fired =
        typeof chat.triggerVoiceToggle === "function"
          ? chat.triggerVoiceToggle() !== false
          : (setChatOpen(true), true);
      if (fired) {
        if (window.CrozierAudio) window.CrozierAudio.playMechanicalClick(560);
        const nowRec = typeof chat.isVoiceActive === "function" && chat.isVoiceActive();
        showToast({
          title: nowRec ? "Voice Recording Started" : "Voice Recording Stopped",
          detail: nowRec ? "A Stop & Send · RT Stop & Review · B Discard" : "Review text, then press A to send",
          tone: nowRec ? "accent" : "moss",
          durationMs: 2200,
        });
      }
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // [Y] Smart Split-View when a viewer is open; otherwise toggle translucent agy overlay
    if (!IS_PUBLIC_MODE && btnY.just) {
      if (isFieldFolioOpen()) {
        closeFieldFolio();
        if (!elLightbox.hidden) setSplitView(true);
        else setChatOpen(true);
      } else if (!elLightbox.hidden) {
        toggleSplitView();
      } else {
        chat.toggle();
      }
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // -----------------------------------------------------------------
    // MODE 0: FIELD FOLIO OPEN (Centered 4-Tab Game Pause Menu)
    // -----------------------------------------------------------------
    if (isFieldFolioOpen()) {
      if (btnB.just) {
        closeFieldFolio();
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (btnLB.just) {
        switchFolioTab(-1);
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (btnRB.just) {
        switchFolioTab(1);
        return { moveF: 0, moveR: 0, sprint: false };
      }
      const rowStride = folioState.tab === "desk" ? 4 : folioState.tab === "rooms" ? 3 : 1;
      if (dpadUp.rep || lsUp.rep) moveFolioSelection(-rowStride);
      if (dpadDown.rep || lsDown.rep) moveFolioSelection(rowStride);
      if (dpadLeft.rep || lsLeft.rep) moveFolioSelection(-1);
      if (dpadRight.rep || lsRight.rep) moveFolioSelection(1);

      if (elFolioBody && Math.abs(smoothLookY) > 0.05) {
        elFolioBody.scrollTop += smoothLookY * 620 * dt;
      }

      const selected = folioState.items[folioState.index];
      if (selected && selected.isHoldInterrupt) {
        if (btnA.just) {
          folioState.holdActive = true;
          folioState.holdFired = false;
          folioState.holdStartTs = performance.now();
          updateFolioHoldProgress(folioState.holdStartTs);
        } else if (btnA.held && folioState.holdActive && !folioState.holdFired) {
          updateFolioHoldProgress(performance.now());
        } else if (!btnA.held && folioState.holdActive && !folioState.holdFired) {
          resetFolioHold("Released early — agent kept running undisturbed!");
        }
      } else {
        if (folioState.holdActive) resetFolioHold();
        if (btnA.just && selected && typeof selected.run === "function") {
          selected.run();
        }
      }

      if (btnX.just && selected && typeof selected.closeAction === "function") {
        selected.closeAction();
      }
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // -----------------------------------------------------------------
    // MODE 1: LIVE `agy` OVERLAY OPEN (including Split-View!)
    // -----------------------------------------------------------------
    if (chat.isOpen()) {
      const inSplit = Boolean(!elLightbox.hidden && chat && typeof chat.isSplitMode === "function" && chat.isSplitMode());
      // Safe 3-step B priority stack: (1) Discard active Voice -> (2) Exit Split-View -> (3) Hide Chat
      if (btnB.just) {
        if (typeof chat.isVoiceActive === "function" && chat.isVoiceActive()) {
          chat.discardVoice();
          showToast({
            title: "Voice Recording Discarded",
            detail: "Press RT to record again, or B again to hide chat.",
            tone: "ochre",
            durationMs: 2000,
          });
        } else if (inSplit) {
          setSplitView(false);
        } else {
          setChatOpen(false);
        }
        return { moveF: 0, moveR: 0, sprint: false };
      }
      // In Split-View, Left Stick smoothly drives the LEFT Viewer while right hand talks to agy!
      if (inSplit) {
        if (appState.readerMode && Math.abs(smoothMoveY) > 0.04) {
          scrollEditionReader(smoothMoveY * 850 * dt);
        } else if (appState.lightboxMode === "critwall" && window.CrozierCritWall && window.CrozierCritWall.isActive() && Math.abs(smoothMoveX) > 0.04) {
          window.CrozierCritWall.nudgeWipe(smoothMoveX * 60 * dt);
        } else if (appState.lightboxMode === "inspector3d" && window.CrozierInspector3D && window.CrozierInspector3D.isActive()) {
          if (Math.abs(smoothMoveX) > 0.04 || Math.abs(smoothMoveY) > 0.04) {
            window.CrozierInspector3D.orbitBy(-smoothMoveX * dt * 2.0, 0, smoothMoveY * dt * 2.2);
          }
        } else if (appState.lightboxMode === "benchtwin" && window.CrozierBenchTwin && window.CrozierBenchTwin.isActive()) {
          if (Math.abs(smoothMoveX) > 0.08) {
            window.CrozierBenchTwin.scrubBy(smoothMoveX * dt * 48);
          }
        }
      }
      if (btnLB.just && typeof chat.cycleThread === "function") {
        chat.cycleThread(-1);
      }
      if (btnRB.just && typeof chat.cycleThread === "function") {
        chat.cycleThread(1);
      }
      // [View ⧉] Consistently means "Send / Stage to agy" — stages latest file path into Split-View (NEVER raw Esc!)
      if (btnView.just) {
        stageLatestAgyFile();
        return { moveF: 0, moveR: 0, sprint: false };
      }
      // [R3] Jump scroll to bottom of agy transcript
      if (btnR3.just && typeof chat.scrollToBottom === "function") {
        chat.scrollToBottom();
      }
      // [A] Confirm / Send — if Voice is live, Stop & Send in one smooth motion!
      if (btnA.just) {
        if (typeof chat.isVoiceActive === "function" && chat.isVoiceActive() && typeof chat.stopAndSendVoice === "function") {
          chat.stopAndSendVoice();
          showToast({ title: "Voice Sent", detail: "Stopped dictation and pressed Enter.", tone: "moss", durationMs: 1800 });
        } else if (typeof chat.sendRaw === "function") {
          chat.sendRaw("\r");
        }
      }
      if (btnX.just && typeof chat.pasteRoomContext === "function") {
        chat.pasteRoomContext();
      }
      if (typeof chat.sendRaw === "function") {
        if (dpadUp.rep) chat.sendRaw("\x1b[A");
        if (dpadDown.rep) chat.sendRaw("\x1b[B");
        if (dpadLeft.rep) chat.sendRaw("\x1b[D");
        if (dpadRight.rep) chat.sendRaw("\x1b[C");
      }
      if (typeof chat.scrollLines === "function" && Math.abs(smoothLookY) > 0.02) {
        chatScrollAccum += smoothLookY * dt * 26;
        if (Math.abs(chatScrollAccum) >= 1) {
          const lines = Math.trunc(chatScrollAccum);
          chatScrollAccum -= lines;
          chat.scrollLines(lines);
        }
      } else {
        chatScrollAccum = 0;
      }
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // -----------------------------------------------------------------
    // MODE 2: IN-PAGE CROZIER EDITION READER / VIDEO THEATRE / CRIT WALL / 3D INSPECTOR
    // -----------------------------------------------------------------
    if (!elLightbox.hidden) {
      if (btnB.just) {
        closeLightbox();
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (appState.readerMode) {
        // Right Stick smoothly scrolls the document; Left Stick drives the virtual pointer cursor!
        const scrollVel = smoothLookY * 1180;
        if (Math.abs(scrollVel) > 6) {
          scrollEditionReader(scrollVel * dt);
        }
        if (Math.abs(smoothMoveX) > 0.02 || Math.abs(smoothMoveY) > 0.02) {
          moveReaderVirtualCursor(smoothMoveX, smoothMoveY, dt);
        } else if (readerCursor.active) {
          // Keep hover state fresh even after scrolling
          moveReaderVirtualCursor(0, 0, dt);
        }
        if (dpadUp.rep) scrollEditionReader(-180);
        if (dpadDown.rep) scrollEditionReader(180);
        // D-pad Left/Right step through active Show & Tell walkthrough stops right from the reader!
        if (dpadRight.just && hasActiveStage()) {
          advanceStageStop(1);
          return { moveF: 0, moveR: 0, sprint: false };
        }
        if (dpadLeft.just && hasActiveStage()) {
          advanceStageStop(-1);
          return { moveF: 0, moveR: 0, sprint: false };
        }
        // [A] Click element under the virtual Left-Stick cursor (or toggle Radio 4 if cursor inactive)
        if (btnA.just) {
          if (readerCursor.active) {
            clickReaderVirtualCursor();
          } else {
            toggleReaderMatchingRadio4();
          }
        }
        // [LT] Always play / pause matching BBC Radio 4 debrief on Walnut Wireless!
        if (btnLT.just) {
          toggleReaderMatchingRadio4();
        }
        // [R3] Open current edition / PDF in a new browser tab (matches the ↗ New Tab button!)
        if (btnR3.just) {
          openReaderBookInNewTab();
        }
        // LB / RB flip directly to previous / next document in the active Library wing!
        if (btnLB.just || btnRB.just) {
          const { list } = getFilteredEditions(appState.selectorFilter);
          if (list.length > 1 && appState.readerBook) {
            const curIdx = list.findIndex((b) => b.url === appState.readerBook.url);
            const delta = btnRB.just ? 1 : -1;
            const nextIdx = ((curIdx < 0 ? 0 : curIdx) + delta + list.length) % list.length;
            appState.selectorIndex = nextIdx;
            openEditionReader(list[nextIdx]);
          }
        }
        if ((btnX.just || btnView.just) && appState.readerBook) {
          openAgyDiscuss(extractReaderQuote(appState.readerBook));
        }
      } else if (appState.lightboxMode === "critwall" && window.CrozierCritWall && window.CrozierCritWall.isActive()) {
        const cwMode = typeof window.CrozierCritWall.getMode === "function" ? window.CrozierCritWall.getMode() : "single";
        if (cwMode === "ab") {
          const wipeVel = smoothLookX * 65 + smoothMoveX * 55;
          if (Math.abs(wipeVel) > 1.5) window.CrozierCritWall.nudgeWipe(wipeVel * dt);
          if (dpadLeft.rep) window.CrozierCritWall.nudgeWipe(-4);
          if (dpadRight.rep) window.CrozierCritWall.nudgeWipe(4);
        } else {
          if (dpadLeft.rep) window.CrozierCritWall.step(-1, "a");
          if (dpadRight.rep) window.CrozierCritWall.step(1, "a");
        }
        if (btnLB.just) window.CrozierCritWall.step(-1, "a");
        if (btnRB.just) window.CrozierCritWall.step(1, "a");
        if (btnA.just) window.CrozierCritWall.toggleMode();
        if (btnR3.just || btnX.just || dpadUp.just) window.CrozierCritWall.toggleZoom();
        if (btnView.just) window.CrozierCritWall.pickWinner("a");
        if (dpadDown.just && (cwMode === "ab" || cwMode === "side")) window.CrozierCritWall.pickWinner("b");
      } else if (appState.lightboxMode === "inspector3d" && window.CrozierInspector3D && window.CrozierInspector3D.isActive()) {
        if (Math.abs(smoothLookX) > 0.01 || Math.abs(smoothLookY) > 0.01) {
          window.CrozierInspector3D.orbitBy(-smoothLookX * dt * 2.2, -smoothLookY * dt * 1.6, 0);
        }
        if (Math.abs(smoothMoveY) > 0.05 || Math.abs(smoothMoveX) > 0.05) {
          window.CrozierInspector3D.orbitBy(-smoothMoveX * dt * 1.6, 0, smoothMoveY * dt * 2.4);
        }
        if (dpadUp.rep) window.CrozierInspector3D.orbitBy(0, 0, -0.35);
        else if (dpadDown.rep) window.CrozierInspector3D.orbitBy(0, 0, 0.35);
        if (btnLB.just || dpadLeft.rep) window.CrozierInspector3D.cycleModel(-1);
        else if (btnRB.just || dpadRight.rep) window.CrozierInspector3D.cycleModel(1);
        if (btnR3.just) window.CrozierInspector3D.toggleExplode();
        if (btnA.just || btnView.just) window.CrozierInspector3D.pinCenterToAgy();
        if (btnX.just) window.CrozierInspector3D.toggleWireframe();
      } else if (appState.lightboxMode === "benchtwin" && window.CrozierBenchTwin && window.CrozierBenchTwin.isActive()) {
        if (Math.abs(smoothLookX) > 0.01 || Math.abs(smoothLookY) > 0.01) {
          window.CrozierBenchTwin.orbitBy(-smoothLookX * dt * 2.0, -smoothLookY * dt * 1.4, 0);
        }
        if (Math.abs(smoothMoveX) > 0.08) {
          window.CrozierBenchTwin.scrubBy(smoothMoveX * dt * 55);
        }
        if (Math.abs(smoothMoveY) > 0.08) {
          window.CrozierBenchTwin.orbitBy(0, 0, smoothMoveY * dt * 0.9);
        }
        if (btnA.just) window.CrozierBenchTwin.togglePlay();
        if (btnLB.just) window.CrozierBenchTwin.jumpEvent(-1);
        if (btnRB.just) window.CrozierBenchTwin.jumpEvent(1);
        if (dpadLeft.rep) window.CrozierBenchTwin.stepTicks(-1);
        if (dpadRight.rep) window.CrozierBenchTwin.stepTicks(1);
        if (dpadUp.rep) window.CrozierBenchTwin.stepTicks(10);
        if (dpadDown.rep) window.CrozierBenchTwin.stepTicks(-10);
        if (btnR3.just) window.CrozierBenchTwin.toggleGhost();
        if (btnX.just || btnView.just) window.CrozierBenchTwin.sendTickToAgy();
      } else {
        // Video Theatre or Artwork Lightbox controls
        const vid = elLightboxMedia.querySelector("video");
        if (vid) {
          if (btnA.just) {
            if (vid.paused) vid.play().catch(() => {});
            else vid.pause();
          }
          if (btnX.just || btnView.just) {
            if (!vid.paused) vid.pause();
            captureVideoFrameToAgy(vid, appState.activeVideoObj || appState.roomState.tv || {});
          }
          if (dpadLeft.rep) {
            try { vid.currentTime = Math.max(0, (vid.currentTime || 0) - 5); } catch (_) {}
          }
          if (dpadRight.rep) {
            try { vid.currentTime = Math.min(vid.duration || 9999, (vid.currentTime || 0) + 5); } catch (_) {}
          }
          if (btnLB.just || btnRB.just) {
            stepTvVideo(btnRB.just ? 1 : -1);
            if (appState.roomState.tv && appState.roomState.tv.src) {
              openVideoLightbox(appState.roomState.tv);
            }
          }
        } else if (btnX.just || btnView.just) {
          const artTitle = (elLightboxCaption.querySelector(".lightbox-title") || {}).textContent || "this gallery plate";
          openAgyDiscuss(`Tell me about "${artTitle}" `);
        }
      }
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // -----------------------------------------------------------------
    // MODE 3 & 4: HELP / CONTEXT CARD OPEN OR FREE EXPLORATION
    // -----------------------------------------------------------------
    if (!elHelpPopover.hidden) {
      if (btnB.just) {
        setHelpOpen(false);
        return { moveF: 0, moveR: 0, sprint: false };
      }
      const helpScroll = smoothLookY * 600 + smoothMoveY * 500;
      if (Math.abs(helpScroll) > 6) {
        elHelpPopover.scrollTop += helpScroll * dt;
      }
      if (dpadUp.rep) elHelpPopover.scrollTop -= 90;
      if (dpadDown.rep) elHelpPopover.scrollTop += 90;
      return { moveF: 0, moveR: 0, sprint: false };
    }

    // Right-stick precision camera look
    if (Math.abs(smoothLookX) > 0.002 || Math.abs(smoothLookY) > 0.002) {
      player.glide = null;
      player.yaw -= smoothLookX * dt * 2.2;
      player.pitch = clamp(player.pitch - smoothLookY * dt * 1.65, -1.36, 1.22);
    }

    if (appState.activeCard) {
      if (btnB.just) {
        closeContextCard();
      } else if (appState.activeCard === "selector") {
        if (dpadUp.rep || lsUp.rep) moveEditionSelection(-1);
        if (dpadDown.rep || lsDown.rep) moveEditionSelection(1);
        if (dpadLeft.just || btnLB.just) toggleSelectorFilter(-1);
        if (dpadRight.just || btnRB.just) toggleSelectorFilter(1);
        if (btnA.just) {
          const selected = getSelectedEdition();
          if (selected) openEditionReader(selected);
        }
        if (btnX.just) {
          const selected = getSelectedEdition();
          if (selected) {
            const title = selected.title || selected.filename || "this edition";
            openAgyDiscuss(`Let's discuss "${title}" `);
          }
        }
      } else if (appState.activeCard === "radio" && window.CrozierRadio) {
        if (dpadUp.rep || lsUp.rep) moveRadioSelection(-1);
        if (dpadDown.rep || lsDown.rep) moveRadioSelection(1);
        if (btnLB.just) {
          window.CrozierRadio.prevTrack();
          const rs = window.CrozierRadio.getState();
          const idx = rs.currentTrack ? (rs.tracks || []).findIndex((t) => t.url === rs.currentTrack.url) : -1;
          if (idx >= 0) { appState.radioCursorIndex = idx; updateRadioFocusUi(true); }
        }
        if (btnRB.just) {
          window.CrozierRadio.nextTrack();
          const rs = window.CrozierRadio.getState();
          const idx = rs.currentTrack ? (rs.tracks || []).findIndex((t) => t.url === rs.currentTrack.url) : -1;
          if (idx >= 0) { appState.radioCursorIndex = idx; updateRadioFocusUi(true); }
        }
        if (dpadLeft.rep) window.CrozierRadio.skip(-15);
        if (dpadRight.rep) window.CrozierRadio.skip(15);
        if (btnR3.just) window.CrozierRadio.cycleSpeed();
        if (btnA.just) activateRadioCursor();
        if (btnX.just) activateContextSecondaryX();
      } else if (appState.activeCard === "tv") {
        const lsVert = Math.abs(rawMoveY) >= Math.abs(rawMoveX);
        if (dpadUp.rep || (lsVert && lsUp.rep)) {
          moveTvSelection(-1);
        } else if (dpadDown.rep || (lsVert && lsDown.rep)) {
          moveTvSelection(1);
        }
        if (dpadLeft.rep || (!lsVert && lsLeft.rep)) {
          appState.tvFocusArea = "actions";
          moveContextFocus(-1);
          updateTvFocusUi(false);
        } else if (dpadRight.rep || (!lsVert && lsRight.rep)) {
          appState.tvFocusArea = "actions";
          moveContextFocus(1);
          updateTvFocusUi(false);
        }
        if (btnLB.just) stepTvVideo(-1);
        if (btnRB.just) stepTvVideo(1);
        if (btnA.just) {
          const videos = Array.isArray(appState.videos) ? appState.videos : [];
          if (appState.tvFocusArea === "list" && videos.length) {
            const idx = clamp(appState.tvCursorIndex, 0, videos.length - 1);
            const target = videos[idx];
            const curSrc = (appState.roomState.tv && appState.roomState.tv.src) || "";
            if (target && target.url && target.url !== curSrc) {
              selectTvVideoByIndex(idx, { syncCursor: true });
            } else if (appState.roomState.tv && appState.roomState.tv.src) {
              openVideoLightbox(appState.roomState.tv);
            }
          } else {
            activateContextPrimary();
          }
        }
        if (btnX.just) activateContextSecondaryX();
      } else {
        if (dpadLeft.rep || lsLeft.rep) moveContextFocus(-1);
        if (dpadRight.rep || lsRight.rep) moveContextFocus(1);
        if (appState.activeCard === "turntable" && window.CrozierAudio) {
          if (btnLB.just) window.CrozierAudio.prevRecord();
          if (btnRB.just) window.CrozierAudio.nextRecord();
        } else if (appState.activeCard === "radio" && window.CrozierRadio) {
          if (btnLB.just) window.CrozierRadio.prevTrack();
          if (btnRB.just) window.CrozierRadio.nextTrack();
        } else if (appState.activeCard === "intray") {
          const cnt = (appState.intray || []).length;
          if (cnt > 1 && btnLB.just) { appState.intrayIndex = (appState.intrayIndex - 1 + cnt) % cnt; openIntrayCard(); }
          if (cnt > 1 && btnRB.just) { appState.intrayIndex = (appState.intrayIndex + 1) % cnt; openIntrayCard(); }
        } else {
          if (btnLB.just) moveContextFocus(-1);
          if (btnRB.just) moveContextFocus(1);
        }
        if (btnA.just) activateContextPrimary();
        if (btnX.just) activateContextSecondaryX();
      }
      return { moveF: 0, moveR: 0, sprint: false };
    } else {
      // Free Exploration (Quiet D-Pad Compass + Back/View POV Screenshot + Global Menu ☰)
      if (btnView.just || btnShare.just) {
        captureBarnViewToAgy();
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (btnB.just) {
        if (player.seatState.mode === "seated" || player.seatState.mode === "sitting_down") {
          standUp();
          return { moveF: 0, moveR: 0, sprint: false };
        }
        if (elToastStack) {
          elToastStack.innerHTML = "";
          return { moveF: 0, moveR: 0, sprint: false };
        }
      }
      if (dpadUp.just) {
        flashDpadPetal("up");
        openIntrayCard();
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (dpadRight.just) {
        flashDpadPetal("right");
        openRadioCard();
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (dpadLeft.just) {
        flashDpadPetal("left");
        if (hasActiveStage()) {
          advanceStageStop(1);
        } else {
          openEditionSelectorCard({ kicker: "Crozier Library" });
        }
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (dpadDown.just) {
        flashDpadPetal("down");
        openTurntableCard();
        return { moveF: 0, moveR: 0, sprint: false };
      }
      if (btnR3.just) {
        if (player.seatState.mode === "standing") triggerJump();
      }
      if (btnA.just) {
        if (triggerLatestActionToast()) {
          return { moveF: 0, moveR: 0, sprint: false };
        }
        const hit = centerTargetMeta || raycastAtNdc(0, 0);
        if (hit) handleInteract(hit);
        else if (player.seatState.mode === "standing") triggerJump();
      }
      if (btnX.just) {
        summonHelperWithToast();
      }
    }

    // [LB] / [RB] Cycle through the 5 rooms (only in free exploration!)
    if (btnLB.just) {
      jump((appState.activeLandmark + LANDMARKS.length - 1) % LANDMARKS.length);
    }
    if (btnRB.just) {
      jump((appState.activeLandmark + 1) % LANDMARKS.length);
    }

    return {
      moveF: -smoothMoveY,
      moveR: smoothMoveX,
      sprint: Boolean(btnLT.held || btnL3.held),
    };
  }

  // =========================================================================
  // 13. LIVE BRIDGE HYDRATION (/api/state) & SSE (/api/events)
  // =========================================================================
  function applyRoomData(data) {
    if (!data || typeof data !== "object") return;
    if (data.roomState && typeof data.roomState === "object") {
      const recentLocalTv = performance.now() - (appState.tvLastLocalMutationTs || 0) < 900;
      const prevTv = appState.roomState && appState.roomState.tv;
      appState.roomState = Object.assign({}, appState.roomState, data.roomState);
      if (recentLocalTv && prevTv) {
        appState.roomState.tv = prevTv;
      }
    }
    if (Array.isArray(data.bookshelf)) {
      appState.bookshelf = data.bookshelf;
      if (world && world.bookshelf && typeof world.bookshelf.syncBooks === "function") {
        try { world.bookshelf.syncBooks(data.bookshelf); } catch (_) {}
      }
    }
    if (Array.isArray(data.videos)) {
      appState.videos = data.videos;
    }
    if (Array.isArray(data.audio)) {
      appState.audio = data.audio;
      if (window.CrozierRadio) window.CrozierRadio.syncTracks(data.audio);
    }
    if (Array.isArray(data.images)) {
      appState.images = data.images;
    }
    if (Array.isArray(data.models)) {
      appState.models = data.models;
    }
    if (Array.isArray(data.intray)) {
      appState.intray = data.intray;
      if (elIntrayPill && elIntrayLabel) {
        const n = data.intray.length;
        elIntrayPill.hidden = n === 0;
        elIntrayLabel.textContent = `Inbox · ${n}`;
      }
      if (world && world.extraProps && typeof world.extraProps.syncIntray === "function") {
        world.extraProps.syncIntray(data.intray);
      }
      if (appState.activeCard === "intray") openIntrayCard();
    }
    if (data.conservatory && typeof data.conservatory === "object") {
      appState.conservatory = data.conservatory;
      if (world && world.extraProps && typeof world.extraProps.syncConservatory === "function") {
        world.extraProps.syncConservatory(data.conservatory);
      }
      if (world && world.fabBay && typeof world.fabBay.syncConservatory === "function") {
        world.fabBay.syncConservatory(data.conservatory);
      }
    }
    if (data.defaultThreadId) {
      appState.defaultThreadId = data.defaultThreadId;
    }

    // Update Walnut Wireless Radio if pushed via hq-show audio
    const radioState = appState.roomState && appState.roomState.radio;
    if (radioState && radioState.src && window.CrozierRadio) {
      window.CrozierRadio.applyRoomRadio(radioState);
    }

    // Update 3D Foundry Crit Wall Pinboard
    const cwPins = (appState.roomState && appState.roomState.critWall && appState.roomState.critWall.pins) || [];
    if (world && world.extraProps && typeof world.extraProps.syncCritWall === "function") {
      world.extraProps.syncCritWall(cwPins, appState.images || []);
    }

    // Update Show & Tell Walkthrough Pill & Quiet D-Pad Compass
    renderStagePill();
    syncDpadCompass();

    // Update Barn TV
    const tv = appState.roomState && appState.roomState.tv;
    if (tv && tv.src) {
      applyTvToWorld(tv);
    }

    // Update Workbench 3D Model
    const wb = appState.roomState && appState.roomState.workbench;
    if (wb && world && world.workbench && typeof world.workbench.loadModel === "function") {
      const mUrl = wb.modelUrl || "";
      if (mUrl !== appState.lastWorkbenchModelUrl) {
        appState.lastWorkbenchModelUrl = mUrl;
        try {
          world.workbench.loadModel(mUrl, wb.label || "");
        } catch (_) {}
      }
    }

    // Refresh open contextual card if relevant (in-place for TV so list scroll/cursor never jumps)
    if (appState.activeCard === "tv") syncTvRemoteCardInPlace();
    else if (appState.activeCard === "selector") openEditionSelectorCard({ kicker: appState.selectorKicker, preserveIndex: true });

    // Handle agent-triggered openUrl (e.g., hq-show open latest)
    if (typeof data.openUrl === "string" && data.openUrl.trim()) {
      const url = data.openUrl.trim();
      const rawName = decodeURIComponent((url.split("/").pop() || url).split("?")[0]);
      const cleanTitle = rawName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || rawName;
      const isInPageDoc = /\.(html?|pdf)(\?.*)?$/i.test(url);
      showToast({
        title: "Ready to View",
        detail: cleanTitle,
        tone: "accent",
        actionLabel: "Open",
        onAction: isInPageDoc
          ? () => openEditionReader({ title: cleanTitle, filename: rawName, url })
          : () => { try { window.open(url, "_blank", "noopener,noreferrer"); } catch (_) {} },
        durationMs: 12000,
      });
    }
  }

  function applyAgentsData(data) {
    if (!data || typeof data !== "object") return;
    if (Array.isArray(data.conversations)) {
      appState.conversations = data.conversations;
    }
    if (Array.isArray(data.subagents)) {
      appState.subagents = data.subagents;
    }
    if (typeof data.defaultThreadId === "string" && data.defaultThreadId) {
      appState.defaultThreadId = data.defaultThreadId;
    }

    const helperName = (appState.roomState && appState.roomState.helperName) || "Main Personal Helper";
    chat.syncThreads(appState.conversations, appState.defaultThreadId, helperName);
    syncFoundryNpcsFromState();
  }

  function applyMusicData(music) {
    if (!music || typeof music !== "object") return;
    if (window.CrozierAudio && typeof window.CrozierAudio.applyExternalMusic === "function") {
      window.CrozierAudio.applyExternalMusic(music);
    }
  }

  function applyFullState(payload) {
    if (!payload || typeof payload !== "object") return;
    applyRoomData(payload);
    applyAgentsData(payload);
    if (payload.music) applyMusicData(payload.music);
  }

  let publicShowcaseLoaded = false;
  let welcomeScheduled = false;

  function scheduleWelcomeCardAfterInitialFrame() {
    if (welcomeScheduled || SUPPRESS_TOUR_WELCOME || !tour) return;
    welcomeScheduled = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (tour && !tour.isActive()) {
          tour.openWelcome();
        }
      });
    });
  }

  function normalizeShowcaseItems(list) {
    if (!Array.isArray(list)) return [];
    return list.map((item) => {
      if (!item || typeof item !== "object") return item;
      const copy = Object.assign({}, item);
      if (copy.url) copy.url = resolveRelativeAssetUrl(copy.url);
      if (copy.src) copy.src = resolveRelativeAssetUrl(copy.src);
      if (copy.poster) copy.poster = resolveRelativeAssetUrl(copy.poster);
      return copy;
    });
  }

  async function loadPublicShowcase() {
    if (publicShowcaseLoaded) return;
    publicShowcaseLoaded = true;
    let data = null;
    try {
      const res = await fetch(resolveRelativeAssetUrl("showcase.json"), { cache: "no-cache" });
      if (res.ok) {
        data = await res.json();
      }
    } catch (_) {
      // Fall back cleanly if showcase.json is not present yet
    }

    const editions = normalizeShowcaseItems(
      (data && (data.editions || data.bookshelf)) || []
    );
    const videos = normalizeShowcaseItems((data && data.videos) || []);
    const audio = normalizeShowcaseItems(
      (data && (data.audio || data.radio || data.tracks)) || []
    );
    const images = normalizeShowcaseItems((data && data.images) || []);
    const models = normalizeShowcaseItems((data && data.models) || []);

    const tvFromShowcase =
      (data && data.roomState && data.roomState.tv) ||
      (data && data.tv) ||
      (videos.length
        ? {
            src: videos[0].url || videos[0].src || "",
            title: videos[0].title || videos[0].filename || "Crozier Field Reel",
            caption: videos[0].caption || "St Briavels Field Showcase",
            playing: true,
            muted: true,
          }
        : null);

    const payload = {
      bookshelf: editions,
      videos,
      audio,
      images,
      models,
      intray: [],
      conservatory: (data && data.conservatory) || {},
      roomState: Object.assign(
        {},
        (data && data.roomState) || {},
        tvFromShowcase
          ? {
              tv: Object.assign({}, tvFromShowcase, {
                src: resolveRelativeAssetUrl(tvFromShowcase.src || ""),
              }),
            }
          : {}
      ),
    };
    applyRoomData(payload);
  }

  function enterPublicMode({ openWelcome = false } = {}) {
    IS_PUBLIC_MODE = true;
    document.body.classList.add("public-mode");
    if (world && world.npcs && typeof world.npcs.setPublicMode === "function") {
      world.npcs.setPublicMode(true);
    }
    loadPublicShowcase();
    if (openWelcome) {
      scheduleWelcomeCardAfterInitialFrame();
    }
  }

  async function hydrateInitialState() {
    if (IS_PUBLIC_MODE) {
      enterPublicMode({ openWelcome: true });
      return;
    }
    try {
      const res = await fetch("/api/state");
      if (!res.ok) {
        if (!IS_LOCAL_HOST) {
          enterPublicMode({ openWelcome: true });
        }
        return;
      }
      const data = await res.json();
      applyFullState(data);
      if (!IS_LOCAL_HOST) {
        connectEventStream();
      }
    } catch (_) {
      if (!IS_LOCAL_HOST) {
        enterPublicMode({ openWelcome: true });
      }
    }
  }

  function connectEventStream() {
    if (IS_PUBLIC_MODE || typeof EventSource === "undefined") return null;
    const es = new EventSource("/api/events");

    const parseJson = (ev) => {
      try { return JSON.parse(ev.data); } catch (_) { return null; }
    };

    es.addEventListener("init", (ev) => {
      const data = parseJson(ev);
      if (data) applyFullState(data);
    });

    es.addEventListener("room_update", (ev) => {
      const data = parseJson(ev);
      if (data) applyRoomData(data);
    });

    es.addEventListener("agents_update", (ev) => {
      const data = parseJson(ev);
      if (data) applyAgentsData(data);
    });

    es.addEventListener("music_update", (ev) => {
      const data = parseJson(ev);
      if (data) applyMusicData(data);
    });

    es.addEventListener("chat_event", (ev) => {
      const data = parseJson(ev);
      if (data) {
        if (typeof chat.handleStreamEvent === "function") chat.handleStreamEvent(data);
        else if (typeof chat.handleChatEvent === "function") chat.handleChatEvent(data);
      }
    });

    return es;
  }

  hydrateInitialState();
  if (!IS_PUBLIC_MODE && IS_LOCAL_HOST) {
    connectEventStream();
  }
  if (!IS_PUBLIC_MODE && AUTO_TOUR_WELCOME) {
    scheduleWelcomeCardAfterInitialFrame();
  }

  // =========================================================================
  // 14. MAIN ANIMATION LOOP & RESIZE
  // =========================================================================
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(getTargetPixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    if (postfx) postfx.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();
  let spatialTimer = 0;
  let fpsHoverTimer = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    const padMove = pollGamepad(dt);
    const tourActive = Boolean(tour && tour.isActive());

    // Keyboard movement (only when not in guided tour, typing, or reading)
    let moveF = tourActive ? 0 : padMove.moveF;
    let moveR = tourActive ? 0 : padMove.moveR;
    if (!tourActive && !isEditableTarget(document.activeElement) && elLightbox.hidden && !chat.isOpen()) {
      const useArrows = appState.activeCard !== "selector";
      if (keysDown.has("KeyW") || (useArrows && keysDown.has("ArrowUp"))) moveF += 1;
      if (keysDown.has("KeyS") || (useArrows && keysDown.has("ArrowDown"))) moveF -= 1;
      if (keysDown.has("KeyD") || (useArrows && keysDown.has("ArrowRight"))) moveR += 1;
      if (keysDown.has("KeyA") || (useArrows && keysDown.has("ArrowLeft"))) moveR -= 1;
    }

    if (tourActive) {
      tour.update(dt, elapsed);
    }

    const moveMag = Math.hypot(moveF, moveR);
    const ss = player.seatState;
    if (ss.mode === "seated" && ss.seatedAge >= 0.35 && moveMag > 0.22) {
      standUp();
    }

    const canWalk = ss.mode === "standing";
    const moving = canWalk && moveMag > 0.05;
    const isSprinting =
      moving && (Boolean(padMove.sprint) || keysDown.has("ShiftLeft") || keysDown.has("ShiftRight"));

    let speedRatio = 0;

    if (ss.mode === "sitting_down") {
      ss.elapsed += dt;
      const t = clamp(ss.elapsed / Math.max(0.05, ss.duration), 0, 1);
      const ease = easeInOutCubic(t);
      player.pos.lerpVectors(ss.startPos, ss.endPos, ease);
      player.yaw = ss.startYaw + (ss.endYaw - ss.startYaw) * ease;
      player.pitch = ss.startPitch + (ss.endPitch - ss.startPitch) * ease;
      ss.sitBlend = ease;
      if (t >= 1) {
        ss.mode = "seated";
        ss.sitBlend = 1;
        ss.seatedAge = 0;
        syncSeatedHint();
      }
    } else if (ss.mode === "seated") {
      ss.seatedAge += dt;
      ss.sitBlend = 1;
      if (ss.seat) {
        const targetEye = getSeatEyePos(ss.seat);
        player.pos.lerp(targetEye, Math.min(1, dt * 14));
      }
    } else if (ss.mode === "standing_up") {
      ss.elapsed += dt;
      const t = clamp(ss.elapsed / Math.max(0.05, ss.duration), 0, 1);
      const ease = easeInOutCubic(t);
      player.pos.lerpVectors(ss.startPos, ss.endPos, ease);
      ss.sitBlend = 1 - ease;
      if (t >= 1) {
        player.pos.copy(ss.endPos);
        clearSeatImmediately();
      }
    } else if (moving) {
      player.glide = null;
      const len = moveMag;
      const nf = moveF / Math.max(1, len);
      const nr = moveR / Math.max(1, len);
      const speed = isSprinting ? WALK_SPEED * SPRINT_MULT : WALK_SPEED;
      speedRatio = clamp(len, 0, 1) * (isSprinting ? SPRINT_MULT : 1);

      const fwdX = -Math.sin(player.yaw);
      const fwdZ = -Math.cos(player.yaw);
      const rightX = Math.cos(player.yaw);
      const rightZ = -Math.sin(player.yaw);

      const dx = (fwdX * nf + rightX * nr) * speed * dt;
      const dz = (fwdZ * nf + rightZ * nr) * speed * dt;
      tryMovePlayer(dx, dz);
      const groundY =
        world && typeof world.getGroundY === "function" ? world.getGroundY(player.pos.x, player.pos.z) : 0;
      player.pos.y += (groundY + EYE_HEIGHT - player.pos.y) * Math.min(1, dt * 8);
      if (player.grounded) {
        const prevBob = player.bobPhase;
        player.bobPhase += dt * (speed * (isSprinting ? 2.85 : 2.5));
        // Trigger surface-aware footstep foley cleanly at each downward step trough (3π/2 + 2πk)
        const prevStepIdx = Math.floor((prevBob + Math.PI * 0.5) / (Math.PI * 2));
        const nextStepIdx = Math.floor((player.bobPhase + Math.PI * 0.5) / (Math.PI * 2));
        if (nextStepIdx > prevStepIdx && window.CrozierSoundscape && typeof window.CrozierSoundscape.triggerFootstep === "function") {
          const zLabel = world && typeof world.getZoneAt === "function" ? world.getZoneAt(player.pos) : "";
          window.CrozierSoundscape.triggerFootstep(player.pos, zLabel, isSprinting);
        }
      }
    } else if (player.glide) {
      const g = player.glide;
      g.elapsed += dt;
      const t = clamp(g.elapsed / g.duration, 0, 1);
      // Cubic ease-out
      const ease = 1 - Math.pow(1 - t, 3);
      player.pos.lerpVectors(g.startPos, g.endPos, ease);
      player.yaw = g.startYaw + (g.endYaw - g.startYaw) * ease;
      player.pitch = g.startPitch + (g.endPitch - g.startPitch) * ease;
      if (t >= 1) {
        player.glide = null;
      }
    } else if (!tourActive) {
      const groundY =
        world && typeof world.getGroundY === "function" ? world.getGroundY(player.pos.x, player.pos.z) : 0;
      player.pos.y += (groundY + EYE_HEIGHT - player.pos.y) * Math.min(1, dt * 8);
    }

    // Crisp first-person jump physics + landing knee-dip spring
    if (!player.grounded) {
      player.velY += GRAVITY * dt;
      player.jumpOffset += player.velY * dt;
      if (player.jumpOffset >= MAX_JUMP_HEIGHT && player.velY > 0) {
        player.jumpOffset = MAX_JUMP_HEIGHT;
        player.velY = 0;
      }
      if (player.jumpOffset <= 0) {
        const impactSpeed = Math.abs(player.velY);
        player.jumpOffset = 0;
        player.velY = 0;
        player.grounded = true;
        player.landingDip = -clamp(impactSpeed * 0.017, 0.04, 0.085);
        player.landingDipVel = 0;
        playLandingThud(impactSpeed);
      }
    }
    if (Math.abs(player.landingDip) > 0.0004 || Math.abs(player.landingDipVel) > 0.0004) {
      const acc = -220 * player.landingDip - 26 * player.landingDipVel;
      player.landingDipVel += acc * dt;
      player.landingDip += player.landingDipVel * dt;
    } else {
      player.landingDip = 0;
      player.landingDipVel = 0;
    }

    // Smooth dynamic sprint FOV widen (+3.5 deg)
    const targetFov = isSprinting ? player.baseFov + 3.5 : player.baseFov;
    if (Math.abs(player.currentFov - targetFov) > 0.02) {
      player.currentFov += (targetFov - player.currentFov) * Math.min(1, dt * 10);
      camera.fov = player.currentFov;
      camera.updateProjectionMatrix();
    }

    const bobY = moving && player.grounded ? Math.sin(player.bobPhase) * (isSprinting ? 0.032 : 0.022) : 0;
    syncCameraTransform(player.jumpOffset + player.landingDip + bobY);

    // Update Sam's grounded first-person body (standing stride, idle breathing & seated pose)
    if (playerBody) {
      const bodyGroundY =
        world && typeof world.getGroundY === "function" ? world.getGroundY(player.pos.x, player.pos.z) : 0;
      playerBody.update(dt, elapsed, {
        pos: player.pos,
        yaw: player.yaw,
        pitch: player.pitch,
        bobPhase: player.bobPhase,
        speedRatio,
        moving,
        grounded: player.grounded,
        jumpOffset: player.jumpOffset,
        landingDip: player.landingDip,
        groundY: bodyGroundY,
        sitBlend: ss.sitBlend,
        seat: ss.seat,
      });
    }

    // Always-on center-aim dot detection (~12Hz) — skip while full-screen reader/lightbox is open
    fpsHoverTimer += dt;
    if (fpsHoverTimer > 0.08) {
      fpsHoverTimer = 0;
      if (elLightbox.hidden) {
        const hit = raycastAtNdc(0, 0);
        centerTargetMeta = hit;
        syncCenterTargetClasses(Boolean(hit));
        const pointerIdle =
          document.pointerLockElement === canvas ||
          dragActive ||
          moving ||
          hasGamepadBodyClass ||
          performance.now() - lastPointerMoveTs > 900;
        if (pointerIdle) {
          setHoverMeta(hit, "center");
        }
      }
    }

    // Update spatial context chip at ~4Hz
    spatialTimer += dt;
    if (spatialTimer > 0.25) {
      spatialTimer = 0;
      updateSpatialNow();
    }

    // Step 3D barn world, NPCs, TV, outdoor rollouts, dust motes & spatial soundscape
    const audioState = window.CrozierAudio ? window.CrozierAudio.getState() : { playing: false };
    syncUiOverlayClass();
    if (world && typeof world.update === "function") {
      world.update(dt, elapsed, player.pos, audioState, {
        shadowActive:
          moving ||
          tourActive ||
          !player.grounded ||
          Boolean(player.glide) ||
          ss.mode === "sitting_down" ||
          ss.mode === "standing_up",
      });
    }
    if (window.CrozierSoundscape && typeof window.CrozierSoundscape.update === "function") {
      const zLabel = world && typeof world.getZoneAt === "function" ? world.getZoneAt(player.pos) : "";
      const tvEl = world && world.tvState ? world.tvState.videoEl : null;
      const tvPlaying = Boolean(tvEl && !tvEl.paused && !tvEl.muted);
      const radioPlaying = Boolean(window.CrozierRadio && window.CrozierRadio.getState().playing);
      window.CrozierSoundscape.update(dt, {
        pos: player.pos,
        zone: zLabel,
        mood: currentAtmosphereMood,
        radioPlaying,
        tvPlaying,
      });
    }

    renderMainScene();
  }

  animate();

  // =========================================================================
  // 15. DETERMINISTIC DEBUG & VERIFICATION HOOK
  // =========================================================================
  window.__crozierHQ = {
    jump,
    sitOnSeat,
    standUp,
    getSeats,
    getSeatState,
    startTour: (idx = 0, opts) => (tour ? tour.startTour(idx, opts) : null),
    stopTour: (opts) => (tour ? tour.stopTour(opts) : false),
    goToTourStop: (i, opts) => (tour ? tour.goToStop(i, opts) : null),
    openTourWelcome: () => (tour ? tour.openWelcome() : false),
    closeTourWelcome: () => (tour ? tour.closeWelcome() : false),
    getTourState: () => (tour ? tour.getState() : null),
    isPublicMode: () => IS_PUBLIC_MODE,
    playerBody,
    setGraphicsQuality,
    getGraphicsQuality: () => currentGraphicsQuality,
    cycleGraphicsQuality,
    setAtmosphereMood,
    getAtmosphereMood: () => currentAtmosphereMood,
    cycleAtmosphereMood,
    getSoundscapeDebug: () =>
      window.CrozierSoundscape && typeof window.CrozierSoundscape.getDebugState === "function"
        ? window.CrozierSoundscape.getDebugState()
        : null,
    triggerTestFootstep: (isSprinting = false) => {
      if (!window.CrozierSoundscape) return null;
      window.CrozierSoundscape.unlock();
      const zLabel = world && typeof world.getZoneAt === "function" ? world.getZoneAt(player.pos) : "";
      window.CrozierSoundscape.triggerFootstep(player.pos, zLabel, isSprinting);
      return window.CrozierSoundscape.getDebugState();
    },
    openStoryNote: (noteId) => {
      const notes = world && world.extraProps && world.extraProps.storyNotes;
      if (notes && notes[noteId]) {
        openStoryNoteCard(notes[noteId]);
        return true;
      }
      return false;
    },
    postfx,
    summonHelper: () =>
      world && world.npcs && typeof world.npcs.summonHelper === "function"
        ? world.npcs.summonHelper(player.pos, player.yaw)
        : null,
    toggleChat: (force) => chat.toggle(force),
    openChatWithThread: (threadId, title) => chat.openThread(threadId, title),
    openEditionSelector: (opts) => openEditionSelectorCard(opts),
    openEditionReader: (book) => openEditionReader(book),
    openRadioCard: () => openRadioCard(),
    moveRadioSelection,
    showToast,
    triggerLatestActionToast,
    openIntrayCard: () => openIntrayCard(),
    openEaselCard: () => openEaselCard(),
    openQuickMenu: () => openFieldFolio("desk"),
    openFieldFolio,
    closeFieldFolio,
    toggleFieldFolio,
    switchFolioTab,
    syncDpadCompass,
    captureBarnViewToAgy,
    openCritWall: (opts) => openCritWall(opts),
    openInspector3D: (opts) => openInspector3D(opts),
    openBenchTwin: (opts) => openBenchTwin(opts),
    moveReaderCursor: (dx, dy, dt = 0.05) => moveReaderVirtualCursor(dx, dy, dt),
    clickReaderCursor: () => clickReaderVirtualCursor(),
    setHasGamepad: (on) => setHasGamepadClass(Boolean(on)),
    openFabricationCard: (kind) => openFabricationCard(kind),
    setSplitView,
    toggleSplitView,
    stageLocalFile,
    closeLightbox,
    closeContextCard,
    getState: () => ({
      landmark: appState.activeLandmark,
      playerPos: [
        Number(player.pos.x.toFixed(2)),
        Number(player.pos.y.toFixed(2)),
        Number(player.pos.z.toFixed(2)),
      ],
      yaw: Number(player.yaw.toFixed(3)),
      pitch: Number(player.pitch.toFixed(3)),
      spatial: getSpatialContext(),
      chat:
        typeof chat.getState === "function"
          ? chat.getState()
          : {
              isOpen: chat.isOpen(),
              isSplitMode: typeof chat.isSplitMode === "function" ? chat.isSplitMode() : false,
              activeThreadId: chat.getActiveThreadId(),
            },
      activeCard: appState.activeCard,
      readerMode: appState.readerMode,
      lightboxMode: appState.lightboxMode,
      bookshelfCount: appState.bookshelf.length,
      videoCount: appState.videos.length,
      audioCount: appState.audio.length,
      imageCount: appState.images.length,
      modelCount: appState.models.length,
      intrayCount: appState.intray.length,
      conversationCount: appState.conversations.length,
      subagentCount: appState.subagents.length,
      tv: appState.roomState.tv,
      workbench: appState.roomState.workbench,
    }),
    world,
    chat,
    renderer,
    scene,
    camera,
    setCamera: (x, y, z, yaw, pitch = 0) => {
      clearSeatImmediately();
      player.pos.set(x, y, z);
      player.yaw = yaw;
      player.pitch = pitch;
      player.glide = null;
      player.fly = null;
      player.velY = 0;
      syncCameraTransform(0);
    },
    setLook: (yaw, pitch = 0) => {
      player.yaw = yaw;
      player.pitch = clamp(pitch, -1.36, 1.22);
      syncCameraTransform(0);
    },
  };
  window.CrozierHQ = window.__crozierHQ;
})();
