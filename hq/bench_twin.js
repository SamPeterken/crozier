/* Crozier · Cotswold Barn HQ
   Live Bench-Run Replay Twin — Real 50 Hz ticks.jsonl Kinematic Inverted SO-101 Arm + Cutter v2.3 Ramp,
   Exact arm_chain.json FK, Real Multi-Stem Workspace with Live Cut/Topple, Cyanotype Commanded Ghost,
   Per-Servo Thermal/Load/Voltage Tinting, Synchronised Video (wrist_hud.mp4 & tripod.mp4),
   Event-Jump Scrubber, and 1-Click Tick -> agy Bridge.

   Zero-Barn-Overhead Lifecycle:
   - so101_bench_rig.glb is ONLY fetched on open() via THREE.GLTFLoader (never preloaded at Barn startup).
   - close() disposes every geometry, material, texture, cloned ghost, and WebGL renderer completely. */

(function () {
  const SO101_GLB_URL = "./assets/models/crozier_cad/so101_bench_rig.glb";
  const DEG_TO_RAD = Math.PI / 180;
  // Exact bracken_robot/mapping.py jaw calibration (gripper.pos 0..100 -> MJCF joint deg -10.0..+63.3)
  const JAW_Q0_DEG = -10.0;
  const JAW_SPAN_DEG = 73.3;

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  const JOINT_NAMES = [
    "shoulder_pan",
    "shoulder_lift",
    "elbow_flex",
    "wrist_flex",
    "wrist_roll",
    "gripper",
  ];
  const JOINT_SHORT = ["Pan", "Lift", "Elbow", "W.Flex", "W.Roll", "Jaw"];
  const SERVO_NODE_NAMES = [
    "servo_0_shoulder_pan",
    "servo_1_shoulder_lift",
    "servo_2_elbow_flex",
    "servo_3_wrist_flex",
    "servo_4_wrist_roll",
    "servo_5_gripper",
  ];

  function parseJsonl(text) {
    const out = [];
    const lines = String(text || "").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].trim();
      if (!s) continue;
      try {
        out.push(JSON.parse(s));
      } catch (_) {}
    }
    return out;
  }

  function minObjVal(obj, fallback = 6.0) {
    if (!obj || typeof obj !== "object") return fallback;
    let m = Infinity;
    for (const k in obj) {
      const v = Number(obj[k]);
      if (Number.isFinite(v) && v < m) m = v;
    }
    return Number.isFinite(m) ? m : fallback;
  }

  function maxObjVal(obj, fallback = 0) {
    if (!obj || typeof obj !== "object") return fallback;
    let m = -Infinity;
    for (const k in obj) {
      const v = Number(obj[k]);
      if (Number.isFinite(v) && v > m) m = v;
    }
    return Number.isFinite(m) ? m : fallback;
  }

  function maxAbsErr(arr) {
    if (!Array.isArray(arr) || !arr.length) return 0;
    let m = 0;
    for (let i = 0; i < arr.length; i++) {
      const a = Math.abs(Number(arr[i]) || 0);
      if (a > m) m = a;
    }
    return m;
  }

  // Palette-B thermal/load tinting (realistic graphite STS3215 -> warm ochre -> rust alert)
  function servoSeverity(tempC, loadPct, voltV) {
    const absLoad = Math.abs(Number(loadPct) || 0);
    const t = Number(tempC) || 20;
    const v = Number(voltV) || 6.0;
    if (t >= 52 || absLoad >= 82 || v <= 5.05) return "danger";
    if (t >= 36 || absLoad >= 45 || v <= 5.45) return "warn";
    return "ok";
  }

  function disposeSceneGraph(root) {
    if (!root) return;
    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposedTexs = new Set();
    const texKeys = [
      "map",
      "normalMap",
      "roughnessMap",
      "metalnessMap",
      "emissiveMap",
      "alphaMap",
      "aoMap",
      "bumpMap",
    ];
    root.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === "function" && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        try { obj.geometry.dispose(); } catch (_) {}
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m || disposedMats.has(m)) continue;
          disposedMats.add(m);
          for (let k = 0; k < texKeys.length; k++) {
            const tx = m[texKeys[k]];
            if (tx && typeof tx.dispose === "function" && !disposedTexs.has(tx)) {
              disposedTexs.add(tx);
              try { tx.dispose(); } catch (_) {}
            }
          }
          if (typeof m.dispose === "function") {
            try { m.dispose(); } catch (_) {}
          }
        }
      }
    });
  }

  // Bind articulated GLB hierarchy (exact arm_chain.json + so101_new_calib.xml + Cutter v2.3 Ramp)
  function bindGlbSo101Rig(sceneRoot, isGhost) {
    const jPan = sceneRoot.getObjectByName("joint_shoulder_pan");
    const jLift = sceneRoot.getObjectByName("joint_shoulder_lift");
    const jElbow = sceneRoot.getObjectByName("joint_elbow_flex");
    const jWFlex = sceneRoot.getObjectByName("joint_wrist_flex");
    const jWRoll = sceneRoot.getObjectByName("joint_wrist_roll");
    const jJaw = sceneRoot.getObjectByName("joint_gripper");
    const tipMarker = sceneRoot.getObjectByName("cut_site");

    let ghostMat = null;
    const servoMats = new Array(6).fill(null);

    if (isGhost) {
      ghostMat = new THREE.MeshStandardMaterial({
        color: 0x5ec2b7,
        emissive: 0x1a5e58,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.24,
        roughness: 0.35,
        metalness: 0.06,
        depthWrite: false,
      });
      sceneRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.material = ghostMat;
          obj.renderOrder = 2;
        }
      });
    } else {
      // Give each of the 6 STS3215 servo housings an independent live-tinted material
      for (let i = 0; i < SERVO_NODE_NAMES.length; i++) {
        const node = sceneRoot.getObjectByName(SERVO_NODE_NAMES[i]);
        const sMat = new THREE.MeshStandardMaterial({
          color: 0x262d36,
          emissive: 0x000000,
          emissiveIntensity: 0.0,
          roughness: 0.40,
          metalness: 0.38,
        });
        servoMats[i] = sMat;
        if (node) {
          node.traverse((ch) => {
            if (ch.isMesh) ch.material = sMat;
          });
        }
      }
    }

    function applyPose(qDeg, jawVal) {
      const q = Array.isArray(qDeg) ? qDeg : [0, 0, 0, 0, 0];
      if (jPan) jPan.rotation.z = (Number(q[0]) || 0) * DEG_TO_RAD;
      if (jLift) jLift.rotation.z = (Number(q[1]) || 0) * DEG_TO_RAD;
      if (jElbow) jElbow.rotation.z = (Number(q[2]) || 0) * DEG_TO_RAD;
      if (jWFlex) jWFlex.rotation.z = (Number(q[3]) || 0) * DEG_TO_RAD;
      if (jWRoll) jWRoll.rotation.z = (Number(q[4]) || 0) * DEG_TO_RAD;
      if (jJaw) {
        const jawPos = Number.isFinite(Number(jawVal)) ? Number(jawVal) : 6.8;
        const qJawDeg = JAW_Q0_DEG + (clamp(jawPos, 0, 100) / 100.0) * JAW_SPAN_DEG;
        jJaw.rotation.z = qJawDeg * DEG_TO_RAD;
      }
    }

    function applyServoColors(tick) {
      if (isGhost || !tick) return;
      const temps = tick.temp_c || {};
      const loads = tick.load_pct || {};
      const volts = tick.voltage_v || {};
      for (let i = 0; i < JOINT_NAMES.length; i++) {
        const mat = servoMats[i];
        if (!mat) continue;
        const name = JOINT_NAMES[i];
        const sev = servoSeverity(temps[name], loads[name], volts[name]);
        if (sev === "danger") {
          mat.color.setHex(0xc95238);
          mat.emissive.setHex(0x9b2410);
          mat.emissiveIntensity = 0.62;
        } else if (sev === "warn") {
          mat.color.setHex(0xd9a838);
          mat.emissive.setHex(0x7a520e);
          mat.emissiveIntensity = 0.36;
        } else {
          mat.color.setHex(0x28303a);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0.0;
        }
      }
    }

    return { root: sceneRoot, applyPose, applyServoColors, tipMarker };
  }

  // Build subtle, realistic inverted bench-edge overhang at exact MOUNT_H = 280.0 mm
  // Matches Sam's living-room bench rig (table edge at X = 0.295 m, arm bolted upside-down at Y = 0.280 m)
  function buildBenchOverhang() {
    const grp = new THREE.Group();
    grp.name = "bench_overhang_mount";

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x5c3e26,
      roughness: 0.72,
      metalness: 0.04,
    });
    const woodDarkMat = new THREE.MeshStandardMaterial({
      color: 0x422b19,
      roughness: 0.78,
      metalness: 0.04,
    });
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x8d97a2,
      roughness: 0.34,
      metalness: 0.68,
    });
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xc69d4b,
      roughness: 0.32,
      metalness: 0.78,
    });

    // Tabletop slab: underside flush at Y = 0.280 m, front overhang edge at X = 0.295 m
    const topSlab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.024, 0.52), woodMat);
    topSlab.position.set(0.125, 0.292, 0.0);
    grp.add(topSlab);

    // Subtle bullnose/chamfered front table edge trim
    const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.028, 0.526), woodDarkMat);
    frontTrim.position.set(0.295, 0.292, 0.0);
    grp.add(frontTrim);

    // Underside side aprons (kept outside |Z| >= 0.095 m so completely clear of the SO-101 base)
    [-0.175, 0.175].forEach((zOff) => {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.036, 0.14), woodDarkMat);
      apron.position.set(0.14, 0.262, zOff);
      grp.add(apron);
    });

    // Two rear timber legs grounding the overhang onto the floor grid (well behind arm reach)
    [-0.215, 0.215].forEach((zOff) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.280, 0.036), woodDarkMat);
      leg.position.set(0.01, 0.140, zOff);
      grp.add(leg);
    });

    // Brushed-aluminium under-bench mounting plate (matches cad PLATE_X 177..295, Y=280mm)
    const mountPlate = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.004, 0.132), plateMat);
    mountPlate.position.set(0.232, 0.279, 0.0);
    grp.add(mountPlate);

    // 4 brass M4 hex bolt heads fixing the plate to the bench underside
    const boltGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.005, 6);
    [
      [0.186, -0.054],
      [0.186, 0.054],
      [0.278, -0.054],
      [0.278, 0.054],
    ].forEach(([bx, bz]) => {
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      bolt.position.set(bx, 0.276, bz);
      grp.add(bolt);
    });

    return grp;
  }

  function makeStemBadgeTexture(label) {
    const cvs = document.createElement("canvas");
    cvs.width = 96;
    cvs.height = 48;
    const ctx = cvs.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 96, 48);
      ctx.fillStyle = "rgba(19, 34, 52, 0.84)";
      ctx.strokeStyle = "rgba(198, 157, 75, 0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(6, 6, 84, 36, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f2e6cf";
      ctx.font = "700 22px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 48, 25);
    }
    const tex = new THREE.CanvasTexture(cvs);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Extract all physical stems from run.json (cuts[].target_xyz_mm) + ticks.jsonl
  // Deduplicates retry/abort attempts targeting the same physical stem (<= 85 mm XY)
  // and computes exact sever timestamp tCutS from ticks.jsonl when jaw shears on a DONE cut.
  function extractWorkspaceStems(runJson, runMeta, ticks) {
    const rawCuts =
      (runJson && Array.isArray(runJson.cuts) && runJson.cuts.length && runJson.cuts) ||
      (runMeta && Array.isArray(runMeta.cuts) && runMeta.cuts) ||
      [];
    if (!rawCuts.length) return [];

    const byCut = new Map();
    for (let i = 0; i < ticks.length; i++) {
      const tk = ticks[i];
      const ci = Number(tk.cut_idx) || 0;
      if (ci > 0) {
        let list = byCut.get(ci);
        if (!list) {
          list = [];
          byCut.set(ci, list);
        }
        list.push(tk);
      }
    }

    const stems = [];
    for (let i = 0; i < rawCuts.length; i++) {
      const c = rawCuts[i] || {};
      const ci = Number(c.cut_idx) || i + 1;
      const cticks = byCut.get(ci) || [];

      const cutPhase = cticks.filter((t) => String(t.phase || "") === "CUT" && Array.isArray(t.p_meas_mm));
      const appAbort = cticks.filter(
        (t) => (String(t.phase || "") === "APPROACH" || String(t.phase || "") === "ABORT") && Array.isArray(t.p_meas_mm)
      );

      const rawVerdict = c.midstroke_verdict;
      const verdict =
        rawVerdict && typeof rawVerdict === "object" ? rawVerdict.verdict : rawVerdict;
      const isDone = !c.aborted && String(c.phase || "").toUpperCase() === "DONE";
      const isLikelyCut = isDone && verdict !== "likely_air_cut";

      let tCutS = null;
      let cutTip = null;
      if (isLikelyCut && cutPhase.length) {
        // Exact sever moment: first CUT tick where jaw closes through <= 35 (mid-shear)
        const shearTick =
          cutPhase.find((t) => Number.isFinite(Number(t.jaw_meas)) && Number(t.jaw_meas) <= 35.0) ||
          cutPhase[Math.floor(cutPhase.length / 2)];
        tCutS = Number(shearTick.t_s) || null;
        const closed = cutPhase.filter(
          (t) => Number.isFinite(Number(t.jaw_meas)) && Number(t.jaw_meas) <= 45.0
        );
        const src = closed.length ? closed : cutPhase;
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < src.length; k++) {
          sx += Number(src[k].p_meas_mm[0]) || 0;
          sy += Number(src[k].p_meas_mm[1]) || 0;
          sz += Number(src[k].p_meas_mm[2]) || 0;
        }
        cutTip = [sx / src.length, sy / src.length, sz / src.length];
      }

      const abortTip = appAbort.length ? appAbort[appAbort.length - 1].p_meas_mm : null;
      const tgt =
        Array.isArray(c.target_xyz_mm) && c.target_xyz_mm.length >= 2
          ? [
              Number(c.target_xyz_mm[0]),
              Number(c.target_xyz_mm[1]),
              Number(c.target_xyz_mm[2] != null ? c.target_xyz_mm[2] : 78.0),
            ]
          : null;

      let pos = null;
      if (cutTip) {
        pos = cutTip;
      } else if (tgt && Number.isFinite(tgt[0]) && Number.isFinite(tgt[1])) {
        pos = [tgt[0], tgt[1], abortTip ? Number(abortTip[2]) || tgt[2] : tgt[2]];
      } else if (abortTip && Number(abortTip[0]) >= 440) {
        pos = [Number(abortTip[0]), Number(abortTip[1]), Number(abortTip[2]) || 40.0];
      } else {
        continue;
      }

      // Deduplicate retries targeting the same physical stem (<= 85 mm XY of an uncut stem)
      let merged = null;
      for (let j = 0; j < stems.length; j++) {
        const st = stems[j];
        if (st.tCutS !== null) continue;
        const dAnchor = Math.hypot(pos[0] - st.posMm[0], pos[1] - st.posMm[1]);
        const dTgt =
          tgt && st.targetMm ? Math.hypot(tgt[0] - st.targetMm[0], tgt[1] - st.targetMm[1]) : Infinity;
        if (Math.min(dAnchor, dTgt) <= 85.0) {
          merged = st;
          break;
        }
      }

      if (!merged) {
        stems.push({
          stemIdx: stems.length + 1,
          posMm: pos,
          targetMm: tgt,
          cutIdxs: [ci],
          tCutS,
          cutDone: isLikelyCut,
        });
      } else {
        if (!merged.cutIdxs.includes(ci)) merged.cutIdxs.push(ci);
        if (isLikelyCut) {
          merged.posMm = pos;
          merged.tCutS = tCutS;
          merged.cutDone = true;
          if (tgt) merged.targetMm = tgt;
        }
      }
    }
    return stems;
  }

  // Build 2-part articulated celery stalk (rooted stub 0 -> cutZ + upper stalk pivot at y = cutZ)
  function buildStemActor(stemSpec) {
    const xM = stemSpec.posMm[0] / 1000.0;
    const zM = -stemSpec.posMm[1] / 1000.0;
    const cutZ = clamp((stemSpec.posMm[2] || 36.0) / 1000.0, 0.022, 0.135);
    const totalH = 0.215;
    const upperH = Math.max(0.06, totalH - cutZ);

    const root = new THREE.Group();
    root.name = `workspace_stem_${stemSpec.stemIdx}`;
    root.position.set(xM, 0, zM);

    const stalkLowerMat = new THREE.MeshStandardMaterial({
      color: 0x5c9134,
      roughness: 0.62,
      metalness: 0.04,
    });
    const stalkUpperMat = new THREE.MeshStandardMaterial({
      color: 0x6ea83d,
      roughness: 0.58,
      metalness: 0.04,
    });
    const cutFaceMat = new THREE.MeshStandardMaterial({
      color: 0xc5e084,
      roughness: 0.72,
      metalness: 0.02,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x3b3328,
      roughness: 0.88,
      metalness: 0.02,
    });

    // Planted base collar on bench
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.005, 14), collarMat);
    collar.position.y = 0.0025;
    root.add(collar);

    // Lower rooted stub (0 -> cutZ)
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0102, cutZ, 14), stalkLowerMat);
    stub.position.y = cutZ * 0.5;
    root.add(stub);

    const stubCutFace = new THREE.Mesh(new THREE.CircleGeometry(0.0080, 14), cutFaceMat);
    stubCutFace.rotation.x = -Math.PI / 2;
    stubCutFace.position.y = cutZ + 0.0004;
    root.add(stubCutFace);

    // Upper stalk pivot group (hinges & topples cleanly onto bench at t >= tCutS)
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, cutZ, 0);
    // Slight deterministic outward fall yaw per stem so felled stalks fan apart cleanly without crossing
    const fallYaw = stemSpec.stemIdx % 2 === 1 ? 0.32 : -0.28;
    upperPivot.rotation.order = "YXZ";
    root.add(upperPivot);

    const upperBody = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0082, upperH, 14), stalkUpperMat);
    upperBody.position.y = upperH * 0.5;
    upperPivot.add(upperBody);

    const upperTopFace = new THREE.Mesh(new THREE.CircleGeometry(0.0065, 14), cutFaceMat);
    upperTopFace.rotation.x = -Math.PI / 2;
    upperTopFace.position.y = upperH + 0.0003;
    upperPivot.add(upperTopFace);

    const upperBotFace = new THREE.Mesh(new THREE.CircleGeometry(0.0080, 14), cutFaceMat);
    upperBotFace.rotation.x = Math.PI / 2;
    upperBotFace.position.y = -0.0003;
    upperPivot.add(upperBotFace);

    // Floor target ring (highlights active stem in warm ochre)
    const ringGeo = new THREE.RingGeometry(0.022, 0.028, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x5d8d62,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.0022;
    root.add(ring);

    // Outer subtle highlight halo for active targeted stem
    const haloGeo = new THREE.RingGeometry(0.032, 0.036, 28);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xe6b655,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.y = 0.002;
    halo.visible = false;
    root.add(halo);

    // Compact stem index badge (#1, #2...) near base
    const badgeTex = makeStemBadgeTexture(`#${stemSpec.stemIdx}`);
    const badgeMat = new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false });
    const badge = new THREE.Sprite(badgeMat);
    badge.scale.set(0.044, 0.022, 1);
    badge.position.set(0.036, 0.020, 0.018);
    root.add(badge);

    function update(tSec, activeCutIdx) {
      const isSevered = stemSpec.tCutS !== null && tSec >= stemSpec.tCutS;
      const isTargeted = activeCutIdx > 0 && stemSpec.cutIdxs.includes(activeCutIdx);

      if (!isSevered) {
        upperPivot.position.set(0, cutZ, 0);
        upperPivot.rotation.set(0, 0, 0);
      } else {
        const dt = Math.max(0, tSec - stemSpec.tCutS);
        // Natural gravity-accelerated topple over 0.48s onto bench floor
        const p = clamp(dt / 0.48, 0, 1);
        const ease = p < 0.7 ? (p / 0.7) * (p / 0.7) * 0.88 : 0.88 + 0.12 * Math.sin(((p - 0.7) / 0.3) * (Math.PI * 0.5));
        upperPivot.rotation.set(0, fallYaw, -ease * (Math.PI * 0.49));
        // As stalk tips past 35 deg, its butt slides off the stub and rests flat on bench floor (y ~ 0.009)
        const drop = clamp((p - 0.25) / 0.75, 0, 1);
        const dropEase = drop * drop;
        upperPivot.position.set(0.012 * dropEase, cutZ * (1 - dropEase) + 0.009 * dropEase, 0);
      }

      if (isTargeted) {
        ringMat.color.setHex(0xd9a838);
        ringMat.opacity = 0.92;
        halo.visible = true;
      } else if (isSevered) {
        ringMat.color.setHex(0x4b6278);
        ringMat.opacity = 0.26;
        halo.visible = false;
      } else {
        ringMat.color.setHex(0x5d8d62);
        ringMat.opacity = 0.42;
        halo.visible = false;
      }
    }

    return { spec: stemSpec, root, update };
  }

  function createBenchTwinController() {
    let active = false;
    let hostMedia = null;
    let hostBar = null;
    let hostCaption = null;
    let callbacks = {};

    let renderer = null;
    let scene = null;
    let camera = null;
    let rafId = 0;
    let resizeObs = null;

    let measRig = null;
    let ghostRig = null;
    let glbLoaded = false;
    let benchOverhang = null;
    let stemsGroup = null;
    let stemActors = [];
    let measDot = null;
    let cmdDot = null;
    let errLine = null;
    let errLinePos = null;

    let videoEl = null;
    let canvasEl = null;

    const orbit = {
      theta: 0.62,
      phi: 1.12,
      radius: 0.86,
      target: new THREE.Vector3(0.40, 0.14, -0.04),
      dragging: false,
      lastX: 0,
      lastY: 0,
    };

    const state = {
      runs: [],
      runId: 78,
      runMeta: null,
      runJson: null,
      ticks: [],
      events: [], // [{ idx, t_s, kind, label }]
      tickIdx: 0,
      playing: false,
      speed: 1.0,
      showGhost: true,
      camSource: "tripod", // "tripod" | "wrist" (prefer tripod camera view when available!)
      lastFrameTs: 0,
      playTimeS: 0,
      loading: false,
      errorMsg: "",
    };

    function updateCamera() {
      if (!camera) return;
      orbit.phi = clamp(orbit.phi, 0.22, Math.PI * 0.49);
      orbit.radius = clamp(orbit.radius, 0.34, 1.85);
      const sinP = Math.sin(orbit.phi);
      camera.position.set(
        orbit.target.x + orbit.radius * sinP * Math.sin(orbit.theta),
        orbit.target.y + orbit.radius * Math.cos(orbit.phi),
        orbit.target.z + orbit.radius * sinP * Math.cos(orbit.theta)
      );
      camera.lookAt(orbit.target);
    }

    function extractEvents(ticks) {
      const ev = [];
      let prevPhase = "";
      let lastAlertT = -10;
      for (let i = 0; i < ticks.length; i++) {
        const tk = ticks[i];
        const ph = String(tk.phase || "");
        const t = Number(tk.t_s) || 0;
        if (ph !== prevPhase && (ph === "CUT" || ph === "ABORT" || ph === "APPROACH")) {
          ev.push({
            idx: i,
            t_s: t,
            kind: ph === "ABORT" ? "danger" : ph === "CUT" ? "cut" : "approach",
            label: `${ph} #${tk.cut_idx || ""}`.trim(),
          });
        }
        prevPhase = ph;

        const snagged = Boolean(tk.snag && tk.snag.tripped);
        const minV = minObjVal(tk.voltage_v, 6.0);
        const maxE = maxAbsErr(tk.q_err_deg);
        if ((snagged || minV <= 5.1 || maxE >= 15.0) && t - lastAlertT > 2.2) {
          lastAlertT = t;
          ev.push({
            idx: i,
            t_s: t,
            kind: "danger",
            label: snagged
              ? `SNAG: ${tk.snag.reason || tk.snag.joint}`
              : minV <= 5.1
              ? `Rail Sag ${minV.toFixed(1)}V`
              : `Lag ${maxE.toFixed(1)}°`,
          });
        }
      }
      return ev;
    }

    function findTickIdxForTime(tSec) {
      const ticks = state.ticks;
      if (!ticks.length) return 0;
      let lo = 0;
      let hi = ticks.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((ticks[mid].t_s || 0) < tSec) lo = mid + 1;
        else hi = mid;
      }
      if (lo > 0 && Math.abs((ticks[lo - 1].t_s || 0) - tSec) < Math.abs((ticks[lo].t_s || 0) - tSec)) {
        return lo - 1;
      }
      return lo;
    }

    let loadToken = 0;
    let glbToken = 0;
    let videoSeekTimer = 0;
    let pendingSeekTarget = null;

    function clearWorkspaceStems() {
      if (stemsGroup) {
        disposeSceneGraph(stemsGroup);
        while (stemsGroup.children.length) stemsGroup.remove(stemsGroup.children[0]);
      }
      stemActors = [];
    }

    function rebuildWorkspaceStems() {
      clearWorkspaceStems();
      if (!stemsGroup) return;
      const specs = extractWorkspaceStems(state.runJson, state.runMeta, state.ticks);
      for (let i = 0; i < specs.length; i++) {
        const actor = buildStemActor(specs[i]);
        stemsGroup.add(actor.root);
        stemActors.push(actor);
      }
    }

    function scheduleVideoSeek(targetSec, immediate = false) {
      if (!videoEl || videoEl.hidden || videoEl.readyState < 1) return;
      const clamped = clamp(targetSec, 0, Math.max(0.1, (videoEl.duration || 999) - 0.05));
      if (Math.abs((videoEl.currentTime || 0) - clamped) <= 0.14) return;
      pendingSeekTarget = clamped;
      const runSeek = () => {
        videoSeekTimer = 0;
        if (!active || !videoEl || videoEl.hidden || pendingSeekTarget === null) return;
        const t = pendingSeekTarget;
        pendingSeekTarget = null;
        try {
          if (typeof videoEl.fastSeek === "function" && !immediate) videoEl.fastSeek(t);
          else videoEl.currentTime = t;
        } catch (_) {}
      };
      if (immediate) {
        if (videoSeekTimer) { clearTimeout(videoSeekTimer); videoSeekTimer = 0; }
        runSeek();
      } else if (!videoSeekTimer) {
        videoSeekTimer = setTimeout(runSeek, 95);
      }
    }

    function applyTickVisuals(idx, syncVideo = false, coalescedVideo = false) {
      if (!state.ticks.length) return;
      state.tickIdx = clamp(idx, 0, state.ticks.length - 1);
      const tk = state.ticks[state.tickIdx];
      state.playTimeS = Number(tk.t_s) || 0;

      if (measRig) {
        measRig.applyPose(tk.q_meas_deg, tk.jaw_meas);
        measRig.applyServoColors(tk);
      }
      if (ghostRig) {
        ghostRig.root.visible = state.showGhost;
        if (state.showGhost) {
          ghostRig.applyPose(tk.q_cmd_deg, tk.jaw_cmd);
        }
      }

      // Real measured vs commanded Cartesian tip markers (exact chassis->Three transform: x, z, -y)
      const pm = Array.isArray(tk.p_meas_mm) ? tk.p_meas_mm : null;
      const pc = Array.isArray(tk.p_cmd_mm) ? tk.p_cmd_mm : null;
      if (measDot) {
        measDot.visible = Boolean(pm);
        if (pm) measDot.position.set(pm[0] / 1000, pm[2] / 1000, -pm[1] / 1000);
      }
      if (cmdDot) {
        cmdDot.visible = Boolean(pc && state.showGhost);
        if (pc) cmdDot.position.set(pc[0] / 1000, pc[2] / 1000, -pc[1] / 1000);
      }
      if (errLine && errLinePos) {
        const showErr = Boolean(pm && pc && state.showGhost);
        errLine.visible = showErr;
        if (showErr) {
          errLinePos[0] = pm[0] / 1000;
          errLinePos[1] = pm[2] / 1000;
          errLinePos[2] = -pm[1] / 1000;
          errLinePos[3] = pc[0] / 1000;
          errLinePos[4] = pc[2] / 1000;
          errLinePos[5] = -pc[1] / 1000;
          errLine.geometry.attributes.position.needsUpdate = true;
        }
      }

      // Update ALL physical workspace stems (standing vs cleanly severed & toppled at t >= tCutS)
      const curCutIdx = Number(tk.cut_idx) || 0;
      for (let i = 0; i < stemActors.length; i++) {
        stemActors[i].update(state.playTimeS, curCutIdx);
      }

      if (syncVideo && videoEl && videoEl.readyState >= 1) {
        // wrist_hud.mp4 starts with a 2.0s lead-in slate locked to tripod clock
        const leadIn = state.camSource === "wrist" ? 2.0 : 0.0;
        scheduleVideoSeek(state.playTimeS + leadIn, !coalescedVideo);
      }

      updateTelemetryDom(tk);
    }

    function updateTelemetryDom(tk) {
      if (!hostMedia || !tk) return;
      const maxT = state.ticks.length ? Number(state.ticks[state.ticks.length - 1].t_s) || 1 : 1;
      const scrub = hostMedia.querySelector("#bt-scrubber");
      if (scrub) {
        scrub.max = String(Math.max(0, state.ticks.length - 1));
        scrub.value = String(state.tickIdx);
      }

      const timeEl = hostMedia.querySelector("#bt-time-readout");
      if (timeEl) {
        timeEl.textContent = `${(Number(tk.t_s) || 0).toFixed(2)}s / ${maxT.toFixed(1)}s · Tick ${state.tickIdx + 1}/${state.ticks.length}`;
      }

      const phaseEl = hostMedia.querySelector("#bt-phase-pill");
      if (phaseEl) {
        const ph = String(tk.phase || "IDLE");
        phaseEl.textContent = `${ph}${tk.cut_idx ? ` · Cut #${tk.cut_idx}` : ""}`;
        phaseEl.className =
          "bt-phase-pill " +
          (ph === "ABORT" ? "is-danger" : ph === "CUT" ? "is-cut" : ph === "DONE" ? "is-ok" : "is-info");
      }

      const statusEl = hostMedia.querySelector("#bt-status-line");
      if (statusEl) {
        statusEl.textContent = tk.status || "Steady";
      }

      const minV = minObjVal(tk.voltage_v, 6.0);
      const maxTemp = maxObjVal(tk.temp_c, 20);
      const maxErr = maxAbsErr(tk.q_err_deg);
      const snagged = Boolean(tk.snag && tk.snag.tripped);

      const railEl = hostMedia.querySelector("#bt-kpi-rail");
      if (railEl) {
        railEl.textContent = `${minV.toFixed(1)} V`;
        railEl.className = "bt-kpi-val " + (minV <= 5.05 ? "is-danger" : minV <= 5.45 ? "is-warn" : "is-ok");
      }
      const tempEl = hostMedia.querySelector("#bt-kpi-temp");
      if (tempEl) {
        tempEl.textContent = `${maxTemp.toFixed(0)}°C`;
        tempEl.className = "bt-kpi-val " + (maxTemp >= 52 ? "is-danger" : maxTemp >= 36 ? "is-warn" : "is-ok");
      }
      const errEl = hostMedia.querySelector("#bt-kpi-err");
      if (errEl) {
        errEl.textContent = `${maxErr.toFixed(1)}°`;
        errEl.className = "bt-kpi-val " + (maxErr >= 12 ? "is-danger" : maxErr >= 4 ? "is-warn" : "is-ok");
      }
      const snagEl = hostMedia.querySelector("#bt-kpi-snag");
      if (snagEl) {
        snagEl.textContent = snagged ? tk.snag.reason || "TRIPPED" : "Clear";
        snagEl.className = "bt-kpi-val " + (snagged ? "is-danger" : "is-ok");
      }

      const rowsEl = hostMedia.querySelector("#bt-servo-rows");
      if (rowsEl) {
        const qm = tk.q_meas_deg || [];
        const qe = tk.q_err_deg || [];
        const loads = tk.load_pct || {};
        const temps = tk.temp_c || {};
        const volts = tk.voltage_v || {};
        let html = "";
        for (let i = 0; i < JOINT_NAMES.length; i++) {
          const name = JOINT_NAMES[i];
          const isJaw = i === 5;
          const meas = isJaw ? Number(tk.jaw_meas) : Number(qm[i]);
          const err = isJaw
            ? (Number(tk.jaw_meas) || 0) - (Number(tk.jaw_cmd) || 0)
            : Number(qe[i]);
          const load = Number(loads[name]) || 0;
          const temp = Number(temps[name]) || 0;
          const volt = Number(volts[name]) || 0;
          const sev = servoSeverity(temp, load, volt);
          const barW = clamp(Math.abs(load), 0, 100);
          html += `
            <div class="bt-servo-row is-${sev}">
              <span class="bt-s-name">${JOINT_SHORT[i]}</span>
              <span class="bt-s-ang">${Number.isFinite(meas) ? meas.toFixed(1) : "—"}${isJaw ? "" : "°"}</span>
              <span class="bt-s-err">${Number.isFinite(err) ? (err >= 0 ? "+" : "") + err.toFixed(1) : "0.0"}</span>
              <span class="bt-s-bar"><i style="width:${barW.toFixed(0)}%"></i></span>
              <span class="bt-s-meta">${temp.toFixed(0)}°C · ${volt.toFixed(1)}V</span>
            </div>
          `;
        }
        rowsEl.innerHTML = html;
      }
    }

    function setPlaying(nextPlay) {
      state.playing = Boolean(nextPlay);
      state.lastFrameTs = performance.now();
      if (videoEl) {
        videoEl.playbackRate = state.speed;
        if (state.playing) {
          videoEl.play().catch(() => {});
        } else {
          try { videoEl.pause(); } catch (_) {}
        }
      }
      const btn = hostMedia && hostMedia.querySelector("#bt-play-btn");
      if (btn) {
        btn.innerHTML = state.playing
          ? `<span class="gp-badge gp-a">A</span> Pause`
          : `<span class="gp-badge gp-a">A</span> Play`;
      }
    }

    function jumpEvent(delta) {
      if (!state.events.length) {
        applyTickVisuals(state.tickIdx + delta * 25, true);
        return;
      }
      const cur = state.tickIdx;
      if (delta > 0) {
        const next = state.events.find((e) => e.idx > cur + 2) || state.events[0];
        applyTickVisuals(next.idx, true);
      } else {
        for (let i = state.events.length - 1; i >= 0; i--) {
          if (state.events[i].idx < cur - 2) {
            applyTickVisuals(state.events[i].idx, true);
            return;
          }
        }
        applyTickVisuals(state.events[state.events.length - 1].idx, true);
      }
    }

    async function sendTickToAgy() {
      const tk = state.ticks[state.tickIdx];
      if (!tk) return;
      setPlaying(false);

      let snapPath = "";
      if (canvasEl && renderer && scene && camera) {
        try {
          renderer.render(scene, camera);
          const dataUrl = canvasEl.toDataURL("image/png");
          const resp = await fetch("/api/snapshot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dataUrl,
              label: `bench_run${String(state.runId).padStart(4, "0")}_t${Math.round((tk.t_s || 0) * 10)}`,
            }),
          });
          if (resp.ok) {
            const j = await resp.json();
            snapPath = j.absPath || "";
          }
        } catch (_) {}
      }

      const runTag = `run_${String(state.runId).padStart(4, "0")}`;
      const minV = minObjVal(tk.voltage_v, 6.0);
      const maxTemp = maxObjVal(tk.temp_c, 20);
      const maxErr = maxAbsErr(tk.q_err_deg);
      const snagTxt = tk.snag && tk.snag.tripped ? ` | SNAG: ${tk.snag.reason} (${tk.snag.joint})` : "";
      const prompt =
        `[Bench Replay Twin · ${runTag} · t=${(tk.t_s || 0).toFixed(2)}s · ${tk.phase || "IDLE"} Cut #${tk.cut_idx || 0}] ` +
        `status="${tk.status || ""}" | ` +
        `q_meas=${JSON.stringify((tk.q_meas_deg || []).map((v) => +Number(v).toFixed(1)))} ` +
        `q_cmd=${JSON.stringify((tk.q_cmd_deg || []).map((v) => +Number(v).toFixed(1)))} ` +
        `max_err=${maxErr.toFixed(1)}deg | jaw=${Number(tk.jaw_meas || 0).toFixed(1)}/${Number(tk.jaw_cmd || 0).toFixed(1)} | ` +
        `min_rail=${minV.toFixed(1)}V peak_temp=${maxTemp.toFixed(0)}C${snagTxt} | ` +
        `log: /home/sam/Crozier/bench_runs/${runTag}/ticks.jsonl` +
        (snapPath ? ` | twin_snapshot: ${snapPath}` : "") +
        ` — Analyse what is happening at this exact tick: `;

      if (typeof callbacks.onSendToAgy === "function") {
        callbacks.onSendToAgy(prompt);
      }
    }

    function isPublicBenchMode() {
      return Boolean(
        window.CROZIER_PUBLIC_MODE ||
          (typeof document !== "undefined" && document.body && document.body.classList.contains("public-mode")) ||
          (window.CrozierHQ && typeof window.CrozierHQ.isPublicMode === "function" && window.CrozierHQ.isPublicMode())
      );
    }

    function getBenchRunsBase() {
      return isPublicBenchMode() ? "./assets/showcase/bench_runs" : "/media/crozier/bench_runs";
    }

    function syncVideoSource() {
      if (!videoEl || !state.runMeta) return;
      const runTag = `run_${String(state.runId).padStart(4, "0")}`;
      const base = getBenchRunsBase();
      const hasWrist = Boolean(state.runMeta.has_wrist_hud_mp4);
      const hasTripod = Boolean(state.runMeta.has_tripod_mp4);
      if (state.camSource === "wrist" && !hasWrist && hasTripod) state.camSource = "tripod";
      if (state.camSource === "tripod" && !hasTripod && hasWrist) state.camSource = "wrist";

      const url =
        state.camSource === "tripod" && hasTripod
          ? `${base}/${runTag}/tripod.mp4`
          : hasWrist
          ? `${base}/${runTag}/wrist_hud.mp4`
          : hasTripod
          ? `${base}/${runTag}/tripod.mp4`
          : "";

      const noVid = hostMedia && hostMedia.querySelector("#bt-no-video");
      if (url) {
        if (videoEl.getAttribute("data-src") !== url) {
          videoEl.setAttribute("data-src", url);
          videoEl.src = url;
          videoEl.load();
        }
        videoEl.hidden = false;
        if (noVid) noVid.hidden = true;
      } else {
        videoEl.hidden = true;
        if (noVid) noVid.hidden = false;
      }
    }

    function renderEventPips() {
      const strip = hostMedia && hostMedia.querySelector("#bt-event-pips");
      if (!strip || !state.ticks.length) return;
      const denom = Math.max(1, state.ticks.length - 1);
      strip.innerHTML = state.events
        .slice(0, 60)
        .map((e) => {
          const left = ((e.idx / denom) * 100).toFixed(2);
          return `<button type="button" class="bt-pip is-${e.kind}" style="left:${left}%" data-idx="${e.idx}" title="${esc(e.label)} @ ${e.t_s.toFixed(1)}s"></button>`;
        })
        .join("");
      strip.querySelectorAll(".bt-pip").forEach((btn) => {
        btn.addEventListener("click", () => {
          setPlaying(false);
          applyTickVisuals(Number(btn.dataset.idx) || 0, true);
        });
      });
    }

    async function loadRun(runId) {
      state.loading = true;
      state.errorMsg = "";
      const myToken = ++loadToken;
      setPlaying(false);
      state.runId = Number(runId) || 78;
      state.runMeta = state.runs.find((r) => Number(r.run_id) === state.runId) || {
        run_id: state.runId,
        has_wrist_hud_mp4: false,
        has_tripod_mp4: false,
        pre_note: "",
      };
      state.runJson = null;
      renderBar();
      const statusEl = hostMedia && hostMedia.querySelector("#bt-status-line");
      if (statusEl) statusEl.textContent = `Loading run_${String(state.runId).padStart(4, "0")}/ticks.jsonl…`;

      const runTag = `run_${String(state.runId).padStart(4, "0")}`;
      const base = getBenchRunsBase();
      try {
        const [ticksRes, runJson] = await Promise.all([
          fetch(`${base}/${runTag}/ticks.jsonl`),
          fetch(`${base}/${runTag}/run.json`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        if (!active || myToken !== loadToken) return;
        if (!ticksRes.ok) throw new Error(`HTTP ${ticksRes.status}`);
        const text = await ticksRes.text();
        if (!active || myToken !== loadToken) return;
        state.runJson = runJson;
        state.ticks = parseJsonl(text);
        if (!state.ticks.length) throw new Error("Empty ticks.jsonl");
        state.events = extractEvents(state.ticks);
        rebuildWorkspaceStems();
        syncVideoSource();
        renderEventPips();
        // Start cleanly at the first CUT or APPROACH event so Sam sees real action right away
        const firstInteresting = state.events.find((e) => e.kind === "cut") || state.events[0];
        applyTickVisuals(firstInteresting ? firstInteresting.idx : 0, true);
        if (hostCaption && active && myToken === loadToken) {
          const note = state.runMeta.pre_note ? ` · ${state.runMeta.pre_note}` : "";
          const stemNote = stemActors.length ? ` · ${stemActors.length} physical stem${stemActors.length === 1 ? "" : "s"}` : "";
          hostCaption.textContent = isPublicBenchMode()
            ? `Run #${state.runId} (${state.ticks.length} real 50 Hz ticks${stemNote}) · Synced Tripod & Wrist Camera Replay · Drag to orbit · Toggle Cam: Tripod / Wrist HUD`
            : `Run #${state.runId} (${state.ticks.length} real 50 Hz ticks${stemNote}${note}) · Xbox: A Play · D-pad ±1/±10 ticks · LB/RB Events · LS Scrub · RS Orbit · R3 Ghost · X Tick→agy · Y Split`;
        }
      } catch (err) {
        if (!active || myToken !== loadToken) return;
        state.ticks = [];
        state.events = [];
        state.runJson = null;
        clearWorkspaceStems();
        state.errorMsg = `Could not load ${runTag}: ${err.message || err}`;
        if (statusEl) statusEl.textContent = state.errorMsg;
      } finally {
        if (active && myToken === loadToken) {
          state.loading = false;
          renderBar();
        }
      }
    }

    function renderBar() {
      if (!active || !hostBar) return;
      const isSplit = typeof callbacks.isSplit === "function" && callbacks.isSplit();
      const runOpts = state.runs
        .map((r) => {
          const id = Number(r.run_id);
          const cuts = Array.isArray(r.cuts) ? r.cuts.length : 0;
          const sel = id === state.runId ? " selected" : "";
          return `<option value="${esc(id)}"${sel}>Run #${esc(id)} · ${esc(cuts)} cuts · ${esc(r.tick_count || 0)} ticks</option>`;
        })
        .join("");

      const hasBoth =
        state.runMeta && state.runMeta.has_wrist_hud_mp4 && state.runMeta.has_tripod_mp4;

      hostBar.innerHTML = `
        <div class="reader-bar-title-wrap">
          <div class="reader-bar-kicker">Crozier Live Bench-Run Replay Twin · Exact Inverted SO-101 FK (ticks.jsonl)</div>
          <div class="reader-bar-title">SO-101 + Cutter v2.3 Ramp · Run #${esc(state.runId)}</div>
        </div>
        <div class="reader-bar-actions">
          ${state.runs.length ? `<label class="i3d-select-wrap"><select id="bt-run-sel" class="i3d-select">${runOpts}</select></label>` : ""}
          ${
            hasBoth
              ? `<button type="button" class="pill-action" id="bt-cam-btn">Cam: ${state.camSource === "tripod" ? "Tripod" : "Wrist HUD"}</button>`
              : ""
          }
          <button type="button" class="pill-action" id="bt-speed-btn">${esc(state.speed)}×</button>
          <button type="button" class="pill-action${state.showGhost ? " is-primary" : ""}" id="bt-ghost-btn">Cmd Ghost</button>
          ${isPublicBenchMode() ? "" : '<button type="button" class="pill-action" id="bt-send-btn"><span class="gp-badge gp-x">X</span> Tick→agy</button>'}
          ${isPublicBenchMode() ? "" : `<button type="button" class="pill-action${isSplit ? " is-primary" : ""}" id="bt-split-btn"><span class="gp-badge gp-y">Y</span> Split<span class="kb-only-hint"> [S]</span></button>`}
          <button type="button" class="pill-action is-primary" id="bt-close-btn"><span class="gp-badge gp-b">B</span> Close</button>
        </div>
      `;
      hostBar.hidden = false;

      const sel = hostBar.querySelector("#bt-run-sel");
      if (sel) {
        sel.addEventListener("change", () => loadRun(Number(sel.value)));
      }
      const speedBtn = hostBar.querySelector("#bt-speed-btn");
      if (speedBtn) {
        speedBtn.addEventListener("click", () => {
          const speeds = [1, 0.5, 0.25];
          const next = speeds[(speeds.indexOf(state.speed) + 1) % speeds.length];
          state.speed = next;
          if (videoEl) {
            try { videoEl.playbackRate = next; } catch (_) {}
          }
          renderBar();
        });
      }
      const camBtn = hostBar.querySelector("#bt-cam-btn");
      if (camBtn) {
        camBtn.addEventListener("click", () => {
          state.camSource = state.camSource === "wrist" ? "tripod" : "wrist";
          syncVideoSource();
          applyTickVisuals(state.tickIdx, true);
          renderBar();
        });
      }
      const ghostBtn = hostBar.querySelector("#bt-ghost-btn");
      if (ghostBtn) {
        ghostBtn.addEventListener("click", () => {
          state.showGhost = !state.showGhost;
          applyTickVisuals(state.tickIdx, false);
          renderBar();
        });
      }
      const sendBtn = hostBar.querySelector("#bt-send-btn");
      if (sendBtn) sendBtn.addEventListener("click", () => sendTickToAgy());
      const splitBtn = hostBar.querySelector("#bt-split-btn");
      if (splitBtn) {
        splitBtn.addEventListener("click", () => {
          if (typeof callbacks.onToggleSplit === "function") callbacks.onToggleSplit();
          renderBar();
        });
      }
      const closeBtn = hostBar.querySelector("#bt-close-btn");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          if (typeof callbacks.onClose === "function") callbacks.onClose();
        });
      }
    }

    function teardown() {
      active = false;
      loadToken += 1;
      glbToken += 1;
      glbLoaded = false;
      state.playing = false;
      state.runJson = null;
      if (videoSeekTimer) {
        clearTimeout(videoSeekTimer);
        videoSeekTimer = 0;
      }
      pendingSeekTarget = null;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (resizeObs) {
        try { resizeObs.disconnect(); } catch (_) {}
        resizeObs = null;
      }
      if (videoEl) {
        try { videoEl.pause(); videoEl.removeAttribute("src"); videoEl.load(); } catch (_) {}
        videoEl = null;
      }
      stemActors = [];
      if (scene) {
        disposeSceneGraph(scene);
        scene = null;
      }
      if (renderer) {
        try { renderer.forceContextLoss(); } catch (_) {}
        try { renderer.dispose(); } catch (_) {}
        renderer = null;
      }
      camera = null;
      measRig = null;
      ghostRig = null;
      benchOverhang = null;
      stemsGroup = null;
      measDot = null;
      cmdDot = null;
      errLine = null;
      errLinePos = null;
      canvasEl = null;
      hostMedia = null;
      hostBar = null;
      hostCaption = null;
    }

    function animate() {
      if (!active || !renderer || !scene || !camera) return;
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      if (state.playing && state.ticks.length) {
        const dt = Math.min(0.1, (now - (state.lastFrameTs || now)) / 1000);
        state.lastFrameTs = now;
        const maxT = Number(state.ticks[state.ticks.length - 1].t_s) || 1;
        // Prefer real video clock when playing so arm and pixels stay frame-locked
        const leadIn = state.camSource === "wrist" ? 2.0 : 0.0;
        let nextT = state.playTimeS + dt * state.speed;
        if (videoEl && !videoEl.hidden && !videoEl.paused && videoEl.readyState >= 2) {
          nextT = Math.max(0, videoEl.currentTime - leadIn);
        }
        if (nextT >= maxT) {
          applyTickVisuals(state.ticks.length - 1, false);
          setPlaying(false);
          renderer.render(scene, camera);
          return;
        }
        const nextIdx = findTickIdxForTime(nextT);
        if (nextIdx !== state.tickIdx) {
          applyTickVisuals(nextIdx, false);
        } else {
          state.playTimeS = nextT;
        }
      } else {
        state.lastFrameTs = now;
      }
      renderer.render(scene, camera);
    }

    function loadArticulatedGlb(myGlbToken) {
      if (!window.THREE || !window.THREE.GLTFLoader) return;
      const loader = new window.THREE.GLTFLoader();
      loader.load(
        SO101_GLB_URL,
        (gltf) => {
          // Strict zero-overhead guard: if closed before fetch finished, dispose immediately
          if (!active || myGlbToken !== glbToken || !scene) {
            if (gltf && gltf.scene) disposeSceneGraph(gltf.scene);
            return;
          }
          const measScene = gltf.scene;
          const ghostScene = gltf.scene.clone(true);
          measRig = bindGlbSo101Rig(measScene, false);
          ghostRig = bindGlbSo101Rig(ghostScene, true);
          scene.add(measRig.root);
          scene.add(ghostRig.root);
          glbLoaded = true;
          if (state.ticks.length) {
            applyTickVisuals(state.tickIdx, false);
          } else {
            measRig.applyPose([0, 0, 0, 0, -90], 6.8);
            ghostRig.root.visible = false;
          }
        },
        undefined,
        (err) => {
          if (active && myGlbToken === glbToken) {
            console.warn("CrozierBenchTwin GLB load failed:", err);
          }
        }
      );
    }

    function initScene(stageEl) {
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x132234);

      const w = Math.max(320, stageEl.clientWidth || 640);
      const h = Math.max(260, stageEl.clientHeight || 420);
      camera = new THREE.PerspectiveCamera(40, w / h, 0.015, 12);
      orbit.theta = 0.62;
      orbit.phi = 1.12;
      orbit.radius = 0.86;
      orbit.target.set(0.40, 0.14, -0.04);
      updateCamera();

      renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      canvasEl = renderer.domElement;
      canvasEl.className = "bt-canvas";
      stageEl.appendChild(canvasEl);

      // Warm Cotswold workshop studio lighting
      scene.add(new THREE.HemisphereLight(0xf6eedf, 0x1d2c3f, 0.98));
      const key = new THREE.DirectionalLight(0xfff1d6, 1.25);
      key.position.set(1.1, 1.8, 1.0);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xd9e6f4, 0.45);
      fill.position.set(0.7, 0.5, -1.2);
      scene.add(fill);
      const rim = new THREE.DirectionalLight(0x8bb9dc, 0.48);
      rim.position.set(-1.1, 0.9, -0.8);
      scene.add(rim);

      // Millimeter workbench floor grid (50 mm squares, covering overhang + full stem workspace)
      const grid = new THREE.GridHelper(1.2, 24, 0x3a5470, 0x22364c);
      grid.position.set(0.38, 0.0, -0.04);
      scene.add(grid);

      // Chassis-origin reach arcs (450 mm retract floor in warm ochre, 600 mm outer cut reach)
      [0.45, 0.60].forEach((r, idx) => {
        const ringGeo = new THREE.RingGeometry(r - 0.002, r + 0.002, 56, 1, -Math.PI * 0.35, Math.PI * 0.7);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: idx === 0 ? 0xc69d4b : 0x4b6a8a,
          transparent: true,
          opacity: idx === 0 ? 0.55 : 0.38,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 0.001;
        scene.add(ring);
      });

      // Subtle inverted bench-edge overhang at exact real MOUNT_H = 280 mm
      benchOverhang = buildBenchOverhang();
      scene.add(benchOverhang);

      // Multi-stem workspace container (populated from run.json + ticks.jsonl)
      stemsGroup = new THREE.Group();
      stemsGroup.name = "workspace_stems";
      scene.add(stemsGroup);

      // Compact p_meas_mm (warm brass) & p_cmd_mm (cyanotype) tip markers + error vector
      measDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.0052, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xe6b655 })
      );
      measDot.visible = false;
      scene.add(measDot);

      cmdDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.0046, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0x5ec2b7, transparent: true, opacity: 0.78 })
      );
      cmdDot.visible = false;
      scene.add(cmdDot);

      errLinePos = new Float32Array(6);
      const errGeo = new THREE.BufferGeometry();
      errGeo.setAttribute("position", new THREE.BufferAttribute(errLinePos, 3));
      errLine = new THREE.Line(errGeo, new THREE.LineBasicMaterial({ color: 0xdf6a48 }));
      errLine.visible = false;
      scene.add(errLine);

      // Lazy-load real articulated SO-101 + Cutter v2.3 Ramp GLB ONLY on open()
      const myGlbToken = ++glbToken;
      loadArticulatedGlb(myGlbToken);

      // Pointer orbit + wheel zoom
      canvasEl.addEventListener("pointerdown", (e) => {
        orbit.dragging = true;
        orbit.lastX = e.clientX;
        orbit.lastY = e.clientY;
        canvasEl.setPointerCapture(e.pointerId);
      });
      canvasEl.addEventListener("pointermove", (e) => {
        if (!orbit.dragging) return;
        const dx = e.clientX - orbit.lastX;
        const dy = e.clientY - orbit.lastY;
        orbit.lastX = e.clientX;
        orbit.lastY = e.clientY;
        orbit.theta -= dx * 0.009;
        orbit.phi -= dy * 0.009;
        updateCamera();
      });
      canvasEl.addEventListener("pointerup", () => {
        orbit.dragging = false;
      });
      canvasEl.addEventListener("pointercancel", () => {
        orbit.dragging = false;
      });
      canvasEl.addEventListener("lostpointercapture", () => {
        orbit.dragging = false;
      });
      canvasEl.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          orbit.radius *= e.deltaY > 0 ? 1.08 : 0.92;
          updateCamera();
        },
        { passive: false }
      );

      if (typeof ResizeObserver === "function") {
        resizeObs = new ResizeObserver(() => {
          if (!renderer || !camera || !stageEl) return;
          const nw = Math.max(240, stageEl.clientWidth || 560);
          const nh = Math.max(220, stageEl.clientHeight || 380);
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh);
        });
        resizeObs.observe(stageEl);
      }
    }

    return {
      isActive: () => active,
      open(mediaEl, barEl, captionEl, opts = {}) {
        teardown();
        active = true;
        const openToken = ++loadToken;
        state.ticks = [];
        state.events = [];
        state.runJson = null;
        state.tickIdx = 0;
        state.playTimeS = 0;
        state.speed = 1;
        hostMedia = mediaEl;
        hostBar = barEl;
        hostCaption = captionEl;
        callbacks = opts || {};

        hostMedia.innerHTML = `
          <div class="bt-shell">
            <div class="bt-main-grid">
              <div class="bt-stage-col">
                <div class="bt-stage" id="bt-stage">
                  <div class="bt-legend">
                    <span class="bt-leg-item"><i style="background:#a5aeb8"></i> Inverted SO-101 (q_meas)</span>
                    <span class="bt-leg-item"><i style="background:#5ec2b7"></i> Commanded Ghost</span>
                    <span class="bt-leg-item"><i style="background:#c95238"></i> Servo Warn/Alert</span>
                    <span class="bt-leg-item"><i style="background:#6ea83d"></i> Workspace Stems</span>
                  </div>
                </div>
              </div>
              <div class="bt-side-col">
                <div class="bt-video-box">
                  <video id="bt-video" class="bt-video" muted playsinline preload="metadata"></video>
                  <div id="bt-no-video" class="bt-no-video" hidden>No synchronised MP4 for this run</div>
                </div>
                <div class="bt-tel-card">
                  <div class="bt-tel-head">
                    <span id="bt-phase-pill" class="bt-phase-pill is-info">LOADING…</span>
                    <span id="bt-status-line" class="bt-status-line">Fetching runs_index.jsonl…</span>
                  </div>
                  <div class="bt-kpi-strip">
                    <div class="bt-kpi"><span>Min Rail</span><strong id="bt-kpi-rail" class="bt-kpi-val">—</strong></div>
                    <div class="bt-kpi"><span>Peak Temp</span><strong id="bt-kpi-temp" class="bt-kpi-val">—</strong></div>
                    <div class="bt-kpi"><span>Max Δ°</span><strong id="bt-kpi-err" class="bt-kpi-val">—</strong></div>
                    <div class="bt-kpi"><span>Snag</span><strong id="bt-kpi-snag" class="bt-kpi-val">Clear</strong></div>
                  </div>
                  <div class="bt-servo-head">
                    <span>Joint</span><span>Meas</span><span>Err</span><span>Load %</span><span>Temp · Rail</span>
                  </div>
                  <div id="bt-servo-rows" class="bt-servo-rows"></div>
                </div>
              </div>
            </div>
            <div class="bt-transport">
              <button type="button" class="pill-action" id="bt-prev-ev"><span class="gp-badge gp-bumper">LB</span> Prev Event</button>
              <button type="button" class="pill-action is-primary" id="bt-play-btn"><span class="gp-badge gp-a">A</span> Play</button>
              <button type="button" class="pill-action" id="bt-next-ev">Next Event <span class="gp-badge gp-bumper">RB</span></button>
              <div class="bt-scrub-wrap">
                <div id="bt-event-pips" class="bt-event-pips"></div>
                <input type="range" id="bt-scrubber" class="bt-scrubber" min="0" max="100" value="0" aria-label="Bench run timeline" />
              </div>
              <span id="bt-time-readout" class="bt-time-readout">0.00s</span>
            </div>
          </div>
        `;

        const stageEl = hostMedia.querySelector("#bt-stage");
        videoEl = hostMedia.querySelector("#bt-video");
        if (videoEl) {
          videoEl.addEventListener("loadedmetadata", () => {
            if (active && state.ticks.length) {
              try { videoEl.playbackRate = state.speed; } catch (_) {}
              applyTickVisuals(state.tickIdx, true, false);
            }
          });
          videoEl.addEventListener("error", () => {
            if (!active || !hostMedia) return;
            videoEl.hidden = true;
            const noVid = hostMedia.querySelector("#bt-no-video");
            if (noVid) noVid.hidden = false;
          });
        }
        initScene(stageEl);
        renderBar();

        const playBtn = hostMedia.querySelector("#bt-play-btn");
        if (playBtn) playBtn.addEventListener("click", () => setPlaying(!state.playing));
        const prevBtn = hostMedia.querySelector("#bt-prev-ev");
        if (prevBtn) prevBtn.addEventListener("click", () => { setPlaying(false); jumpEvent(-1); });
        const nextBtn = hostMedia.querySelector("#bt-next-ev");
        if (nextBtn) nextBtn.addEventListener("click", () => { setPlaying(false); jumpEvent(1); });
        const scrub = hostMedia.querySelector("#bt-scrubber");
        if (scrub) {
          scrub.addEventListener("input", () => {
            setPlaying(false);
            applyTickVisuals(Number(scrub.value) || 0, true);
          });
        }

        animate();

        // Fetch real runs_index.jsonl and load the requested or latest telemetry run
        fetch(`${getBenchRunsBase()}/runs_index.jsonl`)
          .then((r) => (r.ok ? r.text() : ""))
          .then((txt) => {
            if (!active || openToken !== loadToken) return;
            const all = parseJsonl(txt)
              .filter((r) => Number(r.tick_count) > 0)
              .sort((a, b) => Number(b.run_id) - Number(a.run_id));
            state.runs = all;
            const targetId = opts.runId || (all[0] && all[0].run_id) || 78;
            loadRun(targetId);
          })
          .catch(() => {
            if (active && openToken === loadToken) loadRun(opts.runId || 78);
          });
      },
      close() {
        teardown();
      },
      togglePlay() {
        setPlaying(!state.playing);
      },
      jumpEvent(delta) {
        setPlaying(false);
        jumpEvent(delta);
      },
      stepTicks(delta) {
        if (!state.ticks.length) return;
        setPlaying(false);
        applyTickVisuals(state.tickIdx + Math.trunc(delta), true, true);
      },
      scrubBy(ticksDelta) {
        if (!state.ticks.length) return;
        setPlaying(false);
        applyTickVisuals(state.tickIdx + Math.round(ticksDelta), true, true);
      },
      seekTime(tSec) {
        if (!state.ticks.length) return;
        setPlaying(false);
        applyTickVisuals(findTickIdxForTime(Number(tSec) || 0), true, false);
      },
      selectRun(runId) {
        if (active) return loadRun(runId);
      },
      orbitBy(dTheta, dPhi, dRadius = 0) {
        orbit.theta += dTheta;
        orbit.phi += dPhi;
        orbit.radius += dRadius;
        updateCamera();
      },
      toggleGhost() {
        state.showGhost = !state.showGhost;
        applyTickVisuals(state.tickIdx, false);
        renderBar();
      },
      sendTickToAgy() {
        sendTickToAgy();
      },
      getDebugMetrics() {
        const tk = state.ticks[state.tickIdx] || null;
        let tipWorldMm = null;
        let tipErrMm = null;
        if (active && scene && measRig && measRig.tipMarker) {
          scene.updateMatrixWorld(true);
          const v = new THREE.Vector3();
          measRig.tipMarker.getWorldPosition(v);
          tipWorldMm = [v.x * 1000, -v.z * 1000, v.y * 1000];
          if (tk && Array.isArray(tk.p_meas_mm)) {
            const pm = tk.p_meas_mm;
            tipErrMm = Math.hypot(
              tipWorldMm[0] - Number(pm[0]),
              tipWorldMm[1] - Number(pm[1]),
              tipWorldMm[2] - Number(pm[2])
            );
          }
        }
        return {
          active,
          glbLoaded,
          runId: state.runId,
          tickCount: state.ticks.length,
          tickIdx: state.tickIdx,
          t_s: tk ? Number(tk.t_s) : null,
          phase: tk ? tk.phase : null,
          cut_idx: tk ? tk.cut_idx : null,
          pMeasMm: tk && Array.isArray(tk.p_meas_mm) ? tk.p_meas_mm : null,
          tipWorldMm,
          tipErrMm,
          stemCount: stemActors.length,
          stems: stemActors.map((a) => ({
            stemIdx: a.spec.stemIdx,
            posMm: a.spec.posMm,
            cutIdxs: a.spec.cutIdxs,
            tCutS: a.spec.tCutS,
            severed: a.spec.tCutS !== null && state.playTimeS >= a.spec.tCutS,
          })),
          rendererTriangles: renderer ? renderer.info.render.triangles : 0,
          rendererCalls: renderer ? renderer.info.render.calls : 0,
        };
      },
    };
  }

  window.CrozierBenchTwin = createBenchTwinController();
})();
