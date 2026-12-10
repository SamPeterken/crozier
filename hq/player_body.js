// Crozier · Cotswold Barn HQ — First-Person Grounded Player Body (Sam)
// Tailored Cotswold palette: olive-moss waxed field jacket, warm oatmeal knit collar,
// dark charcoal corduroy trousers, worn chestnut leather field boots.
// Strictly 7 meshes (<= 8 draw calls), zero head mesh (zero camera.near clipping),
// analytical seated leg IK so boots rest flush on floor across all seat heights.
(function () {
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function normalizeAngle(a) {
    let out = a;
    while (out > Math.PI) out -= Math.PI * 2;
    while (out < -Math.PI) out += Math.PI * 2;
    return out;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Subtle woven fabric / waxed-cotton micro-grain bump texture (baked once, 128x128)
  let sharedFabricBumpTex = null;
  function getFabricBumpTexture() {
    if (sharedFabricBumpTex) return sharedFabricBumpTex;
    try {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, 128, 128);
      // Subtle vertical corduroy / twill weave + fine cotton slub
      for (let x = 0; x < 128; x += 2) {
        const shade = x % 4 === 0 ? 142 : 114;
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(x, 0, 1, 128);
      }
      for (let y = 0; y < 128; y += 3) {
        ctx.fillStyle = y % 6 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
        ctx.fillRect(0, y, 128, 1);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(5, 5);
      sharedFabricBumpTex = tex;
      return tex;
    } catch (_) {
      return null;
    }
  }

  // Merge an array of primitive parts into 1 vertex-colored BufferGeometry (1 draw call)
  function mergeColoredParts(parts) {
    const posChunks = [];
    const normChunks = [];
    const uvChunks = [];
    const colChunks = [];
    let totalVerts = 0;

    const m4 = new THREE.Matrix4();
    const n3 = new THREE.Matrix3();
    const q = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const vPos = new THREE.Vector3();
    const vScale = new THREE.Vector3();
    const tmpP = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const baseCol = new THREE.Color();

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const raw = p.geo;
      const g = raw.index ? raw.toNonIndexed() : raw.clone();
      if (!g.attributes.normal) g.computeVertexNormals();

      const posAttr = g.attributes.position;
      const normAttr = g.attributes.normal;
      const uvAttr = g.attributes.uv;
      const count = posAttr.count;

      vPos.set(p.pos ? p.pos[0] : 0, p.pos ? p.pos[1] : 0, p.pos ? p.pos[2] : 0);
      euler.set(p.rot ? p.rot[0] : 0, p.rot ? p.rot[1] : 0, p.rot ? p.rot[2] : 0, "YXZ");
      q.setFromEuler(euler);
      vScale.set(p.scale ? p.scale[0] : 1, p.scale ? p.scale[1] : 1, p.scale ? p.scale[2] : 1);
      m4.compose(vPos, q, vScale);
      n3.getNormalMatrix(m4);

      baseCol.set(p.color != null ? p.color : 0x45503b);
      const shadeBot = p.shadeBot != null ? p.shadeBot : 0.88;
      const shadeTop = p.shadeTop != null ? p.shadeTop : 1.04;

      // Measure local Y span for subtle vertical sartorial depth shading
      let minY = Infinity;
      let maxY = -Infinity;
      for (let k = 0; k < count; k++) {
        const y = posAttr.getY(k);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const spanY = Math.max(0.0001, maxY - minY);

      const outPos = new Float32Array(count * 3);
      const outNorm = new Float32Array(count * 3);
      const outUv = new Float32Array(count * 2);
      const outCol = new Float32Array(count * 3);

      for (let k = 0; k < count; k++) {
        const ly = posAttr.getY(k);
        tmpP.set(posAttr.getX(k), ly, posAttr.getZ(k)).applyMatrix4(m4);
        tmpN.set(normAttr.getX(k), normAttr.getY(k), normAttr.getZ(k)).applyMatrix3(n3).normalize();

        outPos[k * 3] = tmpP.x;
        outPos[k * 3 + 1] = tmpP.y;
        outPos[k * 3 + 2] = tmpP.z;

        outNorm[k * 3] = tmpN.x;
        outNorm[k * 3 + 1] = tmpN.y;
        outNorm[k * 3 + 2] = tmpN.z;

        outUv[k * 2] = uvAttr ? uvAttr.getX(k) : 0;
        outUv[k * 2 + 1] = uvAttr ? uvAttr.getY(k) : 0;

        const tY = clamp((ly - minY) / spanY, 0, 1);
        const shade = lerp(shadeBot, shadeTop, tY);
        outCol[k * 3] = clamp(baseCol.r * shade, 0, 1);
        outCol[k * 3 + 1] = clamp(baseCol.g * shade, 0, 1);
        outCol[k * 3 + 2] = clamp(baseCol.b * shade, 0, 1);
      }

      posChunks.push(outPos);
      normChunks.push(outNorm);
      uvChunks.push(outUv);
      colChunks.push(outCol);
      totalVerts += count;

      g.dispose();
      raw.dispose();
    }

    const merged = new THREE.BufferGeometry();
    const allPos = new Float32Array(totalVerts * 3);
    const allNorm = new Float32Array(totalVerts * 3);
    const allUv = new Float32Array(totalVerts * 2);
    const allCol = new Float32Array(totalVerts * 3);

    let off3 = 0;
    let off2 = 0;
    for (let i = 0; i < posChunks.length; i++) {
      allPos.set(posChunks[i], off3);
      allNorm.set(normChunks[i], off3);
      allCol.set(colChunks[i], off3);
      allUv.set(uvChunks[i], off2);
      off3 += posChunks[i].length;
      off2 += uvChunks[i].length;
    }

    merged.setAttribute("position", new THREE.BufferAttribute(allPos, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(allNorm, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(allUv, 2));
    merged.setAttribute("color", new THREE.BufferAttribute(allCol, 3));
    merged.computeBoundingSphere();
    return merged;
  }

  // =========================================================================
  // BODY GEOMETRY BUILDERS (7 Articulated Meshes Total, Zero Head Mesh!)
  // Local convention: -Z is Forward, +Z is Back, +X is Right, +Y is Up
  // =========================================================================
  const PALETTE = {
    jacketMain: 0x46523c, // Tailored Cotswold olive-moss waxed cotton
    jacketDark: 0x37412f, // Pockets, lapels, storm placket
    jacketTrim: 0x525e47, // Shoulder yoke subtle tonal contrast
    collarKnit: 0xd8cbb6, // Warm oatmeal chunky-knit collar & wrist cuffs
    collarInner: 0x8c806d, // Closed dark warm knit neck yoke (prevents hollow look)
    corduroy: 0x2f3338, // Dark charcoal-slate corduroy trousers
    corduroyCuff: 0x26292e, // Turned trouser hem
    beltLeather: 0x4c3221, // Worn bridle leather belt
    brass: 0xb7934c, // Brushed brass buckle & snaps
    bootUpper: 0x5d3d26, // Oiled brown leather field boots
    bootDark: 0x452c1b, // Toe cap & heel counter
    bootSole: 0x211b17, // Lugged commando sole
    skin: 0xd4a988, // Natural warm hands
  };

  // Anthropometric constants (1.78 m adult male, eye = 1.66 m standing)
  const EYE_HEIGHT = 1.66;
  const HIP_HEIGHT = 0.90;
  const THIGH_LEN = 0.42;
  const SHIN_BOOT_LEN = 0.48; // knee (0.48) -> boot sole (0.00)
  const SHOULDER_Y_FROM_HIP = 0.43; // standing shoulder at y = 1.33 m

  function buildTorsoGeometry() {
    // Sculpted tailored waxed field jacket profile (origin = hip/pelvis joint center y=0)
    // Top ends cleanly closed at y=+0.485 (standing y=1.385, 0.275 m below eye!)
    const jacketProfile = [
      new THREE.Vector2(0.001, -0.10),
      new THREE.Vector2(0.165, -0.09), // jacket hem over hips
      new THREE.Vector2(0.175, -0.02),
      new THREE.Vector2(0.166, 0.08), // tapered waist
      new THREE.Vector2(0.184, 0.24), // ribcage
      new THREE.Vector2(0.205, 0.38), // broad chest
      new THREE.Vector2(0.195, 0.44), // shoulder slope
      new THREE.Vector2(0.105, 0.475), // collar base
      new THREE.Vector2(0.001, 0.478), // completely closed top (zero hollow interior!)
    ];
    const jacketGeo = new THREE.LatheGeometry(jacketProfile, 18);

    const parts = [
      // Charcoal corduroy pelvis underneath jacket so hip bends never show a gap
      {
        geo: new THREE.SphereGeometry(0.155, 14, 10),
        color: PALETTE.corduroy,
        pos: [0, -0.04, 0],
        scale: [1.14, 0.72, 0.78],
        shadeBot: 0.85,
        shadeTop: 1.0,
      },
      // Main tailored waxed-cotton field jacket body (oval chest/waist)
      {
        geo: jacketGeo,
        color: PALETTE.jacketMain,
        pos: [0, 0, 0],
        scale: [1.08, 1.0, 0.66],
        shadeBot: 0.86,
        shadeTop: 1.05,
      },
      // Front storm placket & brass snap buttons along -Z front midline
      {
        geo: new THREE.BoxGeometry(0.056, 0.48, 0.028),
        color: PALETTE.jacketDark,
        pos: [0, 0.19, -0.125],
        rot: [-0.04, 0, 0],
        shadeBot: 0.9,
        shadeTop: 1.04,
      },
      // Twin subtle angled waxed bellows hip pockets
      {
        geo: new THREE.BoxGeometry(0.105, 0.125, 0.032),
        color: PALETTE.jacketDark,
        pos: [-0.115, 0.01, -0.11],
        rot: [0, 0.24, 0],
      },
      {
        geo: new THREE.BoxGeometry(0.105, 0.125, 0.032),
        color: PALETTE.jacketDark,
        pos: [0.115, 0.01, -0.11],
        rot: [0, -0.24, 0],
      },
      // Twin chest welt pockets (visible when looking straight down!)
      {
        geo: new THREE.BoxGeometry(0.095, 0.035, 0.024),
        color: PALETTE.jacketTrim,
        pos: [-0.105, 0.26, -0.122],
        rot: [0, 0.18, 0],
      },
      {
        geo: new THREE.BoxGeometry(0.095, 0.035, 0.024),
        color: PALETTE.jacketTrim,
        pos: [0.105, 0.26, -0.122],
        rot: [0, -0.18, 0],
      },
      // Worn bridle-leather belt & brushed brass buckle at waist
      {
        geo: new THREE.CylinderGeometry(0.172, 0.174, 0.038, 16),
        color: PALETTE.beltLeather,
        pos: [0, 0.045, 0],
        scale: [1.08, 1.0, 0.69],
      },
      {
        geo: new THREE.BoxGeometry(0.048, 0.044, 0.024),
        color: PALETTE.brass,
        pos: [0, 0.045, -0.124],
      },
      // Closed warm oatmeal knit inner yoke (sits safely at y=0.47, well below camera)
      {
        geo: new THREE.CylinderGeometry(0.088, 0.105, 0.035, 14),
        color: PALETTE.collarInner,
        pos: [0, 0.468, -0.005],
        scale: [1.06, 1.0, 0.92],
        shadeBot: 0.85,
        shadeTop: 0.98,
      },
      // Rolled oatmeal wool collar resting around shoulder line (y=0.47 -> standing y=1.37)
      {
        geo: new THREE.TorusGeometry(0.094, 0.028, 10, 18),
        color: PALETTE.collarKnit,
        pos: [0, 0.472, -0.008],
        rot: [Math.PI / 2 + 0.08, 0, 0],
        scale: [1.08, 0.92, 0.85],
        shadeBot: 0.9,
        shadeTop: 1.06,
      },
      // Jacket collar lapels framing the oatmeal knit
      {
        geo: new THREE.BoxGeometry(0.055, 0.085, 0.024),
        color: PALETTE.jacketDark,
        pos: [-0.072, 0.435, -0.098],
        rot: [-0.22, 0.34, 0.28],
      },
      {
        geo: new THREE.BoxGeometry(0.055, 0.085, 0.024),
        color: PALETTE.jacketDark,
        pos: [0.072, 0.435, -0.098],
        rot: [-0.22, -0.34, -0.28],
      },
    ];

    // 3 subtle brass snaps down the front storm placket
    for (let b = 0; b < 3; b++) {
      parts.push({
        geo: new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8),
        color: PALETTE.brass,
        pos: [0, 0.12 + b * 0.115, -0.141],
        rot: [Math.PI / 2, 0, 0],
      });
    }

    return mergeColoredParts(parts);
  }

  // Sculpted single-mesh arm with natural 34-degree anatomical elbow bend!
  // Origin = shoulder joint (0,0,0). Upper arm hangs -Y, forearm angles forward (-Z).
  function buildArmGeometry(sideSign) {
    const upperLen = 0.265;
    const foreLen = 0.235;
    const elbowBend = 0.58; // ~33 deg forward toward -Z
    const elbowY = -upperLen;
    const foreMidY = elbowY - Math.cos(elbowBend) * (foreLen * 0.5);
    const foreMidZ = -Math.sin(elbowBend) * (foreLen * 0.5);
    const wristY = elbowY - Math.cos(elbowBend) * foreLen;
    const wristZ = -Math.sin(elbowBend) * foreLen;
    const handY = wristY - Math.cos(elbowBend) * 0.068;
    const handZ = wristZ - Math.sin(elbowBend) * 0.068;
    const thumbX = -sideSign * 0.028;

    const parts = [
      // Rounded tailored shoulder cap
      {
        geo: new THREE.SphereGeometry(0.066, 12, 10),
        color: PALETTE.jacketMain,
        pos: [0, 0, 0],
        scale: [0.95, 1.05, 1.0],
      },
      // Upper waxed jacket sleeve
      {
        geo: new THREE.CylinderGeometry(0.059, 0.049, upperLen, 12),
        color: PALETTE.jacketMain,
        pos: [0, -upperLen * 0.5, 0],
      },
      // Elbow articulation sphere
      {
        geo: new THREE.SphereGeometry(0.049, 10, 8),
        color: PALETTE.jacketDark,
        pos: [0, elbowY, 0],
      },
      // Forearm sleeve angling cleanly forward (-Z)
      {
        geo: new THREE.CylinderGeometry(0.048, 0.037, foreLen, 12),
        color: PALETTE.jacketMain,
        pos: [0, foreMidY, foreMidZ],
        rot: [elbowBend, 0, 0],
      },
      // Warm oatmeal knit sweater cuff peeking at wrist
      {
        geo: new THREE.CylinderGeometry(0.036, 0.032, 0.032, 10),
        color: PALETTE.collarKnit,
        pos: [0, wristY + Math.cos(elbowBend) * 0.008, wristZ + Math.sin(elbowBend) * 0.008],
        rot: [elbowBend, 0, 0],
      },
      // Sculpted natural hand (palm + fingers)
      {
        geo: new THREE.BoxGeometry(0.034, 0.105, 0.068),
        color: PALETTE.skin,
        pos: [0, handY, handZ],
        rot: [elbowBend + 0.08, 0, -sideSign * 0.08],
        shadeBot: 0.9,
        shadeTop: 1.03,
      },
      // Subtle thumb on inner edge
      {
        geo: new THREE.CylinderGeometry(0.011, 0.010, 0.048, 8),
        color: PALETTE.skin,
        pos: [thumbX, handY + 0.015, handZ - 0.018],
        rot: [elbowBend + 0.45, 0, sideSign * 0.35],
      },
    ];

    return mergeColoredParts(parts);
  }

  // Origin = hip joint (0,0,0), extends down to knee at (0, -THIGH_LEN, 0)
  function buildThighGeometry() {
    const parts = [
      // Rounded hip ball so 90-deg seated flexion never exposes a seam
      {
        geo: new THREE.SphereGeometry(0.086, 12, 10),
        color: PALETTE.corduroy,
        pos: [0, 0, 0],
        scale: [0.98, 1.02, 1.02],
      },
      // Tailored dark charcoal corduroy thigh
      {
        geo: new THREE.CylinderGeometry(0.084, 0.066, THIGH_LEN, 14),
        color: PALETTE.corduroy,
        pos: [0, -THIGH_LEN * 0.5, 0],
      },
      // Smooth rounded knee cap
      {
        geo: new THREE.SphereGeometry(0.065, 12, 10),
        color: PALETTE.corduroy,
        pos: [0, -THIGH_LEN, 0],
        scale: [0.98, 1.0, 1.04],
      },
    ];
    return mergeColoredParts(parts);
  }

  // Origin = knee joint (0,0,0), extends down to boot sole at exact y = -SHIN_BOOT_LEN (-0.48)
  function buildShinBootGeometry() {
    const shinLen = 0.35;
    const parts = [
      // Charcoal corduroy lower leg
      {
        geo: new THREE.CylinderGeometry(0.063, 0.049, shinLen, 14),
        color: PALETTE.corduroy,
        pos: [0, -shinLen * 0.5, 0],
      },
      // Crisp turned trouser cuff above boot collar
      {
        geo: new THREE.CylinderGeometry(0.053, 0.052, 0.038, 12),
        color: PALETTE.corduroyCuff,
        pos: [0, -0.352, 0],
      },
      // Worn brown leather field boot shaft / ankle collar
      {
        geo: new THREE.CylinderGeometry(0.047, 0.050, 0.085, 12),
        color: PALETTE.bootUpper,
        pos: [0, -0.405, 0.004],
      },
      // Boot vamp & midfoot extending forward (-Z)
      {
        geo: new THREE.BoxGeometry(0.094, 0.068, 0.175),
        color: PALETTE.bootUpper,
        pos: [0, -0.432, -0.052],
        shadeBot: 0.85,
        shadeTop: 1.05,
      },
      // Rounded burnished leather toe cap (-Z front)
      {
        geo: new THREE.SphereGeometry(0.049, 12, 10),
        color: PALETTE.bootDark,
        pos: [0, -0.438, -0.142],
        scale: [0.96, 0.68, 1.24],
      },
      // Heel counter (+Z back)
      {
        geo: new THREE.BoxGeometry(0.086, 0.056, 0.062),
        color: PALETTE.bootDark,
        pos: [0, -0.436, 0.032],
      },
      // Goodyear-welted lugged dark rubber sole (bottom at exact y = -0.480!)
      {
        geo: new THREE.BoxGeometry(0.102, 0.024, 0.258),
        color: PALETTE.bootSole,
        pos: [0, -0.468, -0.064],
      },
    ];
    return mergeColoredParts(parts);
  }

  // =========================================================================
  // PUBLIC FACTORY: window.CrozierPlayerBody.create(scene)
  // =========================================================================
  function create(scene) {
    const root = new THREE.Group();
    root.name = "SamFirstPersonBody";

    const bumpTex = getFabricBumpTexture();
    const sharedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.05,
      bumpMap: bumpTex || null,
      bumpScale: bumpTex ? 0.006 : 0,
    });

    // Articulated hierarchy (7 meshes total!)
    const hipsGroup = new THREE.Group();
    root.add(hipsGroup);

    const torsoPivot = new THREE.Group();
    hipsGroup.add(torsoPivot);

    const torsoMesh = new THREE.Mesh(buildTorsoGeometry(), sharedMat);
    torsoMesh.name = "SamTorsoJacket";
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoPivot.add(torsoMesh);

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.222, SHOULDER_Y_FROM_HIP, 0.005);
    const leftArmMesh = new THREE.Mesh(buildArmGeometry(-1), sharedMat);
    leftArmMesh.name = "SamLeftArm";
    leftArmMesh.castShadow = true;
    leftArmMesh.receiveShadow = true;
    leftArmPivot.add(leftArmMesh);
    torsoPivot.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.222, SHOULDER_Y_FROM_HIP, 0.005);
    const rightArmMesh = new THREE.Mesh(buildArmGeometry(1), sharedMat);
    rightArmMesh.name = "SamRightArm";
    rightArmMesh.castShadow = true;
    rightArmMesh.receiveShadow = true;
    rightArmPivot.add(rightArmMesh);
    torsoPivot.add(rightArmPivot);

    const sharedThighGeo = buildThighGeometry();
    const sharedShinGeo = buildShinBootGeometry();

    const leftThighPivot = new THREE.Group();
    leftThighPivot.position.set(-0.104, 0, 0);
    const leftThighMesh = new THREE.Mesh(sharedThighGeo, sharedMat);
    leftThighMesh.name = "SamLeftThigh";
    leftThighMesh.castShadow = true;
    leftThighMesh.receiveShadow = true;
    leftThighPivot.add(leftThighMesh);

    const leftShinPivot = new THREE.Group();
    leftShinPivot.position.set(0, -THIGH_LEN, 0);
    const leftShinMesh = new THREE.Mesh(sharedShinGeo, sharedMat);
    leftShinMesh.name = "SamLeftShinBoot";
    leftShinMesh.castShadow = true;
    leftShinMesh.receiveShadow = true;
    leftShinPivot.add(leftShinMesh);
    leftThighPivot.add(leftShinPivot);
    hipsGroup.add(leftThighPivot);

    const rightThighPivot = new THREE.Group();
    rightThighPivot.position.set(0.104, 0, 0);
    const rightThighMesh = new THREE.Mesh(sharedThighGeo, sharedMat);
    rightThighMesh.name = "SamRightThigh";
    rightThighMesh.castShadow = true;
    rightThighMesh.receiveShadow = true;
    rightThighPivot.add(rightThighMesh);

    const rightShinPivot = new THREE.Group();
    rightShinPivot.position.set(0, -THIGH_LEN, 0);
    const rightShinMesh = new THREE.Mesh(sharedShinGeo, sharedMat);
    rightShinMesh.name = "SamRightShinBoot";
    rightShinMesh.castShadow = true;
    rightShinMesh.receiveShadow = true;
    rightShinPivot.add(rightShinMesh);
    rightThighPivot.add(rightShinPivot);
    hipsGroup.add(rightThighPivot);

    // Disable frustum culling on small child meshes so shadows & look-down angles never pop
    root.traverse((obj) => {
      if (obj.isMesh) obj.frustumCulled = false;
    });

    if (scene) scene.add(root);

    // Runtime animation state (zero per-frame allocations)
    const state = {
      bodyYaw: 0,
      initialized: false,
      smoothMoveAmp: 0,
      smoothSitBlend: 0,
      lastShadowKey: "",
    };

    /**
     * Update Sam's grounded first-person body each frame.
     * @param {number} dt
     * @param {number} elapsed
     * @param {object} p - {
     *   pos: THREE.Vector3 (eye position),
     *   yaw: number (camera yaw),
     *   pitch: number (camera pitch),
     *   bobPhase: number,
     *   speedRatio: number (0..1.72),
     *   moving: boolean,
     *   grounded: boolean,
     *   jumpOffset: number,
     *   landingDip: number,
     *   groundY: number,
     *   sitBlend: number (0..1),
     *   seat: object|null ({ seatPos, seatY, floorY, bodyYaw })
     * }
     */
    function update(dt, elapsed, p) {
      if (!p || !p.pos) return;
      const safeDt = clamp(dt || 0.016, 0.001, 0.05);
      const sitBlend = clamp(p.sitBlend || 0, 0, 1);
      const seat = p.seat || null;

      if (!state.initialized) {
        state.bodyYaw = p.yaw || 0;
        state.initialized = true;
      }

      // 1. Natural body yaw tracking:
      //    - Standing & walking: aligns crisply to camera yaw
      //    - Standing still: subtle natural hip-follow lag (small 0.28 rad deadzone before hips turn)
      //    - Seated: smoothly locks hips to furniture backrest orientation (seat.bodyYaw)
      if (sitBlend > 0.02 && seat) {
        const seatYawDiff = normalizeAngle(seat.bodyYaw - state.bodyYaw);
        const lockRate = lerp(6.0, 18.0, sitBlend);
        state.bodyYaw = normalizeAngle(state.bodyYaw + seatYawDiff * Math.min(1, safeDt * lockRate));
      } else {
        const yawDiff = normalizeAngle((p.yaw || 0) - state.bodyYaw);
        if (p.moving || Math.abs(yawDiff) > 0.85) {
          state.bodyYaw = normalizeAngle(state.bodyYaw + yawDiff * Math.min(1, safeDt * 11.5));
        } else if (Math.abs(yawDiff) > 0.28) {
          const excess = yawDiff - Math.sign(yawDiff) * 0.28;
          state.bodyYaw = normalizeAngle(state.bodyYaw + excess * Math.min(1, safeDt * 5.2));
        } else {
          // Very gentle centering drift so standing still settles naturally
          state.bodyYaw = normalizeAngle(state.bodyYaw + yawDiff * Math.min(1, safeDt * 1.4));
        }
      }

      // 2. Standing hip world position (offset ~0.20–0.26 m rearward along -forward so looking down reveals jacket, legs & boots cleanly!)
      const fwdX = -Math.sin(state.bodyYaw);
      const fwdZ = -Math.cos(state.bodyYaw);
      const lookDownExtra = clamp((-0.45 - (p.pitch || 0)) * 0.09, 0, 0.07);
      const backOffset = 0.205 + lookDownExtra;
      const groundY = typeof p.groundY === "number" ? p.groundY : 0;
      const verticalJump = (p.jumpOffset || 0) + (p.landingDip || 0);
      const standHipX = p.pos.x - fwdX * backOffset;
      const standHipZ = p.pos.z - fwdZ * backOffset;
      const standHipY = groundY + HIP_HEIGHT + verticalJump;

      // 3. Seated hip world position (hips resting cleanly on cushion at seat.seatY + 0.082)
      let hipX = standHipX;
      let hipY = standHipY;
      let hipZ = standHipZ;

      if (sitBlend > 0.001 && seat && Array.isArray(seat.seatPos)) {
        const seatHipX = seat.seatPos[0];
        const seatHipY = seat.seatY + 0.082;
        const seatHipZ = seat.seatPos[2];
        hipX = lerp(standHipX, seatHipX, sitBlend);
        hipY = lerp(standHipY, seatHipY, sitBlend);
        hipZ = lerp(standHipZ, seatHipZ, sitBlend);
      }

      root.position.set(hipX, hipY, hipZ);
      root.rotation.y = state.bodyYaw;

      // 4. Walking stride & subtle standing idle breathing
      const targetMoveAmp = p.moving && p.grounded && sitBlend < 0.2 ? clamp(p.speedRatio || 0.75, 0, 1.45) : 0;
      state.smoothMoveAmp = lerp(state.smoothMoveAmp, targetMoveAmp, Math.min(1, safeDt * 10));
      const amp = state.smoothMoveAmp;

      // bobPhase advances 2*PI per single footstep -> stridePhase = bobPhase * 0.5 alternates L/R cleanly
      const stridePhase = (p.bobPhase || 0) * 0.5;
      const s = Math.sin(stridePhase);
      const c = Math.cos(stridePhase);

      // Standing / walking leg angles
      const walkThighL = s * 0.42 * amp;
      const walkThighR = -s * 0.42 * amp;
      const walkShinL = -Math.max(0, -c) * 0.55 * amp - Math.max(0, s) * 0.08 * amp;
      const walkShinR = -Math.max(0, c) * 0.55 * amp - Math.max(0, -s) * 0.08 * amp;

      // Slight airborne tuck when jumping
      const jumpTuck = !p.grounded && sitBlend < 0.1 ? clamp((p.jumpOffset || 0) * 0.45, 0, 0.35) : 0;

      // Standing / walking arm angles (remember built-in 33-deg elbow bend!)
      const breath = Math.sin(elapsed * 1.85);
      const standArmBase = -0.22; // relaxed upper arm slightly back, forearm hangs naturally at side
      const walkArmL = standArmBase - s * 0.30 * amp;
      const walkArmR = standArmBase + s * 0.30 * amp;

      // 5. Analytical Seated Leg IK (guarantees boot soles rest FLUSH at seat.floorY for ANY seatY!)
      let seatThighPitch = 1.42;
      let seatShinLocalPitch = -1.24;
      if (seat) {
        const floorY = typeof seat.floorY === "number" ? seat.floorY : groundY;
        const hipH = Math.max(0.38, seat.seatY + 0.082 - floorY);
        const kneeH = clamp(hipH - 0.045, 0.445, 0.472);
        const dyThigh = clamp(hipH - kneeH, -0.05, THIGH_LEN * 0.82);
        seatThighPitch = Math.acos(clamp(dyThigh / THIGH_LEN, -0.92, 0.92));
        const shinWorldPitch = Math.acos(clamp(kneeH / SHIN_BOOT_LEN, 0.65, 1.0));
        seatShinLocalPitch = shinWorldPitch - seatThighPitch;
      }

      // Seated arm pose: shoulders pitched forward & slightly tucked so forearms/hands rest cleanly on thighs!
      const seatArmPitch = 0.42 + breath * 0.008;

      // 6. Blend Standing/Walking <-> Seated poses cleanly via sitBlend
      leftThighPivot.rotation.x = lerp(walkThighL + jumpTuck, seatThighPitch, sitBlend);
      rightThighPivot.rotation.x = lerp(walkThighR + jumpTuck * 0.8, seatThighPitch, sitBlend);
      leftThighPivot.rotation.y = lerp(0.03, 0.085, sitBlend); // natural relaxed seated knee splay
      rightThighPivot.rotation.y = lerp(-0.03, -0.085, sitBlend);

      leftShinPivot.rotation.x = lerp(walkShinL - jumpTuck * 1.15, seatShinLocalPitch, sitBlend);
      rightShinPivot.rotation.x = lerp(walkShinR - jumpTuck * 0.95, seatShinLocalPitch, sitBlend);

      leftArmPivot.rotation.x = lerp(walkArmL + breath * 0.014, seatArmPitch, sitBlend);
      rightArmPivot.rotation.x = lerp(walkArmR + breath * 0.014, seatArmPitch, sitBlend);
      leftArmPivot.rotation.z = lerp(-0.055 - breath * 0.008, 0.095, sitBlend);
      rightArmPivot.rotation.z = lerp(0.055 + breath * 0.008, -0.095, sitBlend);
      leftArmPivot.rotation.y = lerp(0, -0.14, sitBlend);
      rightArmPivot.rotation.y = lerp(0, 0.14, sitBlend);

      // Subtle torso breathing, walking counter-twist, and seated backrest recline + head-look follow
      const headYawRel = normalizeAngle((p.yaw || 0) - state.bodyYaw);
      const seatTorsoTwist = clamp(headYawRel, -0.75, 0.75) * 0.22 * sitBlend;
      const walkTorsoTwist = -s * 0.045 * amp;
      torsoPivot.rotation.y = lerp(walkTorsoTwist, seatTorsoTwist, sitBlend);
      torsoPivot.rotation.x = lerp(-0.02 * amp, 0.065, sitBlend); // slight relaxed recline into backrest when seated
      torsoPivot.position.y = breath * 0.0035 - sitBlend * 0.025;
      torsoPivot.position.z = sitBlend * 0.035; // settles gently back toward backrest
    }

    function setVisible(v) {
      root.visible = Boolean(v);
    }

    function getMeshCount() {
      let count = 0;
      root.traverse((o) => {
        if (o.isMesh) count++;
      });
      return count;
    }

    return {
      group: root,
      update,
      setVisible,
      getMeshCount,
      getBodyYaw: () => state.bodyYaw,
    };
  }

  window.CrozierPlayerBody = { create };
})();
