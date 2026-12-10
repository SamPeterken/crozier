// Crozier · Cotswold Barn HQ — Living Wye Valley Atmosphere, 4 Weather/Time Moods & Outdoor Wildlife
// Self-contained Three.js r160 module. Zero extra PointLights, zero shadow-map stalls, ~6-9 draw calls total.
(function () {
  const MOODS = Object.freeze([
    Object.freeze({
      id: "morning",
      label: "Wye Golden Morning",
      shortLabel: "Morning",
      icon: "\u2600",
      desc: "Warm raking Cotswold dawn light & butterflies",
    }),
    Object.freeze({
      id: "mist",
      label: "Wye Valley Mist",
      shortLabel: "Mist",
      icon: "\ud83c\udf2b",
      desc: "Silvery river mist drifting across the meadow",
    }),
    Object.freeze({
      id: "dusk",
      label: "Amber Dusk",
      shortLabel: "Dusk",
      icon: "\ud83c\udf06",
      desc: "Twilight ridge glow, warm hearth & garden lanterns",
    }),
    Object.freeze({
      id: "rain",
      label: "Soft Cotswold Rain",
      shortLabel: "Rain",
      icon: "\ud83c\udf27",
      desc: "Gentle rain outside & ripples on Conservatory glass",
    }),
  ]);

  const MOOD_IDS = MOODS.map((m) => m.id);
  const MOOD_MAP = Object.create(null);
  MOODS.forEach((m) => {
    MOOD_MAP[m.id] = m;
  });

  // Module-level listener registry so main.js & soundscape.js can subscribe before or after attach()
  const globalListeners = new Set();
  let activeInstance = null;

  function emitMoodChange(payload) {
    globalListeners.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.warn("[CrozierAtmosphere] onChange listener error:", err);
      }
    });
    try {
      window.dispatchEvent(new CustomEvent("crozier:atmosphere-mood", { detail: payload }));
    } catch (_) {}
  }

  function onChange(fn) {
    if (typeof fn !== "function") return () => {};
    globalListeners.add(fn);
    return () => {
      globalListeners.delete(fn);
    };
  }

  function offChange(fn) {
    globalListeners.delete(fn);
  }

  // Deterministic PRNG for repeatable wildlife & particle placement
  function makeRng(seedInit) {
    let s = seedInit >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Strict outdoor exclusion box for Rooms 1-6 (Main Barn, Foundry Studio, Library, Snug, Conservatory, Fab Bay)
  // Includes >= 0.70m exterior eave safety buffer so rain streaks & outdoor particles NEVER clip indoors!
  function isIndoorFootprint(x, z) {
    if (x >= -13.25 && x <= 12.15 && z >= -10.45 && z <= 10.35) return true;
    if (x >= 3.8 && x <= 19.45 && z >= -10.45 && z <= 4.35) return true;
    return false;
  }

  // Minimal self-contained geometry merger (handles indexed & non-indexed BufferGeometries)
  function mergeNonIndexed(geos) {
    const posList = [];
    const normList = [];
    const uvList = [];
    let totalVerts = 0;

    for (let i = 0; i < geos.length; i++) {
      const g = geos[i].index ? geos[i].toNonIndexed() : geos[i];
      if (!g.attributes.normal) g.computeVertexNormals();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const uv = g.attributes.uv;
      totalVerts += pos.count;
      posList.push(pos);
      normList.push(norm);
      uvList.push(uv || null);
    }

    const outPos = new Float32Array(totalVerts * 3);
    const outNorm = new Float32Array(totalVerts * 3);
    const outUv = new Float32Array(totalVerts * 2);
    let offset = 0;

    for (let i = 0; i < posList.length; i++) {
      const pos = posList[i];
      const norm = normList[i];
      const uv = uvList[i];
      const cnt = pos.count;
      for (let v = 0; v < cnt; v++) {
        const i3 = (offset + v) * 3;
        const i2 = (offset + v) * 2;
        outPos[i3] = pos.getX(v);
        outPos[i3 + 1] = pos.getY(v);
        outPos[i3 + 2] = pos.getZ(v);
        outNorm[i3] = norm.getX(v);
        outNorm[i3 + 1] = norm.getY(v);
        outNorm[i3 + 2] = norm.getZ(v);
        if (uv) {
          outUv[i2] = uv.getX(v);
          outUv[i2 + 1] = uv.getY(v);
        }
      }
      offset += cnt;
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(outNorm, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(outUv, 2));
    return merged;
  }

  function makeTransformedGeo(geo, tx, ty, tz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.clone();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    m.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m);
    return g;
  }

  // Fallback Wye Valley meadow terrain height matching barn.js
  function fallbackGroundY(wx, wz) {
    const northDist = Math.max(0, -10.8 - wz);
    const eastLimit = wz >= -10.8 && wz <= 4.8 ? 19.8 : 14.8;
    const eastDist = Math.max(0, wx - eastLimit);
    const southDist = Math.max(0, wz - 11.8);
    const westDist = Math.max(0, -13.6 - wx);
    const radial = Math.max(northDist, eastDist, southDist, westDist);
    if (radial <= 0) return -0.14;
    const slope = northDist * 0.095 + eastDist * 0.055 + southDist * 0.04;
    const undul = Math.sin(wx * 0.11 + wz * 0.12) * 0.52 + Math.cos(wx * 0.14) * 0.34;
    const blend = Math.min(1, radial / 10.0);
    return Math.max(-0.14, slope + undul * blend - 0.14);
  }

  // =========================================================================
  // PROCEDURAL TEXTURES (128x128 lightweight canvases)
  // =========================================================================

  // Signature species: Pearl-Bordered Fritillary (Boloria euphrosyne) wing texture
  function createFritillaryTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 128, 128);

    function drawHalfWing(sign) {
      ctx.save();
      ctx.translate(64, 64);
      ctx.scale(sign, 1);

      // Forewing silhouette (upper)
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.bezierCurveTo(18, -46, 54, -52, 60, -24);
      ctx.bezierCurveTo(62, -6, 50, 6, 30, 8);
      ctx.lineTo(2, 4);
      ctx.closePath();

      const fg = ctx.createRadialGradient(14, -18, 4, 34, -22, 46);
      fg.addColorStop(0, "#d87020");
      fg.addColorStop(0.55, "#ee9232");
      fg.addColorStop(0.88, "#e67c22");
      fg.addColorStop(1, "#2a1912");
      ctx.fillStyle = fg;
      ctx.fill();

      // Hindwing silhouette (lower, rounded scalloped margin)
      ctx.beginPath();
      ctx.moveTo(2, 2);
      ctx.bezierCurveTo(26, 4, 52, 16, 46, 38);
      ctx.bezierCurveTo(38, 56, 14, 54, 4, 34);
      ctx.closePath();

      const hg = ctx.createRadialGradient(14, 20, 4, 26, 28, 38);
      hg.addColorStop(0, "#c8621c");
      hg.addColorStop(0.6, "#eb8b2c");
      hg.addColorStop(0.9, "#d46f1c");
      hg.addColorStop(1, "#2a1912");
      ctx.fillStyle = hg;
      ctx.fill();

      // Dark brown-black veins radiating across wings
      ctx.strokeStyle = "rgba(38, 22, 14, 0.72)";
      ctx.lineWidth = 1.6;
      const veins = [
        [4, -8, 52, -32],
        [4, -6, 56, -18],
        [4, -2, 48, -4],
        [4, 4, 44, 20],
        [4, 8, 38, 38],
        [4, 12, 22, 48],
      ];
      veins.forEach(([x0, y0, x1, y1]) => {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      });

      // Characteristic Fritillary black chequered spots
      ctx.fillStyle = "#26160e";
      const spots = [
        [20, -24, 3.6, 2.6],
        [32, -30, 3.8, 2.8],
        [42, -22, 3.2, 2.6],
        [26, -12, 3.5, 2.5],
        [38, -8, 3.0, 2.4],
        [18, 16, 3.4, 2.6],
        [30, 22, 3.4, 2.6],
        [24, 34, 3.0, 2.4],
        [36, 34, 2.6, 2.2],
      ];
      spots.forEach(([sx, sy, rx, ry]) => {
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0.25, 0, Math.PI * 2);
        ctx.fill();
      });

      // Signature pale cream "pearl-bordered" marginal scallops!
      ctx.fillStyle = "#fff4d8";
      const pearls = [
        [52, -33, 2.1],
        [56, -23, 2.2],
        [55, -13, 2.1],
        [49, -3, 2.0],
        [44, 18, 2.1],
        [43, 29, 2.2],
        [36, 40, 2.1],
        [25, 47, 2.0],
        [14, 46, 1.9],
      ];
      pearls.forEach(([px, py, r]) => {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.restore();
    }

    drawHalfWing(1);
    drawHalfWing(-1);

    // Velvet dark-brown thorax & abdomen down center
    ctx.fillStyle = "#241710";
    ctx.beginPath();
    ctx.ellipse(64, 62, 3.2, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  // Soft radial warm lantern glow sprite texture
  function createWarmHaloTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0.0, "rgba(255, 246, 214, 1.0)");
    g.addColorStop(0.18, "rgba(255, 206, 120, 0.72)");
    g.addColorStop(0.45, "rgba(255, 162, 66, 0.28)");
    g.addColorStop(0.75, "rgba(240, 122, 38, 0.08)");
    g.addColorStop(1.0, "rgba(220, 96, 20, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // =========================================================================
  // SUBSYSTEM BUILDERS
  // =========================================================================

  // 1. 4 Grounded Cotswold Architectural Brass Lanterns (4 draw calls total, ZERO PointLights!)
  function buildExteriorLanterns(scene, haloTex) {
    // Verified collision-free exterior coordinates from barn.js:
    // - North Arch Apron West & East: flanking the twin arches on the limestone drip apron (y = -0.06)
    // - Conservatory French Door Steps West & East: mounted squarely atop existing stone pier caps (y = 0.53)
    const placements = [
      { name: "north_apron_west", x: -3.78, y: -0.06, z: -10.32, pedestalH: 0.74 },
      { name: "north_apron_east", x: 3.78, y: -0.06, z: -10.32, pedestalH: 0.74 },
      { name: "garden_steps_west", x: 7.78, y: 0.53, z: 11.55, pedestalH: 0.08 },
      { name: "garden_steps_east", x: 10.72, y: 0.53, z: 11.55, pedestalH: 0.08 },
    ];

    const ironParts = [];
    const brassParts = [];
    const glassParts = [];
    const glowCenters = [];

    const plinthGeo = new THREE.BoxGeometry(0.24, 0.08, 0.24);
    const postGeo = new THREE.CylinderGeometry(0.036, 0.052, 1.0, 8);
    const collarGeo = new THREE.CylinderGeometry(0.095, 0.078, 0.05, 8);
    const baseTrayGeo = new THREE.BoxGeometry(0.23, 0.032, 0.23);
    const mullionGeo = new THREE.BoxGeometry(0.018, 0.29, 0.018);
    const topFrameGeo = new THREE.BoxGeometry(0.25, 0.028, 0.25);
    const hoodGeo = new THREE.ConeGeometry(0.205, 0.145, 4);
    const finialStemGeo = new THREE.CylinderGeometry(0.014, 0.024, 0.065, 8);
    const finialBallGeo = new THREE.SphereGeometry(0.024, 8, 6);
    const brassRingGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.024, 10);
    const brassCapGeo = new THREE.CylinderGeometry(0.042, 0.056, 0.035, 8);
    const glassCoreGeo = new THREE.CylinderGeometry(0.072, 0.058, 0.255, 6);

    placements.forEach((p) => {
      const baseY = p.y;
      if (p.pedestalH > 0.2) {
        ironParts.push(makeTransformedGeo(plinthGeo, p.x, baseY + 0.04, p.z));
        const shaftH = p.pedestalH - 0.1;
        ironParts.push(makeTransformedGeo(postGeo, p.x, baseY + 0.08 + shaftH * 0.5, p.z, 0, 0, 0, 1, shaftH, 1));
      } else {
        ironParts.push(makeTransformedGeo(plinthGeo, p.x, baseY + 0.03, p.z, 0, 0, 0, 0.92, 0.75, 0.92));
      }

      const headBaseY = baseY + p.pedestalH;
      ironParts.push(makeTransformedGeo(collarGeo, p.x, headBaseY, p.z));
      ironParts.push(makeTransformedGeo(baseTrayGeo, p.x, headBaseY + 0.036, p.z));

      const glassCenterY = headBaseY + 0.19;
      // 4 slender blackened-iron corner mullions framing the lantern glass
      const mOff = 0.096;
      [
        [-mOff, -mOff],
        [mOff, -mOff],
        [-mOff, mOff],
        [mOff, mOff],
      ].forEach(([mx, mz]) => {
        ironParts.push(makeTransformedGeo(mullionGeo, p.x + mx, glassCenterY, p.z + mz));
      });

      ironParts.push(makeTransformedGeo(topFrameGeo, p.x, headBaseY + 0.34, p.z));
      ironParts.push(makeTransformedGeo(hoodGeo, p.x, headBaseY + 0.425, p.z, 0, Math.PI * 0.25, 0));
      ironParts.push(makeTransformedGeo(finialStemGeo, p.x, headBaseY + 0.515, p.z));

      // Warm brushed-brass interior socket collar, reflector bezel & finial orb
      brassParts.push(makeTransformedGeo(brassRingGeo, p.x, headBaseY + 0.062, p.z));
      brassParts.push(makeTransformedGeo(brassCapGeo, p.x, headBaseY + 0.315, p.z));
      brassParts.push(makeTransformedGeo(finialBallGeo, p.x, headBaseY + 0.555, p.z));

      // Frosted warm lantern glass chimney
      glassParts.push(makeTransformedGeo(glassCoreGeo, p.x, glassCenterY, p.z));
      glowCenters.push([p.x, glassCenterY + 0.01, p.z]);
    });

    const group = new THREE.Group();
    group.name = "CrozierExteriorLanterns";

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x24262a,
      roughness: 0.46,
      metalness: 0.78,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xcfa34e,
      roughness: 0.28,
      metalness: 0.88,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xf7e6c4,
      emissive: new THREE.Color(0xffaa3e),
      emissiveIntensity: 0.14,
      roughness: 0.24,
      metalness: 0.05,
    });

    const ironMesh = new THREE.Mesh(mergeNonIndexed(ironParts), ironMat);
    const brassMesh = new THREE.Mesh(mergeNonIndexed(brassParts), brassMat);
    const glassMesh = new THREE.Mesh(mergeNonIndexed(glassParts), glassMat);
    ironMesh.castShadow = false;
    ironMesh.receiveShadow = true;
    brassMesh.castShadow = false;
    brassMesh.receiveShadow = true;
    glassMesh.castShadow = false;
    glassMesh.receiveShadow = false;
    group.add(ironMesh, brassMesh, glassMesh);

    // 4-quad camera-facing additive glow billboard mesh (1 draw call for all 4 halos!)
    const gPos = [];
    const gCorner = [];
    const gUv = [];
    const gPhase = [];
    const gIndices = [];
    const quadCorners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const quadUvs = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    glowCenters.forEach(([cx, cy, cz], idx) => {
      const base = idx * 4;
      for (let k = 0; k < 4; k++) {
        gPos.push(cx, cy, cz);
        gCorner.push(quadCorners[k][0], quadCorners[k][1]);
        gUv.push(quadUvs[k][0], quadUvs[k][1]);
        gPhase.push(idx * 1.73 + 0.4);
      }
      gIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });

    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute("position", new THREE.Float32BufferAttribute(gPos, 3));
    glowGeo.setAttribute("aCorner", new THREE.Float32BufferAttribute(gCorner, 2));
    glowGeo.setAttribute("uv", new THREE.Float32BufferAttribute(gUv, 2));
    glowGeo.setAttribute("aPhase", new THREE.Float32BufferAttribute(gPhase, 1));
    glowGeo.setIndex(gIndices);

    const glowUniforms = {
      uMap: { value: haloTex },
      uTime: { value: 0 },
      uOpacity: { value: 0.04 },
      uSize: { value: 1.05 },
      uColor: { value: new THREE.Color(0xffb44c) },
    };

    const glowMat = new THREE.ShaderMaterial({
      uniforms: glowUniforms,
      vertexShader: `
        attribute vec2 aCorner;
        attribute float aPhase;
        uniform float uTime;
        uniform float uSize;
        varying vec2 vUv;
        varying float vFlicker;
        void main() {
          vUv = uv;
          vFlicker = 0.94 + 0.06 * sin(uTime * 3.1 + aPhase) * cos(uTime * 1.9 + aPhase * 1.7);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float s = uSize * vFlicker;
          mvPos.xy += aCorner * s * 0.5;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vFlicker;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * uOpacity * vFlicker;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor * tex.rgb * (1.15 + 0.25 * uOpacity), a);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
    });

    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    glowMesh.frustumCulled = false;
    glowMesh.renderOrder = 4;
    group.add(glowMesh);

    scene.add(group);

    // Dispose temporary source primitives
    [
      plinthGeo,
      postGeo,
      collarGeo,
      baseTrayGeo,
      mullionGeo,
      topFrameGeo,
      hoodGeo,
      finialStemGeo,
      finialBallGeo,
      brassRingGeo,
      brassCapGeo,
      glassCoreGeo,
    ].forEach((g) => g.dispose());

    return {
      group,
      glassMat,
      glowMesh,
      glowUniforms,
      placements,
      update(elapsed, emissiveLevel, glowLevel) {
        const flicker = 0.96 + 0.04 * Math.sin(elapsed * 2.9) * Math.cos(elapsed * 1.7);
        glassMat.emissiveIntensity = emissiveLevel * flicker;
        glowUniforms.uTime.value = elapsed;
        glowUniforms.uOpacity.value = glowLevel;
        glowUniforms.uSize.value = 0.72 + glowLevel * 0.82;
        glowMesh.visible = glowLevel > 0.01;
      },
    };
  }

  // 2. Drifting Low-Lying Wye Valley Meadow Mist Ribbons (1 draw call, strictly outdoors!)
  function buildMeadowMist(scene, getGroundY) {
    // Carefully placed strictly outdoors across North Wye Valley meadow & outer South-East garden slope
    const ribbons = [
      // North Wye Valley meadow bands (framed through Twin North Arches!)
      { x: -2.0, z: -15.5, w: 22, h: 2.8, yOff: 1.15, yaw: 0.06, speed: 0.48, phase: 0.2 },
      { x: 3.5, z: -19.8, w: 26, h: 3.2, yOff: 1.45, yaw: -0.05, speed: -0.42, phase: 1.4 },
      { x: -7.5, z: -24.5, w: 30, h: 3.8, yOff: 1.7, yaw: 0.08, speed: 0.38, phase: 2.6 },
      { x: 6.0, z: -29.5, w: 34, h: 4.4, yOff: 2.0, yaw: -0.04, speed: 0.34, phase: 3.9 },
      { x: -1.0, z: -36.5, w: 42, h: 5.2, yOff: 2.5, yaw: 0.03, speed: -0.30, phase: 5.1 },
      { x: -16.5, z: -18.5, w: 20, h: 3.0, yOff: 1.35, yaw: 0.55, speed: 0.40, phase: 0.8 },
      { x: 19.0, z: -17.0, w: 20, h: 3.0, yOff: 1.35, yaw: -0.52, speed: -0.36, phase: 2.1 },
      // Soft ground-hugging horizontal veil layers over the North meadow
      { x: 0.0, z: -18.0, w: 28, h: 10.0, yOff: 0.72, yaw: 0.0, tiltX: -Math.PI / 2, speed: 0.32, phase: 1.1 },
      { x: 0.0, z: -28.0, w: 38, h: 14.0, yOff: 1.15, yaw: 0.0, tiltX: -Math.PI / 2, speed: -0.28, phase: 3.4 },
      // South & East outer flower garden mist ribbons (strictly z > 15 or x > 18)
      { x: 10.5, z: 17.5, w: 22, h: 2.6, yOff: 1.1, yaw: 0.08, speed: 0.44, phase: 4.2 },
      { x: -5.5, z: 17.8, w: 20, h: 2.5, yOff: 1.05, yaw: -0.1, speed: -0.40, phase: 5.6 },
      { x: 22.5, z: 9.0, w: 18, h: 2.8, yOff: 1.25, yaw: Math.PI * 0.48, speed: 0.36, phase: 2.9 },
    ];

    const positions = [];
    const uvs = [];
    const phases = [];
    const speeds = [];
    const indices = [];
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler();

    ribbons.forEach((rb, idx) => {
      const gy = getGroundY(rb.x, rb.z);
      const base = idx * 4;
      const hw = rb.w * 0.5;
      const hh = rb.h * 0.5;
      tmpEuler.set(rb.tiltX || 0, rb.yaw || 0, 0, "YXZ");
      tmpQuat.setFromEuler(tmpEuler);

      const corners = [
        [-hw, -hh, 0, 0],
        [hw, -hh, 1, 0],
        [hw, hh, 1, 1],
        [-hw, hh, 0, 1],
      ];
      corners.forEach(([lx, ly, u, v]) => {
        tmpPos.set(lx, ly, 0).applyQuaternion(tmpQuat);
        positions.push(rb.x + tmpPos.x, gy + rb.yOff + tmpPos.y, rb.z + tmpPos.z);
        uvs.push(u, v);
        phases.push(rb.phase);
        speeds.push(rb.speed);
      });
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
    geo.setAttribute("aSpeed", new THREE.Float32BufferAttribute(speeds, 1));
    geo.setIndex(indices);

    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xdde6ea) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime;
        varying vec2 vUv;
        varying float vPhase;
        varying float vSpeed;
        varying float vCamDist;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          vSpeed = aSpeed;
          vec3 p = position;
          p.y += sin(uTime * 0.25 + aPhase + uv.x * 3.14159) * 0.14;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vCamDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vPhase;
        varying float vSpeed;
        varying float vCamDist;

        float mHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float mNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x),
            mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float edgeX = smoothstep(0.0, 0.24, vUv.x) * smoothstep(1.0, 0.76, vUv.x);
          float edgeY = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
          vec2 drift = vec2(vUv.x * 3.6 + uTime * vSpeed * 0.08 + vPhase, vUv.y * 1.8);
          float n1 = mNoise(drift);
          float n2 = mNoise(drift * 2.15 + vec2(-uTime * vSpeed * 0.05, 1.7));
          float wisp = smoothstep(0.24, 0.84, n1 * 0.65 + n2 * 0.35);
          // Fade softly if player walks right up into a ribbon
          float nearFade = smoothstep(2.2, 6.5, vCamDist);
          float alpha = edgeX * edgeY * wisp * nearFade * uOpacity * 0.34;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);

    return { mesh, uniforms };
  }

  // 3. Subtle Starry Twilight Sky Dome (1 draw call, visible only in Amber Dusk!)
  function buildTwilightStars(scene) {
    const rng = makeRng(20261209);
    const count = 260;
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    const tint = new Float32Array(count * 3);
    const radius = 108;

    const palette = [
      [0.98, 0.96, 0.90],
      [0.86, 0.92, 1.0],
      [1.0, 0.90, 0.76],
      [0.92, 0.95, 1.0],
    ];

    for (let i = 0; i < count; i++) {
      const elev = 0.16 + Math.pow(rng(), 0.72) * 0.82; // keep well above horizon ridges
      const azim = rng() * Math.PI * 2;
      const rHoriz = Math.sqrt(Math.max(0.001, 1 - elev * elev));
      pos[i * 3] = Math.cos(azim) * rHoriz * radius;
      pos[i * 3 + 1] = elev * radius;
      pos[i * 3 + 2] = Math.sin(azim) * rHoriz * radius;
      size[i] = 1.6 + Math.pow(rng(), 2.2) * 3.4;
      phase[i] = rng() * Math.PI * 2;
      const c = palette[i % palette.length];
      tint[i * 3] = c[0];
      tint[i * 3 + 1] = c[1];
      tint[i * 3 + 2] = c[2];
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    geo.setAttribute("aTint", new THREE.BufferAttribute(tint, 3));

    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        attribute vec3 aTint;
        uniform float uTime;
        varying float vTwinkle;
        varying vec3 vTint;
        varying float vElev;
        void main() {
          vTint = aTint;
          vElev = normalize(position).y;
          vTwinkle = 0.62 + 0.38 * sin(uTime * (1.2 + mod(aPhase, 1.8)) + aPhase * 5.0);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vTwinkle;
        varying vec3 vTint;
        varying float vElev;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r2 = dot(d, d);
          if (r2 > 0.25) discard;
          float core = exp(-r2 * 18.0);
          float elevMask = smoothstep(0.15, 0.34, vElev);
          float alpha = core * vTwinkle * elevMask * uOpacity * 0.92;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vTint * 1.15, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    pts.renderOrder = 0;
    scene.add(pts);

    return { pts, uniforms };
  }

  // 4. GPU-Animated Falling Outdoor Rain Streaks (1 draw call, 1,800 streaks, strictly OUTSIDE Rooms 1-6!)
  function buildOutdoorRain(scene, getGroundY) {
    const MAX_STREAKS = 1800;
    const rng = makeRng(441927);

    const origins = new Float32Array(MAX_STREAKS * 4 * 3);
    const corners = new Float32Array(MAX_STREAKS * 4 * 2);
    const params = new Float32Array(MAX_STREAKS * 4 * 4); // [phase, speed, length, groundY]
    const indices = new Uint32Array(MAX_STREAKS * 6);

    let placed = 0;
    let attempts = 0;
    while (placed < MAX_STREAKS && attempts < 14000) {
      attempts++;
      let wx;
      let wz;
      const zoneRoll = rng();
      if (zoneRoll < 0.42) {
        // North Wye Valley meadow right outside the Twin North Arches (prime sightline!)
        wx = -14.0 + rng() * 28.0;
        wz = -28.0 + rng() * 17.4; // z in [-28.0, -10.6]
      } else if (zoneRoll < 0.78) {
        // South & East Conservatory Garden & Terrace sightlines
        wx = -8.0 + rng() * 29.0;
        wz = 10.5 + rng() * 13.5; // z in [10.5, 24.0]
      } else if (zoneRoll < 0.90) {
        // East Conservatory patio & garden walk
        wx = 12.3 + rng() * 10.5;
        wz = 4.5 + rng() * 8.5;
      } else {
        // West perimeter garden walk & far North-East meadow
        wx = -24.0 + rng() * 48.0;
        wz = -30.0 + rng() * 52.0;
      }

      // Check center + wind-drift envelope against indoor footprint
      if (
        isIndoorFootprint(wx, wz) ||
        isIndoorFootprint(wx + 0.35, wz + 0.25) ||
        isIndoorFootprint(wx - 0.35, wz - 0.25)
      ) {
        continue;
      }

      const gy = getGroundY(wx, wz);
      const phase = rng();
      const speed = 10.5 + rng() * 4.5;
      const len = 0.52 + rng() * 0.42;

      const vBase = placed * 4;
      const qCorners = [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ];
      for (let k = 0; k < 4; k++) {
        const i3 = (vBase + k) * 3;
        const i2 = (vBase + k) * 2;
        const i4 = (vBase + k) * 4;
        origins[i3] = wx;
        origins[i3 + 1] = gy;
        origins[i3 + 2] = wz;
        corners[i2] = qCorners[k][0];
        corners[i2 + 1] = qCorners[k][1];
        params[i4] = phase;
        params[i4 + 1] = speed;
        params[i4 + 2] = len;
        params[i4 + 3] = gy;
      }
      const idxBase = placed * 6;
      indices[idxBase] = vBase;
      indices[idxBase + 1] = vBase + 1;
      indices[idxBase + 2] = vBase + 2;
      indices[idxBase + 3] = vBase;
      indices[idxBase + 4] = vBase + 2;
      indices[idxBase + 5] = vBase + 3;
      placed++;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(origins, 3));
    geo.setAttribute("aCorner", new THREE.BufferAttribute(corners, 2));
    geo.setAttribute("aParam", new THREE.BufferAttribute(params, 4));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.setDrawRange(0, placed * 6);

    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xcfdce6) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute vec2 aCorner;
        attribute vec4 aParam;
        uniform float uTime;
        varying vec2 vLocal;
        varying float vFade;
        void main() {
          vLocal = aCorner;
          float phase = aParam.x;
          float speed = aParam.y;
          float len = aParam.z;
          float gy = aParam.w;
          float fallSpan = 13.5;

          float prog = fract(phase + (uTime * speed) / fallSpan);
          float yHead = gy + (1.0 - prog) * fallSpan;

          // Subtle Cotswold diagonal wind slant (strictly within <= 0.28m horizontal budget!)
          vec3 windDir = normalize(vec3(0.075, -1.0, 0.045));
          vec3 headPos = vec3(position.x, yHead, position.z);
          headPos.x += (prog - 0.5) * 0.24;
          headPos.z += (prog - 0.5) * 0.14;

          vec3 toCam = normalize(cameraPosition - headPos);
          vec3 rawRight = cross(toCam, windDir);
          vec3 right = length(rawRight) > 0.001 ? normalize(rawRight) : vec3(1.0, 0.0, 0.0);
          float halfWidth = 0.0085;

          vec3 worldPos = headPos + right * (aCorner.x * halfWidth) - windDir * (aCorner.y * len);

          float dist = length(cameraPosition - headPos);
          float distFade = smoothstep(34.0, 12.0, dist) * smoothstep(0.65, 1.8, dist);
          float endFade = smoothstep(0.0, 0.08, prog) * smoothstep(1.0, 0.90, prog);
          vFade = distFade * endFade;

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vLocal;
        varying float vFade;
        void main() {
          float across = 1.0 - abs(vLocal.x);
          float along = smoothstep(0.0, 0.25, vLocal.y) * smoothstep(1.0, 0.12, vLocal.y);
          float alpha = across * along * vFade * uOpacity * 0.42;
          if (alpha < 0.006) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 5;
    scene.add(mesh);

    return { mesh, geo, uniforms, count: placed };
  }

  // 5. Conservatory Glass Roof Raindrop Ripples (1 draw call on Room 5 pitched glass lantern!)
  function buildConservatoryRoofRipples(scene) {
    // Exact Room 5 lantern dimensions from barn.js (lines 4691-4708):
    // center (7.8, 3.76, 6.55), lanW = 5.2, lanHalfD = 1.95, lanRise = 0.88
    const lanW = 5.2;
    const lanHalfD = 1.95;
    const lanRise = 0.88;
    const lanSlope = Math.hypot(lanHalfD, lanRise);
    const lanAng = Math.atan2(lanRise, lanHalfD);

    const panes = [-1, 1].map((side) => {
      const g = new THREE.PlaneGeometry(lanW - 0.08, lanSlope - 0.06);
      // Scale UVs to real meters so ripple rings are circular!
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * (lanW - 0.08), uv.getY(i) * (lanSlope - 0.06));
      }
      // Offset 1.4cm above glass normal so zero z-fighting, visible cleanly from inside & outside!
      const ny = Math.cos(lanAng) * 0.014;
      const nz = side * Math.sin(lanAng) * 0.014;
      return makeTransformedGeo(
        g,
        7.8,
        3.76 + lanRise / 2 + ny,
        6.55 + side * (lanHalfD / 2) + nz,
        side * (Math.PI / 2 - lanAng),
        0,
        0
      );
    });

    const geo = mergeNonIndexed(panes);
    panes.forEach((p) => p.dispose());

    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 vMetricUv;
        void main() {
          vMetricUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vMetricUv;

        float rHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        // Layered expanding raindrop ripple rings + tiny glistening beads on glass
        float rippleLayer(vec2 p, float scale, float speed) {
          vec2 g = p * scale;
          vec2 cell = floor(g);
          vec2 f = fract(g);
          float acc = 0.0;
          for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
              vec2 nb = cell + vec2(float(dx), float(dy));
              float h1 = rHash(nb);
              float h2 = rHash(nb + 19.37);
              float h3 = rHash(nb + 73.11);
              vec2 ctr = vec2(float(dx), float(dy)) + vec2(0.18 + h1 * 0.64, 0.18 + h2 * 0.64);
              float t = fract(uTime * speed + h3);
              float dist = length(f - ctr);
              float radius = t * 0.58;
              float ring = exp(-pow((dist - radius) * 24.0, 2.0)) * (1.0 - t) * smoothstep(0.0, 0.08, t);
              // Tiny bright droplet bead right on impact
              float bead = exp(-dist * dist * 160.0) * (1.0 - smoothstep(0.0, 0.35, t));
              acc += ring * 0.85 + bead * 0.55;
            }
          }
          return acc;
        }

        void main() {
          // Subtle sliding rainwater rivulets + 2 overlapping ripple scales
          float rip = rippleLayer(vMetricUv, 2.1, 0.85) + rippleLayer(vMetricUv + vec2(1.7, 0.9), 3.3, 1.15) * 0.65;
          // Gentle wet glass sheen
          float rivulet = smoothstep(0.72, 0.96, sin(vMetricUv.x * 16.0 + sin(vMetricUv.y * 5.0 - uTime * 1.6)) * 0.5 + 0.5) * 0.14;
          float intensity = clamp(rip + rivulet, 0.0, 1.35);
          float alpha = clamp((intensity * 0.44 + 0.04) * uOpacity, 0.0, 0.68);
          if (alpha < 0.005) discard;
          vec3 col = mix(vec3(0.74, 0.83, 0.90), vec3(0.95, 0.98, 1.0), clamp(intensity, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.renderOrder = 4;
    scene.add(mesh);

    return { mesh, uniforms };
  }

  // 6. Wet Cotswold Stone Shimmer on North Courtyard Apron & Conservatory Patio (1 draw call!)
  function buildWetStoneShimmer(scene) {
    // 3 exterior limestone surfaces from barn.js:
    // - North drip apron: (0, -0.052, -10.15), 8.4 x 0.66
    // - South Conservatory patio: (7.85, -0.001, 10.55), 7.2 x 1.98
    // - East Conservatory patio: (13.0, -0.001, 7.5), 3.05 x 7.85
    const slabs = [
      { x: 0.0, y: -0.052, z: -10.15, w: 8.4, d: 0.66 },
      { x: 7.85, y: -0.001, z: 10.55, w: 7.2, d: 1.98 },
      { x: 13.0, y: -0.001, z: 7.5, w: 3.05, d: 7.85 },
    ].map((s) => {
      const g = new THREE.PlaneGeometry(s.w, s.d);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * s.w, uv.getY(i) * s.d);
      }
      return makeTransformedGeo(g, s.x, s.y, s.z, -Math.PI / 2, 0, 0);
    });

    const geo = mergeNonIndexed(slabs);
    slabs.forEach((s) => s.dispose());

    const uniforms = {
      uTime: { value: 0 },
      uWetness: { value: 0 },
      uRainRipples: { value: 0 },
      uSkyTint: { value: new THREE.Color(0x9fb2c2) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec3 vWPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uWetness;
        uniform float uRainRipples;
        uniform vec3 uSkyTint;
        varying vec3 vWPos;

        float wHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float wNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
            mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec2 xz = vWPos.xz;
          // Organic wet puddle patches on flagstone
          float p1 = wNoise(xz * 0.72 + vec2(2.3, 4.1));
          float p2 = wNoise(xz * 1.95 - vec2(1.1, 3.7));
          float puddle = smoothstep(0.32, 0.72, p1 * 0.68 + p2 * 0.32);

          // Grazing-angle Fresnel sky reflection on wet stone
          vec3 viewDir = normalize(cameraPosition - vWPos);
          float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.4);

          // Animated subtle raindrop ripples inside wet puddles (delicate silvery rings, never chalky)
          float splash = 0.0;
          if (uRainRipples > 0.01) {
            vec2 g = xz * 2.8;
            vec2 cell = floor(g);
            vec2 f = fract(g);
            float h = wHash(cell);
            vec2 ctr = vec2(0.2 + h * 0.6, 0.2 + wHash(cell + 13.7) * 0.6);
            float t = fract(uTime * 1.35 + wHash(cell + 41.2));
            float d = length(f - ctr);
            float r = t * 0.42;
            float ring = exp(-pow((d - r) * 38.0, 2.0)) * (1.0 - t) * smoothstep(0.0, 0.12, t);
            splash = ring * uRainRipples * puddle * 0.45;
          }

          float sheen = (0.10 + 0.34 * fresnel) * puddle + splash * 0.26;
          float alpha = clamp(sheen * uWetness, 0.0, 0.30);
          if (alpha < 0.005) discard;
          vec3 col = mix(uSkyTint * 0.86, vec3(0.84, 0.90, 0.96), clamp(splash * 0.9 + fresnel * 0.35, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);

    return { mesh, uniforms };
  }

  // 7. Pearl-Bordered Fritillary Butterflies (12 individuals, 1 InstancedMesh draw call, GPU wing-flapping!)
  function buildFritillaryButterflies(scene, getGroundY) {
    const tex = createFritillaryTexture();

    // 2 hinged wings (left x in [-0.068, 0], right x in [0, +0.068]) + body seam, 4 triangles total!
    const pos = new Float32Array([
      // Left wing (aWingSide = -1)
      0.0, 0.0, -0.054,
      -0.068, 0.0, -0.054,
      -0.068, 0.0, 0.054,
      0.0, 0.0, -0.054,
      -0.068, 0.0, 0.054,
      0.0, 0.0, 0.054,
      // Right wing (aWingSide = +1)
      0.0, 0.0, -0.054,
      0.068, 0.0, 0.054,
      0.068, 0.0, -0.054,
      0.0, 0.0, -0.054,
      0.0, 0.0, 0.054,
      0.068, 0.0, 0.054,
    ]);
    const uv = new Float32Array([
      // Left wing UVs (u: 0.5 -> 0.0, v: 0 -> 1 where v=1 is forewing forward +Z)
      0.5, 0.0,
      0.0, 0.0,
      0.0, 1.0,
      0.5, 0.0,
      0.0, 1.0,
      0.5, 1.0,
      // Right wing UVs (u: 0.5 -> 1.0)
      0.5, 0.0,
      1.0, 1.0,
      1.0, 0.0,
      0.5, 0.0,
      0.5, 1.0,
      1.0, 1.0,
    ]);
    const wingSide = new Float32Array([
      -1, -1, -1, -1, -1, -1,
      1, 1, 1, 1, 1, 1,
    ]);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("aWingSide", new THREE.BufferAttribute(wingSide, 1));
    geo.computeVertexNormals();

    // 12 individual flight territories right over the real Cottage Flower Garden & North Arch wildflower drifts!
    const specs = [
      // 8 over Room 7 Flower Garden (z > 10.8)
      { cx: 6.4, cz: 12.7, rx: 1.55, rz: 0.95, fx: 0.42, fz: 0.61, yBase: 0.72, yAmp: 0.28, flapHz: 8.4, sc: 1.05, ph: 0.2 },
      { cx: 12.3, cz: 12.9, rx: 1.75, rz: 1.05, fx: 0.37, fz: 0.54, yBase: 0.85, yAmp: 0.32, flapHz: 7.8, sc: 1.12, ph: 1.1 },
      { cx: 15.6, cz: 10.6, rx: 1.15, rz: 1.35, fx: 0.46, fz: 0.35, yBase: 0.78, yAmp: 0.25, flapHz: 9.1, sc: 0.96, ph: 2.3 },
      { cx: 13.0, cz: 15.1, rx: 2.1, rz: 1.35, fx: 0.34, fz: 0.51, yBase: 0.92, yAmp: 0.34, flapHz: 8.0, sc: 1.15, ph: 3.0 },
      { cx: 7.4, cz: 17.6, rx: 2.0, rz: 1.4, fx: 0.39, fz: 0.29, yBase: 0.82, yAmp: 0.30, flapHz: 8.7, sc: 1.02, ph: 4.1 },
      { cx: 11.4, cz: 20.3, rx: 2.2, rz: 1.25, fx: 0.31, fz: 0.47, yBase: 0.88, yAmp: 0.30, flapHz: 7.6, sc: 1.08, ph: 5.0 },
      { cx: 2.6, cz: 13.2, rx: 2.1, rz: 1.15, fx: 0.44, fz: 0.63, yBase: 0.75, yAmp: 0.26, flapHz: 9.3, sc: 0.98, ph: 0.8 },
      { cx: -3.0, cz: 13.0, rx: 1.9, rz: 1.15, fx: 0.36, fz: 0.52, yBase: 0.80, yAmp: 0.28, flapHz: 8.2, sc: 1.04, ph: 2.7 },
      // 4 over North Arch wildflower borders (visible directly through Twin North Arches!)
      { cx: -2.0, cz: -11.7, rx: 1.35, rz: 0.72, fx: 0.48, fz: 0.68, yBase: 0.78, yAmp: 0.28, flapHz: 8.8, sc: 1.12, ph: 1.7 },
      { cx: 2.0, cz: -11.7, rx: 1.35, rz: 0.72, fx: 0.43, fz: 0.64, yBase: 0.84, yAmp: 0.30, flapHz: 7.9, sc: 1.14, ph: 3.8 },
      { cx: -5.4, cz: -14.6, rx: 1.85, rz: 1.15, fx: 0.35, fz: 0.52, yBase: 0.92, yAmp: 0.32, flapHz: 8.5, sc: 1.06, ph: 4.6 },
      { cx: 5.3, cz: -15.0, rx: 1.85, rz: 1.15, fx: 0.38, fz: 0.55, yBase: 0.90, yAmp: 0.30, flapHz: 9.0, sc: 1.05, ph: 5.9 },
    ];

    const flapData = new Float32Array(specs.length * 2); // [flapRadPerSec, phase]
    for (let i = 0; i < specs.length; i++) {
      flapData[i * 2] = specs[i].flapHz * Math.PI * 2;
      flapData[i * 2 + 1] = specs[i].ph;
    }
    geo.setAttribute("aFlap", new THREE.InstancedBufferAttribute(flapData, 2));

    const timeUniform = { value: 0 };
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.35,
      roughness: 0.68,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    mat.customProgramCacheKey = () => "crozierFritillaryButterfly_v1";
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.vertexShader =
        "attribute float aWingSide;\nattribute vec2 aFlap;\nuniform float uTime;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          // Natural 7.5-9.5 Hz butterfly wingbeat with brief warm sunlit gliding pauses
          float glideEnv = 0.38 + 0.62 * smoothstep(-0.35, 0.45, sin(uTime * 1.15 + aFlap.y * 2.7));
          float flap = (sin(uTime * aFlap.x + aFlap.y * 6.0) * 0.92 + 0.14) * glideEnv;
          float ang = aWingSide * flap;
          float c = cos(ang);
          float s = sin(ang);
          float nx = transformed.x * c - transformed.y * s;
          float ny = transformed.x * s + transformed.y * c;
          transformed.x = nx;
          transformed.y = ny;`
        );
    };

    const im = new THREE.InstancedMesh(geo, mat, specs.length);
    im.castShadow = false;
    im.receiveShadow = false;
    im.frustumCulled = false;
    scene.add(im);

    const dummy = new THREE.Object3D();

    function update(elapsed, activity, maxCount) {
      if (activity < 0.015 || maxCount <= 0) {
        im.visible = false;
        return;
      }
      im.visible = true;
      im.count = Math.min(specs.length, maxCount);
      timeUniform.value = elapsed;

      const scaleMul = Math.min(1, activity * 1.25);
      for (let i = 0; i < im.count; i++) {
        const sp = specs[i];
        const t = elapsed + sp.ph * 4.2;
        const x = sp.cx + Math.sin(t * sp.fx) * sp.rx + Math.sin(t * sp.fx * 2.1 + sp.ph) * 0.28;
        const z = sp.cz + Math.cos(t * sp.fz + sp.ph) * sp.rz + Math.cos(t * sp.fz * 1.7) * 0.22;
        const vx = Math.cos(t * sp.fx) * sp.rx * sp.fx + Math.cos(t * sp.fx * 2.1 + sp.ph) * 0.28 * sp.fx * 2.1;
        const vz = -Math.sin(t * sp.fz + sp.ph) * sp.rz * sp.fz - Math.sin(t * sp.fz * 1.7) * 0.22 * sp.fz * 1.7;
        const gy = getGroundY(x, z);
        const y = gy + sp.yBase * (0.55 + 0.45 * activity) + Math.sin(t * 1.65 + sp.ph * 2.0) * sp.yAmp;

        dummy.position.set(x, y, z);
        dummy.rotation.set(
          Math.sin(t * 1.65 + sp.ph) * 0.16,
          Math.atan2(vx, vz),
          Math.sin(t * sp.fx) * 0.18,
          "YXZ"
        );
        const s = sp.sc * scaleMul;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
    }

    return { im, specs, update };
  }

  // 8. Soaring Wye Valley Red Kites (Milvus milvus — 3 birds, 1 InstancedMesh draw call!)
  function buildRedKites(scene) {
    // Sculpted V-dihedral silhouette with unmistakable deeply forked chestnut tail!
    // Forward = +Z, wingspan = 1.70m, body length = 0.78m
    const pos = [];
    const col = [];

    function pushTri(a, b, c, rgb) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) col.push(rgb[0], rgb[1], rgb[2]);
    }

    const rufous = [0.58, 0.24, 0.12];
    const chestTail = [0.68, 0.27, 0.11];
    const palePatch = [0.82, 0.76, 0.64];
    const darkTip = [0.16, 0.13, 0.12];
    const headPale = [0.76, 0.72, 0.65];

    // Slim raptor fuselage + pale grey-white head
    pushTri([0, 0.02, 0.36], [-0.06, 0.0, 0.12], [0.06, 0.0, 0.12], headPale);
    pushTri([0, -0.02, 0.34], [0.06, 0.0, 0.12], [-0.06, 0.0, 0.12], headPale);
    pushTri([-0.06, 0.0, 0.12], [0.06, 0.0, 0.12], [0, 0.01, -0.22], rufous);
    pushTri([0.06, 0.0, 0.12], [-0.06, 0.0, 0.12], [0, -0.03, -0.22], rufous);

    // Deeply forked signature Red Kite tail (2 angled outer prongs with V notch!)
    pushTri([0, 0.0, -0.18], [-0.15, 0.01, -0.58], [-0.02, 0.0, -0.36], chestTail);
    pushTri([0, 0.0, -0.18], [0.02, 0.0, -0.36], [0.15, 0.01, -0.58], chestTail);

    // Both angled V-dihedral wings (inner rufous wing, pale underwing window, swept dark fingered tips)
    [-1, 1].forEach((s) => {
      const rootF = [s * 0.05, 0.0, 0.14];
      const rootB = [s * 0.05, 0.0, -0.14];
      const wristF = [s * 0.44, 0.065, 0.18];
      const wristB = [s * 0.42, 0.055, -0.08];
      const tipF = [s * 0.86, 0.135, 0.02];
      const tipB = [s * 0.78, 0.115, -0.14];

      // Inner wing
      pushTri(rootF, wristF, wristB, rufous);
      pushTri(rootF, wristB, rootB, rufous);
      // Outer primary wing with pale carpal window & dark fingered tips
      pushTri(wristF, tipF, tipB, darkTip);
      pushTri(wristF, tipB, wristB, palePatch);
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();

    const timeUniform = { value: 0 };
    const mat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    mat.customProgramCacheKey = () => "crozierRedKite_v1";
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.vertexShader =
        "uniform float uTime;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          // Subtle lazy thermal wingtip flex with occasional slow soaring wingbeat
          float span = abs(transformed.x);
          float beat = sin(uTime * 1.65) * 0.055 * smoothstep(0.3, 0.9, sin(uTime * 0.28));
          transformed.y += span * span * (beat + sin(uTime * 0.9) * 0.028);`
        );
    };

    const kites = [
      { cx: -10.0, cy: 23.8, cz: -33.0, rx: 14.5, rz: 10.2, omega: 0.165, dir: 1, ph: 0.4, sc: 1.35 },
      { cx: 11.5, cy: 27.6, cz: -39.5, rx: 16.0, rz: 11.4, omega: 0.142, dir: -1, ph: 2.3, sc: 1.42 },
      { cx: -1.0, cy: 31.2, cz: -46.0, rx: 18.5, rz: 12.2, omega: 0.118, dir: 1, ph: 4.5, sc: 1.50 },
    ];

    const im = new THREE.InstancedMesh(geo, mat, kites.length);
    im.castShadow = false;
    im.receiveShadow = false;
    im.frustumCulled = false;
    scene.add(im);

    const dummy = new THREE.Object3D();

    function update(elapsed, activity) {
      if (activity < 0.02) {
        im.visible = false;
        return;
      }
      im.visible = true;
      timeUniform.value = elapsed;

      const scaleMul = Math.min(1, activity * 1.15);
      for (let i = 0; i < kites.length; i++) {
        const k = kites[i];
        const a = elapsed * k.omega * k.dir + k.ph;
        const x = k.cx + Math.cos(a) * k.rx;
        const z = k.cz + Math.sin(a) * k.rz;
        const vx = -Math.sin(a) * k.rx * k.omega * k.dir;
        const vz = Math.cos(a) * k.rz * k.omega * k.dir;
        const y = k.cy + Math.sin(a * 2.0 + k.ph) * 1.15;

        dummy.position.set(x, y, z);
        // Bank gracefully into the thermal turn!
        dummy.rotation.set(
          Math.cos(a * 2.0 + k.ph) * 0.05,
          Math.atan2(vx, vz),
          -k.dir * 0.24,
          "YXZ"
        );
        const s = k.sc * scaleMul;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
    }

    return { im, kites, update };
  }

  // 9. Outdoor Meadow Pollen Motes <-> Golden Dusk Fireflies (1 Points draw call, strictly outdoors!)
  function buildOutdoorMotesAndFireflies(scene, getGroundY) {
    const MAX_COUNT = 160;
    const rng = makeRng(8082026);
    const pos = new Float32Array(MAX_COUNT * 3);
    const seed = new Float32Array(MAX_COUNT);
    const phase = new Float32Array(MAX_COUNT);

    let placed = 0;
    let attempts = 0;
    while (placed < MAX_COUNT && attempts < 5000) {
      attempts++;
      let wx;
      let wz;
      if (placed < 92) {
        // Room 7 Cotswold Flower Garden & South-East terrace borders
        wx = -8.5 + rng() * 28.0;
        wz = 11.2 + rng() * 11.0;
      } else {
        // North Wye Valley meadow & wildflower borders right outside Twin North Arches
        wx = -14.0 + rng() * 28.0;
        wz = -24.5 + rng() * 13.5; // z in [-24.5, -11.0]
      }
      if (isIndoorFootprint(wx, wz)) continue;
      const gy = getGroundY(wx, wz);
      pos[placed * 3] = wx;
      pos[placed * 3 + 1] = gy + 0.42 + rng() * 2.25;
      pos[placed * 3 + 2] = wz;
      seed[placed] = rng() * 100.0;
      phase[placed] = rng() * Math.PI * 2;
      placed++;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    geo.setDrawRange(0, placed);

    const uniforms = {
      uTime: { value: 0 },
      uPollenWeight: { value: 1.0 },
      uFireflyWeight: { value: 0.0 },
      uOpacityScale: { value: 1.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float aSeed;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPollenWeight;
        uniform float uFireflyWeight;
        varying float vPulse;
        varying float vMix;
        void main() {
          vec3 p = position;
          // Gentle valley breeze drift for pollen; slightly livelier wandering arc for fireflies
          float driftScale = mix(0.45, 0.72, uFireflyWeight);
          p.x += sin(uTime * 0.32 + aSeed * 0.7) * driftScale;
          p.z += cos(uTime * 0.27 + aSeed * 0.5) * driftScale;
          // Fireflies hover slightly closer to the flower tops at dusk
          p.y += sin(uTime * 0.48 + aPhase) * 0.28 - uFireflyWeight * 0.35;

          float fireflyBlink = pow(0.5 + 0.5 * sin(uTime * (1.35 + fract(aSeed) * 1.4) + aPhase * 3.0), 3.0);
          float pollenShimmer = 0.65 + 0.35 * sin(uTime * 0.9 + aPhase);
          vPulse = pollenShimmer * uPollenWeight + (0.28 + 0.95 * fireflyBlink) * uFireflyWeight;
          vMix = clamp(uFireflyWeight / max(0.001, uPollenWeight + uFireflyWeight), 0.0, 1.0);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float baseSz = mix(22.0, 36.0, vMix);
          gl_PointSize = clamp(baseSz / max(0.8, -mv.z), 2.0, 20.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacityScale;
        varying float vPulse;
        varying float vMix;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r2 = dot(d, d);
          if (r2 > 0.25) discard;
          float glow = exp(-r2 * mix(16.0, 12.0, vMix));
          vec3 pollenCol = vec3(1.0, 0.95, 0.76);
          vec3 fireflyCol = mix(vec3(1.0, 0.80, 0.30), vec3(0.82, 0.96, 0.42), 0.35);
          vec3 col = mix(pollenCol, fireflyCol, vMix) * mix(1.0, 1.45, vMix);
          float alpha = glow * vPulse * uOpacityScale * mix(0.52, 0.92, vMix);
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    scene.add(pts);

    return { pts, geo, uniforms, count: placed };
  }

  // =========================================================================
  // MAIN ATTACH ENTRYPOINT
  // =========================================================================
  function attach(ctx = {}) {
    const {
      scene,
      skyDomeMat = null,
      fog = null,
      lights = {},
      volumetricShafts = [],
      getGroundY: providedGroundY = null,
    } = ctx;

    if (!scene) {
      throw new Error("[CrozierAtmosphere] attach(ctx) requires ctx.scene");
    }

    const getGroundY = typeof providedGroundY === "function" ? providedGroundY : fallbackGroundY;

    // Capture exact calibrated barn.js baseline so "morning" matches our 104 FPS Studio baseline 100%!
    const cHex = (val, fallbackHex) =>
      val && val.isColor ? val.clone() : new THREE.Color(fallbackHex);

    const skyU = skyDomeMat && skyDomeMat.uniforms ? skyDomeMat.uniforms : null;
    const baseBg = cHex(scene.background, 0xdde8ef);
    const baseFogCol = fog ? cHex(fog.color, 0xeadfc8) : new THREE.Color(0xeadfc8);
    const baseFogDensity = fog && typeof fog.density === "number" ? fog.density : 0.0125;

    const baseSky = {
      ground: skyU && skyU.uGroundColor ? cHex(skyU.uGroundColor.value, 0xd7c6a5) : new THREE.Color(0xd7c6a5),
      horizon: skyU && skyU.uHorizonColor ? cHex(skyU.uHorizonColor.value, 0xfbe3b8) : new THREE.Color(0xfbe3b8),
      mist: skyU && skyU.uMistColor ? cHex(skyU.uMistColor.value, 0xe6ecec) : new THREE.Color(0xe6ecec),
      zenith: skyU && skyU.uZenithColor ? cHex(skyU.uZenithColor.value, 0x78a5cf) : new THREE.Color(0x78a5cf),
      sun: skyU && skyU.uSunColor ? cHex(skyU.uSunColor.value, 0xffd78d) : new THREE.Color(0xffd78d),
      sunCore: skyU && skyU.uSunCoreColor ? cHex(skyU.uSunCoreColor.value, 0xfff9e4) : new THREE.Color(0xfff9e4),
    };

    const baseLights = {
      hemiSky: lights.hemi ? lights.hemi.color.clone() : new THREE.Color(0xf3e4ca),
      hemiGround: lights.hemi ? lights.hemi.groundColor.clone() : new THREE.Color(0x453525),
      hemiInt: lights.hemi ? lights.hemi.intensity : 0.44,
      sunCol: lights.morningSun ? lights.morningSun.color.clone() : new THREE.Color(0xffdda0),
      sunInt: lights.morningSun ? lights.morningSun.intensity : 3.65,
      bounceCol: lights.coolSkyBounce ? lights.coolSkyBounce.color.clone() : new THREE.Color(0xb8d0e8),
      bounceInt: lights.coolSkyBounce ? lights.coolSkyBounce.intensity : 0.24,
      foundryCol: lights.foundryAmberLight ? lights.foundryAmberLight.color.clone() : new THREE.Color(0xffb054),
      foundryInt: lights.foundryAmberLight ? lights.foundryAmberLight.intensity : 2.85,
      libraryCol: lights.librarySkylightFill ? lights.librarySkylightFill.color.clone() : new THREE.Color(0xeef5ff),
      libraryInt: lights.librarySkylightFill ? lights.librarySkylightFill.intensity : 1.55,
      snugCol: lights.snugCoveLight ? lights.snugCoveLight.color.clone() : new THREE.Color(0xffb25e),
      snugInt: lights.snugCoveLight ? lights.snugCoveLight.intensity : 1.38,
      galleryCol: lights.galleryWarmAccent ? lights.galleryWarmAccent.color.clone() : new THREE.Color(0xffd698),
      galleryInt: lights.galleryWarmAccent ? lights.galleryWarmAccent.intensity : 1.12,
    };

    // Collect unique volumetric shaft materials and record their exact baseline color & opacity
    const shaftEntries = [];
    const seenShaftMats = new Set();
    for (let i = 0; i < volumetricShafts.length; i++) {
      const shaftObj = volumetricShafts[i];
      if (!shaftObj || typeof shaftObj.traverse !== "function") continue;
      shaftObj.traverse((node) => {
        if (node.isMesh && node.material && node.material.uniforms && !seenShaftMats.has(node.material)) {
          seenShaftMats.add(node.material);
          const u = node.material.uniforms;
          shaftEntries.push({
            mat: node.material,
            baseOpacity: u.uOpacity ? u.uOpacity.value : 0.18,
            baseColor: u.uColor && u.uColor.value ? u.uColor.value.clone() : new THREE.Color(0xffd896),
          });
        }
      });
    }

    // 4 Mood Presets (every value smoothly interpolated over 1.8s!)
    const PRESETS = {
      morning: {
        bg: baseBg.clone(),
        fogColor: baseFogCol.clone(),
        fogDensity: baseFogDensity,
        skyGround: baseSky.ground.clone(),
        skyHorizon: baseSky.horizon.clone(),
        skyMist: baseSky.mist.clone(),
        skyZenith: baseSky.zenith.clone(),
        skySun: baseSky.sun.clone(),
        skySunCore: baseSky.sunCore.clone(),
        hemiSky: baseLights.hemiSky.clone(),
        hemiGround: baseLights.hemiGround.clone(),
        hemiInt: baseLights.hemiInt,
        sunCol: baseLights.sunCol.clone(),
        sunInt: baseLights.sunInt,
        bounceCol: baseLights.bounceCol.clone(),
        bounceInt: baseLights.bounceInt,
        foundryCol: baseLights.foundryCol.clone(),
        foundryInt: baseLights.foundryInt,
        libraryCol: baseLights.libraryCol.clone(),
        libraryInt: baseLights.libraryInt,
        snugCol: baseLights.snugCol.clone(),
        snugInt: baseLights.snugInt,
        galleryCol: baseLights.galleryCol.clone(),
        galleryInt: baseLights.galleryInt,
        shaftScale: 1.0,
        shaftTint: new THREE.Color(0xffffff),
        mistWeight: 0.0,
        mistColor: new THREE.Color(0xdde6ea),
        starWeight: 0.0,
        rainWeight: 0.0,
        wetness: 0.0,
        lanternEmissive: 0.14,
        lanternGlow: 0.04,
        butterflyWeight: 1.0,
        kiteWeight: 1.0,
        pollenWeight: 1.0,
        fireflyWeight: 0.0,
      },
      mist: {
        bg: new THREE.Color(0xd4dde2),
        fogColor: new THREE.Color(0xd9e1e4),
        fogDensity: 0.024,
        skyGround: new THREE.Color(0xc4cdc9),
        skyHorizon: new THREE.Color(0xe4e8e5),
        skyMist: new THREE.Color(0xd2dce0),
        skyZenith: new THREE.Color(0x8ea7ba),
        skySun: new THREE.Color(0xebe0c4),
        skySunCore: new THREE.Color(0xf7f4e8),
        hemiSky: new THREE.Color(0xdce5ea),
        hemiGround: new THREE.Color(0x444642),
        hemiInt: 0.56,
        sunCol: new THREE.Color(0xf4e4c4),
        sunInt: 1.55,
        bounceCol: new THREE.Color(0xc2d5e3),
        bounceInt: 0.36,
        foundryCol: new THREE.Color(0xffb258),
        foundryInt: baseLights.foundryInt * 1.28,
        libraryCol: new THREE.Color(0xe2edf8),
        libraryInt: baseLights.libraryInt * 1.12,
        snugCol: new THREE.Color(0xffb360),
        snugInt: baseLights.snugInt * 1.28,
        galleryCol: new THREE.Color(0xffd592),
        galleryInt: baseLights.galleryInt * 1.28,
        shaftScale: 0.55,
        shaftTint: new THREE.Color(0xeef2f4),
        mistWeight: 1.0,
        mistColor: new THREE.Color(0xe0e8ec),
        starWeight: 0.0,
        rainWeight: 0.0,
        wetness: 0.16,
        lanternEmissive: 0.88,
        lanternGlow: 0.45,
        butterflyWeight: 0.32,
        kiteWeight: 0.85,
        pollenWeight: 0.35,
        fireflyWeight: 0.0,
      },
      dusk: {
        bg: new THREE.Color(0x252d48),
        fogColor: new THREE.Color(0x4b3c46),
        fogDensity: 0.0175,
        skyGround: new THREE.Color(0x322832),
        skyHorizon: new THREE.Color(0xe88a50),
        skyMist: new THREE.Color(0x6b4c68),
        skyZenith: new THREE.Color(0x162246),
        skySun: new THREE.Color(0xff7d3a),
        skySunCore: new THREE.Color(0xffcf88),
        hemiSky: new THREE.Color(0x5c6490),
        hemiGround: new THREE.Color(0x2c201a),
        hemiInt: 0.30,
        sunCol: new THREE.Color(0xff8c48),
        sunInt: 1.05,
        bounceCol: new THREE.Color(0x5d72a6),
        bounceInt: 0.28,
        foundryCol: new THREE.Color(0xffa03c),
        foundryInt: baseLights.foundryInt * 1.56,
        libraryCol: new THREE.Color(0xcfdcf5),
        libraryInt: baseLights.libraryInt * 0.65,
        snugCol: new THREE.Color(0xff9f44),
        snugInt: baseLights.snugInt * 1.65,
        galleryCol: new THREE.Color(0xffc472),
        galleryInt: baseLights.galleryInt * 1.52,
        shaftScale: 0.22,
        shaftTint: new THREE.Color(0xff9a52),
        mistWeight: 0.24,
        mistColor: new THREE.Color(0x7c697d),
        starWeight: 1.0,
        rainWeight: 0.0,
        wetness: 0.0,
        lanternEmissive: 2.25,
        lanternGlow: 0.95,
        butterflyWeight: 0.0,
        kiteWeight: 0.0,
        pollenWeight: 0.0,
        fireflyWeight: 1.0,
      },
      rain: {
        bg: new THREE.Color(0x7d8a94),
        fogColor: new THREE.Color(0x9aa6ae),
        fogDensity: 0.022,
        skyGround: new THREE.Color(0x687278),
        skyHorizon: new THREE.Color(0xa5b1b8),
        skyMist: new THREE.Color(0x8795a0),
        skyZenith: new THREE.Color(0x4c5d6e),
        skySun: new THREE.Color(0x9aa8b2),
        skySunCore: new THREE.Color(0xc4cfd6),
        hemiSky: new THREE.Color(0x9eb0be),
        hemiGround: new THREE.Color(0x353b38),
        hemiInt: 0.48,
        sunCol: new THREE.Color(0xc2d0dc),
        sunInt: 0.95,
        bounceCol: new THREE.Color(0x8ea4b8),
        bounceInt: 0.34,
        foundryCol: new THREE.Color(0xffaa4c),
        foundryInt: baseLights.foundryInt * 1.42,
        libraryCol: new THREE.Color(0xc8d8e8),
        libraryInt: baseLights.libraryInt * 0.92,
        snugCol: new THREE.Color(0xffac52),
        snugInt: baseLights.snugInt * 1.45,
        galleryCol: new THREE.Color(0xffcf88),
        galleryInt: baseLights.galleryInt * 1.38,
        shaftScale: 0.06,
        shaftTint: new THREE.Color(0xb8cad8),
        mistWeight: 0.46,
        mistColor: new THREE.Color(0x9ba9b3),
        starWeight: 0.0,
        rainWeight: 1.0,
        wetness: 1.0,
        lanternEmissive: 1.38,
        lanternGlow: 0.66,
        butterflyWeight: 0.0,
        kiteWeight: 0.0,
        pollenWeight: 0.0,
        fireflyWeight: 0.0,
      },
    };

    function cloneState(src) {
      return {
        bg: src.bg.clone(),
        fogColor: src.fogColor.clone(),
        fogDensity: src.fogDensity,
        skyGround: src.skyGround.clone(),
        skyHorizon: src.skyHorizon.clone(),
        skyMist: src.skyMist.clone(),
        skyZenith: src.skyZenith.clone(),
        skySun: src.skySun.clone(),
        skySunCore: src.skySunCore.clone(),
        hemiSky: src.hemiSky.clone(),
        hemiGround: src.hemiGround.clone(),
        hemiInt: src.hemiInt,
        sunCol: src.sunCol.clone(),
        sunInt: src.sunInt,
        bounceCol: src.bounceCol.clone(),
        bounceInt: src.bounceInt,
        foundryCol: src.foundryCol.clone(),
        foundryInt: src.foundryInt,
        libraryCol: src.libraryCol.clone(),
        libraryInt: src.libraryInt,
        snugCol: src.snugCol.clone(),
        snugInt: src.snugInt,
        galleryCol: src.galleryCol.clone(),
        galleryInt: src.galleryInt,
        shaftScale: src.shaftScale,
        shaftTint: src.shaftTint.clone(),
        mistWeight: src.mistWeight,
        mistColor: src.mistColor.clone(),
        starWeight: src.starWeight,
        rainWeight: src.rainWeight,
        wetness: src.wetness,
        lanternEmissive: src.lanternEmissive,
        lanternGlow: src.lanternGlow,
        butterflyWeight: src.butterflyWeight,
        kiteWeight: src.kiteWeight,
        pollenWeight: src.pollenWeight,
        fireflyWeight: src.fireflyWeight,
      };
    }

    function copyStateInto(dst, src) {
      dst.bg.copy(src.bg);
      dst.fogColor.copy(src.fogColor);
      dst.fogDensity = src.fogDensity;
      dst.skyGround.copy(src.skyGround);
      dst.skyHorizon.copy(src.skyHorizon);
      dst.skyMist.copy(src.skyMist);
      dst.skyZenith.copy(src.skyZenith);
      dst.skySun.copy(src.skySun);
      dst.skySunCore.copy(src.skySunCore);
      dst.hemiSky.copy(src.hemiSky);
      dst.hemiGround.copy(src.hemiGround);
      dst.hemiInt = src.hemiInt;
      dst.sunCol.copy(src.sunCol);
      dst.sunInt = src.sunInt;
      dst.bounceCol.copy(src.bounceCol);
      dst.bounceInt = src.bounceInt;
      dst.foundryCol.copy(src.foundryCol);
      dst.foundryInt = src.foundryInt;
      dst.libraryCol.copy(src.libraryCol);
      dst.libraryInt = src.libraryInt;
      dst.snugCol.copy(src.snugCol);
      dst.snugInt = src.snugInt;
      dst.galleryCol.copy(src.galleryCol);
      dst.galleryInt = src.galleryInt;
      dst.shaftScale = src.shaftScale;
      dst.shaftTint.copy(src.shaftTint);
      dst.mistWeight = src.mistWeight;
      dst.mistColor.copy(src.mistColor);
      dst.starWeight = src.starWeight;
      dst.rainWeight = src.rainWeight;
      dst.wetness = src.wetness;
      dst.lanternEmissive = src.lanternEmissive;
      dst.lanternGlow = src.lanternGlow;
      dst.butterflyWeight = src.butterflyWeight;
      dst.kiteWeight = src.kiteWeight;
      dst.pollenWeight = src.pollenWeight;
      dst.fireflyWeight = src.fireflyWeight;
    }

    function lerpState(out, a, b, t) {
      const mix = (x, y) => x + (y - x) * t;
      out.bg.copy(a.bg).lerp(b.bg, t);
      out.fogColor.copy(a.fogColor).lerp(b.fogColor, t);
      out.fogDensity = mix(a.fogDensity, b.fogDensity);
      out.skyGround.copy(a.skyGround).lerp(b.skyGround, t);
      out.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, t);
      out.skyMist.copy(a.skyMist).lerp(b.skyMist, t);
      out.skyZenith.copy(a.skyZenith).lerp(b.skyZenith, t);
      out.skySun.copy(a.skySun).lerp(b.skySun, t);
      out.skySunCore.copy(a.skySunCore).lerp(b.skySunCore, t);
      out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
      out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
      out.hemiInt = mix(a.hemiInt, b.hemiInt);
      out.sunCol.copy(a.sunCol).lerp(b.sunCol, t);
      out.sunInt = mix(a.sunInt, b.sunInt);
      out.bounceCol.copy(a.bounceCol).lerp(b.bounceCol, t);
      out.bounceInt = mix(a.bounceInt, b.bounceInt);
      out.foundryCol.copy(a.foundryCol).lerp(b.foundryCol, t);
      out.foundryInt = mix(a.foundryInt, b.foundryInt);
      out.libraryCol.copy(a.libraryCol).lerp(b.libraryCol, t);
      out.libraryInt = mix(a.libraryInt, b.libraryInt);
      out.snugCol.copy(a.snugCol).lerp(b.snugCol, t);
      out.snugInt = mix(a.snugInt, b.snugInt);
      out.galleryCol.copy(a.galleryCol).lerp(b.galleryCol, t);
      out.galleryInt = mix(a.galleryInt, b.galleryInt);
      out.shaftScale = mix(a.shaftScale, b.shaftScale);
      out.shaftTint.copy(a.shaftTint).lerp(b.shaftTint, t);
      out.mistWeight = mix(a.mistWeight, b.mistWeight);
      out.mistColor.copy(a.mistColor).lerp(b.mistColor, t);
      out.starWeight = mix(a.starWeight, b.starWeight);
      out.rainWeight = mix(a.rainWeight, b.rainWeight);
      out.wetness = mix(a.wetness, b.wetness);
      out.lanternEmissive = mix(a.lanternEmissive, b.lanternEmissive);
      out.lanternGlow = mix(a.lanternGlow, b.lanternGlow);
      out.butterflyWeight = mix(a.butterflyWeight, b.butterflyWeight);
      out.kiteWeight = mix(a.kiteWeight, b.kiteWeight);
      out.pollenWeight = mix(a.pollenWeight, b.pollenWeight);
      out.fireflyWeight = mix(a.fireflyWeight, b.fireflyWeight);
    }

    // Build all visual subsystems once at attach time
    const haloTex = createWarmHaloTexture();
    const lanterns = buildExteriorLanterns(scene, haloTex);
    const mistSystem = buildMeadowMist(scene, getGroundY);
    const starSystem = buildTwilightStars(scene);
    const rainSystem = buildOutdoorRain(scene, getGroundY);
    const roofRipples = buildConservatoryRoofRipples(scene);
    const wetStone = buildWetStoneShimmer(scene);
    const butterflies = buildFritillaryButterflies(scene, getGroundY);
    const redKites = buildRedKites(scene);
    const motesSystem = buildOutdoorMotesAndFireflies(scene, getGroundY);

    // State machine for smooth 1.8s crossfade
    let currentMoodId = "morning";
    let qualityMode = "studio";
    let transitionActive = false;
    let transitionElapsed = 0;
    let transitionDuration = 1.8;
    const fromState = cloneState(PRESETS.morning);
    const curState = cloneState(PRESETS.morning);
    const targetState = cloneState(PRESETS.morning);
    const _tmpShaftCol = new THREE.Color();

    function applyStateToScene(st) {
      if (scene.background && scene.background.isColor) {
        scene.background.copy(st.bg);
      }
      if (fog) {
        if (fog.color && fog.color.isColor) fog.color.copy(st.fogColor);
        if (typeof fog.density === "number") fog.density = st.fogDensity;
      }
      if (skyU) {
        if (skyU.uGroundColor) skyU.uGroundColor.value.copy(st.skyGround);
        if (skyU.uHorizonColor) skyU.uHorizonColor.value.copy(st.skyHorizon);
        if (skyU.uMistColor) skyU.uMistColor.value.copy(st.skyMist);
        if (skyU.uZenithColor) skyU.uZenithColor.value.copy(st.skyZenith);
        if (skyU.uSunColor) skyU.uSunColor.value.copy(st.skySun);
        if (skyU.uSunCoreColor) skyU.uSunCoreColor.value.copy(st.skySunCore);
      }

      if (lights.hemi) {
        lights.hemi.color.copy(st.hemiSky);
        lights.hemi.groundColor.copy(st.hemiGround);
        lights.hemi.intensity = st.hemiInt;
      }
      if (lights.morningSun) {
        // Keep morningSun.position fixed so shadowMap never needs costly runtime re-bakes!
        lights.morningSun.color.copy(st.sunCol);
        lights.morningSun.intensity = st.sunInt;
      }
      if (lights.coolSkyBounce) {
        lights.coolSkyBounce.color.copy(st.bounceCol);
        lights.coolSkyBounce.intensity = st.bounceInt;
      }
      if (lights.foundryAmberLight) {
        lights.foundryAmberLight.color.copy(st.foundryCol);
        lights.foundryAmberLight.intensity = st.foundryInt;
      }
      if (lights.librarySkylightFill) {
        lights.librarySkylightFill.color.copy(st.libraryCol);
        lights.librarySkylightFill.intensity = st.libraryInt;
      }
      if (lights.snugCoveLight) {
        lights.snugCoveLight.color.copy(st.snugCol);
        lights.snugCoveLight.intensity = st.snugInt;
      }
      if (lights.galleryWarmAccent) {
        lights.galleryWarmAccent.color.copy(st.galleryCol);
        lights.galleryWarmAccent.intensity = st.galleryInt;
      }

      const allowShafts = qualityMode !== "performance" && st.shaftScale > 0.015;
      for (let i = 0; i < volumetricShafts.length; i++) {
        volumetricShafts[i].visible = allowShafts;
      }
      for (let i = 0; i < shaftEntries.length; i++) {
        const entry = shaftEntries[i];
        const u = entry.mat.uniforms;
        if (u.uOpacity) u.uOpacity.value = entry.baseOpacity * st.shaftScale;
        if (u.uColor) {
          _tmpShaftCol.copy(entry.baseColor).multiply(st.shaftTint);
          u.uColor.value.copy(_tmpShaftCol);
        }
      }
    }

    function setQualityMode(mode) {
      const norm = String(mode || "studio").toLowerCase();
      qualityMode = norm === "performance" || norm === "balanced" || norm === "studio" ? norm : "studio";

      // Scale particle counts & optional overlays gracefully in Performance mode
      const rainRatio = qualityMode === "performance" ? 0.5 : qualityMode === "balanced" ? 0.78 : 1.0;
      rainSystem.geo.setDrawRange(0, Math.floor(rainSystem.count * rainRatio) * 6);

      const moteRatio = qualityMode === "performance" ? 0.5 : qualityMode === "balanced" ? 0.78 : 1.0;
      motesSystem.geo.setDrawRange(0, Math.floor(motesSystem.count * moteRatio));
      motesSystem.uniforms.uOpacityScale.value = qualityMode === "performance" ? 0.78 : 1.0;

      applyStateToScene(curState);
      return qualityMode;
    }

    function setMood(id, opts = {}) {
      const normalized = String(id || "").toLowerCase();
      if (!PRESETS[normalized]) {
        console.warn("[CrozierAtmosphere] Unknown mood:", id);
        return currentMoodId;
      }
      const prevId = currentMoodId;
      const immediate = Boolean(opts && opts.immediate) || (opts && opts.duration === 0);
      const duration =
        opts && typeof opts.duration === "number" && opts.duration > 0 ? opts.duration : 1.8;

      currentMoodId = normalized;
      copyStateInto(fromState, curState);
      copyStateInto(targetState, PRESETS[normalized]);

      if (immediate) {
        copyStateInto(curState, targetState);
        transitionActive = false;
        transitionElapsed = duration;
        applyStateToScene(curState);
      } else {
        transitionActive = true;
        transitionElapsed = 0;
        transitionDuration = duration;
      }

      if (!opts || !opts.silent) {
        emitMoodChange({
          id: currentMoodId,
          prevId,
          mood: MOOD_MAP[currentMoodId],
          immediate,
        });
      }
      return currentMoodId;
    }

    function cycleMood(opts = {}) {
      const idx = MOOD_IDS.indexOf(currentMoodId);
      const nextId = MOOD_IDS[(idx + 1) % MOOD_IDS.length];
      return setMood(nextId, opts);
    }

    function update(dt, elapsed, _playerPos) {
      const safeDt = Math.min(0.1, Math.max(0, dt || 0));

      if (transitionActive) {
        transitionElapsed += safeDt;
        const rawT = Math.min(1, transitionElapsed / Math.max(0.001, transitionDuration));
        // Smooth cubic ease-in-out
        const eased = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        lerpState(curState, fromState, targetState, eased);
        applyStateToScene(curState);
        if (rawT >= 1) {
          copyStateInto(curState, targetState);
          transitionActive = false;
        }
      }

      const isPerf = qualityMode === "performance";

      // 1. Exterior architectural brass lanterns
      lanterns.update(elapsed, curState.lanternEmissive, curState.lanternGlow);

      // 2. Drifting Wye Valley meadow mist ribbons (hidden in morning & performance mode)
      const showMist = !isPerf && curState.mistWeight > 0.008;
      mistSystem.mesh.visible = showMist;
      if (showMist) {
        mistSystem.uniforms.uTime.value = elapsed;
        mistSystem.uniforms.uOpacity.value = curState.mistWeight;
        mistSystem.uniforms.uColor.value.copy(curState.mistColor);
      }

      // 3. Twilight star dome (visible only in Amber Dusk)
      const showStars = curState.starWeight > 0.008;
      starSystem.pts.visible = showStars;
      if (showStars) {
        starSystem.uniforms.uTime.value = elapsed;
        starSystem.uniforms.uOpacity.value = curState.starWeight;
      }

      // 4. Falling outdoor rain streaks
      const showRain = curState.rainWeight > 0.008;
      rainSystem.mesh.visible = showRain;
      if (showRain) {
        rainSystem.uniforms.uTime.value = elapsed;
        rainSystem.uniforms.uOpacity.value = curState.rainWeight;
      }

      // 5. Conservatory glass roof raindrop ripples (hidden in performance mode)
      const showRipples = !isPerf && curState.rainWeight > 0.008;
      roofRipples.mesh.visible = showRipples;
      if (showRipples) {
        roofRipples.uniforms.uTime.value = elapsed;
        roofRipples.uniforms.uOpacity.value = curState.rainWeight;
      }

      // 6. Wet Cotswold stone shimmer on North apron & Conservatory patio (hidden in performance mode)
      const showWet = !isPerf && curState.wetness > 0.01;
      wetStone.mesh.visible = showWet;
      if (showWet) {
        wetStone.uniforms.uTime.value = elapsed;
        wetStone.uniforms.uWetness.value = curState.wetness;
        wetStone.uniforms.uRainRipples.value = curState.rainWeight;
        wetStone.uniforms.uSkyTint.value.copy(curState.skyHorizon);
      }

      // 7. Pearl-Bordered Fritillary butterflies
      const maxButterflies = isPerf ? 6 : 12;
      butterflies.update(elapsed, curState.butterflyWeight, maxButterflies);

      // 8. Soaring Wye Valley Red Kites
      redKites.update(elapsed, curState.kiteWeight);

      // 9. Outdoor sunlit meadow pollen <-> golden dusk fireflies
      const showMotes = curState.pollenWeight > 0.008 || curState.fireflyWeight > 0.008;
      motesSystem.pts.visible = showMotes;
      if (showMotes) {
        motesSystem.uniforms.uTime.value = elapsed;
        motesSystem.uniforms.uPollenWeight.value = curState.pollenWeight;
        motesSystem.uniforms.uFireflyWeight.value = curState.fireflyWeight;
      }
    }

    // Ensure initial frame matches exact baseline
    applyStateToScene(curState);

    const instance = {
      MOODS,
      setMood,
      getMood: () => currentMoodId,
      getMoodMeta: () => MOOD_MAP[currentMoodId],
      cycleMood,
      setQualityMode,
      getQualityMode: () => qualityMode,
      onChange,
      offChange,
      update,
      getState: () => ({
        id: currentMoodId,
        mood: MOOD_MAP[currentMoodId],
        transitioning: transitionActive,
        progress: transitionActive ? Math.min(1, transitionElapsed / Math.max(0.001, transitionDuration)) : 1,
        weights: {
          mist: curState.mistWeight,
          stars: curState.starWeight,
          rain: curState.rainWeight,
          wetness: curState.wetness,
          butterflies: curState.butterflyWeight,
          kites: curState.kiteWeight,
          pollen: curState.pollenWeight,
          fireflies: curState.fireflyWeight,
        },
      }),
      lanternCoords: lanterns.placements.map((p) => ({ name: p.name, x: p.x, y: p.y, z: p.z })),
    };

    activeInstance = instance;
    return instance;
  }

  window.CrozierAtmosphere = {
    MOODS,
    attach,
    onChange,
    offChange,
    getMood: () => (activeInstance ? activeInstance.getMood() : "morning"),
    setMood: (id, opts) => (activeInstance ? activeInstance.setMood(id, opts) : null),
    cycleMood: (opts) => (activeInstance ? activeInstance.cycleMood(opts) : null),
  };
})();
