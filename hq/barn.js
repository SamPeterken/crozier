// Crozier House — Grade II-Listed Cotswold Stone Foundry (5-Room Architectural World Builder)
// RIBA Stirling Prize-calibre modern restoration:
//   Room 1: Botanical Gallery & Meadow Hall (x: -4.2..+4.2, z: -9.5..+9.5, pitched oak roof y=4.5..6.0m)
//   Room 2: Foundry Studio & Agent Workroom (x: +4.2..+12.4, z: -9.5..+3.6, amber 2700K joisted studio y=3.85m)
//   Room 3: The Crozier Library & Reading Parlour (x: -12.2..-4.2, z: -9.5..-0.6, sky-lit coffered oak y=3.60m)
//   Room 4: Walnut Screening Snug & Listening Lounge (x: -12.2..-4.2, z: -0.6..+9.5, charred-oak slats y=3.45m)
//   Room 5: Glass Conservatory & Botanical Loggia (x: +4.2..+11.4, z: +3.6..+9.5, blackened-steel lantern y=3.70..4.65m)
//   Exterior: Misty Wye Valley Meadow (North -Z) with curving gravel paths & 4 live articulated Crozier rollouts.
(function () {
  function buildCrozierWorld(scene, renderer = null) {
    const T = window.CrozierTextures;
    const manifest = window.CROZIER_ASSET_MANIFEST || null;
    const maxAniso =
      renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === "function"
        ? Math.min(8, Math.max(1, renderer.capabilities.getMaxAnisotropy()))
        : 8;
    if (T && typeof T.setMaxAnisotropy === "function") T.setMaxAnisotropy(maxAniso);
    const interactables = [];
    const colliders = []; // { minX, maxX, minZ, maxZ, active: () => true }
    const swayingFronds = [];
    const shaftTimeUniform = { value: 0 };
    const volumetricShafts = [];

    // Lightweight zero-draw-call invisible hit-proxy geometry & material for O(1) raycasting.
    // Verified in Three.js r160: Mesh.raycast checks `this.material !== undefined`, while
    // WebGLRenderer & WebGLShadowMap skip meshes whose `material.visible === false`.
    const hitProxyGeo = new THREE.BoxGeometry(1, 1, 1);
    const hitProxyMat = new THREE.MeshBasicMaterial({
      visible: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    function registerInteractable(meshOrGroup, meta) {
      meshOrGroup.traverse((obj) => {
        if (obj.isMesh) {
          obj.userData.interactable = meta;
        }
      });
      interactables.push({ obj: meshOrGroup, meta });
    }

    function registerHitBox(parent, w, h, d, cx, cy, cz, meta) {
      const box = new THREE.Mesh(hitProxyGeo, hitProxyMat);
      box.scale.set(w, h, d);
      box.position.set(cx, cy, cz);
      box.castShadow = false;
      box.receiveShadow = false;
      box.userData.interactable = meta;
      box.userData.isHitProxy = true;
      parent.add(box);
      interactables.push({ obj: box, meta });
      return box;
    }
    registerInteractable.hitBox = registerHitBox;

    function unregisterInteractablesByType(typeName) {
      for (let i = interactables.length - 1; i >= 0; i--) {
        if (interactables[i].meta && interactables[i].meta.type === typeName) {
          interactables.splice(i, 1);
        }
      }
    }

    // Interactive Seated Spots (sofas, armchairs, window seats & oak garden bench)
    const seats = [];
    function registerSeat(cfg) {
      const seat = {
        id: cfg.id,
        label: cfg.label || "Sit",
        room: cfg.room || "",
        seatPos: [cfg.seatPos[0], cfg.seatY, cfg.seatPos[2]],
        seatY: cfg.seatY,
        floorY: typeof cfg.floorY === "number" ? cfg.floorY : 0,
        bodyYaw: cfg.bodyYaw,
        faceYaw: typeof cfg.faceYaw === "number" ? cfg.faceYaw : cfg.bodyYaw,
        facePitch: typeof cfg.facePitch === "number" ? cfg.facePitch : -0.04,
        exitPos: [cfg.exitPos[0], cfg.exitPos[1]],
        hitbox: null,
      };
      const hb = cfg.hitbox || {};
      const box = registerHitBox(
        scene,
        hb.w || 0.86,
        hb.h || 0.72,
        hb.d || 0.82,
        hb.x != null ? hb.x : cfg.seatPos[0],
        hb.y != null ? hb.y : cfg.seatY + 0.04,
        hb.z != null ? hb.z : cfg.seatPos[2],
        {
          type: "seat",
          seatId: seat.id,
          label: seat.label,
          title: seat.label,
          seat,
        }
      );
      if (hb.rotY) box.rotation.y = hb.rotY;
      seat.hitbox = box;
      seats.push(seat);
      return seat;
    }

    function addBoxCollider(cx, cz, w, d, activeFn = null) {
      colliders.push({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        active: activeFn || (() => true),
      });
    }

    function enableShadows(obj, cast = true, receive = true) {
      obj.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = cast;
          child.receiveShadow = receive;
        }
      });
      return obj;
    }

    // Debounced shadow map bake so async GLTF loads coalesce into 1 bake instead of 25!
    let _shadowDirtyTimer = null;
    function markShadowDirtyImmediate() {
      if (_shadowDirtyTimer) {
        clearTimeout(_shadowDirtyTimer);
        _shadowDirtyTimer = null;
      }
      if (renderer && renderer.shadowMap) {
        renderer.shadowMap.needsUpdate = true;
      }
    }

    function markShadowDirty() {
      if (!renderer || !renderer.shadowMap) return;
      if (_shadowDirtyTimer) clearTimeout(_shadowDirtyTimer);
      _shadowDirtyTimer = setTimeout(() => {
        _shadowDirtyTimer = null;
        if (renderer && renderer.shadowMap) {
          renderer.shadowMap.needsUpdate = true;
        }
      }, 260);
    }

    // Static InstancedMesh batcher for repetitive architectural boxes, cylinders & shadow planes
    const _staticBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const _staticCylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    const _staticPlaneGeo = new THREE.PlaneGeometry(1, 1);
    const _batchBuckets = new Map();
    const _batchMatIds = new WeakMap();
    let _batchMatSeq = 1;
    let _batchesFlushed = false;
    const _batchDummy = new THREE.Object3D();

    function _getBatchMatId(mat) {
      let id = _batchMatIds.get(mat);
      if (!id) {
        id = _batchMatSeq++;
        _batchMatIds.set(mat, id);
      }
      return id;
    }

    function pushBatchItem(kind, geo, mat, cast, receive, px, py, pz, sx, sy, sz, rx = 0, ry = 0, rz = 0, colorHex = null) {
      if (_batchesFlushed) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(px, py, pz);
        m.rotation.set(rx, ry, rz);
        m.scale.set(sx, sy, sz);
        m.castShadow = cast;
        m.receiveShadow = receive;
        scene.add(m);
        return;
      }
      const key = `${kind}:${_getBatchMatId(mat)}:${cast ? 1 : 0}:${receive ? 1 : 0}`;
      let bucket = _batchBuckets.get(key);
      if (!bucket) {
        bucket = { geo, mat, cast, receive, items: [] };
        _batchBuckets.set(key, bucket);
      }
      bucket.items.push([px, py, pz, sx, sy, sz, rx, ry, rz, colorHex]);
    }

    function batchBox(px, py, pz, sx, sy, sz, mat, cast = false, receive = true, rx = 0, ry = 0, rz = 0) {
      pushBatchItem("box", _staticBoxGeo, mat, cast, receive, px, py, pz, sx, sy, sz, rx, ry, rz);
    }

    function batchCyl(px, py, pz, r, h, mat, cast = false, receive = true, rx = 0, ry = 0, rz = 0) {
      pushBatchItem("cyl", _staticCylGeo, mat, cast, receive, px, py, pz, r, h, r, rx, ry, rz);
    }

    function flushStaticBatches() {
      const tmpColor = new THREE.Color();
      _batchBuckets.forEach((b) => {
        const count = b.items.length;
        if (!count) return;
        const im = new THREE.InstancedMesh(b.geo, b.mat, count);
        im.castShadow = b.cast;
        im.receiveShadow = b.receive;
        let hasColors = false;
        for (let i = 0; i < count; i++) {
          const it = b.items[i];
          _batchDummy.position.set(it[0], it[1], it[2]);
          _batchDummy.rotation.set(it[6], it[7], it[8]);
          _batchDummy.scale.set(it[3], it[4], it[5]);
          _batchDummy.updateMatrix();
          im.setMatrixAt(i, _batchDummy.matrix);
          if (it[9] !== null) {
            hasColors = true;
            tmpColor.setHex(it[9]);
            im.setColorAt(i, tmpColor);
          }
        }
        im.instanceMatrix.needsUpdate = true;
        if (hasColors && im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        scene.add(im);
      });
      _batchBuckets.clear();
      _batchesFlushed = true;
    }

    function addWall(x, y, z, w, h, d, mat, cast = true, receive = true) {
      batchBox(x, y, z, w, h, d, mat, cast, receive);
    }

    function disposeObject3D(obj) {
      obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
    }

    // =========================================================================
    // CANVAS TEXTURE HELPERS (TV Standby Card, Book Spines, Open Fern Folio)
    // =========================================================================
    function createTVStandbyTexture(
      headline = "CROZIER HOUSE · SCREENING SNUG",
      subline = "STANDBY · READY FOR FIELD REELS & SIM PLAYBACK",
      hint = "Ask your helper or click to play / unmute"
    ) {
      const c = document.createElement("canvas");
      c.width = 1024;
      c.height = 576;
      const ctx = c.getContext("2d");

      const bg = ctx.createLinearGradient(0, 0, 1024, 576);
      bg.addColorStop(0, "#102F52");
      bg.addColorStop(0.55, "#143D6B");
      bg.addColorStop(1, "#0B223C");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1024, 576);

      ctx.strokeStyle = "rgba(238, 242, 244, 0.055)";
      ctx.lineWidth = 1;
      for (let gx = 48; gx < 1024; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 24);
        ctx.lineTo(gx, 552);
        ctx.stroke();
      }
      for (let gy = 48; gy < 576; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(24, gy);
        ctx.lineTo(1000, gy);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(217, 174, 53, 0.58)";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(32, 32, 960, 512);
      ctx.strokeStyle = "rgba(244, 239, 226, 0.22)";
      ctx.lineWidth = 1;
      ctx.strokeRect(44, 44, 936, 488);

      ctx.save();
      ctx.translate(512, 188);
      ctx.strokeStyle = "#D9AE35";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 54);
      ctx.bezierCurveTo(-4, 10, -2, -26, 14, -44);
      ctx.bezierCurveTo(32, -62, 54, -46, 48, -24);
      ctx.bezierCurveTo(44, -8, 24, -4, 18, -18);
      ctx.stroke();
      ctx.strokeStyle = "rgba(244, 239, 226, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.textAlign = "center";
      ctx.fillStyle = "#FAF6EC";
      ctx.font = "bold 40px Georgia, serif";
      ctx.fillText(headline.slice(0, 38), 512, 336);

      ctx.fillStyle = "#D9AE35";
      ctx.font = "600 18px system-ui, sans-serif";
      ctx.fillText(subline.slice(0, 62), 512, 382);

      ctx.fillStyle = "rgba(201, 100, 66, 0.85)";
      ctx.fillRect(422, 408, 180, 3);

      ctx.fillStyle = "rgba(232, 239, 245, 0.78)";
      ctx.font = "16px monospace";
      ctx.fillText(hint.slice(0, 64), 512, 452);

      ctx.fillStyle = "rgba(244, 239, 226, 0.45)";
      ctx.font = "13px monospace";
      ctx.fillText("ST BRIAVELS · WYE VALLEY FOUNDRY · 16:9", 512, 514);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      return tex;
    }

    function createBookSpineTexture(book, isNewest) {
      const c = document.createElement("canvas");
      c.width = 96;
      c.height = 512;
      const ctx = c.getContext("2d");

      const baseColor = book.spineColor || "#143D6B";
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, 96, 512);

      const shade = ctx.createLinearGradient(0, 0, 96, 0);
      shade.addColorStop(0.0, "rgba(0,0,0,0.34)");
      shade.addColorStop(0.18, "rgba(255,255,255,0.12)");
      shade.addColorStop(0.5, "rgba(255,255,255,0.04)");
      shade.addColorStop(0.84, "rgba(0,0,0,0.12)");
      shade.addColorStop(1.0, "rgba(0,0,0,0.38)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 96, 512);

      ctx.fillStyle = "rgba(255,255,255,0.035)";
      for (let y = 0; y < 512; y += 4) {
        ctx.fillRect(0, y, 96, 1);
      }

      const foil = isNewest ? "#F0CB69" : "#E8DEC4";
      ctx.fillStyle = foil;
      ctx.fillRect(10, 26, 76, 6);
      ctx.fillRect(10, 38, 76, 2);
      ctx.fillRect(10, 442, 76, 2);
      ctx.fillRect(10, 450, 76, 6);

      if (isNewest) {
        ctx.fillStyle = "#F0CB69";
        ctx.beginPath();
        ctx.moveTo(48, 52);
        ctx.lineTo(58, 64);
        ctx.lineTo(48, 76);
        ctx.lineTo(38, 64);
        ctx.closePath();
        ctx.fill();
      }

      const rawTitle = String(book.shortTitle || book.title || "The Crozier").trim();
      const shortTitle = rawTitle.length > 26 ? rawTitle.slice(0, 25) + "…" : rawTitle;
      ctx.save();
      ctx.translate(48, 250);
      ctx.rotate(Math.PI / 2);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FAF5E8";
      ctx.font = "bold 22px Georgia, serif";
      ctx.fillText(shortTitle, 0, 0);
      ctx.restore();

      const dateStr = String(book.date || book.edition || "2026").slice(0, 10);
      ctx.textAlign = "center";
      ctx.fillStyle = foil;
      ctx.font = "bold 13px monospace";
      ctx.fillText(dateStr, 48, 484);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      return tex;
    }

    function createFernFolioSpreadTexture() {
      const c = document.createElement("canvas");
      c.width = 1024;
      c.height = 640;
      const ctx = c.getContext("2d");

      ctx.fillStyle = "#F5EFE1";
      ctx.fillRect(0, 0, 1024, 640);

      // Center gutter shadow & spiral binding rings
      const gutter = ctx.createLinearGradient(488, 0, 536, 0);
      gutter.addColorStop(0, "rgba(70,54,32,0)");
      gutter.addColorStop(0.5, "rgba(70,54,32,0.22)");
      gutter.addColorStop(1, "rgba(70,54,32,0)");
      ctx.fillStyle = gutter;
      ctx.fillRect(488, 0, 48, 640);

      for (let ry = 44; ry <= 596; ry += 28) {
        ctx.strokeStyle = "#3E3730";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(512, ry, 9, 0.25, Math.PI * 1.75);
        ctx.stroke();
      }

      // Draw pressed Pteridium aquilinum fern specimen on both pages
      function drawPressedFern(cx, cy, scale, rot) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.scale(scale, scale);
        ctx.strokeStyle = "#486327";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 185);
        ctx.quadraticCurveTo(-5, 0, 0, -180);
        ctx.stroke();
        for (let i = 0; i < 12; i++) {
          const t = i / 11;
          const y = 148 - t * 295;
          const span = 22 + Math.sin(Math.pow(t, 0.7) * Math.PI * 0.92 + 0.2) * 115;
          [-1, 1].forEach((side) => {
            ctx.strokeStyle = "#52702D";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.quadraticCurveTo(side * span * 0.5, y - 14, side * span, y - 6);
            ctx.stroke();
            for (let j = 1; j <= 6; j++) {
              const lt = j / 6;
              ctx.fillStyle = (i + j) % 2 === 0 ? "#4D6D27" : "#6A893A";
              ctx.beginPath();
              ctx.ellipse(side * span * lt, y - 8 * lt, (1 - lt * 0.5) * 9, (1 - lt * 0.5) * 18, side * 0.45, 0, Math.PI * 2);
              ctx.fill();
            }
          });
        }
        ctx.restore();
      }

      drawPressedFern(252, 310, 0.92, -0.06);
      drawPressedFern(768, 290, 0.88, 0.08);

      // Botanical specimen calligraphy notes
      ctx.fillStyle = "#54493A";
      ctx.font = "italic 22px Georgia, serif";
      ctx.fillText("Pteridium aquilinum · Field 5, St Briavels", 64, 578);
      ctx.font = "16px monospace";
      ctx.fillText("PLATE IV · CROZIER BOTANICAL FOLIO", 580, 578);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      return tex;
    }

    // =========================================================================
    // 0. HDR PROCEDURAL ARCHITECTURAL STUDIO PMREM (BAKED ONCE AT STARTUP, 0.0ms/FRAME)
    // =========================================================================
    if (renderer && typeof THREE.PMREMGenerator === "function") {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x6e6252);

        const makeHdrMat = (r, g, b) =>
          new THREE.MeshBasicMaterial({
            color: new THREE.Color().setRGB(r, g, b),
            side: THREE.DoubleSide,
            toneMapped: false,
          });

        // Grounded warm stone-and-plaster surround shell (prevents ambient washout)
        envScene.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(22, 18, 12),
            new THREE.MeshBasicMaterial({ color: 0x7a6c5a, side: THREE.BackSide, toneMapped: false })
          )
        );

        // Dark warm oak/stone floor anchor (gives brass, glass & CAD parts crisp dark contrast!)
        const floorAnchor = new THREE.Mesh(
          new THREE.PlaneGeometry(30, 30),
          new THREE.MeshBasicMaterial({ color: 0x35271a, side: THREE.DoubleSide, toneMapped: false })
        );
        floorAnchor.position.set(0, -5.5, 0);
        floorAnchor.rotation.x = -Math.PI / 2;
        envScene.add(floorAnchor);

        // North gable warm golden-hour window surround + calibrated twin arched sun highlights
        // (kept below blinding levels so enclosed interior rooms never pick up phantom sky glare)
        const northSurround = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), makeHdrMat(0.92, 0.82, 0.66));
        northSurround.position.set(1.5, 3.2, -13.5);
        envScene.add(northSurround);

        [-2.4, 2.4].forEach((wx) => {
          const sunArchSpot = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6), makeHdrMat(1.85, 1.5, 1.02));
          sunArchSpot.position.set(wx + 0.8, 3.0, -12.6);
          envScene.add(sunArchSpot);
        });

        // Warm oak rafter ceiling bounce framing a soft Cotswold north-sky zenith skylight
        const ceilingBounce = new THREE.Mesh(
          new THREE.PlaneGeometry(24, 24),
          new THREE.MeshBasicMaterial({ color: 0x62482e, side: THREE.DoubleSide, toneMapped: false })
        );
        ceilingBounce.position.set(0, 9.5, 0);
        ceilingBounce.rotation.x = Math.PI / 2;
        envScene.add(ceilingBounce);

        const northSkyZenith = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 9.5), makeHdrMat(0.92, 1.08, 1.28));
        northSkyZenith.position.set(-1.5, 9.1, -2.5);
        northSkyZenith.rotation.x = Math.PI / 2;
        envScene.add(northSkyZenith);

        // East Foundry Studio 2700K amber wash + focused tungsten task-lamp specular spots
        const amberStudioWall = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), makeHdrMat(0.86, 0.58, 0.3));
        amberStudioWall.position.set(12.5, 2.4, -0.5);
        amberStudioWall.rotation.y = -Math.PI / 2;
        envScene.add(amberStudioWall);

        [-3.5, 0.0, 3.5].forEach((lz) => {
          const lampSpot = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), makeHdrMat(2.1, 1.35, 0.62));
          lampSpot.position.set(11.8, 2.2, lz);
          lampSpot.rotation.y = -Math.PI / 2;
          envScene.add(lampSpot);
        });

        // West Gallery lime-plaster bounce + subtle warm brass picture-light highlights
        const westBounce = new THREE.Mesh(
          new THREE.PlaneGeometry(18, 8),
          new THREE.MeshBasicMaterial({ color: 0x7c6e5c, side: THREE.DoubleSide, toneMapped: false })
        );
        westBounce.position.set(-12.5, 2.4, 0);
        westBounce.rotation.y = Math.PI / 2;
        envScene.add(westBounce);

        [-3.0, 2.5].forEach((lz) => {
          const sconceSpot = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2), makeHdrMat(1.45, 1.04, 0.6));
          sconceSpot.position.set(-11.8, 3.1, lz);
          sconceSpot.rotation.y = Math.PI / 2;
          envScene.add(sconceSpot);
        });

        // South Conservatory soft garden daylight bounce
        const southGardenFill = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), makeHdrMat(0.86, 0.92, 0.86));
        southGardenFill.position.set(2.0, 2.6, 13.5);
        southGardenFill.rotation.y = Math.PI;
        envScene.add(southGardenFill);

        const envRT = pmrem.fromScene(envScene, 0.032);
        scene.environment = envRT.texture;
        pmrem.dispose();
        envScene.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
      } catch (_) {}
      // Keep the HDR architectural studio PMREM permanently (0.0 ms/frame, rich brass/glass speculars, zero HDRI washout).
    }

    // =========================================================================
    // EXTERNAL PBR TEXTURES (WITH PROCEDURAL FALLBACKS) & SHARED MATERIALS
    // =========================================================================
    function getPBRSet(slotKey, repX, repY, fallbackFn) {
      if (T && typeof T.loadPBRSet === "function") {
        try {
          const loaded = T.loadPBRSet(slotKey, repX, repY, renderer);
          if (loaded && loaded.map) return loaded;
        } catch (_) {}
      }
      return fallbackFn(repX, repY);
    }

    const stonePBR = getPBRSet("limestoneWall", 1.55, 1.45, (rx, ry) => T.createCotswoldStonePBR(rx, ry));
    const stoneArchPBR = getPBRSet("limestoneWall", 0.36, 0.36, (rx, ry) => T.createCotswoldStonePBR(rx, ry));
    const stonePierPBR = getPBRSet("limestoneWall", 0.55, 2.1, (rx, ry) => T.createCotswoldStonePBR(rx, ry));
    const dressedStonePBR = getPBRSet("dressedLimestone", 1.35, 1.35, (rx, ry) => T.createCotswoldStonePBR(rx, ry));
    const voussoirPBR = getPBRSet("dressedLimestone", 0.42, 0.36, (rx, ry) => T.createCotswoldStonePBR(rx, ry));
    const dryStoneWallPBR = getPBRSet("rubbleLimestone", 0.65, 0.46, (rx, ry) => T.createCotswoldStonePBR(rx, ry));
    const dryStoneCopePBR = voussoirPBR;
    const flagstonePBR = getPBRSet("flagstoneFloor", 1.0, 1.0, (rx, ry) => T.createFlagstonePBR(rx, ry));
    const patioFlagPBR = flagstonePBR;
    const plasterPBR = getPBRSet("limePlaster", 3.2, 2.2, (rx, ry) => T.createLimePlasterPBR(rx, ry));
    const oakPlanksPBR = getPBRSet("oakPlanks", 1.0, 1.0, (rx, ry) => T.createOakFloorPBR(rx, ry));
    const woolRugPBR = getPBRSet("woolRug", 4.6, 4.0, () => ({
      map: T.createWovenRugTexture("#DFD6C5", "#143D6B", "#C96442"),
      normalMap: null,
      roughnessMap: null,
    }));

    const darkOakPBR = getPBRSet("weatheredOak", 1.8, 1.0, (rx, ry) => T.createWoodPBR("#453121", "#23170E", 401, rx, ry, 145, 195));
    const portalOakPBR = darkOakPBR;
    const lightOakPBR = getPBRSet("honeyOak", 1.4, 1.4, (rx, ry) => T.createWoodPBR("#BC8F5B", "#7B562E", 402, rx, ry, 110, 160));
    const walnutPBR = getPBRSet("oiledWalnut", 1.4, 1.4, (rx, ry) => T.createWoodPBR("#573620", "#2A160A", 403, rx, ry, 86, 134));
    const charredOakPBR = getPBRSet("smokedOak", 2.0, 2.0, (rx, ry) => T.createWoodPBR("#2F241D", "#17110D", 407, rx, ry, 165, 220));
    const ironPBR = getPBRSet("blackenedSteel", 1.5, 1.5, () => ({ map: null, normalMap: null, roughnessMap: null }));
    const slateRoofPBR = getPBRSet("welshSlate", 4.0, 3.0, () => ({ map: null, normalMap: null, roughnessMap: null }));
    const terracottaPBR = getPBRSet("terracottaClay", 2.0, 2.0, () => ({ map: null, normalMap: null, roughnessMap: null }));
    const leatherPBR = getPBRSet("tuftedLeather", 2.2, 2.2, () => ({ map: null, normalMap: null, roughnessMap: null }));
    const brassPBR = T.createBrushedBrassPBR(1, 1);
    const flutedPBR = T.createFlutedGlassPBR(4, 1);
    const shadowTex = T.createContactShadowTexture();
    const fernTexMoss = T.createFernFrondTexture("moss");
    const fernTexLush = T.createFernFrondTexture("lush");
    const fernTexAutumn = T.createFernFrondTexture("autumn");

    function makeStandardMat(pbr, extra, opts = {}) {
      const cfg = Object.assign({}, extra);
      if (!opts.noMap && pbr && pbr.map) cfg.map = pbr.map;
      if (!opts.noNormalMap && pbr && pbr.normalMap) cfg.normalMap = pbr.normalMap;
      if (!opts.noRoughMap && pbr && pbr.roughnessMap) cfg.roughnessMap = pbr.roughnessMap;
      return new THREE.MeshStandardMaterial(cfg);
    }

    // Zero-cost Architectural Crevice Shading + World-Space Anti-Tiling + Flagstone Tile Sheen + Warm/Cool Bounce (onBeforeCompile, ~0.1ms/frame)
    function applyArchitecturalShading(mat, opts = {}) {
      if (!mat) return mat;
      const isFloor = Boolean(opts.isFloor);
      const tileSheen = Boolean(opts.tileSheen);
      const floorCrevice = typeof opts.floorCrevice === "number" ? opts.floorCrevice : isFloor ? 1.0 : 0.76;
      const eaveCrevice = typeof opts.eaveCrevice === "number" ? opts.eaveCrevice : isFloor ? 1.0 : 0.78;
      const eaveStart = typeof opts.eaveStart === "number" ? opts.eaveStart : 3.45;
      const eaveEnd = typeof opts.eaveEnd === "number" ? opts.eaveEnd : 4.55;
      const snugCornerAO = Boolean(opts.snugCornerAO);
      const albedoVar = typeof opts.albedoVar === "number" ? opts.albedoVar : 0.12;
      const roughVar = typeof opts.roughVar === "number" ? opts.roughVar : 0.16;
      const freq = typeof opts.freq === "number" ? opts.freq : 0.38;
      const creviceBoost = typeof opts.creviceBoost === "number" ? opts.creviceBoost : 0.0;
      const bounceStrength = typeof opts.bounceStrength === "number" ? opts.bounceStrength : 0.52;

      const cacheKey = `archShade3_${isFloor ? "F" : "W"}_${tileSheen ? "T" : "N"}_${snugCornerAO ? "S" : "0"}_${floorCrevice.toFixed(2)}_${eaveCrevice.toFixed(2)}_${albedoVar.toFixed(2)}_${roughVar.toFixed(2)}_${creviceBoost.toFixed(2)}`;
      mat.customProgramCacheKey = () => cacheKey;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader =
          "varying vec3 vArchWorldPos;\nvarying vec3 vArchWorldNorm;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            vec4 archWp = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              archWp = instanceMatrix * archWp;
            #endif
            archWp = modelMatrix * archWp;
            vArchWorldPos = archWp.xyz;
            vec3 archWn = objectNormal;
            #ifdef USE_INSTANCING
              archWn = mat3(instanceMatrix) * archWn;
            #endif
            vArchWorldNorm = normalize(mat3(modelMatrix) * archWn);`
          );

        shader.fragmentShader =
          `varying vec3 vArchWorldPos;
          varying vec3 vArchWorldNorm;
          float archHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float archNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(archHash(i), archHash(i + vec2(1.0, 0.0)), u.x),
              mix(archHash(i + vec2(0.0, 1.0)), archHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }\n` +
          shader.fragmentShader
            .replace(
              "#include <map_fragment>",
              `#include <map_fragment>
              vec2 archCoord = ${isFloor ? "vArchWorldPos.xz" : "vec2(vArchWorldPos.x + vArchWorldPos.z, vArchWorldPos.y * 1.15)"};
              float archN1 = archNoise(archCoord * ${freq.toFixed(3)});
              float archN2 = archNoise(archCoord * ${(freq * 2.35).toFixed(3)} + vec2(17.3, 9.1));
              float archMacro = (archN1 * 0.62 + archN2 * 0.38) - 0.5;
              ${tileSheen ? "float archTileCell = archHash(floor(vArchWorldPos.xz * 1.38)) - 0.5;" : "float archTileCell = 0.0;"}
              diffuseColor.rgb *= (1.0 + archMacro * ${albedoVar.toFixed(3)} + archTileCell * ${tileSheen ? "0.042" : "0.0"});
              ${creviceBoost > 0.001 ? `float archLumaC = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
              float archMortar = smoothstep(0.18, 0.52, archLumaC);
              diffuseColor.rgb *= mix(${(1.0 - creviceBoost).toFixed(3)}, 1.02, archMortar);` : ""}
              float archVertMask = 1.0 - smoothstep(0.42, 0.76, abs(vArchWorldNorm.y));
              float archSkirtAO = mix(1.0, mix(${floorCrevice.toFixed(3)}, 1.0, smoothstep(0.0, 0.42, vArchWorldPos.y)), archVertMask);
              float archEaveAO = mix(1.0, mix(1.0, ${eaveCrevice.toFixed(3)}, smoothstep(${eaveStart.toFixed(2)}, ${eaveEnd.toFixed(2)}, vArchWorldPos.y)), archVertMask);
              float archCornerAO = 1.0;
              ${snugCornerAO ? `// True vertical room-corner ambient occlusion inside the Screening Snug (x:-12.2..-4.51, z:-0.32..9.18)
              float dSnugX = min(abs(vArchWorldPos.x + 12.19), abs(vArchWorldPos.x + 4.51));
              float dSnugZ = min(abs(vArchWorldPos.z + 0.32), abs(vArchWorldPos.z - 9.18));
              float cornerDist = length(vec2(dSnugX, dSnugZ));
              float deepCorner = mix(0.56, 1.0, smoothstep(0.0, 1.75, cornerDist));
              archCornerAO = mix(1.0, deepCorner, archVertMask);` : ""}
              // Room-aware perimeter wall-to-floor & deep corner grounding shadow (respecting open portals!)
              float archFloorEdge = 1.0;
              float archSpecOcc = archSkirtAO * archEaveAO * archCornerAO;
              ${isFloor ? `vec2 fp = vArchWorldPos.xz;
              float px = 0.0;
              float pz = 0.0;
              // West wing outer wall (x = -12.19)
              if (fp.x < -10.5 && fp.y > -9.6 && fp.y < 9.6) {
                px = max(px, 1.0 - smoothstep(0.0, 0.85, abs(fp.x + 12.19)));
              }
              // West wing / Gallery dividing wall (x = -4.35, open at Snug portal z:2.20..5.20 & Library portal z:-5.8..-2.8)
              if (fp.x > -6.0 && fp.x < -2.9 && fp.y > -9.5 && fp.y < 9.5) {
                float openPortal = max(
                  smoothstep(2.0, 2.35, fp.y) * (1.0 - smoothstep(5.05, 5.4, fp.y)),
                  smoothstep(-5.95, -5.55, fp.y) * (1.0 - smoothstep(-2.95, -2.55, fp.y))
                );
                float wallLineX = fp.x < -4.2 ? -4.51 : -3.92;
                px = max(px, (1.0 - openPortal) * (1.0 - smoothstep(0.0, 0.82, abs(fp.x - wallLineX))));
              }
              // Snug / Library partition wall (z = -0.32, open at Library doorway x:-9.60..-6.60)
              if (fp.x < -4.2 && fp.y > -1.8 && fp.y < 1.2) {
                float openLibDoor = smoothstep(-9.75, -9.4, fp.x) * (1.0 - smoothstep(-6.8, -6.45, fp.x));
                pz = max(pz, (1.0 - openLibDoor) * (1.0 - smoothstep(0.0, 0.88, abs(fp.y + 0.32))));
              }
              // South & North barn perimeter walls (z = +9.18, z = -9.2)
              if (fp.y > 7.6 && fp.y < 9.6 && fp.x > -12.5 && fp.x < 12.6) {
                pz = max(pz, 1.0 - smoothstep(0.0, 0.78, abs(fp.y - 9.18)));
              }
              if (fp.y < -7.6 && fp.y > -9.6 && fp.x > -12.5 && fp.x < 12.6) {
                pz = max(pz, 1.0 - smoothstep(0.0, 0.78, abs(fp.y + 9.2)));
              }
              float cornerPocket = px * pz;
              archFloorEdge = (1.0 - 0.22 * max(px, pz)) * (1.0 - 0.28 * cornerPocket);
              // Physically-based Specular Occlusion: kill phantom IBL sky-glare in enclosed rooms & corners!
              float wallSpecBlock = clamp(max(px, pz) * 0.82 + cornerPocket * 0.65, 0.0, 1.0);
              archSpecOcc = mix(1.0, 0.12, wallSpecBlock);
              // Screening Snug enclosure (solid roof, no north skylight): allow subtle sheen only near South window / Gallery portal
              float inSnug = smoothstep(-4.15, -4.75, fp.x) * smoothstep(-0.65, 0.05, fp.y) * (1.0 - smoothstep(9.0, 9.6, fp.y));
              float snugWinProx = 1.0 - smoothstep(0.8, 4.6, length(fp - vec2(-8.9, 9.1)));
              float snugPortalProx = 1.0 - smoothstep(0.4, 3.0, length(fp - vec2(-4.45, 3.7)));
              float snugSpecKeep = mix(0.18, 0.72, clamp(max(snugWinProx, snugPortalProx * 0.8), 0.0, 1.0));
              archSpecOcc *= mix(1.0, snugSpecKeep, inSnug);
              // Crozier Library enclosure: calm grazing sky sheen away from skylight & north window
              float inLib = smoothstep(-4.0, -4.65, fp.x) * smoothstep(0.1, -0.55, fp.y);
              float libSkyProx = 1.0 - smoothstep(1.2, 4.4, length(fp - vec2(-8.0, -5.2)));
              archSpecOcc *= mix(1.0, mix(0.28, 0.65, libSkyProx), inLib);` : ""}
              diffuseColor.rgb *= archSkirtAO * archEaveAO * archCornerAO * archFloorEdge;
              float archWarmFloor = (1.0 - smoothstep(0.0, 1.15, vArchWorldPos.y)) * ${bounceStrength.toFixed(3)};
              float archCoolSky = max(vArchWorldNorm.y, 0.0) * ${(bounceStrength * 0.42).toFixed(3)};
              diffuseColor.rgb *= mix(vec3(1.0), vec3(1.028, 0.994, 0.95), archWarmFloor);
              diffuseColor.rgb *= mix(vec3(1.0), vec3(0.978, 0.996, 1.024), archCoolSky);`
            )
            .replace(
              "#include <roughnessmap_fragment>",
              `#include <roughnessmap_fragment>
              roughnessFactor = clamp(roughnessFactor + archMacro * ${roughVar.toFixed(3)} + archTileCell * ${tileSheen ? "0.15" : "0.0"}, ${isFloor ? "0.60" : "0.24"}, 0.99);`
            )
            .replace(
              "#include <aomap_fragment>",
              `#include <aomap_fragment>
              reflectedLight.indirectSpecular *= archSpecOcc;
              reflectedLight.indirectDiffuse *= mix(1.0, archFloorEdge, ${isFloor ? "0.45" : "0.0"});`
            );
      };
      return mat;
    }

    const matStone = applyArchitecturalShading(
      makeStandardMat(stonePBR, {
        normalScale: new THREE.Vector2(1.48, 1.48),
        color: 0xe6d4b2,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.68,
      }, { noRoughMap: true }),
      { albedoVar: 0.16, roughVar: 0.16, freq: 0.44, floorCrevice: 0.72, eaveCrevice: 0.78, creviceBoost: 0.26 }
    );
    const matStoneArch = applyArchitecturalShading(
      makeStandardMat(stoneArchPBR, {
        normalScale: new THREE.Vector2(1.45, 1.45),
        color: 0xe6d4b2,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.68,
      }, { noRoughMap: true }),
      { albedoVar: 0.15, roughVar: 0.16, freq: 0.44, floorCrevice: 0.72, eaveCrevice: 0.8, eaveStart: 4.15, eaveEnd: 5.5, creviceBoost: 0.25 }
    );
    const matStonePier = applyArchitecturalShading(
      makeStandardMat(stonePierPBR, {
        normalScale: new THREE.Vector2(1.42, 1.42),
        color: 0xe6d4b2,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.68,
      }, { noRoughMap: true }),
      { albedoVar: 0.15, roughVar: 0.16, freq: 0.46, floorCrevice: 0.71, eaveCrevice: 0.79, creviceBoost: 0.24 }
    );
    // Distinct honed dressed Cotswold ashlar limestone for arch voussoirs, keystones, pilasters & sills (Target 2 two-tier contrast!)
    const matStoneDressed = applyArchitecturalShading(
      makeStandardMat(dressedStonePBR, {
        normalScale: new THREE.Vector2(0.88, 0.88),
        color: 0xf2e5cc,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0.78,
      }, { noRoughMap: true }),
      { albedoVar: 0.09, roughVar: 0.12, freq: 0.55, floorCrevice: 0.82, eaveCrevice: 0.86, creviceBoost: 0.1 }
    );
    const matVoussoir = applyArchitecturalShading(
      makeStandardMat(voussoirPBR, {
        normalScale: new THREE.Vector2(1.22, 1.22),
        color: 0xebd9b8,
        roughness: 0.82,
        metalness: 0.02,
        envMapIntensity: 0.76,
      }, { noRoughMap: true }),
      { albedoVar: 0.14, roughVar: 0.14, freq: 0.9, floorCrevice: 0.84, eaveCrevice: 0.86, creviceBoost: 0.14 }
    );
    const matArchMortar = new THREE.MeshStandardMaterial({
      color: 0x4b4032,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.4,
    });
    const matDryStoneWall = makeStandardMat(dryStoneWallPBR, {
      normalScale: new THREE.Vector2(1.52, 1.52),
      color: 0xcbc0a8,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.58,
    }, { noRoughMap: true });
    const matDryStoneCope = makeStandardMat(dryStoneCopePBR, {
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0xd9cdb4,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.62,
    }, { noRoughMap: true });
    const matZinc = applyArchitecturalShading(
      makeStandardMat(slateRoofPBR, {
        normalScale: new THREE.Vector2(0.95, 0.95),
        color: 0x5c646d,
        roughness: 0.62,
        metalness: 0.34,
        envMapIntensity: 1.0,
      }, { noRoughMap: true }),
      { albedoVar: 0.1, roughVar: 0.14, freq: 0.65, floorCrevice: 0.9, eaveCrevice: 0.86 }
    );
    const matFlagstone = applyArchitecturalShading(
      makeStandardMat(flagstonePBR, {
        normalScale: new THREE.Vector2(1.18, 1.18),
        color: 0xdccbb2,
        roughness: 0.78,
        metalness: 0.01,
        envMapIntensity: 0.44,
      }),
      { isFloor: true, tileSheen: true, albedoVar: 0.11, roughVar: 0.16, freq: 0.36, creviceBoost: 0.19 }
    );
    const matPatioFlagstone = applyArchitecturalShading(
      makeStandardMat(patioFlagPBR, {
        normalScale: new THREE.Vector2(1.12, 1.12),
        color: 0xd9c8ae,
        roughness: 0.8,
        metalness: 0.01,
        envMapIntensity: 0.48,
      }),
      { isFloor: true, tileSheen: true, albedoVar: 0.12, roughVar: 0.16, freq: 0.38, creviceBoost: 0.16 }
    );
    const matPlaster = applyArchitecturalShading(
      makeStandardMat(plasterPBR, {
        normalScale: new THREE.Vector2(1.12, 1.12),
        color: 0xf6eedc,
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: 0.7,
      }, { noRoughMap: true }),
      { albedoVar: 0.15, roughVar: 0.18, freq: 0.36, floorCrevice: 0.74, eaveCrevice: 0.78 }
    );
    const snugPlasterPBR = T.createSeamlessSnugPlasterPBR(1.6, 1.1);
    const matSnugPlaster = applyArchitecturalShading(
      makeStandardMat(snugPlasterPBR, {
        normalScale: new THREE.Vector2(0.24, 0.24),
        color: 0xffffff,
        roughness: 0.91,
        metalness: 0.0,
        envMapIntensity: 0.62,
      }, { noRoughMap: true }),
      {
        albedoVar: 0.085,
        roughVar: 0.09,
        freq: 0.28,
        floorCrevice: 0.78,
        eaveCrevice: 0.80,
        eaveStart: 2.85,
        eaveEnd: 3.46,
        snugCornerAO: true,
      }
    );
    const matCeilingPlaster = applyArchitecturalShading(
      makeStandardMat(plasterPBR, {
        normalScale: new THREE.Vector2(0.68, 0.68),
        color: 0xeee2cc,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.66,
      }, { noRoughMap: true }),
      { albedoVar: 0.1, roughVar: 0.12, freq: 0.32, floorCrevice: 1.0, eaveCrevice: 0.88 }
    );
    const matOakFloor = applyArchitecturalShading(
      makeStandardMat(oakPlanksPBR, {
        normalScale: new THREE.Vector2(1.05, 1.05),
        color: 0xd4b690,
        roughness: 0.8,
        metalness: 0.0,
        envMapIntensity: 0.36,
      }),
      { isFloor: true, albedoVar: 0.11, roughVar: 0.14, freq: 0.34 }
    );
    const matSmokedOakFloor = applyArchitecturalShading(
      makeStandardMat(oakPlanksPBR, {
        normalScale: new THREE.Vector2(1.02, 1.02),
        color: 0xa47f5a,
        roughness: 0.78,
        metalness: 0.0,
        envMapIntensity: 0.36,
      }),
      { isFloor: true, albedoVar: 0.11, roughVar: 0.14, freq: 0.34 }
    );
    const matWoolRug = makeStandardMat(woolRugPBR, {
      normalScale: new THREE.Vector2(1.18, 1.18),
      color: 0xe6dbc6,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.62,
    }, { noRoughMap: true });
    const matDarkOak = applyArchitecturalShading(
      makeStandardMat(darkOakPBR, {
        color: 0xcda982,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughness: 0.74,
        metalness: 0.04,
        envMapIntensity: 0.96,
      }, { noRoughMap: true }),
      { albedoVar: 0.12, roughVar: 0.14, freq: 0.55, floorCrevice: 0.78, eaveCrevice: 0.8 }
    );
    const matPortalOak = applyArchitecturalShading(
      makeStandardMat(portalOakPBR, {
        color: 0xdab488,
        normalScale: new THREE.Vector2(1.26, 1.26),
        roughness: 0.66,
        metalness: 0.04,
        envMapIntensity: 1.0,
      }, { noRoughMap: true }),
      { albedoVar: 0.12, roughVar: 0.14, freq: 0.6, floorCrevice: 0.76, eaveCrevice: 0.82 }
    );
    const matCharredOak = makeStandardMat(charredOakPBR, {
      color: 0x7a624c,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.88,
    }, { noMap: true, noRoughMap: true });
    const matLightOak = makeStandardMat(lightOakPBR, {
      color: 0xedd9bc,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughness: 0.58,
      metalness: 0.04,
      envMapIntensity: 1.02,
    });
    const matWalnut = makeStandardMat(walnutPBR, {
      color: 0xe6be92,
      normalScale: new THREE.Vector2(1.08, 1.08),
      roughness: 0.44,
      metalness: 0.05,
      envMapIntensity: 1.26,
    });
    // Rich deep satin-oiled dark walnut for Snug skirting, portal architraves, credenza & frames (zero sky-glare blowout!)
    const matSnugWalnut = makeStandardMat(walnutPBR, {
      color: 0x8f6647,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughness: 0.56,
      metalness: 0.03,
      envMapIntensity: 0.42,
    });
    const matIron = makeStandardMat(ironPBR, {
      color: 0x1e2228,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughness: 0.42,
      metalness: 0.82,
      envMapIntensity: 1.2,
    }, { noMap: true, noRoughMap: true });
    const matBrass = makeStandardMat(brassPBR, {
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0xd4b062,
      roughness: 0.46,
      metalness: 0.9,
      envMapIntensity: 1.56,
    });
    const matPlinthBrass = makeStandardMat(brassPBR, {
      normalScale: new THREE.Vector2(0.38, 0.38),
      color: 0xc29a4e,
      roughness: 0.52,
      metalness: 0.88,
      envMapIntensity: 1.5,
    });
    const matBrushedAlu = makeStandardMat(ironPBR, {
      color: 0xd4dae0,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.32,
    });
    const matPrussian = new THREE.MeshStandardMaterial({
      color: 0x143d6b,
      roughness: 0.38,
      metalness: 0.16,
      envMapIntensity: 1.05,
    });
    const matOrangeCutter = new THREE.MeshStandardMaterial({
      color: 0xe8742a,
      roughness: 0.34,
      metalness: 0.22,
      envMapIntensity: 1.08,
    });
    const matClay = makeStandardMat(terracottaPBR, { color: 0xe2835a, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.76, metalness: 0.02, envMapIntensity: 0.86 }, { noRoughMap: true });
    const matTerracotta = makeStandardMat(terracottaPBR, { color: 0xd8764e, normalScale: new THREE.Vector2(0.92, 0.92), roughness: 0.82, metalness: 0.02, envMapIntensity: 0.82 }, { noRoughMap: true });
    const matMoss = new THREE.MeshStandardMaterial({ color: 0x4a6b22, roughness: 0.76, metalness: 0.02, envMapIntensity: 0.8 });
    const matLeather = makeStandardMat(leatherPBR, { color: 0x945a38, normalScale: new THREE.Vector2(0.92, 0.92), roughness: 0.46, metalness: 0.05, envMapIntensity: 1.1 });
    const matLinenCushion = makeStandardMat(woolRugPBR, { color: 0xe4dcc8, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.92, metalness: 0.0, envMapIntensity: 0.68 });
    const matAcousticFelt = new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.45 });
    const matMatBoard = new THREE.MeshStandardMaterial({ color: 0xf2ebdc, roughness: 0.94, envMapIntensity: 0.68 });
    const matWarmGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.48, 1.24, 0.76) });
    const matShadow = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

    // Fast single-pass Fresnel architectural & vitrine glass (crystal-clear straight-on, crisp grazing sheen!)
    const matClearGlass = new THREE.MeshPhysicalMaterial({
      color: 0xeef5f7,
      transmission: 0,
      transparent: true,
      opacity: 0.085,
      roughness: 0.05,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.95,
      envMapIntensity: 1.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    matClearGlass.customProgramCacheKey = () => "fresnelGlass_v1";
    matClearGlass.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        `float gNdotV = abs(dot(normalize(normal), normalize(vViewPosition)));
        float gFresnel = pow(1.0 - clamp(gNdotV, 0.0, 1.0), 2.5);
        gl_FragColor.a = clamp(gl_FragColor.a * (0.45 + gFresnel * 3.1), 0.03, 0.42);
        gl_FragColor.rgb += vec3(0.32, 0.29, 0.24) * gFresnel * 0.55;
        #include <dithering_fragment>`
      );
    };

    // Translucent vertically-fluted/reeded architectural glass with warm amber glow from Room 2!
    const matFlutedGlass = new THREE.MeshPhysicalMaterial({
      map: flutedPBR.map,
      normalMap: flutedPBR.normalMap,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: flutedPBR.roughnessMap,
      color: 0xf7cf94,
      emissive: 0x7c4512,
      emissiveIntensity: 0.45,
      transmission: 0,
      transparent: true,
      opacity: 0.62,
      roughness: 0.34,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      reflectivity: 0.92,
      envMapIntensity: 1.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    function addContactShadow(x, z, w, d, y = 0.008) {
      pushBatchItem("plane", _staticPlaneGeo, matShadow, false, false, x, y, z, w, d, 1, -Math.PI / 2, 0, 0);
    }

    // =========================================================================
    // EXTERNAL CC0 GLTF/GLB MODEL LOADER WITH CLEAN FALLBACK REPLACEMENT
    // =========================================================================
    const MODEL_ALIASES = {
      sofa: ["sofa", "sofa_02"],
      armchair: ["armchair", "mid_century_lounge_chair", "loungeChair"],
      coffeeTable: ["coffeeTable", "coffee_table", "coffee_table_round_01"],
      deskLamp: ["deskLamp", "desk_lamp", "desk_lamp_arm_01"],
      books: ["books", "book_encyclopedia_set_01"],
      mug: ["mug", "jug", "jug_01"],
      fern: ["fern", "fern_02"],
      plant2: ["plant2", "potted_plant_02"],
      plant3: ["plant3", "potted_plant_04", "plant4"],
      cabinet: ["cabinet", "modern_wooden_cabinet"],
      stool: ["stool", "wooden_stool_02"],
      marbleBust: ["marbleBust", "marble_bust_01"],
      sofaVintage: ["sofaVintage", "sofa_03"],
      modernArmchair: ["modernArmchair", "modern_arm_chair_01"],
      ceramicVase: ["ceramicVase", "ceramic_vase_01"],
      antiqueVase: ["antiqueVase", "antique_ceramic_vase_01"],
      brassVase: ["brassVase", "brass_vase_03"],
      benchVice: ["benchVice", "bench_vice_01"],
      metalToolbox: ["metalToolbox", "metal_toolbox"],
      pliers: ["pliers"],
      wrench: ["wrench", "combination_wrench"],
    };

    const modelTemplateCache = new Map();

    function resolveManifestModelUrl(slotKey) {
      const models = manifest && manifest.models;
      if (!models || typeof models !== "object") return null;
      const candidates = MODEL_ALIASES[slotKey] || [slotKey];
      for (let i = 0; i < candidates.length; i++) {
        const entry = models[candidates[i]];
        if (!entry) continue;
        if (typeof entry === "string") return entry;
        const url = entry.url || entry.path || entry.file || entry.gltf || entry.glb;
        if (url) return url;
      }
      return null;
    }

    function loadModelTemplate(url) {
      if (modelTemplateCache.has(url)) return modelTemplateCache.get(url);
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
      modelTemplateCache.set(url, p);
      return p;
    }

    function placeExternalModel(slotKey, opts = {}) {
      const parent = opts.parent || scene;
      const x = opts.x || 0;
      const y = opts.y || 0;
      const z = opts.z || 0;
      const rotY = opts.rotY || 0;
      const targetHeight = opts.targetHeight || 0.8;
      const maxSpan = opts.maxSpan || null;
      const castShadow = opts.castShadow !== false;
      const receiveShadow = opts.receiveShadow !== false;
      const fallbackGroup = opts.fallbackGroup || null;

      const url = resolveManifestModelUrl(slotKey);
      if (fallbackGroup) {
        fallbackGroup.position.set(x, y, z);
        fallbackGroup.rotation.y = rotY;
        enableShadows(fallbackGroup, castShadow, receiveShadow);
        // Stay hidden while local GLB loads so furniture/plants never flash placeholders on hard refresh
        if (url) fallbackGroup.visible = false;
        parent.add(fallbackGroup);
      }

      if (!url) return fallbackGroup;

      loadModelTemplate(url).then((template) => {
        if (!template) {
          if (fallbackGroup) {
            fallbackGroup.visible = true;
            markShadowDirty();
          }
          return;
        }
        const clone = template.clone(true);
        clone.updateMatrixWorld(true);

        const rawBox = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        rawBox.getSize(size);
        const rawH = Math.max(size.y, 0.001);
        let scale = targetHeight / rawH;
        if (maxSpan) {
          const horiz = Math.max(size.x, size.z, 0.001);
          if (horiz * scale > maxSpan) {
            scale = maxSpan / horiz;
          }
        }
        clone.scale.multiplyScalar(scale);
        clone.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(clone);
        const center = new THREE.Vector3();
        box.getCenter(center);
        clone.position.set(-center.x, -box.min.y, -center.z);

        const holder = new THREE.Group();
        holder.position.set(x, y, z);
        holder.rotation.y = rotY;
        holder.add(clone);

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
                if ("envMapIntensity" in m) {
                  const isMetallic = typeof m.metalness === "number" && m.metalness > 0.35;
                  m.envMapIntensity = opts.envMapIntensity !== undefined ? opts.envMapIntensity : (isMetallic ? 1.05 : 0.44);
                }
                if (typeof opts.onMaterial === "function") opts.onMaterial(m, child);
              });
            }
          }
        });

        parent.add(holder);
        if (fallbackGroup && fallbackGroup.parent) {
          fallbackGroup.parent.remove(fallbackGroup);
        }
        markShadowDirty();
      });

      return fallbackGroup;
    }

    // =========================================================================
    // CRAFTED TIMBER & BOTANICAL FALLBACK PROPS (REPLACED WHEN GLTF LOADS)
    // =========================================================================
    function createCurvedFrondGeometry(width = 0.32, length = 0.76, droop = 0.24) {
      const geo = new THREE.PlaneGeometry(width, length, 2, 7);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i) + length * 0.5;
        const t = Math.max(0, Math.min(1, py / length));
        const archZ = Math.pow(t, 1.85) * droop;
        const cupZ = Math.abs(px) * 0.14 * Math.sin(t * Math.PI);
        pos.setY(i, py * (1 - t * 0.18));
        pos.setZ(i, archZ + cupZ);
      }
      geo.computeVertexNormals();
      return geo;
    }

    const potFrondGeo = createCurvedFrondGeometry(0.4, 0.86, 0.3);
    const matFernPotMoss = new THREE.MeshStandardMaterial({
      map: fernTexMoss,
      alphaTest: 0.38,
      roughness: 0.76,
      side: THREE.DoubleSide,
    });
    const matFernPotLush = new THREE.MeshStandardMaterial({
      map: fernTexLush,
      alphaTest: 0.38,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const matFernAutumn = new THREE.MeshStandardMaterial({
      map: fernTexAutumn,
      alphaTest: 0.38,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    const potPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.15, 0.0),
      new THREE.Vector2(0.165, 0.03),
      new THREE.Vector2(0.2, 0.24),
      new THREE.Vector2(0.23, 0.38),
      new THREE.Vector2(0.25, 0.4),
      new THREE.Vector2(0.25, 0.45),
      new THREE.Vector2(0.22, 0.46),
      new THREE.Vector2(0.2, 0.42),
    ];
    const terracottaPotGeo = new THREE.LatheGeometry(potPts, 20);
    const matSoil = new THREE.MeshStandardMaterial({ color: 0x33261b, roughness: 0.96 });

    function makeFallbackPottedFern(scale = 1.0, phase = 0, includePot = true) {
      const g = new THREE.Group();
      g.scale.setScalar(scale);
      if (includePot) {
        const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.03, 18), matTerracotta);
        saucer.position.y = 0.015;
        const pot = new THREE.Mesh(terracottaPotGeo, matTerracotta);
        pot.position.y = 0.02;
        const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 14), matSoil);
        soil.position.y = 0.42;
        g.add(saucer, pot, soil);
      }

      const cluster = new THREE.Group();
      cluster.position.y = includePot ? 0.43 : 0.0;
      for (let i = 0; i < 16; i++) {
        const inner = i < 5;
        const ang = (i / (inner ? 5 : 11)) * Math.PI * 2 + (inner ? 0.3 : 0);
        const blade = new THREE.Mesh(potFrondGeo, i % 2 === 0 ? matFernPotLush : matFernPotMoss);
        blade.rotation.y = ang;
        blade.rotation.x = inner ? 0.24 + (i % 2) * 0.1 : 0.62 + (i % 3) * 0.12;
        const sc = inner ? 0.78 : 0.94;
        blade.scale.set(sc, sc, sc);
        cluster.add(blade);
      }
      g.add(cluster);
      swayingFronds.push({ obj: cluster, phase, amp: 0.014 });
      return g;
    }

    function makeFallbackSofa() {
      const g = new THREE.Group();
      const matFabric = new THREE.MeshStandardMaterial({ color: 0x5c685a, roughness: 0.9 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.12, 0.88), matWalnut);
      plinth.position.y = 0.2;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.2, 0.78), matFabric);
      seat.position.set(0, 0.36, 0.04);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.5, 0.22), matFabric);
      back.position.set(0, 0.6, -0.34);
      [-0.96, 0.96].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.38, 0.86), matFabric);
        arm.position.set(ax, 0.46, 0);
        g.add(arm);
      });
      [[-0.9, -0.34], [0.9, -0.34], [-0.9, 0.34], [0.9, 0.34]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.14, 10), matWalnut);
        leg.position.set(lx, 0.07, lz);
        g.add(leg);
      });
      g.add(plinth, seat, back);
      return g;
    }

    function makeFallbackArmchair() {
      const g = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.66), matLeather);
      seat.position.set(0, 0.4, 0.04);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.14), matLeather);
      back.position.set(0, 0.68, -0.26);
      back.rotation.x = -0.18;
      [-0.36, 0.36].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.68), matWalnut);
        arm.position.set(ax, 0.58, 0);
        const postF = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.58, 10), matWalnut);
        postF.position.set(ax, 0.29, 0.28);
        const postB = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.58, 10), matWalnut);
        postB.position.set(ax, 0.29, -0.28);
        g.add(arm, postF, postB);
      });
      g.add(seat, back);
      return g;
    }

    function makeFallbackCoffeeTable() {
      const g = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.045, 28), matWalnut);
      top.position.y = 0.42;
      const shelf = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.025, 24), matLightOak);
      shelf.position.y = 0.16;
      g.add(top, shelf);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.41, 10), matWalnut);
        leg.position.set(Math.cos(ang) * 0.34, 0.205, Math.sin(ang) * 0.34);
        g.add(leg);
      }
      return g;
    }

    function makeFallbackDeskLamp() {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.09, 0.026, 16), matBrass);
      base.position.y = 0.013;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.38, 10), matBrass);
      stem.position.set(0, 0.2, -0.02);
      stem.rotation.x = 0.14;
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.13, 18), matBrass);
      shade.position.set(0, 0.38, 0.05);
      shade.rotation.x = 0.42;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), matWarmGlow);
      bulb.position.set(0, 0.34, 0.06);
      g.add(base, stem, shade, bulb);
      return g;
    }

    function makeFallbackBookStack() {
      const g = new THREE.Group();
      const colors = [0x143d6b, 0xc96442, 0x4a6b22];
      colors.forEach((col, i) => {
        const bk = new THREE.Mesh(
          new THREE.BoxGeometry(0.24 - i * 0.015, 0.036, 0.17 - i * 0.01),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.78 })
        );
        bk.position.set(0, 0.018 + i * 0.037, 0);
        bk.rotation.y = (i - 1) * 0.14;
        g.add(bk);
      });
      return g;
    }

    function makeFallbackMug() {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.105, 16), matClay);
      body.position.y = 0.052;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 8, 14, Math.PI), matClay);
      handle.position.set(0.044, 0.054, 0);
      handle.rotation.z = -Math.PI / 2;
      g.add(body, handle);
      return g;
    }

    // =========================================================================
    // 1. GOLDEN-HOUR WYE VALLEY SKY DOME & ARCHITECTURAL LIGHTING RIG
    // =========================================================================
    scene.background = new THREE.Color(0xdde8ef);
    scene.fog = new THREE.FogExp2(0xeadfc8, 0.0125);

    // Morning sun streams from North-East through the twin monumental North arches!
    const morningSunPos = new THREE.Vector3(14.5, 12.6, -26.5);
    const morningSunTarget = new THREE.Vector3(-1.8, 0.7, 1.8);
    const morningSunDir = morningSunPos.clone().sub(morningSunTarget).normalize();

    const skyDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uGroundColor: { value: new THREE.Color(0xd7c6a5) },
        uHorizonColor: { value: new THREE.Color(0xfbe3b8) },
        uMistColor: { value: new THREE.Color(0xe6ecec) },
        uZenithColor: { value: new THREE.Color(0x78a5cf) },
        uSunColor: { value: new THREE.Color(0xffd78d) },
        uSunCoreColor: { value: new THREE.Color(0xfff9e4) },
        uSunDir: { value: morningSunDir },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uGroundColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uMistColor;
        uniform vec3 uZenithColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunCoreColor;
        uniform vec3 uSunDir;
        varying vec3 vDir;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;

          // Warm Cotswold golden-hour horizon haze transitioning into crisp morning Gloucestershire sky
          vec3 col = mix(uGroundColor, uHorizonColor, smoothstep(-0.14, 0.015, h));
          col = mix(col, uMistColor, smoothstep(0.025, 0.14, h));
          col = mix(col, uZenithColor, smoothstep(0.11, 0.30, h));
          col = mix(col, uZenithColor * 0.78, smoothstep(0.32, 0.90, h));

          vec3 sDir = normalize(uSunDir);
          float sunDot = max(dot(dir, sDir), 0.0);
          vec2 dirXZ = normalize(dir.xz + vec2(1e-5));
          vec2 sunXZ = normalize(sDir.xz + vec2(1e-5));

          // Warm atmospheric Mie horizon scatter & multi-layer golden sun halo
          float aziGlow = pow(max(dot(dirXZ, sunXZ), 0.0), 2.6) * (1.0 - smoothstep(0.01, 0.22, max(h, 0.0)));
          float hazeBand = exp(-abs(h - 0.02) * 14.0) * 0.22;
          float broadGlow = pow(sunDot, 5.5) * 0.36;
          float innerHalo = pow(sunDot, 26.0) * 0.62;
          float sunDisc = smoothstep(0.9952, 0.9986, sunDot);

          // Delicate high-altitude wispy Cotswold morning cirrus catching sunlit gold
          if (h > 0.04) {
            vec2 cloudUv = dir.xz / (h + 0.18);
            float c1 = skyNoise(cloudUv * 1.35 + vec2(2.1, 4.7));
            float c2 = skyNoise(cloudUv * 3.1 + vec2(c1 * 0.7, -1.9));
            float wisp = smoothstep(0.56, 0.86, c1 * 0.65 + c2 * 0.35) * smoothstep(0.04, 0.16, h) * (1.0 - smoothstep(0.55, 0.92, h));
            vec3 cloudCol = mix(vec3(0.96, 0.95, 0.92), uSunCoreColor * 1.12, pow(sunDot, 3.0) * 0.65 + 0.2);
            col = mix(col, cloudCol, wisp * 0.26);
          }

          col += uSunColor * (aziGlow * 0.52 + hazeBand + broadGlow + innerHalo);
          col = mix(col, uSunCoreColor * 1.35, sunDisc * 0.94);

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(118, 32, 20), skyDomeMat);
    skyDome.renderOrder = -1;
    scene.add(skyDome);

    // Rich architectural chiaroscuro: grounded ambient fill + luminous raking golden sunlight!
    const hemi = new THREE.HemisphereLight(0xf3e4ca, 0x453525, 0.44);
    scene.add(hemi);

    const morningSun = new THREE.DirectionalLight(0xffdda0, 3.65);
    morningSun.position.copy(morningSunPos);
    morningSun.target.position.copy(morningSunTarget);
    morningSun.castShadow = true;
    morningSun.shadow.mapSize.set(2048, 2048);
    morningSun.shadow.camera.near = 8;
    morningSun.shadow.camera.far = 58;
    morningSun.shadow.camera.left = -15.5;
    morningSun.shadow.camera.right = 18.8;
    morningSun.shadow.camera.top = 13.5;
    morningSun.shadow.camera.bottom = -14.5;
    morningSun.shadow.bias = -0.00045;
    morningSun.shadow.normalBias = 0.022;
    morningSun.shadow.radius = 2.6;
    scene.add(morningSun);
    scene.add(morningSun.target);

    if (renderer && renderer.shadowMap) {
      renderer.shadowMap.autoUpdate = false;
    }

    const coolSkyBounce = new THREE.DirectionalLight(0xb8d0e8, 0.24);
    coolSkyBounce.position.set(-16, 11, 12);
    scene.add(coolSkyBounce);

    // 4 Carefully placed non-shadow architectural PointLights for distinct room moods!
    // 1. Warm 2700K Amber Foundry Studio glow (radiates warmly through fluted glass into Room 1!)
    const foundryAmberLight = new THREE.PointLight(0xffb054, 2.85, 16.5, 1.48);
    foundryAmberLight.position.set(7.9, 3.15, -2.2);
    scene.add(foundryAmberLight);

    // 2. Crozier Library crisp skylight daylight fill (tight radius so it never bleeds through the Snug partition wall!)
    const librarySkylightFill = new THREE.PointLight(0xeef5ff, 1.55, 7.6, 2.0);
    librarySkylightFill.position.set(-8.0, 3.45, -5.5);
    scene.add(librarySkylightFill);

    // 3. Walnut Screening Snug moody warm cove wash (tuned so brass sconces & window rake read cleanly!)
    const snugCoveLight = new THREE.PointLight(0xffb25e, 1.08, 9.2, 1.85);
    snugCoveLight.position.set(-8.5, 2.85, 4.7);
    scene.add(snugCoveLight);

    // 4. Botanical Gallery & Hi-Fi Credenza subtle warm fill (lets raking sun & picture lights lead!)
    const galleryWarmAccent = new THREE.PointLight(0xffd698, 1.12, 13.0, 1.55);
    galleryWarmAccent.position.set(0.6, 3.3, 1.4);
    scene.add(galleryWarmAccent);

    // =========================================================================
    // HELPER: DEEP-REVEAL BLACKENED-STEEL CASEMENT WINDOW BUILDER
    // =========================================================================
    function buildCasementWall({
      axis, // "x" (wall runs along X at fixed Z) or "z" (wall runs along Z at fixed X)
      fixedCoord,
      start,
      end,
      height,
      thickness,
      windows, // [{ center, width, sillY, headY, cols, rows }]
      matExterior,
      matInterior = null,
      interiorWalnutSill = false,
    }) {
      const length = end - start;
      const wallShape = new THREE.Shape();
      wallShape.moveTo(0, 0);
      wallShape.lineTo(length, 0);
      wallShape.lineTo(length, height);
      wallShape.lineTo(0, height);
      wallShape.closePath();

      windows.forEach((win) => {
        const localC = win.center - start;
        const hw = win.width / 2;
        const hole = new THREE.Path();
        hole.moveTo(localC - hw, win.sillY);
        hole.lineTo(localC + hw, win.sillY);
        hole.lineTo(localC + hw, win.headY);
        hole.lineTo(localC - hw, win.headY);
        hole.closePath();
        wallShape.holes.push(hole);
      });

      const geo = new THREE.ExtrudeGeometry(wallShape, {
        depth: thickness,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      const mesh = new THREE.Mesh(geo, matExterior);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (axis === "x") {
        // Wall spans X from start to end, thickness along Z centered on fixedCoord
        mesh.position.set(start, 0, fixedCoord - thickness / 2);
      } else {
        // Wall spans Z from start to end, thickness along X centered on fixedCoord
        mesh.rotation.y = -Math.PI / 2;
        mesh.position.set(fixedCoord + thickness / 2, 0, start);
      }
      scene.add(mesh);

      // Optional thin interior plaster lining with matching window cutouts
      if (matInterior) {
        const liningGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.025, bevelEnabled: false });
        const lining = new THREE.Mesh(liningGeo, matInterior);
        lining.receiveShadow = true;
        if (axis === "x") {
          const zOff = fixedCoord < 0 ? fixedCoord + thickness / 2 + 0.002 : fixedCoord - thickness / 2 - 0.027;
          lining.position.set(start, 0, zOff);
        } else {
          lining.rotation.y = -Math.PI / 2;
          const xOff = fixedCoord < 0 ? fixedCoord + thickness / 2 + 0.027 : fixedCoord - thickness / 2 - 0.002;
          lining.position.set(xOff, 0, start);
        }
        scene.add(lining);
      }

      // Crittall steel frames, sills, lintels & clear glass for every window opening (instanced bars!)
      windows.forEach((win) => {
        const wh = win.headY - win.sillY;
        const midY = win.sillY + wh / 2;
        const cols = win.cols || 3;
        const rows = win.rows || 2;
        const isX = axis === "x";

        const addWinBox = (bx, by, bw, bh, bd, mat, cast = false) => {
          if (isX) {
            batchBox(win.center + bx, by, fixedCoord, bw, bh, bd, mat, cast, true);
          } else {
            batchBox(fixedCoord, by, win.center - bx, bd, bh, bw, mat, cast, true);
          }
        };

        // Dressed limestone sill & lintel (or refined interior walnut sill + smoked-limewash reveal for Snug!)
        if (interiorWalnutSill && isX) {
          // Exterior Cotswold limestone sill & lintel (kept on exterior half so pale stone never protrudes into Snug)
          batchBox(win.center, win.sillY - 0.035, fixedCoord + 0.14, win.width + 0.24, 0.09, thickness * 0.72, matStoneDressed, true, true);
          batchBox(win.center, win.headY + 0.08, fixedCoord + 0.12, win.width + 0.34, 0.16, thickness * 0.68, matStoneDressed, true, true);
          // Interior sleek oiled-walnut sill ledge + recessed smoked-limewash jamb & head reveal linings
          batchBox(win.center, win.sillY - 0.012, fixedCoord - 0.16, win.width + 0.06, 0.042, thickness * 0.56, matSnugWalnut, false, true);
          if (matInterior) {
            const revD = thickness * 0.48;
            const revZ = fixedCoord - thickness * 0.26;
            batchBox(win.center - win.width / 2 + 0.008, midY, revZ, 0.024, wh, revD, matInterior, false, true);
            batchBox(win.center + win.width / 2 - 0.008, midY, revZ, 0.024, wh, revD, matInterior, false, true);
            batchBox(win.center, win.headY - 0.008, revZ, win.width, 0.024, revD, matInterior, false, true);
          }
        } else {
          addWinBox(0, win.sillY - 0.035, win.width + 0.24, 0.09, thickness + 0.14, matStoneDressed, true);
          addWinBox(0, win.headY + 0.08, win.width + 0.34, 0.16, thickness + 0.08, matStoneDressed, true);
        }

        // Perimeter blackened-steel Crittall frame + mullions
        addWinBox(0, win.sillY + 0.025, win.width, 0.05, 0.055, matIron, false);
        addWinBox(0, win.headY - 0.025, win.width, 0.05, 0.055, matIron, false);
        addWinBox(-win.width / 2 + 0.025, midY, 0.05, wh, 0.055, matIron, false);
        addWinBox(win.width / 2 - 0.025, midY, 0.05, wh, 0.055, matIron, false);

        for (let c = 1; c < cols; c++) {
          const mx = -win.width / 2 + (c / cols) * win.width;
          addWinBox(mx, midY, 0.028, wh - 0.06, 0.055, matIron, false);
        }
        for (let r = 1; r < rows; r++) {
          const my = win.sillY + (r / rows) * wh;
          addWinBox(0, my, win.width - 0.06, 0.026, 0.055, matIron, false);
        }

        const pane = new THREE.Mesh(new THREE.PlaneGeometry(win.width - 0.06, wh - 0.06), matClearGlass);
        if (isX) {
          pane.position.set(win.center, midY, fixedCoord);
        } else {
          pane.position.set(fixedCoord, midY, win.center);
          pane.rotation.y = Math.PI / 2;
        }
        pane.castShadow = false;
        pane.receiveShadow = true;
        scene.add(pane);
      });
    }

    // Custom Fresnel-faded Volumetric Golden-Hour Sun Shafts (soft edge fade + drifting dust shimmer!)
    function createVolumetricShaftMat({ color = 0xffdca0, opacity = 0.22, rayDensity = 11.0, speed = 0.28 } = {}) {
      return new THREE.ShaderMaterial({
        uniforms: {
          uTime: shaftTimeUniform,
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: opacity },
          uRayDensity: { value: rayDensity },
          uSpeed: { value: speed },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uOpacity;
          uniform float uRayDensity;
          uniform float uSpeed;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          void main() {
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float ndotv = abs(dot(normalize(vWorldNormal), viewDir));
            // Soft Fresnel view-angle edge fade eliminates card-edge artifacts
            float viewFade = pow(clamp(ndotv, 0.0, 1.0), 1.35);

            // Smooth transverse beam profile + longitudinal falloff from window to floor
            float edgeX = smoothstep(0.0, 0.34, vUv.x) * smoothstep(1.0, 0.66, vUv.x);
            float edgeY = smoothstep(0.0, 0.16, vUv.y) * pow(1.0 - vUv.y, 1.18);

            // Subtle volumetric ray striations + slow drifting golden dust shimmer
            float rays = 0.78 + 0.22 * sin(vUv.x * uRayDensity + uTime * uSpeed * 0.45);
            float shimmer = 0.88 + 0.12 * sin(vUv.y * 14.0 - uTime * uSpeed * 1.4 + vUv.x * 5.0);
            float alpha = edgeX * edgeY * viewFade * rays * shimmer * uOpacity;
            if (alpha < 0.002) discard;

            // Warm core lift near window aperture (triggers subtle selective bloom in Studio mode)
            vec3 col = uColor * (1.1 + 0.32 * (1.0 - vUv.y));
            gl_FragColor = vec4(col * alpha, alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      });
    }

    const matSunbeam = createVolumetricShaftMat({ color: 0xffd896, opacity: 0.22, rayDensity: 12.0, speed: 0.3 });
    const matSkylightShaft = createVolumetricShaftMat({ color: 0xdfeefb, opacity: 0.14, rayDensity: 9.0, speed: 0.22 });
    const matConservatoryShaft = createVolumetricShaftMat({ color: 0xffe2aa, opacity: 0.18, rayDensity: 10.0, speed: 0.26 });

    // Helper to scale PlaneGeometry UVs strictly in real-world meters so flagstone slabs & oak planks never stretch!
    function makeMetricPlaneGeo(w, h, tileW, tileH) {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (uv.getX(i) * w) / tileW, (uv.getY(i) * h) / tileH);
      }
      uv.needsUpdate = true;
      return g;
    }

    // =========================================================================
    // 2. ROOM 1 — BOTANICAL GALLERY & MEADOW HALL (x: -4.2..+4.2, z: -9.5..+9.5)
    // =========================================================================
    {
      // --- ICONIC SPLIT FLOOR (Honed Flagstones West+North Apron | Honey Oak East + 3cm Brass Inlay!) ---
      const northApron = new THREE.Mesh(makeMetricPlaneGeo(8.6, 2.5, 2.35, 2.35), matFlagstone);
      northApron.rotation.x = -Math.PI / 2;
      northApron.position.set(0, 0, -8.35);
      northApron.receiveShadow = true;
      scene.add(northApron);

      const westFlagStrip = new THREE.Mesh(makeMetricPlaneGeo(3.95, 16.7, 2.35, 2.35), matFlagstone);
      westFlagStrip.rotation.x = -Math.PI / 2;
      westFlagStrip.position.set(-2.325, 0, 1.25);
      westFlagStrip.receiveShadow = true;
      scene.add(westFlagStrip);

      const eastOakFloor = new THREE.Mesh(makeMetricPlaneGeo(4.65, 16.7, 1.6, 2.55), matOakFloor);
      eastOakFloor.rotation.x = -Math.PI / 2;
      eastOakFloor.position.set(1.975, 0.001, 1.25);
      eastOakFloor.receiveShadow = true;
      scene.add(eastOakFloor);

      // Flush 3cm brushed-brass architectural inlay along the flagstone/oak seam!
      batchBox(-0.35, 0.003, 1.225, 0.032, 0.006, 16.65, matBrass, false, true);
      batchBox(1.94, 0.003, -7.1, 4.58, 0.006, 0.032, matBrass, false, true);

      // --- HERO NORTH GABLE WALL (z = -9.5, 0.65m thick Cotswold limestone + TWO monumental arched Crittall windows!) ---
      const archCentersX = [-1.95, 1.95];
      const archRadius = 1.35; // 2.70m wide each
      const archSpringY = 3.05; // apex = 4.40m
      const archSillY = 0.08; // almost floor-to-ceiling just like vibe_1!
      const northThick = 0.65;

      const northShape = new THREE.Shape();
      northShape.moveTo(-4.48, 0);
      northShape.lineTo(4.48, 0);
      northShape.lineTo(4.48, 4.5);
      northShape.lineTo(0, 6.04);
      northShape.lineTo(-4.48, 4.5);
      northShape.closePath();

      archCentersX.forEach((ax) => {
        const hole = new THREE.Path();
        hole.moveTo(ax - archRadius, archSillY);
        hole.lineTo(ax + archRadius, archSillY);
        hole.lineTo(ax + archRadius, archSpringY);
        hole.absarc(ax, archSpringY, archRadius, 0, Math.PI, false);
        hole.closePath();
        northShape.holes.push(hole);
      });

      const northWallGeo = new THREE.ExtrudeGeometry(northShape, {
        depth: northThick,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.022,
        bevelSegments: 2,
        curveSegments: 32,
      });
      const northWallMesh = new THREE.Mesh(northWallGeo, matStoneArch);
      northWallMesh.position.set(0, 0, -9.5 - northThick / 2);
      northWallMesh.castShadow = true;
      northWallMesh.receiveShadow = true;
      scene.add(northWallMesh);

      const northArchFrameGeo = new THREE.TorusGeometry(archRadius - 0.022, 0.032, 10, 36, Math.PI);
      const northGlassShape = new THREE.Shape();
      northGlassShape.moveTo(-archRadius + 0.03, archSillY + 0.03);
      northGlassShape.lineTo(archRadius - 0.03, archSillY + 0.03);
      northGlassShape.lineTo(archRadius - 0.03, archSpringY);
      northGlassShape.absarc(0, archSpringY, archRadius - 0.03, 0, Math.PI, false);
      northGlassShape.closePath();
      const northGlassGeo = new THREE.ShapeGeometry(northGlassShape, 28);
      const beamAGeo = new THREE.PlaneGeometry(2.55, 8.8);
      const beamBGeo = new THREE.PlaneGeometry(2.3, 8.4);

      archCentersX.forEach((ax) => {
        const wg = new THREE.Group();
        wg.position.set(ax, 0, -9.5);

        // Low limestone threshold sill (batched)
        batchBox(ax, archSillY - 0.04, -9.5, archRadius * 2 + 0.24, 0.09, northThick + 0.12, matVoussoir, false, true);

        // Recessed dark mortar backing ring so individual dressed voussoir blocks read with crisp Target 2 radial joints!
        const mortarArcGeo = new THREE.TorusGeometry(archRadius + 0.105, 0.095, 6, 28, Math.PI);
        const mortarArc = new THREE.Mesh(mortarArcGeo, matArchMortar);
        mortarArc.position.set(0, archSpringY, 0);
        mortarArc.scale.set(1, 1, (northThick + 0.042) / 0.19);
        wg.add(mortarArc);

        // Sculpted protruding Cotswold dressed limestone radial voussoirs & proud sculpted keystone (Target 2 contrast!)
        const numVoussoirs = 17;
        for (let v = 0; v < numVoussoirs; v++) {
          const isKey = v === Math.floor(numVoussoirs / 2);
          const ang = ((v + 0.5) / numVoussoirs) * Math.PI;
          const vRad = archRadius + (isKey ? 0.145 : 0.112);
          const vw = isKey ? 0.305 : 0.252; // ~2.2cm crisp recessed mortar gap between neighbouring wedges!
          const vh = isKey ? 0.365 : 0.248 + (v % 2) * 0.018;
          const vd = isKey ? northThick + 0.135 : northThick + 0.082 + (v % 3) * 0.008;
          batchBox(
            ax + Math.cos(ang) * vRad,
            archSpringY + Math.sin(ang) * vRad,
            -9.5,
            vw,
            vh,
            vd,
            matVoussoir,
            false,
            true,
            0,
            0,
            ang - Math.PI / 2
          );
        }

        // Dressed Cotswold limestone jamb quoins (alternating long-and-short ashlar blocks flanking both arch jambs!)
        for (let q = 0; q < 8; q++) {
          const qy = archSillY + 0.18 + q * 0.355;
          const qLong = q % 2 === 0;
          const qw = qLong ? 0.26 : 0.19;
          const qh = 0.325;
          const qd = northThick + (qLong ? 0.072 : 0.056);
          [-1, 1].forEach((side) => {
            batchBox(
              ax + side * (archRadius + qw * 0.48),
              qy,
              -9.5,
              qw,
              qh,
              qd,
              matVoussoir,
              false,
              true
            );
          });
        }

        // Ultra-slender matte-black Crittall perimeter + horizontal transom + center vertical mullion (instanced!)
        const lowerH = archSpringY - archSillY;
        const lowerMidY = archSillY + lowerH / 2;

        const bar = (bx, by, bw, bh, bd = 0.055) => {
          batchBox(ax + bx, by, -9.5, bw, bh, bd, matIron, true, true);
        };

        // Outer vertical jambs & base sill bar
        bar(-archRadius + 0.025, lowerMidY, 0.05, lowerH, 0.07);
        bar(archRadius - 0.025, lowerMidY, 0.05, lowerH, 0.07);
        bar(0, archSillY + 0.025, archRadius * 2, 0.05, 0.07);
        // Springline transom bar (y = 3.05m)
        bar(0, archSpringY, archRadius * 2 - 0.02, 0.045, 0.07);
        // Clean full-height central vertical mullion rising from sill right to arch apex!
        bar(0, archSillY + (archSpringY + archRadius - archSillY) / 2 - 0.02, 0.028, archSpringY + archRadius - archSillY - 0.04, 0.055);
        // Subtle lower glazing bar for architectural proportion
        bar(0, archSillY + lowerH * 0.5, archRadius * 2 - 0.06, 0.024, 0.04);

        // Arched Crittall perimeter hoop
        const archFrame = new THREE.Mesh(northArchFrameGeo, matIron);
        archFrame.position.set(0, archSpringY, 0);
        archFrame.castShadow = true;
        archFrame.receiveShadow = true;
        wg.add(archFrame);

        // Clear physical architectural glass pane
        const pane = new THREE.Mesh(northGlassGeo, matClearGlass);
        pane.castShadow = false;
        pane.receiveShadow = false;
        wg.add(pane);

        // Diagonal golden morning sunbeam streaming southward & slightly west onto the flagstones & plinths!
        const beamGroup = new THREE.Group();
        beamGroup.position.set(0, 3.05, 0.45);
        beamGroup.rotation.x = 1.08;
        beamGroup.rotation.z = 0.24;
        const beamA = new THREE.Mesh(beamAGeo, matSunbeam);
        beamA.position.set(0, 4.1, 0);
        const beamB = new THREE.Mesh(beamBGeo, matSunbeam);
        beamB.position.set(0, 4.0, 0);
        beamB.rotation.y = Math.PI / 2;
        beamGroup.add(beamA, beamB);
        volumetricShafts.push(beamGroup);
        wg.add(beamGroup);

        scene.add(wg);
      });

      // --- WEST WALL OF GALLERY (x = -4.2, 0.55m thick warm sand lime plaster + 2 WIDE OPEN PORTALS!) ---
      // Portal 1 (Library Archway): OPEN z in [-6.2, -3.4], height 3.35m
      // Portal 2 (Screening Snug Oak-Lintel Portal): OPEN z in [+2.2, +5.2], height 3.05m
      const westThick = 0.55;
      const westShape = new THREE.Shape();
      // Shape X runs along Z from -9.5 to +9.5 (length 19.0, local 0 = z:-9.5)
      westShape.moveTo(0, 0);
      westShape.lineTo(19.0, 0);
      westShape.lineTo(19.0, 4.55);
      westShape.lineTo(0, 4.55);
      westShape.closePath();

      // Cutout 1: Library Limestone Archway (z: -6.2..-3.4 => local 3.3..6.1, true semi-ellipse rx=1.40, ry=0.80 peaking at y=3.35m)
      {
        const libHole = new THREE.Path();
        libHole.moveTo(3.3, 0);
        libHole.lineTo(6.1, 0);
        libHole.lineTo(6.1, 2.55);
        libHole.absellipse(4.7, 2.55, 1.4, 0.8, 0, Math.PI, false, 0);
        libHole.lineTo(3.3, 0);
        libHole.closePath();
        westShape.holes.push(libHole);
      }

      // Cutout 2: Screening Snug Oak-Lintel Portal (z: +2.2..+5.2 => local 11.7..14.7, height 3.05m)
      {
        const snugHole = new THREE.Path();
        snugHole.moveTo(11.7, 0);
        snugHole.lineTo(14.7, 0);
        snugHole.lineTo(14.7, 3.05);
        snugHole.lineTo(11.7, 3.05);
        snugHole.closePath();
        westShape.holes.push(snugHole);
      }

      const westWallGeo = new THREE.ExtrudeGeometry(westShape, {
        depth: westThick,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
        curveSegments: 24,
      });
      const westWallMesh = new THREE.Mesh(westWallGeo, matPlaster);
      westWallMesh.rotation.y = -Math.PI / 2;
      westWallMesh.position.set(-4.2 + westThick / 2, 0, -9.5);
      westWallMesh.castShadow = true;
      westWallMesh.receiveShadow = true;
      scene.add(westWallMesh);

      // Exterior Cotswold stone cladding on upper West Gallery eaves exposed above Library & Snug roofs (y: 3.62..4.56)
      batchBox(-4.51, 4.09, 0.0, 0.08, 0.94, 19.0, matStone, false, true);

      // Subtle oak skirting along the 3 solid West Gallery segments
      [
        [-7.85, 3.26],
        [-0.6, 5.56],
        [7.35, 4.26],
      ].forEach(([sz, slen]) => {
        addWall(-3.91, 0.08, sz, 0.03, 0.16, slen, matDarkOak, false, true);
      });

      // Architectural dressing for Portal 1: Deep Cotswold Limestone Archway to Room 3 (Library) at z in [-6.2, -3.4]
      {
        const ax = -4.2;
        const az = -4.8;

        // Exposed thick dressed limestone jambs inside the 0.55m reveal
        [-1.36, 1.36].forEach((jz) => {
          batchBox(ax, 1.3, az + jz, westThick + 0.06, 2.6, 0.12, matStoneDressed, true, true);
          batchBox(ax, 2.58, az + jz, westThick + 0.12, 0.11, 0.2, matStoneDressed, false, true);
          batchBox(ax, 0.11, az + jz, westThick + 0.1, 0.22, 0.18, matStoneDressed, false, true);
        });

        // Sculpted Cotswold limestone arch voussoirs analytically matched to the true semi-ellipse cutout (rx=1.40, ry=0.80)!
        const vCount = 15;
        const rx = 1.495;
        const ry = 0.895;
        for (let i = 0; i < vCount; i++) {
          const t = (i + 0.5) / vCount;
          const ang = t * Math.PI;
          const isKey = i === Math.floor(vCount / 2);
          const radBoost = isKey ? 0.032 : 0;
          const vz = Math.cos(ang) * (rx + radBoost);
          const vy = 2.55 + Math.sin(ang) * (ry + radBoost);
          // True outward ellipse normal angle around X so every dressed stone sits flush with zero jagged steps!
          const rotX = Math.atan2(ry * Math.cos(ang), rx * Math.sin(ang));
          batchBox(
            ax,
            vy,
            az + vz,
            westThick + (isKey ? 0.08 : 0.044),
            isKey ? 0.27 : 0.21,
            isKey ? 0.295 : 0.285,
            matStoneDressed,
            false,
            true,
            rotX,
            0,
            0
          );
        }

        // Flush brushed-brass architectural floor threshold bar
        batchBox(ax, 0.004, az, westThick + 0.04, 0.008, 2.76, matBrass, false, true);
      }

      // Architectural dressing for Portal 2: Hand-Adzed Weathered-Oak Lintel Portal to Room 4 (Screening Snug) at z in [+2.2, +5.2]
      {
        const sx = -4.2;
        const sz = 3.7;

        // Heavy hand-adzed weathered-oak lintel beam crowning the 3.0m opening (Target 1 craft!)
        batchBox(sx, 3.18, sz, westThick + 0.14, 0.32, 3.58, matPortalOak, true, true);
        // Subtle inner shadow fillet under lintel
        batchBox(sx, 3.01, sz, westThick + 0.04, 0.03, 3.02, matCharredOak, false, true);

        // Solid weathered-oak jamb posts & forged-iron strap brackets (kept on Gallery side so Snug side gets clean walnut architrave!)
        [-1.46, 1.46].forEach((jz) => {
          batchBox(sx, 1.52, sz + jz, westThick + 0.08, 3.04, 0.16, matPortalOak, true, true);
          batchBox(sx + 0.055, 3.18, sz + jz * 0.92, westThick + 0.05, 0.36, 0.18, matIron, false, true);
          [-0.08, 0.08].forEach((byOff) => {
            [-0.045, 0.045].forEach((bzOff) => {
              batchCyl(sx + 0.06, 3.18 + byOff, sz + jz * 0.92 + bzOff, 0.015, westThick + 0.08, matIron, false, true, 0, 0, Math.PI / 2);
            });
          });
        });

        batchBox(sx, 0.004, sz, westThick + 0.04, 0.008, 2.96, matBrass, false, true);
      }

      // --- EAST WALL OF GALLERY (x = +4.2): ICONIC CRITTALL STEEL & AMBER REEDED GLASS PARTITION! ---
      // North bay: z in [-9.5, -3.6] (fluted glass)
      // WIDE OPEN Sliding Crittall Pocket Doorway to Room 2: z in [-3.6, -0.6], height 3.15m (door leaf parked OPEN!)
      // Middle bay: z in [-0.6, +4.6] (fluted glass, with Hi-Fi Credenza right in front at z=+2.0!)
      // WIDE OPEN Blackened-Steel Portal to Room 5 (Conservatory): z in [+4.6, +7.8], height 3.35m
      // South Cotswold stone pier: z in [+7.8, +9.5]
      {
        // Upper warm sand lime-plaster spandrel band sealing Gallery eaves above the Crittall partition (y=3.60..4.55)
        addWall(4.2, 4.075, -0.85, 0.36, 0.95, 17.3, matPlaster, true, true);
        // Exterior Cotswold stone cladding on upper East Gallery eaves exposed above Studio & Conservatory roofs
        batchBox(4.42, 4.14, -0.85, 0.08, 0.84, 17.3, matStone, false, true);

        // Heavy continuous matte-black structural steel header beam at y = 3.56m
        addWall(4.2, 3.56, -0.85, 0.18, 0.12, 17.3, matIron, true, true);

        // Helper to build a modular Crittall steel + warm amber reeded/fluted glass partition bay (instanced steel!)
        function buildCrittallFlutedBay(zStart, zEnd, bayHeight = 3.52, numCols = 5) {
          const bayLen = zEnd - zStart;
          const zMid = (zStart + zEnd) / 2;

          // Low blackened-steel kickplate & top header rail
          batchBox(4.2, 0.28, zMid, 0.11, 0.56, bayLen, matIron, true, true);
          batchBox(4.2, 2.74, zMid, 0.08, 0.055, bayLen, matIron, false, true);
          batchBox(4.2, bayHeight - 0.04, zMid, 0.11, 0.08, bayLen, matIron, false, true);

          // Slender matte-black vertical Crittall mullions
          for (let c = 0; c <= numCols; c++) {
            const mz = zMid - bayLen / 2 + (c / numCols) * bayLen;
            const isEnd = c === 0 || c === numCols;
            batchBox(4.2, bayHeight / 2, mz, isEnd ? 0.11 : 0.07, bayHeight, isEnd ? 0.09 : 0.045, matIron, isEnd, true);
          }

          // Continuous translucent vertically-fluted/reeded glass panels catching Room 2's warm 2700K amber glow!
          const glassMain = new THREE.Mesh(new THREE.PlaneGeometry(bayLen - 0.1, 2.16), matFlutedGlass);
          glassMain.rotation.y = -Math.PI / 2;
          glassMain.position.set(4.2, 1.65, zMid);
          const glassTop = new THREE.Mesh(new THREE.PlaneGeometry(bayLen - 0.1, bayHeight - 2.82), matFlutedGlass);
          glassTop.rotation.y = -Math.PI / 2;
          glassTop.position.set(4.2, 2.77 + (bayHeight - 2.82) / 2, zMid);
          scene.add(glassMain, glassTop);
        }

        // North Crittall & Fluted Glass Bay (z: -9.5 to -3.6)
        buildCrittallFlutedBay(-9.5, -3.6, 3.52, 5);

        // Middle Crittall & Fluted Glass Bay (stops cleanly at Studio/Conservatory dividing wall z = +3.35)
        buildCrittallFlutedBay(-0.6, 3.35, 3.52, 4);

        // Cotswold stone pier bridging the Studio/Conservatory dividing wall cleanly up to the Conservatory portal (z: +3.35..+4.60)
        addWall(4.2, 2.275, 3.975, 0.56, 4.55, 1.25, matStonePier, true, true);

        // WIDE OPEN Sliding Crittall Pocket Doorway (z: -3.6 to -0.6, height 3.15m)
        {
          // Overhead transom above the 3.15m opening (y: 3.15..3.52)
          addWall(4.2, 3.18, -2.1, 0.12, 0.075, 3.04, matIron, true, true);
          const doorTransomGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.94, 0.34), matFlutedGlass);
          doorTransomGlass.rotation.y = -Math.PI / 2;
          doorTransomGlass.position.set(4.2, 3.36, -2.1);
          scene.add(doorTransomGlass);

          // Exposed black-steel overhead sliding track rail spanning across the opening & north pocket bay
          addWall(4.32, 3.24, -3.7, 0.045, 0.055, 6.4, matIron, false, false);

          // Sliding Crittall & fluted-glass door leaf PARKED COMPLETELY OPEN along the north bay (z: -6.55..-3.72)!
          const lx = 4.35;
          const lz = -5.14;
          const leafW = 2.82;
          const leafH = 3.12;
          batchBox(lx, 0.28, lz, 0.055, 0.56, leafW, matIron, false, true);
          batchBox(lx, leafH - 0.035, lz, 0.055, 0.07, leafW, matIron, false, true);
          batchBox(lx, leafH / 2, lz - leafW / 2 + 0.037, 0.055, leafH, 0.075, matIron, false, true);
          batchBox(lx, leafH / 2, lz + leafW / 2 - 0.037, 0.055, leafH, 0.075, matIron, false, true);
          batchBox(lx, leafH / 2, lz, 0.05, leafH, 0.042, matIron, false, true);
          const lfGlass = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 0.14, leafH - 0.64), matFlutedGlass);
          lfGlass.rotation.y = -Math.PI / 2;
          lfGlass.position.set(lx, 0.56 + (leafH - 0.64) / 2, lz);
          scene.add(lfGlass);
          // Brushed-brass door pull handle on the accessible Studio face (+X) with standoffs
          batchCyl(lx + 0.055, 1.12, lz + leafW / 2 - 0.14, 0.012, 0.34, matBrass, false, true);
          batchCyl(lx + 0.036, 1.24, lz + leafW / 2 - 0.14, 0.008, 0.04, matBrass, false, false, 0, 0, Math.PI / 2);
          batchCyl(lx + 0.036, 1.0, lz + leafW / 2 - 0.14, 0.008, 0.04, matBrass, false, false, 0, 0, Math.PI / 2);
          // Overhead steel trolley rollers
          [-1.05, 1.05].forEach((rz) => {
            batchBox(lx, leafH + 0.06, lz + rz, 0.035, 0.14, 0.06, matIron, false, true);
            batchCyl(lx, leafH + 0.12, lz + rz, 0.042, 0.025, matBrass, false, true, 0, 0, Math.PI / 2);
          });

          // Flush brushed-brass floor threshold at the open Studio doorway
          batchBox(4.2, 0.004, -2.1, 0.18, 0.008, 3.0, matBrass, false, true);
        }

        // WIDE OPEN Blackened-Steel Portal to Room 5 (Conservatory) at z in [+4.6, +7.8], height 3.35m
        {
          addWall(4.2, 1.675, 4.65, 0.16, 3.35, 0.14, matIron, true, true);
          addWall(4.2, 1.675, 7.75, 0.16, 3.35, 0.14, matIron, true, true);
          addWall(4.2, 3.42, 6.2, 0.2, 0.18, 3.28, matIron, true, true);
          batchBox(4.2, 0.004, 6.2, 0.24, 0.008, 3.1, matBrass, false, true);
        }

        // South Cotswold stone pier (z: +7.8 to +9.5)
        addWall(4.2, 2.275, 8.65, 0.56, 4.55, 1.72, matStonePier, true, true);
      }

      // --- SOUTH ENTRANCE GABLE WALL (z = +9.5, 0.60m thick Cotswold limestone + clerestory window & foundry crest!) ---
      {
        const southThick = 0.6;
        const southShape = new THREE.Shape();
        southShape.moveTo(-4.48, 0);
        southShape.lineTo(4.48, 0);
        southShape.lineTo(4.48, 4.5);
        southShape.lineTo(0, 6.04);
        southShape.lineTo(-4.48, 4.5);
        southShape.closePath();

        // Tall oak-and-steel clerestory window centered on South entrance gable (x: -1.65..+1.65, y: 2.85..4.65)
        const clHole = new THREE.Path();
        clHole.moveTo(-1.65, 2.85);
        clHole.lineTo(1.65, 2.85);
        clHole.lineTo(1.65, 4.42);
        clHole.lineTo(0, 5.05);
        clHole.lineTo(-1.65, 4.42);
        clHole.closePath();
        southShape.holes.push(clHole);

        const southGeo = new THREE.ExtrudeGeometry(southShape, {
          depth: southThick,
          bevelEnabled: true,
          bevelThickness: 0.018,
          bevelSize: 0.018,
          bevelSegments: 2,
        });
        const southMesh = new THREE.Mesh(southGeo, matStoneArch);
        southMesh.position.set(0, 0, 9.5 - southThick / 2);
        southMesh.castShadow = true;
        southMesh.receiveShadow = true;
        scene.add(southMesh);

        // Clerestory mullions (matched to exact gable peak) & pentagonal glass matching clHole
        addWall(0, 2.88, 9.5, 3.32, 0.08, 0.14, matDarkOak, true, true);
        addWall(0, 3.965, 9.5, 0.038, 2.17, 0.055, matIron, true, false);
        [-0.82, 0.82].forEach((mx) => addWall(mx, 3.808, 9.5, 0.036, 1.857, 0.055, matIron, true, false));
        [-1.62, 1.62].forEach((mx) => addWall(mx, 3.65, 9.5, 0.04, 1.54, 0.06, matIron, true, false));
        addWall(0, 3.68, 9.5, 3.24, 0.036, 0.055, matIron, true, false);
        const clGlassShape = new THREE.Shape();
        clGlassShape.moveTo(-1.63, 2.88);
        clGlassShape.lineTo(1.63, 2.88);
        clGlassShape.lineTo(1.63, 4.41);
        clGlassShape.lineTo(0, 5.03);
        clGlassShape.lineTo(-1.63, 4.41);
        clGlassShape.closePath();
        const clGlass = new THREE.Mesh(new THREE.ShapeGeometry(clGlassShape), matClearGlass);
        clGlass.position.set(0, 0, 9.5);
        scene.add(clGlass);

        // Heritage heavy double-oak foundry entry doors on BOTH interior (Gallery) and exterior (South Garden) faces!
        // Interior leaf & surround (y: 0..2.46, framed cleanly below the brass crest plaque)
        addWall(0, 1.23, 9.21, 1.86, 2.46, 0.1, matDarkOak, true, true);
        addWall(0, 1.26, 9.25, 2.04, 2.52, 0.08, matIron, true, true);
        for (let p = -3; p <= 3; p++) {
          addWall(p * 0.25, 1.23, 9.15, p === 0 ? 0.03 : 0.02, 2.42, 0.024, matIron, false, true);
        }
        // Twin interior brushed-brass vertical pull handles
        [-0.12, 0.12].forEach((hx) => {
          batchCyl(hx, 1.12, 9.11, 0.013, 0.36, matBrass, false, true);
          batchCyl(hx, 1.24, 9.135, 0.008, 0.045, matBrass, false, false, Math.PI / 2, 0, 0);
          batchCyl(hx, 1.0, 9.135, 0.008, 0.045, matBrass, false, false, Math.PI / 2, 0, 0);
        });

        // Exterior recessed double-oak entrance reveal, stone lintel/threshold, strap hinges & brass pull handles (z = 9.80)
        addWall(0, 1.23, 9.79, 1.86, 2.46, 0.1, matDarkOak, true, true);
        addWall(0, 1.26, 9.76, 2.04, 2.52, 0.08, matIron, true, true);
        for (let p = -3; p <= 3; p++) {
          addWall(p * 0.25, 1.23, 9.85, p === 0 ? 0.03 : 0.02, 2.42, 0.024, matIron, false, true);
        }
        // Dressed Cotswold stone exterior door lintel, jamb reveals & entrance step threshold
        batchBox(0, 2.6, 9.66, 2.38, 0.2, 0.44, matStoneDressed, true, true);
        batchBox(0, -0.07, 10.04, 2.36, 0.14, 0.56, matStoneDressed, false, true);
        [-0.78, 0.78].forEach((hx) => {
          [0.42, 2.04].forEach((hy) => {
            batchBox(hx, hy, 9.855, 0.3, 0.055, 0.018, matIron, false, true);
          });
        });
        [-0.12, 0.12].forEach((hx) => {
          batchCyl(hx, 1.12, 9.89, 0.013, 0.36, matBrass, false, true);
          batchCyl(hx, 1.24, 9.865, 0.008, 0.045, matBrass, false, false, Math.PI / 2, 0, 0);
          batchCyl(hx, 1.0, 9.865, 0.008, 0.045, matBrass, false, false, Math.PI / 2, 0, 0);
        });

        // Brass foundry crest plaque cleanly mounted between door lintel (y=2.52) and clerestory sill (y=2.84)
        const crestPlaque = new THREE.Mesh(
          new THREE.BoxGeometry(2.25, 0.28, 0.045),
          new THREE.MeshStandardMaterial({
            map: T.createBrassPlaqueTexture("CROZIER HOUSE · GRADE II FOUNDRY", "BOTANICAL ROBOTICS · ST BRIAVELS"),
            roughness: 0.3,
            metalness: 0.68,
          })
        );
        crestPlaque.position.set(0, 2.685, 9.14);
        scene.add(crestPlaque);
      }

      // --- VAULTED PITCHED ROOF & EXPOSED HERITAGE OAK KING-POST TRUSSES (Eaves 4.5m -> Ridge 6.0m) ---
      {
        const halfSpan = 4.48;
        const rise = 1.54;
        const slopeLen = Math.hypot(halfSpan, rise);
        const pitchAng = Math.atan2(rise, halfSpan);
        const roofBoardPBR = T.createWoodPBR("#CBB898", "#97805E", 409, 3, 7, 175, 225);
        const matRoofBoard = makeStandardMat(roofBoardPBR, {
          normalScale: new THREE.Vector2(0.45, 0.45),
          roughness: 0.88,
        });

        const roofW = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.14, 19.8), matRoofBoard);
        roofW.position.set(-halfSpan / 2, 4.52 + rise / 2, 0);
        roofW.rotation.z = pitchAng;
        roofW.castShadow = true;
        roofW.receiveShadow = true;
        scene.add(roofW);

        const roofE = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.14, 19.8), matRoofBoard);
        roofE.position.set(halfSpan / 2, 4.52 + rise / 2, 0);
        roofE.rotation.z = -pitchAng;
        roofE.castShadow = true;
        roofE.receiveShadow = true;
        scene.add(roofE);

        // Weathered dark standing-seam zinc exterior roof skin & ridge cap over main barn roof boards
        batchBox(-halfSpan / 2 - 0.04, 4.62 + rise / 2, 0, slopeLen + 0.14, 0.07, 19.9, matZinc, true, true, 0, 0, pitchAng);
        batchBox(halfSpan / 2 + 0.04, 4.62 + rise / 2, 0, slopeLen + 0.14, 0.07, 19.9, matZinc, true, true, 0, 0, -pitchAng);
        batchBox(0, 6.13, 0, 0.24, 0.1, 19.92, matZinc, true, true);

        // Ridge beam & longitudinal purlins (rotated flush to roof slope & notched cleanly onto rafters)
        addWall(0, 5.92, 0, 0.22, 0.26, 19.2, matDarkOak, true, true);
        const roofUnderY = (absX) => 4.52 + rise - absX * Math.tan(pitchAng) - 0.07 / Math.cos(pitchAng);
        const rafterCenterY = (absX) => roofUnderY(absX) - 0.08 / Math.cos(pitchAng);
        [-1, 1].forEach((side) => {
          const px = side * 2.15;
          const py = roofUnderY(Math.abs(px)) - 0.065 / Math.cos(pitchAng);
          batchBox(px, py, 0, 0.14, 0.15, 19.2, matDarkOak, true, true, 0, 0, -side * pitchAng);
        });

        // 5 Heritage Oak King-Post Trusses with mathematically flush rafter, strut, corbel & iron tie joints
        const rX0 = 0.04;
        const rX1 = 4.18;
        const rY0 = rafterCenterY(rX0);
        const rY1 = rafterCenterY(rX1);
        const principalLen = Math.hypot(rX1 - rX0, rY1 - rY0);
        const principalMidX = (rX0 + rX1) / 2;
        const principalMidY = (rY0 + rY1) / 2;

        // Diagonal struts: exact mortise from king-post heel (x=0.07, y=4.56) into principal rafter centreline (x=1.55)
        const sX0 = 0.07;
        const sY0 = 4.56;
        const sX1 = 1.55;
        const sY1 = rafterCenterY(sX1);
        const strutLen = Math.hypot(sX1 - sX0, sY1 - sY0);
        const strutAng = Math.atan2(sY1 - sY0, sX1 - sX0);
        const strutMidX = (sX0 + sX1) / 2;
        const strutMidY = (sY0 + sY1) / 2;

        [-7.2, -3.6, 0.0, 3.6, 7.2].forEach((tz) => {
          batchBox(0, 4.48, tz, 8.5, 0.24, 0.22, matDarkOak, true, true);
          batchBox(0, 5.20, tz, 0.2, 1.44, 0.2, matDarkOak, false, true);
          batchBox(0, 4.54, tz, 0.28, 0.32, 0.25, matIron, false, true);
          // Forged-iron tie rod cleanly spans between stone corbel inner faces (x = ±3.76) without clipping stone
          batchCyl(0, 4.28, tz, 0.014, 7.48, matIron, false, false, 0, 0, Math.PI / 2);
          batchCyl(0, 4.28, tz, 0.028, 0.32, matBrass, false, false, 0, 0, Math.PI / 2);

          [-1, 1].forEach((side) => {
            batchBox(side * principalMidX, principalMidY, tz, principalLen, 0.18, 0.18, matDarkOak, false, true, 0, 0, -side * pitchAng);
            batchBox(side * strutMidX, strutMidY, tz, strutLen, 0.13, 0.14, matDarkOak, false, true, 0, 0, side * strutAng);
            batchBox(side * 3.92, 4.30, tz, 0.32, 0.22, 0.26, matStoneDressed, false, true);
            // Forged iron tie-rod clevis bracket seated cleanly against inner corbel face
            batchBox(side * 3.75, 4.28, tz, 0.04, 0.11, 0.11, matIron, false, true);
          });
        });
      }

      // --- GALLERY SALON EXHIBITION WALLS (West Salon + Symmetrical East North Cyanotype Pair!) ---
      // textures.js upgrades all 8 slots from CROZIER_ASSET_MANIFEST.art
      const artworks = T.createSalonArtworks();

      // Continuous satin-brass museum picture rail along both solid West Gallery segments
      [
        [-7.85, 3.1],
        [-0.6, 5.4],
      ].forEach(([rz, rlen]) => {
        batchCyl(-3.9, 3.78, rz, 0.015, rlen, matBrass, false, true, Math.PI / 2, 0, 0);
      });

      // Matching satin-brass museum picture rail on East North Gallery bay (z = -9.35..-6.45, cleanly below y = 3.56 header)
      batchCyl(4.04, 3.48, -7.9, 0.015, 2.9, matBrass, false, true, Math.PI / 2, 0, 0);
      [-9.15, -7.9, -6.65].forEach((bz) => {
        batchCyl(4.1, 3.48, bz, 0.008, 0.12, matBrass, false, false, 0, 0, Math.PI / 2);
      });

      // Staggered Salon Hang matching vibe_1 & vibe_6:
      // [0..1] West North Pier, [2..5] West Middle Salon, [6..7] Symmetrically Balanced East North Pier
      const artLayout = [
        { side: "west", x: -3.92, dir: 1, railY: 3.78, z: -8.45, y: 2.52, w: 1.02, h: 1.32, frameMat: matLightOak },
        { side: "west", x: -3.92, dir: 1, railY: 3.78, z: -7.08, y: 2.34, w: 0.92, h: 1.18, frameMat: matBrass },
        { side: "west", x: -3.92, dir: 1, railY: 3.78, z: -2.45, y: 2.56, w: 1.08, h: 1.38, frameMat: matWalnut },
        { side: "west", x: -3.92, dir: 1, railY: 3.78, z: -1.1, y: 2.36, w: 1.04, h: 1.32, frameMat: matBrass },
        { side: "west", x: -3.92, dir: 1, railY: 3.78, z: 0.28, y: 2.58, w: 0.96, h: 1.24, frameMat: matLightOak },
        { side: "west", x: -3.92, dir: 1, railY: 3.78, z: 1.48, y: 2.32, w: 0.94, h: 1.2, frameMat: matWalnut },
        { side: "east", x: 4.06, dir: -1, railY: 3.48, z: -8.45, y: 2.46, w: 1.0, h: 1.3, frameMat: matLightOak },
        { side: "east", x: 4.06, dir: -1, railY: 3.48, z: -7.08, y: 2.28, w: 0.92, h: 1.18, frameMat: matBrass },
      ];

      artworks.forEach((art, idx) => {
        const cfg = artLayout[idx];
        if (!cfg) return;
        const fx = cfg.x;
        const dir = cfg.dir || 1;
        const fy = cfg.y;
        const fz = cfg.z;

        const fThick = 0.042;
        const fDepth = 0.062;
        const ow = cfg.w + 0.12;
        const oh = cfg.h + 0.12;

        // Batched frame mouldings, solid dark-oak backplate & cream mat board (zero per-frame shadow cost)
        batchBox(fx + dir * 0.011, fy, fz, 0.022, oh - 0.04, ow - 0.04, matDarkOak, false, true);
        batchBox(fx + dir * 0.031, fy + oh / 2 - fThick / 2, fz, fDepth, fThick, ow, cfg.frameMat, false, true);
        batchBox(fx + dir * 0.031, fy - oh / 2 + fThick / 2, fz, fDepth, fThick, ow, cfg.frameMat, false, true);
        batchBox(fx + dir * 0.031, fy, fz - ow / 2 + fThick / 2, fDepth, oh - fThick * 2, fThick, cfg.frameMat, false, true);
        batchBox(fx + dir * 0.031, fy, fz + ow / 2 - fThick / 2, fDepth, oh - fThick * 2, fThick, cfg.frameMat, false, true);
        batchBox(fx + dir * 0.028, fy, fz, 0.024, cfg.h + 0.03, cfg.w + 0.03, matMatBoard, false, true);

        // Single-pass satin-glazed artwork canvas (subtle glass sheen without extra transparent physical pane)
        const artMeshMat = new THREE.MeshStandardMaterial({
          map: art.texture,
          roughness: 0.36,
          metalness: 0.04,
          envMapIntensity: 0.95,
        });
        art._meshMat = artMeshMat;
        const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w - 0.09, cfg.h - 0.09), artMeshMat);
        artMesh.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        artMesh.position.set(fx + dir * 0.043, fy, fz);
        artMesh.castShadow = false;
        artMesh.receiveShadow = true;
        scene.add(artMesh);

        // Brass suspension wires from museum rail (instanced)
        const wireH = Math.max(0.25, cfg.railY - (fy + oh / 2));
        [-cfg.w * 0.34, cfg.w * 0.34].forEach((wz) => {
          batchCyl(fx + dir * 0.028, fy + oh / 2 + wireH / 2, fz + wz, 0.004, wireH, matBrass, false, false);
        });

        // Subtle warm satin-brass museum picture light above every second work (instanced)
        if (idx % 2 === 0) {
          batchCyl(fx + dir * 0.13, fy + oh / 2 + 0.13, fz, 0.009, 0.24, matBrass, false, false, 0, 0, Math.PI / 2);
          batchCyl(fx + dir * 0.24, fy + oh / 2 + 0.11, fz, 0.025, 0.46, matBrass, false, false, Math.PI / 2, 0, 0);
          batchBox(fx + dir * 0.24, fy + oh / 2 + 0.09, fz, 0.018, 0.012, 0.38, matWarmGlow, false, false);
          if (cfg.side === "east") {
            const stemTop = cfg.railY;
            const stemBot = fy + oh / 2 + 0.13;
            batchCyl(fx + dir * 0.02, (stemTop + stemBot) / 2, fz, 0.009, Math.max(0.05, stemTop - stemBot), matBrass, false, false);
          }
        }

        // Museum wall brass plaque (instanced; suspended from frame on East glass bay)
        batchBox(fx + dir * 0.014, fy - oh / 2 - 0.16, fz, 0.016, 0.085, 0.24, matBrass, false, false);
        if (cfg.side === "east") {
          [-0.08, 0.08].forEach((pz) => {
            batchCyl(fx + dir * 0.02, fy - oh / 2 - 0.06, fz + pz, 0.003, 0.12, matBrass, false, false);
          });
        }

        // 12-triangle invisible hit proxy covering frame & plaque
        registerHitBox(scene, 0.14, oh + 0.22, ow + 0.08, fx + dir * 0.05, fy - 0.04, fz, {
          type: "artwork",
          label: `Inspect · ${art.title}`,
          artwork: art,
        });
      });

      // --- MONUMENTAL ENTRANCE MASTERPIECE SHRINE (West Wall South Pier, immediately left of front doors!) ---
      if (window.CrozierMasterpiece && typeof window.CrozierMasterpiece.buildEntranceMasterpieceShrine === "function") {
        window.CrozierMasterpiece.buildEntranceMasterpieceShrine({
          scene,
          T,
          enableShadows,
          registerHitBox,
          addContactShadow,
          addBoxCollider,
          artworks,
        });
      }

      // --- OAK BOTANICAL SPECIMEN TABLE (relocated cleanly to South-East entrance alcove right of front doors!) ---
      {
        const specTable = new THREE.Group();
        specTable.position.set(2.48, 0, 8.55);
        specTable.rotation.y = Math.PI / 2;

        const top = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.055, 1.56), matLightOak);
        top.position.y = 0.76;
        const apron = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.07, 1.42), matDarkOak);
        apron.position.y = 0.705;
        specTable.add(top, apron);

        [[-0.36, -0.66], [0.36, -0.66], [-0.36, 0.66], [0.36, 0.66]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.73, 0.055), matLightOak);
          leg.position.set(lx, 0.365, lz);
          specTable.add(leg);
        });

        // Open botanical fern folio sketchbook (2-page spiral spread matching vibe_1!)
        const folioMat = new THREE.MeshStandardMaterial({
          map: createFernFolioSpreadTexture(),
          roughness: 0.88,
        });
        const folio = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.022, 0.84), folioMat);
        folio.position.set(0.02, 0.802, -0.08);
        folio.rotation.y = 0.08;
        specTable.add(folio);

        // Brass botanical calipers & drafting pencil
        const calA = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 0.016), matBrass);
        calA.position.set(0.18, 0.794, 0.48);
        calA.rotation.y = 0.42;
        const calB = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 0.016), matBrass);
        calB.position.set(0.16, 0.794, 0.54);
        calB.rotation.y = -0.18;
        specTable.add(calA, calB);

        enableShadows(specTable, true, true);
        scene.add(specTable);
        addContactShadow(2.48, 8.55, 1.78, 1.15);
        addBoxCollider(2.48, 8.55, 1.62, 1.0);

        // Stoneware vase/jug on the corner of the specimen table
        placeExternalModel("mug", {
          x: 3.0,
          y: 0.788,
          z: 8.72,
          rotY: 0.4,
          targetHeight: 0.24,
          castShadow: false,
          fallbackGroup: makeFallbackMug(),
        });

        registerHitBox(specTable, 1.0, 0.92, 1.62, 0, 0.46, 0, {
          type: "press",
          label: "Read · Botanical Specimen Folio & Field Notes",
        });
      }

      // --- OAK FLAT-FILE TELEMETRY CHEST (x = +3.35, z = -7.2, matching vibe_1 mid-right!) ---
      {
        const chest = new THREE.Group();
        chest.position.set(3.35, 0, -7.2);
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.86, 1.24), matDarkOak);
        body.position.y = 0.48;
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.048, 1.3), matLightOak);
        top.position.y = 0.93;
        chest.add(body, top);
        // 5 flat-file map drawers facing West (-X) with brass label pulls
        for (let d = 0; d < 5; d++) {
          const dy = 0.14 + d * 0.155;
          const drw = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.13, 1.14), matLightOak);
          drw.position.set(-0.345, dy, 0);
          const pull = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.024, 0.14), matBrass);
          pull.position.set(-0.365, dy, 0);
          chest.add(drw, pull);
        }
        // Angled brass-framed Wye Valley Field-5 Rollout Telemetry Lectern on top of chest
        const lecternPivot = new THREE.Group();
        lecternPivot.position.set(-0.02, 1.03, 0);
        lecternPivot.rotation.z = 0.34; // tilts cleanly toward West (-X) gallery visitor

        const lDesk = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.032, 0.58), matWalnut);
        const lBrassTrim = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.006, 0.52), matBrass);
        lBrassTrim.position.y = 0.017;

        const lScreen = new THREE.Mesh(
          new THREE.PlaneGeometry(0.48, 0.34),
          new THREE.MeshStandardMaterial({
            map: T.createMonitorTexture("FIELD-5 REAL ROLLOUTS (480F)", "#E8742A", [
              "PADDOCK 1: EPOCH 12  [0/3 CUT]",
              "PADDOCK 2: EPOCH 60  [1/3 CUT]",
              "PADDOCK 3: EPOCH 140 [2/3 CUT]",
              "PADDOCK 4: CROZIER 1 [3/3 CUT]",
            ]),
            roughness: 0.32,
          })
        );
        // Lie completely flush on the walnut lectern's +Y face, text oriented upright for West (-X) viewer
        lScreen.rotation.order = "YXZ";
        lScreen.rotation.y = -Math.PI / 2;
        lScreen.rotation.x = -Math.PI / 2;
        lScreen.position.y = 0.022;

        // Rear walnut support wedge resting flush on the oak chest top (y = 0.954)
        const lSupport = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.44), matWalnut);
        lSupport.position.set(0.14, 1.024, 0);

        lecternPivot.add(lDesk, lBrassTrim, lScreen);
        chest.add(lSupport, lecternPivot);

        enableShadows(chest, true, true);
        scene.add(chest);
        addContactShadow(3.35, -7.2, 0.92, 1.48);
        addBoxCollider(3.35, -7.2, 0.78, 1.32);

        registerHitBox(chest, 0.84, 1.18, 1.36, 0, 0.59, 0, {
          type: "yard",
          label: "Inspect · Wye Valley Training Yard (Real 480-Frame Rollouts)",
        });
      }

      // Exported ref container for artworks
      scene.userData._artworks = artworks;
    }

    const artworks = scene.userData._artworks;

    // =========================================================================
    // 3. THREE MUSEUM & WORKBENCH PLINTHS ALONG GALLERY WEST FLAGSTONE STRIP
    //    Plinth 1: (-3.15, -7.5) Mk0 Hoverboard Mule
    //    Plinth 3: (-3.15, -1.2) HERO Crozier No. 1 Option C GLB + Live Swapper
    //    Plinth 2: (-3.15, +1.0) Crozier v2.1 Bench Arm (6-DOF SO-101)
    // =========================================================================
    const animatedMuseumRobots = {};
    const crozierMuseum = {
      loaded: false,
      triCount: 0,
      nodeCount: 0,
      sunshadeNode: null,
      sunshadeVisible: true,
      root: null,
      originalHolder: null,
      customHolder: null,
      fallbackGroup: null,
      toggleSunshade() {
        if (!this.sunshadeNode) return this.sunshadeVisible;
        this.sunshadeVisible = !this.sunshadeVisible;
        this.sunshadeNode.visible = this.sunshadeVisible;
        return this.sunshadeVisible;
      },
    };

    function createMuseumPlinth(x, z, title, subtitle, specs, robotBuilder, extraMeta = {}) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);

      // Target 1 architectural plinth: honed limestone plinth kick -> oiled figured walnut lower cabinet
      // -> crisp blackened-iron shadow-gap reveal -> oiled figured walnut upper frieze -> satin-brass bevel cap & riveted plaque!
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.055, 1.16), matStoneDressed);
      foot.position.y = 0.0275;
      const plinthKick = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.045, 1.04), matCharredOak);
      plinthKick.position.y = 0.075;
      const walnutBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.41, 1.1), matWalnut);
      walnutBase.position.y = 0.3;
      const shadowGap = new THREE.Mesh(new THREE.BoxGeometry(1.03, 0.032, 1.03), matIron);
      shadowGap.position.y = 0.52;
      const walnutUpper = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.37, 1.1), matWalnut);
      walnutUpper.position.y = 0.72;
      const brassBead = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.02, 1.12), matPlinthBrass);
      brassBead.position.y = 0.915;
      const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.022, 1.08), matWalnut);
      topPlate.position.y = 0.935;
      g.add(foot, plinthKick, walnutBase, shadowGap, walnutUpper, brassBead, topPlate);

      // Engraved framed brass plaque with 4 corner brass rivets facing +X East into the Gallery aisle
      const plaqueTex = T.createBrassPlaqueTexture(title, subtitle);
      const plaqueMat = new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.28, metalness: 0.74 });
      const plaqueBack = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.225, 0.65), matPlinthBrass);
      plaqueBack.position.set(0.556, 0.72, 0);
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.2, 0.62), plaqueMat);
      plaque.position.set(0.562, 0.72, 0);
      g.add(plaqueBack, plaque);
      [[-0.08, -0.28], [0.08, -0.28], [-0.08, 0.28], [0.08, 0.28]].forEach(([ry, rz]) => {
        const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8), matBrass);
        rivet.rotation.z = Math.PI / 2;
        rivet.position.set(0.576, 0.72 + ry, rz);
        g.add(rivet);
      });

      const robotRoot = new THREE.Group();
      robotRoot.position.y = 0.946;
      const animHandles = robotBuilder(robotRoot);
      g.add(robotRoot);

      enableShadows(g, true, true);
      scene.add(g);
      addContactShadow(x, z, 1.48, 1.48);
      addBoxCollider(x, z, 1.24, 1.24);

      const interactMeta = Object.assign(
        {
          type: "museum",
          label: `Inspect · ${title}`,
          title,
          subtitle,
          specs,
        },
        extraMeta
      );
      registerHitBox(g, 1.24, 1.95, 1.24, 0, 0.975, 0, interactMeta);
      return { animHandles, group: g, robotRoot, plaqueMat, interactMeta };
    }

    // Helper to asynchronously load a real Crozier CAD GLB onto a gallery plinth or workbench (zero raycast cost!)
    function mountRealCadGlb(url, hostGroup, fallbackGroup, { maxSpan = 0.88, rotY = 0, yOffset = 0.003, castShadow = true, onLoaded = null } = {}) {
      if (!window.THREE || !window.THREE.GLTFLoader) return;
      const loader = new window.THREE.GLTFLoader();
      loader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          model.updateMatrixWorld(true);
          const rawBox = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          rawBox.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          model.scale.multiplyScalar(maxSpan / maxDim);
          model.updateMatrixWorld(true);

          const box = new THREE.Box3().setFromObject(model);
          const center = new THREE.Vector3();
          box.getCenter(center);
          model.position.set(-center.x, -box.min.y + yOffset, -center.z);

          const holder = new THREE.Group();
          holder.rotation.y = rotY;
          holder.add(model);

          model.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = castShadow;
              obj.receiveShadow = true;
              if (obj.material) {
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                mats.forEach((m) => {
                  if ("envMapIntensity" in m) m.envMapIntensity = 1.15;
                });
              }
            }
          });

          if (fallbackGroup) fallbackGroup.visible = false;
          hostGroup.add(holder);
          markShadowDirty();
          if (typeof onLoaded === "function") onLoaded(holder, model);
        },
        undefined,
        (err) => console.warn("Real CAD GLB load fallback:", url, err)
      );
    }

    // Plinth 1: REAL AUDITED CAD — Crozier Plywood Drive Mule at (-3.15, -7.5)
    animatedMuseumRobots.mk0 = createMuseumPlinth(
      -3.15,
      -7.5,
      "CROZIER PLYWOOD MULE",
      "2026 · 18MM BIRCH PLY CAD",
      {
        kicker: "Gallery Plinth 01 · Real Audited CAD (crozier_plywood_drive_mule.glb)",
        status: "Build-Ready · 1-Sheet Fit",
        statusClass: "st-live",
        summary:
          "Sam's audited 1:1 Crozier Plywood Drive-Mule CAD assembly: 18 mm exterior hardwood ply truss-haunched gantry, Prussian-blue & ochre hinged 9 mm battery/electronics box, salvaged 6.5\" hoverboard hub motors, Bosch 18 V + 36 V packs, and posed SO-101 arm with Cutter v2.3 Ramp.",
        metrics: [
          ["Chassis", "18 mm + 9 mm Exterior Ply"],
          ["Drive", "2× 6.5\" Hoverboard BLDC"],
          ["Manipulator", "SO-101 + Cutter v2.3 Ramp"],
          ["Safety", "Fixed E-Stop + Rear Pods"],
        ],
      },
      (root) => {
        const turntableGroup = new THREE.Group();
        root.add(turntableGroup);

        const fallback = new THREE.Group();
        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.44), matLightOak);
        deck.position.y = 0.14;
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.36), matPrussian);
        box.position.set(-0.08, 0.24, 0);
        fallback.add(deck, box);
        turntableGroup.add(fallback);

        mountRealCadGlb(
          "./assets/models/crozier_cad/crozier_plywood_mule.glb",
          turntableGroup,
          fallback,
          { maxSpan: 0.92, rotY: Math.PI * 0.28, yOffset: 0.004, castShadow: false }
        );

        return { chassis: turntableGroup, turntableGroup };
      },
      { modelUrl: "./assets/models/crozier_cad/crozier_plywood_mule.glb" }
    ).animHandles;

    // HERO Plinth 3: Crozier No. 1 (Option C) REAL GLB + Live Workbench Swapper at (-3.15, -1.2)
    const plinth3 = createMuseumPlinth(
      -3.15,
      -1.2,
      "CROZIER NO. 1 (OPTION C)",
      "2026 · 21,337-TRI CAD FLAGSHIP",
      {
        kicker: "Gallery Plinth 03 · Live CAD Workbench (crozier_no1_museum.glb)",
        status: "Field-5 Live Candidate · 21,337 Tris",
        statusClass: "st-live",
        summary:
          "Sam's actual Option C BrackenBasher CAD assembly exported straight from the robotics repo: brushed 2020 aluminium ladder frame, hoverboard BLDC hub wheels, Bosch 18V pack bay, Prussian IP65 enclosure, RTK GNSS dome, 6-DOF ochre SO-101 arm, safety-orange Cutter v2.3 V-Fork Comb, and toggleable 4mm Correx sunshade canopy. Also accepts live GLB models via hq-show model <path>.",
        metrics: [
          ["CAD Mesh", "21,337 Tris · 16 PBR Nodes"],
          ["Cutter Head", "Cutter v2.3 Safety Orange"],
          ["Manipulator", "SO-101 6-DOF + STS3215"],
          ["Field Target", "St Briavels Field 5 (FiPL)"],
        ],
      },
      (root) => {
        const turntableGroup = new THREE.Group();
        root.add(turntableGroup);
        crozierMuseum.root = turntableGroup;

        const fallback = new THREE.Group();
        const proxyHull = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.64), matPrussian);
        proxyHull.position.y = 0.22;
        fallback.add(proxyHull);
        turntableGroup.add(fallback);
        crozierMuseum.fallbackGroup = fallback;

        return { turntableGroup };
      },
      { hasSunshadeToggle: true, modelUrl: "./assets/models/crozier_cad/crozier_no1_system.glb" }
    );
    animatedMuseumRobots.crozier1 = plinth3.animHandles;

    // Plinth 2: MUSEUM GLASS VITRINE — AUDITED CUTTER HEAD v2.3 RAMP at (-3.15, +1.0)
    animatedMuseumRobots.benchArm = createMuseumPlinth(
      -3.15,
      1.0,
      "CUTTER HEAD v2.3 RAMP",
      "PLA+ · STANLEY 1992 · HDPE ANVIL",
      {
        kicker: "Gallery Plinth 02 · Audited Cutter Assembly (cutter_v23_ramp.glb)",
        status: "Print & Bench Audited · v2.3 Ramp",
        statusClass: "st-live",
        summary:
          "Sam's audited Crozier Cutter Head v2.3 Ramp displayed inside a satin-brass glass vitrine: safety-orange PLA+ fixed body & fork plate, Stanley 1992 utility blade at 41–65° slice geometry, STS3215 moving jaw, and replaceable HDPE anvil pad.",
        metrics: [
          ["Assembly", "Cutter Head v2.3 Ramp (PLA+)"],
          ["Blade", "Stanley 1992 · 41–65° Slice"],
          ["Capture", "60° Open · 14 mm Stem Window"],
          ["Anvil", "Replaceable HDPE Pad + Clamp"],
        ],
      },
      (root) => {
        const vitrineGroup = new THREE.Group();
        vitrineGroup.rotation.y = Math.PI / 2;
        root.add(vitrineGroup);

        // Deep Prussian velvet specimen tray + single centered hero walnut riser
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.042, 0.56), matPrussian);
        tray.position.y = 0.021;
        tray.receiveShadow = true;
        vitrineGroup.add(tray);

        const riser = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.044, 0.34), matWalnut);
        riser.position.set(0, 0.064, 0);
        riser.receiveShadow = true;
        vitrineGroup.add(riser);

        const miniPlaqueTex = T.createBrassPlaqueTexture("v2.3 RAMP", "AUDITED CUTTER");
        const miniPlaque = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.052, 0.014),
          new THREE.MeshStandardMaterial({ map: miniPlaqueTex, roughness: 0.32, metalness: 0.65 })
        );
        miniPlaque.position.set(0, 0.058, 0.184);
        miniPlaque.rotation.x = -0.35;
        vitrineGroup.add(miniPlaque);

        // Real Cutter Head v2.3 Ramp centered cleanly atop the walnut riser
        const specimenHost = new THREE.Group();
        specimenHost.position.y = 0.086;
        vitrineGroup.add(specimenHost);

        const fallbackSpecs = new THREE.Group();
        const stub = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.14), matOrangeCutter);
        stub.position.set(0, 0.07, 0);
        fallbackSpecs.add(stub);
        specimenHost.add(fallbackSpecs);

        mountRealCadGlb(
          "./assets/models/crozier_cad/cutter_v23_ramp_full.glb",
          specimenHost,
          fallbackSpecs,
          { maxSpan: 0.44, rotY: -Math.PI * 0.36, yOffset: 0.002, castShadow: false }
        );

        // Sleek blackened-steel museum vitrine corner posts + single-pass clear glass hood (0 transmission overhead!)
        const hoodW = 1.0;
        const hoodD = 0.58;
        const hoodH = 0.42;
        const vitrineGlassMat = new THREE.MeshPhysicalMaterial({
          color: 0xeef6ff,
          roughness: 0.06,
          metalness: 0.05,
          transparent: true,
          opacity: 0.16,
          transmission: 0,
          clearcoat: 1.0,
          envMapIntensity: 1.25,
          depthWrite: false,
        });
        const hood = new THREE.Mesh(new THREE.BoxGeometry(hoodW, hoodH, hoodD), vitrineGlassMat);
        hood.position.y = 0.042 + hoodH / 2;
        hood.castShadow = false;
        hood.receiveShadow = false;
        vitrineGroup.add(hood);

        // Minimalist satin-brass museum vitrine rim frame
        [
          [-hoodW / 2, -hoodD / 2],
          [hoodW / 2, -hoodD / 2],
          [-hoodW / 2, hoodD / 2],
          [hoodW / 2, hoodD / 2],
        ].forEach(([cx, cz]) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.014, hoodH, 0.014), matBrass);
          post.position.set(cx, 0.042 + hoodH / 2, cz);
          vitrineGroup.add(post);
        });
        [
          [0, hoodH + 0.042, -hoodD / 2, hoodW + 0.014, 0.014, 0.014],
          [0, hoodH + 0.042, hoodD / 2, hoodW + 0.014, 0.014, 0.014],
          [-hoodW / 2, hoodH + 0.042, 0, 0.014, 0.014, hoodD],
          [hoodW / 2, hoodH + 0.042, 0, 0.014, 0.014, hoodD],
        ].forEach(([bx, by, bz, bw, bh, bd]) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), matBrass);
          rail.position.set(bx, by, bz);
          vitrineGroup.add(rail);
        });

        return { vitrineGroup };
      },
      { modelUrl: "./assets/models/crozier_cad/cutter_v23_ramp_full.glb" }
    ).animHandles;

    // Decode embedded base64 Crozier No. 1 GLB onto Hero Plinth 3
    if (window.CROZIER_MUSEUM_GLB_B64 && window.THREE && window.THREE.GLTFLoader) {
      try {
        const binStr = atob(window.CROZIER_MUSEUM_GLB_B64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

        const loader = new window.THREE.GLTFLoader();
        loader.parse(
          bytes.buffer,
          "",
          (gltf) => {
            const model = gltf.scene;
            model.scale.setScalar(0.92);
            model.updateMatrixWorld(true);

            const box = new THREE.Box3().setFromObject(model);
            const center = new THREE.Vector3();
            box.getCenter(center);
            model.position.set(-center.x, -box.min.y + 0.002, -center.z);

            const holder = new THREE.Group();
            holder.rotation.y = Math.PI * 0.22;
            holder.add(model);

            let triCount = 0;
            let nodeCount = 0;
            model.traverse((obj) => {
              if (obj.isMesh) {
                nodeCount += 1;
                obj.castShadow = true;
                obj.receiveShadow = true;
                if (obj.geometry) {
                  const idx = obj.geometry.index;
                  const pos = obj.geometry.attributes && obj.geometry.attributes.position;
                  triCount += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
                }
                if (obj.material) {
                  const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                  mats.forEach((m) => {
                    if ("envMapIntensity" in m) m.envMapIntensity = 1.15;
                  });
                }
              }
              const nm = (obj.name || "").toLowerCase();
              if (nm === "crozier_correx_sunshade" || nm.includes("correx") || nm.includes("sunshade")) {
                crozierMuseum.sunshadeNode = obj;
              }
            });

            if (crozierMuseum.fallbackGroup) crozierMuseum.fallbackGroup.visible = false;
            crozierMuseum.originalHolder = holder;
            crozierMuseum.root.add(holder);
            crozierMuseum.loaded = true;
            crozierMuseum.triCount = Math.round(triCount);
            crozierMuseum.nodeCount = nodeCount;
            markShadowDirty();
          },
          (err) => console.warn("GLTFLoader parse fallback:", err)
        );
      } catch (e) {
        console.warn("Embedded GLB decode warning:", e);
      }
    }

    // Live Workbench GLB Swapper on Plinth 3 (`workbench.loadModel(modelUrl, label)`)
    let currentWorkbenchLabel = "Crozier No. 1 (Option C)";
    function updatePlinth3Plaque(titleText, subtitleText) {
      const tex = T.createBrassPlaqueTexture(
        String(titleText || "WORKBENCH MODEL").toUpperCase().slice(0, 28),
        String(subtitleText || "LIVE CAD SHOWCASE").toUpperCase().slice(0, 34)
      );
      if (plinth3.plaqueMat.map) plinth3.plaqueMat.map.dispose();
      plinth3.plaqueMat.map = tex;
      plinth3.plaqueMat.needsUpdate = true;
    }

    const workbench = {
      getLabel() {
        return currentWorkbenchLabel;
      },
      loadModel(modelUrl, label = "Custom CAD Model") {
        if (!modelUrl || modelUrl === "default" || modelUrl === "crozier") {
          if (crozierMuseum.customHolder) {
            crozierMuseum.root.remove(crozierMuseum.customHolder);
            disposeObject3D(crozierMuseum.customHolder);
            crozierMuseum.customHolder = null;
          }
          if (crozierMuseum.originalHolder) crozierMuseum.originalHolder.visible = true;
          currentWorkbenchLabel = "Crozier No. 1 (Option C)";
          plinth3.interactMeta.title = "CROZIER NO. 1 (OPTION C)";
          plinth3.interactMeta.label = "Inspect · CROZIER NO. 1 (OPTION C)";
          plinth3.interactMeta.modelUrl = "./assets/models/crozier_cad/crozier_no1_system.glb";
          plinth3.interactMeta.hasSunshadeToggle = true;
          updatePlinth3Plaque("CROZIER NO. 1 (OPTION C)", "2026 · 21,337-TRI CAD FLAGSHIP");
          markShadowDirty();
          return Promise.resolve({ ok: true, label: currentWorkbenchLabel });
        }

        if (!window.THREE || !window.THREE.GLTFLoader) {
          return Promise.resolve({ ok: false, error: "GLTFLoader unavailable" });
        }

        return new Promise((resolve) => {
          const loader = new window.THREE.GLTFLoader();
          loader.load(
            modelUrl,
            (gltf) => {
              const model = gltf.scene;
              model.updateMatrixWorld(true);

              const rawBox = new THREE.Box3().setFromObject(model);
              const size = new THREE.Vector3();
              rawBox.getSize(size);
              const maxDim = Math.max(size.x, size.y, size.z, 0.001);
              model.scale.multiplyScalar(0.86 / maxDim);
              model.updateMatrixWorld(true);

              const box = new THREE.Box3().setFromObject(model);
              const center = new THREE.Vector3();
              box.getCenter(center);
              model.position.set(-center.x, -box.min.y + 0.004, -center.z);

              const holder = new THREE.Group();
              holder.add(model);

              let triCount = 0;
              let nodeCount = 0;
              model.traverse((obj) => {
                if (obj.isMesh) {
                  nodeCount += 1;
                  obj.castShadow = true;
                  obj.receiveShadow = true;
                  if (obj.geometry) {
                    const idx = obj.geometry.index;
                    const pos = obj.geometry.attributes && obj.geometry.attributes.position;
                    triCount += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
                  }
                  if (obj.material) {
                    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                    mats.forEach((m) => {
                      if ("envMapIntensity" in m) m.envMapIntensity = 1.15;
                    });
                  }
                }
              });

              if (crozierMuseum.customHolder) {
                crozierMuseum.root.remove(crozierMuseum.customHolder);
                disposeObject3D(crozierMuseum.customHolder);
              }
              if (crozierMuseum.originalHolder) crozierMuseum.originalHolder.visible = false;
              if (crozierMuseum.fallbackGroup) crozierMuseum.fallbackGroup.visible = false;

              crozierMuseum.customHolder = holder;
              crozierMuseum.root.add(holder);

              currentWorkbenchLabel = String(label || "Live Workbench Model");
              plinth3.interactMeta.title = currentWorkbenchLabel;
              plinth3.interactMeta.label = `Inspect · ${currentWorkbenchLabel}`;
              plinth3.interactMeta.modelUrl = modelUrl;
              plinth3.interactMeta.hasSunshadeToggle = false;
              updatePlinth3Plaque(currentWorkbenchLabel, `WORKBENCH · ${Math.round(triCount).toLocaleString()} TRIS`);
              markShadowDirty();
              resolve({ ok: true, label: currentWorkbenchLabel, triCount: Math.round(triCount), nodeCount });
            },
            undefined,
            (err) => {
              console.warn("Workbench GLB load failed:", modelUrl, err);
              resolve({ ok: false, error: String(err && err.message ? err.message : err) });
            }
          );
        });
      },
    };

    // =========================================================================
    // 4. WALNUT HI-FI CREDENZA, VINYL TURNTABLE, TUBE AMP & LP CRATE
    //    Placed right against the East Crittall fluted-glass bay at (3.35, 0, 2.0) facing -X!
    // =========================================================================
    // textures.js already upgrades albumCovers[0].texture in place from CROZIER_ASSET_MANIFEST.vinylSleeve
    const albumCovers = T.createAlbumCovers();
    const turntableRig = {
      platterGroup: null,
      tonearmPivot: null,
      leaningSleeveMat: null,
      vinylMat: null,
      ledMat: null,
      tubeGlows: [],
      crateSleeves: [],
    };

    {
      const hifiGroup = new THREE.Group();
      // Placed at x = +3.35, z = +2.0 facing -X (West into Room 1) — local (lx, ly, lz) -> world (3.35 + lz, ly, 2.0 - lx)
      hifiGroup.position.set(3.35, 0, 2.0);
      hifiGroup.rotation.y = Math.PI / 2;

      const credenzaBody = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.48, 0.56), matWalnut);
      credenzaBody.position.y = 0.52;
      const credenzaTop = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.042, 0.6), matWalnut);
      credenzaTop.position.y = 0.775;
      const credenzaBaseTrim = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.028, 0.54), matBrass);
      credenzaBaseTrim.position.y = 0.27;
      hifiGroup.add(credenzaBody, credenzaTop, credenzaBaseTrim);

      // 29 fluted walnut credenza reeds, brass pulls & tapered legs (instanced, no per-reed shadow overhead!)
      for (let i = -14; i <= 14; i++) {
        batchCyl(3.35 - 0.282, 0.52, 2.0 - i * 0.075, 0.017, 0.43, matWalnut, false, true);
      }
      [-0.38, 0.38].forEach((px) => {
        batchCyl(3.35 - 0.312, 0.52, 2.0 - px, 0.009, 0.16, matBrass, false, true);
      });
      [[-0.98, -0.2], [0.98, -0.2], [-0.98, 0.2], [0.98, 0.2]].forEach(([lx, lz]) => {
        batchCyl(3.35 + lz, 0.135, 2.0 - lx, 0.02, 0.265, matWalnut, false, true);
        batchCyl(3.35 + lz, 0.028, 2.0 - lx, 0.017, 0.055, matBrass, false, true);
      });

      // Precision Audiophile Turntable (brushed aluminium & walnut plinth matching vibe_6!)
      const tt = new THREE.Group();
      tt.position.set(-0.08, 0.796, 0.0);
      hifiGroup.add(tt);

      [[-0.22, -0.16], [0.22, -0.16], [-0.22, 0.16], [0.22, 0.16]].forEach(([fx, fz]) => {
        const f = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.02, 12), matIron);
        f.position.set(fx, 0.01, fz);
        tt.add(f);
      });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.44), matIron);
      plinth.position.y = 0.048;
      const aluDeck = new THREE.Mesh(new THREE.BoxGeometry(0.555, 0.022, 0.435), matBrushedAlu);
      aluDeck.position.y = 0.084;
      tt.add(plinth, aluDeck);

      const platterGroup = new THREE.Group();
      platterGroup.position.set(-0.055, 0.104, 0.0);
      tt.add(platterGroup);
      platterGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.174, 0.024, 36), matBrushedAlu));

      const vinylMat = new THREE.MeshStandardMaterial({
        map: T.createVinylDiscTexture("#143D6B", "#C96442"),
        roughness: 0.2,
        metalness: 0.22,
        envMapIntensity: 1.2,
      });
      const vinylDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.158, 0.006, 36), vinylMat);
      vinylDisc.position.y = 0.015;
      const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.034, 10), matBrushedAlu);
      spindle.position.y = 0.024;
      platterGroup.add(vinylDisc, spindle);
      turntableRig.platterGroup = platterGroup;
      turntableRig.vinylMat = vinylMat;

      // S-Shaped Tonearm
      const tonearmBase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.034, 18), matBrushedAlu);
      tonearmBase.position.set(0.19, 0.112, 0.12);
      tt.add(tonearmBase);

      const tonearmPivot = new THREE.Group();
      tonearmPivot.position.set(0.19, 0.146, 0.12);
      tt.add(tonearmPivot);
      tonearmPivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 12), matBrass));
      const cw = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.036, 14), matIron);
      cw.rotation.x = Math.PI / 2;
      cw.position.set(0, 0, 0.054);
      const sCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0.04),
        new THREE.Vector3(0.008, 0.002, -0.05),
        new THREE.Vector3(-0.024, 0.001, -0.145),
        new THREE.Vector3(-0.026, -0.004, -0.235),
      ]);
      const sWand = new THREE.Mesh(new THREE.TubeGeometry(sCurve, 18, 0.005, 8, false), matBrushedAlu);
      const headshell = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.014, 0.05), matIron);
      headshell.position.set(-0.027, -0.006, -0.244);
      headshell.rotation.y = 0.25;
      const cart = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.015, 0.022), matBrass);
      cart.position.set(-0.027, -0.017, -0.25);
      tonearmPivot.add(cw, sWand, headshell, cart);
      turntableRig.tonearmPivot = tonearmPivot;

      // Propped smoked acrylic dust cover (fast Standard material with IBL specular)
      const matSmokedAcrylic = new THREE.MeshStandardMaterial({
        color: 0x3b342b,
        transparent: true,
        opacity: 0.2,
        roughness: 0.09,
        metalness: 0.1,
        envMapIntensity: 1.25,
        depthWrite: false,
      });
      const lidHinge = new THREE.Group();
      lidHinge.position.set(0, 0.095, 0.215);
      lidHinge.rotation.x = 0.72;
      const lidTop = new THREE.Mesh(new THREE.BoxGeometry(0.555, 0.01, 0.435), matSmokedAcrylic);
      lidTop.position.set(0, 0.065, -0.215);
      const lidFront = new THREE.Mesh(new THREE.BoxGeometry(0.555, 0.065, 0.01), matSmokedAcrylic);
      lidFront.position.set(0, 0.032, -0.43);
      lidHinge.add(lidTop, lidFront);
      tt.add(lidHinge);

      const ledMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), ledMat);
      led.position.set(0.21, 0.1, -0.17);
      tt.add(led);
      turntableRig.ledMat = ledMat;

      // Vacuum-Tube Amplifier glowing warmly beside the turntable
      const amp = new THREE.Group();
      amp.position.set(0.54, 0.796, 0.03);
      hifiGroup.add(amp);
      const ampChassis = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.072, 0.3), matIron);
      ampChassis.position.y = 0.042;
      const ampPlate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.01, 0.26), matBrass);
      ampPlate.position.y = 0.08;
      amp.add(ampChassis, ampPlate);
      const matTubeGlass = new THREE.MeshStandardMaterial({
        color: 0xffeed0,
        transparent: true,
        opacity: 0.34,
        roughness: 0.1,
        metalness: 0.1,
        envMapIntensity: 1.25,
        depthWrite: false,
      });
      const tubeGlassGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.078, 10);
      const tubeFilGeo = new THREE.CylinderGeometry(0.005, 0.006, 0.045, 8);
      [-0.11, -0.036, 0.036, 0.11].forEach((vx) => {
        const glass = new THREE.Mesh(tubeGlassGeo, matTubeGlass);
        glass.position.set(vx, 0.135, -0.04);
        const filMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c });
        const fil = new THREE.Mesh(tubeFilGeo, filMat);
        fil.position.set(vx, 0.128, -0.04);
        amp.add(glass, fil);
        turntableRig.tubeGlows.push(filMat);
      });

      // Leaning "Now Playing" LP sleeve in a walnut & brass display stand on the right end of the credenza
      // (front-and-center unobstructed spot beside the glowing tube amp & spinning vinyl!)
      const sleeveStand = new THREE.Group();
      sleeveStand.position.set(0.96, 0.796, 0.02);
      sleeveStand.rotation.y = -0.18;
      const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.024, 0.11), matWalnut);
      standBase.position.set(0, 0.012, 0.01);
      const standLip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.022, 0.014), matBrass);
      standLip.position.set(0, 0.024, -0.042);
      const standBack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.014), matWalnut);
      standBack.position.set(0, 0.09, 0.055);
      standBack.rotation.x = 0.22;
      sleeveStand.add(standBase, standLip, standBack);

      const sleeveMat = new THREE.MeshStandardMaterial({
        map: albumCovers[0].texture,
        roughness: 0.38,
        metalness: 0.02,
      });
      const leaningSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.014), [
        matDarkOak,
        matDarkOak,
        matDarkOak,
        matDarkOak,
        matDarkOak,
        sleeveMat,
      ]);
      leaningSleeve.position.set(0, 0.19, 0.005);
      leaningSleeve.rotation.x = 0.16;
      sleeveStand.add(leaningSleeve);
      hifiGroup.add(sleeveStand);
      turntableRig.leaningSleeveMat = sleeveMat;

      // Slatted Oak Wooden LP Crate right on the credenza (instanced slats & posts!)
      const crate = new THREE.Group();
      crate.position.set(-0.78, 0.796, -0.04);
      hifiGroup.add(crate);
      // Helper maps crate-local (cx, cy, cz) -> world (3.35 + (-0.04 + cz), 0.796 + cy, 2.0 - (-0.78 + cx))
      const addCrateBox = (cx, cy, cz, sx, sy, sz) => {
        batchBox(3.31 + cz, 0.796 + cy, 2.78 - cx, sz, sy, sx, matLightOak, false, true);
      };
      addCrateBox(0, 0.012, 0, 0.4, 0.024, 0.38);
      [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]].forEach(([px, pz]) => {
        addCrateBox(px, 0.15, pz, 0.028, 0.28, 0.028);
      });
      [0.07, 0.15, 0.23].forEach((sy) => {
        addCrateBox(0, sy, -0.18, 0.4, 0.044, 0.014);
        addCrateBox(0, sy, 0.18, 0.4, 0.044, 0.014);
        addCrateBox(-0.19, sy, 0, 0.014, 0.044, 0.38);
        addCrateBox(0.19, sy, 0, 0.014, 0.044, 0.38);
      });

      const lpGeo = new THREE.BoxGeometry(0.32, 0.32, 0.012);
      albumCovers.forEach((cov, idx) => {
        const sMat = new THREE.MeshStandardMaterial({ map: cov.texture, roughness: 0.46 });
        const lp = new THREE.Mesh(lpGeo, [
          matDarkOak,
          matDarkOak,
          matDarkOak,
          matDarkOak,
          matDarkOak,
          sMat,
        ]);
        lp.position.set(0, 0.2 + (idx === 0 ? 0.04 : 0), -0.1 + idx * 0.065);
        lp.rotation.x = 0.1 - idx * 0.025;
        crate.add(lp);
        turntableRig.crateSleeves.push(lp);
      });

      // Pair of Walnut Bookshelf Hi-Fi Speakers flanking the credenza
      const matGrille = new THREE.MeshStandardMaterial({ color: 0x26221d, roughness: 0.94 });
      const spkWooferGeo = new THREE.TorusGeometry(0.082, 0.007, 8, 22);
      const spkTweeterGeo = new THREE.TorusGeometry(0.038, 0.006, 8, 18);
      [-1.42, 1.42].forEach((sx) => {
        const spk = new THREE.Group();
        spk.position.set(sx, 0, 0.02);
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.28), matIron);
        stand.position.y = 0.18;
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.56, 0.3), matWalnut);
        cab.position.y = 0.64;
        const grille = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.48, 0.016), matGrille);
        grille.position.set(0, 0.64, -0.152);
        const wooferRing = new THREE.Mesh(spkWooferGeo, matBrass);
        wooferRing.position.set(0, 0.55, -0.162);
        const tweeterRing = new THREE.Mesh(spkTweeterGeo, matBrass);
        tweeterRing.position.set(0, 0.74, -0.162);
        spk.add(stand, cab, grille, wooferRing, tweeterRing);
        hifiGroup.add(spk);
      });

      enableShadows(hifiGroup, false, true);
      credenzaBody.castShadow = true;
      credenzaTop.castShadow = true;
      scene.add(hifiGroup);
      addContactShadow(3.35, 2.0, 0.95, 3.3);
      addBoxCollider(3.35, 2.0, 0.88, 3.25);

      registerHitBox(hifiGroup, 3.24, 1.32, 0.72, 0, 0.66, 0, {
        type: "turntable",
        label: "Turntable Deck · Play / Flip LP / System Media",
      });
    }

    // =========================================================================
    // 5. ROOM 2 — THE FOUNDRY STUDIO & AGENT WORKROOM (x: +4.2..+12.4, z: -9.5..+3.6)
    // =========================================================================
    {
      // Smoked-oak wide-plank studio floor
      const studioFloor = new THREE.Mesh(makeMetricPlaneGeo(8.5, 13.4, 2.1, 2.1), matSmokedOakFloor);
      studioFloor.rotation.x = -Math.PI / 2;
      studioFloor.position.set(8.3, 0, -2.95);
      studioFloor.receiveShadow = true;
      scene.add(studioFloor);

      // Warm plaster ceiling at y = 3.85m + standing-seam zinc exterior roof cap + exposed smoked-oak joists
      addWall(8.3, 3.92, -2.95, 8.6, 0.14, 13.6, matCeilingPlaster, true, true);
      batchBox(8.45, 4.04, -2.95, 8.75, 0.08, 13.75, matZinc, true, true);
      for (let jz = -8.8; jz <= 2.9; jz += 1.15) {
        addWall(8.3, 3.74, jz, 8.2, 0.22, 0.14, matDarkOak, false, true);
      }

      // 3 Suspended linear brushed-brass architectural pendant bars glowing warm 2700K (instanced!)
      const matLinearGlow = new THREE.MeshBasicMaterial({ color: 0xffd185 });
      [-7.6, -2.9, 0.6].forEach((pz) => {
        batchBox(8.3, 2.86, pz, 4.8, 0.055, 0.068, matBrass, false, false);
        batchBox(8.3, 2.828, pz, 4.72, 0.018, 0.052, matLinearGlow, false, false);
        batchCyl(8.3 - 1.9, 3.36, pz, 0.007, 0.98, matIron, false, false);
        batchCyl(8.3 + 1.9, 3.36, pz, 0.007, 0.98, matIron, false, false);
      });

      // North Limestone Wall (z = -9.5, x: +4.2..+12.4) with deep-reveal steel casement overlooking Wye Valley meadow!
      buildCasementWall({
        axis: "x",
        fixedCoord: -9.5,
        start: 4.2,
        end: 12.7,
        height: 4.05,
        thickness: 0.6,
        windows: [{ center: 8.3, width: 3.2, sillY: 0.95, headY: 3.1, cols: 3, rows: 2 }],
        matExterior: matStone,
      });

      // East Limestone Wall (x = +12.4, z: -9.20..+3.35 — trimmed cleanly between Studio North & South walls!)
      // North workshop observation window (z=-5.8) + WIDE OPEN 2.8m doorway into Room 6 Fabrication Bay (z in [-2.4, +0.4])
      buildCasementWall({
        axis: "z",
        fixedCoord: 12.4,
        start: -9.2,
        end: -2.4,
        height: 4.05,
        thickness: 0.6,
        windows: [{ center: -5.8, width: 2.8, sillY: 0.95, headY: 3.1, cols: 3, rows: 2 }],
        matExterior: matStone,
      });
      addWall(12.4, 3.55, -1.0, 0.6, 1.0, 2.82, matStone, true, true);
      addWall(12.4, 2.025, 1.875, 0.6, 4.05, 2.95, matStone, true, true);

      // South Dividing Limestone Wall (z = +3.6, x: +4.48..+12.70) with clean rectangular blackened-steel opening at x in [+6.8, +9.8]!
      {
        const divThick = 0.5;
        const divShape = new THREE.Shape();
        divShape.moveTo(0, 0);
        divShape.lineTo(8.22, 0);
        divShape.lineTo(8.22, 4.05);
        divShape.lineTo(0, 4.05);
        divShape.closePath();

        // Clean rectangular blackened-steel opening x: 6.80..9.80 => local 2.32..5.32, height 3.15m meeting lintel cleanly
        const archHole = new THREE.Path();
        archHole.moveTo(2.32, 0);
        archHole.lineTo(5.32, 0);
        archHole.lineTo(5.32, 3.15);
        archHole.lineTo(2.32, 3.15);
        archHole.closePath();
        divShape.holes.push(archHole);

        const divGeo = new THREE.ExtrudeGeometry(divShape, {
          depth: divThick,
          bevelEnabled: true,
          bevelThickness: 0.015,
          bevelSize: 0.015,
          bevelSegments: 2,
        });
        const divMesh = new THREE.Mesh(divGeo, matStone);
        divMesh.position.set(4.48, 0, 3.6 - divThick / 2);
        divMesh.castShadow = true;
        divMesh.receiveShadow = true;
        scene.add(divMesh);

        // Continuous blackened-steel jambs meeting the flat steel lintel (y: 0..3.15 -> lintel 3.15..3.29) + brass threshold
        addWall(6.84, 1.575, 3.6, 0.1, 3.15, divThick + 0.08, matIron, true, true);
        addWall(9.76, 1.575, 3.6, 0.1, 3.15, divThick + 0.08, matIron, true, true);
        batchBox(8.3, 3.22, 3.6, 3.12, 0.14, divThick + 0.1, matIron, false, true);
        batchBox(8.3, 0.004, 3.6, 2.96, 0.008, divThick + 0.04, matBrass, false, true);
      }

      // 4 Team Lead Architectural Desk Bays (synchronized with web/npcs.js!, batched steel/wood!)
      const studioDeskCoords = [
        [6.4, -2.9],
        [10.2, -2.9],
        [6.6, 0.6],
        [10.2, 0.6],
      ];

      studioDeskCoords.forEach(([dx, dz], idx) => {
        batchBox(dx, 0.74, dz, 1.86, 0.056, 0.84, matLightOak, true, true);
        batchBox(dx, 0.685, dz, 1.74, 0.06, 0.72, matDarkOak, false, true);

        // Sleek blackened-steel architectural hairpin/trestle legs
        [-0.84, 0.84].forEach((lx) => {
          batchBox(dx + lx, 0.36, dz + 0.34, 0.045, 0.72, 0.045, matIron, true, true);
          batchBox(dx + lx, 0.36, dz - 0.34, 0.045, 0.72, 0.045, matIron, true, true);
          batchBox(dx + lx, 0.018, dz, 0.05, 0.035, 0.74, matIron, false, true);
        });

        // Subtle matte-black low acoustic divider fin along north edge + brass trim + leather desk pad
        batchBox(dx, 0.94, dz - 0.4, 1.82, 0.36, 0.038, matAcousticFelt, false, true);
        batchBox(dx, 1.125, dz - 0.4, 1.84, 0.022, 0.046, matBrass, false, true);
        batchBox(dx + 0.46, 0.772, dz + 0.08, 0.54, 0.008, 0.34, matLeather, false, true);

        // Warm brass architectural task lamp on left desk corner (no shadow cost)
        const lamp = makeFallbackDeskLamp();
        lamp.position.set(dx - 0.74, 0.768, dz - 0.2);
        lamp.rotation.y = 0.45;
        enableShadows(lamp, false, true);
        scene.add(lamp);

        addContactShadow(dx, dz, 2.05, 1.15);
        addBoxCollider(dx, dz, 1.88, 0.94);

        // Add stoneware mug on alternating bays (left-front open oak surface, clear of artifact pad & keyboard)
        if (idx % 2 === 0) {
          placeExternalModel("mug", {
            x: dx - 0.44,
            y: 0.768,
            z: dz + 0.14,
            rotY: idx * 0.8,
            targetHeight: 0.13,
            castShadow: false,
            fallbackGroup: makeFallbackMug(),
          });
        }
      });

      // North Back Alcove — Communal Oak Drafting Bench (x: 5.2..11.5, z = -8.1) for the 4 Sub-Agent NPCs (z = -7.2)!
      {
        const bench = new THREE.Group();
        bench.position.set(8.35, 0, -8.1);

        const benchLen = 6.3;
        const bTop = new THREE.Mesh(new THREE.BoxGeometry(benchLen, 0.068, 0.88), matLightOak);
        bTop.position.y = 0.76;
        const bRail = new THREE.Mesh(new THREE.BoxGeometry(benchLen - 0.2, 0.08, 0.06), matIron);
        bRail.position.set(0, 0.24, -0.18);
        bench.add(bTop, bRail);

        [-2.95, -1.0, 1.0, 2.95].forEach((lx) => {
          const trestle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.73, 0.74), matDarkOak);
          trestle.position.set(lx, 0.365, 0);
          bench.add(trestle);
        });

        // Brass cutting mat & rolled architectural cyanotype blueprints (spaced cleanly clear of Sub-Agent 6 laptop!)
        const cutMat = new THREE.Mesh(
          new THREE.BoxGeometry(0.96, 0.01, 0.62),
          new THREE.MeshStandardMaterial({ color: 0x264438, roughness: 0.78 })
        );
        cutMat.position.set(-1.78, 0.8, 0.02);
        const bpRoll1 = new THREE.Mesh(
          new THREE.CylinderGeometry(0.042, 0.042, 0.66, 14),
          new THREE.MeshStandardMaterial({ color: 0xe8eef4, roughness: 0.82 })
        );
        bpRoll1.rotation.z = Math.PI / 2;
        bpRoll1.rotation.y = 0.18;
        bpRoll1.position.set(0.05, 0.836, -0.18);
        const bpRoll2 = bpRoll1.clone();
        bpRoll2.position.set(0.09, 0.836, -0.06);
        bpRoll2.rotation.y = -0.1;
        const brassRule = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.008, 0.045), matBrass);
        brassRule.position.set(-1.74, 0.808, 0.12);
        bench.add(cutMat, bpRoll1, bpRoll2, brassRule);

        // Real Rev F.2.1 Arbiter PCB resting cleanly on the Foundry Studio green cutting mat!
        const pcbHost = new THREE.Group();
        pcbHost.position.set(-1.76, 0.806, -0.05);
        bench.add(pcbHost);
        mountRealCadGlb(
          "./assets/models/crozier_cad/bb_arbiter_pcb.glb",
          pcbHost,
          null,
          { maxSpan: 0.28, rotY: 0.12, yOffset: 0.002, castShadow: false }
        );

        // Two compact reference displays along the communal drafting bench
        [-2.25, 1.65].forEach((mx, mi) => {
          const mStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.12), matIron);
          mStand.position.set(mx, 0.804, -0.24);
          const mBody = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.32, 0.026), matIron);
          mBody.position.set(mx, 1.02, -0.25);
          const mScr = new THREE.Mesh(
            new THREE.PlaneGeometry(0.48, 0.28),
            new THREE.MeshBasicMaterial({
              map: T.createMonitorTexture(
                mi === 0 ? "SUB-AGENT BENCH · CAD" : "SUB-AGENT BENCH · SIM",
                mi === 0 ? "#D9AE35" : "#4A6B22",
                ["SHARED DRAFTING RAIL", "LIVE ARTIFACT SYNC", "CROZIER FOUNDRY STUDIO"]
              ),
            })
          );
          mScr.position.set(mx, 1.02, -0.235);
          bench.add(mStand, mBody, mScr);
        });

        enableShadows(bench, true, true);
        scene.add(bench);
        addContactShadow(8.35, -8.1, 6.5, 1.15);
        addBoxCollider(8.35, -8.1, 6.35, 0.92);
      }
    }

    // =========================================================================
    // 6. ROOM 3 — THE CROZIER LIBRARY & READING PARLOUR (x: -12.2..-4.2, z: -9.5..-0.6)
    // =========================================================================
    let bookshelf;
    {
      // Smoked-oak library floor + woven wool library rug centered at (-8.0, 0.012, -5.0)
      const libFloor = new THREE.Mesh(makeMetricPlaneGeo(8.3, 9.2, 2.1, 2.1), matSmokedOakFloor);
      libFloor.rotation.x = -Math.PI / 2;
      libFloor.position.set(-8.2, 0, -5.05);
      libFloor.receiveShadow = true;
      scene.add(libFloor);

      const libRug = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.8), matWoolRug);
      libRug.rotation.x = -Math.PI / 2;
      libRug.position.set(-8.0, 0.012, -5.0);
      libRug.receiveShadow = true;
      scene.add(libRug);

      // Coffered smoked-oak ceiling at y = 3.60m with a TRUE 2.6m x 2.6m central glazed skylight well!
      // Opening: x in [-9.3, -6.7], z in [-6.3, -3.7]
      {
        const cy = 3.66;
        // 4 perimeter ceiling slabs around the open skylight well + weathered zinc exterior roof cap
        addWall(-8.2, cy, -8.0, 8.4, 0.14, 3.4, matDarkOak, true, true); // North strip z:-9.7..-6.3
        addWall(-8.2, cy, -2.05, 8.4, 0.14, 3.3, matDarkOak, true, true); // South strip z:-3.7..-0.4
        addWall(-10.85, cy, -5.0, 3.1, 0.14, 2.6, matDarkOak, true, true); // West strip x:-12.4..-9.3
        addWall(-5.4, cy, -5.0, 2.6, 0.14, 2.6, matDarkOak, true, true); // East strip x:-6.7..-4.1

        const roofY = 3.77;
        batchBox(-8.52, roofY, -8.08, 8.65, 0.08, 3.55, matZinc, false, true);
        batchBox(-8.52, roofY, -2.08, 8.65, 0.08, 3.24, matZinc, false, true);
        batchBox(-11.08, roofY, -5.0, 3.56, 0.08, 2.62, matZinc, false, true);
        batchBox(-5.45, roofY, -5.0, 2.5, 0.08, 2.62, matZinc, false, true);
        // Exterior zinc cladding on outer faces of the skylight upstand well
        batchBox(-8.0, 4.18, -6.42, 2.92, 0.82, 0.05, matZinc, false, true);
        batchBox(-8.0, 4.18, -3.58, 2.92, 0.82, 0.05, matZinc, false, true);
        batchBox(-9.42, 4.18, -5.0, 0.05, 0.82, 2.86, matZinc, false, true);
        batchBox(-6.58, 4.18, -5.0, 0.05, 0.82, 2.86, matZinc, false, true);

        // Coffered smoked-oak ceiling ribs (instanced, no overhead cast shadow cost)
        [-10.8, -9.3, -6.7, -5.4].forEach((bx) => addWall(bx, 3.52, -5.05, 0.14, 0.16, 8.9, matDarkOak, false, true));
        [-8.0, -6.3, -3.7, -2.1].forEach((bz) => addWall(-8.2, 3.52, bz, 8.0, 0.16, 0.14, matDarkOak, false, true));

        // Splayed lime-plaster skylight well walls extended cleanly down to y = 3.48m to seal the ceiling seam against grazing rays!
        addWall(-8.0, 4.04, -6.36, 2.84, 1.12, 0.16, matCeilingPlaster, true, true);
        addWall(-8.0, 4.04, -3.64, 2.84, 1.12, 0.16, matCeilingPlaster, true, true);
        addWall(-9.36, 4.04, -5.0, 0.16, 1.12, 2.84, matCeilingPlaster, true, true);
        addWall(-6.64, 4.04, -5.0, 0.16, 1.12, 2.84, matCeilingPlaster, true, true);

        // Blackened-steel skylight lantern bars & luminous sky-lit glass cap at y = 4.55m
        const skyGlass = new THREE.Mesh(
          new THREE.PlaneGeometry(2.64, 2.64),
          new THREE.MeshBasicMaterial({ color: 0xe8f3fb, side: THREE.DoubleSide })
        );
        skyGlass.rotation.x = Math.PI / 2;
        skyGlass.position.set(-8.0, 4.56, -5.0);
        scene.add(skyGlass);
        [-8.0, -8.85, -7.15].forEach((sx) => addWall(sx, 4.54, -5.0, 0.036, 0.055, 2.66, matIron, false, false));
        addWall(-8.0, 4.54, -5.0, 2.66, 0.055, 0.036, matIron, false, false);

        // Soft volumetric daylight shaft descending from the Library skylight well onto the oak reading table!
        const libShaftGroup = new THREE.Group();
        libShaftGroup.position.set(-8.0, 2.55, -5.0);
        libShaftGroup.rotation.z = 0.08;
        const libShaftGeo = new THREE.PlaneGeometry(2.35, 3.85);
        const libShaftA = new THREE.Mesh(libShaftGeo, matSkylightShaft);
        const libShaftB = new THREE.Mesh(libShaftGeo, matSkylightShaft);
        libShaftB.rotation.y = Math.PI / 2;
        libShaftGroup.add(libShaftA, libShaftB);
        volumetricShafts.push(libShaftGroup);
        scene.add(libShaftGroup);
      }

      // West Perimeter Wall (x = -12.50, z: -9.80..-0.60): exterior Cotswold stone core + thin interior lime plaster lining
      addWall(-12.5, 1.925, -5.2, 0.56, 3.85, 9.2, matStone, true, true);
      addWall(-12.205, 1.9, -5.05, 0.03, 3.8, 8.9, matPlaster, false, true);

      // North Cotswold Stone Wall (z = -9.5, x: -12.22..-4.15) with deep casement window + integrated oak window seat!
      buildCasementWall({
        axis: "x",
        fixedCoord: -9.5,
        start: -12.22,
        end: -4.15,
        height: 3.85,
        thickness: 0.6,
        windows: [{ center: -8.1, width: 3.4, sillY: 0.54, headY: 2.95, cols: 3, rows: 2 }],
        matExterior: matStone,
        matInterior: matPlaster,
      });

      // Integrated Cushioned Oak Window Seat overlooking the misty Wye Valley meadow!
      {
        const ws = new THREE.Group();
        ws.position.set(-8.1, 0, -9.04);
        const base = new THREE.Mesh(new THREE.BoxGeometry(3.36, 0.44, 0.62), matDarkOak);
        base.position.y = 0.22;
        const seatPlank = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.045, 0.68), matLightOak);
        seatPlank.position.y = 0.46;
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.085, 0.58), matLinenCushion);
        cushion.position.y = 0.525;
        [-1.38, 1.38].forEach((px) => {
          const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.48, 14), matClay);
          bolster.rotation.x = Math.PI / 2;
          bolster.position.set(px, 0.64, 0);
          ws.add(bolster);
        });
        ws.add(base, seatPlank, cushion);
        enableShadows(ws, true, true);
        scene.add(ws);
        addBoxCollider(-8.1, -9.04, 3.4, 0.72);
        // 2 Interactive sit spots along the cushioned Library Oak Window Seat
        registerSeat({
          id: "library-window-west",
          label: "Sit · Library Oak Window Seat (West)",
          room: "Crozier Library",
          seatPos: [-8.68, 0.568, -8.88],
          seatY: 0.568,
          floorY: 0,
          bodyYaw: Math.PI,
          faceYaw: Math.PI - 0.14,
          facePitch: -0.04,
          exitPos: [-8.68, -8.12],
          hitbox: { x: -8.72, y: 0.44, z: -9.02, w: 1.38, h: 0.64, d: 0.72 },
        });
        registerSeat({
          id: "library-window-east",
          label: "Sit · Library Oak Window Seat (East)",
          room: "Crozier Library",
          seatPos: [-7.52, 0.568, -8.88],
          seatY: 0.568,
          floorY: 0,
          bodyYaw: Math.PI,
          faceYaw: Math.PI + 0.14,
          facePitch: -0.04,
          exitPos: [-7.52, -8.12],
          hitbox: { x: -7.48, y: 0.44, z: -9.02, w: 1.38, h: 0.64, d: 0.72 },
        });
      }

      // South Dividing Wall between Library & Screening Snug (z = -0.6, x: -12.2..-4.2) with WIDE OPEN chamfered oak portal at x in [-9.6, -6.6]!
      {
        const divThick = 0.48;
        const divShape = new THREE.Shape();
        divShape.moveTo(0, 0);
        divShape.lineTo(8.1, 0);
        divShape.lineTo(8.1, 3.75);
        divShape.lineTo(0, 3.75);
        divShape.closePath();

        // Open portal x: -9.6..-6.6 => local 2.6..5.6, height 3.05m
        const pHole = new THREE.Path();
        pHole.moveTo(2.6, 0);
        pHole.lineTo(5.6, 0);
        pHole.lineTo(5.6, 3.05);
        pHole.lineTo(2.6, 3.05);
        pHole.closePath();
        divShape.holes.push(pHole);

        const divGeo = new THREE.ExtrudeGeometry(divShape, {
          depth: divThick,
          bevelEnabled: true,
          bevelThickness: 0.015,
          bevelSize: 0.015,
          bevelSegments: 2,
        });
        const divMesh = new THREE.Mesh(divGeo, matPlaster);
        divMesh.position.set(-12.2, 0, -0.6 - divThick / 2);
        divMesh.castShadow = true;
        divMesh.receiveShadow = true;
        scene.add(divMesh);

        // Chamfered smoked-oak portal casing & brass threshold
        addWall(-9.56, 1.525, -0.6, 0.12, 3.05, divThick + 0.08, matDarkOak, true, true);
        addWall(-6.64, 1.525, -0.6, 0.12, 3.05, divThick + 0.08, matDarkOak, true, true);
        addWall(-8.1, 3.1, -0.6, 3.24, 0.18, divThick + 0.1, matDarkOak, true, true);
        batchBox(-8.1, 0.004, -0.6, 2.96, 0.008, divThick + 0.04, matBrass, false, true);
      }

      // --- FLOOR-TO-CEILING BESPOKE GROWING OAK CROZIER BOOKSHELF (x = -12.05, z = -5.0, 4.2m wide x 3.25m tall!) ---
      {
        const shelfGroup = new THREE.Group();
        const shX = -11.96;
        const shZ = -5.0;
        shelfGroup.position.set(shX, 0, shZ);

        const caseW = 4.2; // along Z
        const caseH = 3.25;
        const caseD = 0.46; // along X

        // Batched oak bookcase carcass, stiles, planks & brass rails
        batchBox(shX - caseD / 2 + 0.025, caseH / 2, shZ, 0.05, caseH - 0.16, caseW - 0.08, matDarkOak, true, true);
        batchBox(shX + 0.015, 0.11, shZ, caseD + 0.05, 0.22, caseW + 0.08, matDarkOak, true, true);
        batchBox(shX + 0.04, caseH - 0.08, shZ, caseD + 0.12, 0.16, caseW + 0.16, matDarkOak, true, true);
        batchBox(shX + 0.015, caseH - 0.18, shZ, caseD + 0.06, 0.045, caseW + 0.08, matLightOak, false, true);

        // 4 vertical oak stiles dividing 3 wide library bays
        [-caseW / 2 + 0.045, -caseW / 6, caseW / 6, caseW / 2 - 0.045].forEach((sz, si) => {
          const isInner = si === 1 || si === 2;
          batchBox(
            shX + (isInner ? -0.02 : 0),
            caseH / 2,
            shZ + sz,
            isInner ? caseD - 0.06 : caseD,
            caseH - 0.34,
            isInner ? 0.055 : 0.08,
            matLightOak,
            !isInner,
            true
          );
        });

        // 4 generous oak shelves + brushed-brass library rails
        const shelfYs = [0.34, 0.96, 1.58, 2.2];
        shelfYs.forEach((sy) => {
          batchBox(shX, sy, shZ, caseD - 0.02, 0.046, caseW - 0.12, matLightOak, false, true);
          batchBox(shX + caseD / 2 - 0.002, sy, shZ, 0.016, 0.02, caseW - 0.16, matBrass, false, true);
        });

        // Carved Crozier brass crest medallion & library header plaque
        const crestPlaque = new THREE.Mesh(
          new THREE.BoxGeometry(0.026, 0.18, 1.24),
          new THREE.MeshStandardMaterial({
            map: T.createBrassPlaqueTexture("THE CROZIER LIBRARY", "COLLECTED EDITIONS & FIELD NOTES"),
            roughness: 0.3,
            metalness: 0.65,
          })
        );
        crestPlaque.position.set(caseD / 2 + 0.055, caseH - 0.08, 0);
        const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.032, 24), matBrass);
        medallion.rotation.z = Math.PI / 2;
        medallion.position.set(caseD / 2 + 0.04, 2.86, 0);
        shelfGroup.add(crestPlaque, medallion);

        // 3 Integrated warm brass library picture-rail sconces along the cornice (instanced!)
        [-1.35, 0, 1.35].forEach((lz) => {
          batchCyl(shX + caseD / 2 + 0.18, caseH + 0.04, shZ + lz, 0.01, 0.32, matBrass, false, false, 0, 0, Math.PI / 2);
          batchCyl(shX + caseD / 2 + 0.34, caseH + 0.01, shZ + lz, 0.03, 0.44, matBrass, false, false, Math.PI / 2, 0, 0);
          batchBox(shX + caseD / 2 + 0.34, caseH - 0.01, shZ + lz, 0.02, 0.014, 0.38, matWarmGlow, false, false);
        });

        enableShadows(shelfGroup, false, true);
        scene.add(shelfGroup);
        addContactShadow(-11.88, -5.0, 0.78, 4.45);
        addBoxCollider(-11.96, -5.0, 0.58, 4.3);

        // Bookshelf frame hit proxy recessed slightly behind book spines so individual book hit boxes always win!
        registerHitBox(shelfGroup, 0.14, caseH, caseW + 0.12, -0.18, caseH / 2, 0, {
          type: "bookshelf",
          label: "Crozier Bookshelf · Click a spine or ask helper",
        });

        const booksGroup = new THREE.Group();
        shelfGroup.add(booksGroup);

        const defaultSpinePalette = ["#143D6B", "#4A6B22", "#C96442", "#7A4B2A", "#264653", "#5B3A4A", "#355C7D"];
        const matBookClothBase = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.04 });
        const matPages = new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.92 });
        const matBookmarkRibbon = new THREE.MeshStandardMaterial({ color: 0xd9ae35, roughness: 0.35, metalness: 0.55 });
        let currentBooks = [];
        let disposableGeometries = [];
        let disposableTextures = [];
        let disposableMaterials = [];

        // Eye-level bays first across 3 wide compartments (12 bay slots!)
        const bayRanges = [
          [-1.98, -0.74],
          [-0.65, 0.65],
          [0.74, 1.98],
        ];
        const bayOrder = [];
        [1.58, 2.2, 0.96, 0.34].forEach((sy) => {
          bayRanges.forEach(([zMin, zMax]) => bayOrder.push({ shelfY: sy, zMin, zMax }));
        });

        function drawBookSpineToAtlas(ctx, ox, oy, cellW, cellH, book, isNewest) {
          ctx.save();
          ctx.translate(ox, oy);
          ctx.beginPath();
          ctx.rect(0, 0, cellW, cellH);
          ctx.clip();

          const baseColor = book.spineColor || "#143D6B";
          ctx.fillStyle = baseColor;
          ctx.fillRect(0, 0, cellW, cellH);

          const shade = ctx.createLinearGradient(0, 0, cellW, 0);
          shade.addColorStop(0.0, "rgba(0,0,0,0.34)");
          shade.addColorStop(0.18, "rgba(255,255,255,0.12)");
          shade.addColorStop(0.5, "rgba(255,255,255,0.04)");
          shade.addColorStop(0.84, "rgba(0,0,0,0.12)");
          shade.addColorStop(1.0, "rgba(0,0,0,0.38)");
          ctx.fillStyle = shade;
          ctx.fillRect(0, 0, cellW, cellH);

          const foil = isNewest ? "#F0CB69" : "#E8DEC4";
          ctx.fillStyle = foil;
          ctx.fillRect(10, 14, cellW - 20, 4);
          ctx.fillRect(10, 22, cellW - 20, 1.5);
          ctx.fillRect(10, cellH - 36, cellW - 20, 1.5);
          ctx.fillRect(10, cellH - 30, cellW - 20, 4);

          if (isNewest) {
            ctx.fillStyle = "#F0CB69";
            ctx.beginPath();
            ctx.moveTo(cellW * 0.5, 30);
            ctx.lineTo(cellW * 0.5 + 8, 38);
            ctx.lineTo(cellW * 0.5, 46);
            ctx.lineTo(cellW * 0.5 - 8, 38);
            ctx.closePath();
            ctx.fill();
          }

          const rawTitle = String(book.shortTitle || book.title || "The Crozier").trim();
          const shortTitle = rawTitle.length > 24 ? rawTitle.slice(0, 23) + "…" : rawTitle;
          ctx.save();
          ctx.translate(cellW * 0.5, cellH * 0.49);
          ctx.rotate(Math.PI / 2);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#FAF5E8";
          ctx.font = "bold 14px Georgia, serif";
          ctx.fillText(shortTitle, 0, 0);
          ctx.restore();

          const dateStr = String(book.date || book.edition || "2026").slice(0, 10);
          ctx.textAlign = "center";
          ctx.fillStyle = foil;
          ctx.font = "bold 10px monospace";
          ctx.fillText(dateStr, cellW * 0.5, cellH - 12);
          ctx.restore();
        }

        function clearBooks() {
          while (booksGroup.children.length > 0) {
            booksGroup.remove(booksGroup.children[booksGroup.children.length - 1]);
          }
          disposableGeometries.forEach((g) => g.dispose());
          disposableTextures.forEach((t) => t.dispose());
          disposableMaterials.forEach((m) => m.dispose());
          disposableGeometries = [];
          disposableTextures = [];
          disposableMaterials = [];
          unregisterInteractablesByType("book");
        }

        function syncBooks(booksArray) {
          clearBooks();
          const list = Array.isArray(booksArray) ? booksArray : [];
          currentBooks = list.slice();

          let bayIdx = 0;
          let cursorZ = bayOrder[0].zMin;
          const placed = [];

          for (let idx = 0; idx < list.length; idx++) {
            if (bayIdx >= bayOrder.length) break;
            const rawBook = list[idx];
            const book = Object.assign(
              {
                title: `The Crozier · Vol. ${idx + 1}`,
                spineColor: defaultSpinePalette[idx % defaultSpinePalette.length],
                date: "2026",
              },
              rawBook || {}
            );

            const hash = (idx * 31 + book.title.length * 17) % 100;
            const thickness = 0.046 + (hash % 18) * 0.001;
            const height = 0.29 + ((hash * 7) % 12) * 0.005;
            const depth = 0.24 + ((hash * 3) % 7) * 0.005;
            const isNewest = idx === 0 || Boolean(book.isNewest);

            if (cursorZ + thickness > bayOrder[bayIdx].zMax) {
              bayIdx += 1;
              if (bayIdx >= bayOrder.length) break;
              cursorZ = bayOrder[bayIdx].zMin;
            }

            const bay = bayOrder[bayIdx];
            const zPos = cursorZ + thickness / 2;
            cursorZ += thickness + 0.006;

            const proudX = isNewest ? 0.038 : 0.0;
            const baseX = caseD / 2 - depth / 2 - 0.026 + proudX;
            const baseY = bay.shelfY + 0.023 + height / 2;
            placed.push({ book, thickness, height, depth, isNewest, baseX, baseY, zPos });
          }

          if (placed.length > 0) {
            // Single Spine Texture Atlas (16 cols x up to 8 rows = up to 128 crisp book spines in 1 texture!)
            const cols = 16;
            const rows = Math.min(8, Math.max(4, Math.ceil(placed.length / cols)));
            const cellW = 128;
            const cellH = 256;
            const atlasW = cols * cellW;
            const atlasH = rows * cellH;
            const atlasCanvas = document.createElement("canvas");
            atlasCanvas.width = atlasW;
            atlasCanvas.height = atlasH;
            const actx = atlasCanvas.getContext("2d");

            const clothIM = new THREE.InstancedMesh(_staticBoxGeo, matBookClothBase, placed.length);
            clothIM.castShadow = false;
            clothIM.receiveShadow = true;

            const pagesIM = new THREE.InstancedMesh(_staticBoxGeo, matPages, placed.length);
            pagesIM.castShadow = false;
            pagesIM.receiveShadow = true;

            const spinePositions = new Float32Array(placed.length * 4 * 3);
            const spineNormals = new Float32Array(placed.length * 4 * 3);
            const spineUVs = new Float32Array(placed.length * 4 * 2);
            const spineIndices = [];

            const tmpColor = new THREE.Color();
            const dummy = new THREE.Object3D();
            const epsU = 0.5 / atlasW;
            const epsV = 0.5 / atlasH;

            for (let i = 0; i < placed.length; i++) {
              const p = placed[i];
              const slot = i % (cols * rows);
              const col = slot % cols;
              const row = Math.floor(slot / cols);
              if (i < cols * rows) {
                drawBookSpineToAtlas(actx, col * cellW, row * cellH, cellW, cellH, p.book, p.isNewest);
              }

              // Book cloth cover body (slightly inset on +X so spine quad sits cleanly flush)
              dummy.position.set(p.baseX - 0.001, p.baseY, p.zPos);
              dummy.rotation.set(0, 0, 0);
              dummy.scale.set(p.depth - 0.002, p.height, p.thickness);
              dummy.updateMatrix();
              clothIM.setMatrixAt(i, dummy.matrix);
              tmpColor.set(p.book.spineColor || "#143D6B");
              clothIM.setColorAt(i, tmpColor);

              // Cream page block peeking subtly at top/bottom/back edges
              dummy.position.set(p.baseX - 0.006, p.baseY, p.zPos);
              dummy.scale.set(p.depth - 0.012, p.height + 0.002, Math.max(0.01, p.thickness - 0.01));
              dummy.updateMatrix();
              pagesIM.setMatrixAt(i, dummy.matrix);

              // Merged front spine quad facing +X (normal +1, 0, 0)
              const sx = p.baseX + p.depth * 0.5 + 0.0008;
              const y0 = p.baseY - p.height * 0.5;
              const y1 = p.baseY + p.height * 0.5;
              const zL = p.zPos + p.thickness * 0.5;
              const zR = p.zPos - p.thickness * 0.5;

              const u0 = col / cols + epsU;
              const u1 = (col + 1) / cols - epsU;
              const v1 = 1 - row / rows - epsV;
              const v0 = 1 - (row + 1) / rows + epsV;

              const vBase = i * 4;
              const pOff = vBase * 3;
              const uvOff = vBase * 2;
              // v0 BL, v1 BR, v2 TR, v3 TL (CCW viewed from +X)
              spinePositions[pOff] = sx;
              spinePositions[pOff + 1] = y0;
              spinePositions[pOff + 2] = zL;
              spinePositions[pOff + 3] = sx;
              spinePositions[pOff + 4] = y0;
              spinePositions[pOff + 5] = zR;
              spinePositions[pOff + 6] = sx;
              spinePositions[pOff + 7] = y1;
              spinePositions[pOff + 8] = zR;
              spinePositions[pOff + 9] = sx;
              spinePositions[pOff + 10] = y1;
              spinePositions[pOff + 11] = zL;

              for (let k = 0; k < 4; k++) {
                spineNormals[pOff + k * 3] = 1;
                spineNormals[pOff + k * 3 + 1] = 0;
                spineNormals[pOff + k * 3 + 2] = 0;
              }
              spineUVs[uvOff] = u0;
              spineUVs[uvOff + 1] = v0;
              spineUVs[uvOff + 2] = u1;
              spineUVs[uvOff + 3] = v0;
              spineUVs[uvOff + 4] = u1;
              spineUVs[uvOff + 5] = v1;
              spineUVs[uvOff + 6] = u0;
              spineUVs[uvOff + 7] = v1;

              spineIndices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);

              if (p.isNewest) {
                const rTopGeo = new THREE.BoxGeometry(p.depth * 0.45, 0.008, 0.016);
                const rDropGeo = new THREE.BoxGeometry(0.008, 0.1, 0.016);
                disposableGeometries.push(rTopGeo, rDropGeo);
                const ribbonTop = new THREE.Mesh(rTopGeo, matBookmarkRibbon);
                ribbonTop.position.set(p.baseX + p.depth * 0.28, p.baseY + p.height / 2 + 0.004, p.zPos);
                const ribbonDrop = new THREE.Mesh(rDropGeo, matBookmarkRibbon);
                ribbonDrop.position.set(p.baseX + p.depth / 2 + 0.005, p.baseY + p.height / 2 - 0.044, p.zPos);
                booksGroup.add(ribbonTop, ribbonDrop);
              }

              // Lightweight 12-triangle invisible hit box per book spine!
              registerHitBox(booksGroup, p.depth + 0.02, p.height, p.thickness, p.baseX, p.baseY, p.zPos, {
                type: "book",
                label: `Read · ${p.book.title}`,
                book: p.book,
              });
            }

            clothIM.instanceMatrix.needsUpdate = true;
            if (clothIM.instanceColor) clothIM.instanceColor.needsUpdate = true;
            clothIM.computeBoundingSphere();

            pagesIM.instanceMatrix.needsUpdate = true;
            pagesIM.computeBoundingSphere();

            const atlasTex = new THREE.CanvasTexture(atlasCanvas);
            atlasTex.colorSpace = THREE.SRGBColorSpace;
            atlasTex.anisotropy = maxAniso;
            atlasTex.generateMipmaps = true;
            atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
            atlasTex.magFilter = THREE.LinearFilter;
            disposableTextures.push(atlasTex);

            const matSpineAtlas = new THREE.MeshStandardMaterial({
              map: atlasTex,
              roughness: 0.62,
              metalness: 0.06,
            });
            disposableMaterials.push(matSpineAtlas);

            const spineGeo = new THREE.BufferGeometry();
            spineGeo.setAttribute("position", new THREE.BufferAttribute(spinePositions, 3));
            spineGeo.setAttribute("normal", new THREE.BufferAttribute(spineNormals, 3));
            spineGeo.setAttribute("uv", new THREE.BufferAttribute(spineUVs, 2));
            spineGeo.setIndex(spineIndices);
            spineGeo.computeBoundingSphere();
            disposableGeometries.push(spineGeo);

            const spineMesh = new THREE.Mesh(spineGeo, matSpineAtlas);
            spineMesh.castShadow = false;
            spineMesh.receiveShadow = true;

            booksGroup.add(clothIM, pagesIM, spineMesh);
          }

          markShadowDirty();
          return currentBooks.length;
        }

        syncBooks([
          { id: "crozier-latest", title: "The Crozier · Latest Edition", date: "LATEST", spineColor: "#C96442", isNewest: true },
          { id: "crozier-field5", title: "Field 5 Botanical Survey", date: "2026", spineColor: "#4A6B22" },
          { id: "crozier-optionc", title: "Crozier No. 1 Option C", date: "2026", spineColor: "#143D6B" },
          { id: "crozier-cutter", title: "Cutter v2.3 Bench Notes", date: "2026", spineColor: "#7A4B2A" },
        ]);

        bookshelf = {
          syncBooks,
          getBooks() {
            return currentBooks.slice();
          },
        };
      }

      // --- SCULPTED OAK READING TABLE UNDER SKYLIGHT (-8.0, 0, -4.9) ---
      {
        const rTable = new THREE.Group();
        rTable.position.set(-8.0, 0, -4.9);

        const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.062, 1.08), matLightOak);
        top.position.y = 0.76;
        const apron = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.075, 0.9), matDarkOak);
        apron.position.y = 0.7;
        rTable.add(top, apron);

        [[-0.9, -0.4], [0.9, -0.4], [-0.9, 0.4], [0.9, 0.4]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.024, 0.73, 12), matDarkOak);
          leg.position.set(lx, 0.365, lz);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.045, 10), matBrass);
          cap.position.set(lx, 0.022, lz);
          rTable.add(leg, cap);
        });

        // Open "The Crozier" broadsheet newspaper
        const paperMat = new THREE.MeshStandardMaterial({ map: T.createBroadsheetTexture(), roughness: 0.86 });
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.016, 0.68), paperMat);
        sheet.position.set(-0.22, 0.8, 0.04);
        sheet.rotation.y = 0.08;
        const brassWeight = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.036, 16), matBrass);
        brassWeight.position.set(-0.36, 0.826, 0.18);
        rTable.add(sheet, brassWeight);

        enableShadows(rTable, true, true);
        scene.add(rTable);
        addContactShadow(-8.0, -4.9, 2.35, 1.32);
        addBoxCollider(-8.0, -4.9, 2.12, 1.12);

        registerHitBox(rTable, 2.16, 0.96, 1.14, 0, 0.48, 0, {
          type: "press",
          label: "Read · The Crozier Broadsheet & Reading Table",
        });

        // External Poly Haven props atop the Library reading table (tiny props -> castShadow: false)
        placeExternalModel("deskLamp", {
          x: -7.22,
          y: 0.791,
          z: -5.18,
          rotY: -0.6,
          targetHeight: 0.52,
          castShadow: false,
          fallbackGroup: makeFallbackDeskLamp(),
        });
        placeExternalModel("mug", {
          x: -7.45,
          y: 0.791,
          z: -4.64,
          rotY: 0.3,
          targetHeight: 0.17,
          castShadow: false,
          fallbackGroup: makeFallbackMug(),
        });
        placeExternalModel("books", {
          x: -8.72,
          y: 0.791,
          z: -5.06,
          rotY: 0.24,
          targetHeight: 0.24,
          maxSpan: 0.36,
          castShadow: false,
          fallbackGroup: makeFallbackBookStack(),
        });

        // Oak & leather architectural reading armchair angled at (-6.8, 0, -3.1) + antique ceramic vessel on table
        placeExternalModel("modernArmchair", {
          x: -6.8,
          y: 0,
          z: -3.1,
          rotY: -2.45,
          targetHeight: 0.92,
          maxSpan: 0.98,
          fallbackGroup: makeFallbackArmchair(),
        });
        placeExternalModel("antiqueVase", {
          x: -7.95,
          y: 0.791,
          z: -5.24,
          rotY: 0.5,
          targetHeight: 0.32,
          castShadow: false,
        });
        addContactShadow(-6.8, -3.1, 1.05, 1.05);
        addBoxCollider(-6.8, -3.1, 0.92, 0.92);
        registerSeat({
          id: "library-armchair",
          label: "Sit · Library Reading Armchair",
          room: "Crozier Library",
          seatPos: [-6.86, 0.5, -3.18],
          seatY: 0.5,
          floorY: 0,
          bodyYaw: 0.6916,
          faceYaw: 0.6916,
          facePitch: -0.05,
          exitPos: [-7.68, -3.85],
          hitbox: { x: -6.8, y: 0.46, z: -3.1, w: 0.86, h: 0.76, d: 0.88, rotY: -2.45 },
        });

        // Lush Poly Haven woodland fern nestled in a handmade terracotta planter pot beside the North library window!
        {
          const libPot = new THREE.Group();
          libPot.position.set(-10.6, 0, -8.3);
          const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.032, 20), matTerracotta);
          saucer.position.y = 0.016;
          const pot = new THREE.Mesh(terracottaPotGeo, matTerracotta);
          pot.position.y = 0.02;
          pot.scale.setScalar(1.18);
          const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 16), matSoil);
          soil.position.y = 0.5;
          libPot.add(saucer, pot, soil);
          enableShadows(libPot, true, true);
          scene.add(libPot);

          placeExternalModel("fern", {
            x: -10.6,
            y: 0.49,
            z: -8.3,
            rotY: 0.5,
            targetHeight: 0.56,
            maxSpan: 0.95,
            fallbackGroup: makeFallbackPottedFern(0.82, 1.2, false),
          });
          addContactShadow(-10.6, -8.3, 0.75, 0.75);
          addBoxCollider(-10.6, -8.3, 0.64, 0.64);
        }
      }
    }

    // =========================================================================
    // 7. ROOM 4 — WALNUT SCREENING SNUG & LISTENING LOUNGE (x: -12.2..-4.2, z: -0.6..+9.5)
    // =========================================================================
    let tvState;
    {
      // Honey oak floor + plush woven wool lounge rug centered at (-8.4, 0.012, +4.4)
      const snugFloor = new THREE.Mesh(makeMetricPlaneGeo(8.3, 10.4, 2.1, 2.1), matOakFloor);
      snugFloor.rotation.x = -Math.PI / 2;
      snugFloor.position.set(-8.2, 0, 4.45);
      snugFloor.receiveShadow = true;
      scene.add(snugFloor);

      const snugRug = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 4.4), matWoolRug);
      snugRug.rotation.x = -Math.PI / 2;
      snugRug.position.set(-8.4, 0.012, 4.4);
      snugRug.receiveShadow = true;
      scene.add(snugRug);

      // Moody 3.45m charred-oak slatted acoustic ceiling + weathered zinc exterior roof cap + cove glow strips!
      addWall(-8.2, 3.52, 4.45, 8.5, 0.14, 10.5, matAcousticFelt, true, true);
      batchBox(-8.5, 3.64, 4.6, 8.72, 0.08, 10.55, matZinc, true, true);
      for (let sx = -11.95; sx <= -4.45; sx += 0.24) {
        addWall(sx, 3.42, 4.45, 0.085, 0.06, 9.8, matCharredOak, false, true);
      }
      const matCoveGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.48, 1.06, 0.54) });
      addWall(-11.9, 3.38, 4.45, 0.04, 0.03, 9.4, matCoveGlow, false, false);
      addWall(-4.52, 3.38, 4.45, 0.04, 0.03, 9.4, matCoveGlow, false, false);

      // West Perimeter Wall (x = -12.50, z: -0.60..+9.80): exterior Cotswold stone core + velvety smoked limewash lining
      addWall(-12.5, 1.84, 4.6, 0.56, 3.68, 10.4, matStone, true, true);
      addWall(-12.205, 1.82, 4.45, 0.03, 3.64, 10.1, matSnugPlaster, false, true);

      // Unified smoked Cotswold limewash linings on the Snug interior side of North (Library) & East (Gallery) dividing walls!
      // North wall Snug face (z = -0.330, front face at -0.318), split cleanly around Library doorway (x: -9.60..-6.60)
      addWall(-10.895, 1.75, -0.330, 2.59, 3.50, 0.024, matSnugPlaster, false, true); // NW pier
      addWall(-5.545, 1.75, -0.330, 2.11, 3.50, 0.024, matSnugPlaster, false, true); // NE pier
      addWall(-8.10, 3.275, -0.330, 3.00, 0.45, 0.024, matSnugPlaster, false, true); // Header above Library doorway
      // East wall Snug face (x = -4.504, front face at -4.516), split cleanly around Gallery portal (z: +2.20..+5.20)
      addWall(-4.504, 1.75, 0.935, 0.024, 3.50, 2.53, matSnugPlaster, false, true); // NE East pier
      addWall(-4.504, 1.75, 7.205, 0.024, 3.50, 4.01, matSnugPlaster, false, true); // SE East pier
      addWall(-4.504, 3.275, 3.70, 0.024, 0.45, 3.00, matSnugPlaster, false, true); // Header above Gallery portal

      // Crisp 15cm dark oiled-walnut architectural skirting boards around ALL 4 Snug walls (zero extra draw calls!)
      batchBox(-4.530, 0.075, 7.205, 0.032, 0.15, 4.01, matSnugWalnut, false, true); // East wall South segment (z: 5.20..9.21)
      batchBox(-4.530, 0.075, 0.935, 0.032, 0.15, 2.53, matSnugWalnut, false, true); // East wall North segment (z: -0.33..2.20)
      batchBox(-10.895, 0.075, -0.304, 2.59, 0.15, 0.032, matSnugWalnut, false, true); // North wall NW segment
      batchBox(-5.545, 0.075, -0.304, 2.11, 0.15, 0.032, matSnugWalnut, false, true); // North wall NE segment
      batchBox(-8.34, 0.075, 9.158, 7.72, 0.15, 0.032, matSnugWalnut, false, true); // Continuous South wall skirting beneath window
      batchBox(-12.172, 0.075, 8.48, 0.032, 0.15, 1.48, matSnugWalnut, false, true); // West wall SW stub
      batchBox(-12.172, 0.075, 0.38, 0.032, 0.15, 1.46, matSnugWalnut, false, true); // West wall NW stub

      // Crisp oiled dark-walnut architrave casings on the Snug face of BOTH portals (matching House & Garden plates!)
      // Library doorway architrave (Snug side, z = -0.304)
      batchBox(-9.61, 1.525, -0.304, 0.13, 3.05, 0.048, matSnugWalnut, false, true);
      batchBox(-6.59, 1.525, -0.304, 0.13, 3.05, 0.048, matSnugWalnut, false, true);
      batchBox(-8.10, 3.105, -0.298, 3.34, 0.19, 0.056, matSnugWalnut, false, true);
      // Gallery portal architrave (Snug side, x = -4.536)
      batchBox(-4.536, 1.525, 2.19, 0.048, 3.05, 0.15, matSnugWalnut, false, true);
      batchBox(-4.536, 1.525, 5.21, 0.048, 3.05, 0.15, matSnugWalnut, false, true);
      batchBox(-4.544, 3.175, 3.70, 0.064, 0.33, 3.62, matSnugWalnut, false, true);

      // South Cotswold Stone Wall (z = +9.5, x: -12.22..-4.15) with tall corner blackened-steel Crittall garden window!
      buildCasementWall({
        axis: "x",
        fixedCoord: 9.5,
        start: -12.22,
        end: -4.15,
        height: 3.68,
        thickness: 0.6,
        windows: [{ center: -9.6, width: 3.5, sillY: 0.38, headY: 3.02, cols: 3, rows: 3 }],
        matExterior: matStone,
        matInterior: matSnugPlaster,
        interiorWalnutSill: true,
      });

      // --- WEST CINEMA FEATURE WALL (x = -12.0): Vertical Walnut Slats + Hero Walnut-Framed 2.70m x 1.52m Barn TV! ---
      {
        // Floor-to-ceiling vertical walnut acoustic slat wall behind the TV (z: +1.1..+7.7, instanced, no castShadow!)
        addWall(-12.16, 1.72, 4.4, 0.04, 3.4, 6.6, matAcousticFelt, false, true);
        for (let sz = 1.15; sz <= 7.65; sz += 0.145) {
          addWall(-12.11, 1.72, sz, 0.045, 3.36, 0.068, matWalnut, false, true);
        }
        // Subtle vertical warm LED cove wash flanking the acoustic slat wall (instanced!)
        [1.1, 7.7].forEach((cz) => {
          batchBox(-12.12, 1.72, cz, 0.026, 3.22, 0.028, matCoveGlow, false, false);
        });

        // Cantilevered Cotswold limestone & walnut media hearth below the TV at (-11.45, 0, +4.4)
        const hearth = new THREE.Group();
        hearth.position.set(-11.68, 0, 4.4);
        const hStone = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.14, 3.35), matStoneDressed);
        hStone.position.y = 0.07;
        const hBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 3.12), matWalnut);
        hBody.position.set(-0.04, 0.31, 0);
        const hTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.045, 3.24), matWalnut);
        hTop.position.set(-0.02, 0.5, 0);
        hearth.add(hStone, hBody, hTop);
        enableShadows(hearth, true, true);
        scene.add(hearth);
        addBoxCollider(-11.68, 4.4, 0.82, 3.36);

        // Hero Walnut-Framed Barn TV centered at (-11.72, 1.98, +4.4) facing +X East!
        const tvGroup = new THREE.Group();
        tvGroup.position.set(-11.72, 0, 4.4);
        tvGroup.rotation.y = Math.PI / 2; // local +Z faces +X East into the Snug!

        const screenW = 2.7;
        const screenH = 1.52;
        const screenCenterY = 1.98;
        const bezelPad = 0.046;
        const frameBar = 0.072;
        const outerW = screenW + bezelPad * 2 + frameBar * 2;
        const outerH = screenH + bezelPad * 2 + frameBar * 2;

        const tvBack = new THREE.Mesh(new THREE.BoxGeometry(outerW - 0.04, outerH - 0.04, 0.075), matIron);
        tvBack.position.set(0, screenCenterY, -0.042);
        tvGroup.add(tvBack);

        // Mitred oiled-walnut picture-frame surround
        const fTop = new THREE.Mesh(new THREE.BoxGeometry(outerW, frameBar, 0.11), matWalnut);
        fTop.position.set(0, screenCenterY + outerH / 2 - frameBar / 2, 0.008);
        const fBot = fTop.clone();
        fBot.position.y = screenCenterY - outerH / 2 + frameBar / 2;
        const fLeft = new THREE.Mesh(new THREE.BoxGeometry(frameBar, outerH - frameBar * 2, 0.11), matWalnut);
        fLeft.position.set(-outerW / 2 + frameBar / 2, screenCenterY, 0.008);
        const fRight = fLeft.clone();
        fRight.position.x = outerW / 2 - frameBar / 2;
        tvGroup.add(fTop, fBot, fLeft, fRight);

        const bezel = new THREE.Mesh(
          new THREE.BoxGeometry(screenW + bezelPad * 2, screenH + bezelPad * 2, 0.024),
          new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.78, metalness: 0.2 })
        );
        bezel.position.set(0, screenCenterY, 0.012);
        tvGroup.add(bezel);

        const statusPipMat = new THREE.MeshBasicMaterial({ color: 0xd9ae35 });
        const statusPip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 10), statusPipMat);
        statusPip.position.set(outerW / 2 - 0.14, screenCenterY - outerH / 2 + 0.036, 0.066);
        tvGroup.add(statusPip);

        // Hidden DOM <video> + THREE.VideoTexture
        const videoEl = document.createElement("video");
        videoEl.crossOrigin = "anonymous";
        videoEl.loop = true;
        videoEl.playsInline = true;
        videoEl.muted = true;
        videoEl.preload = "auto";
        videoEl.style.display = "none";
        document.body.appendChild(videoEl);

        const videoTex = new THREE.VideoTexture(videoEl);
        videoTex.colorSpace = THREE.SRGBColorSpace;
        videoTex.minFilter = THREE.LinearFilter;
        videoTex.magFilter = THREE.LinearFilter;
        videoTex.generateMipmaps = false;

        const standbyTex = createTVStandbyTexture();
        let dynamicStandbyTex = null;

        const screenMat = new THREE.MeshBasicMaterial({
          map: standbyTex,
          toneMapped: false,
        });
        // Matte-black recessed backing panel behind the active screen for crisp letterboxing/pillarboxing
        const screenBack = new THREE.Mesh(
          new THREE.PlaneGeometry(screenW, screenH),
          new THREE.MeshBasicMaterial({ color: 0x090d12 })
        );
        screenBack.position.set(0, screenCenterY, 0.025);
        screenBack.castShadow = false;
        tvGroup.add(screenBack);

        const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMat);
        screenMesh.position.set(0, screenCenterY, 0.029);
        tvGroup.add(screenMesh);

        // Dynamic engraved brass title plaque resting on the walnut hearth below the TV
        const tvPlaqueMat = new THREE.MeshStandardMaterial({
          map: T.createBrassPlaqueTexture("BARN TV · STANDBY", "WALNUT SCREENING SNUG"),
          roughness: 0.3,
          metalness: 0.65,
        });
        const tvPlaque = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.22, 0.026), tvPlaqueMat);
        tvPlaque.position.set(0, 0.64, 0.24);
        tvPlaque.rotation.x = -0.24;
        tvGroup.add(tvPlaque);

        enableShadows(tvGroup, true, true);
        screenBack.castShadow = false;
        screenMesh.castShadow = false;
        statusPip.castShadow = false;
        scene.add(tvGroup);

        const tvInteractMeta = {
          type: "tv",
          label: "Barn TV · Click to Watch / Unmute",
        };
        // 12-triangle invisible hit proxy covering the entire walnut bezel for generous aim/click!
        registerHitBox(tvGroup, outerW, outerH, 0.22, 0, screenCenterY, 0.01, tvInteractMeta);

        const state = {
          src: null,
          title: "Barn TV · Standby",
          caption: "Walnut Screening Snug",
          playing: false,
          muted: true,
        };

        const tvAspect = screenW / screenH;
        function syncTvAspect() {
          if (!state.src || screenMat.map !== videoTex) {
            screenMesh.scale.set(1, 1, 1);
            return;
          }
          const vw = videoEl.videoWidth || 0;
          const vh = videoEl.videoHeight || 0;
          if (vw > 0 && vh > 0) {
            const vidAspect = vw / vh;
            if (vidAspect < tvAspect) {
              screenMesh.scale.set(vidAspect / tvAspect, 1, 1);
            } else {
              screenMesh.scale.set(1, tvAspect / vidAspect, 1);
            }
          } else {
            screenMesh.scale.set(1, 1, 1);
          }
        }

        function refreshTVPlaque(titleText, captionText) {
          const nextTex = T.createBrassPlaqueTexture(
            String(titleText || "BARN TV · STANDBY").toUpperCase().slice(0, 30),
            String(captionText || "WALNUT SCREENING SNUG").toUpperCase().slice(0, 36)
          );
          if (tvPlaqueMat.map) tvPlaqueMat.map.dispose();
          tvPlaqueMat.map = nextTex;
          tvPlaqueMat.needsUpdate = true;
        }

        function refreshPip() {
          if (!state.src) statusPipMat.color.setHex(0xd9ae35);
          else if (state.playing && !state.muted) statusPipMat.color.setHex(0x5ca132);
          else if (state.playing) statusPipMat.color.setHex(0xe89a3c);
          else statusPipMat.color.setHex(0xc96442);
        }

        function showCanvasCard(headline, subline, hint) {
          if (dynamicStandbyTex) {
            dynamicStandbyTex.dispose();
            dynamicStandbyTex = null;
          }
          dynamicStandbyTex = createTVStandbyTexture(headline, subline, hint);
          screenMat.map = dynamicStandbyTex;
          screenMat.needsUpdate = true;
          screenMesh.scale.set(1, 1, 1);
        }

        videoEl.addEventListener("loadedmetadata", syncTvAspect);

        videoEl.addEventListener("loadeddata", () => {
          if (state.src) {
            screenMat.map = videoTex;
            screenMat.needsUpdate = true;
            videoTex.needsUpdate = true;
            syncTvAspect();
          }
        });

        videoEl.addEventListener("error", () => {
          if (state.src) {
            showCanvasCard(state.title || "BARN TV", "VIDEO STREAM UNAVAILABLE", "Check source path or pick another reel");
            state.playing = false;
            refreshPip();
          }
        });

        tvState = {
          videoEl,
          videoTex,
          screenMesh,
          screenBack,
          syncTvAspect,
          setVideo(src, title = "Crozier Field Reel", caption = "Barn TV Playback", playing = true, muted = true) {
            if (!src) {
              state.src = null;
              state.title = "Barn TV · Standby";
              state.caption = "Walnut Screening Snug";
              state.playing = false;
              state.muted = true;
              videoEl.pause();
              videoEl.removeAttribute("src");
              screenMat.map = standbyTex;
              screenMat.needsUpdate = true;
              syncTvAspect();
              refreshTVPlaque("BARN TV · STANDBY", "WALNUT SCREENING SNUG");
              tvInteractMeta.label = "Barn TV · Click to Watch / Unmute";
              refreshPip();
              return this.getState();
            }

            const sameSrc = state.src === src;
            state.src = String(src);
            state.title = String(title || "Crozier Field Reel");
            state.caption = String(caption || "Barn TV Playback");
            state.muted = Boolean(muted);
            state.playing = Boolean(playing);

            videoEl.muted = state.muted;
            refreshTVPlaque(state.title, state.caption);
            tvInteractMeta.label = `Barn TV · ${state.title.slice(0, 32)}`;

            if (!sameSrc) {
              showCanvasCard(state.title.toUpperCase(), state.caption.toUpperCase(), "Tuning studio reel…");
              videoEl.src = state.src;
              videoEl.load();
            } else {
              if (videoEl.readyState >= 2) {
                screenMat.map = videoTex;
                screenMat.needsUpdate = true;
              }
              if (videoEl.readyState >= 1) {
                syncTvAspect();
              }
            }

            if (state.playing) {
              const p = videoEl.play();
              if (p && typeof p.catch === "function") {
                p.catch(() => {
                  videoEl.muted = true;
                  state.muted = true;
                  videoEl.play().catch(() => {});
                  refreshPip();
                });
              }
            } else {
              videoEl.pause();
            }
            refreshPip();
            return this.getState();
          },
          togglePlay() {
            if (!state.src) {
              return { playing: false, muted: state.muted, title: state.title, src: state.src };
            }
            if (videoEl.paused) {
              state.playing = true;
              const p = videoEl.play();
              if (p && typeof p.catch === "function") p.catch(() => {});
            } else {
              videoEl.pause();
              state.playing = false;
            }
            refreshPip();
            return { playing: state.playing, muted: state.muted, title: state.title, src: state.src };
          },
          toggleMute() {
            state.muted = !state.muted;
            videoEl.muted = state.muted;
            refreshPip();
            return { playing: state.playing, muted: state.muted, title: state.title, src: state.src };
          },
          getState() {
            return {
              src: state.src,
              title: state.title,
              caption: state.caption,
              playing: state.playing,
              muted: state.muted,
            };
          },
        };
      }

      // --- LOUNGE FURNISHINGS (Poly Haven external CC0 models + crafted fallbacks!) ---
      // Vintage Tufted Leather & Carved Timber Sofa at (-7.4, 0, +4.4) facing West (-X) toward the Barn TV
      placeExternalModel("sofaVintage", {
        x: -7.4,
        y: 0,
        z: 4.4,
        rotY: -Math.PI / 2,
        targetHeight: 0.94,
        maxSpan: 2.28,
        fallbackGroup: makeFallbackSofa(),
        onMaterial: (m) => {
          if (m.roughness !== undefined) m.roughness = Math.min(0.92, Math.max(0.68, m.roughness));
          if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.28;
        },
      });
      addContactShadow(-7.4, 4.4, 1.24, 2.42, 0.014);
      addBoxCollider(-7.4, 4.4, 0.94, 2.22);
      // 3 Interactive sit spots on the Screening Snug Velvet Cinema Sofa facing the Barn TV
      registerSeat({
        id: "snug-sofa-center",
        label: "Sit · Velvet Cinema Sofa (Centre)",
        room: "Screening Snug",
        seatPos: [-7.54, 0.47, 4.4],
        seatY: 0.47,
        floorY: 0.012,
        bodyYaw: Math.PI / 2,
        faceYaw: Math.PI / 2,
        facePitch: 0.02,
        exitPos: [-8.32, 4.4],
        hitbox: { x: -7.44, y: 0.45, z: 4.4, w: 0.9, h: 0.72, d: 0.74 },
      });
      registerSeat({
        id: "snug-sofa-left",
        label: "Sit · Velvet Cinema Sofa (Left)",
        room: "Screening Snug",
        seatPos: [-7.54, 0.47, 5.04],
        seatY: 0.47,
        floorY: 0.012,
        bodyYaw: Math.PI / 2,
        faceYaw: Math.PI / 2 - 0.14,
        facePitch: 0.02,
        exitPos: [-8.32, 5.18],
        hitbox: { x: -7.44, y: 0.45, z: 5.08, w: 0.9, h: 0.72, d: 0.62 },
      });
      registerSeat({
        id: "snug-sofa-right",
        label: "Sit · Velvet Cinema Sofa (Right)",
        room: "Screening Snug",
        seatPos: [-7.54, 0.47, 3.76],
        seatY: 0.47,
        floorY: 0.012,
        bodyYaw: Math.PI / 2,
        faceYaw: Math.PI / 2 + 0.14,
        facePitch: 0.02,
        exitPos: [-8.32, 3.62],
        hitbox: { x: -7.44, y: 0.45, z: 3.72, w: 0.9, h: 0.72, d: 0.62 },
      });

      // Mid-century Walnut & Leather Lounge Armchair angled at (-8.2, 0, +7.0) facing North-West toward the Barn TV
      placeExternalModel("armchair", {
        x: -8.2,
        y: 0,
        z: 7.0,
        rotY: -2.35,
        targetHeight: 0.92,
        maxSpan: 1.02,
        fallbackGroup: makeFallbackArmchair(),
        onMaterial: (m) => {
          if (m.roughness !== undefined) m.roughness = Math.min(0.92, Math.max(0.62, m.roughness));
          if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.32;
        },
      });
      addContactShadow(-8.2, 7.0, 1.05, 1.05, 0.014);
      addBoxCollider(-8.2, 7.0, 0.92, 0.92);
      registerSeat({
        id: "snug-armchair",
        label: "Sit · Walnut Lounge Armchair",
        room: "Screening Snug",
        seatPos: [-8.29, 0.41, 6.92],
        seatY: 0.41,
        floorY: 0.012,
        bodyYaw: 0.7916,
        faceYaw: 0.7916,
        facePitch: 0.02,
        exitPos: [-9.07, 6.14],
        hitbox: { x: -8.2, y: 0.44, z: 7.0, w: 0.88, h: 0.74, d: 0.92, rotY: -2.35 },
      });

      // Hammered Antique Brass & Glazed Ceramic Vessels on the Snug walnut media hearth flanking the Barn TV plaque
      placeExternalModel("brassVase", {
        x: -11.58,
        y: 0.522,
        z: 3.16,
        rotY: 0.4,
        targetHeight: 0.28,
        castShadow: false,
      });
      placeExternalModel("ceramicVase", {
        x: -11.58,
        y: 0.522,
        z: 5.64,
        rotY: -0.3,
        targetHeight: 0.34,
        castShadow: false,
      });

      // Round Coffee Table at (-9.2, 0.015, +4.4) raised cleanly atop wool rug (y=0.012) with stoneware mug & stacked books
      placeExternalModel("coffeeTable", {
        x: -9.2,
        y: 0.015,
        z: 4.4,
        rotY: 0.2,
        targetHeight: 0.44,
        maxSpan: 0.94,
        fallbackGroup: makeFallbackCoffeeTable(),
      });
      addContactShadow(-9.2, 4.4, 1.05, 1.05, 0.014);
      addBoxCollider(-9.2, 4.4, 0.86, 0.86);

      placeExternalModel("mug", {
        x: -9.08,
        y: 0.455,
        z: 4.22,
        rotY: 0.6,
        targetHeight: 0.16,
        castShadow: false,
        fallbackGroup: makeFallbackMug(),
      });
      placeExternalModel("books", {
        x: -9.32,
        y: 0.455,
        z: 4.56,
        rotY: -0.35,
        targetHeight: 0.22,
        maxSpan: 0.34,
        castShadow: false,
        fallbackGroup: makeFallbackBookStack(),
      });
    }

    // =========================================================================
    // 8. ROOM 5 — GLASS CONSERVATORY & BOTANICAL LOGGIA (x: +4.2..+11.4, z: +3.6..+9.5)
    // =========================================================================
    {
      // Seamless Honed Cotswold Limestone Flagstones continuing outdoors onto the patio (x: +4.2..+14.5, z: +3.6..+11.5)!
      const consFloor = new THREE.Mesh(makeMetricPlaneGeo(7.5, 6.2, 2.35, 2.35), matPatioFlagstone);
      consFloor.rotation.x = -Math.PI / 2;
      consFloor.position.set(7.85, 0.001, 6.55);
      consFloor.receiveShadow = true;
      scene.add(consFloor);

      // Exterior Cotswold limestone garden terrace patio continuing seamlessly outdoors!
      const extPatioE = new THREE.Mesh(makeMetricPlaneGeo(3.2, 8.0, 2.35, 2.35), matPatioFlagstone);
      extPatioE.rotation.x = -Math.PI / 2;
      extPatioE.position.set(13.0, -0.008, 7.5);
      extPatioE.receiveShadow = true;
      scene.add(extPatioE);

      const extPatioS = new THREE.Mesh(makeMetricPlaneGeo(7.4, 2.1, 2.35, 2.35), matPatioFlagstone);
      extPatioS.rotation.x = -Math.PI / 2;
      extPatioS.position.set(7.85, -0.008, 10.55);
      extPatioS.receiveShadow = true;
      scene.add(extPatioS);

      // Low Cotswold limestone terrace coping along exterior patio perimeter
      // Split cleanly to leave wide open garden step openings on South (x: 7.8..10.7) and East (z: 6.2..8.8)!
      addWall(14.55, 0.14, 4.88, 0.34, 0.34, 2.64, matStoneDressed, true, true); // East coping North leg (z: 3.56..6.20)
      addWall(14.55, 0.14, 10.22, 0.34, 0.34, 2.84, matStoneDressed, true, true); // East coping South leg (z: 8.80..11.64)
      addWall(6.0, 0.14, 11.55, 3.6, 0.34, 0.34, matStoneDressed, true, true); // South coping West leg (x: 4.20..7.80)
      addWall(12.66, 0.14, 11.55, 3.92, 0.34, 0.34, matStoneDressed, true, true); // South coping East leg (x: 10.70..14.62)

      // Low Cotswold stone pier caps flanking both garden step openings + wide honed garden steps down to lawn!
      [
        [7.78, 11.55],
        [10.72, 11.55],
        [14.55, 6.18],
        [14.55, 8.82],
      ].forEach(([px, pz]) => {
        batchBox(px, 0.24, pz, 0.44, 0.48, 0.44, matStoneDressed, true, true);
        batchBox(px, 0.5, pz, 0.5, 0.06, 0.5, matStoneDressed, true, true);
      });
      // South & East honed limestone garden steps bridging terrace (-0.01) down to garden gravel (-0.14)
      batchBox(9.25, -0.075, 11.72, 2.65, 0.13, 0.68, matStoneDressed, false, true);
      batchBox(14.72, -0.075, 7.5, 0.68, 0.13, 2.38, matStoneDressed, false, true);

      // Full floor-to-ceiling Blackened-Steel Crittall Structural Glazing on East (x=+11.4) & South (z=+9.5)! (instanced!)
      function buildGlassWall(axis, fixedCoord, start, end, h = 3.7, bays = 5) {
        const len = end - start;
        const mid = (start + end) / 2;
        const isX = axis === "x";

        const addGBox = (bx, by, bw, bh, bd, mat, cast = false) => {
          if (isX) {
            batchBox(mid + bx, by, fixedCoord, bw, bh, bd, mat, cast, true);
          } else {
            batchBox(fixedCoord, by, mid - bx, bd, bh, bw, mat, cast, true);
          }
        };

        // Low honed limestone kerb + top steel fascia beam + horizontal transom at y = 2.65m
        addGBox(0, 0.09, len, 0.18, 0.24, matStoneDressed, true);
        addGBox(0, h - 0.08, len + 0.12, 0.16, 0.18, matIron, true);
        addGBox(0, 2.65, len, 0.048, 0.075, matIron, false);

        for (let i = 0; i <= bays; i++) {
          const bx = -len / 2 + (i / bays) * len;
          const isCorner = i === 0 || i === bays;
          addGBox(bx, 0.18 + (h - 0.18) / 2, isCorner ? 0.1 : 0.044, h - 0.18, isCorner ? 0.1 : 0.075, matIron, isCorner);
        }

        const pane = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.08, h - 0.34), matClearGlass);
        if (isX) {
          pane.position.set(mid, 0.18 + (h - 0.34) / 2, fixedCoord);
        } else {
          pane.position.set(fixedCoord, 0.18 + (h - 0.34) / 2, mid);
          pane.rotation.y = Math.PI / 2;
        }
        pane.castShadow = false;
        pane.receiveShadow = false;
        scene.add(pane);
      }

      // East Conservatory Glass Wall (x = +11.4, z: +3.6..+9.5)
      buildGlassWall("z", 11.4, 3.6, 9.5, 3.7, 4);
      // South Conservatory Glass Wall split cleanly around WIDE-OPEN Double Crittall French Doors (x: +7.9..+10.6)!
      buildGlassWall("x", 9.5, 4.2, 7.9, 3.7, 3);
      buildGlassWall("x", 9.5, 10.6, 11.4, 3.7, 1);

      // WIDE-OPEN Double Crittall Garden French Doors (z = +9.5, x in [+7.9, +10.6], 2.70m clear walk-out!)
      {
        const doorMidX = 9.25;
        const doorW = 2.7;
        const doorH = 2.65;
        // Flush honed limestone & brushed-brass walk-out threshold
        batchBox(doorMidX, 0.008, 9.5, doorW, 0.018, 0.24, matStoneDressed, false, true);
        batchBox(doorMidX, 0.014, 9.5, doorW - 0.08, 0.01, 0.06, matBrass, false, false);
        // Steel transom lintel + top fascia + glazed transom fanlight above the open French doors (y: 2.65..3.70)
        batchBox(doorMidX, doorH, 9.5, doorW + 0.08, 0.075, 0.1, matIron, true, true);
        batchBox(doorMidX, 3.62, 9.5, doorW + 0.12, 0.16, 0.18, matIron, true, true);
        batchBox(doorMidX, 3.14, 9.5, 0.044, 0.94, 0.075, matIron, false, false);
        const transomPane = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.08, 0.9), matClearGlass);
        transomPane.position.set(doorMidX, 3.14, 9.5);
        scene.add(transomPane);

        // Two Crittall glazed French door leaves swung permanently wide open outwards (~112 deg) onto the sunny patio!
        const leafW = 1.28;
        const leafH = 2.58;
        [
          { hingeX: 7.94, side: 1, swingY: -Math.PI * 0.62 },
          { hingeX: 10.56, side: -1, swingY: Math.PI * 0.62 },
        ].forEach(({ hingeX, side, swingY }) => {
          const pivot = new THREE.Group();
          pivot.position.set(hingeX, 0.02, 9.54);
          pivot.rotation.y = swingY;
          const ox = side * (leafW / 2);
          const frameTop = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.055, 0.05), matIron);
          frameTop.position.set(ox, leafH - 0.028, 0);
          const frameBot = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.16, 0.05), matIron);
          frameBot.position.set(ox, 0.08, 0);
          const stileIn = new THREE.Mesh(new THREE.BoxGeometry(0.055, leafH, 0.05), matIron);
          stileIn.position.set(side * 0.028, leafH / 2, 0);
          const stileOut = new THREE.Mesh(new THREE.BoxGeometry(0.055, leafH, 0.05), matIron);
          stileOut.position.set(side * (leafW - 0.028), leafH / 2, 0);
          const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.028, leafH - 0.22, 0.042), matIron);
          mullionV.position.set(ox, leafH / 2 + 0.05, 0);
          const glass = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 0.1, leafH - 0.22), matClearGlass);
          glass.position.set(ox, leafH / 2 + 0.05, 0);
          const handle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.16, 0.095), matBrass);
          handle.position.set(side * (leafW - 0.08), 1.06, 0);
          pivot.add(frameTop, frameBot, stileIn, stileOut, mullionV, glass, handle);
          [0.74, 1.38, 2.02].forEach((my) => {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.1, 0.026, 0.042), matIron);
            bar.position.set(ox, my, 0);
            pivot.add(bar);
          });
          scene.add(pivot);
        });
        // Compact colliders for the open French door leaves protruding onto the South patio
        addBoxCollider(7.7, 10.14, 0.52, 1.18);
        addBoxCollider(10.8, 10.14, 0.52, 1.18);
      }

      // Crisp Blackened-Steel Roof Perimeter Deck (y = 3.70m) + Pitched Structural-Glass Roof Lantern (ridge y = 4.65m)!
      {
        const ry = 3.72;
        // 4 flat roof perimeter strips around lantern opening (x: 5.2..10.4, z: 4.6..8.5)
        addWall(7.8, ry, 4.1, 7.4, 0.14, 1.0, matIron, true, true); // North rim
        addWall(7.8, ry, 9.0, 7.4, 0.14, 1.0, matIron, true, true); // South rim
        addWall(4.7, ry, 6.55, 1.0, 0.14, 3.9, matIron, true, true); // West rim
        addWall(10.9, ry, 6.55, 1.0, 0.14, 3.9, matIron, true, true); // East rim

        // Pitched glazed roof lantern rising from y = 3.76 to ridge y = 4.65 (running E-W along z = 6.55!)
        const lanW = 5.2;
        const lanHalfD = 1.95;
        const lanRise = 0.88;
        const lanSlope = Math.hypot(lanHalfD, lanRise);
        const lanAng = Math.atan2(lanRise, lanHalfD);
        const lanGroup = new THREE.Group();
        lanGroup.position.set(7.8, 3.76, 6.55);

        // Ridge steel beam & pitched glazing rafters (instanced!)
        batchBox(7.8, 3.76 + lanRise, 6.55, lanW, 0.075, 0.06, matIron, true, false);

        // Glazed pitched slopes & blackened-steel glazing rafters
        const lanSlopeGeo = new THREE.PlaneGeometry(lanW, lanSlope);
        [-1, 1].forEach((side) => {
          const glassSlope = new THREE.Mesh(lanSlopeGeo, matClearGlass);
          glassSlope.position.set(0, lanRise / 2, side * (lanHalfD / 2));
          glassSlope.rotation.x = side * (Math.PI / 2 - lanAng);
          lanGroup.add(glassSlope);

          for (let r = 0; r <= 4; r++) {
            const rx = -lanW / 2 + (r / 4) * lanW;
            batchBox(7.8 + rx, 3.76 + lanRise / 2, 6.55 + side * (lanHalfD / 2), 0.04, 0.055, lanSlope, matIron, false, false, side * lanAng, 0, 0);
          }
        });

        // Glazed triangular gable ends on East & West of lantern
        const gTri = new THREE.Shape();
        gTri.moveTo(-lanHalfD, 0);
        gTri.lineTo(lanHalfD, 0);
        gTri.lineTo(0, lanRise);
        gTri.closePath();
        const gTriGeo = new THREE.ShapeGeometry(gTri);
        [-lanW / 2, lanW / 2].forEach((gx) => {
          const endPane = new THREE.Mesh(gTriGeo, matClearGlass);
          endPane.rotation.y = Math.PI / 2;
          endPane.position.set(gx, 0, 0);
          lanGroup.add(endPane);
        });
        scene.add(lanGroup);

        // Golden volumetric Conservatory lantern shafts streaming diagonally onto the flagstones & botanical plinths!
        const consShaftGroup = new THREE.Group();
        consShaftGroup.position.set(8.2, 2.25, 6.6);
        consShaftGroup.rotation.x = 0.24;
        consShaftGroup.rotation.z = 0.28;
        const consShaftGeo = new THREE.PlaneGeometry(3.4, 4.4);
        const consShaftA = new THREE.Mesh(consShaftGeo, matConservatoryShaft);
        const consShaftB = new THREE.Mesh(consShaftGeo, matConservatoryShaft);
        consShaftB.rotation.y = Math.PI / 2;
        consShaftGroup.add(consShaftA, consShaftB);
        volumetricShafts.push(consShaftGroup);
        scene.add(consShaftGroup);
      }

      // Stepped Cotswold Stone Botanical Plinths hosting lightweight Poly Haven fern & plant3 (potted_plant_04, 8.9k tris)!
      [
        { slot: "fern", x: 10.55, z: 5.2, plinthH: 0.46, targetH: 0.56, scale: 0.88, needsBowl: true },
        { slot: "plant3", x: 10.55, z: 7.15, plinthH: 0.24, targetH: 0.92, scale: 1.05, needsBowl: false },
        { slot: "plant3", x: 5.4, z: 8.5, plinthH: 0.58, targetH: 0.52, scale: 0.85, needsBowl: false },
      ].forEach((bp, i) => {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.72, bp.plinthH, 0.72), matStoneDressed);
        st.position.set(bp.x, bp.plinthH / 2, bp.z);
        st.castShadow = true;
        st.receiveShadow = true;
        scene.add(st);
        addBoxCollider(bp.x, bp.z, 0.76, 0.76);

        let plantBaseY = bp.plinthH;
        if (bp.needsBowl) {
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.21, 0.26, 20), matTerracotta);
          bowl.position.set(bp.x, bp.plinthH + 0.13, bp.z);
          bowl.castShadow = true;
          bowl.receiveShadow = true;
          const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 16), matSoil);
          soil.position.set(bp.x, bp.plinthH + 0.25, bp.z);
          scene.add(bowl, soil);
          plantBaseY = bp.plinthH + 0.24;
        }

        placeExternalModel(bp.slot, {
          x: bp.x,
          y: plantBaseY,
          z: bp.z,
          rotY: i * 1.1,
          targetHeight: bp.targetH,
          maxSpan: 0.92,
          fallbackGroup: makeFallbackPottedFern(bp.scale, 3.1 + i, !bp.needsBowl),
        });
      });

      // Oak Botanical Potting & Specimen Work Bench at (8.55, 0, 5.85) — positioned cleanly to keep South Garden French Doors wide open!
      {
        const potBench = new THREE.Group();
        potBench.position.set(8.55, 0, 5.85);
        const top = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.056, 0.78), matLightOak);
        top.position.y = 0.82;
        const lowerShelf = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.036, 0.66), matLightOak);
        lowerShelf.position.y = 0.28;
        potBench.add(top, lowerShelf);
        [[-0.86, -0.32], [0.86, -0.32], [-0.86, 0.32], [0.86, 0.32]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 0.05), matDarkOak);
          leg.position.set(lx, 0.4, lz);
          potBench.add(leg);
        });
        // Terracotta pots & brass watering pitcher on the potting bench
        [-0.58, -0.32].forEach((px, pi) => {
          const tp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.052, 0.13, 14), matTerracotta);
          tp.position.set(px, 0.91, -0.14 + pi * 0.16);
          potBench.add(tp);
        });
        const pitcher = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.22, 16), matBrass);
        pitcher.position.set(0.55, 0.96, 0.04);
        potBench.add(pitcher);

        enableShadows(potBench, true, true);
        scene.add(potBench);
        addContactShadow(8.55, 5.85, 2.1, 1.0);
        addBoxCollider(8.55, 5.85, 1.94, 0.84);

        placeExternalModel("mug", {
          x: 8.6,
          y: 0.848,
          z: 5.77,
          rotY: -0.4,
          targetHeight: 0.18,
          castShadow: false,
          fallbackGroup: makeFallbackMug(),
        });
      }

      // Conservatory Lounge Armchair at (6.4, 0, 6.8) facing South-East toward the Wye Valley hills!
      placeExternalModel("armchair", {
        x: 6.4,
        y: 0,
        z: 6.8,
        rotY: 0.78,
        targetHeight: 0.92,
        maxSpan: 1.02,
        fallbackGroup: makeFallbackArmchair(),
      });
      addContactShadow(6.4, 6.8, 1.05, 1.05);
      addBoxCollider(6.4, 6.8, 0.92, 0.92);
      registerSeat({
        id: "conservatory-armchair",
        label: "Sit · Conservatory Lounge Armchair",
        room: "Glass Conservatory",
        seatPos: [6.48, 0.41, 6.89],
        seatY: 0.41,
        floorY: 0,
        bodyYaw: -2.3616,
        faceYaw: -2.3616,
        facePitch: -0.02,
        exitPos: [7.32, 7.66],
        hitbox: { x: 6.4, y: 0.44, z: 6.8, w: 0.88, h: 0.74, d: 0.92, rotY: 0.78 },
      });

      // Tall Architectural Brushed-Brass Floor Lamp tucked neatly in NW Conservatory corner at (5.45, 0, 4.45)
      {
        const fl = new THREE.Group();
        fl.position.set(5.45, 0, 4.45);
        const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.032, 20), matBrass);
        fBase.position.y = 0.016;
        const fStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 1.56, 12), matBrass);
        fStem.position.y = 0.8;
        const fShade = new THREE.Mesh(
          new THREE.CylinderGeometry(0.19, 0.24, 0.34, 24, 1, true),
          new THREE.MeshStandardMaterial({
            color: 0xf6ebd6,
            emissive: 0x996b30,
            emissiveIntensity: 0.35,
            roughness: 0.88,
            side: THREE.DoubleSide,
          })
        );
        fShade.position.y = 1.62;
        const fBulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffebc0 }));
        fBulb.position.y = 1.56;
        fl.add(fBase, fStem, fShade, fBulb);
        enableShadows(fl, true, true);
        fBulb.castShadow = false;
        scene.add(fl);
        addBoxCollider(5.45, 4.45, 0.42, 0.42);
      }
    }

    // =========================================================================
    // 9. VOLUMETRIC DRIFTING GOLDEN DUST MOTES (GPU-ANIMATED, ZERO CPU UPLOAD!)
    // =========================================================================
    const dustTimeUniform = { value: 0 };
    {
      const count = 110;
      const posArr = new Float32Array(count * 3);
      const seedArr = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const inConservatory = i >= 82;
        posArr[i * 3] = inConservatory ? 4.8 + ((i * 23.7) % 6.0) : -3.6 + ((i * 37.3) % 7.2);
        posArr[i * 3 + 1] = 0.55 + ((i * 19.7) % 3.4);
        posArr[i * 3 + 2] = inConservatory ? 4.2 + ((i * 17.9) % 4.8) : -8.5 + ((i * 53.1) % 16.0);
        seedArr[i] = i;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
      dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(seedArr, 1));
      const dustMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: dustTimeUniform,
          uMap: { value: T.createDustMoteTexture() },
          uColor: { value: new THREE.Color(0xfff0c8) },
          uOpacity: { value: 0.52 },
        },
        vertexShader: `
          attribute float aSeed;
          uniform float uTime;
          void main() {
            vec3 p = position;
            p.x += sin(uTime * 0.22 + aSeed * 0.7) * 0.22;
            p.y += cos(uTime * 0.18 + aSeed * 1.1) * 0.16;
            p.z += sin(uTime * 0.15 + aSeed * 0.5) * 0.20;
            vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(24.0 / max(0.5, -mvPosition.z), 2.0, 22.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform vec3 uColor;
          uniform float uOpacity;
          void main() {
            vec4 tex = texture2D(uMap, gl_PointCoord);
            if (tex.a < 0.02) discard;
            gl_FragColor = vec4(uColor * tex.rgb, tex.a * uOpacity);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const dustPts = new THREE.Points(dustGeo, dustMat);
      dustPts.frustumCulled = false;
      scene.add(dustPts);
    }

    // =========================================================================
    // 10. EXTERIOR WYE VALLEY MEADOW (NORTH -Z) & LIVE OUTDOOR ROBOTS
    //     Framed right through the twin monumental arched Crittall windows!
    // =========================================================================
    const outdoorReplays = [];
    const rolloutsPayload = window.CROZIER_YARD_ROLLOUTS || null;
    const outdoorWindUniform = { value: 0 };

    function meadowY(wx, wz) {
      // Keep a level cleared footprint underneath Crozier House + Room 6 Fabrication Bay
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

    function getGroundY(wx, wz) {
      // Indoors: main barn + Room 6 Fabrication Bay
      const inMainBarn = wx >= -12.35 && wx <= 11.45 && wz >= -9.55 && wz <= 9.55;
      const inFabOrStudio = wx >= 4.2 && wx <= 18.65 && wz >= -9.55 && wz <= 3.65;
      if (inMainBarn || inFabOrStudio) return 0.0;
      // Exterior Cotswold limestone garden terrace patio around Conservatory
      const onSouthPatio = wx >= 4.15 && wx <= 14.6 && wz > 9.55 && wz <= 11.6;
      const onEastPatio = wx > 11.45 && wx <= 14.6 && wz >= 3.6 && wz <= 11.6;
      if (onSouthPatio || onEastPatio) return -0.01;
      // Transition limestone garden steps
      const onSouthStep = wx >= 7.8 && wx <= 10.7 && wz > 11.6 && wz <= 12.15;
      const onEastStep = wx > 14.6 && wx <= 15.15 && wz >= 6.2 && wz <= 8.8;
      if (onSouthStep || onEastStep) return -0.075;
      // Rolling exterior Cotswold garden & Wye Valley meadow
      return meadowY(wx, wz);
    }

    {

      // Rolling sunlit Gloucestershire meadow surrounding all windows (x: -54..+54, z: -58..+34)
      const terrainGeo = new THREE.PlaneGeometry(108, 92, 54, 48);
      terrainGeo.rotateX(-Math.PI / 2);
      const tPos = terrainGeo.attributes.position;
      for (let i = 0; i < tPos.count; i++) {
        const wx = tPos.getX(i);
        const wz = tPos.getZ(i) - 12;
        tPos.setY(i, meadowY(wx, wz));
      }
      terrainGeo.computeVertexNormals();

      const meadowGroundPBR = getPBRSet("meadowGrass", 18.0, 15.0, () => ({
        map: T.createMeadowGroundTexture(),
        normalMap: null,
        roughnessMap: null,
      }));
      const meadowMat = makeStandardMat(meadowGroundPBR, {
        color: 0xc8d2a2,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughness: 0.94,
        metalness: 0,
        envMapIntensity: 0.68,
      });
      meadowMat.customProgramCacheKey = () => "wyeMeadowGround_v2";
      meadowMat.onBeforeCompile = (shader) => {
        shader.vertexShader =
          "varying vec3 vMeadowWPos;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            vMeadowWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
          );
        shader.fragmentShader =
          `varying vec3 vMeadowWPos;
          float mHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float mNoise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x), mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x), u.y);
          }\n` +
          shader.fragmentShader.replace(
            "#include <map_fragment>",
            `#include <map_fragment>
            // World-space Gloucestershire wildflower, tall grass & bracken mottling (breaks up flat lawn!)
            float mMacro = mNoise(vMeadowWPos.xz * 0.14);
            float mTuft = mNoise(vMeadowWPos.xz * 0.68 + vec2(5.2, 11.4));
            float mBlade = mNoise(vMeadowWPos.xz * 3.8);
            vec3 lushCol = diffuseColor.rgb * vec3(0.76, 0.90, 0.70);
            vec3 dryGrassCol = diffuseColor.rgb * vec3(1.16, 1.08, 0.76);
            diffuseColor.rgb = mix(lushCol, dryGrassCol, smoothstep(0.28, 0.78, mMacro * 0.65 + mTuft * 0.35));
            diffuseColor.rgb *= (0.86 + mBlade * 0.28);
            // Subtle distant Wye Valley hillside atmospheric softening
            float distHaze = smoothstep(22.0, 56.0, length(vMeadowWPos.xz));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.54, 0.60, 0.50), distHaze * 0.32);`
          );
      };
      const terrain = new THREE.Mesh(terrainGeo, meadowMat);
      terrain.position.set(0, 0, -12);
      terrain.receiveShadow = true;
      scene.add(terrain);

      // Curving warm Cotswold limestone-gravel field paths with genuine pebble PBR + metric path UVs (Target 2!)
      const gravelPBR = getPBRSet("cotswoldGravel", 1.0, 1.0, () => ({ map: null, normalMap: null, roughnessMap: null }));
      const matGravelPath = applyArchitecturalShading(
        makeStandardMat(gravelPBR, {
          color: 0xe6d7ba,
          normalScale: new THREE.Vector2(1.25, 1.25),
          roughness: 0.92,
          metalness: 0.0,
          envMapIntensity: 0.72,
        }),
        { isFloor: true, albedoVar: 0.18, roughVar: 0.16, freq: 1.8, bounceStrength: 0.3 }
      );
      function addCurvingPath(pts, width, samples = 48) {
        const curve = new THREE.CatmullRomCurve3(pts.map(([px, pz]) => new THREE.Vector3(px, meadowY(px, pz) + 0.06, pz)));
        const verts = [];
        const uvs = [];
        const indices = [];
        let accDist = 0;
        let prevP = null;
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const p = curve.getPoint(u);
          if (prevP) accDist += p.distanceTo(prevP);
          prevP = p;
          const tan = curve.getTangent(u).normalize();
          const sideX = -tan.z * (width * 0.5);
          const sideZ = tan.x * (width * 0.5);
          const lx = p.x - sideX;
          const lz = p.z - sideZ;
          const rx = p.x + sideX;
          const rz = p.z + sideZ;
          const yc = Math.max(meadowY(p.x, p.z), meadowY(lx, lz), meadowY(rx, rz)) + 0.07;
          verts.push(lx, yc, lz);
          verts.push(rx, yc, rz);
          uvs.push(0, accDist / 1.35);
          uvs.push(width / 1.35, accDist / 1.35);
          if (i < samples) {
            const b = i * 2;
            indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, matGravelPath);
        mesh.receiveShadow = true;
        scene.add(mesh);
      }

      // Low dressed Cotswold limestone rainwater drip apron outside the fixed North arched windows (no dead-end path!)
      batchBox(0, -0.1, -10.15, 8.6, 0.08, 0.72, matStoneDressed, false, true);

      // Real walkable East & West perimeter tracks connecting the Conservatory garden & West border walk
      // cleanly around the barn, clear of all trees & robot paddocks, converging through the North dry-stone gate (0.65, -23.5)!
      const eastMeadowTrackPts = [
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
      ];
      const westPerimeterSpurPts = [
        [-8.8, 14.4],
        [-14.8, 12.2],
        [-15.8, 3.0],
        [-15.5, -7.5],
        [-13.2, -14.8],
        [-8.8, -20.6],
        [-2.8, -21.2],
        [0.65, -23.5],
      ];
      addCurvingPath(eastMeadowTrackPts, 1.45, 72);
      addCurvingPath(westPerimeterSpurPts, 1.2, 56);

      // Distant misty Wye Valley hillside ridge along the North horizon (z = -56)
      const ridgeGeo = new THREE.PlaneGeometry(120, 13, 30, 4);
      const rPos = ridgeGeo.attributes.position;
      for (let i = 0; i < rPos.count; i++) {
        const rx = rPos.getX(i);
        const ry = rPos.getY(i);
        if (ry > 0) rPos.setY(i, ry + Math.sin(rx * 0.09) * 2.2 + Math.cos(rx * 0.21) * 1.1);
      }
      ridgeGeo.computeVertexNormals();
      const northRidge = new THREE.Mesh(ridgeGeo, new THREE.MeshStandardMaterial({ color: 0x768964, roughness: 0.98 }));
      northRidge.position.set(0, 5.2, -55);
      scene.add(northRidge);

      // Cotswold Dry-Stone Field Boundary Wall along z = -23.5 (authentic horizontal coursed rubble, zero vertical striping!)
      {
        for (let seg = -16; seg <= 16; seg++) {
          if (seg >= -1 && seg <= 2) continue; // open field track gate visible through twin arches!
          const wx = seg * 1.25;
          const wz = -23.5 + Math.sin(wx * 0.12) * 0.9;
          const wy = meadowY(wx, wz);
          batchBox(wx, wy + 0.36, wz, 1.26, 0.78, 0.5, matDryStoneWall, false, true);
          for (let c = 0; c < 4; c++) {
            batchBox(
              wx - 0.44 + c * 0.29,
              wy + 0.79,
              wz,
              0.27,
              0.13,
              0.44,
              matDryStoneCope,
              false,
              false,
              0,
              0,
              0.07 * (c % 2 ? 1 : -1)
            );
          }
        }
        [-1.85, 3.15].forEach((gx) => {
          const gz = -23.5 + Math.sin(gx * 0.12) * 0.9;
          batchBox(gx, meadowY(gx, gz) + 0.56, gz, 0.16, 1.18, 0.16, matDarkOak, false, false);
        });
        // Solid dry-stone boundary wall colliders flanking the open field gate (x in [-1.9, +3.2] stays walkable!)
        addBoxCollider(-11.0, -23.5, 18.2, 0.7);
        addBoxCollider(12.2, -23.5, 18.0, 0.7);
      }

      // Lush Outdoor Bracken Fern Clusters flanking the meadow paths & windows (3 GPU-wind InstancedMeshes!)
      const outFrondGeo = createCurvedFrondGeometry(0.44, 1.02, 0.36);
      function makeWindFernMat(map, roughness) {
        const mat = new THREE.MeshStandardMaterial({
          map,
          alphaTest: 0.38,
          roughness,
          side: THREE.DoubleSide,
        });
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uWindTime = outdoorWindUniform;
          shader.vertexShader =
            "uniform float uWindTime;\n" +
            shader.vertexShader.replace(
              "#include <begin_vertex>",
              `#include <begin_vertex>
              float windH = clamp(position.y, 0.0, 1.0);
              #ifdef USE_INSTANCING
                float wPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
              #else
                float wPhase = 0.0;
              #endif
              transformed.x += sin(uWindTime * 1.25 + wPhase) * 0.045 * windH;
              transformed.z += cos(uWindTime * 0.95 + wPhase * 1.3) * 0.025 * windH;`
            );
        };
        return mat;
      }

      const windFernBuckets = [
        { mat: makeWindFernMat(fernTexMoss, 0.76), matrices: [] },
        { mat: makeWindFernMat(fernTexLush, 0.72), matrices: [] },
        { mat: makeWindFernMat(fernTexAutumn, 0.8), matrices: [] },
      ];
      const brackenDummy = new THREE.Object3D();

      [
        // North meadow foreground & mid-ground (visible through twin arches, Library & Studio!)
        [-9.8, -12.6], [-5.2, -13.2], [-3.4, -12.2], [0.2, -12.4], [3.6, -12.8], [6.4, -13.0], [10.6, -12.4],
        [-7.6, -19.2], [-4.2, -18.6], [0.4, -19.4], [4.5, -19.8], [9.2, -19.0],
        [-11.0, -22.2], [-4.8, -22.5], [5.4, -22.6], [11.8, -22.0],
        // East hedgerow (framing the East perimeter track clear of the gravel!) & Conservatory limestone garden
        [22.2, -5.8], [22.4, -0.5], [16.0, 5.4], [15.8, 9.6], [11.2, 12.8], [6.2, 13.0],
        // South-West Snug garden corner
        [-10.4, 12.4], [-7.2, 12.8], [-14.2, 7.4],
      ].forEach(([wx, wz], idx) => {
        const scale = 0.86 + (idx % 3) * 0.22;
        const wy = meadowY(wx, wz) - 0.04;
        const isAutumn = ((Math.abs(wx * 7 + wz * 13) | 0) % 5) === 0;
        const bucketIdx = isAutumn ? 2 : (wx | 0) % 2 === 0 ? 0 : 1;
        const bucket = windFernBuckets[bucketIdx];
        for (let f = 0; f < 7; f++) {
          const ang = (f / 7) * Math.PI * 2 + wx * 0.4;
          const sc = scale * (0.78 + (f % 3) * 0.14);
          brackenDummy.position.set(wx, wy, wz);
          brackenDummy.rotation.set(0.42 + (f % 3) * 0.16, ang, 0, "YXZ");
          brackenDummy.scale.set(sc, sc, sc);
          brackenDummy.updateMatrix();
          bucket.matrices.push(brackenDummy.matrix.clone());
        }
      });

      windFernBuckets.forEach((b) => {
        if (!b.matrices.length) return;
        const im = new THREE.InstancedMesh(outFrondGeo, b.mat, b.matrices.length);
        im.castShadow = false;
        im.receiveShadow = false;
        for (let i = 0; i < b.matrices.length; i++) {
          im.setMatrixAt(i, b.matrices[i]);
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        scene.add(im);
      });

      // AAA Instanced Alpha-Tested Gloucestershire Oak & Beech Trees + Meadow Wildflower Tuft Cards!
      // Replaces smooth matte olive balloon spheres with gnarled oak-bark trunks, visible spreading primary boughs,
      // and hundreds of angled double-sided alpha-tested oak/beech leaf-cluster sprig cards in 4 total draw calls!
      const oakBarkPBR = getPBRSet("oakBark", 1.8, 3.0, () => ({ map: null, normalMap: null, roughnessMap: null }));
      const trunkMat = makeStandardMat(oakBarkPBR, {
        color: 0xa89b87,
        normalScale: new THREE.Vector2(1.42, 1.42),
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.58,
      });

      const oakLeafMap = T.loadAlphaTexture("./assets/textures/foliage/oak_foliage_atlas.png", true);
      const oakLeafNor = T.loadAlphaTexture("./assets/textures/foliage/oak_foliage_nor.jpg", false);
      const beechLeafMap = T.loadAlphaTexture("./assets/textures/foliage/beech_foliage_atlas.png", true);
      const beechLeafNor = T.loadAlphaTexture("./assets/textures/foliage/beech_foliage_nor.jpg", false);
      const meadowTuftMap = T.loadAlphaTexture("./assets/textures/foliage/meadow_tufts_atlas.png", true);
      oakLeafMap.anisotropy = 2;
      oakLeafNor.anisotropy = 1;
      beechLeafMap.anisotropy = 2;
      beechLeafNor.anisotropy = 1;
      meadowTuftMap.anisotropy = 2;

      // Lean crossed 2-card curved botanical sprig cluster geometry (54% less alpha-test overdraw, lush 3D volume!)
      function createFoliageClusterCardGeometry() {
        const configs = [
          { ry: 0.0, rx: 0.16, rz: 0.08, scale: 1.0 },
          { ry: Math.PI * 0.5, rx: -0.18, rz: -0.1, scale: 0.96 },
        ];
        const posArr = [];
        const normArr = [];
        const uvArr = [];
        const idxArr = [];
        let vOff = 0;
        const m4 = new THREE.Matrix4();
        const eul = new THREE.Euler();
        const v = new THREE.Vector3();
        configs.forEach((cfg) => {
          const p = new THREE.PlaneGeometry(2.22 * cfg.scale, 2.22 * cfg.scale, 1, 1);
          // Slight natural cup curvature so leaf clusters catch raking golden-hour sunlight softly
          const pp = p.attributes.position;
          for (let i = 0; i < pp.count; i++) {
            const px = pp.getX(i);
            const py = pp.getY(i);
            const dist2 = px * px + py * py;
            pp.setZ(i, -dist2 * 0.11);
          }
          eul.set(cfg.rx, cfg.ry, cfg.rz);
          m4.makeRotationFromEuler(eul);
          p.applyMatrix4(m4);
          const pos = p.attributes.position;
          const uv = p.attributes.uv;
          const idx = p.index;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            posArr.push(v.x, v.y, v.z);
            // Outward sphere-projected canopy normal (eliminates flat dark billboard shading!)
            const nv = v.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize();
            normArr.push(nv.x, nv.y, nv.z);
            uvArr.push(uv.getX(i), uv.getY(i));
          }
          for (let i = 0; i < idx.count; i++) {
            idxArr.push(idx.getX(i) + vOff);
          }
          vOff += pos.count;
          p.dispose();
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
        geo.setAttribute("normal", new THREE.Float32BufferAttribute(normArr, 3));
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvArr, 2));
        geo.setIndex(idxArr);
        return geo;
      }

      function makeFoliageCardMaterial(map, normalMap, keyTag) {
        const mat = new THREE.MeshStandardMaterial({
          map,
          normalMap,
          normalScale: new THREE.Vector2(0.88, 0.88),
          alphaTest: 0.46,
          side: THREE.DoubleSide,
          roughness: 0.78,
          metalness: 0.0,
          envMapIntensity: 0.74,
        });
        mat.customProgramCacheKey = () => `wyeLeafCards_${keyTag}`;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uWindTime = outdoorWindUniform;
          shader.uniforms.uSunDir = { value: morningSunDir };
          shader.vertexShader =
            "uniform float uWindTime;\nvarying vec3 vLeafWNorm;\nvarying vec3 vLeafWPos;\n" +
            shader.vertexShader.replace(
              "#include <begin_vertex>",
              `#include <begin_vertex>
              #ifdef USE_INSTANCING
                float lPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.29 + instanceMatrix[3].y * 0.41;
              #else
                float lPhase = 0.0;
              #endif
              float flutter = sin(uWindTime * 1.45 + lPhase + position.x * 1.6) * 0.055;
              transformed.x += flutter;
              transformed.z += cos(uWindTime * 1.15 + lPhase * 1.2) * 0.038;
              vec4 lWp = vec4(transformed, 1.0);
              #ifdef USE_INSTANCING
                lWp = instanceMatrix * lWp;
              #endif
              lWp = modelMatrix * lWp;
              vLeafWPos = lWp.xyz;
              vec3 lWn = objectNormal;
              #ifdef USE_INSTANCING
                lWn = mat3(instanceMatrix) * lWn;
              #endif
              vLeafWNorm = normalize(mat3(modelMatrix) * lWn);`
            );
          shader.fragmentShader =
            "uniform vec3 uSunDir;\nvarying vec3 vLeafWNorm;\nvarying vec3 vLeafWPos;\n" +
            shader.fragmentShader.replace(
              "#include <color_fragment>",
              `#include <color_fragment>
              // Golden-hour backlit translucent foliage rim & subtle crown depth shading
              vec3 lN = normalize(vLeafWNorm);
              vec3 lS = normalize(uSunDir);
              float topSun = clamp(dot(lN, lS) * 0.5 + 0.5, 0.0, 1.0);
              float backLight = pow(clamp(dot(-lN, lS) * 0.5 + 0.5, 0.0, 1.0), 2.0);
              diffuseColor.rgb *= mix(0.76, 1.18, topSun);
              diffuseColor.rgb += vec3(0.18, 0.19, 0.06) * backLight * 0.48;
              float distSoft = smoothstep(26.0, 58.0, length(vLeafWPos.xz));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.63, 0.50), distSoft * 0.28);`
            );
        };
        return mat;
      }

      const oakLeafMat = makeFoliageCardMaterial(oakLeafMap, oakLeafNor, "oak");
      const beechLeafMat = makeFoliageCardMaterial(beechLeafMap, beechLeafNor, "beech");

      const treeCoords = [
        // North meadow tree line (misty backdrop behind the twin arched windows!)
        [-18, -28, 1.55], [-10, -31, 1.65], [-3.5, -34, 1.5], [3.8, -32, 1.6], [11, -30, 1.7], [19, -27, 1.5],
        [-14, -40, 1.85], [-2, -43, 1.9], [9, -41, 1.8], [22, -37, 1.75],
        // East & Conservatory views (oak behind bench moved to [13.8, 22.2] for 3.1m trunk clearance!)
        [22, -8, 1.45], [24, 2, 1.6], [21, 11, 1.5], [13.8, 22.2, 1.45], [4, 21, 1.5],
        // South-West Snug garden view
        [-14, 17, 1.45], [-6, 19, 1.38], [-20, 4, 1.55], [-21, -9, 1.5],
      ];

      // 22 balanced multi-layer billowing leaf cluster nodes per oak/beech crown (full airy canopy + low GPU overdraw!)
      const crownSprigOffsets = [
        [0.0, 2.65, 0.0, 1.32, 0.64],
        [-0.78, 2.55, 0.52, 1.18, 0.68],
        [0.8, 2.58, -0.52, 1.18, 0.72],
        [-1.5, 2.58, 0.45, 1.12, 0.78],
        [1.54, 2.64, -0.42, 1.14, 0.84],
        [-1.34, 2.5, -0.78, 1.08, 0.76],
        [1.36, 2.55, 0.76, 1.1, 0.84],
        [-0.36, 2.52, 1.44, 1.08, 0.82],
        [0.4, 2.56, -1.4, 1.08, 0.78],
        [-1.85, 3.16, -0.1, 1.1, 0.9],
        [1.88, 3.22, 0.16, 1.12, 0.96],
        [-1.28, 3.22, 1.12, 1.08, 0.92],
        [1.3, 3.24, -1.1, 1.08, 0.94],
        [0.05, 3.22, 1.62, 1.06, 0.92],
        [-0.08, 3.22, -1.58, 1.06, 0.88],
        [0.0, 3.38, 0.0, 1.28, 0.82],
        [-1.08, 3.82, -0.66, 1.12, 0.98],
        [1.12, 3.78, 0.64, 1.1, 1.04],
        [-1.12, 3.78, 0.64, 1.06, 0.98],
        [1.1, 3.82, -0.64, 1.08, 1.02],
        [0.36, 4.38, 0.28, 1.08, 1.08],
        [-0.38, 4.34, -0.28, 1.04, 1.08],
      ];

      // Slender gnarled tapered trunk geometry + slender forked interior oak boughs (zero flat-cut protruding stumps!)
      const trunkGeo = new THREE.CylinderGeometry(0.105, 0.285, 3.05, 10, 4);
      const tPosAttr = trunkGeo.attributes.position;
      for (let i = 0; i < tPosAttr.count; i++) {
        const ty = tPosAttr.getY(i);
        const tx = tPosAttr.getX(i);
        const tz = tPosAttr.getZ(i);
        const rootFlare = ty < -1.05 ? 1.0 + (-1.05 - ty) * 0.42 : 1.0;
        const twist = Math.sin(ty * 1.4) * 0.065;
        tPosAttr.setXYZ(i, tx * rootFlare + twist, ty, tz * rootFlare + Math.cos(ty * 1.2) * 0.05);
      }
      trunkGeo.computeVertexNormals();
      const boughGeo = new THREE.CylinderGeometry(0.028, 0.088, 1.65, 7);
      const leafClusterGeo = createFoliageClusterCardGeometry();

      const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
      const boughIM = new THREE.InstancedMesh(boughGeo, trunkMat, treeCoords.length * 4);
      const oakMatrices = [];
      const oakColors = [];
      const beechMatrices = [];
      const beechColors = [];

      const treeDummy = new THREE.Object3D();
      const treeColor = new THREE.Color();
      let bIdx = 0;
      treeCoords.forEach(([tx, tz, sc], idx) => {
        const baseY = meadowY(tx, tz) - 0.18;
        treeDummy.position.set(tx, baseY + 1.48 * sc, tz);
        treeDummy.rotation.set(((idx % 5) - 2) * 0.022, idx * 0.85, ((idx % 3) - 1) * 0.038);
        treeDummy.scale.set(sc, sc, sc);
        treeDummy.updateMatrix();
        trunkIM.setMatrixAt(idx, treeDummy.matrix);

        // 4 slender tapered interior oak boughs rising from crown fork (tucked cleanly inside the canopy foliage!)
        for (let b = 0; b < 4; b++) {
          const bang = idx * 0.9 + (b / 4) * Math.PI * 2 + (b % 2) * 0.28;
          const tilt = 0.46 + (b % 3) * 0.12;
          treeDummy.position.set(
            tx + Math.cos(bang) * 0.38 * sc,
            baseY + (2.52 + (b % 2) * 0.22) * sc,
            tz + Math.sin(bang) * 0.38 * sc
          );
          treeDummy.rotation.set(Math.sin(bang) * tilt, bang, -Math.cos(bang) * tilt);
          treeDummy.scale.set(sc, sc * (0.82 + (b % 2) * 0.16), sc);
          treeDummy.updateMatrix();
          boughIM.setMatrixAt(bIdx++, treeDummy.matrix);
        }

        const isBeech = idx % 3 === 1;
        crownSprigOffsets.forEach(([cx, cy, cz, cr, shade], ci) => {
          const jitterX = Math.sin(idx * 3.1 + ci * 1.7) * 0.22;
          const jitterZ = Math.cos(idx * 2.3 + ci * 2.1) * 0.22;
          const jitterY = Math.sin(idx * 1.9 + ci * 2.7) * 0.16;
          treeDummy.position.set(tx + (cx + jitterX) * sc, baseY + (cy + jitterY) * sc, tz + (cz + jitterZ) * sc);
          treeDummy.rotation.set(
            Math.sin(ci * 2.1 + idx) * 0.32,
            idx * 1.37 + ci * 1.12,
            Math.cos(ci * 1.7 - idx) * 0.28
          );
          const s = cr * sc * 1.04;
          treeDummy.scale.set(s * 1.08, s * 0.94, s * 1.08);
          treeDummy.updateMatrix();

          const warmShift = ((idx + ci) % 4) * 0.038;
          treeColor.setRGB(
            Math.min(1.16, shade * (0.97 + warmShift)),
            Math.min(1.16, shade * (1.03 + warmShift * 0.5)),
            Math.min(1.04, shade * 0.88)
          );
          if (isBeech) {
            beechMatrices.push(treeDummy.matrix.clone());
            beechColors.push(treeColor.clone());
          } else {
            oakMatrices.push(treeDummy.matrix.clone());
            oakColors.push(treeColor.clone());
          }
        });
      });

      // Distant misty Wye Valley hedgerow & hillside treeline silhouettes along far North ridge (zero extra draw calls!)
      for (let hx = -36; hx <= 36; hx += 4.2) {
        const hz = -48.5 - Math.abs(Math.sin(hx * 0.17)) * 4.5;
        const hy = meadowY(hx, hz) + 2.4 + Math.cos(hx * 0.23) * 1.2;
        const hs = 2.65 + (Math.abs(hx * 3) % 3) * 0.45;
        treeDummy.position.set(hx, hy, hz);
        treeDummy.rotation.set(0.08, hx * 0.7, -0.06);
        treeDummy.scale.set(hs * 1.25, hs * 0.92, hs);
        treeDummy.updateMatrix();
        treeColor.setRGB(0.66, 0.74, 0.58);
        if ((Math.round(hx) & 1) === 0) {
          oakMatrices.push(treeDummy.matrix.clone());
          oakColors.push(treeColor.clone());
        } else {
          beechMatrices.push(treeDummy.matrix.clone());
          beechColors.push(treeColor.clone());
        }
      }

      trunkIM.instanceMatrix.needsUpdate = true;
      trunkIM.computeBoundingSphere();
      boughIM.instanceMatrix.needsUpdate = true;
      boughIM.computeBoundingSphere();
      scene.add(trunkIM, boughIM);

      function addLeafInstanced(mats, cols, material) {
        if (!mats.length) return;
        const im = new THREE.InstancedMesh(leafClusterGeo, material, mats.length);
        im.castShadow = false;
        im.receiveShadow = false;
        for (let i = 0; i < mats.length; i++) {
          im.setMatrixAt(i, mats[i]);
          im.setColorAt(i, cols[i]);
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        scene.add(im);
      }
      addLeafInstanced(oakMatrices, oakColors, oakLeafMat);
      addLeafInstanced(beechMatrices, beechColors, beechLeafMat);

      // Instanced Wildflower & Tall Meadow Grass Tuft Cards outside the North Arches & Garden borders (1 draw call!)
      {
        const tuftGeo = new THREE.BufferGeometry();
        // Crossed 2-plane grass tuft anchored at y=0
        const tw = 1.05;
        const th = 0.56;
        const tVerts = [
          -tw / 2, 0, 0,  tw / 2, 0, 0,  tw / 2, th, 0,  -tw / 2, th, 0,
          0, 0, -tw / 2,  0, 0, tw / 2,  0, th, tw / 2,  0, th, -tw / 2,
        ];
        const tUvs = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
        const tNorms = [0, 0.85, 0.5, 0, 0.85, 0.5, 0, 0.95, 0.3, 0, 0.95, 0.3, 0.5, 0.85, 0, 0.5, 0.85, 0, 0.3, 0.95, 0, 0.3, 0.95, 0];
        const tIdx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
        tuftGeo.setAttribute("position", new THREE.Float32BufferAttribute(tVerts, 3));
        tuftGeo.setAttribute("normal", new THREE.Float32BufferAttribute(tNorms, 3));
        tuftGeo.setAttribute("uv", new THREE.Float32BufferAttribute(tUvs, 2));
        tuftGeo.setIndex(tIdx);

        const tuftMat = new THREE.MeshStandardMaterial({
          map: meadowTuftMap,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
          roughness: 0.86,
          metalness: 0.0,
          envMapIntensity: 0.65,
        });
        tuftMat.onBeforeCompile = (shader) => {
          shader.uniforms.uWindTime = outdoorWindUniform;
          shader.vertexShader =
            "uniform float uWindTime;\n" +
            shader.vertexShader.replace(
              "#include <begin_vertex>",
              `#include <begin_vertex>
              float gH = clamp(position.y / 0.56, 0.0, 1.0);
              #ifdef USE_INSTANCING
                float gPh = instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.45;
              #else
                float gPh = 0.0;
              #endif
              transformed.x += sin(uWindTime * 1.5 + gPh) * 0.055 * gH * gH;
              transformed.z += cos(uWindTime * 1.2 + gPh * 1.3) * 0.032 * gH * gH;`
            );
        };

        const tuftPts = [];
        // Lush Wye Valley foreground & mid-ground grass/wildflower drifts framed through the Twin North Arches
        let tSeed = 9137;
        const tRand = () => {
          tSeed = (tSeed * 16807) % 2147483647;
          return (tSeed - 1) / 2147483646;
        };
        for (let i = 0; i < 150; i++) {
          const tx = -14.5 + tRand() * 29.0;
          const tz = -11.0 - tRand() * 12.2;
          // Keep gravel gate & central robot paddock corridor lightly open while framing edges richly
          if (Math.abs(tx - 0.65) < 1.2 && tz < -20.5) continue;
          tuftPts.push([tx, tz, 0.72 + tRand() * 0.78, tRand() * Math.PI]);
        }
        // Subtle wildflower grass border along East/South Conservatory meadow edge
        for (let i = 0; i < 36; i++) {
          const tx = 4.0 + tRand() * 14.0;
          const tz = 12.6 + tRand() * 4.5;
          tuftPts.push([tx, tz, 0.78 + tRand() * 0.62, tRand() * Math.PI]);
        }

        const tuftIM = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftPts.length);
        tuftIM.castShadow = false;
        tuftIM.receiveShadow = false;
        tuftPts.forEach(([tx, tz, sc, ry], idx) => {
          treeDummy.position.set(tx, meadowY(tx, tz) - 0.02, tz);
          treeDummy.rotation.set(0, ry, 0);
          treeDummy.scale.set(sc, sc * (0.85 + (idx % 3) * 0.16), sc);
          treeDummy.updateMatrix();
          tuftIM.setMatrixAt(idx, treeDummy.matrix);
          const tone = 0.84 + (idx % 5) * 0.06;
          treeColor.setRGB(tone * 1.02, tone * 1.04, tone * 0.92);
          tuftIM.setColorAt(idx, treeColor);
        });
        tuftIM.instanceMatrix.needsUpdate = true;
        if (tuftIM.instanceColor) tuftIM.instanceColor.needsUpdate = true;
        tuftIM.computeBoundingSphere();
        scene.add(tuftIM);
      }

      // =====================================================================
      // 10b. COTSWOLD COTTAGE FLOWER GARDEN (ULTRA-LOW DRAW CALLS: 7 TOTAL!)
      //      Curving limestone-gravel garden paths + ~740 GPU-wind instanced
      //      English wildflowers & lavender borders + rosemary mounds + bench.
      //      ZERO textures, ZERO shadow casting, ZERO per-frame CPU work!
      // =====================================================================
      {
        // Curving limestone-gravel garden paths right from the Conservatory French Doors!
        const gardenLoopPts = [
          [9.25, 11.85],
          [9.55, 14.9],
          [12.6, 17.8],
          [16.8, 15.8],
          [18.1, 10.6],
          [14.85, 7.5],
        ];
        const westBorderPts = [
          [9.25, 14.5],
          [4.4, 16.2],
          [-2.2, 15.4],
          [-8.8, 14.4],
        ];
        addCurvingPath(gardenLoopPts, 1.55);
        addCurvingPath(westBorderPts, 1.25);

        // Warm Oak Garden Bench overlooking the flower borders & Conservatory (merged into static batchBox = 0 draw calls!)
        {
          const bx = 12.6;
          const bz = 19.35;
          const by = meadowY(bx, bz);
          batchBox(bx, by + 0.44, bz, 1.82, 0.065, 0.48, matLightOak, false, true);
          batchBox(bx, by + 0.78, bz + 0.21, 1.82, 0.34, 0.055, matLightOak, false, true, -0.14, 0, 0);
          [-0.78, 0.78].forEach((lx) => {
            batchBox(bx + lx, by + 0.22, bz, 0.08, 0.44, 0.44, matDarkOak, false, true);
            batchBox(bx + lx, by + 0.62, bz + 0.02, 0.07, 0.05, 0.46, matDarkOak, false, true);
          });
          addBoxCollider(bx, bz, 1.88, 0.62);
          registerSeat({
            id: "garden-bench-west",
            label: "Sit · Wye Valley Oak Bench (West)",
            room: "Cotswold Flower Garden",
            seatPos: [bx - 0.42, by + 0.473, bz - 0.04],
            seatY: by + 0.473,
            floorY: meadowY(bx - 0.42, bz - 0.46),
            bodyYaw: 0,
            faceYaw: 0,
            facePitch: -0.03,
            exitPos: [bx - 0.42, bz - 0.92],
            hitbox: { x: bx - 0.45, y: by + 0.44, z: bz, w: 0.9, h: 0.7, d: 0.62 },
          });
          registerSeat({
            id: "garden-bench-east",
            label: "Sit · Wye Valley Oak Bench (East)",
            room: "Cotswold Flower Garden",
            seatPos: [bx + 0.42, by + 0.473, bz - 0.04],
            seatY: by + 0.473,
            floorY: meadowY(bx + 0.42, bz - 0.46),
            bodyYaw: 0,
            faceYaw: 0,
            facePitch: -0.03,
            exitPos: [bx + 0.42, bz - 0.92],
            hitbox: { x: bx + 0.45, y: by + 0.44, z: bz, w: 0.9, h: 0.7, d: 0.62 },
          });
        }

        // Helper: GPU-wind material matching outdoorWindUniform (0 CPU cost per frame!)
        function makeWindGardenMat(roughness, swayAmt, heightScale, fullTip) {
          const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness,
            metalness: 0.0,
            side: THREE.DoubleSide,
          });
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uWindTime = outdoorWindUniform;
            const hExpr = fullTip
              ? "1.0"
              : `clamp(position.y / ${heightScale.toFixed(3)}, 0.0, 1.0)`;
            shader.vertexShader =
              "uniform float uWindTime;\n" +
              shader.vertexShader.replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
                float gWindH = ${hExpr};
                #ifdef USE_INSTANCING
                  float gPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
                #else
                  float gPhase = 0.0;
                #endif
                transformed.x += sin(uWindTime * 1.45 + gPhase) * ${swayAmt.toFixed(4)} * gWindH;
                transformed.z += cos(uWindTime * 1.12 + gPhase * 1.3) * ${(swayAmt * 0.65).toFixed(4)} * gWindH;`
              );
          };
          return mat;
        }

        // Compact low-poly stem + 2 crossed leaves geometry (only 16 triangles!)
        function buildStemLeafGeo() {
          const pos = [];
          // Tapered triangular-prism stem (height 0..0.38m, 6 tris)
          const h = 0.38;
          const r0 = 0.011;
          const r1 = 0.006;
          for (let i = 0; i < 3; i++) {
            const a0 = (i / 3) * Math.PI * 2;
            const a1 = ((i + 1) / 3) * Math.PI * 2;
            const x0b = Math.cos(a0) * r0, z0b = Math.sin(a0) * r0;
            const x1b = Math.cos(a1) * r0, z1b = Math.sin(a1) * r0;
            const x0t = Math.cos(a0) * r1, z0t = Math.sin(a0) * r1;
            const x1t = Math.cos(a1) * r1, z1t = Math.sin(a1) * r1;
            pos.push(x0b, 0, z0b, x1b, 0, z1b, x1t, h, z1t);
            pos.push(x0b, 0, z0b, x1t, h, z1t, x0t, h, z0t);
          }
          // 2 angled basal leaves (4 tris)
          [0.3, 3.45].forEach((ang, li) => {
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const sx = -sa * 0.036, sz = ca * 0.036;
            const y0 = 0.04 + li * 0.035;
            const ym = y0 + 0.08;
            const yt = y0 + 0.13;
            const dm = 0.065;
            const dt = 0.145;
            pos.push(0, y0, 0, ca * dm + sx, ym, sa * dm + sz, ca * dt, yt, sa * dt);
            pos.push(0, y0, 0, ca * dt, yt, sa * dt, ca * dm - sx, ym, sa * dm - sz);
          });
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
          geo.computeVertexNormals();
          return geo;
        }

        // Sculpted 5-petal cupped flower blossom geometry (only 15 triangles!)
        function buildBlossomGeo() {
          const pos = [];
          const petals = 5;
          const rIn = 0.014;
          const rMid = 0.056;
          const rOut = 0.092;
          const cupMid = 0.014;
          const cupOut = 0.032;
          for (let p = 0; p < petals; p++) {
            const a = (p / petals) * Math.PI * 2;
            const spread = 0.44;
            const aL = a - spread;
            const aR = a + spread;
            const bx = Math.cos(a) * rIn, bz = Math.sin(a) * rIn;
            const lx = Math.cos(aL) * rMid, lz = Math.sin(aL) * rMid;
            const rx = Math.cos(aR) * rMid, rz = Math.sin(aR) * rMid;
            const tx = Math.cos(a) * rOut, tz = Math.sin(a) * rOut;
            pos.push(bx, 0, bz, lx, cupMid, lz, rx, cupMid, rz);
            pos.push(lx, cupMid, lz, tx, cupOut, tz, rx, cupMid, rz);
            // Tiny downward calyx tip for richness
            pos.push(0, -0.012, 0, rx, cupMid, rz, lx, cupMid, lz);
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
          geo.computeVertexNormals();
          return geo;
        }

        // Deterministic seeded PRNG so flower garden looks handcrafted & identical every load
        let fSeed = 20261208;
        function fRand() {
          fSeed = (fSeed * 1664525 + 1013904223) >>> 0;
          return fSeed / 4294967296;
        }

        // Path exclusion check so flowers frame all gravel walks without sprouting through gravel
        const pathCurves = [
          new THREE.CatmullRomCurve3(gardenLoopPts.map(([px, pz]) => new THREE.Vector3(px, 0, pz))),
          new THREE.CatmullRomCurve3(westBorderPts.map(([px, pz]) => new THREE.Vector3(px, 0, pz))),
          new THREE.CatmullRomCurve3(eastMeadowTrackPts.map(([px, pz]) => new THREE.Vector3(px, 0, pz))),
          new THREE.CatmullRomCurve3(westPerimeterSpurPts.map(([px, pz]) => new THREE.Vector3(px, 0, pz))),
        ];
        const pathSamplePts = [];
        pathCurves.forEach((crv) => {
          for (let s = 0; s <= 36; s++) pathSamplePts.push(crv.getPoint(s / 36));
        });
        function nearGardenPath(wx, wz, minDist) {
          const md2 = minDist * minDist;
          for (let i = 0; i < pathSamplePts.length; i++) {
            const dx = wx - pathSamplePts[i].x;
            const dz = wz - pathSamplePts[i].z;
            if (dx * dx + dz * dz < md2) return true;
          }
          return false;
        }

        // Curated Cotswold wildflower & cottage border palette
        const blossomColors = [
          { petal: 0xfaf5e6, center: 0xe6b52e }, // Oxeye Daisy
          { petal: 0xf2c53d, center: 0xb87414 }, // Meadow Buttercup
          { petal: 0x4f84d6, center: 0x26447a }, // Cornflower Blue
          { petal: 0xdc4c36, center: 0x262120 }, // Field Poppy Crimson
          { petal: 0xe27ea4, center: 0xf0c954 }, // Wild Geranium / Rose
          { petal: 0xea953b, center: 0x7d3b14 }, // Calendula Ochre
        ];
        const spireColors = [0x8c72c8, 0x9f88d6, 0x765cb5, 0xd46791, 0x577cc9]; // Lavender, Foxglove, Delphinium
        const stemGreens = [0x4c6e35, 0x5b7d40, 0x3f612d, 0x67884b];

        // Organic cottage flower drifts around Conservatory terrace, South garden paths & North meadow!
        const flowerDrifts = [
          // Flanking Conservatory South terrace steps (immediate lush view through the glass!)
          { cx: 6.4, cz: 12.6, rx: 1.7, rz: 0.9, n: 34, spires: 16, pal: [0, 4, 2] },
          { cx: 12.4, cz: 12.7, rx: 2.0, rz: 0.9, n: 38, spires: 20, pal: [1, 3, 4] },
          { cx: 15.8, cz: 10.6, rx: 1.2, rz: 1.4, n: 28, spires: 14, pal: [0, 2, 5] },
          { cx: 15.8, cz: 4.8, rx: 1.2, rz: 1.2, n: 24, spires: 12, pal: [0, 1, 4] },
          // Central South Cottage Garden beds inside & outside the gravel loop
          { cx: 13.0, cz: 14.9, rx: 2.3, rz: 1.5, n: 54, spires: 24, pal: [0, 1, 2, 3, 4, 5] },
          { cx: 7.1, cz: 17.8, rx: 2.4, rz: 1.6, n: 48, spires: 18, pal: [1, 2, 4, 5] },
          { cx: 11.4, cz: 20.6, rx: 2.6, rz: 1.4, n: 44, spires: 22, pal: [0, 3, 4, 2] },
          { cx: 17.6, cz: 18.8, rx: 2.4, rz: 1.7, n: 44, spires: 18, pal: [1, 3, 5, 0] },
          { cx: 20.2, cz: 13.2, rx: 1.8, rz: 2.2, n: 38, spires: 16, pal: [0, 2, 4] },
          // Sunny West Garden border outside the Gallery & Screening Snug
          { cx: 2.4, cz: 13.0, rx: 2.6, rz: 1.3, n: 42, spires: 16, pal: [0, 1, 3, 5] },
          { cx: -3.2, cz: 12.8, rx: 2.4, rz: 1.3, n: 38, spires: 14, pal: [2, 4, 0, 1] },
          { cx: -8.6, cz: 17.0, rx: 2.4, rz: 1.4, n: 34, spires: 12, pal: [1, 3, 4, 0] },
          { cx: 1.2, cz: 18.8, rx: 2.8, rz: 1.5, n: 36, spires: 14, pal: [0, 2, 5, 1] },
          // Natural wildflower borders right outside the fixed North arched windows (hugging the Cotswold drip apron!)
          { cx: -2.0, cz: -11.2, rx: 1.6, rz: 0.75, n: 28, spires: 12, pal: [0, 1, 2, 4] },
          { cx: 2.0, cz: -11.2, rx: 1.6, rz: 0.75, n: 28, spires: 12, pal: [0, 1, 3, 5] },
          // A few bright wildflower patches out in the North Wye Valley meadow too!
          { cx: -6.0, cz: -14.8, rx: 2.2, rz: 1.4, n: 26, spires: 8, pal: [0, 1, 3] },
          { cx: 5.8, cz: -15.2, rx: 2.2, rz: 1.4, n: 26, spires: 8, pal: [0, 1, 2] },
        ];

        const flowers = [];
        const spires = [];
        flowerDrifts.forEach((d) => {
          for (let i = 0; i < d.n; i++) {
            const ang = fRand() * Math.PI * 2;
            const rad = Math.sqrt(fRand());
            const wx = d.cx + Math.cos(ang) * d.rx * rad;
            const wz = d.cz + Math.sin(ang) * d.rz * rad;
            if (nearGardenPath(wx, wz, 0.92)) continue;
            // Stay clear of barn footprint, limestone patio & North drip apron (z > -10.52)
            if (wx > -12.8 && wx < 19.0 && wz > -10.52 && wz < 11.75) continue;
            const palIdx = d.pal[Math.floor(fRand() * d.pal.length)];
            flowers.push({
              x: wx,
              z: wz,
              y: meadowY(wx, wz) - 0.01,
              sc: 0.78 + fRand() * 0.62,
              yaw: fRand() * Math.PI * 2,
              tiltX: (fRand() - 0.5) * 0.24,
              tiltZ: (fRand() - 0.5) * 0.24,
              pal: blossomColors[palIdx],
              stemHex: stemGreens[Math.floor(fRand() * stemGreens.length)],
            });
          }
          for (let j = 0; j < d.spires; j++) {
            const ang = fRand() * Math.PI * 2;
            const rad = Math.sqrt(fRand());
            const wx = d.cx + Math.cos(ang) * d.rx * rad;
            const wz = d.cz + Math.sin(ang) * d.rz * rad;
            if (nearGardenPath(wx, wz, 0.92)) continue;
            if (wx > -12.8 && wx < 19.0 && wz > -10.52 && wz < 11.75) continue;
            spires.push({
              x: wx,
              z: wz,
              y: meadowY(wx, wz) - 0.01,
              sc: 0.8 + fRand() * 0.68,
              yaw: fRand() * Math.PI * 2,
              tiltX: (fRand() - 0.5) * 0.18,
              tiltZ: (fRand() - 0.5) * 0.18,
              hex: spireColors[Math.floor(fRand() * spireColors.length)],
            });
          }
        });

        // Sculpted 4-tier botanical lavender / foxglove floret spike (delicate clustered buds, 0 traffic-cone look!)
        function buildFloretSpireGeo() {
          const pos = [];
          const tiers = [
            { y: 0.30, r: 0.036, h: 0.068, n: 4, rot: 0.0 },
            { y: 0.38, r: 0.031, h: 0.064, n: 4, rot: 0.78 },
            { y: 0.455, r: 0.025, h: 0.058, n: 3, rot: 0.35 },
            { y: 0.52, r: 0.017, h: 0.052, n: 3, rot: 1.15 },
          ];
          tiers.forEach((t) => {
            for (let k = 0; k < t.n; k++) {
              const a = t.rot + (k / t.n) * Math.PI * 2;
              const ca = Math.cos(a), sa = Math.sin(a);
              const px = -sa * t.r * 0.68, pz = ca * t.r * 0.68;
              const bx = ca * 0.008, bz = sa * 0.008;
              const mx = ca * t.r, mz = sa * t.r;
              const tx = ca * t.r * 0.45, tz = sa * t.r * 0.45;
              // 2-tri cupped floret bud angled slightly outward
              pos.push(bx, t.y, bz, mx + px, t.y + t.h * 0.45, mz + pz, tx, t.y + t.h, tz);
              pos.push(bx, t.y, bz, tx, t.y + t.h, tz, mx - px, t.y + t.h * 0.45, mz - pz);
            }
          });
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
          geo.computeVertexNormals();
          return geo;
        }

        const flDummy = new THREE.Object3D();
        const flCol = new THREE.Color();

        const totalStems = flowers.length + spires.length;
        if (totalStems > 0) {
          const stemGeo = buildStemLeafGeo();
          const stemIM = new THREE.InstancedMesh(stemGeo, makeWindGardenMat(0.84, 0.032, 0.38, false), totalStems);
          stemIM.castShadow = stemIM.receiveShadow = false;

          let sIdx = 0;
          for (let i = 0; i < flowers.length; i++) {
            const f = flowers[i];
            flDummy.position.set(f.x, f.y, f.z);
            flDummy.rotation.set(f.tiltX, f.yaw, f.tiltZ, "YXZ");
            flDummy.scale.set(f.sc, f.sc, f.sc);
            flDummy.updateMatrix();
            stemIM.setMatrixAt(sIdx, flDummy.matrix);
            flCol.setHex(f.stemHex);
            stemIM.setColorAt(sIdx, flCol);
            sIdx += 1;
          }
          for (let i = 0; i < spires.length; i++) {
            const s = spires[i];
            flDummy.position.set(s.x, s.y, s.z);
            flDummy.rotation.set(s.tiltX, s.yaw, s.tiltZ, "YXZ");
            flDummy.scale.set(s.sc * 0.95, s.sc * 1.05, s.sc * 0.95);
            flDummy.updateMatrix();
            stemIM.setMatrixAt(sIdx, flDummy.matrix);
            flCol.setHex(stemGreens[i % stemGreens.length]);
            stemIM.setColorAt(sIdx, flCol);
            sIdx += 1;
          }
          stemIM.instanceMatrix.needsUpdate = true;
          if (stemIM.instanceColor) stemIM.instanceColor.needsUpdate = true;
          stemIM.computeBoundingSphere();
          scene.add(stemIM);
        }

        if (flowers.length > 0) {
          const petalGeo = buildBlossomGeo();
          const centerGeo = new THREE.IcosahedronGeometry(0.024, 0);
          centerGeo.scale(1, 0.55, 1);

          const petalIM = new THREE.InstancedMesh(petalGeo, makeWindGardenMat(0.72, 0.032, 0.38, true), flowers.length);
          const centerIM = new THREE.InstancedMesh(centerGeo, makeWindGardenMat(0.78, 0.032, 0.38, true), flowers.length);
          petalIM.castShadow = petalIM.receiveShadow = false;
          centerIM.castShadow = centerIM.receiveShadow = false;

          for (let i = 0; i < flowers.length; i++) {
            const f = flowers[i];
            // Place blossom head at stem tip (exact same x/z phase for locked GPU wind sway)
            const tipY = f.y + 0.375 * f.sc;
            flDummy.position.set(f.x, tipY, f.z);
            flDummy.rotation.set(f.tiltX * 0.7, f.yaw, f.tiltZ * 0.7, "YXZ");
            flDummy.scale.set(f.sc, f.sc, f.sc);
            flDummy.updateMatrix();
            petalIM.setMatrixAt(i, flDummy.matrix);
            flCol.setHex(f.pal.petal);
            petalIM.setColorAt(i, flCol);

            flDummy.position.set(f.x, tipY + 0.012 * f.sc, f.z);
            flDummy.updateMatrix();
            centerIM.setMatrixAt(i, flDummy.matrix);
            flCol.setHex(f.pal.center);
            centerIM.setColorAt(i, flCol);
          }

          [petalIM, centerIM].forEach((im) => {
            im.instanceMatrix.needsUpdate = true;
            if (im.instanceColor) im.instanceColor.needsUpdate = true;
            im.computeBoundingSphere();
          });
          scene.add(petalIM, centerIM);
        }

        if (spires.length > 0) {
          const spireGeo = buildFloretSpireGeo();
          const spireIM = new THREE.InstancedMesh(spireGeo, makeWindGardenMat(0.74, 0.036, 0.54, false), spires.length);
          spireIM.castShadow = spireIM.receiveShadow = false;
          for (let i = 0; i < spires.length; i++) {
            const s = spires[i];
            flDummy.position.set(s.x, s.y, s.z);
            flDummy.rotation.set(s.tiltX, s.yaw, s.tiltZ, "YXZ");
            flDummy.scale.set(s.sc, s.sc, s.sc);
            flDummy.updateMatrix();
            spireIM.setMatrixAt(i, flDummy.matrix);
            flCol.setHex(s.hex);
            spireIM.setColorAt(i, flCol);
          }
          spireIM.instanceMatrix.needsUpdate = true;
          if (spireIM.instanceColor) spireIM.instanceColor.needsUpdate = true;
          spireIM.computeBoundingSphere();
          scene.add(spireIM);
        }

        // Low sculpted rosemary & boxwood border mounds framing the Conservatory terrace & paths (1 InstancedMesh!)
        const shrubCoords = [
          [7.15, 12.15, 0.9], [11.35, 12.15, 0.92], [14.95, 12.05, 1.05], [15.1, 5.45, 0.88], [15.1, 9.55, 0.9],
          [4.6, 12.2, 0.95], [1.4, 12.1, 0.85], [-4.4, 12.1, 0.95], [-10.8, 12.2, 1.0],
          [11.0, 14.5, 0.82], [14.8, 14.2, 0.86], [14.8, 19.2, 0.98], [10.4, 19.6, 0.92],
          [19.2, 15.2, 1.05], [19.4, 9.8, 0.96], [6.2, 16.8, 0.9], [-0.4, 16.9, 0.92], [-6.8, 16.2, 0.96],
        ];
        const shrubGeo = new THREE.IcosahedronGeometry(0.42, 1);
        const shrubIM = new THREE.InstancedMesh(shrubGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 }), shrubCoords.length);
        shrubIM.castShadow = shrubIM.receiveShadow = false;
        const shrubHex = [0x4b6a3a, 0x5c7a45, 0x678352, 0x456338];
        shrubCoords.forEach(([sx, sz, sc], idx) => {
          flDummy.position.set(sx, meadowY(sx, sz) + 0.22 * sc, sz);
          flDummy.rotation.set(0, idx * 1.15, 0);
          flDummy.scale.set(sc * 1.18, sc * 0.72, sc * 1.06);
          flDummy.updateMatrix();
          shrubIM.setMatrixAt(idx, flDummy.matrix);
          flCol.setHex(shrubHex[idx % shrubHex.length]);
          shrubIM.setColorAt(idx, flCol);
        });
        shrubIM.instanceMatrix.needsUpdate = true;
        if (shrubIM.instanceColor) shrubIM.instanceColor.needsUpdate = true;
        shrubIM.computeBoundingSphere();
        scene.add(shrubIM);
      }

      // 4 Live Articulated Outdoor Crozier Robots patrolling the misty North meadow right outside the arches!
      // Authentic low-poly representations (~450-560 tris each, merged static chassis meshes, shared geometries/materials)
      // of Sam's 4 real hardware variants — ALL with the SO-101 arm mounted INVERTED under the overhead gantry/plate:
      //   - Slot 0 (epoch_012):       Raw 18 mm Birch-Ply Drive Mule (unpainted timber, open-front truss gantry)
      //   - Slot 1 (epoch_060):       Prussian-Blue Painted Plywood Drive Mule (ochre livery stripe, 60mm side fan)
      //   - Slot 2 (epoch_140):       Option C Crozier No. 1 Open Frame (2020/2040 alu ladder, white Correx glare hood)
      //   - Slot 3 (crozier_no1_v23): Option C Crozier No. 1 Field Rig (full Prussian Correx sunshade canopy & glare hood)
      const matArmOchre = new THREE.MeshStandardMaterial({ color: 0xd9ae35, roughness: 0.42, metalness: 0.08 });
      const matServoDark = new THREE.MeshStandardMaterial({ color: 0x242931, roughness: 0.54, metalness: 0.28 });
      const matTireDark = new THREE.MeshStandardMaterial({ color: 0x26282b, roughness: 0.90 });
      const matBirchPly = new THREE.MeshStandardMaterial({ color: 0xdab987, roughness: 0.72 });
      const matBirchLight = new THREE.MeshStandardMaterial({ color: 0xe4ca9d, roughness: 0.68 });
      const matPlyPrussian = new THREE.MeshStandardMaterial({ color: 0x1d4468, roughness: 0.56, metalness: 0.06 });
      const matIp65Teal = new THREE.MeshStandardMaterial({ color: 0x3b6d85, roughness: 0.46, metalness: 0.14 });
      const matPowerTeal = new THREE.MeshStandardMaterial({ color: 0x377e8f, roughness: 0.44, metalness: 0.12 });
      const matBoschGreen = new THREE.MeshStandardMaterial({ color: 0x3a7a4c, roughness: 0.50 });
      const matBluePack = new THREE.MeshStandardMaterial({ color: 0x1e5fa8, roughness: 0.40 });
      const matCorrexWhite = new THREE.MeshStandardMaterial({ color: 0xe2e4e6, roughness: 0.64 });
      const matBeaconAmber = new THREE.MeshStandardMaterial({ color: 0xe6a825, roughness: 0.34, metalness: 0.08 });
      const matEstopRed = new THREE.MeshStandardMaterial({ color: 0xc93524, roughness: 0.36 });
      const matBladeSteel = new THREE.MeshStandardMaterial({ color: 0xe6ebef, roughness: 0.22, metalness: 0.92 });
      const matAnvilCream = new THREE.MeshStandardMaterial({ color: 0xede6d4, roughness: 0.60 });
      const matStipeStub = new THREE.MeshStandardMaterial({ color: 0x4b6a22, roughness: 0.86 });
      const matStipeCutPith = new THREE.MeshStandardMaterial({ color: 0xc8d49c, roughness: 0.78 });
      const matStipeStalk = new THREE.MeshStandardMaterial({ color: 0x5c7d29, roughness: 0.84 });
      const stipeFrondGeo = createCurvedFrondGeometry(0.32, 0.62, 0.22);
      const stipeStalkGeo = new THREE.CylinderGeometry(0.010, 0.014, 1.0, 6);

      // Build-time static chassis merger (collapses ~22 chassis parts into ~6-8 draw calls per robot)
      const _mMat4 = new THREE.Matrix4();
      const _mQuat = new THREE.Quaternion();
      const _mEuler = new THREE.Euler();
      const _mPos = new THREE.Vector3();
      const _mScale = new THREE.Vector3();
      const _mNormMat = new THREE.Matrix3();
      const _mV = new THREE.Vector3();
      const _uBoxGeo = new THREE.BoxGeometry(1, 1, 1);
      const _uCyl8Geo = new THREE.CylinderGeometry(1, 1, 1, 8);
      const _uCyl6Geo = new THREE.CylinderGeometry(1, 1, 1, 6);

      function createChassisBuilder(parentGroup, yOffset) {
        const buckets = new Map();
        function push(geo, mat, px, py, pz, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
          let arr = buckets.get(mat);
          if (!arr) {
            arr = [];
            buckets.set(mat, arr);
          }
          arr.push([geo, px, py - yOffset, pz, sx, sy, sz, rx, ry, rz]);
        }
        return {
          box: (mat, px, py, pz, sx, sy, sz, rx = 0, ry = 0, rz = 0) =>
            push(_uBoxGeo, mat, px, py, pz, sx, sy, sz, rx, ry, rz),
          cyl8: (mat, px, py, pz, r, h, rx = 0, ry = 0, rz = 0) =>
            push(_uCyl8Geo, mat, px, py, pz, r, h, r, rx, ry, rz),
          cyl6: (mat, px, py, pz, r, h, rx = 0, ry = 0, rz = 0) =>
            push(_uCyl6Geo, mat, px, py, pz, r, h, r, rx, ry, rz),
          flush: () => {
            buckets.forEach((items, mat) => {
              let totalVerts = 0;
              let totalIdx = 0;
              for (let i = 0; i < items.length; i++) {
                const g = items[i][0];
                totalVerts += g.attributes.position.count;
                totalIdx += g.index ? g.index.count : g.attributes.position.count;
              }
              const positions = new Float32Array(totalVerts * 3);
              const normals = new Float32Array(totalVerts * 3);
              const indices = new Uint16Array(totalIdx);
              let vOff = 0;
              let iOff = 0;
              for (let i = 0; i < items.length; i++) {
                const it = items[i];
                const g = it[0];
                _mPos.set(it[1], it[2], it[3]);
                _mEuler.set(it[7], it[8], it[9], "XYZ");
                _mQuat.setFromEuler(_mEuler);
                _mScale.set(it[4], it[5], it[6]);
                _mMat4.compose(_mPos, _mQuat, _mScale);
                _mNormMat.getNormalMatrix(_mMat4);
                const posAttr = g.attributes.position;
                const normAttr = g.attributes.normal;
                const vc = posAttr.count;
                for (let k = 0; k < vc; k++) {
                  _mV.fromBufferAttribute(posAttr, k).applyMatrix4(_mMat4);
                  const o3 = (vOff + k) * 3;
                  positions[o3] = _mV.x;
                  positions[o3 + 1] = _mV.y;
                  positions[o3 + 2] = _mV.z;
                  _mV.fromBufferAttribute(normAttr, k).applyMatrix3(_mNormMat).normalize();
                  normals[o3] = _mV.x;
                  normals[o3 + 1] = _mV.y;
                  normals[o3 + 2] = _mV.z;
                }
                if (g.index) {
                  const idxArr = g.index.array;
                  for (let k = 0; k < idxArr.length; k++) indices[iOff++] = idxArr[k] + vOff;
                } else {
                  for (let k = 0; k < vc; k++) indices[iOff++] = k + vOff;
                }
                vOff += vc;
              }
              const merged = new THREE.BufferGeometry();
              merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
              merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
              merged.setIndex(new THREE.BufferAttribute(indices, 1));
              merged.computeBoundingSphere();
              parentGroup.add(new THREE.Mesh(merged, mat));
            });
          },
        };
      }

      // Shared moving-part geometries (reused across all 4 outdoor Croziers — zero per-robot duplication)
      const robWheelMuleGeo = new THREE.CylinderGeometry(0.118, 0.118, 0.068, 10);
      const robHubMuleGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.076, 8);
      const robWheelOptCGeo = new THREE.CylinderGeometry(0.148, 0.148, 0.088, 10);
      const robHubOptCGeo = new THREE.CylinderGeometry(0.086, 0.086, 0.096, 8);
      const robPanCylGeo = new THREE.CylinderGeometry(0.046, 0.052, 0.050, 8);
      const robServoBoxGeo = new THREE.BoxGeometry(0.042, 0.036, 0.046);
      const robArmUpperGeo = new THREE.BoxGeometry(0.185, 0.028, 0.036);
      const robArmForeGeo = new THREE.BoxGeometry(0.195, 0.024, 0.030);
      const robCutterBodyGeo = new THREE.BoxGeometry(0.082, 0.046, 0.068);
      const robCutterRampGeo = new THREE.BoxGeometry(0.078, 0.018, 0.022);
      const robCutterJawGeo = new THREE.BoxGeometry(0.074, 0.016, 0.022);
      const robBladeGeo = new THREE.BoxGeometry(0.058, 0.005, 0.016);
      const robAnvilGeo = new THREE.BoxGeometry(0.048, 0.014, 0.016);

      // Shared inverted SO-101 arm constants
      const ARM_L1 = 0.185;
      const ARM_L2 = 0.195;
      const ARM_LTOOL = 0.132;
      const ARM_MOUNT_X = 0.315;
      const ARM_SH_DROP = 0.086;
      const ARM_STANDOFF = ARM_MOUNT_X + 0.345; // 0.660 m from drive axle to stem

      const paddockLayout = [
        {
          id: "epoch_012",
          variant: "plywood_mule_raw",
          xBase: -7.2,
          zBase: -16.8,
          initPhase: "travel",
          initT: 0.35,
          stalks: [
            { dx: 0.65, dz: -0.45, h: 0.68, cutY: 0.19 },
            { dx: 1.65, dz: 0.45, h: 0.74, cutY: 0.21 },
            { dx: 0.30, dz: 1.15, h: 0.70, cutY: 0.18 },
          ],
        },
        {
          id: "epoch_060",
          variant: "plywood_mule_painted",
          xBase: -2.4,
          zBase: -15.8,
          initPhase: "reach",
          initT: 0.45,
          stalks: [
            { dx: 0.65, dz: -0.35, h: 0.72, cutY: 0.20 },
            { dx: 1.65, dz: 0.55, h: 0.68, cutY: 0.18 },
            { dx: 0.25, dz: 1.25, h: 0.75, cutY: 0.22 },
          ],
        },
        {
          id: "epoch_140",
          variant: "option_c_open",
          xBase: 1.8,
          zBase: -17.6,
          initPhase: "clamp_cut",
          initT: 0.35,
          stalks: [
            { dx: 0.65, dz: -0.40, h: 0.74, cutY: 0.21 },
            { dx: 1.75, dz: 0.50, h: 0.70, cutY: 0.19 },
            { dx: 0.35, dz: 1.20, h: 0.76, cutY: 0.23 },
          ],
        },
        {
          id: "crozier_no1_v23",
          variant: "option_c_canopy",
          xBase: 7.4,
          zBase: -16.2,
          initPhase: "turn_next",
          initT: 0.40,
          stalks: [
            { dx: 0.60, dz: -0.40, h: 0.73, cutY: 0.20 },
            { dx: 1.65, dz: 0.48, h: 0.71, cutY: 0.22 },
            { dx: 0.28, dz: 1.18, h: 0.76, cutY: 0.18 },
          ],
        },
      ];

      paddockLayout.forEach((pad, idx) => {
        const rollout =
          rolloutsPayload && rolloutsPayload.rollouts && rolloutsPayload.rollouts[pad.id]
            ? rolloutsPayload.rollouts[pad.id]
            : null;

        // Subtle wooden paddock corner marker post
        batchCyl(pad.xBase - 0.85, meadowY(pad.xBase - 0.85, pad.zBase + 1.2) + 0.46, pad.zBase + 1.2, 0.042, 0.96, matDarkOak, false, false);

        // Target bracken stalks: rooted lower stub (0..cutY) + upper stem & fronds hinged at EXACT y = cutY!
        const stipeObjs = pad.stalks.map((sd, si) => {
          const wx = pad.xBase + sd.dx;
          const wz = pad.zBase + sd.dz;
          const wy = meadowY(wx, wz);
          const cutY = sd.cutY;

          // Rooted lower stub stays standing after the cut (0 -> cutY)
          batchCyl(wx, wy + cutY * 0.5, wz, 0.015, cutY, matStipeStub, false, false);
          batchCyl(wx, wy + cutY + 0.002, wz, 0.013, 0.004, matStipeCutPith, false, false);

          // Upper stem + fronds pivot anchored RIGHT AT (wx, wy + cutY, wz)
          const topPivot = new THREE.Group();
          topPivot.rotation.order = "YXZ";
          const fallYaw = Math.atan2(-(sd.dz - 0.45), sd.dx - 0.6) + (si % 2 === 0 ? 0.35 : -0.35);
          topPivot.rotation.y = fallYaw;
          topPivot.position.set(wx, wy + cutY, wz);

          const upperH = Math.max(0.42, sd.h - cutY);
          const stalk = new THREE.Mesh(stipeStalkGeo, matStipeStalk);
          stalk.scale.set(1, upperH, 1);
          stalk.position.y = upperH * 0.5;
          topPivot.add(stalk);

          for (let f = 0; f < 3; f++) {
            const frond = new THREE.Mesh(stipeFrondGeo, f % 2 === 0 ? matFernPotMoss : matFernPotLush);
            frond.position.y = upperH * (0.76 + f * 0.07);
            frond.rotation.y = (f / 3) * Math.PI * 2 + idx * 0.9 + si * 0.6;
            frond.rotation.x = 0.66;
            topPivot.add(frond);
          }
          scene.add(topPivot);
          return {
            pivot: topPivot,
            wx,
            wy,
            wz,
            cutY,
            cut: false,
            fallAngle: 0,
            fallT: 0,
            regrowT: 1,
          };
        });

        const r = new THREE.Group();
        const isPlywood = pad.variant === "plywood_mule_raw" || pad.variant === "plywood_mule_painted";
        const isPaintedPly = pad.variant === "plywood_mule_painted";
        const isCanopy = pad.variant === "option_c_canopy";

        const wheelR = isPlywood ? 0.118 : 0.148;
        const halfTrack = isPlywood ? 0.305 : 0.345;
        const axleY = wheelR;
        const mountH = isPlywood ? 0.378 : 0.382;
        const wheelGeo = isPlywood ? robWheelMuleGeo : robWheelOptCGeo;
        const hubGeo = isPlywood ? robHubMuleGeo : robHubOptCGeo;

        // 1. Twin Wide-Stance Hoverboard BLDC Hub Wheels (independently counter-rotating!)
        const wheelL = new THREE.Group();
        wheelL.position.set(0, axleY, -halfTrack);
        const tireL = new THREE.Mesh(wheelGeo, matTireDark);
        tireL.rotation.x = Math.PI / 2;
        const hubL = new THREE.Mesh(hubGeo, matBrushedAlu);
        hubL.rotation.x = Math.PI / 2;
        wheelL.add(tireL, hubL);
        r.add(wheelL);

        const wheelRGroup = new THREE.Group();
        wheelRGroup.position.set(0, axleY, halfTrack);
        const tireR = new THREE.Mesh(wheelGeo, matTireDark);
        tireR.rotation.x = Math.PI / 2;
        const hubR = new THREE.Mesh(hubGeo, matBrushedAlu);
        hubR.rotation.x = Math.PI / 2;
        wheelRGroup.add(tireR, hubR);
        r.add(wheelRGroup);

        // 2. Chassis Tilt Group pivoted at drive axle (realistic squat/brake-dip/slope/arm-rock!)
        const chassisTilt = new THREE.Group();
        chassisTilt.position.set(0, axleY, 0);
        r.add(chassisTilt);

        // 3. Static Chassis Geometry (merged by material for minimal draw calls!)
        // Rear support: 2x Field-Ready Rear Ski Runners with replaceable HDPE wear shoes (NO rear castors/trailer wheels!)
        const cb = createChassisBuilder(chassisTilt, axleY);
        const skiX = isPlywood ? -0.44 : -0.49;
        const skiZ = isPlywood ? 0.165 : 0.175;
        const skiTopY = isPlywood ? 0.132 : 0.164;
        const skiBodyH = skiTopY - 0.016;
        const matSkiBody = isPlywood ? (isPaintedPly ? matOrangeCutter : matBirchPly) : matServoDark;
        [-skiZ, skiZ].forEach((sz) => {
          // Top mounting flange bolted flush to underside of deck/frame
          cb.box(matSkiBody, skiX, skiTopY - 0.008, sz, 0.215, 0.016, 0.056);
          // Central runner body
          cb.box(matSkiBody, skiX, 0.012 + skiBodyH * 0.5, sz, 0.105, skiBodyH, 0.046);
          // Front & rear angled tussock-climbing ramps (48 deg front / 45 deg rear)
          cb.box(matSkiBody, skiX + 0.078, skiTopY * 0.48, sz, 0.135, 0.024, 0.046, 0, 0, isPlywood ? 0.76 : 0.88);
          cb.box(matSkiBody, skiX - 0.078, skiTopY * 0.48, sz, 0.135, 0.024, 0.046, 0, 0, isPlywood ? -0.76 : -0.88);
          // Pale slick HDPE wear shoe along bottom sole + ramp leading edges
          cb.box(matAnvilCream, skiX, 0.006, sz, 0.118, 0.012, 0.044);
          cb.box(matAnvilCream, skiX + 0.082, skiTopY * 0.44, sz, 0.132, 0.009, 0.044, 0, 0, isPlywood ? 0.76 : 0.88);
          cb.box(matAnvilCream, skiX - 0.082, skiTopY * 0.44, sz, 0.132, 0.009, 0.044, 0, 0, isPlywood ? -0.76 : -0.88);
        });
        if (isPlywood) {
          const matPlyCheek = isPaintedPly ? matPlyPrussian : matBirchPly;
          const matPlyBox = isPaintedPly ? matPlyPrussian : matBirchLight;
          // 18 mm Chopped-Nose Main Base Deck + rear cross-batten
          cb.box(matBirchPly, -0.235, 0.144, 0, 0.65, 0.024, 0.50);
          cb.box(matPlyCheek, -0.51, 0.167, 0, 0.10, 0.022, 0.50);
          // Hacksawed metal axle clamps + steel backing plates
          cb.box(matBrushedAlu, 0, 0.122, -0.22, 0.11, 0.024, 0.075);
          cb.box(matBrushedAlu, 0, 0.122, 0.22, 0.11, 0.024, 0.075);
          // 9 mm Hinged Electronics Box (Prussian Blue + Ochre stripe on painted mule, raw birch on raw mule)
          cb.box(matPlyBox, -0.265, 0.258, 0, 0.39, 0.204, 0.465);
          if (isPaintedPly) {
            cb.box(matArmOchre, -0.265, 0.363, 0, 0.382, 0.008, 0.095);
            // 60 mm terracotta side-wall exhaust fan port on left wall
            cb.box(matOrangeCutter, -0.34, 0.275, -0.236, 0.078, 0.078, 0.014);
          } else {
            // Raw birch lid rim + exposed side air slot
            cb.box(matBirchPly, -0.265, 0.364, 0, 0.402, 0.012, 0.478);
            cb.box(matServoDark, -0.34, 0.275, -0.236, 0.072, 0.072, 0.012);
          }
          // Open Vented 36 V Blue Hoverboard Pack over axle + webbing strap + yellow XT90-S plug
          cb.box(matBluePack, 0.005, 0.198, 0, 0.11, 0.084, 0.195);
          cb.box(matServoDark, 0.005, 0.202, 0, 0.118, 0.090, 0.032);
          cb.box(matBeaconAmber, -0.01, 0.200, -0.108, 0.028, 0.026, 0.024);
          // Rear Bosch 18 V Green Battery Pack on rear cross-batten
          cb.box(matBoschGreen, -0.505, 0.230, 0, 0.072, 0.104, 0.145);
          // Fixed Rear E-Stop & Instrument Pods (rear-right E-stop + rear-left amber beacon)
          cb.box(matPlyBox, -0.505, 0.328, 0.168, 0.082, 0.062, 0.082);
          cb.box(matBeaconAmber, -0.505, 0.382, 0.168, 0.066, 0.048, 0.066);
          cb.cyl6(matEstopRed, -0.505, 0.422, 0.168, 0.026, 0.030);
          cb.box(matPlyBox, -0.505, 0.328, -0.168, 0.082, 0.062, 0.082);
          cb.cyl6(matBeaconAmber, -0.505, 0.385, -0.168, 0.024, 0.052);
          // Audited Axle-Centred Open-Front Truss-Haunched 18 mm Ply Gantry Cheeks + Arm Shelf (MOUNT_H = 0.378 m!)
          [-0.236, 0.236].forEach((sz) => {
            cb.box(matPlyCheek, 0.005, 0.310, sz, 0.145, 0.312, 0.022); // Rear axle-centred vertical leg
            cb.box(matPlyCheek, 0.195, 0.426, sz, 0.34, 0.054, 0.022); // Overhead forward beam ABOVE shelf
            cb.box(matPlyCheek, 0.130, 0.338, sz, 0.21, 0.044, 0.020, 0, 0, 0.56); // Sweeping diagonal truss haunch
          });
          // Upper Rear Gantry Tie-Beam / Carry Handle + Captured 18 mm Arm Shelf (underside at y = 0.378)
          cb.box(matPlyCheek, -0.028, 0.456, 0, 0.072, 0.022, 0.454);
          cb.box(matPlyCheek, 0.290, 0.389, 0, 0.145, 0.022, 0.454);
          // Tucked LowCam rain hood flush under shelf corner
          cb.box(matServoDark, 0.330, 0.354, 0.185, 0.054, 0.044, 0.044);
        } else {
          // ---- OPTION C CROZIER NO. 1 (2020/2040 Alu Ladder Frame + Overhead 2020 Arm Booms & Plate) ----
          const matBoxMain = isCanopy ? matPlyPrussian : matIp65Teal;
          // Brushed 2020 Aluminium Side Rails + Crossbars + Dark Belly Pan
          [-0.245, 0.245].forEach((rz) => {
            cb.box(matBrushedAlu, -0.17, 0.185, rz, 0.86, 0.028, 0.028);
          });
          [-0.58, -0.44, 0.0, 0.14].forEach((rx) => {
            cb.box(matBrushedAlu, rx, 0.185, 0, 0.030, 0.028, 0.49);
          });
          cb.box(matServoDark, -0.24, 0.168, 0, 0.68, 0.008, 0.44);
          // Axle Clamp Sandwiches
          cb.box(matBrushedAlu, 0, 0.155, -0.255, 0.068, 0.036, 0.11);
          cb.box(matBrushedAlu, 0, 0.155, 0.255, 0.068, 0.036, 0.11);
          // Main IP65 Electronics Enclosure + Side Junction Box + Forward 36 V Drive Pack Box
          cb.box(matBoxMain, -0.265, 0.295, 0, 0.35, 0.195, 0.46);
          cb.box(matCorrexWhite, -0.28, 0.295, 0.245, 0.12, 0.11, 0.042);
          cb.box(matPowerTeal, 0.045, 0.255, 0, 0.15, 0.115, 0.31);
          // Twin Sage-Green Bosch 18 V Battery Packs at rear
          cb.box(matBoschGreen, -0.525, 0.280, -0.095, 0.095, 0.148, 0.088);
          cb.box(matBoschGreen, -0.525, 0.280, 0.095, 0.095, 0.148, 0.088);
          // 2020 Lift Hoop over CoM + Stereo Camera Bar + Red E-Stop + Amber Beacon
          [-0.245, 0.245].forEach((hz) => {
            cb.box(matBrushedAlu, -0.08, 0.335, hz, 0.026, 0.275, 0.026);
          });
          cb.box(matBrushedAlu, -0.08, 0.468, 0, 0.026, 0.026, 0.51);
          cb.cyl8(matServoDark, -0.05, 0.492, 0, 0.022, 0.22, Math.PI / 2, 0, 0);
          // ISO 13850 Yellow E-Stop + Red Mushroom on Left Hoop Post
          cb.box(matBeaconAmber, -0.08, 0.505, -0.185, 0.062, 0.052, 0.062);
          cb.cyl8(matEstopRed, -0.08, 0.546, -0.185, 0.026, 0.030);
          // Amber Safety Beacon on Right Corner Mast
          cb.box(matBrushedAlu, -0.08, 0.515, 0.235, 0.020, 0.095, 0.020);
          cb.cyl8(matBeaconAmber, -0.08, 0.590, 0.235, 0.032, 0.066);
          // REAL Option C Overhead 2020 Front Posts + Cantilever Booms + 6 mm Alu Arm Mount Plate (MOUNT_H = 0.382 m!)
          [-0.215, 0.215].forEach((pz) => {
            cb.box(matBrushedAlu, 0.14, 0.295, pz, 0.026, 0.205, 0.026); // Vertical 2020 front post
            cb.box(matBrushedAlu, 0.255, 0.408, pz, 0.285, 0.026, 0.026); // Forward 2020 cantilever boom
          });
          cb.box(matBrushedAlu, 0.385, 0.408, 0, 0.024, 0.024, 0.44); // Front stow crossbar
          cb.box(matBrushedAlu, 0.295, 0.388, 0, 0.150, 0.012, 0.44); // 6 mm alu arm plate (underside at y = 0.382)
          // Signature Angled White Correx Forward Glare Hood shielding the cameras!
          [-0.20, 0.20].forEach((gz) => {
            cb.box(matBrushedAlu, 0.21, 0.445, gz, 0.016, 0.065, 0.016);
          });
          cb.box(matCorrexWhite, 0.265, 0.482, 0, 0.24, 0.014, 0.48, 0, 0, -0.18);
          // Elevated Crozier Prussian-Blue Correx Sunshade Canopy on Field Rig (Slot 3)
          if (isCanopy) {
            cb.box(matPlyPrussian, -0.11, 0.725, 0, 0.74, 0.022, 0.56);
            cb.box(matArmOchre, -0.11, 0.738, 0, 0.72, 0.008, 0.075);
            [[-0.44, -0.235], [-0.44, 0.235], [0.20, -0.235], [0.20, 0.235]].forEach(([sx, sz]) => {
              cb.box(matBrushedAlu, sx, 0.575, sz, 0.016, 0.285, 0.016);
            });
          }
        }
        cb.flush();

        // 4. REAL INVERTED SO-101 5-DOF ARM hanging DOWN from underside of overhead gantry shelf / alu mount plate!
        const armMount = new THREE.Group();
        armMount.position.set(ARM_MOUNT_X, mountH - axleY, 0);
        chassisTilt.add(armMount);

        // Inverted base flange + pan servo housing hanging beneath plate (y = 0..-0.050)
        const baseDrum = new THREE.Mesh(robPanCylGeo, matArmOchre);
        baseDrum.position.y = -0.025;
        armMount.add(baseDrum);

        const panPivot = new THREE.Group();
        panPivot.position.set(0, -0.050, 0);
        armMount.add(panPivot);

        const shServo = new THREE.Mesh(robServoBoxGeo, matServoDark);
        shServo.position.set(0, -0.022, 0);
        panPivot.add(shServo);

        const shoulderPivot = new THREE.Group();
        shoulderPivot.position.set(0, -0.036, 0);
        panPivot.add(shoulderPivot);

        // Upper arm extending along +X (L1 = 0.185 m)
        const upperArm = new THREE.Mesh(robArmUpperGeo, matArmOchre);
        upperArm.position.set(ARM_L1 * 0.5, 0, 0);
        shoulderPivot.add(upperArm);

        const elbowPivot = new THREE.Group();
        elbowPivot.position.set(ARM_L1, 0, 0);
        shoulderPivot.add(elbowPivot);

        const elServo = new THREE.Mesh(robServoBoxGeo, matServoDark);
        elServo.scale.set(0.88, 0.88, 0.88);
        elbowPivot.add(elServo);

        // Forearm extending along +X (L2 = 0.195 m)
        const foreArm = new THREE.Mesh(robArmForeGeo, matArmOchre);
        foreArm.position.set(ARM_L2 * 0.5, 0, 0);
        elbowPivot.add(foreArm);

        const wristFlexPivot = new THREE.Group();
        wristFlexPivot.position.set(ARM_L2, 0, 0);
        elbowPivot.add(wristFlexPivot);

        const wrServo = new THREE.Mesh(robServoBoxGeo, matServoDark);
        wrServo.scale.set(0.76, 0.76, 0.76);
        wristFlexPivot.add(wrServo);

        // 5. Cutter Head v2.3 Ramp (Safety-Orange horizontal secateur jaws + Stanley 1992 blade + HDPE anvil!)
        const cutterBody = new THREE.Mesh(robCutterBodyGeo, matOrangeCutter);
        cutterBody.position.set(0.052, 0, 0);
        const cutterServo = new THREE.Mesh(robServoBoxGeo, matServoDark);
        cutterServo.scale.set(0.82, 0.72, 0.82);
        cutterServo.position.set(0.042, 0.032, 0);
        // Fixed 43-deg anvil lead-in ramp on +Z side of stem mouth
        const fixedRamp = new THREE.Mesh(robCutterRampGeo, matOrangeCutter);
        fixedRamp.position.set(0.118, -0.004, 0.022);
        fixedRamp.rotation.y = -0.18;
        const anvil = new THREE.Mesh(robAnvilGeo, matAnvilCream);
        anvil.position.set(0.122, -0.004, 0.011);
        // Horizontal moving jaw sweeping around vertical Y axis right across (ARM_LTOOL, 0, 0)!
        const movingJawPivot = new THREE.Group();
        movingJawPivot.position.set(0.082, 0.004, -0.020);
        const movingJaw = new THREE.Mesh(robCutterJawGeo, matOrangeCutter);
        movingJaw.position.set(0.038, 0, 0.006);
        const blade = new THREE.Mesh(robBladeGeo, matBladeSteel);
        blade.position.set(0.040, -0.006, 0.014);
        movingJawPivot.add(movingJaw, blade);

        // Exact jaw-center reference marker at (ARM_LTOOL, 0, 0) for QA verification
        const jawTipNode = new THREE.Object3D();
        jawTipNode.position.set(ARM_LTOOL, 0, 0);
        wristFlexPivot.add(cutterBody, cutterServo, fixedRamp, anvil, movingJawPivot, jawTipNode);

        // Compute initial start pose & stand-off helper
        const s0 = stipeObjs[0];
        const initApproachYaw = Math.atan2(-(s0.wz - pad.zBase), s0.wx - pad.xBase);
        const startWx = s0.wx - Math.cos(initApproachYaw) * (ARM_STANDOFF + 0.55);
        const startWz = s0.wz + Math.sin(initApproachYaw) * (ARM_STANDOFF + 0.55);
        const startWy = meadowY(startWx, startWz);
        r.position.set(startWx, startWy, startWz);
        r.rotation.y = initApproachYaw;
        enableShadows(r, true, true);
        scene.add(r);

        const rp = {
          slotIdx: idx,
          pad,
          rollout,
          root: r,
          chassisTilt,
          wheelL,
          wheelR: wheelRGroup,
          wheelR_m: wheelR,
          halfTrack,
          axleY,
          mountH,
          panPivot,
          shoulderPivot,
          elbowPivot,
          wristFlexPivot,
          movingJawPivot,
          jawTipNode,
          stipeObjs,
          meadowY,
          // Live differential-drive & choreography state (zero allocations per frame!)
          wx: startWx,
          wy: startWy,
          wz: startWz,
          yaw: initApproachYaw,
          v: 0,
          omega: 0,
          prevV: 0,
          distTraveled: 0,
          pitchZ: 0,
          rollX: 0,
          dynPitch: 0,
          armRock: 0,
          targetIdx: 0,
          phase: pad.initPhase,
          phaseT: pad.initT,
          standX: s0.wx - Math.cos(initApproachYaw) * ARM_STANDOFF,
          standZ: s0.wz + Math.sin(initApproachYaw) * ARM_STANDOFF,
          approachYaw: initApproachYaw,
          turnGoalYaw: initApproachYaw,
          curPan: 0,
          curQ1: -0.35,
          curQ2: 1.75,
          curQ3: -0.95,
          curJaw: 0,
          debugFrozen: false,
          debugSetPhase: null,
          debugRelease: null,
        };

        // Compute stand-off position & heading for stalk index ti from current (wx, wz)
        function planTargetStalk(ti, snapAtStandoff) {
          rp.targetIdx = ti;
          const st = rp.stipeObjs[ti];
          let dx = st.wx - rp.wx;
          let dz = st.wz - rp.wz;
          if (Math.hypot(dx, dz) < 0.25) {
            dx = st.wx - rp.pad.xBase;
            dz = st.wz - rp.pad.zBase;
          }
          const ay = Math.atan2(-dz, dx);
          rp.approachYaw = ay;
          rp.standX = st.wx - Math.cos(ay) * ARM_STANDOFF;
          rp.standZ = st.wz + Math.sin(ay) * ARM_STANDOFF;
          if (snapAtStandoff) {
            rp.wx = rp.standX;
            rp.wz = rp.standZ;
            rp.wy = rp.meadowY(rp.wx, rp.wz);
            rp.yaw = ay;
          }
        }

        rp.planTargetStalk = planTargetStalk;
        // Initialize staggered poses immediately so frame 0 looks active
        if (pad.initPhase === "reach" || pad.initPhase === "clamp_cut" || pad.initPhase === "settle_aim") {
          planTargetStalk(0, true);
        } else {
          planTargetStalk(0, false);
        }

        // Deterministic QA helper to inspect any exact phase & progress (zero impact when not called)
        rp.debugSetPhase = (phaseName, progress01) => {
          rp.debugFrozen = true;
          rp.phase = phaseName;
          const st = rp.stipeObjs[rp.targetIdx];
          // Reset stalks cleanly for visual inspection
          for (let i = 0; i < rp.stipeObjs.length; i++) {
            rp.stipeObjs[i].cut = false;
            rp.stipeObjs[i].fallAngle = 0;
            rp.stipeObjs[i].fallT = 0;
            rp.stipeObjs[i].pivot.rotation.z = 0;
            rp.stipeObjs[i].pivot.position.y = rp.stipeObjs[i].wy + rp.stipeObjs[i].cutY;
            rp.stipeObjs[i].pivot.scale.set(1, 1, 1);
          }
          if (phaseName === "travel") {
            const ay = rp.approachYaw;
            rp.wx = st.wx - Math.cos(ay) * (ARM_STANDOFF + 0.45);
            rp.wz = st.wz + Math.sin(ay) * (ARM_STANDOFF + 0.45);
            rp.yaw = ay;
            rp.v = 0.34;
            rp.omega = 0.08;
            rp.phaseT = progress01;
          } else if (phaseName === "turn_next") {
            planTargetStalk(rp.targetIdx, true);
            rp.yaw = rp.approachYaw + 0.55;
            rp.v = 0;
            rp.omega = -0.82;
            rp.phaseT = progress01;
          } else {
            planTargetStalk(rp.targetIdx, true);
            rp.v = 0;
            rp.omega = 0;
            rp.phaseT = progress01;
            if (phaseName === "clamp_cut" && progress01 >= 0.42) {
              st.cut = true;
              const fallT = (progress01 - 0.42) * 1.45;
              st.fallT = fallT;
              st.fallAngle = Math.min(1.54, 0.5 * 5.2 * fallT * fallT);
              const slipU = Math.max(0, Math.min(1, (st.fallAngle - 0.45) / 1.09));
              const dropY = slipU * slipU * (st.cutY - 0.045);
              st.pivot.rotation.z = -st.fallAngle;
              st.pivot.position.y = st.wy + st.cutY - dropY;
            }
          }
          rp.wy = rp.meadowY(rp.wx, rp.wz);
          stepOutdoorRobot(rp, 0.016, 0);
        };
        rp.debugRelease = () => {
          rp.debugFrozen = false;
        };

        outdoorReplays.push(rp);
      });
    }

    // =========================================================================
    // 11. ARCHITECTURAL WALL & PARTITION COLLIDERS (ALL 6 PORTALS 100% CLEAR!)
    // =========================================================================
    // Outer Perimeter Walls (Conservatory South French Doors at x in [+7.9, +10.6] are WIDE OPEN to the garden!):
    addBoxCollider(0.1, -9.8, 25.4, 0.65); // North exterior wall (z in [-10.125, -9.475])
    addBoxCollider(-12.48, 0.0, 0.6, 19.6); // West exterior wall (x in [-12.78, -12.18])
    addBoxCollider(-2.35, 9.75, 20.5, 0.5); // South exterior wall West of French doors (x in [-12.60, +7.90])
    addBoxCollider(11.15, 9.75, 1.1, 0.5); // South exterior wall East of French doors (x in [+10.60, +11.70])
    // Low exterior terrace stone coping (leaves South steps x: 7.8..10.7 and East steps z: 6.2..8.8 wide open!)
    addBoxCollider(6.0, 11.55, 3.6, 0.36);
    addBoxCollider(12.66, 11.55, 3.92, 0.36);
    addBoxCollider(14.55, 4.88, 0.36, 2.64);
    addBoxCollider(14.55, 10.22, 0.36, 2.84);
    // East Foundry <-> Fabrication Bay partition (x = +12.4): OPEN Portal 7 at z in [-2.4, +0.4] (2.80m clear!)
    addBoxCollider(12.4, -6.0, 0.62, 7.2); // z in [-9.60, -2.40]
    addBoxCollider(12.4, 2.05, 0.62, 3.3); // z in [+0.40, +3.70]
    addBoxCollider(11.55, 6.65, 0.32, 6.2); // East Conservatory glazing (x in [+11.39, +11.71])

    // Interior West Gallery Wall (x = -4.2, thickness 0.56 -> x in [-4.48, -3.92]):
    //   OPEN Portal 1 (Gallery <-> Library):        z in [-6.2, -3.4]  (2.80m clear!)
    //   OPEN Portal 2 (Gallery <-> Screening Snug): z in [+2.2, +5.2]  (3.00m clear!)
    addBoxCollider(-4.2, -7.85, 0.56, 3.3); // z in [-9.50, -6.20]
    addBoxCollider(-4.2, -0.6, 0.56, 5.6); // z in [-3.40, +2.20]
    addBoxCollider(-4.2, 7.35, 0.56, 4.3); // z in [+5.20, +9.50]

    // Interior East Gallery Wall (x = +4.2, Crittall steel partition):
    //   OPEN Portal 3 (Gallery <-> Foundry Studio): z in [-3.6, -0.6]  (3.00m clear!)
    //   OPEN Portal 4 (Gallery <-> Conservatory):   z in [+4.6, +7.8]  (3.20m clear!)
    addBoxCollider(4.2, -6.55, 0.3, 5.9); // z in [-9.50, -3.60]
    addBoxCollider(4.2, 1.375, 0.3, 3.95); // z in [-0.60, +3.35] (Crittall bay)
    addBoxCollider(4.2, 3.975, 0.56, 1.25); // z in [+3.35, +4.60] (Cotswold stone pier)
    addBoxCollider(4.2, 8.65, 0.56, 1.7); // z in [+7.80, +9.50]

    // Interior Library <-> Screening Snug Wall (z = -0.6, thickness 0.50 -> z in [-0.85, -0.35]):
    //   OPEN Portal 5 (Library <-> Screening Snug): x in [-9.6, -6.6]  (3.00m clear!)
    addBoxCollider(-10.9, -0.6, 2.6, 0.5); // x in [-12.20, -9.60]
    addBoxCollider(-5.4, -0.6, 2.4, 0.5); // x in [-6.60, -4.20]

    // Interior Foundry Studio <-> Conservatory Wall (z = +3.6, thickness 0.52 -> z in [+3.34, +3.86]):
    //   OPEN Portal 6 (Studio <-> Conservatory):    x in [+6.8, +9.8]  (3.00m clear!)
    addBoxCollider(5.5, 3.6, 2.6, 0.52); // x in [+4.20, +6.80]
    addBoxCollider(11.1, 3.6, 2.6, 0.52); // x in [+9.80, +12.40]

    // =========================================================================
    // 12. MODULAR SCULPTED NPC SYSTEM (Main Helper + Team Leads + Sub-Agents)
    // =========================================================================
    const sharedMaterials = {
      matStone,
      matStoneDressed,
      matZinc,
      matCeilingPlaster,
      matLightOak,
      matDarkOak,
      matWalnut,
      matSnugWalnut,
      matIron,
      matBrass,
      matBrushedAlu,
      matOrangeCutter,
      matPrussian,
      matClay,
      matMoss,
      matLeather,
      studioDeskSurfaceY: 0.768,
      applyArchitecturalShading,
      maxAniso,
      addBoxCollider,
    };

    const npcs =
      window.CrozierNPCs && typeof window.CrozierNPCs.createNPCSystem === "function"
        ? window.CrozierNPCs.createNPCSystem(
            scene,
            sharedMaterials,
            T,
            registerInteractable,
            addContactShadow,
            addBoxCollider
          )
        : {
            syncThreads() {},
            syncSubagents() {},
            summonHelper() {
              return { target: [0.8, -1.2], summonedCount: 0 };
            },
            setHelperSpeaking() {
              return false;
            },
            getLeadSlots() {
              return [];
            },
            getSubagentSlots() {
              return [];
            },
            update() {},
          };

    const extraProps =
      window.CrozierExtraProps && typeof window.CrozierExtraProps.attach === "function"
        ? window.CrozierExtraProps.attach({
            scene,
            materials: sharedMaterials,
            registerInteractable,
            addContactShadow,
            addBoxCollider,
          })
        : {
            syncIntray() {},
            syncCritWall() {},
            syncConservatory() {},
            update() {},
          };

    const fabBay =
      window.CrozierFabBay && typeof window.CrozierFabBay.attach === "function"
        ? window.CrozierFabBay.attach({
            scene,
            materials: sharedMaterials,
            registerInteractable,
            addContactShadow,
            addBoxCollider,
          })
        : {
            group: null,
            syncConservatory() {},
            getBomSummary() { return null; },
            update() {},
          };

    const snugMakeover =
      window.CrozierSnugMakeover && typeof window.CrozierSnugMakeover.attach === "function"
        ? window.CrozierSnugMakeover.attach({
            scene,
            materials: sharedMaterials,
            addContactShadow,
            addBoxCollider,
            maxAniso,
          })
        : { group: null };

    // Zero-Light Warm Radial Tungsten Glow Pools & Picture-Light Wall Washes (1 single InstancedMesh draw call = 21 virtual lights!)
    if (T && typeof T.createWarmGlowPoolTexture === "function") {
      const glowPoolTex = T.createWarmGlowPoolTexture();
      const glowPoolMat = new THREE.MeshBasicMaterial({
        map: glowPoolTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.19,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      // [x, y, z, w, h, rx, ry, hex]
      const glowPools = [
        // 4 Foundry Studio desk lamps (warm 2700K tungsten pools right on oak desktops)
        [6.4 - 0.55, 0.772, -2.9 - 0.08, 1.08, 0.78, -Math.PI / 2, 0, 0xffb85c],
        [10.2 - 0.55, 0.772, -2.9 - 0.08, 1.08, 0.78, -Math.PI / 2, 0, 0xffb85c],
        [6.6 - 0.55, 0.772, 0.6 - 0.08, 1.08, 0.78, -Math.PI / 2, 0, 0xffb85c],
        [10.2 - 0.55, 0.772, 0.6 - 0.08, 1.08, 0.78, -Math.PI / 2, 0, 0xffb85c],
        // 2 Foundry Studio communal oak drafting bench task pools
        [6.85, 0.799, -8.08, 1.55, 0.84, -Math.PI / 2, 0, 0xffc272],
        [9.85, 0.799, -8.08, 1.55, 0.84, -Math.PI / 2, 0, 0xffc272],
        // Library sculpted oak reading table under brass lamp
        [-7.34, 0.795, -5.06, 1.38, 0.96, -Math.PI / 2, 0, 0xffcc7e],
        // 3 Botanical Gallery museum plinth tops (soft warm gallery spot wash)
        [-3.15, 0.948, -7.5, 1.04, 1.04, -Math.PI / 2, 0, 0xffe0a4],
        [-3.15, 0.948, -1.2, 1.04, 1.04, -Math.PI / 2, 0, 0xffe0a4],
        [-3.15, 0.948, 1.0, 1.04, 1.04, -Math.PI / 2, 0, 0xffe0a4],
        // Fabrication Bay: 3D Celery Trials & Arm-Ghost Bench + Arbiter PCB Inspection Bench
        [15.25, 0.873, -4.15, 1.18, 0.72, -Math.PI / 2, 0, 0xffe0aa],
        [17.65, 0.903, -1.6, 0.88, 1.75, -Math.PI / 2, 0, 0xffe0ad],
        // Gallery West wall warm picture-light downward washes (facing +X)
        [-3.905, 2.75, -8.45, 1.25, 1.45, 0, Math.PI / 2, 0xffd28c],
        [-3.905, 2.58, -7.08, 1.15, 1.35, 0, Math.PI / 2, 0xffd28c],
        [-3.905, 2.78, -2.45, 1.32, 1.5, 0, Math.PI / 2, 0xffd28c],
        [-3.905, 2.6, -1.1, 1.25, 1.45, 0, Math.PI / 2, 0xffd28c],
        [-3.905, 2.8, 0.28, 1.22, 1.42, 0, Math.PI / 2, 0xffd28c],
        [-3.905, 2.55, 1.48, 1.2, 1.38, 0, Math.PI / 2, 0xffd28c],
        // Entrance Masterpiece Shrine warm golden picture-light halo (facing +X)
        [-3.905, 2.52, 7.25, 2.05, 2.35, 0, Math.PI / 2, 0xffcb78],
        // Screening Snug warm amber upper cove wash over slatted walnut wall (facing +X)
        [-12.04, 2.96, 4.4, 6.2, 1.35, 0, Math.PI / 2, 0xffa84c],
        [-12.04, 2.96, 4.4, 3.6, 0.85, 0, Math.PI / 2, 0xffbd68],
      ];
      const glowIM = new THREE.InstancedMesh(_staticPlaneGeo, glowPoolMat, glowPools.length);
      glowIM.castShadow = false;
      glowIM.receiveShadow = false;
      glowIM.renderOrder = 2;
      const gDummy = new THREE.Object3D();
      const gCol = new THREE.Color();
      glowPools.forEach(([gx, gy, gz, gw, gh, rx, ry, hex], idx) => {
        gDummy.position.set(gx, gy, gz);
        gDummy.rotation.set(rx, ry, 0);
        gDummy.scale.set(gw, gh, 1);
        gDummy.updateMatrix();
        glowIM.setMatrixAt(idx, gDummy.matrix);
        gCol.setHex(hex);
        glowIM.setColorAt(idx, gCol);
      });
      glowIM.instanceMatrix.needsUpdate = true;
      if (glowIM.instanceColor) glowIM.instanceColor.needsUpdate = true;
      glowIM.computeBoundingSphere();
      scene.add(glowIM);
    }

    // Flush all batched static InstancedMeshes and bake the initial frame-0 static shadow map!
    flushStaticBatches();
    markShadowDirtyImmediate();

    // =========================================================================
    // 13. ROOM ZONE DETECTOR, ANIMATION UPDATE TICK & TURNTABLE ARTWORK SYNC
    // =========================================================================
    let liveArtUrlCache = null;
    let lastTvVideoTime = -1;

    function lerp(a, b, t) {
      return a + (b - a) * t;
    }

    function getZoneAt(playerPos) {
      const px = playerPos ? playerPos.x : 0;
      const pz = playerPos ? playerPos.z : 0;

      if (pz > 9.55 || (px > 11.45 && pz > 3.65)) {
        return "Cotswold Flower Garden & Terrace";
      }
      if (pz < -9.55) {
        return "Wye Valley Meadow";
      }
      if (px < -12.2 || px > 18.7) {
        return "Wye Valley Garden Walk";
      }
      if (px < -4.2) {
        return pz <= -0.6 ? "The Crozier Library" : "Walnut Screening Snug";
      }
      if (px > 12.4) {
        return "The Fabrication Bay";
      }
      if (px > 4.2) {
        return pz <= 3.6 ? "Foundry Studio & Agent Workroom" : "Glass Conservatory & Loggia";
      }
      return "Botanical Gallery & Meadow Hall";
    }

    const atmosphere =
      window.CrozierAtmosphere && typeof window.CrozierAtmosphere.attach === "function"
        ? window.CrozierAtmosphere.attach({
            scene,
            renderer,
            skyDomeMat,
            fog: scene.fog,
            lights: {
              hemi,
              morningSun,
              coolSkyBounce,
              foundryAmberLight,
              librarySkylightFill,
              snugCoveLight,
              galleryWarmAccent,
            },
            volumetricShafts,
            outdoorWindUniform,
            getZoneAt,
            getGroundY,
          })
        : null;

    // Hoisted outdoor robot IK & locomotion steppers (ZERO per-frame allocations inside update!)
    const _ikScratch = { pan: 0, q1: -0.32, q2: 1.72, q3: -0.96 };
    const ARM_L1_U = 0.185;
    const ARM_L2_U = 0.195;
    const ARM_LTOOL_U = 0.132;
    const ARM_MOUNT_X_U = 0.315;
    const ARM_SH_DROP_U = 0.086;

    function solveIKInline(rp, targetWx, targetWy, targetWz, toolPitch, out) {
      const dxW = targetWx - rp.wx;
      const dyW = targetWy - rp.wy;
      const dzW = targetWz - rp.wz;
      const cY = Math.cos(rp.yaw);
      const sY = Math.sin(rp.yaw);
      const lx = dxW * cY - dzW * sY;
      const lz = dxW * sY + dzW * cY;
      const py0 = dyW - rp.axleY;
      const cR = Math.cos(rp.rollX);
      const sR = Math.sin(rp.rollX);
      const y1 = py0 * cR + lz * sR;
      const z1 = -py0 * sR + lz * cR;
      const cP = Math.cos(rp.pitchZ);
      const sP = Math.sin(rp.pitchZ);
      const tx = lx * cP + y1 * sP;
      const ty = -lx * sP + y1 * cP;
      const tz = z1;

      const relX = tx - ARM_MOUNT_X_U;
      const relY = ty - (rp.mountH - rp.axleY - ARM_SH_DROP_U);
      const relZ = tz;

      let pan = Math.atan2(-relZ, Math.max(0.04, relX));
      if (pan > 1.45) pan = 1.45;
      else if (pan < -1.45) pan = -1.45;

      const rStem = Math.hypot(relX, relZ);
      let rw = rStem - ARM_LTOOL_U * Math.cos(toolPitch);
      let yw = relY - ARM_LTOOL_U * Math.sin(toolPitch);

      const dMin = Math.abs(ARM_L1_U - ARM_L2_U) + 0.018;
      const dMax = ARM_L1_U + ARM_L2_U - 0.008;
      let d = Math.hypot(rw, yw);
      if (d < dMin && d > 1e-5) {
        const s = dMin / d;
        rw *= s;
        yw *= s;
        d = dMin;
      } else if (d > dMax) {
        const s = dMax / d;
        rw *= s;
        yw *= s;
        d = dMax;
      }
      let cosQ2 = (d * d - ARM_L1_U * ARM_L1_U - ARM_L2_U * ARM_L2_U) / (2 * ARM_L1_U * ARM_L2_U);
      if (cosQ2 > 1) cosQ2 = 1;
      else if (cosQ2 < -1) cosQ2 = -1;
      const q2 = Math.acos(cosQ2);
      const q1 = Math.atan2(yw, rw) - Math.atan2(ARM_L2_U * Math.sin(q2), ARM_L1_U + ARM_L2_U * Math.cos(q2));
      out.pan = pan;
      out.q1 = q1;
      out.q2 = q2;
      out.q3 = toolPitch - (q1 + q2);
    }

    function stepOutdoorRobot(rp, stepDt, elapsed) {
      const st = rp.stipeObjs[rp.targetIdx];
      const tuckPan = 0;
      const tuckQ1 = -0.58;
      const tuckQ2 = 1.95;
      const tuckQ3 = -1.25;

      let armRockTarget = 0;
      let wantPan = tuckPan;
      let wantQ1 = tuckQ1;
      let wantQ2 = tuckQ2;
      let wantQ3 = tuckQ3;
      let wantJaw = 0;

      if (!rp.debugFrozen) {
        if (rp.phase === "travel") {
          const dx = rp.standX - rp.wx;
          const dz = rp.standZ - rp.wz;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.045) {
            rp.wx = rp.standX;
            rp.wz = rp.standZ;
            rp.v = 0;
            rp.omega = 0;
            rp.phase = "settle_aim";
            rp.phaseT = 0;
          } else {
            const goalYaw = Math.atan2(-dz, dx);
            let angErr = goalYaw - rp.yaw;
            while (angErr > Math.PI) angErr -= Math.PI * 2;
            while (angErr < -Math.PI) angErr += Math.PI * 2;

            const vBrake = Math.sqrt(2 * 0.58 * dist);
            const alignFactor = Math.max(0.12, Math.cos(angErr));
            const vTarget = Math.min(0.42, vBrake) * alignFactor;
            const maxAccel = vTarget > rp.v ? 0.52 : 0.78;
            const dv = vTarget - rp.v;
            rp.v += Math.max(-maxAccel * stepDt, Math.min(maxAccel * stepDt, dv));

            const omegaTarget = Math.max(-0.88, Math.min(0.88, angErr * 2.2));
            rp.omega += (omegaTarget - rp.omega) * Math.min(1, stepDt * 5.5);

            rp.yaw += rp.omega * stepDt;
            rp.wx += Math.cos(rp.yaw) * rp.v * stepDt;
            rp.wz -= Math.sin(rp.yaw) * rp.v * stepDt;
            rp.distTraveled += Math.abs(rp.v) * stepDt;
          }
        } else if (rp.phase === "settle_aim") {
          rp.v += (0 - rp.v) * Math.min(1, stepDt * 9.0);
          const aimYaw = Math.atan2(-(st.wz - rp.wz), st.wx - rp.wx);
          let aimErr = aimYaw - rp.yaw;
          while (aimErr > Math.PI) aimErr -= Math.PI * 2;
          while (aimErr < -Math.PI) aimErr += Math.PI * 2;
          rp.omega = Math.max(-0.55, Math.min(0.55, aimErr * 3.0));
          rp.yaw += rp.omega * stepDt;
          rp.phaseT += stepDt / 0.95;
          if (rp.phaseT >= 1) {
            rp.omega = 0;
            rp.phase = "reach";
            rp.phaseT = 0;
          }
        } else if (rp.phase === "reach") {
          rp.v = 0;
          rp.omega = 0;
          rp.phaseT += stepDt / 1.35;
          if (rp.phaseT >= 1) {
            rp.phase = "clamp_cut";
            rp.phaseT = 0;
          }
        } else if (rp.phase === "clamp_cut") {
          rp.v = 0;
          rp.omega = 0;
          rp.phaseT += stepDt / 1.15;
          if (rp.phaseT >= 0.42 && !st.cut) {
            st.cut = true;
            st.fallT = 0;
            st.fallAngle = 0;
          }
          if (rp.phaseT >= 1) {
            rp.phase = "retract";
            rp.phaseT = 0;
          }
        } else if (rp.phase === "retract") {
          rp.v = 0;
          rp.omega = 0;
          rp.phaseT += stepDt / 1.25;
          if (rp.phaseT >= 1) {
            const nextIdx = (rp.targetIdx + 1) % rp.stipeObjs.length;
            if (nextIdx === 0) {
              for (let k = 0; k < rp.stipeObjs.length; k++) {
                rp.stipeObjs[k].cut = false;
                rp.stipeObjs[k].fallAngle = 0;
                rp.stipeObjs[k].fallT = 0;
                rp.stipeObjs[k].regrowT = 0;
              }
            }
            rp.planTargetStalk(nextIdx, false);
            rp.turnGoalYaw = Math.atan2(-(rp.standZ - rp.wz), rp.standX - rp.wx);
            rp.phase = "turn_next";
            rp.phaseT = 0;
          }
        } else if (rp.phase === "turn_next") {
          rp.v = 0;
          let err = rp.turnGoalYaw - rp.yaw;
          while (err > Math.PI) err -= Math.PI * 2;
          while (err < -Math.PI) err += Math.PI * 2;
          if (Math.abs(err) < 0.14) {
            rp.omega = 0;
            rp.phase = "travel";
            rp.phaseT = 0;
          } else {
            const wMax = Math.min(0.92, Math.sqrt(2 * 1.15 * Math.abs(err)) + 0.12);
            const wTarget = err > 0 ? wMax : -wMax;
            rp.omega += (wTarget - rp.omega) * Math.min(1, stepDt * 5.2);
            rp.yaw += rp.omega * stepDt;
          }
        }
      }

      // Ground height & 4-point meadow slope sampling
      rp.wy = rp.meadowY(rp.wx, rp.wz);
      const cY = Math.cos(rp.yaw);
      const sY = Math.sin(rp.yaw);
      const hF = rp.meadowY(rp.wx + cY * 0.34, rp.wz - sY * 0.34);
      const hB = rp.meadowY(rp.wx - cY * 0.34, rp.wz + sY * 0.34);
      const hR = rp.meadowY(rp.wx + sY * 0.30, rp.wz + cY * 0.30);
      const hL = rp.meadowY(rp.wx - sY * 0.30, rp.wz - cY * 0.30);
      const slopePitch = Math.atan2(hF - hB, 0.68);
      const slopeRoll = Math.atan2(hL - hR, 0.60);

      // Dynamic chassis squat on accel / nose-dip on braking + subtle grass undulation
      const accel = (rp.v - rp.prevV) / stepDt;
      rp.prevV = rp.v;
      const clampedAccel = Math.max(-1.4, Math.min(1.4, accel));
      rp.dynPitch += (clampedAccel * 0.032 - rp.dynPitch) * Math.min(1, stepDt * 7.5);
      const speedFrac = Math.min(1, Math.abs(rp.v) / 0.42);
      const turfBob = Math.sin(rp.distTraveled * 9.5) * 0.008 * speedFrac;

      rp.pitchZ = slopePitch + rp.dynPitch + rp.armRock + turfBob;
      rp.rollX = slopeRoll + Math.cos(rp.distTraveled * 7.2) * 0.006 * speedFrac;

      const cStX = st.wx;
      const cStY = st.wy + st.cutY;
      const cStZ = st.wz;
      const hoverX = cStX - cY * 0.075;
      const hoverY = cStY + 0.115;
      const hoverZ = cStZ + sY * 0.075;

      if (rp.phase === "travel" || rp.phase === "turn_next") {
        wantPan = tuckPan;
        wantQ1 = tuckQ1 + Math.sin(rp.distTraveled * 6.0) * 0.018 * speedFrac;
        wantQ2 = tuckQ2;
        wantQ3 = tuckQ3;
        wantJaw = 0;
        armRockTarget = 0;
      } else if (rp.phase === "settle_aim") {
        const u = rp.phaseT <= 0 ? 0 : rp.phaseT >= 1 ? 1 : rp.phaseT;
        const e = u * u * (3 - 2 * u);
        solveIKInline(rp, hoverX, hoverY, hoverZ, -0.05, _ikScratch);
        wantPan = tuckPan + (_ikScratch.pan - tuckPan) * e;
        wantQ1 = tuckQ1 + (_ikScratch.q1 - tuckQ1) * e * 0.65;
        wantQ2 = tuckQ2 + (_ikScratch.q2 - tuckQ2) * e * 0.65;
        wantQ3 = tuckQ3 + (_ikScratch.q3 - tuckQ3) * e * 0.65;
        wantJaw = e * 0.85;
        armRockTarget = -0.006 * e;
      } else if (rp.phase === "reach") {
        const u = rp.phaseT <= 0 ? 0 : rp.phaseT >= 1 ? 1 : rp.phaseT;
        const e = u * u * u * (u * (u * 6 - 15) + 10);
        const tx = hoverX + (cStX - hoverX) * e;
        const ty = hoverY + (cStY - hoverY) * Math.min(1, e * 1.15);
        const tz = hoverZ + (cStZ - hoverZ) * e;
        solveIKInline(rp, tx, ty, tz, 0, _ikScratch);
        wantPan = _ikScratch.pan;
        wantQ1 = _ikScratch.q1;
        wantQ2 = _ikScratch.q2;
        wantQ3 = _ikScratch.q3;
        wantJaw = 1.0;
        armRockTarget = -0.014 * e;
      } else if (rp.phase === "clamp_cut") {
        const u = rp.phaseT <= 0 ? 0 : rp.phaseT >= 1 ? 1 : rp.phaseT;
        const seatPush = u < 0.22 ? (u / 0.22) * 0.008 : 0.008;
        solveIKInline(rp, cStX + cY * seatPush, cStY, cStZ - sY * seatPush, 0, _ikScratch);
        wantPan = _ikScratch.pan;
        wantQ1 = _ikScratch.q1;
        wantQ2 = _ikScratch.q2;
        wantQ3 = _ikScratch.q3;
        if (u < 0.22) {
          wantJaw = 1.0;
          armRockTarget = -0.016;
        } else if (u < 0.52) {
          const c = (u - 0.22) / 0.30;
          wantJaw = 1.0 - c * c * (3 - 2 * c);
          armRockTarget = -0.016 + 0.012 * Math.sin(c * Math.PI);
        } else {
          wantJaw = 0.0;
          armRockTarget = -0.010;
        }
      } else if (rp.phase === "retract") {
        const u = rp.phaseT <= 0 ? 0 : rp.phaseT >= 1 ? 1 : rp.phaseT;
        if (u < 0.45) {
          const l = u / 0.45;
          const e = l * l * (3 - 2 * l);
          const tx = cStX - cY * (0.065 * e);
          const ty = cStY + 0.165 * e;
          const tz = cStZ + sY * (0.065 * e);
          solveIKInline(rp, tx, ty, tz, -0.08 * e, _ikScratch);
          wantPan = _ikScratch.pan;
          wantQ1 = _ikScratch.q1;
          wantQ2 = _ikScratch.q2;
          wantQ3 = _ikScratch.q3;
          wantJaw = 0.40 * Math.sin(l * Math.PI);
          armRockTarget = -0.010 * (1 - e);
        } else {
          const f = (u - 0.45) / 0.55;
          const e = f * f * f * (f * (f * 6 - 15) + 10);
          solveIKInline(rp, cStX - cY * 0.065, cStY + 0.165, cStZ + sY * 0.065, -0.08, _ikScratch);
          wantPan = _ikScratch.pan + (tuckPan - _ikScratch.pan) * e;
          wantQ1 = _ikScratch.q1 + (tuckQ1 - _ikScratch.q1) * e;
          wantQ2 = _ikScratch.q2 + (tuckQ2 - _ikScratch.q2) * e;
          wantQ3 = _ikScratch.q3 + (tuckQ3 - _ikScratch.q3) * e;
          wantJaw = 0;
          armRockTarget = 0;
        }
      }

      rp.armRock += (armRockTarget - rp.armRock) * Math.min(1, stepDt * 9.0);
      if (rp.debugFrozen) {
        rp.curPan = wantPan;
        rp.curQ1 = wantQ1;
        rp.curQ2 = wantQ2;
        rp.curQ3 = wantQ3;
        rp.curJaw = wantJaw;
      } else {
        const jAlpha = Math.min(1, stepDt * 13.0);
        rp.curPan += (wantPan - rp.curPan) * jAlpha;
        rp.curQ1 += (wantQ1 - rp.curQ1) * jAlpha;
        rp.curQ2 += (wantQ2 - rp.curQ2) * jAlpha;
        rp.curQ3 += (wantQ3 - rp.curQ3) * jAlpha;
        rp.curJaw += (wantJaw - rp.curJaw) * Math.min(1, stepDt * 18.0);
      }

      rp.root.position.set(rp.wx, rp.wy, rp.wz);
      rp.root.rotation.y = rp.yaw;
      rp.chassisTilt.rotation.set(rp.rollX, 0, rp.pitchZ);

      const vL = rp.v - rp.omega * rp.halfTrack;
      const vR = rp.v + rp.omega * rp.halfTrack;
      rp.wheelL.rotation.z -= (vL * stepDt) / rp.wheelR_m;
      rp.wheelR.rotation.z -= (vR * stepDt) / rp.wheelR_m;

      rp.panPivot.rotation.y = rp.curPan;
      rp.shoulderPivot.rotation.z = rp.curQ1;
      rp.elbowPivot.rotation.z = rp.curQ2;
      rp.wristFlexPivot.rotation.z = rp.curQ3;
      rp.movingJawPivot.rotation.y = -0.05 + rp.curJaw * 0.83;

      if (!rp.debugFrozen) {
        for (let si = 0; si < rp.stipeObjs.length; si++) {
          const sObj = rp.stipeObjs[si];
          if (sObj.cut) {
            sObj.fallT += stepDt;
            const rawAng = 0.5 * 5.2 * sObj.fallT * sObj.fallT;
            if (rawAng < 1.54) {
              sObj.fallAngle = rawAng;
            } else {
              const settleT = sObj.fallT - Math.sqrt((2 * 1.54) / 5.2);
              sObj.fallAngle = 1.54 - Math.abs(Math.sin(settleT * 9.5)) * 0.055 * Math.exp(-settleT * 5.5);
            }
            // Severed butt slides cleanly off the stub lip and settles down into the meadow grass!
            const slipU = Math.max(0, Math.min(1, (sObj.fallAngle - 0.45) / 1.09));
            const dropY = slipU * slipU * (sObj.cutY - 0.045);
            sObj.pivot.rotation.z = -sObj.fallAngle;
            sObj.pivot.position.y = sObj.wy + sObj.cutY - dropY;
            sObj.pivot.scale.set(1, 1, 1);
          } else {
            if (sObj.regrowT < 1) {
              sObj.regrowT = Math.min(1, sObj.regrowT + stepDt * 1.4);
              const g = sObj.regrowT * sObj.regrowT * (3 - 2 * sObj.regrowT);
              sObj.pivot.scale.set(g, g, g);
            }
            sObj.pivot.rotation.z = Math.sin(elapsed * 1.6 + rp.slotIdx * 1.3 + si * 2.1) * 0.028;
            sObj.pivot.position.y = sObj.wy + sObj.cutY;
          }
        }
      }
    }

    function update(dt, elapsed, playerPos, audioState, playerMotion) {
      // 1. Museum & Workbench plinth robots subtle heroic motion
      if (animatedMuseumRobots.mk0 && animatedMuseumRobots.mk0.turntableGroup) {
        animatedMuseumRobots.mk0.turntableGroup.rotation.y = Math.sin(elapsed * 0.24) * 0.2;
      }
      if (animatedMuseumRobots.benchArm && animatedMuseumRobots.benchArm.turret) {
        const b = animatedMuseumRobots.benchArm;
        b.turret.rotation.y = Math.sin(elapsed * 0.55) * 0.45;
        b.shoulder.rotation.z = 0.18 + Math.sin(elapsed * 0.8) * 0.12;
        b.elbow.rotation.z = -0.45 + Math.cos(elapsed * 0.8) * 0.14;
      }
      if (animatedMuseumRobots.crozier1 && animatedMuseumRobots.crozier1.turntableGroup) {
        animatedMuseumRobots.crozier1.turntableGroup.rotation.y = Math.sin(elapsed * 0.22) * 0.18;
      }

      // 2. Walnut Turntable 33⅓ RPM platter spin, smooth S-tonearm & warm vacuum-tube shimmer
      const isPlaying = Boolean(audioState && audioState.playing);
      if (turntableRig.platterGroup && isPlaying) {
        turntableRig.platterGroup.rotation.y -= dt * 3.49;
      }
      if (turntableRig.tonearmPivot) {
        const targetYaw = isPlaying ? 0.54 : 0.0;
        const targetPitch = isPlaying ? -0.025 : 0.055;
        const damp = Math.min(1, dt * 6.5);
        turntableRig.tonearmPivot.rotation.y += (targetYaw - turntableRig.tonearmPivot.rotation.y) * damp;
        turntableRig.tonearmPivot.rotation.x += (targetPitch - turntableRig.tonearmPivot.rotation.x) * damp;
      }
      if (turntableRig.ledMat) {
        turntableRig.ledMat.color.setHex(isPlaying ? 0x4ae07e : 0xffa63d);
      }
      if (turntableRig.tubeGlows.length) {
        const pulse = 0.88 + Math.sin(elapsed * 2.8) * 0.12;
        const baseR = (isPlaying ? 1.0 : 0.82) * pulse;
        const baseG = isPlaying ? 0.58 : 0.44;
        for (let i = 0; i < turntableRig.tubeGlows.length; i++) {
          const r = Math.min(1, baseR);
          const g = Math.min(1, baseG * (0.94 + Math.sin(elapsed * 3.2 + i) * 0.06));
          turntableRig.tubeGlows[i].color.setRGB(r, g, 0.18);
        }
      }

      // 3. Barn TV VideoTexture frame refresh ONLY when playing a new frame & near the Screening Snug
      if (tvState && tvState.videoEl && !tvState.videoEl.paused && tvState.videoEl.readyState >= 2) {
        const curT = tvState.videoEl.currentTime;
        const nearSnug = !playerPos || (playerPos.x < -1.5 && playerPos.z > -2.5);
        if (nearSnug && curT !== lastTvVideoTime) {
          lastTvVideoTime = curT;
          tvState.videoTex.needsUpdate = true;
        }
      }

      // 4. GPU-animated drifting dust motes, volumetric sun shafts & outdoor wind (zero CPU buffer uploads!)
      dustTimeUniform.value = elapsed;
      shaftTimeUniform.value = elapsed;
      outdoorWindUniform.value = elapsed;

      // 5. Fallback potted fern sway (pruning any fallback detached after GLTF replacement)
      for (let i = swayingFronds.length - 1; i >= 0; i--) {
        const f = swayingFronds[i];
        if (!f.obj.parent || !f.obj.parent.parent) {
          swayingFronds.splice(i, 1);
          continue;
        }
        f.obj.rotation.z = Math.sin(elapsed * 1.25 + f.phase) * (f.amp || 0.04);
      }

      // 6. Natural Differential-Drive Field Locomotion & Analytical Inverted SO-101 IK (ZERO per-frame allocations!)
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      for (let idx = 0; idx < outdoorReplays.length; idx++) {
        const rp = outdoorReplays[idx];
        if (!rp.debugFrozen) stepOutdoorRobot(rp, safeDt, elapsed);
      }

      // 7. Modular Sculpted NPCs
      if (npcs && typeof npcs.update === "function") {
        npcs.update(dt, elapsed, playerPos);
      }

      // 8. Extra Tactile 3D Props (Walnut Wireless Radio, In-Tray, Crit Wall, Conservatory Easel)
      if (extraProps && typeof extraProps.update === "function") {
        extraProps.update(dt, elapsed, window.CrozierRadio ? window.CrozierRadio.getState() : null);
      }

      // 9. Safe Room-Zone Visibility Culling & Fabrication Bay live kinematic stations
      const inWestWing = Boolean(playerPos && playerPos.x < -4.6 && playerPos.z > -9.6 && playerPos.z < 9.6);
      const inFabBay = Boolean(playerPos && playerPos.x > 12.6);
      if (fabBay && fabBay.group) {
        fabBay.group.visible = !inWestWing;
      }
      if (snugMakeover && snugMakeover.group) {
        snugMakeover.group.visible = !inFabBay;
      }
      if (fabBay && typeof fabBay.update === "function" && !inWestWing) {
        fabBay.update(dt, elapsed, playerPos);
      }

      // 10. Living Wye Valley Atmosphere, Weather Moods & Outdoor Wildlife
      if (atmosphere && typeof atmosphere.update === "function") {
        atmosphere.update(dt, elapsed, playerPos);
      }

      // 11. Demand-Driven Live Dynamic Shadows (zero steady-state idle cost; smooth when Helper/Sam moves or sits!)
      if (renderer && renderer.shadowMap && activeQualityMode !== "performance" && morningSun.intensity > 0.15) {
        const helperMoving = Boolean(npcs && typeof npcs.isHelperWalking === "function" && npcs.isHelperWalking());
        let playerActive = Boolean(playerMotion && playerMotion.shadowActive);
        if (playerPos) {
          const pd = Math.hypot(
            playerPos.x - lastShadowPlayerX,
            playerPos.y - lastShadowPlayerY,
            playerPos.z - lastShadowPlayerZ
          );
          if (pd > 0.0025) {
            playerActive = true;
            lastShadowPlayerX = playerPos.x;
            lastShadowPlayerY = playerPos.y;
            lastShadowPlayerZ = playerPos.z;
          }
        }
        const dynamicActorMoving = helperMoving || playerActive;
        const viewingOutdoorRobots = Boolean(playerPos && playerPos.z < -8.0);
        const interval = dynamicActorMoving ? 0.066 : viewingOutdoorRobots ? 0.11 : 0;
        if (interval > 0) {
          dynamicShadowAccum += safeDt;
          if (dynamicShadowAccum >= interval) {
            dynamicShadowAccum = 0;
            renderer.shadowMap.needsUpdate = true;
          }
          wasDynamicShadowMoving = dynamicActorMoving;
        } else if (wasDynamicShadowMoving) {
          // One final crisp shadow bake when Helper / Sam settles into place
          wasDynamicShadowMoving = false;
          dynamicShadowAccum = 0;
          renderer.shadowMap.needsUpdate = true;
        }
      }
    }

    let activeQualityMode = "studio";
    let dynamicShadowAccum = 0;
    let wasDynamicShadowMoving = false;
    let lastShadowPlayerX = NaN;
    let lastShadowPlayerY = NaN;
    let lastShadowPlayerZ = NaN;

    let liveSleeveDynTex = null;
    let liveVinylDynTex = null;

    function isLiveArtUrl(url) {
      return (
        typeof url === "string" &&
        url.length > 0 &&
        (url.startsWith("data:image/") ||
          url.startsWith("/media/") ||
          url.startsWith("./") ||
          url.startsWith("http://") ||
          url.startsWith("https://"))
      );
    }

    function syncRecordArtwork(recIndex, recordObj, liveArtUrl = null) {
      if (isLiveArtUrl(liveArtUrl)) {
        if (liveArtUrl !== liveArtUrlCache) {
          liveArtUrlCache = liveArtUrl;
          const reqUrl = liveArtUrl;
          T.createLiveAlbumCoverTexture(
            reqUrl,
            (sleeveTex, vinylTex) => {
              if (liveArtUrlCache !== reqUrl) {
                sleeveTex.dispose();
                vinylTex.dispose();
                return;
              }
              if (turntableRig.leaningSleeveMat) {
                turntableRig.leaningSleeveMat.map = sleeveTex;
                turntableRig.leaningSleeveMat.needsUpdate = true;
              }
              if (turntableRig.vinylMat) {
                turntableRig.vinylMat.map = vinylTex;
                turntableRig.vinylMat.needsUpdate = true;
              }
              if (liveSleeveDynTex && liveSleeveDynTex !== sleeveTex) liveSleeveDynTex.dispose();
              if (liveVinylDynTex && liveVinylDynTex !== vinylTex) liveVinylDynTex.dispose();
              liveSleeveDynTex = sleeveTex;
              liveVinylDynTex = vinylTex;
            },
            () => {
              if (liveArtUrlCache === reqUrl) liveArtUrlCache = null;
            }
          );
        }
      } else {
        liveArtUrlCache = null;
        const cov = albumCovers[recIndex % albumCovers.length];
        if (turntableRig.leaningSleeveMat && cov) {
          turntableRig.leaningSleeveMat.map = cov.texture;
          turntableRig.leaningSleeveMat.needsUpdate = true;
        }
        if (turntableRig.vinylMat && recordObj) {
          const fallbackVinyl = T.createVinylDiscTexture(recordObj.labelColor, recordObj.accentColor);
          turntableRig.vinylMat.map = fallbackVinyl;
          turntableRig.vinylMat.needsUpdate = true;
          if (liveVinylDynTex && liveVinylDynTex !== fallbackVinyl) liveVinylDynTex.dispose();
          liveVinylDynTex = fallbackVinyl;
        }
        if (liveSleeveDynTex) {
          liveSleeveDynTex.dispose();
          liveSleeveDynTex = null;
        }
      }
      turntableRig.crateSleeves.forEach((lp, i) => {
        lp.position.y = i === recIndex ? 0.24 : 0.2;
      });
    }

    function setQualityMode(mode) {
      activeQualityMode = String(mode || "studio").toLowerCase();
      const showShafts = activeQualityMode !== "performance";
      for (let i = 0; i < volumetricShafts.length; i++) {
        volumetricShafts[i].visible = showShafts;
      }
      if (atmosphere && typeof atmosphere.setQualityMode === "function") {
        atmosphere.setQualityMode(activeQualityMode);
      }
      if (renderer && renderer.shadowMap) {
        renderer.shadowMap.needsUpdate = true;
      }
    }

    return {
      interactables,
      colliders,
      seats,
      artworks,
      albumCovers,
      tvState,
      bookshelf,
      workbench,
      npcs,
      extraProps,
      fabBay,
      atmosphere,
      crozierMuseum,
      outdoorReplays,
      rolloutsPayload,
      plinth3Meta: plinth3.interactMeta,
      update,
      setQualityMode,
      syncRecordArtwork,
      getZoneAt,
      getGroundY,
      setAtmosphereMood: (id, opts) => (atmosphere ? atmosphere.setMood(id, opts) : null),
      getAtmosphereMood: () => (atmosphere ? atmosphere.getMood() : null),
      cycleAtmosphereMood: (opts) => (atmosphere ? atmosphere.cycleMood(opts) : null),
    };
  }

  window.buildCrozierWorld = buildCrozierWorld;
})();
