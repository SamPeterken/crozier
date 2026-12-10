// Crozier House — Monumental Entrance Masterpiece Shrine
// Places Sam's founding artwork on the West Gallery South Pier (immediately left as you
// enter through the main South oak doors) in an audacious 24k Baroque gold frame twice
// the size of the salon plates, flanked by two classical Carrara marble statues pointing
// upward at it in awe, complete with crimson velvet stanchion rope and museum spotlighting.
(function () {
  function createBaroqueGoldPBR(T) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");

    const hc = document.createElement("canvas");
    hc.width = 512;
    hc.height = 512;
    const hctx = hc.getContext("2d");

    // Rich warm 24k burnished gold gradient base with antique recessed crevices
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, "#efd066");
    grad.addColorStop(0.25, "#f8db7a");
    grad.addColorStop(0.5, "#c98f22");
    grad.addColorStop(0.75, "#f2ce60");
    grad.addColorStop(1, "#b87f18");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    hctx.fillStyle = "#565656";
    hctx.fillRect(0, 0, 512, 512);

    // Chased Baroque acanthus & rosette damask relief pattern (albedo + crisp height for tangent normal map!)
    ctx.lineCap = "round";
    hctx.lineCap = "round";
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 64) {
        const cx = x + 32;
        const cy = y + 32;

        ctx.strokeStyle = "rgba(92, 54, 6, 0.42)";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, 21, 0, Math.PI * 2);
        ctx.stroke();

        hctx.strokeStyle = "#262626";
        hctx.lineWidth = 6;
        hctx.beginPath();
        hctx.arc(cx, cy, 21, 0, Math.PI * 2);
        hctx.stroke();

        ctx.strokeStyle = "rgba(255, 244, 184, 0.62)";
        ctx.lineWidth = 3.2;
        hctx.strokeStyle = "#dadada";
        hctx.lineWidth = 4;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
          ctx.quadraticCurveTo(
            cx + Math.cos(a + 0.35) * 18,
            cy + Math.sin(a + 0.35) * 18,
            cx + Math.cos(a) * 24,
            cy + Math.sin(a) * 24
          );
          ctx.stroke();

          hctx.beginPath();
          hctx.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
          hctx.quadraticCurveTo(
            cx + Math.cos(a + 0.35) * 18,
            cy + Math.sin(a + 0.35) * 18,
            cx + Math.cos(a) * 24,
            cy + Math.sin(a) * 24
          );
          hctx.stroke();
        }

        ctx.fillStyle = "#fff1a8";
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        hctx.fillStyle = "#ffffff";
        hctx.beginPath();
        hctx.arc(cx, cy, 6, 0, Math.PI * 2);
        hctx.fill();
      }
    }

    ctx.strokeStyle = "rgba(255, 248, 210, 0.14)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 64; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 8);
      ctx.lineTo(512, i * 8 + 4);
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(c);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 3);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;

    const normalMap =
      T && typeof T.makeNormalFromHeight === "function"
        ? T.makeNormalFromHeight(hc, 2.8, 3, 3)
        : null;
    return { map, normalMap };
  }

  function createCarraraMarbleTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");

    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, "#f5f1ea");
    grad.addColorStop(0.5, "#ece6dc");
    grad.addColorStop(1, "#f3eee6");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 38; i++) {
      const rx = rand() * 512;
      const ry = rand() * 512;
      const rad = 35 + rand() * 85;
      const rg = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
      rg.addColorStop(0, "rgba(182, 174, 162, 0.14)");
      rg.addColorStop(1, "rgba(182, 174, 162, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let v = 0; v < 18; v++) {
      let vx = rand() * 512;
      let vy = rand() * 512;
      ctx.strokeStyle =
        v % 4 === 0 ? "rgba(130, 124, 118, 0.22)" : "rgba(162, 154, 144, 0.15)";
      ctx.lineWidth = v % 4 === 0 ? 2.4 : 1.1;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 14; s++) {
        vx += 18 + rand() * 24;
        vy += (rand() - 0.35) * 30;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function makeTube(points, radius, mat, tubularSegments = 20, radialSegments = 10) {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))
    );
    const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function buildClassicalPedestal(matMarble, matGold24k, matGoldAntique, plaqueTitle, plaqueSub, T) {
    const g = new THREE.Group();

    // Stepped classical plinth base (bevelled Attic profile, total height 1.18m!)
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.085, 0.56), matMarble);
    base1.position.y = 0.0425;
    const goldFoot = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.024, 0.51), matGold24k);
    goldFoot.position.y = 0.095;
    const base2 = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.085, 0.47), matMarble);
    base2.position.y = 0.148;
    const base3 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.42), matMarble);
    base3.position.y = 0.21;
    g.add(base1, goldFoot, base2, base3);

    // Sculpted Lathe Attic base moulding (scotia + twin tori)
    const lowerTorus = new THREE.Mesh(new THREE.TorusGeometry(0.188, 0.028, 12, 28), matMarble);
    lowerTorus.rotation.x = Math.PI / 2;
    lowerTorus.position.y = 0.255;
    const goldFillet = new THREE.Mesh(new THREE.TorusGeometry(0.174, 0.014, 10, 28), matGoldAntique);
    goldFillet.rotation.x = Math.PI / 2;
    goldFillet.position.y = 0.285;
    g.add(lowerTorus, goldFillet);

    // Tall 16-flute carved Doric/Corinthian Statuario marble shaft
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.182, 0.72, 24), matMarble);
    drum.position.y = 0.65;
    g.add(drum);

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const isGold = i % 4 === 0;
      const flute = new THREE.Mesh(
        new THREE.CylinderGeometry(isGold ? 0.010 : 0.014, isGold ? 0.012 : 0.017, 0.68, 8),
        isGold ? matGoldAntique : matMarble
      );
      const r = 0.168;
      flute.position.set(Math.cos(a) * r, 0.65, Math.sin(a) * r);
      g.add(flute);
    }

    // Classical echinus necking, gilded astragal, Ionic corner volutes & double marble abacus
    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.021, 10, 28), matGold24k);
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.y = 1.02;
    const capFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.165, 0.095, 24), matMarble);
    capFlare.position.y = 1.068;
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2 + Math.PI / 4;
      const vol = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.012, 8, 16), matGold24k);
      vol.position.set(Math.cos(a) * 0.215, 1.095, Math.sin(a) * 0.215);
      vol.rotation.y = -a;
      g.add(vol);
    }
    const abacus = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.056, 0.49), matMarble);
    abacus.position.y = 1.14;
    const abacusTrim = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.018, 0.51), matGold24k);
    abacusTrim.position.y = 1.174;
    // Turned marble sculpture socle crowning the abacus
    const socle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.185, 0.038, 24), matMarble);
    socle.position.y = 1.202;
    g.add(neckRing, capFlare, abacus, abacusTrim, socle);

    if (T && typeof T.createBrassPlaqueTexture === "function") {
      const pTex = T.createBrassPlaqueTexture(plaqueTitle, plaqueSub);
      const pMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.084, 0.018),
        new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.26, metalness: 0.82 })
      );
      pMesh.position.set(0, 0.65, 0.186);
      g.add(pMesh);
    }

    return g;
  }

  let _marbleBustTemplatePromise = null;
  function loadClassicalMarbleBustTemplate() {
    if (_marbleBustTemplatePromise) return _marbleBustTemplatePromise;
    _marbleBustTemplatePromise = new Promise((resolve) => {
      const manifest = window.CROZIER_ASSET_MANIFEST;
      const url =
        (manifest && manifest.models && manifest.models.marbleBust) ||
        "./assets/models/marble_bust_01/marble_bust_01_1k.gltf";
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
    return _marbleBustTemplatePromise;
  }

  function mountPhotogrammetryMarbleBust(hostGroup, side, matMarble, matGold24k, enableShadows) {
    // Minimal classical bust silhouette placeholder while the local 1K GLTF decodes (<15ms)
    const fallback = new THREE.Group();
    const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.14, 18), matMarble);
    fBase.position.y = 0.07;
    const fTorso = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), matMarble);
    fTorso.scale.set(1.15, 1.1, 0.82);
    fTorso.position.y = 0.34;
    const fHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 14), matMarble);
    fHead.scale.set(0.86, 1.15, 0.94);
    fHead.position.y = 0.66;
    fallback.add(fBase, fTorso, fHead);
    hostGroup.add(fallback);

    loadClassicalMarbleBustTemplate().then((template) => {
      if (!template) return;
      const clone = template.clone(true);
      clone.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(clone);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const targetH = 0.94; // Grand museum classical marble bust atop the 1.22m fluted pedestal (~2.16m total)
      const scale = targetH / Math.max(rawSize.y, 0.001);
      clone.scale.multiplyScalar(scale);
      clone.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(clone);
      const center = new THREE.Vector3();
      box.getCenter(center);
      clone.position.set(-center.x, -box.min.y - 0.006, -center.z);

      clone.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              // Preserve the real photogrammetry normal/diffuse/roughness maps and tune for luminous gallery marble!
              if (m.map) m.map.anisotropy = 6;
              if (m.normalMap) {
                m.normalMap.anisotropy = 2;
                if (m.normalScale) m.normalScale.set(1.15, 1.15);
              }
              if (m.roughnessMap) m.roughnessMap.anisotropy = 1;
              if ("roughness" in m) m.roughness = Math.min(0.46, Math.max(0.28, m.roughness || 0.34));
              if ("envMapIntensity" in m) m.envMapIntensity = 1.08;
              if (m.color) m.color.setHex(0xffffff);
              if (m.emissive) {
                m.emissive.setHex(0x28231d);
                m.emissiveIntensity = 0.24;
              }
              m.needsUpdate = true;
            });
          }
        }
      });

      const holder = new THREE.Group();
      // Gently turn each bust inward toward the Founder's Masterpiece!
      holder.rotation.y = -side * 0.36;
      holder.add(clone);

      // Subtle gilded classical fillet collar around the marble bust foot
      const footCollar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.011, 10, 24), matGold24k);
      footCollar.rotation.x = Math.PI / 2;
      footCollar.position.y = 0.012;
      holder.add(footCollar);

      if (enableShadows) enableShadows(holder, true, true);
      hostGroup.add(holder);
      if (fallback.parent) fallback.parent.remove(fallback);
    });
  }

  /**
   * Sculpt a classical Carrara marble muse statue with gilded laurel wreath & draped toga,
   * gazing rapturously upward and dramatically pointing its inner arm & index finger UP
   * toward the masterpiece!
   */
  function buildPointingMarbleStatue(side, matMarble, matGold24k, matGoldBright) {
    const g = new THREE.Group();
    const inward = -side; // +1 for left statue (points +X), -1 for right statue (points -X)

    // Round sculpted marble statue plinth disc
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.225, 0.055, 24), matMarble);
    disc.position.y = 0.028;
    g.add(disc);

    // Sculpted marble sandals in contrapposto stance
    [
      [-inward * 0.06, 0.065, 0.05, 0.14],
      [inward * 0.075, 0.065, 0.01, -0.18],
    ].forEach(([fx, fy, fz, rot]) => {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), matMarble);
      foot.scale.set(0.85, 0.55, 1.65);
      foot.position.set(fx, fy, fz);
      foot.rotation.y = rot;
      g.add(foot);
    });

    // Flowing pleated Greco-Roman marble chiton / robe
    const robePts = [
      new THREE.Vector2(0.185, 0.05),
      new THREE.Vector2(0.192, 0.12),
      new THREE.Vector2(0.168, 0.28),
      new THREE.Vector2(0.155, 0.46),
      new THREE.Vector2(0.166, 0.64),
      new THREE.Vector2(0.128, 0.78),
      new THREE.Vector2(0.142, 0.90),
      new THREE.Vector2(0.162, 1.04),
      new THREE.Vector2(0.115, 1.12),
      new THREE.Vector2(0.052, 1.15),
    ];
    const robeGeo = new THREE.LatheGeometry(robePts, 28);
    const posAttr = robeGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      if (vy < 0.78) {
        const ang = Math.atan2(vz, vx);
        const fold = 1.0 + Math.sin(ang * 10 + vy * 3.2) * 0.05 * (1.0 - vy / 0.85);
        posAttr.setX(i, vx * fold);
        posAttr.setZ(i, vz * fold);
      } else {
        posAttr.setZ(i, vz * 0.78);
      }
    }
    robeGeo.computeVertexNormals();
    const robe = new THREE.Mesh(robeGeo, matMarble);
    robe.position.x = -inward * 0.015;
    g.add(robe);

    // Gilded classical waist girdle / belt
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.013, 10, 24), matGold24k);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.02, 0.86, 1.0);
    belt.position.set(-inward * 0.012, 0.785, 0);
    g.add(belt);

    // Sculpted Carrara marble toga fold with slender 24k gold trim piping
    const sashPts = [
      [-inward * 0.145, 1.085, -0.05],
      [-inward * 0.14, 1.05, 0.08],
      [-inward * 0.03, 0.92, 0.132],
      [inward * 0.12, 0.77, 0.095],
      [inward * 0.165, 0.62, 0.02],
      [inward * 0.155, 0.42, -0.06],
      [inward * 0.12, 0.22, -0.09],
    ];
    const marbleSash = makeTube(sashPts, 0.032, matMarble, 24, 10);
    const goldPiping = makeTube(
      sashPts.map(([px, py, pz]) => [px, py + 0.016, pz + 0.018]),
      0.0085,
      matGoldBright,
      24,
      8
    );
    g.add(marbleSash, goldPiping);

    // Sculpted shoulders
    [-1, 1].forEach((s) => {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), matMarble);
      sh.position.set(s * 0.165, 1.06, 0.0);
      g.add(sh);
    });

    // Neck + Classical Head Group tilted UPWARD and INWARD gazing in awe at the masterpiece!
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.09, 14), matMarble);
    neck.position.set(0, 1.165, 0.005);
    g.add(neck);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.245, 0.01);
    headGroup.rotation.order = "YXZ";
    headGroup.rotation.y = inward * 0.48; // turn gaze toward the masterpiece
    headGroup.rotation.x = -0.38;         // tilt chin UP in rapturous wonder!
    headGroup.rotation.z = -inward * 0.08;

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 16), matMarble);
    cranium.scale.set(0.88, 1.12, 0.96);
    headGroup.add(cranium);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.048, 8), matMarble);
    nose.rotation.x = Math.PI * 0.38;
    nose.position.set(0, -0.005, 0.092);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.028), matMarble);
    brow.position.set(0, 0.024, 0.075);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), matMarble);
    chin.position.set(0, -0.078, 0.058);
    headGroup.add(nose, brow, chin);

    for (let h = 0; h < 11; h++) {
      const a = Math.PI * 0.18 + (h / 10) * Math.PI * 1.64;
      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), matMarble);
      curl.position.set(Math.sin(a) * 0.082, 0.025 + Math.cos(a * 2) * 0.022, -Math.cos(a) * 0.078);
      headGroup.add(curl);
    }
    const topCurls = new THREE.Mesh(new THREE.SphereGeometry(0.086, 14, 12), matMarble);
    topCurls.scale.set(0.95, 0.65, 0.98);
    topCurls.position.set(0, 0.068, -0.012);
    headGroup.add(topCurls);

    // 24k Gold Classical Laurel Wreath Crown!
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.009, 8, 24), matGold24k);
    wreath.rotation.x = Math.PI / 2 - 0.18;
    wreath.position.set(0, 0.058, 0.002);
    headGroup.add(wreath);
    for (let lf = 0; lf < 14; lf++) {
      const a = (lf / 14) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), matGoldBright);
      leaf.scale.set(0.45, 0.25, 1.35);
      leaf.position.set(Math.sin(a) * 0.098, 0.062 + Math.cos(a) * 0.014, Math.cos(a) * 0.095);
      leaf.rotation.y = a + 0.4;
      leaf.rotation.x = 0.25;
      headGroup.add(leaf);
    }
    g.add(headGroup);

    // OUTER ARM: Reverent hand over heart (left statue) or golden scroll (right statue)
    if (side < 0) {
      const outerArm = makeTube(
        [
          [-inward * 0.165, 1.05, 0.0],
          [-inward * 0.245, 0.89, 0.04],
          [-inward * 0.19, 0.82, 0.14],
          [-inward * 0.05, 0.94, 0.155],
        ],
        0.036,
        matMarble,
        18,
        10
      );
      const heartHand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), matMarble);
      heartHand.scale.set(1.2, 0.75, 0.55);
      heartHand.position.set(-inward * 0.035, 0.955, 0.155);
      g.add(outerArm, heartHand);
    } else {
      const outerArm = makeTube(
        [
          [-inward * 0.165, 1.05, 0.0],
          [-inward * 0.25, 0.87, 0.05],
          [-inward * 0.20, 0.83, 0.17],
          [-inward * 0.10, 0.91, 0.21],
        ],
        0.036,
        matMarble,
        18,
        10
      );
      const scrollHand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), matMarble);
      scrollHand.position.set(-inward * 0.095, 0.915, 0.215);
      const scrollCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.21, 12), matGold24k);
      scrollCyl.position.set(-inward * 0.09, 0.92, 0.225);
      scrollCyl.rotation.z = inward * 0.55;
      scrollCyl.rotation.x = 0.25;
      g.add(outerArm, scrollHand, scrollCyl);
    }

    // INNER ARM — HEROIC UPWARD POINTING GESTURE WITH CLEAR SILHOUETTE GAP FROM THE FRAME!
    const wristPos = new THREE.Vector3(inward * 0.40, 1.48, 0.19);
    const pointArm = makeTube(
      [
        [inward * 0.165, 1.055, 0.01],
        [inward * 0.27, 1.155, 0.10],
        [inward * 0.34, 1.32, 0.155],
        [wristPos.x, wristPos.y, wristPos.z],
      ],
      0.037,
      matMarble,
      20,
      10
    );
    g.add(pointArm);

    // Golden classical armband
    const bracelet = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0085, 8, 16), matGoldBright);
    bracelet.position.set(inward * 0.26, 1.145, 0.095);
    bracelet.rotation.y = Math.PI / 2;
    bracelet.rotation.x = inward * 0.65;
    g.add(bracelet);

    // Sculpted Marble Hand with UNMISTAKABLE EXTENDED INDEX FINGER pointing UP at the masterpiece!
    const handGroup = new THREE.Group();
    handGroup.position.copy(wristPos);
    const pointDir = new THREE.Vector3(inward * 0.65, 0.75, -0.08).normalize();
    handGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pointDir);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), matMarble);
    palm.scale.set(0.95, 1.15, 0.72);
    palm.position.y = 0.025;
    handGroup.add(palm);

    for (let f = 0; f < 3; f++) {
      const curled = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), matMarble);
      curled.scale.set(0.9, 1.25, 0.9);
      curled.position.set((f - 1) * 0.017, 0.048, 0.018);
      handGroup.add(curled);
    }

    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.013, 0.048, 8), matMarble);
    thumb.position.set(-inward * 0.026, 0.048, 0.012);
    thumb.rotation.z = inward * 0.55;
    handGroup.add(thumb);

    const indexFinger = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0125, 0.105, 10), matMarble);
    indexFinger.position.set(inward * 0.008, 0.096, -0.004);
    const fingerTip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), matMarble);
    fingerTip.position.set(inward * 0.008, 0.148, -0.004);
    handGroup.add(indexFinger, fingerTip);

    g.add(handGroup);
    return g;
  }

  function buildEntranceMasterpieceShrine(opts) {
    const {
      scene,
      T,
      enableShadows,
      registerHitBox,
      addContactShadow,
      addBoxCollider,
      artworks,
    } = opts;

    // Shrine stage: West Wall South Pier (x = -3.92, z = 7.25, facing East +X),
    // immediately to the LEFT of the main South oak entry doors as you come in!
    const shrine = new THREE.Group();
    shrine.name = "entrance-masterpiece-shrine";
    shrine.position.set(-3.92, 0, 7.25);
    shrine.rotation.y = Math.PI / 2;

    // --- MATERIALS ---
    const goldPBR = createBaroqueGoldPBR(T);
    const goldTex = goldPBR.map;
    const marblePBR =
      T && typeof T.loadPBRSet === "function"
        ? T.loadPBRSet("statuarioMarble", 1.5, 1.5)
        : { map: createCarraraMarbleTexture(), normalMap: null, roughnessMap: null };

    const matGold24k = new THREE.MeshStandardMaterial({
      map: goldTex,
      normalMap: goldPBR.normalMap || null,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0xfad25a,
      metalness: 0.93,
      roughness: 0.22,
      envMapIntensity: 1.55,
    });
    const matGoldBright = new THREE.MeshStandardMaterial({
      color: 0xffe274,
      metalness: 0.96,
      roughness: 0.15,
      envMapIntensity: 1.65,
    });
    const matGoldAntique = new THREE.MeshStandardMaterial({
      map: goldTex,
      normalMap: goldPBR.normalMap || null,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: 0xc98d22,
      metalness: 0.88,
      roughness: 0.31,
      envMapIntensity: 1.35,
    });
    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x5c0c17,
      roughness: 0.94,
      metalness: 0.02,
    });
    const matRuby = new THREE.MeshStandardMaterial({
      color: 0xaa0e28,
      emissive: 0x3b040d,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.15,
    });
    const matMarble = new THREE.MeshStandardMaterial({
      map: marblePBR.map,
      normalMap: marblePBR.normalMap || null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: marblePBR.roughnessMap || null,
      color: 0xfaf5ec,
      roughness: 0.42,
      metalness: 0.03,
      envMapIntensity: 1.05,
    });
    const matLightBulb = new THREE.MeshBasicMaterial({ color: 0xfff2c6 });
    const matBackboard = new THREE.MeshStandardMaterial({ color: 0x1e150e, roughness: 0.88 });

    // --- CANVAS & AUDACIOUS DOUBLE-SIZED BAROQUE GOLD FRAME ---
    // Native image aspect: 899 x 1599 (0.5622). Canvas = 1.30m x 2.31m (twice the height of salon plates!)
    // Center fy = 2.16m so the Versailles sunburst crown crest peaks at 3.98m, cleanly clearing the 4.19m truss corbel!
    const fy = 2.16;
    const canvasW = 1.30;
    const canvasH = 2.31;
    const frameGroup = new THREE.Group();
    frameGroup.position.set(0, fy, 0);

    // Matte non-glare archival museum canvas material (zero specular hotspot blob!)
    const artUrl = "./assets/art/masterpiece_founder_and_crozier.jpg";
    const placeholderCanvas = document.createElement("canvas");
    placeholderCanvas.width = 16;
    placeholderCanvas.height = 28;
    const pctx = placeholderCanvas.getContext("2d");
    pctx.fillStyle = "#080808";
    pctx.fillRect(0, 0, 16, 28);
    const placeholderTex = new THREE.CanvasTexture(placeholderCanvas);
    placeholderTex.colorSpace = THREE.SRGBColorSpace;

    const artMeshMat = new THREE.MeshStandardMaterial({
      map: placeholderTex,
      emissiveMap: placeholderTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.42,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.12,
    });

    const masterpieceArt = {
      id: "art-founder-masterpiece",
      title: "The Founder & His Automaton — Supreme Masterwork",
      kicker: "Gallery Entrance Shrine · Permanent Collection",
      medium: "Luminous neon-ochre & botanical-emerald masterwork in 24k gilded Baroque frame",
      dimensions: "130 × 231 cm canvas · 214 × 346 cm crowned Baroque frame (flanked by Carrara marble)",
      year: "2026 · Priceless",
      description:
        "The founding visual manifesto of Crozier House: the inventor strolling proudly beside his wheeled green bracken-cutting automaton, enshrined immediately to the left of the entrance doors in the most audacious 24-karat gold Baroque frame in Gloucestershire, attended by twin Carrara marble statues pointing heavenward in eternal admiration.",
      imageUrl: artUrl,
      texture: placeholderTex,
      getDataUrl: () => artUrl,
    };

    // WebGL2-safe image upgrade: allocate a brand-new THREE.Texture ONLY after the JPEG decodes
    // (avoids Three.js r160 immutable texStorage2D 1x1 black lock-in!).
    const imgEl = new Image();
    imgEl.decoding = "async";
    imgEl.onload = () => {
      const loadedTex = new THREE.Texture(imgEl);
      loadedTex.colorSpace = THREE.SRGBColorSpace;
      loadedTex.generateMipmaps = true;
      loadedTex.minFilter = THREE.LinearMipmapLinearFilter;
      loadedTex.magFilter = THREE.LinearFilter;
      loadedTex.anisotropy = 8;
      loadedTex.needsUpdate = true;

      artMeshMat.map = loadedTex;
      artMeshMat.emissiveMap = loadedTex;
      artMeshMat.needsUpdate = true;
      masterpieceArt.texture = loadedTex;
      placeholderTex.dispose();
    };
    imgEl.src = artUrl;

    // Solid shadow-backed museum frame backboard
    const backplate = new THREE.Mesh(
      new THREE.BoxGeometry(canvasW + 0.56, canvasH + 0.56, 0.035),
      matBackboard
    );
    backplate.position.z = 0.02;
    frameGroup.add(backplate);

    // Masterpiece canvas plane
    const artPlane = new THREE.Mesh(new THREE.PlaneGeometry(canvasW, canvasH), artMeshMat);
    artPlane.position.z = 0.084;
    frameGroup.add(artPlane);

    function addRectMoulding(innerW, innerH, barW, depth, zFront, mat) {
      const ow = innerW + barW * 2;
      const oh = innerH + barW * 2;
      const zCenter = zFront - depth / 2;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(ow, barW, depth), mat);
      topBar.position.set(0, innerH / 2 + barW / 2, zCenter);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(ow, barW, depth), mat);
      botBar.position.set(0, -innerH / 2 - barW / 2, zCenter);
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barW, innerH, depth), mat);
      leftBar.position.set(-innerW / 2 - barW / 2, 0, zCenter);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barW, innerH, depth), mat);
      rightBar.position.set(innerW / 2 + barW / 2, 0, zCenter);
      frameGroup.add(topBar, botBar, leftBar, rightBar);
    }

    // Multi-tiered Baroque gold moulding profile
    addRectMoulding(canvasW, canvasH, 0.022, 0.06, 0.105, matGoldBright);
    addRectMoulding(canvasW + 0.044, canvasH + 0.044, 0.046, 0.085, 0.125, matVelvet);
    addRectMoulding(canvasW + 0.136, canvasH + 0.136, 0.055, 0.125, 0.155, matGoldAntique);
    addRectMoulding(canvasW + 0.246, canvasH + 0.246, 0.095, 0.165, 0.192, matGold24k);
    addRectMoulding(canvasW + 0.436, canvasH + 0.436, 0.065, 0.195, 0.215, matGoldBright);

    // Continuous 24k gilded beaded pearl astragal
    {
      const pearlGeo = new THREE.SphereGeometry(0.017, 10, 8);
      const pxSpan = canvasW / 2 + 0.085;
      const pySpan = canvasH / 2 + 0.085;
      const step = 0.046;
      const pearlPositions = [];
      for (let x = -pxSpan; x <= pxSpan + 0.001; x += step) {
        pearlPositions.push([x, pySpan, 0.162]);
        pearlPositions.push([x, -pySpan, 0.162]);
      }
      for (let y = -pySpan + step; y <= pySpan - step + 0.001; y += step) {
        pearlPositions.push([-pxSpan, y, 0.162]);
        pearlPositions.push([pxSpan, y, 0.162]);
      }
      const pearlInst = new THREE.InstancedMesh(pearlGeo, matGoldBright, pearlPositions.length);
      const dummy = new THREE.Object3D();
      pearlPositions.forEach((p, idx) => {
        dummy.position.set(p[0], p[1], p[2]);
        dummy.updateMatrix();
        pearlInst.setMatrixAt(idx, dummy.matrix);
      });
      pearlInst.instanceMatrix.needsUpdate = true;
      frameGroup.add(pearlInst);
    }

    // Baroque sculpted gadrooned gold ribs along the primary frieze rail
    {
      const ribGeo = new THREE.CylinderGeometry(0.015, 0.019, 0.098, 8);
      const rx = canvasW / 2 + 0.172;
      const ry = canvasH / 2 + 0.172;
      const ribMatrices = [];
      const dummy = new THREE.Object3D();

      for (let x = -rx + 0.10; x <= rx - 0.10; x += 0.068) {
        [ry, -ry].forEach((yy) => {
          dummy.position.set(x, yy, 0.196);
          dummy.rotation.set(0, 0, x < 0 ? 0.34 : -0.34);
          dummy.updateMatrix();
          ribMatrices.push(dummy.matrix.clone());
        });
      }
      for (let y = -ry + 0.10; y <= ry - 0.10; y += 0.068) {
        [-rx, rx].forEach((xx) => {
          dummy.position.set(xx, y, 0.196);
          dummy.rotation.set(0, 0, Math.PI / 2 + (y < 0 ? -0.34 : 0.34));
          dummy.updateMatrix();
          ribMatrices.push(dummy.matrix.clone());
        });
      }
      const ribInst = new THREE.InstancedMesh(ribGeo, matGoldBright, ribMatrices.length);
      ribMatrices.forEach((m, i) => ribInst.setMatrixAt(i, m));
      ribInst.instanceMatrix.needsUpdate = true;
      frameGroup.add(ribInst);
    }

    // 4 COLOSSAL BAROQUE CORNER CARTOUCHES
    const cornerX = canvasW / 2 + 0.24;
    const cornerY = canvasH / 2 + 0.24;
    [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ].forEach(([sx, sy]) => {
      const cg = new THREE.Group();
      cg.position.set(sx * cornerX, sy * cornerY, 0.215);

      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.145, 0.065, 16), matGold24k);
      boss.rotation.x = Math.PI / 2;
      cg.add(boss);

      const diagAng = Math.atan2(sy, sx);
      for (let p = -3; p <= 3; p++) {
        const a = diagAng + p * 0.34;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), matGoldBright);
        petal.scale.set(1.55, 0.52, 0.42);
        petal.position.set(Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0.015);
        petal.rotation.z = a;
        cg.add(petal);
      }

      const scrollH = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.019, 10, 18, Math.PI * 1.45), matGoldBright);
      scrollH.position.set(-sx * 0.145, sy * 0.035, 0.02);
      scrollH.rotation.z = sx > 0 ? Math.PI * 0.25 : Math.PI * 0.75;
      const scrollV = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.019, 10, 18, Math.PI * 1.45), matGoldBright);
      scrollV.position.set(sx * 0.035, -sy * 0.145, 0.02);
      scrollV.rotation.z = sy > 0 ? Math.PI * 1.15 : Math.PI * 0.15;
      cg.add(scrollH, scrollV);

      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.014, 10, 18), matGoldBright);
      bezel.position.z = 0.036;
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 12), matRuby);
      gem.scale.set(1, 1, 0.62);
      gem.position.z = 0.038;
      cg.add(bezel, gem);

      frameGroup.add(cg);
    });

    // Side & Bottom Mid-Rail Baroque Medallions
    [
      [-cornerX - 0.025, 0, Math.PI / 2],
      [cornerX + 0.025, 0, -Math.PI / 2],
      [0, -cornerY - 0.02, 0],
    ].forEach(([mx, my, rotZ]) => {
      const mg = new THREE.Group();
      mg.position.set(mx, my, 0.215);
      mg.rotation.z = rotZ;

      const med = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), matGold24k);
      med.scale.set(1.5, 0.85, 0.42);
      const innerBead = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.013, 8, 18), matGoldBright);
      innerBead.scale.set(1.35, 0.78, 1);
      innerBead.position.z = 0.028;
      const midGem = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), matRuby);
      midGem.scale.set(1.2, 0.8, 0.6);
      midGem.position.z = 0.035;
      mg.add(med, innerBead, midGem);

      [-1, 1].forEach((s) => {
        const vol = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.017, 10, 16, Math.PI * 1.4), matGoldBright);
        vol.position.set(s * 0.145, -0.012, 0.012);
        vol.rotation.z = s > 0 ? -0.4 : Math.PI + 0.4;
        mg.add(vol);
      });

      frameGroup.add(mg);
    });

    // COLOSSAL VERSAILLES SUNBURST & ROYAL CROWN CREST ATOP THE FRAME!
    {
      const crest = new THREE.Group();
      crest.position.set(0, canvasH / 2 + 0.285, 0.205);

      // 15 Radiating Tapered 24k Gold Sunburst Rays fanning out proudly in full view!
      for (let r = -7; r <= 7; r++) {
        const ang = (r / 7) * 1.32;
        const isMajor = r % 2 === 0;
        const len = isMajor ? 0.42 : 0.29;
        const ray = new THREE.Mesh(
          new THREE.ConeGeometry(isMajor ? 0.032 : 0.020, len, 6),
          isMajor ? matGoldBright : matGold24k
        );
        ray.position.set(Math.sin(ang) * (len * 0.52 + 0.07), Math.cos(ang) * (len * 0.52 + 0.04), 0.015);
        ray.rotation.z = -ang;
        crest.add(ray);
      }

      // Sweeping Twin Baroque Acanthus C-Scroll Garlands
      [-1, 1].forEach((s) => {
        const garland = makeTube(
          [
            [s * 0.14, 0.16, 0.025],
            [s * 0.34, 0.18, 0.05],
            [s * 0.54, 0.09, 0.04],
            [s * 0.72, 0.02, 0.025],
          ],
          0.028,
          matGoldBright,
          18,
          10
        );
        const outerCurl = new THREE.Mesh(
          new THREE.TorusGeometry(0.072, 0.02, 10, 18, Math.PI * 1.5),
          matGold24k
        );
        outerCurl.position.set(s * 0.38, 0.10, 0.04);
        outerCurl.rotation.z = s > 0 ? -0.35 : Math.PI + 0.35;
        crest.add(garland, outerCurl);
      });

      // Central Baroque Oval Cartouche Medallion
      const shield = new THREE.Mesh(new THREE.SphereGeometry(0.155, 18, 14), matGold24k);
      shield.scale.set(1.22, 0.92, 0.42);
      shield.position.set(0, 0.07, 0.035);
      const shieldRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.024, 10, 24), matGoldBright);
      shieldRing.scale.set(1.22, 0.92, 1.0);
      shieldRing.position.set(0, 0.07, 0.065);
      const shieldVelvet = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), matVelvet);
      shieldVelvet.scale.set(1.18, 0.85, 0.25);
      shieldVelvet.position.set(0, 0.07, 0.072);
      const centerRuby = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), matRuby);
      centerRuby.scale.set(1.05, 1.2, 0.65);
      centerRuby.position.set(0, 0.07, 0.092);
      crest.add(shield, shieldRing, shieldVelvet, centerRuby);

      // 3D Royal Gold Crown atop the cartouche
      const crown = new THREE.Group();
      crown.position.set(0, 0.23, 0.06);
      const cBand = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.068, 0.048, 18), matGoldBright);
      const cCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), matVelvet);
      cCap.scale.set(1, 0.72, 1);
      cCap.position.y = 0.03;
      crown.add(cBand, cCap);
      for (let h = 0; h < 6; h++) {
        const a = (h / 6) * Math.PI * 2;
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.009, 8, 14, Math.PI), matGoldBright);
        hoop.rotation.y = a;
        hoop.position.y = 0.022;
        crown.add(hoop);
      }
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), matGoldBright);
      orb.position.y = 0.112;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.042, 8), matGoldBright);
      spire.position.y = 0.145;
      crown.add(orb, spire);
      crest.add(crown);

      frameGroup.add(crest);
    }

    shrine.add(frameGroup);

    // --- TWIN OVERSIZED 24K GOLD MUSEUM PICTURE LIGHTS + SOFT MUSEUM WASH ---
    [-0.48, 0.48].forEach((lx) => {
      const arm = makeTube(
        [
          [lx, 3.68, 0.02],
          [lx, 3.84, 0.24],
          [lx, 3.78, 0.46],
        ],
        0.013,
        matGold24k,
        14,
        8
      );
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.54, 14), matGoldBright);
      hood.rotation.z = Math.PI / 2;
      hood.position.set(lx, 3.76, 0.47);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.016, 0.026), matLightBulb);
      bulb.position.set(lx, 3.735, 0.47);
      shrine.add(arm, hood, bulb);
    });

    // Soft warm museum illumination catching the 24k gold reliefs & marble statues (zero canvas glare!)
    const shrineLight = new THREE.PointLight(0xffe1a4, 1.9, 6.0, 1.45);
    shrineLight.position.set(0, 3.55, 1.55);
    shrine.add(shrineLight);

    // --- ENGRAVED SOLID-GOLD MUSEUM MASTER-PLAQUE BELOW THE FRAME ---
    if (T && typeof T.createBrassPlaqueTexture === "function") {
      const masterPlaqueTex = T.createBrassPlaqueTexture(
        "THE FOUNDER & CROZIER",
        "SUPREME MASTERWORK · PRICELESS"
      );
      const plaqueFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.17, 0.032), matGoldBright);
      plaqueFrame.position.set(0, 0.48, 0.022);
      const plaqueFace = new THREE.Mesh(
        new THREE.BoxGeometry(0.70, 0.132, 0.024),
        new THREE.MeshStandardMaterial({ map: masterPlaqueTex, roughness: 0.26, metalness: 0.76 })
      );
      plaqueFace.position.set(0, 0.48, 0.036);
      shrine.add(plaqueFrame, plaqueFace);
    }

    // --- TWO FLANKING CLASSICAL CARRARA MARBLE STATUES ON FLUTED PEDESTALS POINTING UP AT IT! ---
    const statueSpecs = [
      {
        side: -1,
        x: -1.48,
        z: 0.54,
        title: "ADMIRATIO",
        sub: "GUARDIAN OF THE WORK",
      },
      {
        side: 1,
        x: 1.48,
        z: 0.54,
        title: "GLORIA BRACKEN",
        sub: "MUSE OF CROZIER",
      },
    ];

    statueSpecs.forEach((st) => {
      const stRoot = new THREE.Group();
      stRoot.position.set(st.x, 0, st.z);

      const pedestal = buildClassicalPedestal(
        matMarble,
        matGold24k,
        matGoldAntique,
        st.title,
        st.sub,
        T
      );
      stRoot.add(pedestal);

      const bustHost = new THREE.Group();
      bustHost.position.y = 1.22;
      stRoot.add(bustHost);
      mountPhotogrammetryMarbleBust(bustHost, st.side, matMarble, matGold24k, enableShadows);

      shrine.add(stRoot);

      const wx = -3.92 + st.z;
      const wz = 7.25 - st.x;
      if (addContactShadow) addContactShadow(wx, wz, 0.76, 0.76);
      if (addBoxCollider) addBoxCollider(wx, wz, 0.58, 0.58);
    });

    // --- ROYAL CRIMSON VELVET STANCHION ROPE ON 24K GOLD BOLLARDS ---
    {
      const bollardZ = 1.04;
      [-0.96, 0.96].forEach((bx) => {
        const bFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.036, 18), matGoldAntique);
        bFoot.position.set(bx, 0.018, bollardZ);
        const bPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.82, 14), matGoldBright);
        bPole.position.set(bx, 0.44, bollardZ);
        const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.008, 8, 16), matGold24k);
        bRing.rotation.x = Math.PI / 2;
        bRing.position.set(bx, 0.83, bollardZ);
        const bFinial = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 12), matGoldBright);
        bFinial.position.set(bx, 0.89, bollardZ);
        shrine.add(bFoot, bPole, bRing, bFinial);
      });

      const rope = makeTube(
        [
          [-0.94, 0.82, bollardZ],
          [-0.48, 0.66, bollardZ + 0.02],
          [0.0, 0.60, bollardZ + 0.03],
          [0.48, 0.66, bollardZ + 0.02],
          [0.94, 0.82, bollardZ],
        ],
        0.021,
        matVelvet,
        24,
        10
      );
      shrine.add(rope);
      if (addBoxCollider) addBoxCollider(-2.88, 7.25, 0.28, 2.08);
    }

    if (enableShadows) enableShadows(shrine, true, true);
    scene.add(shrine);

    if (Array.isArray(artworks)) {
      artworks.push(masterpieceArt);
    }

    if (registerHitBox) {
      registerHitBox(scene, 0.34, 3.25, 2.25, -3.76, 2.18, 7.25, {
        type: "artwork",
        label: "Admire · The Founder & His Automaton (Supreme Masterwork)",
        artwork: masterpieceArt,
      });
    }

    return { shrine, artwork: masterpieceArt };
  }

  window.CrozierMasterpiece = {
    buildEntranceMasterpieceShrine,
  };
})();
