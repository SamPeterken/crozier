// Procedural PBR Texture Sets (Diffuse + Normal + Roughness), Organic Botanical Fronds,
// Atmospheric Sunbeams/Dust, 6 Bespoke 512x640 Salon Artworks, 4 LP Sleeves & Museum Graphics
(function () {
  let _maxAniso = 8;

  function setMaxAnisotropy(cap) {
    if (typeof cap === "number" && cap >= 1) {
      _maxAniso = Math.min(8, Math.max(1, Math.floor(cap)));
    }
    return _maxAniso;
  }

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function toTex(canvas, repeatX = 1, repeatY = 1, isColor = true) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = repeatX !== 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeatY !== 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (repeatX !== 1 || repeatY !== 1) tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = _maxAniso;
    tex.needsUpdate = true;
    return tex;
  }

  // Convert a greyscale height canvas into a seamless tangent-space normal map!
  function makeNormalFromHeight(heightCanvas, strength = 2.4, repeatX = 1, repeatY = 1) {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const src = heightCanvas.getContext("2d").getImageData(0, 0, w, h).data;
    const outC = makeCanvas(w, h);
    const outCtx = outC.getContext("2d");
    const outImg = outCtx.createImageData(w, h);
    const dst = outImg.data;

    const sample = (x, y) => {
      const wx = ((x % w) + w) % w;
      const wy = ((y % h) + h) % h;
      return src[(wy * w + wx) * 4] / 255.0;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = sample(x - 1, y - 1);
        const tc = sample(x, y - 1);
        const tr = sample(x + 1, y - 1);
        const ml = sample(x - 1, y);
        const mr = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const bc = sample(x, y + 1);
        const br = sample(x + 1, y + 1);

        const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
        const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
        let nx = -dX;
        let ny = dY;
        let nz = 1.0;
        const inv = 1.0 / Math.hypot(nx, ny, nz);
        nx *= inv;
        ny *= inv;
        nz *= inv;

        const idx = (y * w + x) * 4;
        dst[idx] = Math.max(0, Math.min(255, ((nx * 0.5 + 0.5) * 255) | 0));
        dst[idx + 1] = Math.max(0, Math.min(255, ((ny * 0.5 + 0.5) * 255) | 0));
        dst[idx + 2] = Math.max(0, Math.min(255, ((nz * 0.5 + 0.5) * 255) | 0));
        dst[idx + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    return toTex(outC, repeatX, repeatY, false);
  }

  // Seeded pseudo-random so textures look artisanal and deterministic
  function mulberry32(seed) {
    return function () {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // =========================================================================
  // 0. EXTERNAL POLY HAVEN PBR TEXTURE & HDRI LOADERS (MANIFEST-DRIVEN)
  // =========================================================================
  const PBR_SLOT_ALIASES = {
    cotswold_stone: "limestoneWall",
    cotswoldStone: "limestoneWall",
    stone: "limestoneWall",
    flagstone: "flagstoneFloor",
    limestone_flagstone: "flagstoneFloor",
    oak_floor: "oakPlanks",
    oakFloor: "oakPlanks",
    aged_oak_beam: "smokedOak",
    darkOak: "smokedOak",
    lime_plaster: "limePlaster",
    plaster: "limePlaster",
    woven_rug: "woolRug",
    rug: "woolRug",
    blackened_steel: "blackenedSteel",
    steel: "blackenedSteel",
    slate_flagstone: "slateFloor",
    slate: "slateFloor",
    dressed_limestone: "dressedLimestone",
    oiled_walnut: "oiledWalnut",
    honey_oak: "honeyOak",
    weathered_oak: "weatheredOak",
    oak_bark: "oakBark",
    statuario_marble: "statuarioMarble",
    cotswold_gravel: "cotswoldGravel",
    meadow_grass: "meadowGrass",
    welsh_slate: "welshSlate",
    tufted_leather: "tuftedLeather",
    terracotta_clay: "terracottaClay",
  };

  const _imagePromiseCache = Object.create(null);
  const _pbrSetCache = Object.create(null);
  const _sharedNeutralCanvasCache = Object.create(null);

  function loadImageCached(url) {
    if (!url) return Promise.reject(new Error("Empty texture URL"));
    if (_imagePromiseCache[url]) return _imagePromiseCache[url];
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = url;
    });
    _imagePromiseCache[url] = p;
    return p;
  }

  function makeNeutralCanvas(hex) {
    if (_sharedNeutralCanvasCache[hex]) return _sharedNeutralCanvasCache[hex];
    const c = makeCanvas(4, 4);
    const ctx = c.getContext("2d");
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 4, 4);
    _sharedNeutralCanvasCache[hex] = c;
    return c;
  }

  function configureTextureRepeat(tex, repeatX, repeatY, isColor, maxAniso) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    return tex;
  }

  function upgradeTextureFromUrl(tex, url) {
    if (!url || !tex) return;
    loadImageCached(url)
      .then((img) => {
        // In WebGL2 (Three.js r160), immutable texStorage2D cannot be resized
        // in place. Disposing releases the old GPU allocation so the next frame
        // allocates fresh storage matching img.width x img.height.
        tex.dispose();
        tex.image = img;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
      })
      .catch(() => {});
  }

  function resolvePBRSlotConfig(slotKey) {
    const manifest = window.CROZIER_ASSET_MANIFEST;
    if (!manifest || !manifest.textures) return null;
    const key = manifest.textures[slotKey]
      ? slotKey
      : PBR_SLOT_ALIASES[slotKey] || slotKey;
    return manifest.textures[key] || null;
  }

  // Loads a real Poly Haven 1K PBR texture set from window.CROZIER_ASSET_MANIFEST.textures[slotKey].
  // Returns { map, normalMap, roughnessMap } synchronously (backed by neutral/fallback canvases until
  // the local 1K JPGs finish decoding, typically <10ms on 127.0.0.1).
  function loadPBRSet(slotKey, repeatX = 1, repeatY = 1, renderer = null, fallbackSet = null) {
    const canonicalKey = PBR_SLOT_ALIASES[slotKey] || slotKey;
    const cacheKey = `${canonicalKey}|${repeatX}|${repeatY}`;
    if (!fallbackSet && _pbrSetCache[cacheKey]) {
      return _pbrSetCache[cacheKey];
    }

    let maxAniso = _maxAniso;
    if (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === "function") {
      maxAniso = Math.min(8, Math.max(1, renderer.capabilities.getMaxAnisotropy()));
      _maxAniso = maxAniso;
    }

    const cfg = resolvePBRSlotConfig(slotKey);
    const tintFallback = (cfg && cfg.recommendedTint) || "#d8cebe";

    const mapTex =
      fallbackSet && fallbackSet.map
        ? fallbackSet.map
        : new THREE.CanvasTexture(makeNeutralCanvas(tintFallback));
    const normalTex =
      fallbackSet && fallbackSet.normalMap
        ? fallbackSet.normalMap
        : new THREE.CanvasTexture(makeNeutralCanvas("#8080ff"));
    const roughTex =
      fallbackSet && fallbackSet.roughnessMap
        ? fallbackSet.roughnessMap
        : new THREE.CanvasTexture(makeNeutralCanvas("#c8c8c8"));

    configureTextureRepeat(mapTex, repeatX, repeatY, true, Math.min(6, maxAniso));
    configureTextureRepeat(normalTex, repeatX, repeatY, false, Math.min(2, maxAniso));
    configureTextureRepeat(roughTex, repeatX, repeatY, false, 1);

    if (cfg) {
      upgradeTextureFromUrl(mapTex, cfg.map);
      upgradeTextureFromUrl(normalTex, cfg.normalMap);
      upgradeTextureFromUrl(roughTex, cfg.roughnessMap);
    }

    const result = {
      map: mapTex,
      normalMap: normalTex,
      roughnessMap: roughTex,
    };
    if (!fallbackSet) {
      _pbrSetCache[cacheKey] = result;
    }
    return result;
  }

  // Optional helper: loads the Poly Haven CC0 1K .hdr into scene.environment via RGBELoader + PMREMGenerator.
  function loadHDRIEnvironment(scene, renderer, hdriUrl = null, opts = {}) {
    if (!scene || !renderer || typeof THREE.PMREMGenerator !== "function") {
      return Promise.resolve(null);
    }
    const manifest = window.CROZIER_ASSET_MANIFEST;
    const url = hdriUrl || (manifest && manifest.hdri) || "./assets/hdri/autumn_meadow_1k.hdr";
    const intensity = typeof opts.intensity === "number" ? opts.intensity : 0.85;
    const applyAsBackground = Boolean(opts.asBackground);

    return new Promise((resolve) => {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();

      const applyTex = (equiTex) => {
        try {
          const envRT = pmrem.fromEquirectangular(equiTex);
          scene.environment = envRT.texture;
          if ("environmentIntensity" in scene) {
            scene.environmentIntensity = intensity;
          }
          if (applyAsBackground) {
            scene.background = envRT.texture;
          }
          equiTex.dispose();
          pmrem.dispose();
          resolve(envRT.texture);
        } catch (err) {
          pmrem.dispose();
          resolve(null);
        }
      };

      if (url.toLowerCase().endsWith(".hdr") && window.THREE && typeof window.THREE.RGBELoader === "function") {
        const rgbe = new window.THREE.RGBELoader();
        rgbe.load(url, applyTex, undefined, () => {
          pmrem.dispose();
          resolve(null);
        });
      } else {
        const tl = new THREE.TextureLoader();
        tl.load(
          url,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            applyTex(tex);
          },
          undefined,
          () => {
            pmrem.dispose();
            resolve(null);
          }
        );
      }
    });
  }

  function createSmokedOakPBR(repeatX = 2, repeatY = 1, renderer = null) {
    const fb = createWoodPBR("#453121", "#23170E", 401, repeatX, repeatY, 145, 195);
    return loadPBRSet("smokedOak", repeatX, repeatY, renderer, fb);
  }

  function createBlackenedSteelPBR(repeatX = 1, repeatY = 1, renderer = null) {
    return loadPBRSet("blackenedSteel", repeatX, repeatY, renderer);
  }

  function createWoolRugPBR(repeatX = 3, repeatY = 2, renderer = null) {
    return loadPBRSet("woolRug", repeatX, repeatY, renderer);
  }

  function createSlateFloorPBR(repeatX = 4, repeatY = 4, renderer = null) {
    return loadPBRSet("slateFloor", repeatX, repeatY, renderer);
  }

  // =========================================================================
  // 1. ARCHITECTURAL PBR MATERIAL SETS (DIFFUSE + NORMAL + ROUGHNESS)
  // =========================================================================

  // Cotswold Honey Oolitic Limestone Ashlar (warm golden-buff courses + lime mortar)
  function createCotswoldStonePBR(repeatX = 2, repeatY = 2) {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(size, size);
    const hctx = hc.getContext("2d");
    const rc = makeCanvas(size, size);
    const rctx = rc.getContext("2d");
    const rand = mulberry32(101);

    // Warm lime mortar base (soft authentic Cotswold rubble/ashlar mortar, not harsh black lines)
    ctx.fillStyle = "#C3B49A";
    ctx.fillRect(0, 0, size, size);
    hctx.fillStyle = "#4A4A4A";
    hctx.fillRect(0, 0, size, size);
    rctx.fillStyle = "#F5F5F5";
    rctx.fillRect(0, 0, size, size);

    const rowHeights = [58, 68, 56, 74, 60, 66, 58, 72];
    let y = 0;
    for (let r = 0; r < rowHeights.length; r++) {
      const rh = rowHeights[r];
      let x = r % 2 === 0 ? 0 : -52;
      while (x < size) {
        const bw = 92 + Math.floor(rand() * 76);
        const shade = (rand() - 0.5) * 32;
        const warm = (rand() - 0.35) * 18;
        const R = Math.min(238, Math.max(166, 209 + shade + warm * 0.55));
        const G = Math.min(218, Math.max(146, 189 + shade * 0.92));
        const B = Math.min(184, Math.max(114, 152 + shade * 0.8 - warm * 0.4));

        const bx = x + 3;
        const by = y + 3;
        const w = bw - 6;
        const h = rh - 6;

        // Subtle sunlit gradient across dressed face
        const bg = ctx.createLinearGradient(bx, by, bx, by + h);
        bg.addColorStop(0, `rgb(${Math.min(246, (R + 8) | 0)},${Math.min(230, (G + 7) | 0)},${Math.min(198, (B + 5) | 0)})`);
        bg.addColorStop(0.55, `rgb(${R | 0},${G | 0},${B | 0})`);
        bg.addColorStop(1, `rgb(${Math.max(126, (R - 12) | 0)},${Math.max(112, (G - 11) | 0)},${Math.max(88, (B - 10) | 0)})`);
        ctx.fillStyle = bg;
        ctx.fillRect(bx, by, w, h);

        // Soft bevelled stone edge
        ctx.strokeStyle = "rgba(255,246,225,0.16)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx + 1, by + 1, w - 2, h - 2);

        // Height map: gentle dressed stone relief
        const hVal = (182 + (rand() - 0.5) * 28) | 0;
        hctx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
        hctx.fillRect(bx + 2, by + 2, w - 4, h - 4);
        hctx.strokeStyle = "rgb(118,118,118)";
        hctx.lineWidth = 3;
        hctx.strokeRect(bx + 1, by + 1, w - 2, h - 2);

        // Roughness variation per stone block (0.78 - 0.93)
        const rVal = (202 + rand() * 34) | 0;
        rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rctx.fillRect(bx, by, w, h);

        // Oolitic limestone speckles, fossil grain & chiseled pits
        for (let s = 0; s < 38; s++) {
          const sx = bx + 4 + rand() * Math.max(4, w - 8);
          const sy = by + 4 + rand() * Math.max(4, h - 8);
          const sw = 2 + rand() * 6;
          const sh = 1.5 + rand() * 3;
          const dark = rand() > 0.48;
          ctx.fillStyle = dark ? "rgba(102,82,56,0.14)" : "rgba(255,248,230,0.16)";
          ctx.fillRect(sx, sy, sw, sh);
          hctx.fillStyle = dark ? "rgba(60,60,60,0.38)" : "rgba(240,240,240,0.24)";
          hctx.fillRect(sx, sy, sw, sh);
        }
        x += bw;
      }
      y += rh;
    }

    const fallback = {
      map: toTex(c, repeatX, repeatY, true),
      normalMap: makeNormalFromHeight(hc, 2.8, repeatX, repeatY),
      roughnessMap: toTex(rc, repeatX, repeatY, false),
    };
    return resolvePBRSlotConfig("limestoneWall")
      ? loadPBRSet("limestoneWall", repeatX, repeatY, null, fallback)
      : fallback;
  }

  function createCotswoldStoneTexture() {
    return createCotswoldStonePBR(2, 2).map;
  }

  // Dressed Cotswold Limestone Flagstones (for gallery plinth floor strip & window threshold!)
  function createFlagstonePBR(repeatX = 2, repeatY = 5) {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(size, size);
    const hctx = hc.getContext("2d");
    const rc = makeCanvas(size, size);
    const rctx = rc.getContext("2d");
    const rand = mulberry32(147);

    ctx.fillStyle = "#ACA08D";
    ctx.fillRect(0, 0, size, size);
    hctx.fillStyle = "#262626";
    hctx.fillRect(0, 0, size, size);
    rctx.fillStyle = "#EAEAEA";
    rctx.fillRect(0, 0, size, size);

    const rows = [128, 118, 138, 128];
    let y = 0;
    for (let r = 0; r < rows.length; r++) {
      const rh = rows[r];
      let x = r % 2 === 0 ? 0 : -80;
      while (x < size) {
        const bw = 135 + Math.floor(rand() * 95);
        const shade = (rand() - 0.5) * 20;
        const R = Math.min(236, Math.max(182, 214 + shade));
        const G = Math.min(224, Math.max(170, 200 + shade * 0.94));
        const B = Math.min(198, Math.max(144, 174 + shade * 0.85));

        const bx = x + 4;
        const by = y + 4;
        const w = bw - 8;
        const h = rh - 8;

        ctx.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
        ctx.fillRect(bx, by, w, h);

        // Worn subtle satin centre from foot traffic
        const g = ctx.createRadialGradient(bx + w * 0.5, by + h * 0.5, 8, bx + w * 0.5, by + h * 0.5, Math.max(w, h) * 0.65);
        g.addColorStop(0, "rgba(255,249,235,0.12)");
        g.addColorStop(1, "rgba(110,92,68,0.11)");
        ctx.fillStyle = g;
        ctx.fillRect(bx, by, w, h);

        const hVal = (205 + (rand() - 0.5) * 22) | 0;
        hctx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
        hctx.fillRect(bx + 2, by + 2, w - 4, h - 4);
        hctx.strokeStyle = "rgb(110,110,110)";
        hctx.lineWidth = 4;
        hctx.strokeRect(bx + 1, by + 1, w - 2, h - 2);

        // Smoothly worn Cotswold flagstone roughness (0.54 - 0.72 so morning sunlight glides softly!)
        const rVal = (140 + rand() * 44) | 0;
        rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rctx.fillRect(bx, by, w, h);

        for (let s = 0; s < 48; s++) {
          const sx = bx + 5 + rand() * Math.max(4, w - 10);
          const sy = by + 5 + rand() * Math.max(4, h - 10);
          ctx.fillStyle = rand() > 0.5 ? "rgba(95,80,58,0.09)" : "rgba(255,250,238,0.12)";
          ctx.fillRect(sx, sy, 3 + rand() * 8, 2 + rand() * 4);
          hctx.fillStyle = rand() > 0.5 ? "rgba(140,140,140,0.22)" : "rgba(235,235,235,0.2)";
          hctx.fillRect(sx, sy, 3 + rand() * 6, 2 + rand() * 4);
        }
        x += bw;
      }
      y += rh;
    }

    const fallback = {
      map: toTex(c, repeatX, repeatY, true),
      normalMap: makeNormalFromHeight(hc, 2.2, repeatX, repeatY),
      roughnessMap: toTex(rc, repeatX, repeatY, false),
    };
    return resolvePBRSlotConfig("flagstoneFloor")
      ? loadPBRSet("flagstoneFloor", repeatX, repeatY, null, fallback)
      : fallback;
  }

  // Hand-Trowelled Warm Cotswold Limewash Plaster (organic sunlit gallery wall!)
  function createLimePlasterPBR(repeatX = 3, repeatY = 2) {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(size, size);
    const hctx = hc.getContext("2d");
    const rc = makeCanvas(size, size);
    const rctx = rc.getContext("2d");
    const rand = mulberry32(202);

    ctx.fillStyle = "#EDE3D0";
    ctx.fillRect(0, 0, size, size);
    hctx.fillStyle = "#808080";
    hctx.fillRect(0, 0, size, size);
    rctx.fillStyle = "#DFDFDF";
    rctx.fillRect(0, 0, size, size);

    // Broad warm mineral limewash mottling + subtle curved trowel arcs
    for (let i = 0; i < 460; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 24 + rand() * 68;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const warm = rand() > 0.46 ? "rgba(210,192,162,0.15)" : "rgba(255,250,238,0.17)";
      g.addColorStop(0, warm);
      g.addColorStop(1, "rgba(237,227,208,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);

      const hg = hctx.createRadialGradient(x, y, 2, x, y, r * 0.8);
      hg.addColorStop(0, rand() > 0.5 ? "rgba(185,185,185,0.14)" : "rgba(85,85,85,0.14)");
      hg.addColorStop(1, "rgba(128,128,128,0)");
      hctx.fillStyle = hg;
      hctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Fine hand-trowel sweeps
    for (let t = 0; t < 120; t++) {
      const tx = rand() * size;
      const ty = rand() * size;
      const rad = 28 + rand() * 54;
      const a0 = rand() * Math.PI * 2;
      hctx.strokeStyle = rand() > 0.5 ? "rgba(215,215,215,0.12)" : "rgba(75,75,75,0.12)";
      hctx.lineWidth = 4 + rand() * 8;
      hctx.beginPath();
      hctx.arc(tx, ty, rad, a0, a0 + 0.9 + rand() * 0.9);
      hctx.stroke();

      rctx.strokeStyle = rand() > 0.5 ? "rgba(238,238,238,0.18)" : "rgba(195,195,195,0.18)";
      rctx.lineWidth = 6 + rand() * 10;
      rctx.beginPath();
      rctx.arc(tx, ty, rad, a0, a0 + 0.8);
      rctx.stroke();
    }

    // Subtle limestone sand grit
    for (let i = 0; i < 2200; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? "rgba(122,106,84,0.05)" : "rgba(255,253,246,0.08)";
      ctx.fillRect(gx, gy, 2, 2);
    }

    const fallback = {
      map: toTex(c, repeatX, repeatY, true),
      normalMap: makeNormalFromHeight(hc, 1.05, repeatX, repeatY),
      roughnessMap: toTex(rc, repeatX, repeatY, false),
    };
    return resolvePBRSlotConfig("limePlaster")
      ? loadPBRSet("limePlaster", repeatX, repeatY, null, fallback)
      : fallback;
  }

  function createLimePlasterTexture() {
    return createLimePlasterPBR(3, 2).map;
  }

  // Seamless toroidally-wrapped velvet-matte mineral limewash plaster (zero repeating grid seams!)
  function createSeamlessSnugPlasterPBR(repeatX = 1.6, repeatY = 1.1) {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(size, size);
    const hctx = hc.getContext("2d");
    const rand = mulberry32(419);

    // Calibrated linear reflectance (~0.29) so under moody Snug lighting + corner AO it reads as velvety House & Garden warm stone-taupe (#6E655B)
    ctx.fillStyle = "#988C7D";
    ctx.fillRect(0, 0, size, size);
    hctx.fillStyle = "#808080";
    hctx.fillRect(0, 0, size, size);

    // Helper: draw toroidally across all 9 wrapped offsets so tile seams are mathematically impossible
    function drawWrappedBlob(targetCtx, x, y, r, color0, color1) {
      for (let ox = -size; ox <= size; ox += size) {
        if (x + ox + r < 0 || x + ox - r > size) continue;
        for (let oy = -size; oy <= size; oy += size) {
          if (y + oy + r < 0 || y + oy - r > size) continue;
          const g = targetCtx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, r);
          g.addColorStop(0, color0);
          g.addColorStop(1, color1);
          targetCtx.fillStyle = g;
          targetCtx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    }

    // Soft broad hand-trowelled limewash clouding (rich warm stone-clay depth, zero grid)
    for (let i = 0; i < 185; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 52 + rand() * 98;
      const isLight = rand() > 0.46;
      drawWrappedBlob(
        ctx,
        x,
        y,
        r,
        isLight ? "rgba(182, 170, 152, 0.115)" : "rgba(96, 87, 76, 0.115)",
        "rgba(152, 140, 125, 0)"
      );
      drawWrappedBlob(
        hctx,
        x,
        y,
        r * 0.72,
        isLight ? "rgba(144, 144, 144, 0.08)" : "rgba(112, 112, 112, 0.08)",
        "rgba(128, 128, 128, 0)"
      );
    }

    // Ultra-fine matte mineral lime sand micro-grain (subtle, zero horizontal aliasing)
    for (let i = 0; i < 2200; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? "rgba(210,198,180,0.028)" : "rgba(74,66,58,0.030)";
      ctx.fillRect(gx, gy, 2, 2);
      hctx.fillStyle = rand() > 0.5 ? "rgba(136,136,136,0.045)" : "rgba(120,120,120,0.045)";
      hctx.fillRect(gx, gy, 2, 2);
    }

    return {
      map: toTex(c, repeatX, repeatY, true),
      normalMap: makeNormalFromHeight(hc, 0.24, repeatX, repeatY),
      roughnessMap: null,
    };
  }

  // Wide Oiled Honey-Oak Floorboards (satin-oiled sheen + bevelled seams + cathedral grain!)
  function createOakFloorPBR(repeatX = 5, repeatY = 6) {
    const size = 1024;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(size, size);
    const hctx = hc.getContext("2d");
    const rc = makeCanvas(size, size);
    const rctx = rc.getContext("2d");
    const rand = mulberry32(303);

    ctx.fillStyle = "#5B3E24";
    ctx.fillRect(0, 0, size, size);
    hctx.fillStyle = "#181818";
    hctx.fillRect(0, 0, size, size);
    rctx.fillStyle = "#D8D8D8";
    rctx.fillRect(0, 0, size, size);

    const planks = 8;
    const pw = size / planks;
    for (let p = 0; p < planks; p++) {
      const px = p * pw;
      const jointY = ((p * 317 + 160) % 820) + 96;
      const segments = [
        [0, jointY],
        [jointY, size],
      ];

      segments.forEach(([y0, y1]) => {
        const segH = y1 - y0;
        const tone = (rand() - 0.5) * 28;
        const baseR = Math.min(205, Math.max(138, 174 + tone)) | 0;
        const baseG = Math.min(162, Math.max(102, 134 + tone * 0.82)) | 0;
        const baseB = Math.min(114, Math.max(66, 90 + tone * 0.62)) | 0;
        ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
        ctx.fillRect(px + 2, y0 + 1, pw - 4, segH - 2);

        // Raised plank body in height map with gentle crown & chamfered seam
        const hGrad = hctx.createLinearGradient(px, 0, px + pw, 0);
        hGrad.addColorStop(0.0, "#1E1E1E");
        hGrad.addColorStop(0.04, "#C6C6C6");
        hGrad.addColorStop(0.5, "#DCDCDC");
        hGrad.addColorStop(0.96, "#C6C6C6");
        hGrad.addColorStop(1.0, "#1E1E1E");
        hctx.fillStyle = hGrad;
        hctx.fillRect(px, y0 + 2, pw, segH - 4);

        // Satin oiled honey-oak roughness (0.36 - 0.52 so golden morning light glints smoothly!)
        const rBase = (98 + rand() * 34) | 0;
        rctx.fillStyle = `rgb(${rBase},${rBase},${rBase})`;
        rctx.fillRect(px + 2, y0 + 1, pw - 4, segH - 2);

        // Flowing woodgrain fibres + subtle cathedral bands
        for (let g = 0; g < 54; g++) {
          const gx = px + 4 + rand() * (pw - 8);
          const isDark = rand() > 0.45;
          ctx.strokeStyle = isDark ? "rgba(74,47,22,0.13)" : "rgba(235,204,158,0.11)";
          ctx.lineWidth = 1 + rand() * 2.4;
          ctx.beginPath();
          ctx.moveTo(gx, y0 + 2);
          for (let yy = y0 + 2; yy <= y1 - 2; yy += 64) {
            ctx.lineTo(gx + Math.sin(yy * 0.011 + g * 0.7) * 4.2, yy);
          }
          ctx.stroke();

          // Subtle grain relief & specular sheen streak
          hctx.strokeStyle = isDark ? "rgba(155,155,155,0.22)" : "rgba(235,235,235,0.16)";
          hctx.lineWidth = 1.2;
          hctx.stroke();

          rctx.strokeStyle = isDark ? "rgba(145,145,145,0.24)" : "rgba(82,82,82,0.22)";
          rctx.lineWidth = 1.6;
          rctx.stroke();
        }

        // Occasional organic timber knot
        if (rand() > 0.42 && segH > 220) {
          const kx = px + pw * (0.28 + rand() * 0.44);
          const ky = y0 + 70 + rand() * (segH - 140);
          ctx.fillStyle = "rgba(68,42,20,0.36)";
          ctx.beginPath();
          ctx.ellipse(kx, ky, 5 + rand() * 4, 11 + rand() * 7, 0.05, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(92,58,28,0.22)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(kx, ky, 10 + rand() * 5, 22 + rand() * 10, 0.05, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      // Crisp plank butt joint & vertical V-groove seams
      ctx.fillStyle = "rgba(42,26,12,0.58)";
      ctx.fillRect(px, jointY - 1, pw, 3);
      hctx.fillStyle = "#181818";
      hctx.fillRect(px, jointY - 1, pw, 4);
      rctx.fillStyle = "#E8E8E8";
      rctx.fillRect(px, jointY - 1, pw, 4);

      ctx.fillStyle = "rgba(42,26,12,0.46)";
      ctx.fillRect(px, 0, 3, size);
    }

    const fallback = {
      map: toTex(c, repeatX, repeatY, true),
      normalMap: makeNormalFromHeight(hc, 1.9, repeatX, repeatY),
      roughnessMap: toTex(rc, repeatX, repeatY, false),
    };
    return resolvePBRSlotConfig("oakPlanks")
      ? loadPBRSet("oakPlanks", repeatX, repeatY, null, fallback)
      : fallback;
  }

  function createOakFloorTexture() {
    return createOakFloorPBR(5, 6).map;
  }

  // Oiled Walnut / Hammered Dark Oak / Warm Joinery Oak PBR
  function createWoodPBR(hexBase, hexGrain, seed, repX = 1, repY = 1, roughMin = 95, roughMax = 155) {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(size, size);
    const hctx = hc.getContext("2d");
    const rc = makeCanvas(size, size);
    const rctx = rc.getContext("2d");
    const rand = mulberry32(seed);

    ctx.fillStyle = hexBase;
    ctx.fillRect(0, 0, size, size);
    hctx.fillStyle = "#888888";
    hctx.fillRect(0, 0, size, size);
    const rMid = ((roughMin + roughMax) * 0.5) | 0;
    rctx.fillStyle = `rgb(${rMid},${rMid},${rMid})`;
    rctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 165; i++) {
      const y = rand() * size;
      const amp = 2.5 + rand() * 5.5;
      const freq = 0.012 + rand() * 0.014;
      ctx.strokeStyle = hexGrain;
      ctx.globalAlpha = 0.08 + rand() * 0.16;
      ctx.lineWidth = 1 + rand() * 3.2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 32) {
        ctx.lineTo(x, y + Math.sin(x * freq + i) * amp);
      }
      ctx.stroke();

      hctx.strokeStyle = rand() > 0.5 ? "rgba(180,180,180,0.22)" : "rgba(65,65,65,0.22)";
      hctx.lineWidth = 1.6;
      hctx.stroke();

      const rv = (roughMin + rand() * (roughMax - roughMin)) | 0;
      rctx.strokeStyle = `rgba(${rv},${rv},${rv},0.35)`;
      rctx.lineWidth = 2.2;
      rctx.stroke();
    }
    ctx.globalAlpha = 1;

    return {
      map: toTex(c, repX, repY, true),
      normalMap: makeNormalFromHeight(hc, 1.35, repX, repY),
      roughnessMap: toTex(rc, repX, repY, false),
    };
  }

  function createWoodTexture(hexBase, hexGrain, seed, repX = 1, repY = 1) {
    return createWoodPBR(hexBase, hexGrain, seed, repX, repY).map;
  }

  // Brushed Satin Champagne-Brass PBR (for museum plinths, plaques, picture rails & sconces!)
  function createBrushedBrassPBR(repeatX = 1, repeatY = 1) {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(size, size);
    const hctx = hc.getContext("2d");
    const rc = makeCanvas(size, size);
    const rctx = rc.getContext("2d");
    const rand = mulberry32(414);

    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, "#CFB06A");
    g.addColorStop(0.5, "#DEC27E");
    g.addColorStop(1, "#BA984F");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    hctx.fillStyle = "#808080";
    hctx.fillRect(0, 0, size, size);
    rctx.fillStyle = "#484848";
    rctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y++) {
      const lum = (rand() - 0.5) * 18;
      ctx.fillStyle = lum > 0 ? `rgba(255,248,220,${lum / 210})` : `rgba(85,62,22,${-lum / 190})`;
      ctx.fillRect(0, y, size, 1);
      const hv = (128 + lum * 1.4) | 0;
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(0, y, size, 1);
      const rv = (60 + rand() * 34) | 0;
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(0, y, size, 1);
    }

    return {
      map: toTex(c, repeatX, repeatY, true),
      normalMap: makeNormalFromHeight(hc, 0.7, repeatX, repeatY),
      roughnessMap: toTex(rc, repeatX, repeatY, false),
    };
  }

  // Architectural Vertically Fluted / Reeded Frosted Glass PBR (warm workshop glow!)
  function createFlutedGlassPBR(repeatX = 3, repeatY = 1) {
    const w = 256;
    const h = 256;
    const c = makeCanvas(w, h);
    const ctx = c.getContext("2d");
    const hc = makeCanvas(w, h);
    const hctx = hc.getContext("2d");
    const rc = makeCanvas(w, h);
    const rctx = rc.getContext("2d");

    const ribs = 24;
    const rw = w / ribs;
    for (let x = 0; x < w; x++) {
      const phase = ((x % rw) / rw) * Math.PI;
      const arch = Math.sin(phase); // 0 at groove, 1 at reed crest!
      const hVal = Math.max(0, Math.min(255, (28 + arch * 212) | 0));
      hctx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
      hctx.fillRect(x, 0, 1, h);

      // Warm golden-amber tinted translucent reed shading
      const rCol = (212 + arch * 38) | 0;
      const gCol = (176 + arch * 44) | 0;
      const bCol = (124 + arch * 42) | 0;
      ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
      ctx.fillRect(x, 0, 1, h);

      // Glossy-frosted roughness lower on reed peaks, rougher in grooves
      const roughVal = (108 - arch * 54) | 0;
      rctx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rctx.fillRect(x, 0, 1, h);
    }

    return {
      map: toTex(c, repeatX, repeatY, true),
      normalMap: makeNormalFromHeight(hc, 3.6, repeatX, repeatY),
      roughnessMap: toTex(rc, repeatX, repeatY, false),
    };
  }

  function createFlutedGlassTexture() {
    return createFlutedGlassPBR(3, 1).map;
  }

  // =========================================================================
  // 2. ATMOSPHERIC & BOTANICAL SPRITES (SUNBEAMS, DUST MOTES, FERN FRONDS)
  // =========================================================================

  function createSunbeamTexture() {
    const c = makeCanvas(256, 512);
    const ctx = c.getContext("2d");
    const vg = ctx.createLinearGradient(0, 0, 0, 512);
    vg.addColorStop(0.0, "rgba(255, 240, 200, 0.0)");
    vg.addColorStop(0.14, "rgba(255, 236, 188, 0.72)");
    vg.addColorStop(0.55, "rgba(255, 224, 162, 0.34)");
    vg.addColorStop(1.0, "rgba(255, 218, 150, 0.0)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, 256, 512);

    // Feathered horizontal mask so edges vanish seamlessly
    ctx.globalCompositeOperation = "destination-in";
    const hg = ctx.createLinearGradient(0, 0, 256, 0);
    hg.addColorStop(0.0, "rgba(255,255,255,0)");
    hg.addColorStop(0.24, "rgba(255,255,255,0.85)");
    hg.addColorStop(0.5, "rgba(255,255,255,1)");
    hg.addColorStop(0.76, "rgba(255,255,255,0.85)");
    hg.addColorStop(1.0, "rgba(255,255,255,0)");
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, 256, 512);
    ctx.globalCompositeOperation = "source-over";
    return toTex(c, 1, 1, true);
  }

  function createDustMoteTexture() {
    const c = makeCanvas(64, 64);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0.0, "rgba(255, 246, 214, 1.0)");
    g.addColorStop(0.35, "rgba(255, 232, 178, 0.65)");
    g.addColorStop(1.0, "rgba(255, 224, 158, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return toTex(c, 1, 1, true);
  }

  // Alpha-cutout Pinnate Botanical Fern / Bracken Frond Texture!
  function createFernFrondTexture(tint = "moss") {
    const c = makeCanvas(256, 512);
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 256, 512);

    const palettes = {
      moss: { stem: "#3F5920", leafA: "#4E7026", leafB: "#638531", hi: "#82A145" },
      lush: { stem: "#314F24", leafA: "#3E662C", leafB: "#547E38", hi: "#749A4A" },
      autumn: { stem: "#6F4E22", leafA: "#9B6D2C", leafB: "#B88438", hi: "#CE9E4B" },
    };
    const pal = palettes[tint] || palettes.moss;

    // Central tapered rachis stem
    ctx.strokeStyle = pal.stem;
    ctx.lineCap = "round";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(128, 505);
    ctx.quadraticCurveTo(125, 260, 128, 22);
    ctx.stroke();

    // 14 pairs of layered serrated pinnae leaflets
    const pairs = 14;
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1);
      const y = 448 - t * 405;
      const env = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92 + 0.24);
      const span = 18 + env * 96;

      [-1, 1].forEach((side) => {
        ctx.save();
        ctx.translate(128, y);
        ctx.rotate(side * (0.24 + t * 0.28));

        // Pinna midrib
        ctx.strokeStyle = pal.stem;
        ctx.lineWidth = Math.max(1.2, 2.8 - t * 1.5);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(side * span * 0.52, -10, side * span, -2);
        ctx.stroke();

        // Pinnules along each pinna
        const sub = Math.max(4, Math.floor(span / 11));
        for (let j = 1; j <= sub; j++) {
          const lt = j / sub;
          const lx = side * span * lt;
          const ly = -2 * lt - Math.sin(lt * Math.PI) * 6;
          const lw = (1 - lt * 0.58) * (12.5 - t * 4.2);

          ctx.fillStyle = (i + j) % 2 === 0 ? pal.leafA : pal.leafB;
          ctx.beginPath();
          ctx.ellipse(lx, ly - lw * 0.52, lw * 0.36, lw * 0.95, side * 0.24, 0, Math.PI * 2);
          ctx.ellipse(lx, ly + lw * 0.48, lw * 0.34, lw * 0.85, -side * 0.24, 0, Math.PI * 2);
          ctx.fill();

          if (j % 2 === 0) {
            ctx.fillStyle = pal.hi;
            ctx.globalAlpha = 0.28;
            ctx.beginPath();
            ctx.ellipse(lx, ly - lw * 0.45, lw * 0.16, lw * 0.55, side * 0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
        ctx.restore();
      });
    }

    const tex = toTex(c, 1, 1, true);
    tex.anisotropy = _maxAniso;
    return tex;
  }

  // Sunlit Wye Valley Meadow Ground Texture (with gentle winding pale gravel track!)
  function createMeadowGroundTexture() {
    const size = 1024;
    const c = makeCanvas(size, size);
    const ctx = c.getContext("2d");
    const rand = mulberry32(808);

    ctx.fillStyle = "#6F8446";
    ctx.fillRect(0, 0, size, size);

    // Sunlit pasture, moss & autumn bracken mottling
    for (let i = 0; i < 1200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 12 + rand() * 48;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const pick = i % 4;
      const col =
        pick === 0
          ? "rgba(142,162,88,0.22)"
          : pick === 1
          ? "rgba(74,104,36,0.20)"
          : pick === 2
          ? "rgba(182,160,92,0.16)"
          : "rgba(116,138,66,0.18)";
      g.addColorStop(0, col);
      g.addColorStop(1, "rgba(111,132,70,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Subtle meadow wildflower & clover dapple (no tiled phantom tracks — real 3D gravel paths live in barn.js!)
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 3 + rand() * 8;
      ctx.fillStyle = i % 3 === 0 ? "rgba(176, 192, 118, 0.14)" : "rgba(88, 114, 46, 0.14)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine grass blade stippling
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(62,84,28,0.16)" : "rgba(202,192,126,0.15)";
      ctx.fillRect(rand() * size, rand() * size, 2, 5);
    }

    return toTex(c, 1, 1, true);
  }

  function createWovenRugTexture(primary, accent, border) {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext("2d");
    const rand = mulberry32(555);
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 512, 512);

    for (let y = 0; y < 512; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? "rgba(255,255,255,0.07)" : "rgba(25,20,15,0.07)";
      ctx.fillRect(0, y, 512, 2);
    }
    for (let x = 0; x < 512; x += 6) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(20,16,12,0.06)";
      ctx.fillRect(x, 0, 2, 512);
    }
    // Woven herringbone subtle geometric bands
    ctx.strokeStyle = border;
    ctx.lineWidth = 18;
    ctx.strokeRect(24, 24, 464, 464);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(46, 46, 420, 420);
    ctx.strokeStyle = "rgba(21,52,80,0.12)";
    ctx.lineWidth = 2;
    ctx.strokeRect(58, 58, 396, 396);
    return toTex(c, 1, 1);
  }

  function createContactShadowTexture() {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, "rgba(24, 17, 10, 0.30)");
    g.addColorStop(0.62, "rgba(24, 17, 10, 0.11)");
    g.addColorStop(1, "rgba(24, 17, 10, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return toTex(c, 1, 1);
  }

  function createBroadsheetTexture() {
    const c = makeCanvas(512, 640);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#F5F1E6";
    ctx.fillRect(0, 0, 512, 640);

    ctx.fillStyle = "#153450";
    ctx.fillRect(28, 24, 456, 4);
    ctx.fillRect(28, 31, 456, 1.5);
    ctx.font = "italic bold 36px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("The Monday Crozier", 256, 72);
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillStyle = "#56627A";
    ctx.fillText("ST BRIAVELS · WYE VALLEY · VOL. I, NO. 14 · FIELD DISPATCH", 256, 92);
    ctx.fillStyle = "#153450";
    ctx.fillRect(28, 102, 456, 2);

    ctx.fillStyle = "#143D6B";
    ctx.fillRect(32, 122, 260, 195);
    ctx.strokeStyle = "#EEF2F4";
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 134, 236, 171);
    ctx.fillStyle = "#EEF2F4";
    ctx.font = "italic 14px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillText("Fig. 1. Field-5 Autonomous Cut Pass", 54, 156);
    ctx.beginPath();
    ctx.moveTo(62, 275);
    ctx.bezierCurveTo(115, 220, 185, 250, 260, 192);
    ctx.stroke();
    ctx.fillStyle = "#E8742A";
    ctx.beginPath();
    ctx.arc(198, 224, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#153450";
    ctx.font = "bold 20px Georgia, serif";
    ctx.fillText("Crozier No. 1", 310, 146);
    ctx.fillText("Clears Slope", 310, 170);
    ctx.fillText("Without Mist", 310, 194);
    ctx.fillStyle = "#56627A";
    for (let i = 0; i < 10; i++) {
      ctx.fillRect(310, 212 + i * 11, 165 - (i % 3) * 14, 4);
    }

    for (let col = 0; col < 3; col++) {
      const cx = 32 + col * 154;
      ctx.fillStyle = "#153450";
      ctx.fillRect(cx, 336, 136, 5);
      ctx.fillStyle = "#6B7482";
      for (let line = 0; line < 20; line++) {
        ctx.fillRect(cx, 352 + line * 12, 134 - ((line + col) % 4) * 10, 4);
      }
    }
    return toTex(c, 1, 1);
  }

  function createBrassPlaqueTexture(topLine, bottomLine, bg = "#B89348", fg = "#1D160B") {
    const c = makeCanvas(512, 160);
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 512, 160);
    g.addColorStop(0, bg);
    g.addColorStop(0.5, "#DEC078");
    g.addColorStop(1, "#9E7A34");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = "rgba(30,22,10,0.55)";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 492, 140);

    [[26, 26], [486, 26], [26, 134], [486, 134]].forEach(([rx, ry]) => {
      ctx.fillStyle = "#5B441C";
      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.font = "bold 30px Georgia, serif";
    ctx.fillText(topLine, 256, 74);
    ctx.font = "600 18px system-ui, sans-serif";
    ctx.fillText(bottomLine, 256, 114);
    return toTex(c, 1, 1);
  }

  function fitCanvasText(ctx, text, maxWidth) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let lo = 1;
    let hi = raw.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(raw.slice(0, mid) + "…").width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return raw.slice(0, Math.max(1, lo)).trimEnd() + "…";
  }

  function createStatusPillTexture(role, status, dotColor, opts = {}) {
    const isWhisper = Boolean(opts && opts.whisper);
    const c = makeCanvas(560, 108);
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 560, 108);

    const x0 = 14;
    const y0 = 10;
    const w = 532;
    const h = 88;
    const r = 26;

    ctx.fillStyle = isWhisper ? "rgba(251, 247, 238, 0.94)" : "rgba(246, 243, 236, 0.92)";
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.lineTo(x0 + w - r, y0);
    ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    ctx.lineTo(x0 + w, y0 + h - r);
    ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
    ctx.lineTo(x0 + r, y0 + h);
    ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
    ctx.lineTo(x0, y0 + r);
    ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isWhisper ? "rgba(200, 164, 92, 0.9)" : "rgba(20, 61, 107, 0.78)";
    ctx.lineWidth = isWhisper ? 3 : 3.2;
    ctx.stroke();

    ctx.fillStyle = dotColor || "#D9AE35";
    ctx.beginPath();
    ctx.arc(48, 54, 10, 0, Math.PI * 2);
    ctx.fill();

    const textX = 74;
    const maxTextW = x0 + w - textX - 20;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    if (isWhisper) {
      ctx.fillStyle = "#7A5B32";
      ctx.font = "700 15px system-ui, sans-serif";
      ctx.fillText(fitCanvasText(ctx, String(role || "").toUpperCase(), maxTextW), textX, 37);
      ctx.fillStyle = "#153450";
      ctx.font = "italic 500 20px 'Libre Caslon Text', Georgia, serif";
      ctx.fillText(fitCanvasText(ctx, status || "", maxTextW), textX, 74);
    } else {
      ctx.fillStyle = "#153450";
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillText(fitCanvasText(ctx, role || "", maxTextW), textX, 46);
      ctx.fillStyle = "#56627A";
      ctx.font = "600 17px system-ui, sans-serif";
      ctx.fillText(fitCanvasText(ctx, status || "", maxTextW), textX, 76);
    }

    return toTex(c, 1, 1);
  }

  function createMonitorTexture(title, accent, lines) {
    const c = makeCanvas(512, 320);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0F263D";
    ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = "#143D6B";
    ctx.fillRect(0, 0, 512, 46);
    ctx.fillStyle = "#EEF2F4";
    ctx.font = "bold 20px monospace";
    ctx.fillText(title, 18, 30);

    ctx.strokeStyle = "rgba(156,195,230,0.2)";
    for (let x = 24; x < 490; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x, 295);
      ctx.stroke();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(30, 240);
    ctx.bezierCurveTo(140, 130, 250, 260, 470, 110);
    ctx.stroke();

    ctx.fillStyle = "#DCE9F4";
    ctx.font = "16px monospace";
    lines.forEach((ln, i) => ctx.fillText(ln, 24, 92 + i * 28));
    return toTex(c, 1, 1);
  }

  // =========================================================================
  // 6 BESPOKE 512x640 MIXED SALON WALL ARTWORKS
  // =========================================================================
  function createSalonArtworks() {
    const artworks = [];

    function drawWash(ctx, w, h, seed, tintA, tintB) {
      const rand = mulberry32(seed);
      for (let i = 0; i < 65; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 40 + rand() * 140;
        const g = ctx.createRadialGradient(x, y, 4, x, y, r);
        g.addColorStop(0, i % 2 === 0 ? tintA : tintB);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }

    // --- ARTWORK 1: Pteridium aquilinum Prussian-Blue Cyanotype Plate ---
    {
      const c = makeCanvas(512, 640);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#123863";
      ctx.fillRect(0, 0, 512, 640);
      drawWash(ctx, 512, 640, 701, "rgba(28,82,138,0.34)", "rgba(9,28,52,0.35)");

      ctx.strokeStyle = "rgba(238,242,244,0.65)";
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, 464, 592);
      ctx.strokeStyle = "rgba(238,242,244,0.28)";
      ctx.lineWidth = 1;
      ctx.strokeRect(32, 32, 448, 576);

      const drawCyanotypeOverlay = () => {
        ctx.fillStyle = "#EEF2F4";
        ctx.font = "italic 18px Georgia, serif";
        ctx.textAlign = "left";
        ctx.fillText("Fig. I.", 48, 62);
        ctx.textAlign = "right";
        ctx.font = "14px Georgia, serif";
        ctx.fillText("ST BRIAVELS · 51°44'N", 464, 62);

        ctx.fillStyle = "rgba(238,242,244,0.92)";
        ctx.fillRect(106, 534, 300, 56);
        ctx.fillStyle = "#143D6B";
        ctx.textAlign = "center";
        ctx.font = "italic bold 20px Georgia, serif";
        ctx.fillText("Pteridium aquilinum", 256, 560);
        ctx.font = "600 11px system-ui, sans-serif";
        ctx.fillText("CYANOTYPE SUNPRINT · WYE VALLEY HERBARIUM", 256, 579);
      };

      const drawBotanicalFrond = () => {
        ctx.save();
        ctx.translate(256, 505);
        ctx.strokeStyle = "#EDF3F6";
        ctx.fillStyle = "rgba(238,244,248,0.92)";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.quadraticCurveTo(-8, -190, 4, -405);
        ctx.stroke();

        const pairs = 11;
        for (let i = 0; i < pairs; i++) {
          const t = i / (pairs - 1);
          const y = -45 - t * 335;
          const span = (1 - t * 0.78) * 145;
          [-1, 1].forEach((side) => {
            ctx.save();
            ctx.translate(0, y);
            ctx.rotate(side * (0.28 + t * 0.2));
            ctx.lineWidth = 2.6 - t * 1.4;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(side * span * 0.5, -14, side * span, -6);
            ctx.stroke();
            const leaflets = Math.max(4, Math.floor((1 - t * 0.65) * 12));
            for (let j = 1; j <= leaflets; j++) {
              const lt = j / leaflets;
              const lx = side * span * lt;
              const ly = -6 * lt - Math.sin(lt * Math.PI) * 7;
              const lw = (1 - lt * 0.55) * (15 - t * 7);
              ctx.beginPath();
              ctx.ellipse(lx, ly - lw * 0.6, lw * 0.36, lw, side * 0.25, 0, Math.PI * 2);
              ctx.ellipse(lx, ly + lw * 0.55, lw * 0.34, lw * 0.9, -side * 0.25, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          });
        }
        ctx.restore();
      };
      drawBotanicalFrond();
      drawCyanotypeOverlay();

      const tex = toTex(c, 1, 1);

      const artObj = {
        id: "art-cyanotype",
        title: "Pteridium aquilinum — Prussian Cyanotype Plate",
        kicker: "Plate I · Botanical Sunprint",
        medium: "Ferric ammonium citrate cyanotype on 300gsm cotton rag",
        dimensions: "135 × 168 cm (walnut gallery frame)",
        year: "2026 · St Briavels Herbarium",
        description:
          "Inspired by Anna Atkins' 1843 Photographs of British Algae and Bradbury's nature prints. Real Wye Valley bracken pressed onto Prussian-blue sensitised paper — establishing the visual anchor for the entire Crozier robot design language.",
        texture: tex,
        canvas: c,
        getDataUrl: () => c.toDataURL("image/png"),
      };

      const hasExternalArt0 = Boolean(
        window.CROZIER_ASSET_MANIFEST &&
          Array.isArray(window.CROZIER_ASSET_MANIFEST.art) &&
          window.CROZIER_ASSET_MANIFEST.art[4] &&
          window.CROZIER_ASSET_MANIFEST.art[4].url
      );
      if (!hasExternalArt0 && window.CROZIER_BRAND_SVGS && window.CROZIER_BRAND_SVGS.frond) {
        const img = new Image();
        img.onload = () => {
          ctx.fillStyle = "#123863";
          ctx.fillRect(0, 0, 512, 640);
          drawWash(ctx, 512, 640, 701, "rgba(28,82,138,0.34)", "rgba(9,28,52,0.35)");
          ctx.strokeStyle = "rgba(238,242,244,0.65)";
          ctx.lineWidth = 2;
          ctx.strokeRect(24, 24, 464, 592);
          ctx.strokeStyle = "rgba(238,242,244,0.28)";
          ctx.lineWidth = 1;
          ctx.strokeRect(32, 32, 448, 576);

          const tmp = makeCanvas(400, 440);
          const tctx = tmp.getContext("2d");
          const scale = Math.min(360 / img.width, 415 / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          tctx.drawImage(img, (400 - dw) / 2, (440 - dh) / 2, dw, dh);
          tctx.globalCompositeOperation = "source-in";
          tctx.fillStyle = "#EEF2F4";
          tctx.fillRect(0, 0, 400, 440);
          ctx.drawImage(tmp, 56, 76);

          drawCyanotypeOverlay();
          tex.needsUpdate = true;
        };
        img.src = window.CROZIER_BRAND_SVGS.frond;
      }

      artworks.push(artObj);
    }

    // --- ARTWORK 2: Crozier Cut-Head v2.3 Technical Engineering Blueprint ---
    {
      const c = makeCanvas(512, 640);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#10355E";
      ctx.fillRect(0, 0, 512, 640);

      ctx.strokeStyle = "rgba(238,242,244,0.11)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= 512; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 640);
        ctx.stroke();
      }
      for (let y = 0; y <= 640; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }

      ctx.strokeStyle = "#EEF2F4";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(22, 22, 468, 596);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(22, 520, 468, 98);
      ctx.beginPath();
      ctx.moveTo(295, 520);
      ctx.lineTo(295, 618);
      ctx.stroke();

      ctx.save();
      ctx.translate(256, 285);
      ctx.strokeStyle = "#EEF2F4";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-145, -45, 92, 90);
      ctx.strokeRect(-53, -60, 118, 120);
      ctx.beginPath();
      ctx.arc(6, 0, 36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(6, 0, 50, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(65, 22);
      ctx.lineTo(175, 22);
      ctx.lineTo(158, 56);
      ctx.lineTo(65, 52);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = "rgba(232,116,42,0.28)";
      ctx.strokeStyle = "#F5A362";
      ctx.beginPath();
      ctx.moveTo(65, -18);
      ctx.lineTo(180, -68);
      ctx.lineTo(166, -12);
      ctx.lineTo(65, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#EEF2F4";
      ctx.beginPath();
      ctx.arc(76, 6, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(238,242,244,0.75)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-145, -108);
      ctx.lineTo(180, -108);
      ctx.moveTo(-145, -118);
      ctx.lineTo(-145, -52);
      ctx.moveTo(180, -118);
      ctx.lineTo(180, -76);
      ctx.stroke();
      ctx.fillStyle = "#EEF2F4";
      ctx.font = "600 14px monospace";
      ctx.textAlign = "center";
      ctx.fillText("325.0 mm OVERALL REACH", 18, -118);

      ctx.textAlign = "left";
      ctx.font = "13px monospace";
      ctx.fillText("A · SAFETY ORANGE JAW (#E8742A)", -180, 128);
      ctx.fillText("B · HARDENED SK5 BYPASS BLADE", -180, 152);
      ctx.fillText("C · STALL TORQUE: 42 N·m @ 24V", -180, 176);
      ctx.fillText("D · MAX STIPE DIA: 18 mm GREEN", -180, 200);
      ctx.restore();

      ctx.fillStyle = "#EEF2F4";
      ctx.font = "italic 16px Georgia, serif";
      ctx.textAlign = "left";
      ctx.fillText("Fig. II · Mechanical Assembly", 40, 56);
      ctx.font = "bold 20px Georgia, serif";
      ctx.fillText("CROZIER CUT-HEAD v2.3", 40, 558);
      ctx.font = "13px monospace";
      ctx.fillText("DWG NO. CRZ-CH-230 · REV F.2.1", 40, 584);
      ctx.fillText("SCALE 1:2 · ALL DIMS MM", 40, 604);
      ctx.fillText("TOL: ±0.15", 312, 556);
      ctx.fillText("MASS: 640g", 312, 580);
      ctx.fillText("ST BRIAVELS", 312, 604);

      const tex = toTex(c, 1, 1);
      artworks.push({
        id: "art-blueprint",
        title: "Crozier Cut-Head v2.3 — Engineering Blueprint",
        kicker: "Plate II · Mechanical Schematic",
        medium: "White technical diazo print on Prussian drafting linen",
        dimensions: "120 × 150 cm (dark oak frame)",
        year: "2026 · Rev F.2.1",
        description:
          "Sectional assembly drawing of the anvil-and-bypass bracken cutter head. Painted safety orange (#E8742A) so an open jaw stays unmistakable beneath dense green frond canopy.",
        texture: tex,
        canvas: c,
        getDataUrl: () => c.toDataURL("image/png"),
      });
    }

    // --- ARTWORK 3: Bristol Clifton & Avon Gorge 3-Colour Risograph Poster ---
    {
      const c = makeCanvas(512, 640);
      const ctx = c.getContext("2d");
      const rand = mulberry32(703);
      ctx.fillStyle = "#F4EFE2";
      ctx.fillRect(0, 0, 512, 640);

      ctx.fillStyle = "rgba(217,174,53,0.88)";
      ctx.beginPath();
      ctx.arc(325, 225, 112, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(201,100,66,0.9)";
      ctx.beginPath();
      ctx.moveTo(32, 510);
      ctx.lineTo(32, 300);
      ctx.lineTo(155, 325);
      ctx.lineTo(222, 475);
      ctx.lineTo(32, 510);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(480, 510);
      ctx.lineTo(480, 285);
      ctx.lineTo(356, 315);
      ctx.lineTo(288, 478);
      ctx.lineTo(480, 510);
      ctx.fill();

      ctx.fillStyle = "rgba(20,61,107,0.92)";
      ctx.fillRect(32, 465, 448, 48);

      ctx.fillRect(138, 222, 28, 128);
      ctx.fillRect(346, 214, 28, 132);
      ctx.fillStyle = "#F4EFE2";
      ctx.fillRect(147, 250, 10, 44);
      ctx.fillRect(355, 242, 10, 44);

      ctx.strokeStyle = "#143D6B";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(32, 318);
      ctx.lineTo(480, 312);
      ctx.stroke();

      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(40, 290);
      ctx.quadraticCurveTo(95, 260, 152, 226);
      ctx.quadraticCurveTo(256, 310, 360, 218);
      ctx.quadraticCurveTo(420, 258, 474, 285);
      ctx.stroke();

      ctx.lineWidth = 1.6;
      for (let hx = 166; hx < 346; hx += 16) {
        const t = (hx - 152) / (360 - 152);
        const cy = 222 + Math.sin(t * Math.PI) * 58;
        ctx.beginPath();
        ctx.moveTo(hx, cy);
        ctx.lineTo(hx, 315);
        ctx.stroke();
      }

      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = rand() > 0.5 ? "rgba(244,239,226,0.16)" : "rgba(20,61,107,0.08)";
        ctx.fillRect(32 + rand() * 448, 32 + rand() * 485, 2.5, 2.5);
      }

      ctx.fillStyle = "#143D6B";
      ctx.font = "bold 46px Georgia, serif";
      ctx.textAlign = "left";
      ctx.fillText("BRISTOL", 36, 94);
      ctx.fillStyle = "#C96442";
      ctx.font = "italic bold 32px Georgia, serif";
      ctx.fillText("Clifton & Avon Gorge", 36, 134);

      ctx.fillStyle = "#153450";
      ctx.font = "700 13px system-ui, sans-serif";
      ctx.fillText("3-DRUM RISOGRAPH · PRUSSIAN / CLAY / OCHRE", 36, 558);
      ctx.fillStyle = "#56627A";
      ctx.font = "13px monospace";
      ctx.fillText("EDITION 14 / 50 · BRISTOL PRINT ROOM 2026", 36, 584);

      const tex = toTex(c, 1, 1);
      artworks.push({
        id: "art-bristol-riso",
        title: "Bristol Clifton & Avon Gorge — 3-Colour Risograph",
        kicker: "Plate III · Bristol Print Room",
        medium: "Soy-ink 3-drum Risograph (Prussian, Crozier Clay, Ochre)",
        dimensions: "130 × 162 cm (walnut frame)",
        year: "2026 · Edition 14/50",
        description:
          "Warm Bristol studio exhibition poster celebrating the city where Crozier's control software and electronics are prototyped, printed with deliberate 1.5 px colour-drum offset.",
        texture: tex,
        canvas: c,
        getDataUrl: () => c.toDataURL("image/png"),
      });
    }

    // --- ARTWORK 4: St Briavels Field 5 Topographic Contours Risograph Map ---
    {
      const c = makeCanvas(512, 640);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#EFEBE0";
      ctx.fillRect(0, 0, 512, 640);
      drawWash(ctx, 512, 640, 704, "rgba(74,107,34,0.12)", "rgba(217,174,53,0.10)");

      ctx.strokeStyle = "rgba(20,61,107,0.34)";
      for (let i = 0; i < 15; i++) {
        ctx.lineWidth = i % 3 === 0 ? 2 : 1;
        ctx.beginPath();
        const cx = 190 + i * 7;
        const cy = 285 - i * 4;
        ctx.ellipse(cx, cy, 45 + i * 24, 34 + i * 20, -0.28, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = "rgba(74,107,34,0.15)";
      ctx.strokeStyle = "#143D6B";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(96, 178);
      ctx.lineTo(392, 146);
      ctx.lineTo(426, 370);
      ctx.lineTo(288, 466);
      ctx.lineTo(84, 398);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "#1D5C8F";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(126, 368);
      ctx.bezierCurveTo(180, 320, 240, 340, 290, 275);
      ctx.bezierCurveTo(332, 224, 245, 200, 348, 198);
      ctx.stroke();

      const dots = [
        [146, 354, "#4A6B22"], [174, 336, "#4A6B22"], [208, 326, "#4A6B22"],
        [242, 314, "#4A6B22"], [268, 292, "#7A2C18"], [294, 266, "#4A6B22"],
        [308, 238, "#D9AE35"], [295, 214, "#4A6B22"], [322, 202, "#4A6B22"],
      ];
      dots.forEach(([dx, dy, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(dx, dy, 6.5, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.save();
      ctx.translate(350, 198);
      ctx.rotate(-0.15);
      ctx.fillStyle = "#E8742A";
      ctx.strokeStyle = "#143D6B";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(-12, -11);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-12, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = "#143D6B";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(416, 102, 24, 0, Math.PI * 2);
      ctx.moveTo(416, 68);
      ctx.lineTo(416, 136);
      ctx.moveTo(388, 102);
      ctx.lineTo(444, 102);
      ctx.stroke();
      ctx.fillStyle = "#143D6B";
      ctx.font = "bold 14px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("N", 416, 63);

      ctx.strokeStyle = "#153450";
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, 464, 592);
      ctx.textAlign = "left";
      ctx.fillStyle = "#153450";
      ctx.font = "italic bold 26px Georgia, serif";
      ctx.fillText("St Briavels · Field 5", 42, 540);
      ctx.font = "600 12px monospace";
      ctx.fillStyle = "#56627A";
      ctx.fillText("CONTOURS 2.0m · 14°–22° SLOPE · FiPL PARCEL", 42, 566);
      ctx.fillText("GREEN: CUT · AMBER: SKIP · CLAY: REVISIT", 42, 588);

      const tex = toTex(c, 1, 1);
      artworks.push({
        id: "art-field5-map",
        title: "St Briavels Field 5 — Topographic Contours Map",
        kicker: "Plate IV · Field Cartography",
        medium: "Two-tone risograph contour print on archival map stock",
        dimensions: "120 × 150 cm (dark oak frame)",
        year: "2026 · Wye Valley Trial Site",
        description:
          "Topographic survey of Field 5 above the Wye Valley, mapping 2-metre elevation contours, autonomous mowing swaths, and Palette B stem-cutting verification dots.",
        texture: tex,
        canvas: c,
        getDataUrl: () => c.toDataURL("image/png"),
      });
    }

    // --- ARTWORK 5: SO-101 6-DOF Arm Kinematic Envelope Patent Drawing ---
    {
      const c = makeCanvas(512, 640);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#F7F2E4";
      ctx.fillRect(0, 0, 512, 640);
      drawWash(ctx, 512, 640, 705, "rgba(214,198,168,0.18)", "rgba(255,253,245,0.2)");

      ctx.strokeStyle = "#1E2D3D";
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, 464, 592);

      ctx.fillStyle = "#153450";
      ctx.textAlign = "center";
      ctx.font = "italic 17px Georgia, serif";
      ctx.fillText("PATENT MONOGRAPH · SHEET 1 OF 3", 256, 56);
      ctx.font = "bold 22px Georgia, serif";
      ctx.fillText("SO-101 6-DOF KINEMATIC ENVELOPE", 256, 86);

      ctx.save();
      ctx.translate(168, 428);
      ctx.strokeStyle = "rgba(20,61,107,0.45)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 265, -Math.PI * 0.62, 0.16);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 175, -Math.PI * 0.58, 0.18);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "#153450";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-115, 22);
      ctx.lineTo(295, 22);
      ctx.stroke();

      const pts = [
        [0, 0],
        [45, -130],
        [172, -196],
        [226, -124],
        [258, -96],
      ];
      ctx.lineCap = "round";
      ctx.lineWidth = 16;
      ctx.strokeStyle = "#153450";
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      ctx.lineWidth = 10;
      ctx.strokeStyle = "#F7F2E4";
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      ctx.fillStyle = "#153450";
      ctx.fillRect(-38, 0, 76, 22);

      const jLabels = ["J1/J2", "J3", "J4", "J5", "J6 CUT"];
      pts.forEach(([px, py], i) => {
        ctx.fillStyle = i === 4 ? "#C96442" : "#153450";
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#F7F2E4";
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#153450";
        ctx.font = "bold 13px monospace";
        ctx.textAlign = "left";
        ctx.fillText(jLabels[i], px + 14, py - 10);
      });
      ctx.restore();

      ctx.fillStyle = "#153450";
      ctx.textAlign = "left";
      ctx.font = "13px monospace";
      ctx.fillText("FIG. 1 — SAGITTAL REACH ENVELOPE (R_MAX = 412 mm)", 44, 526);
      ctx.fillText("FIG. 2 — STS3215 SERIAL BUS SERVOS · 12V RAIL", 44, 550);
      ctx.fillText("FIG. 3 — LE-ROBOT / ACT POLICY COMPATIBLE", 44, 574);

      const tex = toTex(c, 1, 1);
      artworks.push({
        id: "art-so101-patent",
        title: "SO-101 6-DOF Arm Kinematic Envelope — Patent Plate",
        kicker: "Plate V · Kinematics Archive",
        medium: "Archival Indian ink line drawing on cream rag paper",
        dimensions: "130 × 162 cm (walnut frame)",
        year: "2026 · Bench Prototype Spec",
        description:
          "Classical Victorian patent-style elevation plotting the sagittal reach envelope of Crozier's 6-DOF manipulator arm from base turret (J1) to wrist cutter mount (J6).",
        texture: tex,
        canvas: c,
        getDataUrl: () => c.toDataURL("image/png"),
      });
    }

    // --- ARTWORK 6: Wye Valley Autumn Bracken Study Linocut ---
    {
      const c = makeCanvas(512, 640);
      const ctx = c.getContext("2d");
      const rand = mulberry32(706);
      ctx.fillStyle = "#F3ECE0";
      ctx.fillRect(0, 0, 512, 640);

      ctx.fillStyle = "#1E2B24";
      ctx.fillRect(42, 46, 428, 456);

      ctx.fillStyle = "#D49B3E";
      ctx.beginPath();
      ctx.arc(348, 152, 62, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#4A6B22";
      ctx.beginPath();
      ctx.moveTo(42, 502);
      ctx.quadraticCurveTo(220, 385, 470, 442);
      ctx.lineTo(470, 502);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#F3ECE0";
      ctx.lineWidth = 18;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(185, 495);
      ctx.bezierCurveTo(170, 320, 145, 195, 222, 158);
      ctx.bezierCurveTo(276, 134, 304, 186, 266, 228);
      ctx.bezierCurveTo(240, 256, 205, 232, 226, 204);
      ctx.stroke();

      ctx.strokeStyle = "#C96442";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(188, 495);
      ctx.bezierCurveTo(175, 322, 154, 202, 222, 166);
      ctx.bezierCurveTo(268, 145, 294, 188, 263, 222);
      ctx.stroke();

      ctx.strokeStyle = "#F3ECE0";
      ctx.lineWidth = 6;
      for (let i = 0; i < 6; i++) {
        const y = 275 + i * 34;
        ctx.beginPath();
        ctx.moveTo(182, y);
        ctx.quadraticCurveTo(118, y - 18, 76, y + 6);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(188, y + 8);
        ctx.quadraticCurveTo(278, y - 16, 365 - i * 16, y + 18);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(243,236,224,0.34)";
      ctx.lineWidth = 2;
      for (let g = 0; g < 90; g++) {
        const gx = 52 + rand() * 408;
        const gy = 56 + rand() * 432;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 10 + rand() * 14, gy - 4 + rand() * 8);
        ctx.stroke();
      }

      ctx.fillStyle = "#153450";
      ctx.textAlign = "left";
      ctx.font = "italic bold 24px Georgia, serif";
      ctx.fillText("Autumn Bracken Study", 44, 550);
      ctx.fillStyle = "#56627A";
      ctx.font = "13px monospace";
      ctx.fillText("REDUCTION LINOCUT · WYE VALLEY · 7/25", 44, 578);

      const tex = toTex(c, 1, 1);
      artworks.push({
        id: "art-linocut",
        title: "Wye Valley Autumn Bracken Study — Botanical Linocut",
        kicker: "Plate VI · Woodblock & Lino",
        medium: "3-block reduction linocut on deckle-edge cream paper",
        dimensions: "120 × 150 cm (dark oak frame)",
        year: "2026 · Edition 7/25",
        description:
          "Bold botanical linocut capturing the coiled crozier fiddlehead emerging against autumn bracken litter — the natural motif behind Crozier's name.",
        texture: tex,
        canvas: c,
        getDataUrl: () => c.toDataURL("image/png"),
      });
    }

    // --- ARTWORKS 7 & 8: East North Gallery Pier Balanced Cyanotype Plates ---
    [
      {
        id: "art-fiddlehead-study",
        title: "Crozier · Filicifraga — Fiddlehead & Rhizome Study",
        kicker: "Fig. III · Botanical Monograph",
        medium: "Sepia-ochre photogravure & botanical ink on Prussian cyanotype rag",
        dimensions: "100 × 130 cm (light oak gallery frame)",
        year: "2026 · Wye Valley Botanical Archive",
        description:
          "Twin unfurling bracken croziers rising from a finely engraved subterranean creeping rhizome on hand-coated Prussian cyanotype rag.",
        url: "./assets/art/plate_03_crozier_fiddlehead_study.jpg",
      },
      {
        id: "art-chassis-elevation",
        title: "Crozier No. 1 — Plywood Drive-Mule Elevation & Plan",
        kicker: "Fig. IV · Field Elevation",
        medium: "White, ochre & safety-orange orthographic cyanotype rendered from real CAD GLB",
        dimensions: "92 × 118 cm (brushed brass gallery frame)",
        year: "2026 · Wye Valley · Scale 1:10",
        description:
          "Direct CAD orthographic side elevation and top plan of the audited 522 × 400 mm chopped plywood deck, truss-haunched gantry cheeks, twin Ø165 mm hub wheels, rear skis with HDPE shoes, fixed rear E-stop & S1 pods, and inverted SO-101 arm with Cutter v2.3.",
        url: "./assets/art/plate_04_crozier_chassis_elevation.jpg?v=cad2",
      },
    ].forEach((spec) => {
      const c = makeCanvas(64, 80);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#142B44";
      ctx.fillRect(0, 0, 64, 80);
      ctx.strokeStyle = "rgba(243,239,230,0.5)";
      ctx.lineWidth = 1;
      ctx.strokeRect(4, 4, 56, 72);
      const tex = toTex(c, 1, 1);
      artworks.push({
        id: spec.id,
        title: spec.title,
        kicker: spec.kicker,
        medium: spec.medium,
        dimensions: spec.dimensions,
        year: spec.year,
        description: spec.description,
        imageUrl: spec.url,
        texture: tex,
        canvas: c,
        getDataUrl: () => spec.url,
      });
    });

    // Upgrade gallery salon slots [2, 3, 4, 5, 0, 1, 6, 7] with bespoke external artworks
    // (Middle West salon = manifest[0..3], West North cyanotypes = manifest[4..5], East North pair = manifest[6..7])
    const manifestArt =
      window.CROZIER_ASSET_MANIFEST && Array.isArray(window.CROZIER_ASSET_MANIFEST.art)
        ? window.CROZIER_ASSET_MANIFEST.art
        : [];
    const slotOrder = [2, 3, 4, 5, 0, 1, 6, 7];
    manifestArt.forEach((ma, idx) => {
      const targetIdx = idx < slotOrder.length ? slotOrder[idx] : -1;
      if (!ma || !ma.url || targetIdx < 0 || !artworks[targetIdx]) return;
      const target = artworks[targetIdx];
      if (ma.id) target.id = ma.id;
      if (ma.title) target.title = ma.title;
      if (ma.kicker) target.kicker = ma.kicker;
      if (ma.medium) target.medium = ma.medium;
      if (ma.dimensions) target.dimensions = ma.dimensions;
      if (ma.year) target.year = ma.year;
      if (ma.subtitle) target.description = ma.subtitle;
      target.imageUrl = ma.url;
      target.getDataUrl = () => ma.url;
      if (target.texture) {
        target.texture.anisotropy = _maxAniso;
        upgradeTextureFromUrl(target.texture, ma.url);
      }
    });

    return artworks;
  }

  // =========================================================================
  // 4 PROCEDURAL 512x512 VINYL LP COVERS + VINYL DISC GROOVE TEXTURE
  // =========================================================================
  function createAlbumCovers() {
    const covers = [];
    const defs = [
      { bg: "#143D6B", fg: "#EEF2F4", acc: "#C96442", title: "WYE VALLEY", sub: "MORNING SESSIONS", style: "arcs" },
      { bg: "#C96442", fg: "#FAF8F1", acc: "#D9AE35", title: "CLIFTON", sub: "BRISTOL NOCTURNES", style: "bars" },
      { bg: "#EFECE4", fg: "#143D6B", acc: "#4A6B22", title: "PTERIDIUM", sub: "TAPE LOOPS VOL. II", style: "rings" },
      { bg: "#241E1A", fg: "#F5EFE6", acc: "#E89A3C", title: "FOUNDRY", sub: "LATE SHIFT VINYL", style: "grid" },
    ];

    defs.forEach((d, idx) => {
      const c = makeCanvas(512, 512);
      const ctx = c.getContext("2d");
      ctx.fillStyle = d.bg;
      ctx.fillRect(0, 0, 512, 512);

      if (d.style === "arcs") {
        ctx.strokeStyle = "rgba(238,242,244,0.22)";
        ctx.lineWidth = 8;
        for (let r = 60; r <= 360; r += 44) {
          ctx.beginPath();
          ctx.arc(256, 390, r, Math.PI, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = d.acc;
        ctx.beginPath();
        ctx.arc(256, 360, 66, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.style === "bars") {
        ctx.fillStyle = d.acc;
        ctx.fillRect(46, 220, 420, 140);
        ctx.fillStyle = "#143D6B";
        ctx.fillRect(46, 310, 420, 152);
        ctx.fillStyle = d.fg;
        ctx.beginPath();
        ctx.arc(365, 250, 52, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.style === "rings") {
        ctx.strokeStyle = d.acc;
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(256, 295, 130, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = d.fg;
        ctx.beginPath();
        ctx.arc(256, 295, 72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(232,154,60,0.45)";
        ctx.lineWidth = 3;
        for (let k = 48; k < 470; k += 42) {
          ctx.beginPath();
          ctx.moveTo(k, 175);
          ctx.lineTo(k, 468);
          ctx.stroke();
        }
        ctx.fillStyle = d.acc;
        ctx.fillRect(48, 340, 240, 82);
      }

      ctx.fillStyle = d.fg;
      ctx.textAlign = "left";
      ctx.font = "bold 46px Georgia, serif";
      ctx.fillText(d.title, 44, 96);
      ctx.font = "700 18px system-ui, sans-serif";
      ctx.fillText(d.sub, 44, 132);
      ctx.font = "600 14px monospace";
      ctx.fillText(`STEREO 33⅓ RPM · CRZ-LP-0${idx + 1}`, 44, 478);

      covers.push({
        texture: toTex(c, 1, 1),
        dataUrl: c.toDataURL("image/png"),
      });
    });
    // Upgrade Cover 0 with bespoke mid-century vinyl sleeve artwork when available
    const vinylUrl = window.CROZIER_ASSET_MANIFEST && window.CROZIER_ASSET_MANIFEST.vinylSleeve;
    if (vinylUrl && covers[0] && covers[0].texture) {
      covers[0].texture.anisotropy = _maxAniso;
      covers[0].dataUrl = vinylUrl;
      covers[0].imageUrl = vinylUrl;
      upgradeTextureFromUrl(covers[0].texture, vinylUrl);
    }

    return covers;
  }

  function createVinylDiscTexture(labelColor = "#143D6B", accent = "#C96442", centerImg = null) {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#111316";
    ctx.fillRect(0, 0, 512, 512);

    for (let r = 92; r < 248; r += 3) {
      ctx.strokeStyle = r % 9 === 0 ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.03)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(256, 256, 84, 0, Math.PI * 2);
    ctx.closePath();
    if (centerImg) {
      ctx.clip();
      const iw = centerImg.naturalWidth || centerImg.width || 1;
      const ih = centerImg.naturalHeight || centerImg.height || 1;
      const side = Math.min(iw, ih);
      const sx = (iw - side) / 2;
      const sy = (ih - side) / 2;
      ctx.drawImage(centerImg, sx, sy, side, side, 256 - 84, 256 - 84, 168, 168);
      ctx.restore();
      ctx.strokeStyle = "rgba(245, 243, 238, 0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(256, 256, 83, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = labelColor;
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(256, 256, 62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#FAF8F1";
      ctx.font = "bold 16px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("CROZIER", 256, 224);
      ctx.font = "11px monospace";
      ctx.fillText("33⅓ RPM", 256, 298);
    }
    ctx.fillStyle = "#0A0A0A";
    ctx.beginPath();
    ctx.arc(256, 256, 9, 0, Math.PI * 2);
    ctx.fill();

    return toTex(c, 1, 1);
  }

  function createLiveAlbumCoverTexture(artUrl, onReady, onError) {
    if (
      !artUrl ||
      typeof artUrl !== "string" ||
      !(
        artUrl.startsWith("data:image/") ||
        artUrl.startsWith("/media/") ||
        artUrl.startsWith("./") ||
        artUrl.startsWith("http://") ||
        artUrl.startsWith("https://")
      )
    ) {
      return;
    }
    const img = new Image();
    if (artUrl.startsWith("http://") || artUrl.startsWith("https://")) {
      img.crossOrigin = "anonymous";
    }
    img.decoding = "async";
    img.onload = () => {
      try {
        const c = makeCanvas(512, 512);
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#14181F";
        ctx.fillRect(0, 0, 512, 512);
        const iw = img.naturalWidth || img.width || 1;
        const ih = img.naturalHeight || img.height || 1;
        const side = Math.min(iw, ih);
        const sx = (iw - side) / 2;
        const sy = (ih - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 512, 512);
        const spineGrad = ctx.createLinearGradient(0, 0, 26, 0);
        spineGrad.addColorStop(0, "rgba(0,0,0,0.32)");
        spineGrad.addColorStop(0.5, "rgba(255,255,255,0.12)");
        spineGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = spineGrad;
        ctx.fillRect(0, 0, 26, 512);
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, 508, 508);

        const sleeveTex = toTex(c, 1, 1);
        const vinylTex = createVinylDiscTexture("#143D6B", "#C96442", img);
        if (typeof onReady === "function") onReady(sleeveTex, vinylTex);
      } catch (err) {
        if (typeof onError === "function") onError(err);
      }
    };
    img.onerror = (err) => {
      if (typeof onError === "function") onError(err);
    };
    img.src = artUrl;
  }

  function createWarmGlowPoolTexture() {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 124);
    g.addColorStop(0.0, "rgba(255, 240, 200, 1.0)");
    g.addColorStop(0.24, "rgba(255, 214, 146, 0.72)");
    g.addColorStop(0.55, "rgba(246, 178, 92, 0.24)");
    g.addColorStop(0.82, "rgba(235, 150, 68, 0.05)");
    g.addColorStop(1.0, "rgba(235, 150, 68, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return toTex(c, 1, 1, true);
  }

  function loadAlphaTexture(url, isColor = true) {
    const tex = new THREE.CanvasTexture(makeNeutralCanvas(isColor ? "#6a8238" : "#8080ff"));
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = _maxAniso;
    tex.needsUpdate = true;
    upgradeTextureFromUrl(tex, url);
    return tex;
  }

  window.CrozierTextures = {
    setMaxAnisotropy,
    createWarmGlowPoolTexture,
    loadPBRSet,
    loadAlphaTexture,
    loadHDRIEnvironment,
    loadImageCached,
    makeNormalFromHeight,
    createCotswoldStonePBR,
    createCotswoldStoneTexture,
    createFlagstonePBR,
    createLimePlasterPBR,
    createLimePlasterTexture,
    createSeamlessSnugPlasterPBR,
    createOakFloorPBR,
    createOakFloorTexture,
    createSmokedOakPBR,
    createBlackenedSteelPBR,
    createWoolRugPBR,
    createSlateFloorPBR,
    createWoodPBR,
    createWoodTexture,
    createBrushedBrassPBR,
    createFlutedGlassPBR,
    createFlutedGlassTexture,
    createSunbeamTexture,
    createDustMoteTexture,
    createFernFrondTexture,
    createMeadowGroundTexture,
    createWovenRugTexture,
    createContactShadowTexture,
    createBroadsheetTexture,
    createBrassPlaqueTexture,
    createStatusPillTexture,
    createMonitorTexture,
    createSalonArtworks,
    createAlbumCovers,
    createVinylDiscTexture,
    createLiveAlbumCoverTexture,
  };
})();

