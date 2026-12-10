/* Crozier · Cotswold Barn HQ
   Extra Tactile 3D Props & Lived-In Storytelling Module:
   1. Walnut Wireless Tabletop Radio (Library Reading Table — spoken audio / Radio 4)
   2. Walnut In-Tray (Library Reading Table — unread async agent deliverables)
   3. Linen Crit Wall / Pinboard (Foundry Studio South Dividing Wall — live pinned thumbnails)
   4. Glass Conservatory Field & Bench Easel (Room 5 — St Briavels slate / Jetson live camera)
   5. Live-Time Cotswold Brass Wall Clock (Gallery East Stone Pier — real UK local time)
   6. Warm Flickering Brass Candleholders (Snug Hearth & Library Table — CC0 GLTF + organic flames)
   7. Steaming Cotswold Stoneware Tea & Coffee Mugs (Library, Foundry Desk II, Conservatory)
   8. Unused CC0 Poly Haven Botanical & Ceramic Dressing (Calathea, Potted Plants, Antique Vase, Jug)
   9. Botanical Specimen Press + Cold-Frame Nursery Vignettes (clickable story_note lore)
   10. Two Bespoke Framed Wye Valley Archival Plates (Conservatory & Library — clickable story_note) */

(function () {
  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Safely read current atmosphere preset ("morning", "golden", "dusk", "mist", "rain", etc.)
  function getAtmosphereMood() {
    const atm = window.CrozierAtmosphere;
    if (!atm) return "morning";
    try {
      if (typeof atm.getMode === "function") return String(atm.getMode() || "morning").toLowerCase();
      if (typeof atm.getPreset === "function") return String(atm.getPreset() || "morning").toLowerCase();
      if (typeof atm.getState === "function") {
        const st = atm.getState();
        if (st && (st.mode || st.preset || st.name)) return String(st.mode || st.preset || st.name).toLowerCase();
      }
      if (atm.mode) return String(atm.mode).toLowerCase();
      if (atm.preset) return String(atm.preset).toLowerCase();
      if (atm.currentPreset) return String(atm.currentPreset).toLowerCase();
    } catch (_) {}
    return "morning";
  }

  // Shared GLTF cache so multi-instance CC0 assets (e.g., brass_candleholders) load only once
  const gltfCache = new Map();
  function loadGltfScene(url) {
    if (gltfCache.has(url)) return gltfCache.get(url);
    const p = new Promise((resolve) => {
      if (!window.THREE || !window.THREE.GLTFLoader) {
        resolve(null);
        return;
      }
      const loader = new window.THREE.GLTFLoader();
      loader.load(
        url,
        (gltf) => resolve(gltf && gltf.scene ? gltf.scene : null),
        undefined,
        () => resolve(null)
      );
    });
    gltfCache.set(url, p);
    return p;
  }

  // Grounded CC0 Poly Haven GLTF placer: normalizes bounding-box bottom strictly to y = 0,
  // supports picking a single child node from multi-object GLTFs, and swaps out fallback cleanly.
  function placeGroundedGLTF(url, opts) {
    const {
      parent,
      x = 0,
      y = 0,
      z = 0,
      rotY = 0,
      targetHeight = 0.5,
      maxSpan = null,
      nodeName = null,
      castShadow = false,
      receiveShadow = true,
      envMapIntensity = 1.04,
      maxAniso = 4,
      fallbackGroup = null,
      onLoaded = null,
    } = opts;

    const anchor = new THREE.Group();
    anchor.position.set(x, y, z);
    anchor.rotation.y = rotY;
    if (fallbackGroup) anchor.add(fallbackGroup);
    parent.add(anchor);

    loadGltfScene(url).then((template) => {
      if (!template) return;
      let src = template;
      if (nodeName) {
        const found = template.getObjectByName(nodeName);
        if (found) src = found;
      }
      const clone = src.clone(true);
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, 0, 0);
      clone.scale.set(1, 1, 1);
      clone.updateMatrixWorld(true);

      const rawBox = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      rawBox.getSize(size);
      const rawH = Math.max(size.y, 0.001);
      let scale = targetHeight / rawH;
      if (maxSpan) {
        const horiz = Math.max(size.x, size.z, 0.001);
        if (horiz * scale > maxSpan) scale = maxSpan / horiz;
      }
      clone.scale.multiplyScalar(scale);
      clone.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(clone);
      const center = new THREE.Vector3();
      box.getCenter(center);
      clone.position.set(-center.x, -box.min.y, -center.z);

      clone.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = castShadow;
          child.receiveShadow = receiveShadow;
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              if (m.map) m.map.anisotropy = Math.min(4, maxAniso);
              if (m.normalMap) m.normalMap.anisotropy = Math.min(2, maxAniso);
              if (m.roughnessMap) m.roughnessMap.anisotropy = 1;
              if ("envMapIntensity" in m) m.envMapIntensity = envMapIntensity;
            });
          }
        }
      });

      anchor.add(clone);
      if (fallbackGroup && fallbackGroup.parent === anchor) {
        anchor.remove(fallbackGroup);
      }
      if (typeof onLoaded === "function") onLoaded(clone, anchor, box);
    });

    return anchor;
  }

  function createSoftRadialTexture(innerRgba, midRgba, outerRgba) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0.0, innerRgba);
    g.addColorStop(0.45, midRgba);
    g.addColorStop(1.0, outerRgba);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createSteamWispTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 128, 128);
    // Layered soft organic puffs so steam reads tactile and wispy rather than a hard circle
    const puffs = [
      [64, 66, 38, 0.34],
      [52, 54, 28, 0.24],
      [74, 52, 26, 0.22],
      [62, 42, 24, 0.18],
    ];
    puffs.forEach(([px, py, pr, alpha]) => {
      const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
      g.addColorStop(0, `rgba(250, 246, 238, ${alpha})`);
      g.addColorStop(0.6, `rgba(244, 239, 228, ${alpha * 0.45})`);
      g.addColorStop(1, "rgba(244, 239, 228, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createClockDialTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    const cx = 256;
    const cy = 256;

    // Warm archival cotton-rag dial face with gentle antique edge vignette
    const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 250);
    bg.addColorStop(0.0, "#FAF6EB");
    bg.addColorStop(0.78, "#F2E9D5");
    bg.addColorStop(1.0, "#DFD2B6");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, 252, 0, Math.PI * 2);
    ctx.fill();

    // Outer Prussian-blue railway chapter ring
    ctx.strokeStyle = "#153450";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 232, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 214, 0, Math.PI * 2);
    ctx.stroke();

    // 60 minute ticks + 12 bold hour ticks
    for (let i = 0; i < 60; i++) {
      const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const isHour = i % 5 === 0;
      const r0 = isHour ? 210 : 217;
      const r1 = 231;
      ctx.strokeStyle = isHour ? "#153450" : "rgba(21, 52, 80, 0.65)";
      ctx.lineWidth = isHour ? 4.5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }

    // Crisp classic Roman numerals
    const numerals = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
    ctx.fillStyle = "#153450";
    ctx.font = "700 34px 'Libre Caslon Text', Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let h = 0; h < 12; h++) {
      const ang = (h / 12) * Math.PI * 2 - Math.PI / 2;
      const rx = cx + Math.cos(ang) * 176;
      const ry = cy + Math.sin(ang) * 176;
      ctx.fillText(numerals[h], rx, ry);
    }

    // Subtle brass guilloche inner ring & St Briavels maker's mark
    ctx.strokeStyle = "rgba(186, 146, 72, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 128, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#4A3A28";
    ctx.font = "600 15px 'Familjen Grotesk', sans-serif";
    ctx.fillText("CROZIER HOUSE", cx, cy - 66);
    ctx.fillStyle = "#7D684E";
    ctx.font = "italic 14px 'Libre Caslon Text', Georgia, serif";
    ctx.fillText("St Briavels · Wye Valley", cx, cy + 72);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createFieldNotebookTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 384;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#F5EFE0";
    ctx.fillRect(0, 0, 512, 384);

    // Center crease shadow
    const g = ctx.createLinearGradient(242, 0, 270, 0);
    g.addColorStop(0, "rgba(62, 46, 28, 0)");
    g.addColorStop(0.5, "rgba(62, 46, 28, 0.24)");
    g.addColorStop(1, "rgba(62, 46, 28, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(242, 0, 28, 384);

    // Faint ruled lines on right page
    ctx.strokeStyle = "rgba(21, 52, 80, 0.14)";
    ctx.lineWidth = 1;
    for (let y = 52; y < 344; y += 22) {
      ctx.beginPath();
      ctx.moveTo(278, y);
      ctx.lineTo(486, y);
      ctx.stroke();
    }

    // Left page: pressed crozier & violet ink botanical sketch
    ctx.save();
    ctx.translate(128, 200);
    ctx.strokeStyle = "#3E5C24";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 110);
    ctx.quadraticCurveTo(-8, 10, 10, -70);
    ctx.bezierCurveTo(26, -110, 62, -92, 50, -60);
    ctx.bezierCurveTo(42, -40, 22, -42, 22, -62);
    ctx.stroke();
    // Delicate bluebell florets sketch
    ctx.fillStyle = "#4863A0";
    [[-34, -30], [-46, -6], [-38, 18], [-22, 40]].forEach(([bx, by]) => {
      ctx.beginPath();
      ctx.ellipse(bx, by, 7, 11, 0.4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    ctx.fillStyle = "#153450";
    ctx.font = "italic 16px Georgia, serif";
    ctx.fillText("Field 5 · St Briavels", 32, 42);
    ctx.font = "700 14px 'Familjen Grotesk', sans-serif";
    ctx.fillText("RHIZOME & CUT TIMING", 282, 46);
    ctx.fillStyle = "#3B3126";
    ctx.font = "13px Georgia, serif";
    const lines = [
      "Cut 1: Late May / early June",
      "  (fronds just unfurling)",
      "Cut 2: Late July regrowth",
      "  (peak carbohydrate draw)",
      "Leave dog-violet & bluebell",
      "  understorey undisturbed.",
      "Goal: 3-year canopy retreat",
      "  & fritillary nectar return.",
    ];
    lines.forEach((ln, i) => ctx.fillText(ln, 282, 74 + i * 26));

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function attachExtraProps({ scene, materials, registerInteractable, addContactShadow, addBoxCollider }) {
    const matWalnut =
      (materials && materials.matWalnut) ||
      new THREE.MeshStandardMaterial({ color: 0x3b261a, roughness: 0.56, metalness: 0.06 });
    const matLightOak =
      (materials && materials.matLightOak) ||
      new THREE.MeshStandardMaterial({ color: 0x9b744b, roughness: 0.62 });
    const matDarkOak =
      (materials && materials.matDarkOak) ||
      new THREE.MeshStandardMaterial({ color: 0x523924, roughness: 0.68 });
    const matStoneDressed =
      (materials && materials.matStoneDressed) ||
      new THREE.MeshStandardMaterial({ color: 0xe6d6b8, roughness: 0.82 });
    const matBrass =
      (materials && materials.matBrass) ||
      new THREE.MeshStandardMaterial({ color: 0xc8a45c, roughness: 0.34, metalness: 0.78 });
    const matIron =
      (materials && materials.matIron) ||
      new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.52, metalness: 0.65 });
    const maxAniso = (materials && materials.maxAniso) || 4;

    const matTerracotta = new THREE.MeshStandardMaterial({ color: 0xb96240, roughness: 0.78, metalness: 0.02 });
    const matSoil = new THREE.MeshStandardMaterial({ color: 0x36281c, roughness: 0.96, metalness: 0.0 });
    const matGlassCover = new THREE.MeshStandardMaterial({
      color: 0xeef5fa,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });

    const registerHitBox =
      registerInteractable && typeof registerInteractable.hitBox === "function"
        ? registerInteractable.hitBox
        : (parent, w, h, d, cx, cy, cz, meta) => {
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(w, h, d),
              new THREE.MeshBasicMaterial({ visible: false })
            );
            box.position.set(cx, cy, cz);
            box.userData.interactable = meta;
            parent.add(box);
            if (typeof registerInteractable === "function") registerInteractable(box, meta);
            return box;
          };

    // =========================================================================
    // 1. WALNUT WIRELESS TABLETOP RADIO (Library Reading Table: -7.18, 0.791, -4.52)
    // =========================================================================
    const radioGroup = new THREE.Group();
    radioGroup.position.set(-7.18, 0.791, -4.52);
    radioGroup.rotation.y = -0.46;

    const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.16), matWalnut);
    rBody.position.y = 0.1;
    const rBezel = new THREE.Mesh(new THREE.BoxGeometry(0.302, 0.182, 0.014), matBrass);
    rBezel.position.set(0, 0.1, 0.078);
    const rGrille = new THREE.Mesh(
      new THREE.BoxGeometry(0.275, 0.092, 0.012),
      new THREE.MeshStandardMaterial({ color: 0xd9cdb2, roughness: 0.88 })
    );
    rGrille.position.set(0, 0.068, 0.082);

    // Backlit amber tuning dial canvas
    const dialCanvas = document.createElement("canvas");
    dialCanvas.width = 256;
    dialCanvas.height = 64;
    const dCtx = dialCanvas.getContext("2d");
    dCtx.fillStyle = "#26190B";
    dCtx.fillRect(0, 0, 256, 64);
    dCtx.fillStyle = "#F3C36A";
    dCtx.fillRect(8, 8, 240, 48);
    dCtx.strokeStyle = "#3B230C";
    dCtx.lineWidth = 2;
    for (let x = 22; x <= 234; x += 14) {
      dCtx.beginPath();
      dCtx.moveTo(x, 18);
      dCtx.lineTo(x, x % 28 === 0 ? 44 : 34);
      dCtx.stroke();
    }
    dCtx.fillStyle = "#1A120A";
    dCtx.font = "bold 11px sans-serif";
    dCtx.fillText("R4 · LW · CROZIER WIRELESS", 24, 52);

    const dialTex = new THREE.CanvasTexture(dialCanvas);
    dialTex.colorSpace = THREE.SRGBColorSpace;
    const dialMat = new THREE.MeshStandardMaterial({
      map: dialTex,
      emissive: 0xe8a438,
      emissiveIntensity: 0.32,
      roughness: 0.35,
    });
    const rDial = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.052), dialMat);
    rDial.position.set(0, 0.148, 0.087);

    // Tuning indicator needle
    const rNeedle = new THREE.Mesh(
      new THREE.BoxGeometry(0.005, 0.048, 0.004),
      new THREE.MeshBasicMaterial({ color: 0xc96442 })
    );
    rNeedle.position.set(0.02, 0.148, 0.09);

    // Two brass rotary knobs + subtle telescopic aerial
    [-0.1, 0.1].forEach((kx) => {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.016, 14), matBrass);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(kx, 0.042, 0.09);
      radioGroup.add(knob);
    });
    const aerial = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.004, 0.28, 8), matBrass);
    aerial.position.set(-0.12, 0.31, -0.05);
    aerial.rotation.z = 0.18;

    const radioLedMat = new THREE.MeshBasicMaterial({ color: 0xd9ae35 });
    const radioLed = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 10), radioLedMat);
    radioLed.position.set(0.125, 0.156, 0.088);

    radioGroup.add(rBody, rBezel, rGrille, rDial, rNeedle, aerial, radioLed);
    scene.add(radioGroup);

    const radioMeta = {
      type: "radio",
      label: "Walnut Wireless · Spoken Debriefs & Radio 4",
    };
    registerHitBox(radioGroup, 0.42, 0.34, 0.28, 0, 0.14, 0, radioMeta);

    // =========================================================================
    // 2. WALNUT IN-TRAY (Library Reading Table: -8.74, 0.791, -4.56)
    // =========================================================================
    const trayGroup = new THREE.Group();
    trayGroup.position.set(-8.74, 0.791, -4.56);
    trayGroup.rotation.y = 0.18;

    const tBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.28), matWalnut);
    tBase.position.y = 0.007;
    const tBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.068, 0.016), matWalnut);
    tBack.position.set(0, 0.036, -0.132);
    const tLeft = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.062, 0.28), matWalnut);
    tLeft.position.set(-0.172, 0.034, 0);
    const tRight = tLeft.clone();
    tRight.position.x = 0.172;
    const tRail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.01, 0.01), matBrass);
    tRail.position.set(0, 0.068, -0.132);

    const stackMat = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.86 });
    const paperStack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.022, 0.22), stackMat);
    paperStack.position.set(0, 0.026, 0.006);

    // Crisp floating brass/terracotta unread badge sprite above In-Tray
    const badgeCanvas = document.createElement("canvas");
    badgeCanvas.width = 256;
    badgeCanvas.height = 64;
    const badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const badgeMat = new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthWrite: false });
    const badgeSprite = new THREE.Sprite(badgeMat);
    badgeSprite.position.set(0, 0.24, 0);
    badgeSprite.scale.set(0.46, 0.115, 1);
    badgeSprite.visible = false;

    trayGroup.add(tBase, tBack, tLeft, tRight, tRail, paperStack, badgeSprite);
    scene.add(trayGroup);

    const intrayMeta = {
      type: "intray",
      label: "Walnut In-Tray · Unread Agent Deliverables",
    };
    registerHitBox(trayGroup, 0.44, 0.24, 0.36, 0, 0.1, 0, intrayMeta);

    function syncIntray(items) {
      const count = Array.isArray(items) ? items.length : 0;
      const stackH = count > 0 ? Math.min(0.065, 0.014 + count * 0.008) : 0.008;
      paperStack.scale.y = stackH / 0.022;
      paperStack.position.y = 0.014 + stackH / 2;

      intrayMeta.label =
        count > 0
          ? `Walnut In-Tray · ${count} Unread Deliverable${count === 1 ? "" : "s"}`
          : "Walnut In-Tray · All Caught Up";

      if (count > 0) {
        const ctx = badgeCanvas.getContext("2d");
        ctx.clearRect(0, 0, 256, 64);
        drawRoundedRect(ctx, 18, 10, 220, 44, 22);
        ctx.fillStyle = "rgba(201, 100, 66, 0.94)";
        ctx.fill();
        ctx.strokeStyle = "rgba(245, 243, 238, 0.85)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#FAF9F5";
        ctx.font = "700 22px 'Familjen Grotesk', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`IN-TRAY · ${count} NEW`, 128, 33);
        badgeTex.needsUpdate = true;
        badgeSprite.visible = true;
      } else {
        badgeSprite.visible = false;
      }
    }

    // =========================================================================
    // 3. LINEN CRIT WALL / PINBOARD (Foundry Studio South Wall, West of Archway)
    //    x = 5.45, y = 1.88, z = 3.29, facing North (-Z) into the Foundry Studio
    // =========================================================================
    const critGroup = new THREE.Group();
    critGroup.position.set(5.45, 1.88, 3.29);
    critGroup.rotation.y = Math.PI; // local +Z points North (-Z) into Studio

    const cwW = 1.78;
    const cwH = 1.14;
    const cwFrame = new THREE.Mesh(new THREE.BoxGeometry(cwW + 0.09, cwH + 0.09, 0.045), matLightOak);
    const critCanvas = document.createElement("canvas");
    critCanvas.width = 1024;
    critCanvas.height = 656;
    const critTex = new THREE.CanvasTexture(critCanvas);
    critTex.colorSpace = THREE.SRGBColorSpace;
    const critBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(cwW, cwH),
      new THREE.MeshStandardMaterial({ map: critTex, roughness: 0.88 })
    );
    critBoard.position.z = 0.026;

    // Brass title rail along bottom edge
    const critRail = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.046, 0.02), matBrass);
    critRail.position.set(0, -cwH / 2 - 0.01, 0.025);

    critGroup.add(cwFrame, critBoard, critRail);
    scene.add(critGroup);

    const critMeta = {
      type: "critwall",
      label: "Crit Wall · Visual Pinboard & A/B Compare",
    };
    registerHitBox(critGroup, cwW + 0.14, cwH + 0.14, 0.18, 0, 0, 0.04, critMeta);

    let lastCritSig = "";
    function drawCritBoardCanvas(items) {
      const ctx = critCanvas.getContext("2d");
      // Warm oatmeal linen background
      ctx.fillStyle = "#D9D0BE";
      ctx.fillRect(0, 0, 1024, 656);
      ctx.strokeStyle = "rgba(92, 74, 52, 0.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x < 1024; x += 8) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 656); ctx.stroke();
      }
      for (let y = 0; y < 656; y += 8) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke();
      }

      // Header strip
      ctx.fillStyle = "#153450";
      ctx.font = "700 26px 'Familjen Grotesk', sans-serif";
      ctx.fillText("FOUNDRY CRIT WALL · VISUAL A/B PINBOARD", 34, 48);
      ctx.fillStyle = "#6F5A45";
      ctx.font = "500 17px 'Familjen Grotesk', sans-serif";
      ctx.fillText(
        items.length ? `${items.length} plate${items.length === 1 ? "" : "s"} · click for light table & A/B swipe` : "Use hq-show pin <imgA> <imgB> to pin candidates",
        34,
        74
      );

      const slots = [
        { x: 36, y: 102, w: 300, h: 240, rot: -0.015 },
        { x: 362, y: 98, w: 300, h: 240, rot: 0.012 },
        { x: 688, y: 104, w: 300, h: 240, rot: -0.008 },
        { x: 36, y: 374, w: 300, h: 240, rot: 0.01 },
        { x: 362, y: 378, w: 300, h: 240, rot: -0.012 },
        { x: 688, y: 372, w: 300, h: 240, rot: 0.014 },
      ];

      slots.forEach((slot, idx) => {
        const it = items[idx];
        ctx.save();
        ctx.translate(slot.x + slot.w / 2, slot.y + slot.h / 2);
        ctx.rotate(slot.rot);

        // Paper mat shadow + cream mount
        ctx.fillStyle = "rgba(20, 16, 12, 0.22)";
        ctx.fillRect(-slot.w / 2 + 5, -slot.h / 2 + 7, slot.w, slot.h);
        ctx.fillStyle = "#FAF8F2";
        ctx.fillRect(-slot.w / 2, -slot.h / 2, slot.w, slot.h);

        if (it && it._img && it._img.complete && it._img.naturalWidth > 0) {
          const pad = 12;
          const boxW = slot.w - pad * 2;
          const boxH = slot.h - 46;
          const iw = it._img.naturalWidth;
          const ih = it._img.naturalHeight;
          const scale = Math.min(boxW / iw, boxH / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          ctx.fillStyle = "#121E2B";
          ctx.fillRect(-slot.w / 2 + pad, -slot.h / 2 + pad, boxW, boxH);
          ctx.drawImage(it._img, -dw / 2, -slot.h / 2 + pad + (boxH - dh) / 2, dw, dh);
        } else {
          ctx.fillStyle = "#E7E1D3";
          ctx.fillRect(-slot.w / 2 + 12, -slot.h / 2 + 12, slot.w - 24, slot.h - 46);
          ctx.fillStyle = "#8C7D6B";
          ctx.font = "500 15px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(it ? "Loading…" : "Open Pin Slot", 0, -4);
          ctx.textAlign = "left";
        }

        // Caption strip
        ctx.fillStyle = "#153450";
        ctx.font = "600 14px 'Familjen Grotesk', sans-serif";
        const lbl = it ? String(it.title || "").slice(0, 30) : `Slot ${idx + 1}`;
        ctx.fillText(lbl, -slot.w / 2 + 14, slot.h / 2 - 12);

        // Brass pushpin at top center
        ctx.beginPath();
        ctx.arc(0, -slot.h / 2 + 8, 7, 0, Math.PI * 2);
        ctx.fillStyle = it && it.isPinned ? "#C96442" : "#C8A45C";
        ctx.fill();
        ctx.strokeStyle = "#5B3B1E";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.restore();
      });

      critTex.needsUpdate = true;
    }

    drawCritBoardCanvas([]);

    function syncCritWall(pins, allImages) {
      const merged = [];
      const seen = new Set();
      (Array.isArray(pins) ? pins : []).forEach((p) => {
        if (p && p.url && !seen.has(p.url)) {
          seen.add(p.url);
          merged.push(Object.assign({}, p, { isPinned: true }));
        }
      });
      (Array.isArray(allImages) ? allImages : []).forEach((p) => {
        if (p && p.url && !seen.has(p.url)) {
          seen.add(p.url);
          merged.push(Object.assign({}, p, { isPinned: false }));
        }
      });
      const top6 = merged.slice(0, 6);
      const sig = top6.map((x) => `${x.url}|${x.isPinned ? 1 : 0}`).join(";");
      if (sig === lastCritSig) return;
      lastCritSig = sig;

      critMeta.label = top6.length
        ? `Crit Wall · ${top6.length} Plates (Click for A/B Compare)`
        : "Crit Wall · Visual Pinboard";

      drawCritBoardCanvas(top6);
      top6.forEach((it) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          it._img = img;
          drawCritBoardCanvas(top6);
        };
        img.src = it.url;
      });
    }

    // =========================================================================
    // 4. CONSERVATORY FIELD & BENCH EASEL (Room 5: 6.75, 0, 8.65)
    // =========================================================================
    const easelGroup = new THREE.Group();
    easelGroup.position.set(6.75, 0, 8.65);
    easelGroup.rotation.y = Math.PI - 0.18; // faces cleanly back into Conservatory toward armchair & doorway

    // Sculpted oak & brass A-frame easel
    [-0.36, 0.36].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.042, 1.88, 0.042), matWalnut);
      leg.position.set(lx, 0.92, 0.06);
      leg.rotation.x = -0.14;
      leg.rotation.z = lx > 0 ? 0.08 : -0.08;
      easelGroup.add(leg);
    });
    const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.042, 1.82, 0.042), matWalnut);
    backLeg.position.set(0, 0.88, -0.34);
    backLeg.rotation.x = 0.28;
    const shelfLedge = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.036, 0.09), matBrass);
    shelfLedge.position.set(0, 0.92, 0.12);
    easelGroup.add(backLeg, shelfLedge);

    const easelCanvas = document.createElement("canvas");
    easelCanvas.width = 1024;
    easelCanvas.height = 768;
    const easelTex = new THREE.CanvasTexture(easelCanvas);
    easelTex.colorSpace = THREE.SRGBColorSpace;

    const easelBoard = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.84, 0.028), matIron);
    easelBoard.position.set(0, 1.36, 0.04);
    easelBoard.rotation.x = -0.14;
    const easelFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.78),
      new THREE.MeshBasicMaterial({ map: easelTex })
    );
    easelFace.position.set(0, 1.36, 0.056);
    easelFace.rotation.x = -0.14;

    // Subtle brass activity lantern atop the easel
    const activityBulbMat = new THREE.MeshBasicMaterial({ color: 0x7fa650 });
    const activityBulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), activityBulbMat);
    activityBulb.position.set(0, 1.84, -0.03);

    easelGroup.add(easelBoard, easelFace, activityBulb);
    scene.add(easelGroup);
    if (typeof addContactShadow === "function") addContactShadow(6.75, 8.65, 1.25, 0.95);
    if (typeof addBoxCollider === "function") addBoxCollider(6.75, 8.65, 1.15, 0.85);

    const easelMeta = {
      type: "easel",
      label: "Field & Bench Easel · St Briavels & Live Status",
    };
    registerHitBox(easelGroup, 1.24, 1.85, 0.72, 0, 1.0, 0, easelMeta);

    let activePulse = false;
    function drawEaselSlate(data) {
      const ctx = easelCanvas.getContext("2d");
      const info = data || {};

      // Deep botanical cyanotype slate
      const grad = ctx.createLinearGradient(0, 0, 0, 768);
      grad.addColorStop(0, "#102840");
      grad.addColorStop(1, "#0B1B2C");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 768);

      // Brass hairline border
      ctx.strokeStyle = "rgba(217, 174, 53, 0.45)";
      ctx.lineWidth = 3;
      ctx.strokeRect(24, 24, 976, 720);

      // Kicker & clock
      ctx.fillStyle = "#D9AE35";
      ctx.font = "700 22px 'Familjen Grotesk', sans-serif";
      ctx.fillText("ST BRIAVELS · WYE VALLEY · FIELD & BENCH SLATE", 54, 74);

      const clockStr = info.localTime || new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      ctx.fillStyle = "#FAF9F5";
      ctx.font = "700 44px 'Familjen Grotesk', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(clockStr, 968, 82);
      ctx.textAlign = "left";

      ctx.fillStyle = "#9FB6CC";
      ctx.font = "500 20px 'Familjen Grotesk', sans-serif";
      ctx.fillText(`${info.dateLabel || ""} · ${info.daylightLabel || "Wye Valley Daylight"}`, 54, 108);

      // Bracken phenology panel
      drawRoundedRect(ctx, 54, 140, 916, 165, 16);
      ctx.fillStyle = "rgba(245, 243, 238, 0.07)";
      ctx.fill();
      ctx.fillStyle = "#9BC46A";
      ctx.font = "700 20px 'Familjen Grotesk', sans-serif";
      ctx.fillText(`PTERIDIUM AQUILINUM · ${(info.seasonStage || "SEASONAL STATUS").toUpperCase()}`, 80, 180);
      ctx.fillStyle = "#F5F3EE";
      ctx.font = "400 23px 'Libre Caslon Text', Georgia, serif";
      const pheno = String(info.phenologyNote || "Winter litter & rhizome dormancy — ideal season for hardware & vision prep.");
      const words = pheno.split(" ");
      let line = "";
      let ly = 222;
      words.forEach((w) => {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > 860) {
          ctx.fillText(line, 80, ly);
          line = w;
          ly += 32;
        } else {
          line = test;
        }
      });
      if (line) ctx.fillText(line, 80, ly);

      // Live Hardware & Compute Status Panel
      drawRoundedRect(ctx, 54, 332, 444, 210, 16);
      ctx.fillStyle = "rgba(245, 243, 238, 0.06)";
      ctx.fill();
      ctx.fillStyle = "#E6BC4C";
      ctx.font = "700 19px 'Familjen Grotesk', sans-serif";
      ctx.fillText("WORKSHOP & COMPUTE", 80, 372);
      ctx.fillStyle = "#F5F3EE";
      ctx.font = "500 22px 'Familjen Grotesk', sans-serif";
      ctx.fillText(`Host Slots: ${info.hostSlots || "0/4 idle"}`, 80, 418);
      ctx.fillText(`Active Agents: ${info.activeAgents || 0}`, 80, 456);
      ctx.fillText(`Jetson / Bench: ${info.jetsonStatus || "Standby"}`, 80, 494);

      // Latest Bench / Note Panel
      drawRoundedRect(ctx, 524, 332, 446, 210, 16);
      ctx.fillStyle = "rgba(245, 243, 238, 0.06)";
      ctx.fill();
      ctx.fillStyle = "#84DCD2";
      ctx.font = "700 19px 'Familjen Grotesk', sans-serif";
      ctx.fillText(info.easelLabel || "LATEST BENCH & FIELD NOTE", 550, 372);
      ctx.fillStyle = "#F5F3EE";
      ctx.font = "500 21px 'Familjen Grotesk', sans-serif";
      ctx.fillText(String(info.latestBench || "No bench runs indexed").slice(0, 34), 550, 418);
      ctx.fillStyle = "#CBD8E4";
      ctx.font = "400 19px 'Familjen Grotesk', sans-serif";
      ctx.fillText(String(info.easelNote || "Click easel to configure camera or note").slice(0, 38), 550, 460);

      // Footer hint
      ctx.fillStyle = "rgba(203, 216, 228, 0.72)";
      ctx.font = "500 18px 'Familjen Grotesk', sans-serif";
      ctx.fillText("Click Easel to inspect live bench feed · hq-show easel --note \"...\" --camera <url>", 54, 706);

      // If camera snapshot loaded, paint it cleanly in lower strip
      if (info._camImg && info._camImg.complete && info._camImg.naturalWidth > 0) {
        ctx.drawImage(info._camImg, 524, 560, 446, 120);
      }

      easelTex.needsUpdate = true;
    }

    drawEaselSlate({});

    function syncConservatory(data) {
      if (!data || typeof data !== "object") return;
      activePulse = Boolean((data.activeAgents || 0) > 0 || (data.busySlots || 0) > 0);
      drawEaselSlate(data);
      if (data.cameraSnapshotUrl) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          data._camImg = img;
          drawEaselSlate(data);
        };
        img.src = data.cameraSnapshotUrl + (data.cameraSnapshotUrl.includes("?") ? "&" : "?") + "t=" + Date.now();
      }
    }

    // =========================================================================
    // 5. LIVE-TIME COTSWOLD BRASS WALL CLOCK (Gallery East Stone Pier: 3.918, 2.48, 3.98)
    //    Mounted cleanly on unobstructed Cotswold limestone pier facing -X into Gallery
    // =========================================================================
    const clockGroup = new THREE.Group();
    clockGroup.position.set(3.918, 2.48, 3.98);
    clockGroup.rotation.y = -Math.PI / 2; // local +Z faces -X (West) into Botanical Gallery

    const clockCase = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.262, 0.058, 32), matWalnut);
    clockCase.rotation.x = Math.PI / 2;
    clockCase.position.z = 0.029;
    clockCase.castShadow = false;
    clockCase.receiveShadow = true;

    const clockBezel = new THREE.Mesh(new THREE.TorusGeometry(0.244, 0.016, 12, 36), matBrass);
    clockBezel.position.z = 0.056;
    const clockInnerRim = new THREE.Mesh(new THREE.TorusGeometry(0.228, 0.0055, 8, 36), matBrass);
    clockInnerRim.position.z = 0.058;
    const clockHanger = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 8, 18), matBrass);
    clockHanger.position.set(0, 0.272, 0.022);

    const clockDialTex = createClockDialTexture();
    clockDialTex.anisotropy = Math.min(4, maxAniso);
    const clockFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.232, 36),
      new THREE.MeshStandardMaterial({
        map: clockDialTex,
        roughness: 0.72,
        metalness: 0.02,
        emissive: 0x3a3226,
        emissiveIntensity: 0.14,
      })
    );
    clockFace.position.z = 0.0605;

    // Articulated brass & blackened-iron hands (clockwise = negative rotation.z around local +Z)
    const hourPivot = new THREE.Group();
    hourPivot.position.z = 0.0635;
    const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.122, 0.003), matIron);
    hourHand.position.y = 0.044;
    const hourTip = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.026, 4), matBrass);
    hourTip.position.y = 0.114;
    hourPivot.add(hourHand, hourTip);

    const minPivot = new THREE.Group();
    minPivot.position.z = 0.0665;
    const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.172, 0.0028), matIron);
    minHand.position.y = 0.068;
    const minTip = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.022, 4), matBrass);
    minTip.position.y = 0.162;
    minPivot.add(minHand, minTip);

    const secPivot = new THREE.Group();
    secPivot.position.z = 0.0695;
    const secHandMat = new THREE.MeshStandardMaterial({ color: 0xb95232, roughness: 0.35, metalness: 0.45 });
    const secHand = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.205, 0.0022), secHandMat);
    secHand.position.y = 0.066;
    const secCounter = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.003, 12), matBrass);
    secCounter.rotation.x = Math.PI / 2;
    secCounter.position.y = -0.036;
    secPivot.add(secHand, secCounter);

    const clockPin = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.012, 16), matBrass);
    clockPin.rotation.x = Math.PI / 2;
    clockPin.position.z = 0.0715;

    const clockGlass = new THREE.Mesh(new THREE.CircleGeometry(0.236, 32), matGlassCover);
    clockGlass.position.z = 0.0745;

    clockGroup.add(
      clockCase,
      clockBezel,
      clockInnerRim,
      clockHanger,
      clockFace,
      hourPivot,
      minPivot,
      secPivot,
      clockPin,
      clockGlass
    );
    scene.add(clockGroup);

    const clockMeta = {
      type: "clock",
      label: "Cotswold Barn Clock · Live St Briavels Time",
      title: "Cotswold Barn Wall Clock",
      subtitle: "St Briavels, Gloucestershire · Live UK Local Time",
      room: "Botanical Gallery & Meadow Hall",
    };
    registerHitBox(clockGroup, 0.58, 0.58, 0.16, 0, 0, 0.05, clockMeta);

    // =========================================================================
    // 6. WARM FLICKERING BRASS CANDLEHOLDERS (CC0 brass_candleholders_1k.gltf + flames)
    //    - Screening Snug Walnut Hearth North: (-11.54, 0.523, 3.54) [twin-arm candelabrum]
    //    - Screening Snug Walnut Hearth South: (-11.54, 0.523, 5.26) [classic single candlestick]
    //    - Library Reading Table North-East:   (-7.62, 0.791, -5.24) [classic single candlestick]
    // =========================================================================
    const flameGlowTex = createSoftRadialTexture(
      "rgba(255, 224, 148, 0.85)",
      "rgba(255, 164, 62, 0.34)",
      "rgba(255, 120, 28, 0.0)"
    );
    const flameCoreGeo = new THREE.ConeGeometry(0.0068, 0.028, 10);
    flameCoreGeo.translate(0, 0.014, 0);
    const flameOuterGeo = new THREE.ConeGeometry(0.0105, 0.038, 10);
    flameOuterGeo.translate(0, 0.018, 0);
    const matBeeswax = new THREE.MeshStandardMaterial({ color: 0xf2e6c8, roughness: 0.74, metalness: 0.0 });

    const animatedFlames = [];

    function makeFallbackCandlestick(height, twin) {
      const g = new THREE.Group();
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.044, 0.024, 16), matBrass);
      foot.position.y = 0.012;
      g.add(foot);
      if (twin) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, height * 0.52, 12), matBrass);
        stem.position.y = 0.024 + height * 0.26;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.13, 10), matBrass);
        bar.rotation.z = Math.PI / 2;
        bar.position.y = height * 0.58;
        g.add(stem, bar);
        [-0.063, 0.063].forEach((ox) => {
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.022, 12), matBrass);
          cup.position.set(ox, height * 0.62, 0);
          const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, height * 0.35, 10), matBeeswax);
          wax.position.set(ox, height * 0.62 + height * 0.19, 0);
          g.add(cup, wax);
        });
      } else {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.016, height * 0.62, 12), matBrass);
        stem.position.y = 0.024 + height * 0.31;
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.012, 0.024, 12), matBrass);
        cup.position.y = height * 0.66;
        const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0105, height * 0.32, 10), matBeeswax);
        wax.position.y = height * 0.66 + height * 0.17;
        g.add(stem, cup, wax);
      }
      return g;
    }

    function attachCandleFlames(anchor, offsets, basePhase) {
      offsets.forEach(([ox, oy, oz], idx) => {
        const flamePivot = new THREE.Group();
        flamePivot.position.set(ox, oy, oz);

        const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff5d4 });
        const core = new THREE.Mesh(flameCoreGeo, coreMat);
        const outerMat = new THREE.MeshBasicMaterial({
          color: 0xff9b38,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const outer = new THREE.Mesh(flameOuterGeo, outerMat);

        const glowMat = new THREE.SpriteMaterial({
          map: flameGlowTex,
          color: 0xffc66e,
          transparent: true,
          opacity: 0.58,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const glow = new THREE.Sprite(glowMat);
        glow.position.y = 0.022;
        glow.scale.set(0.18, 0.18, 1);

        flamePivot.add(outer, core, glow);
        anchor.add(flamePivot);
        animatedFlames.push({
          pivot: flamePivot,
          outerMat,
          glow,
          glowMat,
          phase: basePhase + idx * 2.37,
        });
      });
    }

    [
      {
        x: -11.54,
        y: 0.523,
        z: 3.54,
        rotY: Math.PI / 2,
        nodeName: "brass_candleholder_02",
        targetHeight: 0.24,
        twin: true,
        flames: [
          [-0.063, 0.242, 0],
          [0.063, 0.242, 0],
        ],
        phase: 0.7,
      },
      {
        x: -11.54,
        y: 0.523,
        z: 5.26,
        rotY: 0.3,
        nodeName: "brass_candleholder_01",
        targetHeight: 0.23,
        twin: false,
        flames: [[0, 0.232, 0]],
        phase: 3.1,
      },
      {
        x: -7.62,
        y: 0.791,
        z: -5.24,
        rotY: -0.4,
        nodeName: "brass_candleholder_01",
        targetHeight: 0.22,
        twin: false,
        flames: [[0, 0.222, 0]],
        phase: 5.4,
      },
    ].forEach((cfg) => {
      const anchor = placeGroundedGLTF("./assets/models/brass_candleholders/brass_candleholders_1k.gltf", {
        parent: scene,
        x: cfg.x,
        y: cfg.y,
        z: cfg.z,
        rotY: cfg.rotY,
        targetHeight: cfg.targetHeight,
        nodeName: cfg.nodeName,
        castShadow: false,
        receiveShadow: true,
        envMapIntensity: 1.25,
        maxAniso,
        fallbackGroup: makeFallbackCandlestick(cfg.targetHeight, cfg.twin),
      });
      attachCandleFlames(anchor, cfg.flames, cfg.phase);
    });

    // =========================================================================
    // 7. STEAMING COTSWOLD STONEWARE TEA & COFFEE MUGS (3 grounded tactile mugs)
    //    - Library Reading Table:    (-7.76, 0.791, -4.54) [cobalt stoneware Earl Grey]
    //    - Foundry Studio Desk II:   ( 9.76, 0.768, -2.72) [terracotta stoneware espresso]
    //    - Conservatory Potting Bench: (9.28, 0.848, 6.08) [moss-sage stoneware tea]
    // =========================================================================
    const steamTex = createSteamWispTexture();
    const mugLathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.036, 0.0),
      new THREE.Vector2(0.041, 0.012),
      new THREE.Vector2(0.043, 0.056),
      new THREE.Vector2(0.041, 0.096),
      new THREE.Vector2(0.036, 0.098),
      new THREE.Vector2(0.035, 0.082),
    ];
    const sharedMugBodyGeo = new THREE.LatheGeometry(mugLathePts, 18);
    const sharedMugHandleGeo = new THREE.TorusGeometry(0.024, 0.0055, 8, 16, Math.PI * 1.18);
    const sharedMugFootGeo = new THREE.CylinderGeometry(0.037, 0.035, 0.012, 16);
    const sharedMugLiquidGeo = new THREE.CircleGeometry(0.035, 16);
    const matClayFoot = new THREE.MeshStandardMaterial({ color: 0xc8ae8c, roughness: 0.9, metalness: 0.0 });

    const steamWisps = [];

    function placeSteamingMug({ x, y, z, rotY, glazeHex, liquidHex, hasSaucer = false, phase = 0 }) {
      const mugGroup = new THREE.Group();
      mugGroup.position.set(x, y, z);
      mugGroup.rotation.y = rotY;

      const glazeMat = new THREE.MeshStandardMaterial({
        color: glazeHex,
        roughness: 0.34,
        metalness: 0.06,
        envMapIntensity: 1.08,
      });

      const baseY = hasSaucer ? 0.01 : 0.0;
      if (hasSaucer) {
        const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.048, 0.012, 20), glazeMat);
        saucer.position.y = 0.006;
        saucer.receiveShadow = true;
        mugGroup.add(saucer);
      }

      const foot = new THREE.Mesh(sharedMugFootGeo, matClayFoot);
      foot.position.y = baseY + 0.006;
      const body = new THREE.Mesh(sharedMugBodyGeo, glazeMat);
      body.position.y = baseY;
      body.receiveShadow = true;

      const handle = new THREE.Mesh(sharedMugHandleGeo, glazeMat);
      handle.position.set(0.038, baseY + 0.054, 0);
      handle.rotation.z = -Math.PI * 0.59;

      const liquid = new THREE.Mesh(
        sharedMugLiquidGeo,
        new THREE.MeshStandardMaterial({ color: liquidHex, roughness: 0.16, metalness: 0.05 })
      );
      liquid.rotation.x = -Math.PI / 2;
      liquid.position.y = baseY + 0.084;

      mugGroup.add(foot, body, handle, liquid);

      // 3 gentle rising translucent steam wisp sprites cycling smoothly above the rim
      for (let i = 0; i < 3; i++) {
        const sMat = new THREE.SpriteMaterial({
          map: steamTex,
          color: 0xfbf7ee,
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(sMat);
        sp.position.set(0, baseY + 0.11, 0);
        sp.scale.set(0.06, 0.06, 1);
        mugGroup.add(sp);
        steamWisps.push({
          sprite: sp,
          mat: sMat,
          baseY: baseY + 0.1,
          offset: i / 3,
          phase: phase + i * 2.1,
          speed: 0.24 + (i % 2) * 0.04,
        });
      }

      scene.add(mugGroup);
      return mugGroup;
    }

    placeSteamingMug({
      x: -7.76,
      y: 0.791,
      z: -4.54,
      rotY: -0.65,
      glazeHex: 0x24496e,
      liquidHex: 0x3b2210,
      hasSaucer: true,
      phase: 0.5,
    });
    placeSteamingMug({
      x: 9.76,
      y: 0.768,
      z: -2.72,
      rotY: 0.85,
      glazeHex: 0xb85d3c,
      liquidHex: 0x22130b,
      hasSaucer: false,
      phase: 2.4,
    });
    placeSteamingMug({
      x: 9.28,
      y: 0.848,
      z: 6.08,
      rotY: -1.1,
      glazeHex: 0x526b46,
      liquidHex: 0x563918,
      hasSaucer: true,
      phase: 4.3,
    });

    // =========================================================================
    // 8. UNUSED CC0 POLY HAVEN BOTANICAL & CERAMIC DRESSING
    //    - calathea_orbifolia_01 (Conservatory NE terracotta bowl: 10.68, 0.001, 4.25)
    //    - potted_plant_01       (Conservatory SE corner:          10.90, 0.001, 8.65)
    //    - potted_plant_04       (Garden Patio NE terrace:         12.25, -0.008, 4.35)
    //    - antique_ceramic_vase_01 (Library SW limestone plinth:  -11.35, 0.48, -1.45)
    //    - jug_01                (Garden Cold-Frame potting shelf — Section 9B below)
    // =========================================================================
    // 8A. Conservatory NE: Calathea orbifolia seated inside a hand-thrown terracotta planter bowl
    {
      const calPot = new THREE.Group();
      calPot.position.set(10.68, 0.001, 4.25);
      const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.19, 0.028, 20), matTerracotta);
      saucer.position.y = 0.014;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.26, 20), matTerracotta);
      bowl.position.y = 0.145;
      bowl.receiveShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.016, 10, 22), matTerracotta);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.27;
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.025, 18), matSoil);
      soil.position.y = 0.255;
      calPot.add(saucer, bowl, rim, soil);
      scene.add(calPot);

      placeGroundedGLTF("./assets/models/calathea_orbifolia_01/calathea_orbifolia_01_1k.gltf", {
        parent: scene,
        x: 10.68,
        y: 0.25,
        z: 4.25,
        rotY: -0.7,
        targetHeight: 0.52,
        maxSpan: 0.72,
        nodeName: "calathea_orbifolia_01_a",
        castShadow: false,
        receiveShadow: true,
        maxAniso,
      });
      if (typeof addContactShadow === "function") addContactShadow(10.68, 4.25, 0.68, 0.68);
      if (typeof addBoxCollider === "function") addBoxCollider(10.68, 4.25, 0.56, 0.56);
    }

    // 8B. Conservatory SE Corner: Lightweight Potted Plant 04 (8.9k tris vs 176k potted_plant_01; clear of doors & plinth)
    placeGroundedGLTF("./assets/models/potted_plant_04/potted_plant_04_1k.gltf", {
      parent: scene,
      x: 10.9,
      y: 0.001,
      z: 8.65,
      rotY: 1.25,
      targetHeight: 0.72,
      maxSpan: 0.68,
      castShadow: false,
      receiveShadow: true,
      maxAniso,
    });
    if (typeof addContactShadow === "function") addContactShadow(10.9, 8.65, 0.66, 0.66);
    if (typeof addBoxCollider === "function") addBoxCollider(10.9, 8.65, 0.54, 0.54);

    // 8C. Garden Terrace Patio NE: Potted Plant 04 (sunlit outdoor limestone corner clear of East steps)
    placeGroundedGLTF("./assets/models/potted_plant_04/potted_plant_04_1k.gltf", {
      parent: scene,
      x: 12.25,
      y: -0.008,
      z: 4.35,
      rotY: 0.45,
      targetHeight: 0.54,
      maxSpan: 0.56,
      castShadow: false,
      receiveShadow: true,
      maxAniso,
    });
    if (typeof addContactShadow === "function") addContactShadow(12.25, 4.35, 0.56, 0.56);
    if (typeof addBoxCollider === "function") addBoxCollider(12.25, 4.35, 0.46, 0.46);

    // 8D. Library SW Nook: Honed Cotswold Stone Plinth + Antique Ceramic Vase 01 (-11.35, 0, -1.45)
    {
      const plinth = new THREE.Group();
      plinth.position.set(-11.35, 0, -1.45);
      const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.44), matStoneDressed);
      pBase.position.y = 0.03;
      const pShaft = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), matStoneDressed);
      pShaft.position.y = 0.25;
      pShaft.receiveShadow = true;
      const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.44), matStoneDressed);
      pCap.position.y = 0.46;
      plinth.add(pBase, pShaft, pCap);
      scene.add(plinth);

      placeGroundedGLTF("./assets/models/antique_ceramic_vase_01/antique_ceramic_vase_01_1k.gltf", {
        parent: scene,
        x: -11.35,
        y: 0.48,
        z: -1.45,
        rotY: 0.55,
        targetHeight: 0.38,
        maxSpan: 0.32,
        castShadow: false,
        receiveShadow: true,
        maxAniso,
      });
      if (typeof addContactShadow === "function") addContactShadow(-11.35, -1.45, 0.58, 0.58);
      if (typeof addBoxCollider === "function") addBoxCollider(-11.35, -1.45, 0.48, 0.48);
    }

    // =========================================================================
    // 9. INTERACTIVE ST BRIAVELS FIELD-LORE VIGNETTES (type: "story_note")
    //    9A. Conservatory Oak & Brass Specimen Press + Open Field Notebook ("phenology")
    //    9B. Garden Terrace Cold-Frame & Terracotta Potting Bench Vignette ("fritillary")
    // =========================================================================
    const storyNotes = {};

    // --- 9A. Conservatory Specimen Press & Field Notebook on Potting Bench (y = 0.848) ---
    {
      const pressVignette = new THREE.Group();
      pressVignette.position.set(8.22, 0.848, 6.08);

      // Oak & brass botanical specimen press tucked cleanly on open front-left edge (clear of existing pots at z=5.71/5.87)
      const press = new THREE.Group();
      press.position.set(-0.38, 0, 0.01);
      press.scale.setScalar(0.84);
      press.rotation.y = 0.14;

      const boardGeo = new THREE.BoxGeometry(0.3, 0.018, 0.22);
      const botBoard = new THREE.Mesh(boardGeo, matLightOak);
      botBoard.position.y = 0.009;
      const topBoard = new THREE.Mesh(boardGeo, matLightOak);
      topBoard.position.y = 0.072;

      // Layered blotter cotton-rag paper stack + faint green pressed frond edge
      const blotters = new THREE.Mesh(
        new THREE.BoxGeometry(0.265, 0.046, 0.19),
        new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.92 })
      );
      blotters.position.y = 0.041;
      const pressedTip = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.003, 0.028),
        new THREE.MeshStandardMaterial({ color: 0x4f6c2c, roughness: 0.85 })
      );
      pressedTip.position.set(0.14, 0.044, 0.02);
      pressedTip.rotation.y = 0.22;

      press.add(botBoard, blotters, pressedTip, topBoard);

      // 4 threaded brass corner rods & wing-nut thumbscrews
      [
        [-0.125, -0.088],
        [0.125, -0.088],
        [-0.125, 0.088],
        [0.125, 0.088],
      ].forEach(([rx, rz]) => {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.112, 8), matBrass);
        rod.position.set(rx, 0.056, rz);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.009, 0.007), matBrass);
        wing.position.set(rx, 0.092, rz);
        wing.rotation.y = rx * 5.0;
        press.add(rod, wing);
      });

      // Open St Briavels field notebook + brass pencil on right side (+0.29, 0, +0.02)
      const notebook = new THREE.Group();
      notebook.position.set(0.29, 0, 0.02);
      notebook.rotation.y = -0.12;
      const nbCover = new THREE.Mesh(
        new THREE.BoxGeometry(0.275, 0.01, 0.2),
        new THREE.MeshStandardMaterial({ color: 0x4f3522, roughness: 0.68 })
      );
      nbCover.position.y = 0.005;
      const nbPages = new THREE.Mesh(
        new THREE.BoxGeometry(0.262, 0.012, 0.188),
        new THREE.MeshStandardMaterial({ map: createFieldNotebookTexture(), roughness: 0.88 })
      );
      nbPages.position.y = 0.015;
      const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.165, 8), matBrass);
      pencil.rotation.x = Math.PI / 2;
      pencil.rotation.z = 0.14;
      pencil.position.set(0.01, 0.025, 0.0);
      notebook.add(nbCover, nbPages, pencil);

      pressVignette.add(press, notebook);
      scene.add(pressVignette);

      const phenologyMeta = {
        type: "story_note",
        noteId: "phenology",
        label: "Inspect · Botanical Specimen Press & Field Notebook",
        title: "Pteridium aquilinum · Seasonal Cut Timing",
        subtitle: "Field 5 Phenology Notes · St Briavels, Gloucestershire",
        room: "Glass Conservatory & Loggia",
        body:
          "Bracken stores most of its strength underground in a dense network of starch-rich rhizomes. Cutting once in late May or early June — just as the fiddleheads unfurl into full fronds — forces the plant to spend stored energy throwing up a second flush. A second clean cut in late July interrupts replenishment before autumn dieback. Across three consecutive summers, the canopy opens cleanly without herbicide, letting dormant bluebells, primroses, and common dog-violets reclaim the hillside.",
      };
      storyNotes.phenology = phenologyMeta;
      registerHitBox(pressVignette, 0.96, 0.24, 0.34, 0, 0.08, 0, phenologyMeta);
    }

    // --- 9B. Room 7 Garden Cold-Frame & Terracotta Potting Bench Vignette (13.15, -0.008, 10.45) ---
    {
      const coldFrameGroup = new THREE.Group();
      coldFrameGroup.position.set(13.15, -0.008, 10.45);
      coldFrameGroup.rotation.y = -0.35; // gently angled toward the open French doors & garden terrace

      // Glazed oak & brass cold-frame box (left side: x = -0.26)
      const cf = new THREE.Group();
      cf.position.set(-0.26, 0, 0);
      const cfBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.045), matDarkOak);
      cfBack.position.set(0, 0.22, -0.26);
      const cfFront = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.3, 0.045), matDarkOak);
      cfFront.position.set(0, 0.15, 0.26);
      const cfSideL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.37, 0.56), matDarkOak);
      cfSideL.position.set(-0.44, 0.185, 0);
      const cfSideR = cfSideL.clone();
      cfSideR.position.x = 0.44;
      const cfBed = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.48), matSoil);
      cfBed.position.set(0, 0.07, 0);
      cf.add(cfBack, cfFront, cfSideL, cfSideR, cfBed);

      // Two propagation seed trays with tender dog-violet & wildflower seedlings
      const matSeedling = new THREE.MeshStandardMaterial({ color: 0x4f7832, roughness: 0.8 });
      const matVioletBloom = new THREE.MeshStandardMaterial({ color: 0x7b62a8, roughness: 0.72 });
      [-0.21, 0.21].forEach((tx, ti) => {
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.045, 0.26), matTerracotta);
        tray.position.set(tx, 0.16, 0.01);
        const traySoil = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.02, 0.23), matSoil);
        traySoil.position.set(tx, 0.18, 0.01);
        cf.add(tray, traySoil);
        for (let sx = -1; sx <= 1; sx++) {
          for (let sz = -1; sz <= 1; sz++) {
            const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.024, 0), matSeedling);
            leaf.scale.set(1.2, 0.65, 1.1);
            leaf.position.set(tx + sx * 0.088, 0.205, 0.01 + sz * 0.068);
            cf.add(leaf);
            if ((sx + sz + ti) % 2 === 0) {
              const bud = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), matVioletBloom);
              bud.position.set(tx + sx * 0.088, 0.228, 0.01 + sz * 0.068);
              cf.add(bud);
            }
          }
        }
      });

      // Sloped glazed oak sash lid propped open gently on a brass stay rod
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.44, -0.26);
      lidPivot.rotation.x = 0.06; // propped ajar slightly upward for spring ventilation!
      const lidFrontBar = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.032, 0.042), matLightOak);
      lidFrontBar.position.set(0, 0, 0.54);
      const lidBackBar = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.032, 0.042), matLightOak);
      lidBackBar.position.set(0, 0, 0.02);
      const lidLeftBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.032, 0.56), matLightOak);
      lidLeftBar.position.set(-0.45, 0, 0.28);
      const lidRightBar = lidLeftBar.clone();
      lidRightBar.position.x = 0.45;
      const lidMullion = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, 0.52), matLightOak);
      lidMullion.position.set(0, 0, 0.28);
      const lidGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.48), matGlassCover);
      lidGlass.rotation.x = -Math.PI / 2;
      lidGlass.position.set(0, 0.004, 0.28);
      lidPivot.add(lidFrontBar, lidBackBar, lidLeftBar, lidRightBar, lidMullion, lidGlass);

      const brassStay = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.18, 8), matBrass);
      brassStay.position.set(0.41, 0.35, 0.22);
      brassStay.rotation.x = -0.18;
      cf.add(lidPivot, brassStay);

      // Adjacent low weathered oak potting shelf (right side: x = +0.54) holding terracotta pots + CC0 jug_01
      const shelf = new THREE.Group();
      shelf.position.set(0.54, 0, 0.0);
      const sTop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.038, 0.48), matLightOak);
      sTop.position.y = 0.5;
      const sLow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.028, 0.42), matLightOak);
      sLow.position.y = 0.16;
      shelf.add(sTop, sLow);
      [
        [-0.22, -0.19],
        [0.22, -0.19],
        [-0.22, 0.19],
        [0.22, 0.19],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.49, 0.04), matDarkOak);
        leg.position.set(lx, 0.245, lz);
        shelf.add(leg);
      });

      // Nested unglazed terracotta pots + brass hand trowel on top of the potting shelf
      const potA = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.046, 0.11, 14), matTerracotta);
      potA.position.set(-0.14, 0.574, 0.09);
      const potB = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.044, 0.1, 14), matTerracotta);
      potB.position.set(-0.14, 0.625, 0.09);
      potB.rotation.z = 0.08;
      const potC = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.042, 0.095, 14), matTerracotta);
      potC.position.set(-0.14, 0.22, -0.04);
      const trowelHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.11, 10), matWalnut);
      trowelHandle.rotation.z = Math.PI / 2;
      trowelHandle.position.set(0.03, 0.532, 0.14);
      const trowelBlade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.008, 0.048), matBrass);
      trowelBlade.position.set(0.13, 0.526, 0.14);
      shelf.add(potA, potB, potC, trowelHandle, trowelBlade);

      // CC0 Poly Haven Earthenware Jug (`jug_01`) grounded right atop the potting shelf!
      placeGroundedGLTF("./assets/models/jug_01/jug_01_1k.gltf", {
        parent: shelf,
        x: 0.11,
        y: 0.519,
        z: -0.07,
        rotY: -0.6,
        targetHeight: 0.24,
        maxSpan: 0.26,
        castShadow: false,
        receiveShadow: true,
        maxAniso,
      });

      coldFrameGroup.add(cf, shelf);
      scene.add(coldFrameGroup);
      if (typeof addContactShadow === "function") addContactShadow(13.15, 10.45, 1.72, 0.92);
      if (typeof addBoxCollider === "function") addBoxCollider(13.15, 10.45, 1.56, 0.78);

      const fritillaryMeta = {
        type: "story_note",
        noteId: "fritillary",
        label: "Inspect · St Briavels Cold-Frame & Fritillary Nursery",
        title: "Pearl-Bordered Fritillary & Dog-Violet Nursery",
        subtitle: "Wye Valley Grassland Recovery · Room 7 Terrace",
        room: "Cotswold Flower Garden & Terrace",
        body:
          "The pearl-bordered fritillary (Boloria euphrosyne) is one of Britain's rarest woodland-edge butterflies, clinging on in warm sunny clearings along the Wye Valley. Its caterpillars feed almost exclusively on common dog-violet (Viola riviniana) growing amidst light, sun-warmed dead bracken litter — never under a suffocating 2-metre summer bracken canopy. By thinning bracken selectively with Crozier rather than blanketing the slope in herbicide, violets, primroses, and spring nectar corridors return together.",
      };
      storyNotes.fritillary = fritillaryMeta;
      registerHitBox(coldFrameGroup, 1.62, 0.85, 0.76, 0.12, 0.42, 0, fritillaryMeta);
    }

    // =========================================================================
    // 10. TWO BESPOKE FRAMED WYE VALLEY ARCHIVAL PLATES (type: "story_note")
    //     10A. Wye Valley Woodland Flora Watercolour — Conservatory West Pier (4.49, 1.98, 8.60)
    //     10B. St Briavels Ridge Morning Study       — Library East Pier     (-4.49, 1.92, -2.12)
    // =========================================================================
    const texLoader = new THREE.TextureLoader();

    function mountArchivalPlate({ x, y, z, rotY, frameW, frameH, imageUrl, meta }) {
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      grp.rotation.y = rotY;

      const bar = 0.052;
      const depth = 0.044;
      const matPad = 0.058;

      // Mitred oiled-walnut outer gallery frame
      const fTop = new THREE.Mesh(new THREE.BoxGeometry(frameW, bar, depth), matWalnut);
      fTop.position.set(0, frameH / 2 - bar / 2, depth / 2);
      const fBot = fTop.clone();
      fBot.position.y = -frameH / 2 + bar / 2;
      const fLeft = new THREE.Mesh(new THREE.BoxGeometry(bar, frameH - bar * 2, depth), matWalnut);
      fLeft.position.set(-frameW / 2 + bar / 2, 0, depth / 2);
      const fRight = fLeft.clone();
      fRight.position.x = frameW / 2 - bar / 2;

      // Brushed-brass museum inner slip fillet
      const innerW = frameW - bar * 2;
      const innerH = frameH - bar * 2;
      const brassSlip = new THREE.Mesh(
        new THREE.BoxGeometry(innerW + 0.01, innerH + 0.01, 0.016),
        matBrass
      );
      brassSlip.position.set(0, 0, 0.018);

      // Warm cream archival cotton-rag mount board
      const matBoard = new THREE.Mesh(
        new THREE.BoxGeometry(innerW - 0.008, innerH - 0.008, 0.012),
        new THREE.MeshStandardMaterial({ color: 0xf6f0e2, roughness: 0.92 })
      );
      matBoard.position.set(0, 0, 0.025);

      // Artwork print plane (loaded asynchronously from /web/assets/art/*.jpg)
      const artW = innerW - matPad * 2;
      const artH = innerH - matPad * 2;
      const artMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.02,
      });
      texLoader.load(imageUrl, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(4, maxAniso);
        artMat.map = tex;
        artMat.needsUpdate = true;
      });
      const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), artMat);
      artMesh.position.set(0, 0, 0.0325);

      // Subtle museum brass picture-light bar mounted cleanly above top frame rail
      const plArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8), matBrass);
      plArmL.rotation.x = Math.PI / 2;
      plArmL.position.set(-frameW * 0.22, frameH / 2 + 0.055, 0.08);
      const plArmR = plArmL.clone();
      plArmR.position.x = frameW * 0.22;
      const plHood = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, frameW * 0.56, 12), matBrass);
      plHood.rotation.z = Math.PI / 2;
      plHood.position.set(0, frameH / 2 + 0.055, 0.155);
      const plGlow = new THREE.Mesh(
        new THREE.BoxGeometry(frameW * 0.48, 0.008, 0.012),
        new THREE.MeshBasicMaterial({ color: 0xffe4aa })
      );
      plGlow.position.set(0, frameH / 2 + 0.044, 0.155);

      grp.add(fTop, fBot, fLeft, fRight, brassSlip, matBoard, artMesh, plArmL, plArmR, plHood, plGlow);
      scene.add(grp);
      registerHitBox(grp, frameW + 0.08, frameH + 0.14, 0.18, 0, 0.02, 0.06, meta);
      return grp;
    }

    const floraPlateMeta = {
      type: "story_note",
      noteId: "flora_plate",
      label: "Inspect · Wye Valley Woodland Flora Plate",
      title: "Wye Valley Recovery Flora · Botanical Plate",
      subtitle: "Bluebell, Foxglove, Primrose, Dog-Violet & Fritillary",
      room: "Glass Conservatory & Loggia",
      imageUrl: "./assets/art/wye_botanical_plate.jpg",
      body:
        "This watercolour reference plate brings together the four native woodland-edge flowers Crozier is built to protect — English bluebell, purple foxglove, primrose, and common dog-violet — alongside the pearl-bordered fritillary butterfly that relies on sunny violet-rich clearings. Every vision model trained for St Briavels is audited not just on bracken stem recall, but on leaving these fragile understorey stems completely untouched.",
    };
    storyNotes.flora_plate = floraPlateMeta;
    mountArchivalPlate({
      x: 4.49,
      y: 1.98,
      z: 8.6,
      rotY: Math.PI / 2, // local +Z faces +X (East) into sunlit Glass Conservatory
      frameW: 0.86,
      frameH: 1.12,
      imageUrl: "./assets/art/wye_botanical_plate.jpg",
      meta: floraPlateMeta,
    });

    const wyeRidgeMeta = {
      type: "story_note",
      noteId: "wye_ridge",
      label: "Inspect · St Briavels Ridge Morning Study",
      title: "St Briavels & Wye Valley Ridge · Golden Morning",
      subtitle: "Field 5 Upland Pasture & Ancient Oak Slope",
      room: "The Crozier Library",
      imageUrl: "./assets/art/st_briavels_ridge_study.jpg",
      body:
        "Painted looking across the upland stone walls and ancient oaks above the Wye Valley near St Briavels, Gloucestershire. Morning river mist settles in the gorge below while steep, uneven banks catch the first golden light — exactly the rocky, sloped, bracken-encroached terrain where heavy tractors cannot safely go, and where a nimble, lightweight autonomous cutter earns its keep.",
    };
    storyNotes.wye_ridge = wyeRidgeMeta;
    mountArchivalPlate({
      x: -4.49,
      y: 1.92,
      z: -2.12,
      rotY: -Math.PI / 2, // local +Z faces -X (West) into The Crozier Library
      frameW: 1.22,
      frameH: 0.92,
      imageUrl: "./assets/art/st_briavels_ridge_study.jpg",
      meta: wyeRidgeMeta,
    });

    let lastClockLabelMin = -1;

    function update(dt, elapsed, radioState) {
      const playing = Boolean(radioState && radioState.playing);
      const energy = window.CrozierRadio ? window.CrozierRadio.getEnergy(dt) : 0;

      // Animate Walnut Wireless backlit amber dial & tuning needle shimmer when narrator speaks
      if (playing) {
        dialMat.emissiveIntensity = 0.52 + energy * 0.48;
        radioLedMat.color.setHex(0x7fa650);
        rNeedle.position.x = 0.02 + Math.sin(elapsed * 2.1) * 0.015;
      } else {
        dialMat.emissiveIntensity = 0.16;
        radioLedMat.color.setHex(0xd9ae35);
        rNeedle.position.x = 0.02;
      }

      // Gentle breathing pulse on In-Tray unread badge
      if (badgeSprite.visible) {
        badgeSprite.position.y = 0.24 + Math.sin(elapsed * 2.4) * 0.014;
      }

      // Subtle Conservatory activity lantern indicator
      if (activePulse) {
        const p = 0.5 + 0.5 * Math.sin(elapsed * 3.0);
        activityBulbMat.color.setRGB(0.85 + p * 0.15, 0.52 + p * 0.22, 0.22);
      } else {
        activityBulbMat.color.setHex(0x7fa650);
      }

      // Live-time Cotswold Brass Wall Clock (real local UK time with smooth sweeping second hand)
      const now = new Date();
      const ms = now.getMilliseconds();
      const sec = now.getSeconds() + ms / 1000;
      const min = now.getMinutes() + sec / 60;
      const hr = (now.getHours() % 12) + min / 60;
      secPivot.rotation.z = -(sec / 60) * Math.PI * 2;
      minPivot.rotation.z = -(min / 60) * Math.PI * 2;
      hourPivot.rotation.z = -(hr / 12) * Math.PI * 2;

      const curMin = now.getHours() * 60 + now.getMinutes();
      if (curMin !== lastClockLabelMin) {
        lastClockLabelMin = curMin;
        const hh = String(now.getHours()).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");
        clockMeta.label = `Cotswold Barn Clock · ${hh}:${mm} St Briavels Time`;
      }

      // Organic candle flame flicker (boosted softly in dusk, mist, or rain atmosphere!)
      const mood = getAtmosphereMood();
      const cozyBoost =
        mood.includes("dusk") || mood.includes("evening") || mood.includes("night")
          ? 1.45
          : mood.includes("mist") || mood.includes("rain") || mood.includes("storm")
          ? 1.24
          : 0.92;

      for (let i = 0; i < animatedFlames.length; i++) {
        const f = animatedFlames[i];
        const h1 = Math.sin(elapsed * 7.4 + f.phase);
        const h2 = Math.sin(elapsed * 13.7 + f.phase * 1.9) * 0.45;
        const h3 = Math.cos(elapsed * 4.1 + f.phase * 0.7) * 0.35;
        const flick = h1 * 0.5 + h2 + h3;
        f.pivot.scale.set(
          0.95 + flick * 0.055,
          (0.96 + flick * 0.11) * (0.94 + cozyBoost * 0.08),
          0.95 + flick * 0.055
        );
        f.pivot.rotation.z = Math.sin(elapsed * 5.2 + f.phase) * 0.065;
        f.pivot.rotation.x = Math.cos(elapsed * 4.6 + f.phase * 1.3) * 0.045;
        f.outerMat.opacity = Math.min(0.88, (0.52 + flick * 0.08) * cozyBoost);
        f.glowMat.opacity = Math.min(0.92, (0.46 + flick * 0.08) * cozyBoost);
        const gs = (0.16 + flick * 0.016) * (0.86 + cozyBoost * 0.16);
        f.glow.scale.set(gs, gs, 1);
      }

      // Gentle rising translucent steam wisps above the 3 hot stoneware mugs
      for (let i = 0; i < steamWisps.length; i++) {
        const w = steamWisps[i];
        const cycle = (elapsed * w.speed + w.offset) % 1.0;
        const rise = cycle * 0.24;
        const swayX = Math.sin(elapsed * 1.4 + w.phase + cycle * 4.2) * (0.008 + cycle * 0.022);
        const swayZ = Math.cos(elapsed * 1.15 + w.phase + cycle * 3.6) * (0.006 + cycle * 0.018);
        w.sprite.position.set(swayX, w.baseY + rise, swayZ);
        const sc = 0.045 + cycle * 0.105;
        w.sprite.scale.set(sc, sc * 1.25, 1);
        const env = Math.sin(cycle * Math.PI);
        w.mat.opacity = env * env * 0.34;
      }
    }

    return {
      syncIntray,
      syncCritWall,
      syncConservatory,
      update,
      radioMeta,
      intrayMeta,
      critMeta,
      easelMeta,
      clockMeta,
      storyNotes,
    };
  }

  window.CrozierExtraProps = {
    attach: attachExtraProps,
  };
})();
