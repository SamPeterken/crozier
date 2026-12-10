/* Crozier · Cotswold Barn HQ
   Room 6: The Fabrication Bay (East Timber-and-Concrete Lean-To off Foundry Studio)
   Footprint: x in [+12.4, +18.6], z in [-9.5, +3.6]
   6 Grounded Real-Data Stations (incl. Celery Trials & 3D Arm-Ghost Bench) + Ambient Brass Barometer.
   Zero dynamic shadow lights, shared geometries & InstancedMesh batching throughout. */

(function () {
  function drawSignPlate(title, subtitle, accent = "#d4a644") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#18283a";
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = accent;
    ctx.font = "600 18px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(subtitle.toUpperCase(), 256, 44);

    ctx.fillStyle = "#f5f0e4";
    ctx.font = "700 32px Georgia, serif";
    ctx.fillText(title, 256, 88);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawCuttingMatTex() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1e3a34";
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = "rgba(218, 232, 222, 0.22)";
    ctx.lineWidth = 1;
    for (let i = 32; i < 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 20);
      ctx.lineTo(i, 492);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(20, i);
      ctx.lineTo(492, i);
      ctx.stroke();
    }

    // Highlighted central 180 x 180 mm A1 mini print zone (matched to 0.40m cube at 2.2× display scale!)
    ctx.strokeStyle = "#d9ae35";
    ctx.lineWidth = 5;
    // Mat is 1.18m x 0.78m -> 0.40m cube maps to 174px x 262px centered at (256, 256)
    ctx.strokeRect(256 - 87, 256 - 131, 174, 262);

    ctx.fillStyle = "#f4edd9";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("BAMBU LAB A1 MINI · 180 × 180 × 180 MM", 256, 60);
    ctx.font = "600 17px monospace";
    ctx.fillStyle = "#9fd4b6";
    ctx.fillText("2.2× DISPLAY SCALE · OPEN INSPECTOR FOR 1:1 CHECK", 256, 468);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawPlywoodSheetTex(label, sub) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#d8ba8c";
    ctx.fillRect(0, 0, 512, 512);
    // Subtle wood grain lines
    ctx.strokeStyle = "rgba(130, 92, 48, 0.16)";
    ctx.lineWidth = 2;
    for (let y = 12; y < 512; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + ((y % 32) - 16) * 0.25, 340, y - 4, 512, y);
      ctx.stroke();
    }
    // Nested CNC/jig-saw cut paths (cyanotype ink)
    ctx.strokeStyle = "#163b64";
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 36, 260, 210);
    ctx.strokeRect(306, 36, 178, 210);
    ctx.strokeRect(28, 266, 140, 210);
    ctx.strokeRect(186, 266, 140, 210);
    ctx.strokeRect(344, 266, 140, 210);

    // Wheel-well arches on deck panel
    ctx.beginPath();
    ctx.arc(158, 142, 48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#143d6b";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillText(label, 38, 72);
    ctx.font = "600 16px monospace";
    ctx.fillText(sub, 38, 100);
    ctx.fillText("12 mm BIRCH PLY · MULE CHASSIS", 38, 232);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawSignOffFolioTex(stepNum, title, lines, accentHex) {
    const c = document.createElement("canvas");
    c.width = 384;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#f4f0e6";
    ctx.fillRect(0, 0, 384, 512);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 384, 56);

    ctx.fillStyle = "#faf8f2";
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.fillText(stepNum, 22, 35);

    ctx.fillStyle = "#143450";
    ctx.font = "700 26px Georgia, serif";
    ctx.fillText(title, 22, 102);

    ctx.strokeStyle = "rgba(20, 52, 80, 0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 118);
    ctx.lineTo(362, 118);
    ctx.stroke();

    ctx.font = "600 17px system-ui, sans-serif";
    let y = 156;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = "#22394e";
      ctx.fillText(lines[i], 22, y);
      y += 42;
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawKraftCeleryMatTex() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 384;
    const ctx = c.getContext("2d");

    // Warm brown kraft paper cutting mat base with subtle fibrous paper grain
    ctx.fillStyle = "#b88f5e";
    ctx.fillRect(0, 0, 512, 384);
    for (let i = 0; i < 340; i++) {
      const x = (i * 83) % 512;
      const y = (i * 139) % 384;
      const w = 14 + (i % 34);
      ctx.fillStyle = i % 2 === 0 ? "rgba(246, 224, 186, 0.08)" : "rgba(74, 48, 22, 0.075)";
      ctx.fillRect(x, y, w, 2);
    }

    // Subtle masking-tape corner tabs holding the kraft sheet to the oak bench
    ctx.fillStyle = "rgba(232, 220, 192, 0.72)";
    [
      [0, 0, 42, 16],
      [470, 0, 42, 16],
      [0, 368, 42, 16],
      [470, 368, 42, 16],
    ].forEach(([tx, ty, tw, th]) => ctx.fillRect(tx, ty, tw, th));

    // Faint cyanotype calibration grid & strike-zone arc
    ctx.strokeStyle = "rgba(20, 48, 72, 0.24)";
    ctx.lineWidth = 1;
    for (let gx = 48; gx < 512; gx += 42) {
      ctx.beginPath();
      ctx.moveTo(gx, 24);
      ctx.lineTo(gx, 360);
      ctx.stroke();
    }
    for (let gy = 48; gy < 384; gy += 42) {
      ctx.beginPath();
      ctx.moveTo(24, gy);
      ctx.lineTo(488, gy);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(22, 78, 112, 0.48)";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(178, 192, 168, -0.78, 0.78);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 Matte-black ArUco / AprilTag-style corner calibration fiducials
    const drawMarker = (mx, my, seed) => {
      ctx.fillStyle = "#f4efe4";
      ctx.fillRect(mx - 4, my - 4, 44, 44);
      ctx.fillStyle = "#14181d";
      ctx.fillRect(mx, my, 36, 36);
      ctx.fillStyle = "#f4efe4";
      for (let r = 0; r < 4; r++) {
        for (let col = 0; col < 4; col++) {
          if (((seed + r * 3 + col * 5) % 3) === 0) {
            ctx.fillRect(mx + 6 + col * 6, my + 6 + r * 6, 6, 6);
          }
        }
      }
    };
    drawMarker(20, 20, 1);
    drawMarker(456, 20, 2);
    drawMarker(20, 328, 3);
    drawMarker(456, 328, 4);

    // Dark punched paper collars at the 5 celery stalk sockets (mapped from mat UV)
    // Mat spans x: [-0.46, +0.26] (0.72m), z: [-0.26, +0.30] (0.56m)
    const sockets = [
      [0.10, -0.16, "S1"],
      [0.14, -0.01, "S2"],
      [0.08, 0.17, "S3"],
      [-0.08, -0.17, "S4"],
      [-0.14, 0.10, "S5 · CUT"],
    ];
    sockets.forEach(([sx, sz, lbl]) => {
      const u = ((sx - -0.46) / 0.72) * 512;
      const v = ((sz - -0.26) / 0.56) * 384;
      ctx.fillStyle = "rgba(38, 25, 14, 0.65)";
      ctx.beginPath();
      ctx.arc(u, v, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(24, 52, 74, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(u, v, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#2b1d10";
      ctx.font = "700 12px monospace";
      ctx.fillText(lbl, u + 16, v + 4);
    });

    // Crisp stencil label along rear edge
    ctx.fillStyle = "#261a0e";
    ctx.font = "700 16px monospace";
    ctx.textAlign = "center";
    ctx.fillText("CROZIER · LIVING-ROOM CELERY TRIAL MAT · 1:1 WORKSPACE", 256, 356);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawCeleryTelemetryTex() {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 400;
    const ctx = c.getContext("2d");

    // Deep cyanotype slate monitor backdrop
    ctx.fillStyle = "#0d1b2a";
    ctx.fillRect(0, 0, 640, 400);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, 628, 388);

    // Top telemetry header bar
    ctx.fillStyle = "#142c44";
    ctx.fillRect(8, 8, 624, 46);
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(28, 31, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4efe4";
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("LIVE CELERY TRIALS · 3D ARM GHOST", 44, 38);
    ctx.fillStyle = "#d9ae35";
    ctx.font = "700 15px monospace";
    ctx.textAlign = "right";
    ctx.fillText("CROZIER · 50 Hz", 616, 36);

    // Left panel: Simulated Wrist Camera HUD
    ctx.fillStyle = "#12211c";
    ctx.fillRect(18, 68, 250, 258);
    ctx.strokeStyle = "rgba(94, 234, 212, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(18, 68, 250, 258);

    // Subtle kraft-paper tint at bottom of wrist cam frame + vertical green celery stalk
    ctx.fillStyle = "rgba(184, 143, 94, 0.34)";
    ctx.fillRect(20, 215, 246, 109);
    ctx.fillStyle = "#6ea83d";
    ctx.fillRect(130, 102, 24, 178);
    ctx.fillStyle = "#8bc952";
    ctx.fillRect(136, 102, 7, 178);

    // Cyanotype target detection bounding box + orange cutter jaw chevron
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 2;
    ctx.strokeRect(114, 134, 56, 114);
    ctx.strokeStyle = "#e8742a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(96, 206);
    ctx.lineTo(124, 194);
    ctx.moveTo(188, 206);
    ctx.lineTo(160, 194);
    ctx.stroke();

    ctx.fillStyle = "#5eead4";
    ctx.font = "700 14px monospace";
    ctx.textAlign = "left";
    ctx.fillText("TRIPOD CAM · RUN #78", 28, 90);
    ctx.fillStyle = "#f5f0e4";
    ctx.fillText("LIVE BENCH CUT · 1080p", 28, 314);

    // Right panel: 6-DOF Joint Trace (Measured Ochre vs Commanded Cyanotype Ghost)
    ctx.fillStyle = "#102235";
    ctx.fillRect(284, 68, 338, 174);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(284, 68, 338, 174);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1;
    for (let gx = 324; gx < 620; gx += 48) {
      ctx.beginPath(); ctx.moveTo(gx, 70); ctx.lineTo(gx, 240); ctx.stroke();
    }
    for (let gy = 104; gy < 240; gy += 36) {
      ctx.beginPath(); ctx.moveTo(286, gy); ctx.lineTo(620, gy); ctx.stroke();
    }

    ctx.fillStyle = "#9fd8f5";
    ctx.font = "700 13px monospace";
    ctx.fillText("JOINT TRACE · REAL (OCHRE) vs GHOST (CYAN)", 296, 89);

    // Commanded Ghost trace (cyan, phase-leading)
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= 310; x += 6) {
      const y = 166 + Math.sin(x * 0.036 + 0.7) * 44;
      if (x === 0) ctx.moveTo(298 + x, y);
      else ctx.lineTo(298 + x, y);
    }
    ctx.stroke();

    // Measured Real SO-101 trace (warm ochre)
    ctx.strokeStyle = "#e0aa3e";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    for (let x = 0; x <= 310; x += 6) {
      const y = 166 + Math.sin(x * 0.036) * 41;
      if (x === 0) ctx.moveTo(298 + x, y);
      else ctx.lineTo(298 + x, y);
    }
    ctx.stroke();

    // Status pills below joint plot
    const chips = [
      ["ARM", "SO-101 6-DOF", "#d9ae35"],
      ["HEAD", "CUTTER v2.3", "#e8742a"],
      ["GHOST", "CYAN LEAD", "#5eead4"],
    ];
    chips.forEach(([k, v, col], idx) => {
      const bx = 284 + idx * 115;
      ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
      ctx.fillRect(bx, 254, 108, 72);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, 254, 108, 72);
      ctx.fillStyle = col;
      ctx.font = "700 12px monospace";
      ctx.fillText(k, bx + 10, 276);
      ctx.fillStyle = "#f4efe4";
      ctx.font = "700 14px system-ui, sans-serif";
      ctx.fillText(v, bx + 10, 306);
    });

    // Bottom interaction footer
    ctx.fillStyle = "#17344f";
    ctx.fillRect(18, 340, 604, 42);
    ctx.fillStyle = "#5eead4";
    ctx.font = "700 16px monospace";
    ctx.textAlign = "center";
    ctx.fillText("CLICK / [E] / XBOX [A] · OPEN LIVE BENCH-RUN REPLAY TWIN", 320, 367);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    // Upgrade left monitor inset with real Run #78 Tripod Camera frame once loaded
    try {
      const tripodImg = new Image();
      tripodImg.crossOrigin = "anonymous";
      tripodImg.onload = () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(19, 69, 248, 256);
        ctx.clip();
        ctx.drawImage(tripodImg, 19, 69, 248, 256);
        const topGrad = ctx.createLinearGradient(0, 69, 0, 108);
        topGrad.addColorStop(0, "rgba(10, 20, 30, 0.82)");
        topGrad.addColorStop(1, "rgba(10, 20, 30, 0)");
        ctx.fillStyle = topGrad;
        ctx.fillRect(19, 69, 248, 39);
        const botGrad = ctx.createLinearGradient(0, 290, 0, 325);
        botGrad.addColorStop(0, "rgba(10, 20, 30, 0)");
        botGrad.addColorStop(1, "rgba(10, 20, 30, 0.86)");
        ctx.fillStyle = botGrad;
        ctx.fillRect(19, 290, 248, 35);
        ctx.fillStyle = "#5eead4";
        ctx.font = "700 13px monospace";
        ctx.textAlign = "left";
        ctx.fillText("TRIPOD CAM · RUN #78", 28, 89);
        ctx.fillStyle = "#f5f0e4";
        ctx.fillText("SO-101 · CELERY BENCH", 28, 315);
        ctx.restore();
        ctx.strokeStyle = "rgba(94, 234, 212, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(18, 68, 250, 258);
        tex.needsUpdate = true;
      };
      tripodImg.src = "./assets/art/celery_tripod_monitor.jpg";
    } catch (_) {}

    return tex;
  }

  function createConcreteFloorMat() {
    const T = window.CrozierTextures;
    if (T && typeof T.loadPBRSet === "function") {
      const pbr = T.loadPBRSet("slateFloor", 3.4, 6.8);
      if (pbr && pbr.map) {
        return new THREE.MeshStandardMaterial({
          map: pbr.map,
          normalMap: pbr.normalMap || null,
          normalScale: new THREE.Vector2(0.88, 0.88),
          roughnessMap: pbr.roughnessMap || null,
          color: 0xa49e92,
          roughness: 0.72,
          metalness: 0.04,
          envMapIntensity: 0.98,
        });
      }
    }
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#8a857b";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 420; i++) {
      const x = (i * 97) % 512;
      const y = (i * 193) % 512;
      const r = 8 + (i % 26);
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,250,240,0.035)" : "rgba(40,36,30,0.04)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(42, 38, 34, 0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 255, 255);
    ctx.strokeRect(256, 256, 255, 255);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.5, 6.5);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.04, envMapIntensity: 0.88 });
  }

  function placeFabWorkshopProp(parent, url, { x = 0, y = 0, z = 0, rotY = 0, targetHeight = 0.22, maxSpan = 0.45 } = {}) {
    if (!url || !window.THREE || !window.THREE.GLTFLoader) return;
    const loader = new window.THREE.GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (!gltf || !gltf.scene) return;
        const model = gltf.scene;
        model.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        rawBox.getSize(size);
        let sc = targetHeight / Math.max(size.y, 0.001);
        const horiz = Math.max(size.x, size.z, 0.001);
        if (maxSpan && horiz * sc > maxSpan) sc = maxSpan / horiz;
        model.scale.multiplyScalar(sc);
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const ctr = new THREE.Vector3();
        box.getCenter(ctr);
        model.position.set(-ctr.x, -box.min.y, -ctr.z);
        model.traverse((ch) => {
          if (ch.isMesh) {
            ch.castShadow = false;
            ch.receiveShadow = true;
            if (ch.material) {
              const ms = Array.isArray(ch.material) ? ch.material : [ch.material];
              ms.forEach((m) => {
                if (m.map) m.map.anisotropy = 4;
                if (m.normalMap) m.normalMap.anisotropy = 2;
                if (m.roughnessMap) m.roughnessMap.anisotropy = 1;
                if ("envMapIntensity" in m) m.envMapIntensity = 1.08;
              });
            }
          }
        });
        const holder = new THREE.Group();
        holder.position.set(x, y, z);
        holder.rotation.y = rotY;
        holder.add(model);
        parent.add(holder);
      },
      undefined,
      () => {}
    );
  }

  function parseCsvSimple(text) {
    const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return [];
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const cols = [];
      let cur = "";
      let inQ = false;
      for (let j = 0; j < line.length; j++) {
        const ch = line[j];
        if (ch === '"') {
          inQ = !inQ;
        } else if (ch === "," && !inQ) {
          cols.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cols.push(cur.trim());
      if (cols.length >= 6) {
        const parsedQty = Number(cols[2]);
        rows.push({
          group: cols[0],
          sku: cols[1],
          qty: Number.isFinite(parsedQty) ? parsedQty : 0,
          status: cols[3],
          role: cols[4],
          spec: cols[5],
          safety: cols[6] || "",
        });
      }
    }
    return rows;
  }

  function attach({ scene, materials, registerInteractable, addContactShadow, addBoxCollider }) {
    const matStone = materials.matStone || new THREE.MeshStandardMaterial({ color: 0xcab998, roughness: 0.88 });
    const matStoneDressed =
      materials.matStoneDressed || new THREE.MeshStandardMaterial({ color: 0xd6c3a1, roughness: 0.84 });
    const matZinc =
      materials.matZinc || new THREE.MeshStandardMaterial({ color: 0x383e44, roughness: 0.52, metalness: 0.58 });
    const matDarkOak = materials.matDarkOak || new THREE.MeshStandardMaterial({ color: 0x5d4129, roughness: 0.68 });
    const matLightOak = materials.matLightOak || new THREE.MeshStandardMaterial({ color: 0xb88b5a, roughness: 0.62 });
    const matWalnut = materials.matWalnut || new THREE.MeshStandardMaterial({ color: 0x4b3220, roughness: 0.56 });
    const matIron = materials.matIron || new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.45, metalness: 0.72 });
    const matBrass = materials.matBrass || new THREE.MeshStandardMaterial({ color: 0xd4a644, roughness: 0.28, metalness: 0.86 });
    const matBrushedAlu =
      materials.matBrushedAlu || new THREE.MeshStandardMaterial({ color: 0xd4dae0, roughness: 0.28, metalness: 0.86 });
    const matOrangeCutter =
      materials.matOrangeCutter || new THREE.MeshStandardMaterial({ color: 0xe86b24, roughness: 0.34, metalness: 0.22 });
    const matPlaster = materials.matCeilingPlaster || new THREE.MeshStandardMaterial({ color: 0xede6d8, roughness: 0.9 });
    const matConcrete = createConcreteFloorMat();
    if (materials && typeof materials.applyArchitecturalShading === "function") {
      materials.applyArchitecturalShading(matConcrete, { isFloor: true, albedoVar: 0.1, roughVar: 0.12, freq: 0.36 });
    }
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xdff0f4,
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.08,
    });

    const collider = typeof addBoxCollider === "function" ? addBoxCollider : () => {};
    const shadow = typeof addContactShadow === "function" ? addContactShadow : () => {};

    const hitGeo = new THREE.BoxGeometry(1, 1, 1);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    function makeHit(parent, w, h, d, cx, cy, cz, meta) {
      const m = new THREE.Mesh(hitGeo, hitMat);
      m.scale.set(w, h, d);
      m.position.set(cx, cy, cz);
      m.userData.interactable = meta;
      parent.add(m);
      if (typeof registerInteractable === "function") registerInteractable(m, meta);
      return m;
    }

    const group = new THREE.Group();
    group.name = "Room6_FabricationBay";
    scene.add(group);

    // =========================================================================
    // 1. ARCHITECTURAL SHELL (x: +12.4..+18.6, z: -9.5..+3.6, lean-to timber roof)
    // =========================================================================
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 13.2), matConcrete);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(15.5, 0.008, -2.95);
    floor.receiveShadow = true;
    group.add(floor);

    // Brass doorway threshold & blackened-steel workshop portal frame at x=12.4, z in [-2.4, +0.4]
    const thresh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.014, 2.86), matBrass);
    thresh.position.set(12.4, 0.007, -1.0);
    group.add(thresh);

    const jambGeo = new THREE.BoxGeometry(0.64, 3.05, 0.10);
    [-2.4, 0.4].forEach((jz) => {
      const j = new THREE.Mesh(jambGeo, matIron);
      j.position.set(12.4, 1.525, jz);
      group.add(j);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 2.94), matIron);
    lintel.position.set(12.4, 3.05, -1.0);
    group.add(lintel);

    // Engraved brass lintel sign flush on Studio East wall (x = 12.10) with 2cm brass backing plate
    const signBack = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.45, 1.79), matBrass);
    signBack.position.set(12.09, 3.36, -1.0);
    const signTex = drawSignPlate("THE FABRICATION BAY", "ROOM 6 · PRINT · PLY · ARBITER · CELERY TWIN");
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.42),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42, metalness: 0.18 })
    );
    signMesh.rotation.y = -Math.PI / 2;
    signMesh.position.set(12.078, 3.36, -1.0);
    group.add(signBack, signMesh);

    // Lean-to pitched roof ceiling, exterior standing-seam zinc roof skin & instanced oak rafters
    const roofTan = (3.95 - 3.28) / 6.4;
    const roofSlope = Math.atan(roofTan);
    const roofYAt = (x) => 3.66 - (x - 15.55) * roofTan;
    const roofLen = Math.hypot(6.5, 6.5 * roofTan);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(roofLen, 0.12, 13.55), matPlaster);
    ceiling.position.set(15.65, roofYAt(15.65), -2.95);
    ceiling.rotation.z = -roofSlope;
    ceiling.castShadow = true;
    ceiling.receiveShadow = true;
    group.add(ceiling);

    // Exterior weathered dark standing-seam zinc roof cap overhanging East eaves + instanced seam ribs
    const extRoofLen = Math.hypot(6.8, 6.8 * roofTan);
    const zincRoof = new THREE.Mesh(new THREE.BoxGeometry(extRoofLen, 0.07, 13.95), matZinc);
    zincRoof.position.set(15.75, roofYAt(15.75) + 0.095, -2.95);
    zincRoof.rotation.z = -roofSlope;
    zincRoof.castShadow = true;
    zincRoof.receiveShadow = true;
    const eavesFascia = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 13.95), matIron);
    eavesFascia.position.set(19.12, roofYAt(19.12) + 0.05, -2.95);
    group.add(zincRoof, eavesFascia);

    const seamCount = 11;
    const seamGeo = new THREE.BoxGeometry(extRoofLen - 0.06, 0.036, 0.035);
    const seamInst = new THREE.InstancedMesh(seamGeo, matZinc, seamCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < seamCount; i++) {
      dummy.position.set(15.75, roofYAt(15.75) + 0.145, -9.55 + i * 1.32);
      dummy.rotation.set(0, 0, -roofSlope);
      dummy.updateMatrix();
      seamInst.setMatrixAt(i, dummy.matrix);
    }
    seamInst.instanceMatrix.needsUpdate = true;
    group.add(seamInst);

    // Instanced oak lean-to rafters (1 draw call!)
    const rafterCount = 11;
    const rafterGeo = new THREE.BoxGeometry(roofLen - 0.12, 0.20, 0.13);
    const rafterInst = new THREE.InstancedMesh(rafterGeo, matDarkOak, rafterCount);
    for (let i = 0; i < rafterCount; i++) {
      dummy.position.set(15.55, 3.52, -8.9 + i * 1.19);
      dummy.rotation.set(0, 0, -roofSlope);
      dummy.updateMatrix();
      rafterInst.setMatrixAt(i, dummy.matrix);
    }
    rafterInst.instanceMatrix.needsUpdate = true;
    group.add(rafterInst);

    // Two calm 2700K linear workshop pendant bars suspended cleanly from the ceiling rafters by iron rods
    const matGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.42, 1.18, 0.74) });
    const rodGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.78, 8);
    const canopyGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.025, 10);
    [-5.6, -0.4].forEach((pz) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 3.8), matBrass);
      bar.position.set(15.5, 2.86, pz);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.016, 3.72), matGlow);
      strip.position.set(15.5, 2.83, pz);
      group.add(bar, strip);
      [-1.45, 1.45].forEach((rz) => {
        const rod = new THREE.Mesh(rodGeo, matIron);
        rod.position.set(15.5, 3.25, pz + rz);
        const canopy = new THREE.Mesh(canopyGeo, matBrass);
        canopy.position.set(15.5, 3.58, pz + rz);
        group.add(rod, canopy);
      });
    });

    // Exterior Walls of Room 6 (starting cleanly at x = 12.70 flush with Studio corners, sloped to match lean-to roof!):
    // North Wall (z = -9.5, x: 12.70..18.88, sloped y: 3.93 -> 3.28) with wide workshop casement window
    {
      const northShape = new THREE.Shape();
      northShape.moveTo(0, 0);
      northShape.lineTo(6.18, 0);
      northShape.lineTo(6.18, 3.28);
      northShape.lineTo(0, 3.93);
      northShape.closePath();
      const northWinHole = new THREE.Path();
      northWinHole.moveTo(1.25, 1.05);
      northWinHole.lineTo(4.35, 1.05);
      northWinHole.lineTo(4.35, 3.05);
      northWinHole.lineTo(1.25, 3.05);
      northWinHole.closePath();
      northShape.holes.push(northWinHole);

      const northGeo = new THREE.ExtrudeGeometry(northShape, {
        depth: 0.56,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      if (northGeo.attributes.uv) {
        const uv = northGeo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.28, uv.getY(i) * 0.28);
        uv.needsUpdate = true;
      }
      const northWall = new THREE.Mesh(northGeo, matStone);
      northWall.position.set(12.7, 0, -9.5 - 0.28);
      northWall.castShadow = true;
      northWall.receiveShadow = true;
      const northSillStone = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.08, 0.66), matStoneDressed);
      northSillStone.position.set(15.5, 1.02, -9.5);
      const northFrameTop = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.055, 0.12), matIron);
      northFrameTop.position.set(15.5, 3.03, -9.5);
      const northFrameBot = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.055, 0.12), matIron);
      northFrameBot.position.set(15.5, 1.07, -9.5);
      const northFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.0, 0.12), matIron);
      northFrameL.position.set(13.97, 2.05, -9.5);
      const northFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.0, 0.12), matIron);
      northFrameR.position.set(17.03, 2.05, -9.5);
      const northPane = new THREE.Mesh(new THREE.PlaneGeometry(3.06, 1.96), matGlass);
      northPane.position.set(15.5, 2.05, -9.5);
      const northMullion = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.98, 0.1), matIron);
      northMullion.position.set(15.5, 2.05, -9.5);
      group.add(northWall, northSillStone, northFrameTop, northFrameBot, northFrameL, northFrameR, northPane, northMullion);
    }

    // Helper to scale BoxGeometry UVs to uniform real-world metric stone courses (zero aspect stretching!)
    function scaleWallBoxUVs(geo, w, h, d, metersPerRepeat = 2.65) {
      const uv = geo.attributes.uv;
      const norm = geo.attributes.normal;
      if (!uv || !norm) return geo;
      for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(norm.getX(i));
        const ny = Math.abs(norm.getY(i));
        const sx = nx > 0.5 ? d : w;
        const sy = ny > 0.5 ? d : h;
        uv.setXY(i, (uv.getX(i) * sx) / metersPerRepeat, (uv.getY(i) * sy) / metersPerRepeat);
      }
      uv.needsUpdate = true;
      return geo;
    }

    // East Wall (x = 18.6, z: -9.22..+3.33, trimmed cleanly between North & South walls + lowered under roof eaves!)
    const eastLowGeo = scaleWallBoxUVs(new THREE.BoxGeometry(0.56, 2.38, 12.55), 0.56, 2.38, 12.55, 2.55);
    const eastLow = new THREE.Mesh(eastLowGeo, matStone);
    eastLow.position.set(18.6, 1.19, -2.945);
    const eastHeadGeo = scaleWallBoxUVs(new THREE.BoxGeometry(0.56, 0.32, 12.55), 0.56, 0.32, 12.55, 2.55);
    const eastHead = new THREE.Mesh(eastHeadGeo, matStone);
    eastHead.position.set(18.6, 3.15, -2.945);
    const eastGlass = new THREE.Mesh(new THREE.PlaneGeometry(12.52, 0.64), matGlass);
    eastGlass.rotation.y = -Math.PI / 2;
    eastGlass.position.set(18.6, 2.68, -2.945);
    group.add(eastLow, eastHead, eastGlass);

    // Instanced blackened-steel clerestory mullions along East wall (1 draw call!)
    const mullionGeo = new THREE.BoxGeometry(0.14, 0.64, 0.06);
    const mullionInst = new THREE.InstancedMesh(mullionGeo, matIron, 9);
    for (let i = 0; i < 9; i++) {
      dummy.position.set(18.58, 2.68, -8.35 + i * 1.35);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mullionInst.setMatrixAt(i, dummy.matrix);
    }
    mullionInst.instanceMatrix.needsUpdate = true;
    group.add(mullionInst);

    // Warm oak workshop skirting/baseboard along East, North & South walls
    const skirtEast = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 12.52), matDarkOak);
    skirtEast.position.set(18.3, 0.075, -2.945);
    const skirtSouth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.05), matDarkOak);
    skirtSouth.position.set(15.5, 0.075, 3.31);
    const skirtNorth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.05), matDarkOak);
    skirtNorth.position.set(15.5, 0.075, -9.2);
    group.add(skirtEast, skirtSouth, skirtNorth);

    // South Wall (z = +3.6, x: 12.70..18.88, sloped y: 3.93 -> 3.28) with warm garden slit window overlooking Conservatory terrace!
    {
      const southShape = new THREE.Shape();
      southShape.moveTo(0, 0);
      southShape.lineTo(6.18, 0);
      southShape.lineTo(6.18, 3.28);
      southShape.lineTo(0, 3.93);
      southShape.closePath();
      const southWinHole = new THREE.Path();
      southWinHole.moveTo(1.7, 1.15);
      southWinHole.lineTo(3.9, 1.15);
      southWinHole.lineTo(3.9, 2.55);
      southWinHole.lineTo(1.7, 2.55);
      southWinHole.closePath();
      southShape.holes.push(southWinHole);

      const southGeo = new THREE.ExtrudeGeometry(southShape, {
        depth: 0.54,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      if (southGeo.attributes.uv) {
        const uv = southGeo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.28, uv.getY(i) * 0.28);
        uv.needsUpdate = true;
      }
      const southWall = new THREE.Mesh(southGeo, matStone);
      southWall.position.set(12.7, 0, 3.6 - 0.27);
      southWall.castShadow = true;
      southWall.receiveShadow = true;
      const southSill = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 0.64), matStoneDressed);
      southSill.position.set(15.5, 1.12, 3.6);
      const southFrameTop = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.05, 0.12), matIron);
      southFrameTop.position.set(15.5, 2.53, 3.6);
      const southFrameBot = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.05, 0.12), matIron);
      southFrameBot.position.set(15.5, 1.17, 3.6);
      const southFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.4, 0.12), matIron);
      southFrameL.position.set(14.42, 1.85, 3.6);
      const southFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.4, 0.12), matIron);
      southFrameR.position.set(16.58, 1.85, 3.6);
      const southMullion = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.38, 0.1), matIron);
      southMullion.position.set(15.5, 1.85, 3.6);
      const southPane = new THREE.Mesh(new THREE.PlaneGeometry(2.16, 1.36), matGlass);
      southPane.position.set(15.5, 1.85, 3.6);
      group.add(southWall, southSill, southFrameTop, southFrameBot, southFrameL, southFrameR, southMullion, southPane);
    }

    // Perimeter colliders for Room 6
    collider(15.55, -9.75, 6.6, 0.65); // North wall
    collider(18.85, -2.95, 0.65, 13.6); // East wall
    collider(15.55, 3.85, 6.6, 0.65); // South wall

    // =========================================================================
    // 2. STATION 1 — BAMBU LAB A1 MINI 180×180×180 MM ENVELOPE CHECK MAT
    // =========================================================================
    {
      const g = new THREE.Group();
      g.position.set(14.8, 0, -7.5);
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.065, 0.94), matLightOak);
      top.position.y = 0.86;
      g.add(top);

      // Steel workbench legs
      [
        [-0.95, -0.38],
        [0.95, -0.38],
        [-0.95, 0.38],
        [0.95, 0.38],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.84, 0.06), matIron);
        leg.position.set(lx, 0.42, lz);
        g.add(leg);
      });
      // Lower oak storage shelf
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.035, 0.78), matDarkOak);
      shelf.position.y = 0.24;
      g.add(shelf);

      // Printed cutting mat with 180mm print-zone outline
      const matMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.18, 0.78),
        new THREE.MeshStandardMaterial({ map: drawCuttingMatTex(), roughness: 0.78 })
      );
      matMesh.rotation.x = -Math.PI / 2;
      matMesh.position.set(0, 0.896, 0);
      g.add(matMesh);

      // True-scale 180mm³ wireframe print cube (rendered at 2.2x visual scale = 0.40m for clear room sightline)
      const cubeGeo = new THREE.BoxGeometry(0.40, 0.40, 0.40);
      const cubeWire = new THREE.LineSegments(
        new THREE.EdgesGeometry(cubeGeo),
        new THREE.LineBasicMaterial({ color: 0x8dc45b })
      );
      cubeGeo.dispose();
      cubeWire.position.set(0, 1.10, 0);
      g.add(cubeWire);

      // Cutter v2.3 print-part silhouette resting cleanly inside the envelope
      const partBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.055, 0.14),
        new THREE.MeshStandardMaterial({ color: 0xc96442, roughness: 0.46 })
      );
      partBody.position.set(0, 0.925, 0);
      g.add(partBody);

      // Brass bench plaque
      const plq = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.15),
        new THREE.MeshStandardMaterial({ map: drawSignPlate("A1 Mini 180 mm Check", "BAMBU PRINT ENVELOPE", "#8dc45b") })
      );
      plq.position.set(0, 0.86, 0.48);
      g.add(plq);

      group.add(g);
      collider(14.8, -7.5, 2.18, 1.02);
      makeHit(g, 2.2, 1.45, 1.08, 0, 0.76, 0, {
        type: "fab_a1mini",
        title: "Bambu Lab A1 Mini · 180 mm Envelope Mat",
        subtitle: "Check any Cutter v2.3 STL for 180 × 180 × 180 mm overhangs",
      });
    }

    // =========================================================================
    // 3. STATION 2 — 12 MM BIRCH-PLY NESTING & CUT-SHEET RACK (East Wall North)
    // =========================================================================
    {
      const g = new THREE.Group();
      g.position.set(18.17, 0, -5.6);
      // Oak French-cleat floor rack (flush in front of East stone wall x = 18.32)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 3.0), matDarkOak);
      rail.position.set(-0.01, 0.07, 0);
      g.add(rail);

      // Two 12mm birch-ply panels leaning cleanly against East stone wall
      const p1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 1.45, 1.28),
        new THREE.MeshStandardMaterial({ map: drawPlywoodSheetTex("SHEET A · MAIN DECK", "Base + Side Cheeks"), roughness: 0.74 })
      );
      p1.position.set(0.06, 0.84, -0.72);
      p1.rotation.z = -0.09;
      g.add(p1);

      const p2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 1.45, 1.28),
        new THREE.MeshStandardMaterial({ map: drawPlywoodSheetTex("SHEET B · GANTRY", "Truss Haunch + Guards"), roughness: 0.74 })
      );
      p2.position.set(0.06, 0.84, 0.72);
      p2.rotation.z = -0.09;
      g.add(p2);

      group.add(g);
      collider(18.0, -5.6, 0.65, 3.0);
      makeHit(g, 0.65, 1.8, 2.95, 0, 0.9, 0, {
        type: "fab_plywood",
        title: "12 mm Birch-Ply Nesting Rack",
        subtitle: "Plywood Drive Mule cut sheets & 3D CAD assembly",
      });
    }

    // =========================================================================
    // 4. STATION 3 — ARBITER PCB REV F.2.1 INSPECTION BENCH (East Wall Centre)
    // =========================================================================
    {
      const g = new THREE.Group();
      g.position.set(17.65, 0, -1.6);

      const top = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 2.25), matLightOak);
      top.position.y = 0.86;
      g.add(top);
      [
        [-0.4, -1.0],
        [0.4, -1.0],
        [-0.4, 1.0],
        [0.4, 1.0],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.84, 0.055), matIron);
        leg.position.set(lx, 0.42, lz);
        g.add(leg);
      });

      // Anti-static ESD mat
      const esd = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.008, 1.92),
        new THREE.MeshStandardMaterial({ color: 0x20354a, roughness: 0.82 })
      );
      esd.position.set(0, 0.895, 0);
      g.add(esd);

      // Load real Arbiter rev F.2.1 Top & Bottom board plates onto the bench!
      const texLoader = new THREE.TextureLoader();
      const topPlateMat = new THREE.MeshStandardMaterial({ color: 0x2b5e42, roughness: 0.45 });
      const botPlateMat = new THREE.MeshStandardMaterial({ color: 0x244c38, roughness: 0.45 });
      texLoader.load("./assets/fab/crozier_surge_master_3000_top.png", (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        topPlateMat.map = t;
        topPlateMat.color.setHex(0xffffff);
        topPlateMat.needsUpdate = true;
      });
      texLoader.load("./assets/fab/crozier_surge_master_3000_bottom.png", (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        botPlateMat.map = t;
        botPlateMat.color.setHex(0xffffff);
        botPlateMat.needsUpdate = true;
      });

      const pcbTop = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.72), topPlateMat);
      pcbTop.rotation.x = -Math.PI / 2;
      pcbTop.rotation.z = Math.PI / 2;
      pcbTop.position.set(0, 0.903, -0.44);
      g.add(pcbTop);

      const pcbBot = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.72), botPlateMat);
      pcbBot.rotation.x = -Math.PI / 2;
      pcbBot.rotation.z = Math.PI / 2;
      pcbBot.position.set(0, 0.903, 0.44);
      g.add(pcbBot);

      // Wall header plaque mounted flush on East stone wall (x = 18.32) with dark-oak backing frame
      const headerBack = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.38, 1.49), matDarkOak);
      headerBack.position.set(0.658, 1.72, 0);
      const header = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 0.34),
        new THREE.MeshStandardMaterial({ map: drawSignPlate("Arbiter PCB · Rev F.2.1", "6.0V UBEC · CROWBAR · WIREVIZ · BRING-UP", "#5ec2b7") })
      );
      header.rotation.y = -Math.PI / 2;
      header.position.set(0.644, 1.72, 0);
      g.add(headerBack, header);

      // Real CC0 workshop hand tools & bench vice resting cleanly beside the Arbiter PCB anti-static mat
      placeFabWorkshopProp(g, "./assets/models/combination_wrench/combination_wrench_1k.gltf", {
        x: -0.16,
        y: 0.892,
        z: -1.03,
        rotY: 1.38,
        targetHeight: 0.018,
        maxSpan: 0.26,
      });
      placeFabWorkshopProp(g, "./assets/models/pliers/pliers_1k.gltf", {
        x: 0.14,
        y: 0.892,
        z: -1.02,
        rotY: 0.42,
        targetHeight: 0.024,
        maxSpan: 0.2,
      });
      placeFabWorkshopProp(g, "./assets/models/bench_vice_01/bench_vice_01_1k.gltf", {
        x: -0.34,
        y: 0.892,
        z: 0.96,
        rotY: -1.62,
        targetHeight: 0.19,
        maxSpan: 0.3,
      });

      group.add(g);
      shadow(17.65, -1.6, 1.05, 2.35);
      collider(17.65, -1.6, 1.04, 2.32);
      makeHit(g, 1.12, 1.65, 2.35, 0, 0.9, 0, {
        type: "fab_pcb",
        title: "Arbiter PCB Rev F.2.1 Bring-Up Bench",
        subtitle: "Top/Bottom Gerber plates, A4 bring-up checklist & /bench companion",
      });
    }

    // =========================================================================
    // 5. STATION 4 — THREE OAK GATE 2 PARTS TRAYS (Live BOM CSV State!)
    // =========================================================================
    const bomCanvas = document.createElement("canvas");
    bomCanvas.width = 512;
    bomCanvas.height = 256;
    const bomTex = new THREE.CanvasTexture(bomCanvas);
    bomTex.colorSpace = THREE.SRGBColorSpace;

    function paintBomBoard(summary) {
      const ctx = bomCanvas.getContext("2d");
      ctx.fillStyle = "#18283a";
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = "#d4a644";
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, 496, 240);

      ctx.fillStyle = "#d9ae35";
      ctx.font = "700 18px system-ui, sans-serif";
      ctx.fillText("GATE 2 · REAL TME BOM STATE", 24, 42);
      ctx.fillStyle = "#f5f0e4";
      ctx.font = "700 28px Georgia, serif";
      ctx.fillText(summary.headline || "Loading BOM CSV…", 24, 82);

      const cols = [
        { label: "READY TO ORDER", val: summary.skuCount, color: "#e6b840" },
        { label: "58V FUSES / TVS", val: summary.safetyCount, color: "#df7a58" },
        { label: "TOTAL UNITS", val: summary.unitCount, color: "#8dc45b" },
      ];
      cols.forEach((c, idx) => {
        const bx = 24 + idx * 158;
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.fillRect(bx, 108, 146, 92);
        ctx.fillStyle = c.color;
        ctx.font = "700 34px system-ui, sans-serif";
        ctx.fillText(String(c.val), bx + 14, 154);
        ctx.fillStyle = "#c8d4e0";
        ctx.font = "600 13px system-ui, sans-serif";
        ctx.fillText(c.label, bx + 14, 184);
      });

      ctx.fillStyle = "#9db2c7";
      ctx.font = "500 14px monospace";
      ctx.fillText("gate2_order_pack/tme_eu_option_c_plus_bom.csv", 24, 230);
      bomTex.needsUpdate = true;
    }
    paintBomBoard({ headline: "Option C+ Parts Trays", skuCount: "…", safetyCount: "…", unitCount: "…" });

    let bomParsedSummary = { skuCount: 0, readyCount: 0, safetyCount: 0, unitCount: 0, rows: [] };
    fetch("./assets/fab/tme_eu_option_c_plus_bom.csv")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then((txt) => {
        const rows = parseCsvSimple(txt);
        const readyCount = rows.filter((r) => !/hold|tbd|defer|skip|cancel|out/i.test(r.status || "") && r.qty > 0).length;
        const unitCount = rows.reduce((acc, r) => acc + Math.max(0, r.qty || 0), 0);
        const safetyCount = rows.filter((r) => /fuse|safety|clamp|tvs|relay/i.test(r.group + " " + r.spec)).length;
        bomParsedSummary = { skuCount: rows.length, readyCount, safetyCount, unitCount, rows };
        paintBomBoard({
          headline: `Option C+ · ${rows.length} BOM Line Items`,
          skuCount: readyCount,
          safetyCount,
          unitCount,
        });
      })
      .catch(() => {
        paintBomBoard({
          headline: "BOM CSV unavailable",
          skuCount: "—",
          safetyCount: "—",
          unitCount: "—",
        });
      });

    {
      const g = new THREE.Group();
      g.position.set(17.55, 0, 1.55);

      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 2.05), matLightOak);
      bench.position.y = 0.82;
      g.add(bench);
      [
        [-0.38, -0.9],
        [0.38, -0.9],
        [-0.38, 0.9],
        [0.38, 0.9],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.8, 0.055), matIron);
        leg.position.set(lx, 0.4, lz);
        g.add(leg);
      });

      // Three dovetailed oak trays: To Order / Safety-Critical / On Bench (shifted +12cm South so vintage toolbox sits cleanly beside them!)
      const trayColors = [0xd9ae35, 0xc96442, 0x628c3a];
      [-0.46, 0.12, 0.70].forEach((tz, i) => {
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.52), matWalnut);
        tray.position.set(0, 0.895, tz);
        const badge = new THREE.Mesh(
          new THREE.BoxGeometry(0.04, 0.06, 0.28),
          new THREE.MeshStandardMaterial({ color: trayColors[i], roughness: 0.45 })
        );
        badge.position.set(-0.31, 0.895, tz);
        g.add(tray, badge);
      });

      // Live BOM status board mounted flush on East stone wall (x = 18.32) with dark-oak backing frame
      const boardBack = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.8, 1.56), matDarkOak);
      boardBack.position.set(0.758, 1.68, 0);
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(1.52, 0.76),
        new THREE.MeshStandardMaterial({ map: bomTex, roughness: 0.48 })
      );
      board.rotation.y = -Math.PI / 2;
      board.position.set(0.744, 1.68, 0);
      g.add(boardBack, board);

      // Vintage metal workshop toolbox seated cleanly beside the Gate 2 oak trays (zero overlap, visible in Fab Bay hero shot!)
      placeFabWorkshopProp(g, "./assets/models/metal_toolbox/metal_toolbox_1k.gltf", {
        x: -0.02,
        y: 0.85,
        z: -0.88,
        rotY: -1.52,
        targetHeight: 0.17,
        maxSpan: 0.28,
      });

      group.add(g);
      shadow(17.55, 1.55, 1.0, 2.15);
      collider(17.55, 1.55, 1.0, 2.12);
      makeHit(g, 1.15, 1.9, 2.15, 0, 0.95, 0, {
        type: "fab_bom",
        title: "Gate 2 Oak Parts Trays (Live BOM)",
        subtitle: "Option C+ TME EU BOM, checkout sheet & live carts audit",
        getSummary: () => bomParsedSummary,
      });
    }

    // =========================================================================
    // 6. STATION 5 — THE BRASS SIGN-OFF LECTERN (3-Layer Adversarial Review Gate)
    // =========================================================================
    {
      const g = new THREE.Group();
      g.position.set(14.55, 0, 1.35);
      g.rotation.y = Math.PI * 0.72; // angled warmly toward the doorway

      const pedBase = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.52), matIron);
      pedBase.position.y = 0.04;
      const pedCol = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.02, 0.22), matWalnut);
      pedCol.position.y = 0.55;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.055, 0.62), matWalnut);
      desk.position.set(0, 1.08, 0);
      desk.rotation.x = 0.26;
      const brassLip = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.032, 0.025), matBrass);
      brassLip.position.set(0, 1.025, 0.295);
      g.add(pedBase, pedCol, desk, brassLip);

      // 3 Side-by-Side Physical Folios on the Lectern
      const f1 = drawSignOffFolioTex(
        "LAYER 1 · BUILDER",
        "Hardware Artefact",
        ["• Gerber rev F.2.1 zip", "• Cutter v2.3 STL parts", "• TME Option C+ BOM", "• 12mm Ply Cut Sheet"],
        "#143d6b"
      );
      const f2 = drawSignOffFolioTex(
        "LAYER 2 · OPUS 5.5",
        "Adversarial Audit",
        ["• Independent 3p check", "• Counterfeit fuse scan", "• Power rail & TVS check", "• Live Carts Audited"],
        "#b57b1c"
      );
      const f3 = drawSignOffFolioTex(
        "LAYER 3 · INVARIANTS",
        "Physical Safety",
        ["✓ >= 58 V DC MINI fuses", "✓ UBEC-8A glued 6.00 V", "✓ XT90-S on drive pack", "✓ No auto-close E-stop"],
        "#4a6b22"
      );
      [f1, f2, f3].forEach((tex, idx) => {
        const page = new THREE.Mesh(
          new THREE.PlaneGeometry(0.36, 0.48),
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 })
        );
        page.position.set((idx - 1) * 0.40, 1.115, 0);
        page.rotation.x = -Math.PI / 2 + 0.26;
        g.add(page);
      });

      group.add(g);
      shadow(14.55, 1.35, 1.2, 0.8);
      collider(14.55, 1.35, 1.1, 0.72);
      makeHit(g, 1.32, 1.38, 0.82, 0, 0.72, 0, {
        type: "fab_signoff",
        title: "Brass Sign-Off Lectern · 3-Layer Hardware Gate",
        subtitle: "Builder Artefact → Opus 5.5 Auditor → Physical Invariants",
      });
    }

    // =========================================================================
    // 6B. STATION 6 — CROZIER CELERY TRIALS & 3D ARM-GHOST BENCH (Center-North Island)
    //     Position: (15.25, 0, -4.15), footprint 1.24m × 0.74m, waist height 0.84m.
    //     Zero-overhead procedural rig (~21 draw calls total, 0 dynamic lights,
    //     0 transmission materials, single 12-tri invisible hit-box proxy).
    // =========================================================================
    let celeryRig = null;
    {
      const g = new THREE.Group();
      g.name = "Station6_CeleryTrialsArmGhostBench";
      g.position.set(15.25, 0, -4.15);

      const unitBox = new THREE.BoxGeometry(1, 1, 1);
      const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 8);
      const dObj = new THREE.Object3D();

      // 1. Batched Oak/Birch-Ply Benchtop, Lower Shelf & Overhead Inverted Gantry Beam (1 draw call!)
      const oakParts = [
        { p: [0, 0.84, 0], s: [1.24, 0.056, 0.74] }, // Oak benchtop (top at y=0.868)
        { p: [0, 0.24, 0], s: [1.12, 0.032, 0.62] }, // Lower birch-ply storage shelf
        { p: [-0.38, 1.50, -0.01], s: [0.42, 0.034, 0.54] }, // Inverted gantry overhang deck
      ];
      const oakInst = new THREE.InstancedMesh(unitBox, matLightOak, oakParts.length);
      oakParts.forEach((it, i) => {
        dObj.position.set(it.p[0], it.p[1], it.p[2]);
        dObj.rotation.set(0, 0, 0);
        dObj.scale.set(it.s[0], it.s[1], it.s[2]);
        dObj.updateMatrix();
        oakInst.setMatrixAt(i, dObj.matrix);
      });
      oakInst.instanceMatrix.needsUpdate = true;
      oakInst.castShadow = false;
      oakInst.receiveShadow = true;
      g.add(oakInst);

      // 2. Batched Blackened-Steel Frame, Front Apron, Monitor Housing & Miniature Tripod Camera (1 draw call!)
      const ironParts = [
        // 4 workbench legs + 2 side stretchers + front plaque apron rail
        { p: [-0.55, 0.41, -0.31], s: [0.052, 0.82, 0.052] },
        { p: [0.55, 0.41, -0.31], s: [0.052, 0.82, 0.052] },
        { p: [-0.55, 0.41, 0.31], s: [0.052, 0.82, 0.052] },
        { p: [0.55, 0.41, 0.31], s: [0.052, 0.82, 0.052] },
        { p: [-0.55, 0.24, 0], s: [0.036, 0.036, 0.62] },
        { p: [0.55, 0.24, 0], s: [0.036, 0.036, 0.62] },
        { p: [0, 0.785, 0.358], s: [0.68, 0.14, 0.022] },
        // Telemetry display stand, neck & angled bezel (rear-right x=+0.43, z=-0.20, rotY=-0.34)
        { p: [0.43, 0.876, -0.20], s: [0.16, 0.016, 0.12], r: [0, -0.34, 0] },
        { p: [0.43, 0.99, -0.21], s: [0.032, 0.22, 0.026], r: [0, -0.34, 0] },
        { p: [0.43, 1.14, -0.20], s: [0.41, 0.268, 0.024], r: [0, -0.34, 0] },
        // Miniature tripod camera beside mat (x=+0.45, z=+0.19): 3 splayed legs + compact body
        { p: [0.45, 0.96, 0.14], s: [0.014, 0.20, 0.014], r: [0.24, 0, 0] },
        { p: [0.41, 0.96, 0.22], s: [0.014, 0.20, 0.014], r: [-0.18, 0, -0.22] },
        { p: [0.49, 0.96, 0.22], s: [0.014, 0.20, 0.014], r: [-0.18, 0, 0.22] },
        { p: [0.45, 1.065, 0.19], s: [0.078, 0.052, 0.056], r: [0.08, -2.25, 0] },
      ];
      const ironInst = new THREE.InstancedMesh(unitBox, matIron, ironParts.length);
      ironParts.forEach((it, i) => {
        dObj.position.set(it.p[0], it.p[1], it.p[2]);
        if (it.r) dObj.rotation.set(it.r[0], it.r[1], it.r[2]);
        else dObj.rotation.set(0, 0, 0);
        dObj.scale.set(it.s[0], it.s[1], it.s[2]);
        dObj.updateMatrix();
        ironInst.setMatrixAt(i, dObj.matrix);
      });
      ironInst.instanceMatrix.needsUpdate = true;
      ironInst.castShadow = false;
      ironInst.receiveShadow = false;
      g.add(ironInst);

      // 3. Batched Brushed-Aluminium Gantry Extrusions, Mounting Plate & Camera Lens Ring (1 draw call!)
      const aluParts = [
        { p: [-0.53, 1.185, -0.24], s: [0.032, 0.63, 0.032] }, // Rear aluminium gantry upright (clear of mat!)
        { p: [-0.53, 1.185, 0.22], s: [0.032, 0.63, 0.032] }, // Front aluminium gantry upright (clear of mat!)
        { p: [-0.53, 1.47, -0.01], s: [0.032, 0.032, 0.50] }, // Top aluminium cross extrusion
        { p: [-0.27, 1.48, 0.0], s: [0.135, 0.01, 0.135] }, // Under-beam SO-101 mounting plate
        { p: [0.415, 1.068, 0.165], s: [0.034, 0.034, 0.036], r: [0.08, -2.25, 0] }, // Tripod camera lens barrel
      ];
      const aluInst = new THREE.InstancedMesh(unitBox, matBrushedAlu, aluParts.length);
      aluParts.forEach((it, i) => {
        dObj.position.set(it.p[0], it.p[1], it.p[2]);
        if (it.r) dObj.rotation.set(it.r[0], it.r[1], it.r[2]);
        else dObj.rotation.set(0, 0, 0);
        dObj.scale.set(it.s[0], it.s[1], it.s[2]);
        dObj.updateMatrix();
        aluInst.setMatrixAt(i, dObj.matrix);
      });
      aluInst.instanceMatrix.needsUpdate = true;
      aluInst.castShadow = false;
      aluInst.receiveShadow = false;
      g.add(aluInst);

      // 4. Brown Kraft-Paper Cutting Mat + Matte Black Calibration Corner Markers (1 draw call!)
      const kraftMatMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.72, 0.56),
        new THREE.MeshStandardMaterial({ map: drawKraftCeleryMatTex(), roughness: 0.86, metalness: 0.02 })
      );
      kraftMatMesh.rotation.x = -Math.PI / 2;
      kraftMatMesh.position.set(-0.10, 0.870, 0.02);
      kraftMatMesh.castShadow = false;
      kraftMatMesh.receiveShadow = true;
      g.add(kraftMatMesh);

      // 5. Sculpted Green Celery Stalks (4 Upright + 1 Short Cut Stump + 1 Toppled Severed Stalk, 1 draw call!)
      const matCeleryStalk = new THREE.MeshStandardMaterial({ color: 0x5c9632, roughness: 0.56, metalness: 0.04 });
      const stalkSpecs = [
        // 4 upright celery stalks poking cleanly through kraft paper
        { p: [0.10, 0.87 + 0.11, -0.16], s: [0.015, 0.22, 0.011], r: [0.05, 0.3, -0.04] },
        { p: [0.14, 0.87 + 0.12, -0.01], s: [0.016, 0.24, 0.012], r: [-0.03, 0.8, 0.03] }, // S2 primary active target
        { p: [0.08, 0.87 + 0.10, 0.17], s: [0.015, 0.20, 0.011], r: [0.04, -0.5, 0.05] },
        { p: [-0.08, 0.87 + 0.115, -0.17], s: [0.015, 0.23, 0.011], r: [-0.05, 1.1, -0.03] },
        // S5 freshly-cut short standing stump + freshly-severed stalk toppled cleanly right next to it
        { p: [-0.14, 0.87 + 0.026, 0.10], s: [0.016, 0.052, 0.012], r: [0.02, 0.2, 0.01] },
        { p: [-0.07, 0.884, 0.175], s: [0.015, 0.165, 0.011], r: [0.0, 0.85, Math.PI / 2] },
      ];
      const stalkInst = new THREE.InstancedMesh(unitCyl, matCeleryStalk, stalkSpecs.length);
      stalkSpecs.forEach((it, i) => {
        dObj.position.set(it.p[0], it.p[1], it.p[2]);
        dObj.rotation.set(it.r[0], it.r[1], it.r[2]);
        dObj.scale.set(it.s[0], it.s[1], it.s[2]);
        dObj.updateMatrix();
        stalkInst.setMatrixAt(i, dObj.matrix);
      });
      stalkInst.instanceMatrix.needsUpdate = true;
      stalkInst.castShadow = false;
      stalkInst.receiveShadow = false;
      g.add(stalkInst);

      // 6. Slender Splayed Celery Leaf Sprigs & Pale Crisp Cut-Face Pith Caps (1 draw call with instanceColor!)
      const matCeleryAccent = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.02 });
      const crownSpecs = [];
      // 3 delicate splayed celery leaf sprigs per upright stalk (natural V-tuft silhouette!)
      [
        [0.106, 1.095, -0.154],
        [0.136, 1.118, -0.015],
        [0.072, 1.078, 0.176],
        [-0.074, 1.106, -0.178],
      ].forEach(([cx, cy, cz], si) => {
        for (let k = 0; k < 3; k++) {
          const ang = si * 0.9 + (k * Math.PI * 2) / 3;
          crownSpecs.push({
            p: [cx + Math.cos(ang) * 0.014, cy + 0.018, cz + Math.sin(ang) * 0.014],
            s: [0.016, 0.048, 0.005],
            r: [Math.sin(ang) * 0.42, ang, -Math.cos(ang) * 0.42],
            c: k === 0 ? 0x6ea839 : 0x82be47,
          });
        }
      });
      // Leaf sprigs at the far tip of the toppled severed stalk
      crownSpecs.push(
        { p: [-0.01, 0.892, 0.242], s: [0.016, 0.044, 0.005], r: [0.95, 0.65, 0.35], c: 0x76b23e },
        { p: [-0.025, 0.896, 0.236], s: [0.014, 0.040, 0.005], r: [1.15, 0.95, -0.25], c: 0x85c24a }
      );
      // Crisp pale cut-face pith discs on standing stump top & toppled stalk cut end
      crownSpecs.push(
        { p: [-0.14, 0.923, 0.10], s: [0.0155, 0.004, 0.012], r: [0, 0.2, 0], c: 0xd9ec9c },
        { p: [-0.124, 0.884, 0.114], s: [0.0145, 0.004, 0.011], r: [0, 0.85, Math.PI / 2], c: 0xd9ec9c }
      );
      const crownInst = new THREE.InstancedMesh(unitCyl, matCeleryAccent, crownSpecs.length);
      const tmpCol = new THREE.Color();
      crownSpecs.forEach((it, i) => {
        dObj.position.set(it.p[0], it.p[1], it.p[2]);
        dObj.rotation.set(it.r[0], it.r[1], it.r[2]);
        dObj.scale.set(it.s[0], it.s[1], it.s[2]);
        dObj.updateMatrix();
        crownInst.setMatrixAt(i, dObj.matrix);
        tmpCol.setHex(it.c);
        crownInst.setColorAt(i, tmpCol);
      });
      crownInst.instanceMatrix.needsUpdate = true;
      if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
      crownInst.castShadow = false;
      crownInst.receiveShadow = false;
      g.add(crownInst);

      // 7. Real Inverted 6-DOF Ochre SO-101 Arm + Safety-Orange Cutter v2.3 Ramp Head (5 draw calls!)
      const matOchreArm = new THREE.MeshStandardMaterial({ color: 0xc88d26, roughness: 0.44, metalness: 0.18 });
      const geoTurret = new THREE.BoxGeometry(0.068, 0.062, 0.068);
      const geoUpper = new THREE.BoxGeometry(0.038, 0.225, 0.044);
      const geoForearm = new THREE.BoxGeometry(0.032, 0.205, 0.038);
      const geoCutter = new THREE.BoxGeometry(0.094, 0.042, 0.056);
      const geoJaw = new THREE.BoxGeometry(0.068, 0.010, 0.022);

      const armOrigin = new THREE.Vector3(-0.27, 1.474, 0.0);

      function buildArmRig(isGhost) {
        const pan = new THREE.Group();
        pan.position.copy(armOrigin);

        let linkMat;
        let headMat;
        let wireMat = null;
        if (isGhost) {
          // Vivid cyanotype holographic translucent twin (NormalBlending stays unmistakable against bright stone!)
          linkMat = new THREE.MeshStandardMaterial({
            color: 0x0ea5e9,
            emissive: 0x06b6d4,
            emissiveIntensity: 1.18,
            transparent: true,
            opacity: 0.38,
            roughness: 0.22,
            metalness: 0.08,
            depthWrite: false,
          });
          headMat = linkMat;
          wireMat = new THREE.LineBasicMaterial({
            color: new THREE.Color().setRGB(0.28, 1.32, 1.52),
            transparent: true,
            opacity: 0.94,
            depthWrite: false,
          });
        } else {
          linkMat = matOchreArm;
          headMat = matOrangeCutter;
        }

        const scaleMul = isGhost ? 1.07 : 1.0;

        const turretMesh = new THREE.Mesh(geoTurret, linkMat);
        turretMesh.position.set(0, -0.031, 0);
        turretMesh.scale.setScalar(scaleMul);
        turretMesh.castShadow = false;
        if (isGhost) turretMesh.renderOrder = 3;
        pan.add(turretMesh);

        const lift = new THREE.Group();
        lift.position.set(0, -0.062, 0);
        pan.add(lift);

        const upperMesh = new THREE.Mesh(geoUpper, linkMat);
        upperMesh.position.set(0, -0.1125, 0);
        upperMesh.scale.setScalar(scaleMul);
        upperMesh.castShadow = false;
        if (isGhost) upperMesh.renderOrder = 3;
        lift.add(upperMesh);

        const elbow = new THREE.Group();
        elbow.position.set(0, -0.225, 0);
        lift.add(elbow);

        const forearmMesh = new THREE.Mesh(geoForearm, linkMat);
        forearmMesh.position.set(0, -0.1025, 0);
        forearmMesh.scale.setScalar(scaleMul);
        forearmMesh.castShadow = false;
        if (isGhost) forearmMesh.renderOrder = 3;
        elbow.add(forearmMesh);

        const wrist = new THREE.Group();
        wrist.position.set(0, -0.205, 0);
        elbow.add(wrist);

        const cutterMesh = new THREE.Mesh(geoCutter, headMat);
        cutterMesh.position.set(0.044, -0.012, 0);
        cutterMesh.scale.setScalar(scaleMul);
        cutterMesh.castShadow = false;
        if (isGhost) cutterMesh.renderOrder = 3;
        wrist.add(cutterMesh);

        let jawPivot = null;
        if (!isGhost) {
          jawPivot = new THREE.Group();
          jawPivot.position.set(0.056, -0.026, 0);
          const jawBlade = new THREE.Mesh(geoJaw, matBrushedAlu);
          jawBlade.position.set(0.030, 0, 0);
          jawBlade.castShadow = false;
          jawPivot.add(jawBlade);
          wrist.add(jawPivot);
        } else if (wireMat) {
          // Crisp cyanotype wireframe edge skeleton on the 3 primary ghost links (3 draw calls!)
          [
            [upperMesh, geoUpper],
            [forearmMesh, geoForearm],
            [cutterMesh, geoCutter],
          ].forEach(([parentMesh, srcGeo]) => {
            const wire = new THREE.LineSegments(new THREE.EdgesGeometry(srcGeo), wireMat);
            wire.renderOrder = 4;
            parentMesh.add(wire);
          });
        }

        g.add(pan);
        return { pan, lift, elbow, wrist, jawPivot, ghostMat: isGhost ? linkMat : null, wireMat };
      }

      const realArm = buildArmRig(false);
      const ghostArm = buildArmRig(true);

      // 8. Crisp Cyanotype Target Reticle Ring around active celery stalk S2 (1 draw call!)
      const reticleMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(0.22, 1.24, 1.48),
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const reticle = new THREE.Mesh(new THREE.RingGeometry(0.030, 0.044, 24), reticleMat);
      reticle.rotation.x = -Math.PI / 2;
      reticle.position.set(0.14, 0.874, -0.01);
      reticle.renderOrder = 3;
      g.add(reticle);

      // 9. Compact Telemetry Display Screen (1 draw call!)
      const monScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.38, 0.24),
        new THREE.MeshBasicMaterial({ map: drawCeleryTelemetryTex() })
      );
      monScreen.position.set(0.425, 1.14, -0.186);
      monScreen.rotation.y = -0.34;
      g.add(monScreen);

      // 10. Brass Bench Plaque on Front Apron (1 draw call!)
      const plq = new THREE.Mesh(
        new THREE.PlaneGeometry(0.64, 0.145),
        new THREE.MeshStandardMaterial({
          map: drawSignPlate("Celery Trials · 3D Arm-Ghost", "CROZIER · LIVE BENCH REPLAY TWIN", "#38bdf8"),
          roughness: 0.42,
          metalness: 0.18,
        })
      );
      plq.position.set(0, 0.785, 0.372);
      g.add(plq);

      // Initial kinematic pose at t=0 — ghost clearly leads real arm in pan & elbow reach!
      function poseArm(arm, tSec, isGhostLead = false) {
        const panLead = isGhostLead ? 0.24 : 0;
        const liftLead = isGhostLead ? 0.16 : 0;
        const elbowLead = isGhostLead ? -0.08 : 0;
        const pan = Math.sin(tSec * 0.48) * 0.30 + panLead;
        const lift = 0.42 + Math.sin(tSec * 0.72) * 0.13 + liftLead;
        const elbow = 0.56 + Math.cos(tSec * 0.72) * 0.16 + elbowLead;
        const wrist = -(lift + elbow) + 0.12;
        arm.pan.rotation.y = pan;
        arm.lift.rotation.z = lift;
        arm.elbow.rotation.z = elbow;
        arm.wrist.rotation.z = wrist;
        if (arm.jawPivot) {
          arm.jawPivot.rotation.z = 0.16 + Math.max(0, Math.sin(tSec * 1.45)) * 0.38;
        }
      }
      poseArm(realArm, 0, false);
      poseArm(ghostArm, 0.95, true);

      celeryRig = { realArm, ghostArm, reticle, reticleMat, poseArm };

      group.add(g);
      shadow(15.25, -4.15, 1.42, 0.92);
      collider(15.25, -4.15, 1.32, 0.82);
      makeHit(g, 1.36, 1.62, 0.88, 0, 0.82, 0, {
        type: "benchtwin",
        title: "Crozier Celery Trials · 3D Arm-Ghost Twin",
        label: "Celery Trials · 3D Arm-Ghost Twin · Click / [E] / [A] to open",
        subtitle: "Open the live 50 Hz inverted SO-101 & Cutter v2.3 Bench-Run Replay Twin",
      });
    }

    // =========================================================================
    // 7. AMBIENT BRASS HOST-HEALTH & QUOTA BAROMETER (Foundry Studio East Pier!)
    // =========================================================================
    const baroCanvas = document.createElement("canvas");
    baroCanvas.width = 384;
    baroCanvas.height = 512;
    const baroTex = new THREE.CanvasTexture(baroCanvas);
    baroTex.colorSpace = THREE.SRGBColorSpace;

    function paintBarometer(c) {
      const ctx = baroCanvas.getContext("2d");
      const busy = Number((c && c.busySlots) || 0);
      const tone = busy >= 3 ? "#df6a48" : busy >= 1 ? "#e6b840" : "#8dc45b";
      ctx.fillStyle = "#162637";
      ctx.fillRect(0, 0, 384, 512);
      ctx.strokeStyle = "#d4a644";
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, 364, 492);

      ctx.fillStyle = "#d9ae35";
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("HOST-GUARD · SLOT & BENCH GAUGE", 192, 48);

      // Semicircular brass dial arc
      ctx.beginPath();
      ctx.arc(192, 195, 110, Math.PI, 0);
      ctx.strokeStyle = "rgba(245,240,228,0.18)";
      ctx.lineWidth = 18;
      ctx.stroke();

      const frac = Math.min(1, busy / 4);
      ctx.beginPath();
      ctx.arc(192, 195, 110, Math.PI, Math.PI + Math.PI * Math.max(0.06, frac));
      ctx.strokeStyle = tone;
      ctx.lineWidth = 18;
      ctx.stroke();

      ctx.fillStyle = "#f5f0e4";
      ctx.font = "700 54px Georgia, serif";
      ctx.fillText(`${busy}/4`, 192, 198);
      ctx.fillStyle = tone;
      ctx.font = "700 18px system-ui, sans-serif";
      ctx.fillText(busy === 0 ? "COOL & IDLE" : busy < 3 ? "ACTIVE LOAD" : "HEAVY THERMAL", 192, 232);

      ctx.textAlign = "left";
      ctx.fillStyle = "#b8c7d8";
      ctx.font = "600 16px monospace";
      const rows = [
        `Slots:  ${(c && c.hostSlots) || "0/4 idle"}`,
        `Agents: ${(c && c.activeAgents) || 0} active`,
        `Bench:  ${(c && c.latestBench) || "Run 0078"}`,
        `Jetson: ${(c && c.jetsonStatus) || "Standby"}`,
        `Wall:   95°C PROCHOT`,
      ];
      let ry = 296;
      rows.forEach((line) => {
        ctx.fillText(line, 34, ry);
        ry += 38;
      });
      baroTex.needsUpdate = true;
    }
    paintBarometer({});

    {
      const bg = new THREE.Group();
      bg.position.set(12.075, 1.88, 1.95);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.96, 0.72), matBrass);
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(0.64, 0.88),
        new THREE.MeshStandardMaterial({ map: baroTex, roughness: 0.42 })
      );
      face.rotation.y = -Math.PI / 2;
      face.position.x = -0.028;
      bg.add(frame, face);
      group.add(bg);

      makeHit(bg, 0.16, 1.05, 0.8, 0, 0, 0, {
        type: "easel",
        title: "Host-Guard & Thermal Barometer",
        subtitle: "Live Zenbook thermal slots, active agents & Jetson bench status",
      });
    }

    return {
      group,
      syncConservatory(c) {
        if (c) paintBarometer(c);
      },
      getBomSummary() {
        return bomParsedSummary;
      },
      update(dt, elapsed) {
        if (!celeryRig) return;
        const t = Number(elapsed) || 0;
        celeryRig.poseArm(celeryRig.realArm, t, false);
        celeryRig.poseArm(celeryRig.ghostArm, t + 0.95, true);
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
        if (celeryRig.ghostArm.ghostMat) {
          celeryRig.ghostArm.ghostMat.opacity = 0.30 + pulse * 0.14;
        }
        if (celeryRig.ghostArm.wireMat) {
          celeryRig.ghostArm.wireMat.opacity = 0.78 + pulse * 0.20;
        }
        if (celeryRig.reticle) {
          const s = 0.94 + pulse * 0.16;
          celeryRig.reticle.scale.set(s, s, 1);
          celeryRig.reticleMat.opacity = 0.65 + pulse * 0.28;
        }
      },
    };
  }

  window.CrozierFabBay = { attach };
})();
