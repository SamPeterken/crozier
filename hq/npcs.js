// Crozier HQ — Modular Stylized Sculpted NPC System (5-Room Restored Foundry Edition)
// Slot 0      : Main Personal Helper (Gallery, 6-portal multi-room waypoint pathing, speaking gestures)
// Slots 1..4  : Team Lead NPCs (Room 2 Foundry Studio desks -> real top-level agy threads)
// Slots 5..8  : Ambient Sub-Agent NPCs (Room 2 North Communal Oak Drafting Bench -> read-only presence)
(function () {
  function shortestAngle(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function truncate(str, maxLen) {
    const s = String(str || "").trim();
    if (!s) return "";
    return s.length > maxLen ? s.slice(0, maxLen - 1) + "…" : s;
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

  // =========================================================================
  // 5-ROOM COMPOUND FLOORPLAN & 6-PORTAL WAYPOINT GRAPH
  // =========================================================================
  const ROOMS = {
    gallery: { minX: -4.2, maxX: 4.2, minZ: -9.5, maxZ: 9.5 },
    studio: { minX: 4.2, maxX: 12.4, minZ: -9.5, maxZ: 3.6 },
    library: { minX: -12.2, maxX: -4.2, minZ: -9.5, maxZ: -0.6 },
    snug: { minX: -12.2, maxX: -4.2, minZ: -0.6, maxZ: 9.5 },
    conservatory: { minX: 4.2, maxX: 11.4, minZ: 3.6, maxZ: 9.5 },
    fab: { minX: 12.4, maxX: 18.4, minZ: -9.5, maxZ: 3.6 },
    garden: { minX: 4.5, maxX: 19.0, minZ: 9.8, maxZ: 20.0 },
  };

  // Exact open archway / doorway centers (2.8m–3.2m wide, completely open) + clear room hubs
  const NAV_NODES = {
    // 8 Open Portals (including Conservatory South French Doors out to Room 7 Garden)
    P_GAL_LIB: { x: -4.2, z: -4.8, rooms: ["gallery", "library"] },
    P_GAL_SNUG: { x: -4.2, z: 3.7, rooms: ["gallery", "snug"] },
    P_GAL_STUDIO: { x: 4.2, z: -2.1, rooms: ["gallery", "studio"] },
    P_GAL_CONS: { x: 4.2, z: 6.2, rooms: ["gallery", "conservatory"] },
    P_LIB_SNUG: { x: -8.1, z: -0.6, rooms: ["library", "snug"] },
    P_STUDIO_CONS: { x: 8.3, z: 3.6, rooms: ["studio", "conservatory"] },
    P_STUDIO_FAB: { x: 12.4, z: -1.0, rooms: ["studio", "fab"] },
    P_CONS_GARDEN: { x: 9.25, z: 9.5, rooms: ["conservatory", "garden"] },

    // Room Centers & Clear Open-Floor Aisles (all verified clear of furniture colliders!)
    R_GAL_N: { x: 0.2, z: -3.4, rooms: ["gallery"] },
    R_GAL_S: { x: 0.2, z: 4.4, rooms: ["gallery"] },
    R_LIB: { x: -6.0, z: -4.8, rooms: ["library"] },
    R_SNUG: { x: -6.2, z: 3.7, rooms: ["snug"] },
    R_STUDIO_W: { x: 5.2, z: -1.4, rooms: ["studio"] },
    R_STUDIO_C: { x: 8.3, z: -1.1, rooms: ["studio"] },
    R_STUDIO_S: { x: 8.3, z: 2.5, rooms: ["studio"] },
    R_CONS: { x: 8.6, z: 7.6, rooms: ["conservatory"] },
    R_FAB: { x: 15.1, z: -2.2, rooms: ["fab"] },
    R_GARDEN: { x: 9.4, z: 12.6, rooms: ["garden"] },
  };

  const NAV_EDGES = [
    // Gallery internal & portal links
    ["R_GAL_N", "P_GAL_LIB"],
    ["R_GAL_N", "P_GAL_STUDIO"],
    ["R_GAL_N", "R_GAL_S"],
    ["R_GAL_S", "P_GAL_SNUG"],
    ["R_GAL_S", "P_GAL_CONS"],
    // Library
    ["R_LIB", "P_GAL_LIB"],
    ["R_LIB", "P_LIB_SNUG"],
    // Screening Snug
    ["R_SNUG", "P_GAL_SNUG"],
    ["R_SNUG", "P_LIB_SNUG"],
    // Foundry Studio (clear aisles avoiding desks)
    ["R_STUDIO_W", "P_GAL_STUDIO"],
    ["R_STUDIO_W", "R_STUDIO_C"],
    ["R_STUDIO_C", "R_STUDIO_S"],
    ["R_STUDIO_S", "P_STUDIO_CONS"],
    // Glass Conservatory & South Garden Walk-Out
    ["R_CONS", "P_GAL_CONS"],
    ["R_CONS", "P_STUDIO_CONS"],
    ["R_CONS", "P_CONS_GARDEN"],
    ["P_CONS_GARDEN", "R_GARDEN"],
    // Fabrication Bay
    ["R_STUDIO_C", "P_STUDIO_FAB"],
    ["R_FAB", "P_STUDIO_FAB"],
  ];

  // Precompute adjacency list for base graph
  const BASE_ADJ = {};
  Object.keys(NAV_NODES).forEach((k) => {
    BASE_ADJ[k] = [];
  });
  NAV_EDGES.forEach(([a, b]) => {
    const na = NAV_NODES[a];
    const nb = NAV_NODES[b];
    const w = Math.hypot(na.x - nb.x, na.z - nb.z);
    BASE_ADJ[a].push({ id: b, w });
    BASE_ADJ[b].push({ id: a, w });
  });

  function getRoomAt(x, z) {
    if (z > 9.55 || (x > 11.45 && z > 3.65)) {
      return "garden";
    }
    if (x < -4.2) {
      return z < -0.6 ? "library" : "snug";
    }
    if (x > 12.4) {
      return "fab";
    }
    if (x > 4.2) {
      return z < 3.6 ? "studio" : "conservatory";
    }
    return "gallery";
  }

  function clampToRoom(roomId, x, z, margin = 0.68) {
    const r = ROOMS[roomId] || ROOMS.gallery;
    return {
      x: clamp(x, r.minX + margin, r.maxX - margin),
      z: clamp(z, r.minZ + margin, r.maxZ - margin),
    };
  }

  function nodesInRoom(roomId) {
    return Object.keys(NAV_NODES).filter((k) => NAV_NODES[k].rooms.includes(roomId));
  }

  // Dijkstra shortest path across the 5-room 6-portal waypoint graph
  function computeRoomPath(startX, startZ, targetX, targetZ) {
    const startRoom = getRoomAt(startX, startZ);
    const endRoom = getRoomAt(targetX, targetZ);

    if (startRoom === endRoom) {
      return [{ x: targetX, z: targetZ }];
    }

    const START = "__start";
    const END = "__end";
    const coords = {
      [START]: { x: startX, z: startZ },
      [END]: { x: targetX, z: targetZ },
    };
    const adj = {
      [START]: [],
      [END]: [],
    };

    Object.keys(NAV_NODES).forEach((k) => {
      coords[k] = NAV_NODES[k];
      adj[k] = BASE_ADJ[k].slice();
    });

    // Connect start point directly to portals & hubs in its convex rectangular room
    nodesInRoom(startRoom).forEach((k) => {
      const n = NAV_NODES[k];
      const w = Math.hypot(startX - n.x, startZ - n.z);
      adj[START].push({ id: k, w });
      adj[k].push({ id: START, w });
    });

    // Connect portals & hubs in destination room directly to final target
    nodesInRoom(endRoom).forEach((k) => {
      const n = NAV_NODES[k];
      const w = Math.hypot(targetX - n.x, targetZ - n.z);
      adj[k].push({ id: END, w });
      adj[END].push({ id: k, w });
    });

    const dist = {};
    const prev = {};
    const unvisited = new Set(Object.keys(adj));
    unvisited.forEach((k) => {
      dist[k] = Infinity;
    });
    dist[START] = 0;

    while (unvisited.size > 0) {
      let u = null;
      let best = Infinity;
      unvisited.forEach((k) => {
        if (dist[k] < best) {
          best = dist[k];
          u = k;
        }
      });
      if (!u || best === Infinity) break;
      unvisited.delete(u);
      if (u === END) break;

      const edges = adj[u];
      for (let i = 0; i < edges.length; i++) {
        const { id: v, w } = edges[i];
        if (!unvisited.has(v)) continue;
        const alt = dist[u] + w;
        if (alt < dist[v]) {
          dist[v] = alt;
          prev[v] = u;
        }
      }
    }

    if (!prev[END]) {
      return [{ x: targetX, z: targetZ }];
    }

    const rawPath = [];
    let cur = END;
    while (cur && cur !== START) {
      rawPath.push({ x: coords[cur].x, z: coords[cur].z });
      cur = prev[cur];
    }
    rawPath.reverse();

    // Filter out near-duplicate points
    const cleaned = [];
    for (let i = 0; i < rawPath.length; i++) {
      const pt = rawPath[i];
      if (i === 0 && Math.hypot(pt.x - startX, pt.z - startZ) < 0.25 && rawPath.length > 1) {
        continue;
      }
      if (
        cleaned.length > 0 &&
        Math.hypot(pt.x - cleaned[cleaned.length - 1].x, pt.z - cleaned[cleaned.length - 1].z) < 0.2
      ) {
        continue;
      }
      cleaned.push(pt);
    }
    if (!cleaned.length) {
      cleaned.push({ x: targetX, z: targetZ });
    }
    return cleaned;
  }

  function createNPCSystem(scene, materials, T, registerInteractable, addContactShadow, addBoxCollider = null) {
    const matLightOak =
      (materials && materials.matLightOak) ||
      new THREE.MeshStandardMaterial({ color: 0xb88b5a, roughness: 0.62 });
    const matDarkOak =
      (materials && materials.matDarkOak) ||
      new THREE.MeshStandardMaterial({ color: 0x5d4129, roughness: 0.68 });
    const matIron =
      (materials && materials.matIron) ||
      new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.45, metalness: 0.72 });
    const matBrass =
      (materials && materials.matBrass) ||
      new THREE.MeshStandardMaterial({ color: 0xd4a644, roughness: 0.28, metalness: 0.86 });
    const matPrussian =
      (materials && materials.matPrussian) ||
      new THREE.MeshStandardMaterial({ color: 0x143d6b, roughness: 0.66, metalness: 0.06 });
    const matClay =
      (materials && materials.matClay) ||
      new THREE.MeshStandardMaterial({ color: 0xc96442, roughness: 0.7 });
    const matLeather =
      (materials && materials.matLeather) ||
      new THREE.MeshStandardMaterial({ color: 0x6b3f24, roughness: 0.46, metalness: 0.08 });

    const boxCollider =
      typeof addBoxCollider === "function"
        ? addBoxCollider
        : materials && typeof materials.addBoxCollider === "function"
        ? materials.addBoxCollider
        : () => {};

    const contactShadow = typeof addContactShadow === "function" ? addContactShadow : () => {};

    // Probe existing scene furniture heights at (x, z) so we never overlap/Z-fight
    // if barn.js already placed a desk or communal drafting bench at those exact coordinates.
    const existingFurnitureRoots = scene.children.slice();
    const probeRay = new THREE.Raycaster();
    const probeOrigin = new THREE.Vector3();
    const probeDown = new THREE.Vector3(0, -1, 0);
    if (existingFurnitureRoots.length > 0) {
      scene.updateMatrixWorld(true);
    }

    function probeExistingTableTopY(x, z) {
      if (!existingFurnitureRoots.length) return null;
      probeOrigin.set(x, 1.22, z);
      probeRay.set(probeOrigin, probeDown);
      probeRay.far = 0.85;
      const hits = probeRay.intersectObjects(existingFurnitureRoots, true);
      for (let i = 0; i < hits.length; i++) {
        const hit = hits[i];
        if (!hit.object || !hit.object.isMesh) continue;
        const m = hit.object.material;
        if (m && m.transparent && typeof m.opacity === "number" && m.opacity < 0.5) continue;
        if (hit.point.y >= 0.54 && hit.point.y <= 1.05) {
          return hit.point.y;
        }
      }
      return null;
    }

    // Helper to merge multiple static BufferGeometries (positions + normals) into one draw call
    function mergeStaticGeos(geos) {
      let totalVerts = 0;
      const expanded = geos.map((g) => {
        const ng = g.index ? g.toNonIndexed() : g;
        if (!ng.attributes.normal) ng.computeVertexNormals();
        totalVerts += ng.attributes.position.count;
        return ng;
      });
      const posArr = new Float32Array(totalVerts * 3);
      const normArr = new Float32Array(totalVerts * 3);
      let offset = 0;
      for (let i = 0; i < expanded.length; i++) {
        const g = expanded[i];
        const p = g.attributes.position.array;
        const n = g.attributes.normal.array;
        posArr.set(p, offset);
        normArr.set(n, offset);
        offset += p.length;
        if (g !== geos[i]) g.dispose();
        geos[i].dispose();
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
      out.setAttribute("normal", new THREE.BufferAttribute(normArr, 3));
      out.computeBoundingSphere();
      return out;
    }

    // Zero-draw-call 12-triangle raycast hit-proxy helper (uses barn.js shared proxy when available)
    const _localHitGeo = new THREE.BoxGeometry(1, 1, 1);
    const _localHitMat = new THREE.MeshBasicMaterial({
      visible: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    function attachHitBox(parent, w, h, d, cx, cy, cz, meta) {
      if (registerInteractable && typeof registerInteractable.hitBox === "function") {
        return registerInteractable.hitBox(parent, w, h, d, cx, cy, cz, meta);
      }
      const m = new THREE.Mesh(_localHitGeo, _localHitMat);
      m.scale.set(w, h, d);
      m.position.set(cx, cy, cz);
      m.castShadow = false;
      m.receiveShadow = false;
      m.userData.interactable = meta;
      parent.add(m);
      registerInteractable(m, meta);
      return m;
    }

    // =========================================================================
    // 1. SCULPTED STYLIZED CHARACTER BUILDER (Shared Geometries & Materials!)
    // =========================================================================
    const torsoProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.148, 0.018),
      new THREE.Vector2(0.168, 0.11),
      new THREE.Vector2(0.152, 0.25),
      new THREE.Vector2(0.198, 0.44),
      new THREE.Vector2(0.172, 0.515),
      new THREE.Vector2(0.088, 0.555),
      new THREE.Vector2(0.0, 0.555),
    ];
    const sculptedTorsoGeo = new THREE.LatheGeometry(torsoProfile, 16);

    // Shared NPC materials (reused across all 9 characters)
    const matLinen = new THREE.MeshStandardMaterial({ color: 0xf5f0e4, roughness: 0.86, metalness: 0.01 });
    const matShoe = new THREE.MeshStandardMaterial({ color: 0x382417, roughness: 0.38, metalness: 0.12 });
    const matBelt = new THREE.MeshStandardMaterial({ color: 0x3e281a, roughness: 0.42, metalness: 0.1 });
    const matEye = new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.22, metalness: 0.08 });
    const matApron = new THREE.MeshStandardMaterial({ color: 0x3b3730, roughness: 0.72, metalness: 0.05 });
    const matDefaultTrousers = new THREE.MeshStandardMaterial({ color: 0x242b35, roughness: 0.88, metalness: 0.02 });
    const matScrollTube = new THREE.MeshStandardMaterial({
      color: 0xfbf5e6,
      emissive: 0xe8a84a,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    const matPadGlow = new THREE.MeshBasicMaterial({ color: 0x1a3e63 });

    // Shared & merged static sub-part geometries (massive draw-call & buffer reduction!)
    const sharedLegGeo = new THREE.CylinderGeometry(0.06, 0.043, 0.48, 10);
    sharedLegGeo.translate(0, -0.24, 0);

    const sharedShoeGeo = (() => {
      const s = new THREE.BoxGeometry(0.088, 0.056, 0.155);
      s.translate(0, -0.502, 0.032);
      const h = new THREE.BoxGeometry(0.082, 0.02, 0.055);
      h.translate(0, -0.53, -0.02);
      return mergeStaticGeos([s, h]);
    })();

    // Seated leg + shoe geometry: horizontal thigh over stool cushion (+Z toward desk),
    // knee cleanly clearing front edge of 0.19m stool, vertical shin to floor!
    const sharedSeatedLegGeo = (() => {
      const thigh = new THREE.CylinderGeometry(0.064, 0.054, 0.28, 10);
      thigh.rotateX(Math.PI / 2);
      thigh.translate(0, 0.0, 0.14);
      const knee = new THREE.SphereGeometry(0.055, 8, 8);
      knee.translate(0, -0.005, 0.275);
      const shin = new THREE.CylinderGeometry(0.052, 0.04, 0.44, 10);
      shin.translate(0, -0.225, 0.28);
      return mergeStaticGeos([thigh, knee, shin]);
    })();

    const sharedSeatedShoeGeo = (() => {
      const s = new THREE.BoxGeometry(0.088, 0.054, 0.155);
      s.translate(0, -0.468, 0.325);
      const h = new THREE.BoxGeometry(0.082, 0.02, 0.055);
      h.translate(0, -0.494, 0.275);
      return mergeStaticGeos([s, h]);
    })();

    // Shared saddle-leather & blackened-iron studio drafting stool (seat top at y=0.46)
    const sharedStoolSeatGeo = new THREE.CylinderGeometry(0.19, 0.185, 0.048, 18);
    sharedStoolSeatGeo.translate(0, 0.436, 0);
    const sharedStoolBaseGeo = (() => {
      const stem = new THREE.CylinderGeometry(0.028, 0.034, 0.41, 10);
      stem.translate(0, 0.21, 0);
      const ring = new THREE.TorusGeometry(0.14, 0.011, 6, 16);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, 0.15, 0);
      const foot = new THREE.CylinderGeometry(0.16, 0.18, 0.024, 14);
      foot.translate(0, 0.012, 0);
      return mergeStaticGeos([stem, ring, foot]);
    })();

    const sharedBeltGeo = new THREE.CylinderGeometry(0.166, 0.168, 0.034, 14);
    sharedBeltGeo.translate(0, 0.565, 0);

    const sharedShouldersArmsGeo = (() => {
      const parts = [];
      [-0.196, 0.196].forEach((sx) => {
        const sh = new THREE.SphereGeometry(0.064, 10, 8);
        sh.translate(sx, 0.992, 0);
        const ua = new THREE.CylinderGeometry(0.047, 0.039, 0.25, 8);
        ua.rotateX(-0.4);
        ua.translate(sx * 1.03, 0.87, 0.05);
        parts.push(sh, ua);
      });
      return mergeStaticGeos(parts);
    })();

    const sharedHelperLinenGeo = (() => {
      const collar = new THREE.CylinderGeometry(0.09, 0.116, 0.075, 12);
      collar.translate(0, 1.075, 0);
      const lL = new THREE.BoxGeometry(0.038, 0.19, 0.026);
      lL.rotateZ(-0.24);
      lL.translate(-0.044, 0.975, 0.152);
      const lR = new THREE.BoxGeometry(0.038, 0.19, 0.026);
      lR.rotateZ(0.24);
      lR.translate(0.044, 0.975, 0.152);
      return mergeStaticGeos([collar, lL, lR]);
    })();

    const sharedLeadLinenGeo = (() => {
      const collar = new THREE.CylinderGeometry(0.09, 0.116, 0.075, 12);
      collar.translate(0, 1.075, 0);
      const pt = new THREE.BoxGeometry(0.056, 0.012, 0.016);
      pt.translate(-0.078, 0.92, 0.162);
      return mergeStaticGeos([collar, pt]);
    })();

    const sharedSubCollarGeo = new THREE.CylinderGeometry(0.09, 0.116, 0.075, 12);
    sharedSubCollarGeo.translate(0, 1.075, 0);

    const sharedHelperBrassGeo = (() => {
      const buckle = new THREE.BoxGeometry(0.046, 0.038, 0.022);
      buckle.translate(0, 0.565, 0.164);
      const stud = new THREE.SphereGeometry(0.011, 6, 6);
      stud.translate(0, 1.062, 0.104);
      const pin = new THREE.OctahedronGeometry(0.024, 0);
      pin.translate(-0.082, 0.952, 0.168);
      const b1 = new THREE.CylinderGeometry(0.01, 0.01, 0.012, 8);
      b1.rotateX(Math.PI / 2);
      b1.translate(0.012, 0.82, 0.168);
      const b2 = new THREE.CylinderGeometry(0.01, 0.01, 0.012, 8);
      b2.rotateX(Math.PI / 2);
      b2.translate(0.012, 0.72, 0.168);
      return mergeStaticGeos([buckle, stud, pin, b1, b2]);
    })();

    const sharedLeadBrassGeo = (() => {
      const buckle = new THREE.BoxGeometry(0.046, 0.038, 0.022);
      buckle.translate(0, 0.565, 0.164);
      const stud = new THREE.SphereGeometry(0.011, 6, 6);
      stud.translate(0, 1.062, 0.104);
      const clip = new THREE.CylinderGeometry(0.0045, 0.0045, 0.045, 6);
      clip.translate(-0.068, 0.935, 0.168);
      return mergeStaticGeos([buckle, stud, clip]);
    })();

    const sharedSubBrassGeo = (() => {
      const buckle = new THREE.BoxGeometry(0.046, 0.038, 0.022);
      buckle.translate(0, 0.565, 0.164);
      const stud = new THREE.SphereGeometry(0.011, 6, 6);
      stud.translate(0, 1.062, 0.104);
      const rivet = new THREE.SphereGeometry(0.009, 6, 6);
      rivet.translate(0.072, 0.84, 0.17);
      return mergeStaticGeos([buckle, stud, rivet]);
    })();

    const sharedApronGeo = new THREE.BoxGeometry(0.22, 0.34, 0.022);
    sharedApronGeo.translate(0, 0.76, 0.156);

    const sharedNeckGeo = new THREE.CylinderGeometry(0.046, 0.052, 0.09, 8);
    sharedNeckGeo.translate(0, 1.12, 0);

    const sharedHeadGeo = new THREE.SphereGeometry(0.128, 16, 12);
    sharedHeadGeo.scale(0.95, 1.06, 0.98);

    const sharedEyesGeo = (() => {
      const eL = new THREE.SphereGeometry(0.013, 6, 6);
      eL.translate(-0.042, 0.012, 0.118);
      const eR = new THREE.SphereGeometry(0.013, 6, 6);
      eR.translate(0.042, 0.012, 0.118);
      return mergeStaticGeos([eL, eR]);
    })();

    const sharedHairGeo = new THREE.SphereGeometry(0.134, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    sharedHairGeo.rotateX(-0.18);
    sharedHairGeo.translate(0, 0.02, -0.015);

    const sharedHelperGlassesGeo = (() => {
      const rL = new THREE.TorusGeometry(0.03, 0.0055, 6, 12);
      rL.translate(-0.046, 0.012, 0.126);
      const rR = new THREE.TorusGeometry(0.03, 0.0055, 6, 12);
      rR.translate(0.046, 0.012, 0.126);
      const br = new THREE.BoxGeometry(0.03, 0.006, 0.008);
      br.translate(0, 0.015, 0.128);
      return mergeStaticGeos([rL, rR, br]);
    })();

    const sharedLeadGlassesGeo = (() => {
      const rL = new THREE.TorusGeometry(0.026, 0.0048, 6, 10);
      rL.translate(-0.044, 0.013, 0.124);
      const rR = new THREE.TorusGeometry(0.026, 0.0048, 6, 10);
      rR.translate(0.044, 0.013, 0.124);
      const br = new THREE.BoxGeometry(0.026, 0.005, 0.007);
      br.translate(0, 0.015, 0.125);
      return mergeStaticGeos([rL, rR, br]);
    })();

    const sharedPalmGeo = new THREE.SphereGeometry(0.041, 10, 8);
    const sharedLinenCuffGeo = new THREE.CylinderGeometry(0.036, 0.037, 0.024, 8);
    sharedLinenCuffGeo.rotateX(Math.PI / 2);
    sharedLinenCuffGeo.translate(0, 0, -0.032);
    const sharedCuffGeo = new THREE.CylinderGeometry(0.039, 0.041, 0.135, 8);
    sharedCuffGeo.rotateX(Math.PI / 2);
    sharedCuffGeo.translate(0, 0, -0.105);

    const sharedScrollTubeGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.38, 10);
    sharedScrollTubeGeo.rotateZ(-0.35);
    const sharedScrollRibbonGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.042, 10);
    sharedScrollRibbonGeo.rotateZ(-0.35);
    const sharedActiveRingGeo = new THREE.RingGeometry(0.32, 0.4, 24);
    const sharedScreenPlaneGeo = new THREE.PlaneGeometry(0.58, 0.32);

    function buildSculptedNPC({
      shirtColor,
      trouserColor = 0x242b35,
      hairColor = 0x3b2c20,
      skinColor = 0xeadac7,
      fabricRoughness = 0.82,
      fabricMetalness = 0.04,
      isHelper = false,
      isSubagent = false,
      seated = false,
    }) {
      const npc = new THREE.Group();
      const fallbackGroup = new THREE.Group();
      npc.add(fallbackGroup);
      const matShirt = new THREE.MeshStandardMaterial({
        color: shirtColor,
        roughness: fabricRoughness,
        metalness: fabricMetalness,
      });
      const matTrousers =
        trouserColor === 0x242b35
          ? matDefaultTrousers
          : new THREE.MeshStandardMaterial({ color: trouserColor, roughness: 0.88, metalness: 0.02 });
      const matSkin = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.54, metalness: 0.02 });
      const matHair = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.76, metalness: 0.04 });

      // Articulated hip-pivoted trouser legs + burnished leather shoes (standing OR seated cleanly on stool!)
      function makeLeg(xOff) {
        const pivot = new THREE.Group();
        pivot.position.set(xOff, seated ? 0.505 : 0.54, seated ? -0.01 : 0);
        const leg = new THREE.Mesh(seated ? sharedSeatedLegGeo : sharedLegGeo, matTrousers);
        leg.castShadow = true;
        leg.receiveShadow = true;
        const shoe = new THREE.Mesh(seated ? sharedSeatedShoeGeo : sharedShoeGeo, matShoe);
        shoe.castShadow = true;
        shoe.receiveShadow = true;
        pivot.add(leg, shoe);
        return pivot;
      }
      const legL = makeLeg(seated ? -0.092 : -0.085);
      const legR = makeLeg(seated ? 0.092 : 0.085);
      fallbackGroup.add(legL, legR);

      // Sculpted LatheGeometry tailored coat / tweed jacket / waxed-cotton smock
      const upperBody = new THREE.Group();
      upperBody.position.y = seated ? -0.035 : 0;
      fallbackGroup.add(upperBody);

      const torso = new THREE.Mesh(sculptedTorsoGeo, matShirt);
      torso.position.y = 0.52;
      torso.castShadow = true;
      torso.receiveShadow = true;
      upperBody.add(torso);

      // Merged shoulders & upper sleeves + belt + merged linen & brass hardware
      const shouldersArms = new THREE.Mesh(sharedShouldersArmsGeo, matShirt);
      shouldersArms.castShadow = true;
      shouldersArms.receiveShadow = true;
      const belt = new THREE.Mesh(sharedBeltGeo, matBelt);
      belt.receiveShadow = true;
      const linenTrim = new THREE.Mesh(
        isHelper ? sharedHelperLinenGeo : isSubagent ? sharedSubCollarGeo : sharedLeadLinenGeo,
        matLinen
      );
      linenTrim.receiveShadow = true;
      const brassTrim = new THREE.Mesh(
        isHelper ? sharedHelperBrassGeo : isSubagent ? sharedSubBrassGeo : sharedLeadBrassGeo,
        matBrass
      );
      upperBody.add(shouldersArms, belt, linenTrim, brassTrim);

      if (isSubagent) {
        const apron = new THREE.Mesh(sharedApronGeo, matApron);
        apron.receiveShadow = true;
        upperBody.add(apron);
      }

      // Neck & articulated headPivot with eyes, hair cap, and merged spectacles
      const neck = new THREE.Mesh(sharedNeckGeo, matSkin);
      upperBody.add(neck);

      const headPivot = new THREE.Group();
      headPivot.position.y = 1.24;
      upperBody.add(headPivot);

      const head = new THREE.Mesh(sharedHeadGeo, matSkin);
      head.castShadow = true;
      head.receiveShadow = true;
      const eyes = new THREE.Mesh(sharedEyesGeo, matEye);
      const hair = new THREE.Mesh(sharedHairGeo, matHair);
      hair.receiveShadow = true;
      headPivot.add(head, eyes, hair);

      if (isHelper) {
        headPivot.add(new THREE.Mesh(sharedHelperGlassesGeo, matBrass));
      } else if (!isSubagent) {
        headPivot.add(new THREE.Mesh(sharedLeadGlassesGeo, matIron));
      }

      // Articulated hands + cuffed forearms
      function makeHand(xOff, zOff) {
        const hg = new THREE.Group();
        hg.position.set(xOff, 0.82, zOff);
        const palm = new THREE.Mesh(sharedPalmGeo, matSkin);
        const linenCuff = new THREE.Mesh(sharedLinenCuffGeo, matLinen);
        const cuff = new THREE.Mesh(sharedCuffGeo, matShirt);
        hg.add(palm, linenCuff, cuff);
        return hg;
      }
      const handL = makeHand(-0.15, isHelper ? 0.22 : 0.27);
      const handR = makeHand(0.15, isHelper ? 0.24 : 0.27);
      upperBody.add(handL, handR);

      if (isSubagent) {
        fallbackGroup.scale.setScalar(0.94);
      }

      return { npc, fallbackGroup, torso, headPivot, handL, handR, legL, legR };
    }

    // =========================================================================
    // 1B. QUATERNIUS CC0 MODULAR CHARACTER RIG SYSTEM (Three.js r160 SkinnedMesh)
    // =========================================================================
    const _qRoot = new THREE.Quaternion();
    const _qParent = new THREE.Quaternion();
    const _qParentInv = new THREE.Quaternion();
    const _qDelta = new THREE.Quaternion();
    const _qLocalDelta = new THREE.Quaternion();
    const _vAxis = new THREE.Vector3();
    const AXIS_X = new THREE.Vector3(1, 0, 0);
    const AXIS_Y = new THREE.Vector3(0, 1, 0);
    const AXIS_Z = new THREE.Vector3(0, 0, 1);

    // Roll-independent rotation: applies `angle` around an axis expressed in `root` local space
    function rotateBoneInRootSpace(bone, root, rootAxis, angle) {
      if (!bone || !bone.parent || !root || Math.abs(angle) < 1e-5) return;
      root.updateWorldMatrix(true, false);
      bone.parent.updateWorldMatrix(true, false);
      root.getWorldQuaternion(_qRoot);
      _vAxis.copy(rootAxis).applyQuaternion(_qRoot).normalize();
      bone.parent.getWorldQuaternion(_qParent);
      _qParentInv.copy(_qParent).invert();
      _qDelta.setFromAxisAngle(_vAxis, angle);
      _qLocalDelta.copy(_qParentInv).multiply(_qDelta).multiply(_qParent);
      bone.quaternion.premultiply(_qLocalDelta).normalize();
    }

    // Soft radial moving contact shadow texture (shared across moving Helper & seated stools)
    function createSoftContactShadowMat() {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
      g.addColorStop(0, "rgba(28, 22, 16, 0.42)");
      g.addColorStop(0.55, "rgba(28, 22, 16, 0.16)");
      g.addColorStop(1, "rgba(28, 22, 16, 0.0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      return new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
    }
    const sharedContactShadowMat = createSoftContactShadowMat();

    const gltfLoader = typeof THREE.GLTFLoader === "function" ? new THREE.GLTFLoader() : null;
    const glbCache = new Map();
    const NPC_MANIFEST =
      (window.CROZIER_ASSET_MANIFEST && window.CROZIER_ASSET_MANIFEST.npcs) || {};

    function loadNpcArchetype(key) {
      if (!gltfLoader || !THREE.SkeletonUtils || typeof THREE.SkeletonUtils.clone !== "function") {
        return Promise.resolve(null);
      }
      const entry = NPC_MANIFEST[key];
      const url = (entry && entry.url) || `./assets/models/npcs/${key}.glb`;
      if (!glbCache.has(url)) {
        glbCache.set(
          url,
          new Promise((resolve) => {
            gltfLoader.load(
              url,
              (gltf) => resolve(gltf),
              undefined,
              (err) => {
                console.warn("[CrozierNPCs] GLB load fallback:", url, err);
                resolve(null);
              }
            );
          })
        );
      }
      return glbCache.get(url);
    }

    function pickClip(clips, names) {
      if (!Array.isArray(clips)) return null;
      for (let i = 0; i < names.length; i++) {
        const wanted = names[i];
        const exact = clips.find((c) => c && c.name === wanted);
        if (exact) return exact;
        const suffix = clips.find((c) => c && c.name && c.name.endsWith("|" + wanted));
        if (suffix) return suffix;
      }
      return clips[0] || null;
    }

    function applyCotswoldPalette(model, palette) {
      if (!palette) return;
      model.traverse((obj) => {
        if (obj.name === "Backpack") {
          obj.visible = false;
          return;
        }
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;

        const tuneMat = (srcMat) => {
          if (!srcMat) return srcMat;
          const m = srcMat.clone();
          const name = String(m.name || "");
          if (palette[name] !== undefined) {
            m.color.setHex(palette[name]);
          }
          // Tactile matte Cotswold studio material feel (never glossy plastic)
          if (/skin/i.test(name)) {
            m.roughness = 0.66;
            m.metalness = 0.01;
          } else if (/eye/i.test(name)) {
            m.roughness = 0.25;
            m.metalness = 0.05;
          } else if (/gold|tie/i.test(name)) {
            m.roughness = 0.36;
            m.metalness = 0.32;
          } else if (/black|brown|shoe|boot/i.test(name)) {
            m.roughness = 0.56;
            m.metalness = 0.05;
          } else {
            m.roughness = 0.80;
            m.metalness = 0.02;
          }
          if ("envMapIntensity" in m) m.envMapIntensity = 0.52;
          m.needsUpdate = true;
          return m;
        };

        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(tuneMat);
        } else {
          obj.material = tuneMat(obj.material);
        }
      });
    }

    function attachQuaterniusRig(slot, opts) {
      const {
        archetype,
        palette,
        targetHeight = 1.62,
        nativeHeight = archetype && archetype.startsWith("woman_") ? 1.80 : 1.90,
        seated = false,
        seatDropY = -0.34,
        seatShiftZ = -0.05,
        hideFolio = false,
      } = opts;

      // Keep fallback mannequin hidden while the local Quaternius GLB loads (no brief flash on hard refresh!)
      if (slot.fallbackGroup) slot.fallbackGroup.visible = false;
      if (hideFolio && slot.folio) slot.folio.visible = false;

      loadNpcArchetype(archetype).then((gltf) => {
        if (!gltf || !gltf.scene) {
          if (slot.fallbackGroup) slot.fallbackGroup.visible = true;
          if (hideFolio && slot.folio) slot.folio.visible = true;
          return;
        }
        const cloned = THREE.SkeletonUtils.clone(gltf.scene);
        applyCotswoldPalette(cloned, palette);

        // Exact Quaternius scale (CharacterArmature has 100x bone scale so Box3.setFromObject
        // reads raw 0.019m unskinned coords; use verified native skinned height 1.90m / 1.80m!)
        const wrap = new THREE.Group();
        wrap.add(cloned);
        const s = targetHeight / nativeHeight;
        cloned.scale.setScalar(s);
        cloned.position.set(0, 0, 0);

        if (seated) {
          wrap.position.set(0, seatDropY, seatShiftZ);
        }

        // Index key bones (GLTFLoader strips dots from Blender names: "UpperLeg.L" -> "UpperLegL")
        const bones = {};
        cloned.traverse((n) => {
          if (n.isBone && n.name) {
            bones[n.name] = n;
            bones[n.name.replace(/[^a-zA-Z0-9]/g, "")] = n;
          }
        });

        // Set up AnimationMixer with core studio clips
        const mixer = new THREE.AnimationMixer(cloned);
        const clips = gltf.animations || [];
        const clipIdle = pickClip(clips, ["Idle_Neutral", "Idle"]);
        const clipWalk = pickClip(clips, ["Walk"]);
        const clipTalk = pickClip(clips, ["Interact", "Wave", "Idle"]);
        const clipWave = pickClip(clips, ["Wave", "Interact"]);

        const actions = {
          idle: clipIdle ? mixer.clipAction(clipIdle) : null,
          walk: clipWalk ? mixer.clipAction(clipWalk) : null,
          talk: clipTalk ? mixer.clipAction(clipTalk) : null,
          wave: clipWave ? mixer.clipAction(clipWave) : null,
        };
        if (actions.walk) actions.walk.timeScale = 1.28;
        if (actions.talk) actions.talk.timeScale = 0.72;
        if (actions.idle) {
          actions.idle.timeScale = seated ? 0.65 : 0.85;
          actions.idle.time = (slot.phase || 0) * 0.43;
          actions.idle.play();
        }

        const parentRoot = slot.root || slot.npc;
        parentRoot.add(wrap);

        // Remove fallback procedural meshes once articulated GLB is mounted (saves 20 draw calls/NPC!)
        if (slot.fallbackGroup && slot.fallbackGroup.parent) {
          slot.fallbackGroup.parent.remove(slot.fallbackGroup);
        }
        if (hideFolio && slot.folio) {
          slot.folio.visible = false;
        }

        // Prime initial Idle_Neutral frame and snapshot clean base quaternions so procedural
        // seated/head poses NEVER accumulate across frames on constant AnimationMixer tracks!
        mixer.update(0.016);
        const baseQuats = {};
        const SNAPSHOT_BONES = [
          "Torso", "Chest", "Neck", "Head",
          "ShoulderL", "ShoulderR",
          "UpperLegL", "UpperLegR", "LowerLegL", "LowerLegR",
          "UpperArmL", "UpperArmR", "LowerArmL", "LowerArmR",
          "FootL", "FootR",
        ];
        for (let i = 0; i < SNAPSHOT_BONES.length; i++) {
          const k = SNAPSHOT_BONES[i];
          if (bones[k]) baseQuats[k] = bones[k].quaternion.clone();
        }

        slot.glbRig = {
          wrap,
          model: cloned,
          mixer,
          bones,
          baseQuats,
          actions,
          currentAction: actions.idle,
          activeState: "idle",
          headYaw: 0,
          headPitch: 0,
          lodAccumDt: 0,
          lodTick: 0,
          seated,
        };

        if (seated) {
          applySeatedBonePose(slot, 0, 0, 0);
        }
      });
    }

    function crossfadeRigState(glbRig, nextState) {
      if (!glbRig || glbRig.activeState === nextState) return;
      const nextAct = glbRig.actions[nextState] || glbRig.actions.idle;
      if (!nextAct) return;
      const prevAct = glbRig.currentAction;
      if (prevAct && prevAct !== nextAct) {
        nextAct.reset().setEffectiveTimeScale(nextState === "walk" ? 1.28 : nextState === "talk" ? 0.72 : 0.85).setEffectiveWeight(1).play();
        prevAct.crossFadeTo(nextAct, 0.22, false);
      } else {
        nextAct.reset().play();
      }
      glbRig.currentAction = nextAct;
      glbRig.activeState = nextState;
    }

    const _vKneeWorld = new THREE.Vector3();
    function applySeatedBonePose(slot, elapsed, desiredHeadYaw, desiredHeadPitch) {
      const rig = slot.glbRig;
      if (!rig) return;
      const root = slot.root || slot.npc;
      const b = rig.bones;
      const bq = rig.baseQuats || {};
      const torsoB = b["Torso"];
      const chestB = b["Chest"];
      const shoulderL = b["ShoulderL"] || b["Shoulder.L"];
      const shoulderR = b["ShoulderR"] || b["Shoulder.R"];
      const uLegL = b["UpperLegL"] || b["UpperLeg.L"];
      const uLegR = b["UpperLegR"] || b["UpperLeg.R"];
      const lLegL = b["LowerLegL"] || b["LowerLeg.L"];
      const lLegR = b["LowerLegR"] || b["LowerLeg.R"];
      const footL = b["FootL"] || b["Foot.L"];
      const footR = b["FootR"] || b["Foot.R"];
      const uArmL = b["UpperArmL"] || b["UpperArm.L"];
      const uArmR = b["UpperArmR"] || b["UpperArm.R"];
      const lArmL = b["LowerArmL"] || b["LowerArm.L"];
      const lArmR = b["LowerArmR"] || b["LowerArm.R"];
      const head = b["Head"];

      // Always restore clean Idle_Neutral base quaternions first so constant tracks never drift/accumulate
      if (torsoB && bq.Torso) torsoB.quaternion.copy(bq.Torso);
      if (chestB && bq.Chest) chestB.quaternion.copy(bq.Chest);
      if (shoulderL && bq.ShoulderL) shoulderL.quaternion.copy(bq.ShoulderL);
      if (shoulderR && bq.ShoulderR) shoulderR.quaternion.copy(bq.ShoulderR);
      if (uLegL && bq.UpperLegL) uLegL.quaternion.copy(bq.UpperLegL);
      if (uLegR && bq.UpperLegR) uLegR.quaternion.copy(bq.UpperLegR);
      if (lLegL && bq.LowerLegL) lLegL.quaternion.copy(bq.LowerLegL);
      if (lLegR && bq.LowerLegR) lLegR.quaternion.copy(bq.LowerLegR);
      if (uArmL && bq.UpperArmL) uArmL.quaternion.copy(bq.UpperArmL);
      if (uArmR && bq.UpperArmR) uArmR.quaternion.copy(bq.UpperArmR);
      if (lArmL && bq.LowerArmL) lArmL.quaternion.copy(bq.LowerArmL);
      if (lArmR && bq.LowerArmR) lArmR.quaternion.copy(bq.LowerArmR);
      if (footL && bq.FootL) footL.quaternion.copy(bq.FootL);
      if (footR && bq.FootR) footR.quaternion.copy(bq.FootR);
      if (head && bq.Head) head.quaternion.copy(bq.Head);

      // Thighs horizontal forward over leather stool cushion (+Z), slight natural knee splay
      rotateBoneInRootSpace(uLegL, root, AXIS_X, -1.36);
      rotateBoneInRootSpace(uLegR, root, AXIS_X, -1.36);
      rotateBoneInRootSpace(uLegL, root, AXIS_Y, 0.12);
      rotateBoneInRootSpace(uLegR, root, AXIS_Y, -0.12);
      // Shins bent cleanly back down vertically in front of the stool
      rotateBoneInRootSpace(lLegL, root, AXIS_X, 1.42);
      rotateBoneInRootSpace(lLegR, root, AXIS_X, 1.42);

      // Keep detached IK Foot bones grounded directly beneath the bent knees
      if (lLegL && footL && footL.parent) {
        lLegL.updateWorldMatrix(true, false);
        lLegL.getWorldPosition(_vKneeWorld);
        _vKneeWorld.y = 0.025;
        footL.parent.updateWorldMatrix(true, false);
        footL.position.copy(footL.parent.worldToLocal(_vKneeWorld));
      }
      if (lLegR && footR && footR.parent) {
        lLegR.updateWorldMatrix(true, false);
        lLegR.getWorldPosition(_vKneeWorld);
        _vKneeWorld.y = 0.025;
        footR.parent.updateWorldMatrix(true, false);
        footR.position.copy(footR.parent.worldToLocal(_vKneeWorld));
      }

      // Per-NPC staggered micro-life rhythm (no two colleagues move in synchronized lockstep!)
      const phase = slot.phase || 0;
      const variant = slot.idleVariant || 0;
      const working = Boolean(
        slot.isWorking || slot.isSelected || slot.state === "working" || slot.state === "running" || slot.state === "active"
      );
      const lookBlend = Math.min(1, Math.abs(desiredHeadYaw) * 1.6);

      // Occasional subtle lean-back stretch & shoulder shift (~3.2s smooth arc once every 16–25s)
      const stretchPeriod = 16.5 + variant * 2.4;
      const stretchPhase = (elapsed + phase * 3.1) % stretchPeriod;
      let stretchAmt = 0;
      if (stretchPhase < 3.2) {
        const s = Math.sin((stretchPhase / 3.2) * Math.PI);
        stretchAmt = s * s * (1 - lookBlend * 0.65);
      }
      const breathLean = Math.sin(elapsed * (1.35 + (variant % 3) * 0.18) + phase) * 0.014;
      const swayZ = Math.sin(elapsed * 0.42 + phase * 1.4) * 0.024 * (1 - lookBlend * 0.5);

      if (chestB) {
        rotateBoneInRootSpace(chestB, root, AXIS_X, breathLean - stretchAmt * 0.068);
        rotateBoneInRootSpace(chestB, root, AXIS_Z, swayZ);
      }
      if (shoulderL) {
        rotateBoneInRootSpace(shoulderL, root, AXIS_Z, -stretchAmt * 0.055 + swayZ * 0.4);
      }
      if (shoulderR) {
        rotateBoneInRootSpace(shoulderR, root, AXIS_Z, stretchAmt * 0.055 + swayZ * 0.4);
      }

      // Organic typing rhythm bursts alternating with thoughtful notebook-check pauses
      const burstWave = clamp(0.5 + 0.85 * Math.sin(elapsed * (0.44 + (variant % 3) * 0.09) + phase * 1.7), 0, 1);
      const activeBurst = working ? 0.45 + 0.55 * burstWave : 0.18 + 0.82 * burstWave;
      const typeFreq = working ? 7.4 + (variant % 3) * 0.6 : 2.6 + (variant % 2) * 0.5;
      const typeAmp = (working ? 0.072 : 0.024) * activeBurst * (1 - stretchAmt * 0.65);
      const tL = Math.sin(elapsed * typeFreq + phase) * typeAmp;
      const tR = Math.cos(elapsed * (typeFreq + 0.85) + phase * 1.3) * typeAmp;

      // Thoughtful pause: slight notebook glance & subtle right-hand desk-note shift
      const pauseFactor = (1 - burstWave) * (1 - lookBlend) * (1 - stretchAmt);
      const noteHandLift = pauseFactor * (variant % 2 === 0 ? 0.075 : -0.045);

      rotateBoneInRootSpace(uArmL, root, AXIS_X, -0.44 + tL * 0.35 + stretchAmt * 0.08);
      rotateBoneInRootSpace(uArmR, root, AXIS_X, -0.44 + tR * 0.35 + stretchAmt * 0.08 - noteHandLift * 0.4);
      rotateBoneInRootSpace(uArmL, root, AXIS_Z, -0.10 - stretchAmt * 0.04);
      rotateBoneInRootSpace(uArmR, root, AXIS_Z, 0.10 + stretchAmt * 0.04);
      rotateBoneInRootSpace(lArmL, root, AXIS_X, -0.96 + tL + stretchAmt * 0.14);
      rotateBoneInRootSpace(lArmR, root, AXIS_X, -0.96 + tR + stretchAmt * 0.14 - noteHandLift);
      rotateBoneInRootSpace(lArmL, root, AXIS_Y, -0.22);
      rotateBoneInRootSpace(lArmR, root, AXIS_Y, 0.22 + pauseFactor * 0.08);

      // Subtle desk-focus & notebook glance + smooth 5.5m eye-contact head tracking + warm welcome nod
      const notePitch = pauseFactor * 0.085;
      const noteYaw = pauseFactor * (variant % 2 === 0 ? 0.13 : -0.11);
      const nod = (working ? Math.sin(elapsed * 2.9 + phase) * 0.026 + 0.11 : 0.065) + notePitch;
      let welcomeNod = 0;
      if (slot.welcomeNodStart > 0) {
        const u = (elapsed - slot.welcomeNodStart) / 0.85;
        if (u >= 0 && u <= 1) {
          welcomeNod = Math.sin(u * Math.PI) * 0.145;
        }
      }
      if (head) {
        rotateBoneInRootSpace(head, root, AXIS_Y, desiredHeadYaw + noteYaw);
        rotateBoneInRootSpace(head, root, AXIS_X, desiredHeadPitch + welcomeNod + nod * (1 - lookBlend));
      }
    }

    // Unified single-bubble studio whispers (swaps cleanly into the avatar's single pill when Sam walks close!)
    let publicMode = false;

    const PUBLIC_HELPER_WHISPERS = [
      "Welcome to Crozier HQ in St Briavels.",
      "Click me anytime for a 2-minute guided tour.",
      "All seven barn spaces are open to explore.",
      "Fresh Crozier editions wait in the Library.",
    ];

    const PUBLIC_STUDIO_LEADS = [
      {
        role: "Mechanical CAD Lead",
        status: "Cutter Head & Chassis",
        dot: "#E6BC4C",
        working: true,
        deskState: "working",
        bio: "Designs the 43° stainless shear anvil, blade geometry, and 3D-printed housings for Crozier's selective bracken cutter.",
        monitorLines: ["REV F.2 CUTTER HEAD", "43° ANVIL LEAD-IN CAD", "A1 MINI PETG PARTS"],
      },
      {
        role: "Vision & Policy Lead",
        status: "Stem Detection & ACT",
        dot: "#E6BC4C",
        working: true,
        deskState: "working",
        bio: "Trains wrist-camera stem detection and imitation-learning policies so Crozier trims bracken while sparing bluebells and dog-violets.",
        monitorLines: ["YOLO11 BRACKEN POSE", "WILDFLOWER SAFETY MASK", "ACT-V3.1 POLICY EVAL"],
      },
      {
        role: "Hardware & Bench Lead",
        status: "Jetson Orin & Power PCB",
        dot: "#E6BC4C",
        working: true,
        deskState: "working",
        bio: "Builds the Rev F.2.1 carrier PCB, repurposed hoverboard drive mule, hardware E-stop safety relay, and indoor bench rigs.",
        monitorLines: ["JETSON ORIN NANO 8GB", "REV F.2.1 SAFETY RELAY", "HOVERBOARD DRIVE MULE"],
      },
      {
        role: "Field Ecologist",
        status: "St Briavels Meadow",
        dot: "#7FA650",
        working: false,
        deskState: "done",
        bio: "Maps bracken rhizome depletion across Gloucestershire slopes and tracks native wildflower recovery after late-May and July cuts.",
        monitorLines: ["PTERIDIUM AQUILINUM", "LATE-MAY & JULY CUTS", "WYE VALLEY WILDFLOWERS"],
      },
    ];

    const STUDIO_WHISPERS = {
      0: [
        "Good morning, Sam — benches are warm.",
        "All seven rooms open whenever you're ready.",
        "Wye Valley mist clearing past the arches.",
        "Fresh field notes on the Library table.",
      ],
      1: [
        "Checking wrist-cam exposure curves…",
        "Checking bluebell & dog-violet recall…",
        "Reviewing latest Field 5 stem detections.",
      ],
      2: [
        "Comparing ACT-v3.1 force peaks on S8-OFF…",
        "Checking 43° anvil lead-in clearance.",
        "Bench servo telemetry looking steady.",
      ],
      3: [
        "Bracken rhizomes dormant under the frost.",
        "Planning the late-May & July cut window…",
        "Cross-checking St Briavels slope grades.",
      ],
      4: [
        "Verifying Rev F.2.1 e-stop relay timing…",
        "Drafting the next Crozier broadsheet.",
        "Keeping the workbench CAD plates current.",
      ],
    };

    const AUTOMATED_PROMPT_PREFIXES = [
      "you are the same hostile",
      "you are a hostile",
      "perform a brutal",
      "do not call any tools",
      "independent strict",
      "audit the following",
      "act as an adversarial",
    ];

    function isAutomatedNoiseConversation(conv) {
      if (!conv) return true;
      const t = String(conv.title || conv.name || "").trim().toLowerCase();
      if (!t || t === "(untitled)") return true;
      return AUTOMATED_PROMPT_PREFIXES.some((p) => t.startsWith(p));
    }

    function cleanAgentRoleLabel(rawRole, idx) {
      const s = String(rawRole || "").trim();
      if (!s) return `Studio Agent ${idx + 1}`;
      const low = s.toLowerCase();
      if (low.includes("wrist") || low.includes("camera") || low.includes("base camera")) return "Camera & Vision Audit";
      if (low.includes("dagger") || low.includes("act-v3") || low.includes("bluesky")) return "ACT-v3.1 DAgger Trainer";
      if (low.includes("yolo") || low.includes("pose")) return "YOLO Pose Engineer";
      if (low.includes("flow") || /^agent\s+[0-9a-f]{6}$/i.test(s)) return "Studio Visual Operator";
      // Shorten long raw-prompt sentences gracefully to a crisp title
      if (s.length > 32 && (low.startsWith("sam asked") || low.startsWith("execute ") || low.startsWith("please ") || low.startsWith("you are "))) {
        const cleaned = s.replace(/^(sam asked|execute track \d+ of sam's token burn:|execute|please)\s*/i, "").trim();
        return truncate(cleaned, 28);
      }
      return truncate(s, 28);
    }

    function formatShortAge(ageSeconds) {
      const sec = Number(ageSeconds);
      if (!Number.isFinite(sec) || sec < 0) return "";
      if (sec < 90) return "just now";
      if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
      if (sec < 86400) return `${Math.round(sec / 3600)}h ago`;
      return `${Math.round(sec / 86400)}d ago`;
    }

    let _cachedAtmMood = "morning";
    let _lastAtmCheck = -10;
    function readAtmosphereMoodCached(elapsed) {
      if (elapsed - _lastAtmCheck < 0.5) return _cachedAtmMood;
      _lastAtmCheck = elapsed;
      const atm = window.CrozierAtmosphere;
      if (!atm) return (_cachedAtmMood = "morning");
      try {
        if (typeof atm.getMode === "function") return (_cachedAtmMood = String(atm.getMode() || "morning").toLowerCase());
        if (typeof atm.getPreset === "function") return (_cachedAtmMood = String(atm.getPreset() || "morning").toLowerCase());
        if (typeof atm.getState === "function") {
          const st = atm.getState();
          if (st && (st.mode || st.preset || st.name)) {
            return (_cachedAtmMood = String(st.mode || st.preset || st.name).toLowerCase());
          }
        }
        if (atm.mode) return (_cachedAtmMood = String(atm.mode).toLowerCase());
        if (atm.preset) return (_cachedAtmMood = String(atm.preset).toLowerCase());
        if (atm.currentPreset) return (_cachedAtmMood = String(atm.currentPreset).toLowerCase());
      } catch (_) {}
      return (_cachedAtmMood = "morning");
    }

    let _cachedChatOpen = false;
    let _lastChatCheck = -10;
    function isChatOpenCached(elapsed) {
      if (elapsed - _lastChatCheck < 0.25) return _cachedChatOpen;
      _lastChatCheck = elapsed;
      if (typeof document === "undefined") return false;
      const el = document.getElementById("chat-overlay");
      if (el && !el.hidden && el.offsetParent !== null) {
        return (_cachedChatOpen = true);
      }
      return (_cachedChatOpen = Boolean(document.body && document.body.classList.contains("chat-open")));
    }

    function applyUnifiedPill(slot, role, status, dotColor, isWhisper) {
      const key = `${isWhisper ? "W" : "S"}|${role}|${status}|${dotColor}`;
      if (slot.lastPillKey === key) return;
      slot.lastPillKey = key;
      updateSpriteTexture(
        slot.pillMat,
        T.createStatusPillTexture(role, status, dotColor, { whisper: isWhisper })
      );
    }

    function updatePillDistanceFade(slot, distToSam, safeDt, forceFull = false) {
      if (!slot.pillMat || !slot.pillSprite) return;
      let target = 0.92;
      if (helperSlot && helperSlot.tourActive) {
        target = 0.0;
      } else if (!forceFull) {
        if (distToSam > 10.5) target = 0.0;
        else if (distToSam > 6.5) target = 0.92 * (1 - (distToSam - 6.5) / 4.0);
      }
      const cur = slot.pillMat.opacity;
      const next = cur + (target - cur) * Math.min(1, safeDt * 6.0);
      slot.pillMat.opacity = next;
      slot.pillSprite.visible = next > 0.03;
    }

    function updateSlotWhisper(slot, distToSam, elapsed, safeDt, suppress) {
      const phrases =
        slot.isMainHelper && publicMode
          ? PUBLIC_HELPER_WHISPERS
          : STUDIO_WHISPERS[slot.slotIndex] || STUDIO_WHISPERS[1];
      const wantsWhisper = !suppress && (slot.whisperShown ? distToSam < 4.2 : distToSam < 3.4);

      if (wantsWhisper) {
        const rotateInterval = 15 + (slot.slotIndex % 3) * 2.5;
        if (!slot.whisperShown || elapsed - (slot.lastWhisperChange || -100) >= rotateInterval) {
          slot.whisperIdx = ((slot.whisperIdx || 0) + (slot.whisperShown ? 1 : 0)) % phrases.length;
          slot.whisperText = phrases[slot.whisperIdx];
          slot.lastWhisperChange = elapsed;
        }
        slot.whisperShown = true;
        const header = slot.isMainHelper ? "Personal Helper" : (slot.basePillTitle || (slot.def && slot.def.defaultRole) || "Studio Lead");
        applyUnifiedPill(slot, header, slot.whisperText, "#C96442", true);
      } else if (slot.whisperShown) {
        slot.whisperShown = false;
        if (slot.basePillTitle) {
          applyUnifiedPill(slot, slot.basePillTitle, slot.basePillStatus || "Ready", slot.basePillDot || "#D9AE35", false);
        }
      }
      updatePillDistanceFade(slot, distToSam, safeDt, slot.isMainHelper && (slot.speaking || slot.walking));
    }

    function buildGlowingScroll() {
      const glowingScroll = new THREE.Group();
      glowingScroll.position.set(0.24, 0.96, 0.24);
      const scrollTube = new THREE.Mesh(sharedScrollTubeGeo, matScrollTube);
      const ribbon = new THREE.Mesh(sharedScrollRibbonGeo, matClay);
      glowingScroll.add(scrollTube, ribbon);
      glowingScroll.visible = false;
      return glowingScroll;
    }

    function updateSpriteTexture(spriteMat, nextTex) {
      if (spriteMat.map && spriteMat.map !== nextTex) {
        spriteMat.map.dispose();
      }
      spriteMat.map = nextTex;
      spriteMat.needsUpdate = true;
    }

    // =========================================================================
    // 2. SLOT 0 — MAIN PERSONAL HELPER (Sunlit Botanical Gallery, Multi-Room Pathing!)
    // =========================================================================
    const helperRig = buildSculptedNPC({
      shirtColor: 0x143d6b, // Tailored Prussian wool coat
      trouserColor: 0x1c232c,
      hairColor: 0x2f251e,
      skinColor: 0xeadac7,
      fabricRoughness: 0.78,
      fabricMetalness: 0.04,
      isHelper: true,
    });
    const helperRoot = helperRig.npc;
    const helperPos = new THREE.Vector3(0.65, 0, -1.6);
    const helperTargetPos = new THREE.Vector3(0.65, 0, -1.6);
    helperRoot.position.copy(helperPos);
    helperRoot.rotation.y = -0.08; // faces South (+Z) toward Sam at spawn, slightly angled to center

    // Prussian-blue & burnished-brass briefing folio with corner clasps
    const folio = new THREE.Group();
    folio.position.set(0.2, 0.94, 0.28);
    folio.rotation.set(-0.35, -0.25, 0.12);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.024), matPrussian);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.282, 0.028), matBrass);
    spine.position.set(-0.105, 0, 0);
    const pageGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.188, 0.242),
      new THREE.MeshBasicMaterial({ color: 0xf7e6be })
    );
    pageGlow.position.z = 0.014;
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.032), matBrass);
    clasp.position.set(0.11, 0, 0);
    folio.add(cover, spine, pageGlow, clasp);
    helperRoot.add(folio);

    // Subtle warm speaking / presence ring + moving soft contact shadow around Helper's feet
    const helperContactDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.84),
      sharedContactShadowMat
    );
    helperContactDisc.rotation.x = -Math.PI / 2;
    helperContactDisc.position.y = 0.013;
    helperRoot.add(helperContactDisc);

    const helperRingMat = new THREE.MeshBasicMaterial({
      color: 0xd9ae35,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const helperRing = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 32), helperRingMat);
    helperRing.rotation.x = -Math.PI / 2;
    helperRing.position.y = 0.018;
    helperRoot.add(helperRing);

    const helperPillMat = new THREE.SpriteMaterial({
      map: T.createStatusPillTexture("Personal Helper", "Ready · Click or [H]", "#D9AE35"),
      transparent: true,
      depthWrite: false,
    });
    const helperPill = new THREE.Sprite(helperPillMat);
    helperPill.position.set(0, 1.94, 0);
    helperPill.scale.set(1.26, 0.24, 1);
    helperRoot.add(helperPill);

    scene.add(helperRoot);

    const helperInteractMeta = {
      type: "lead_npc",
      label: "Chat · Main Personal Helper",
      conversationId: null,
      title: "Main Personal Helper",
      isMainHelper: true,
      slotIndex: 0,
    };
    attachHitBox(helperRoot, 0.72, 1.88, 0.72, 0, 0.94, 0, helperInteractMeta);

    const helperSlot = {
      slotIndex: 0,
      isMainHelper: true,
      root: helperRoot,
      fallbackGroup: helperRig.fallbackGroup,
      glbRig: null,
      torso: helperRig.torso,
      headPivot: helperRig.headPivot,
      handL: helperRig.handL,
      handR: helperRig.handR,
      legL: helperRig.legL,
      legR: helperRig.legR,
      folio,
      ring: helperRing,
      ringMat: helperRingMat,
      pillSprite: helperPill,
      pillMat: helperPillMat,
      basePillTitle: "Personal Helper",
      basePillStatus: "Ready · Click or [H]",
      basePillDot: "#D9AE35",
      whisperText: "",
      whisperShown: false,
      whisperIdx: 0,
      lastWhisperChange: -100,
      wasNearSam: false,
      welcomeNodStart: -10,
      lastNodTime: -20,
      interactMeta: helperInteractMeta,
      pos: helperPos,
      targetPos: helperTargetPos,
      waypoints: [],
      rotY: -0.08,
      walking: false,
      speaking: false,
      _ringSpeaking: false,
      lastPillKey: "Personal Helper|Ready · Click or [H]|#D9AE35",
      summonedCount: 0,
      onArrive: null,
      conversationId: null,
      title: "Main Personal Helper",
      isActiveThread: true,
      phase: 0.4,
      tourActive: false,
      tourWalkSpeed: null,
      tourFacePos: null,
      tourFaceYaw: null,
      tourPointYaw: null,
      tourExhibitPos: null,
      tourPill: null,
      tourArrivalTime: -100,
      tourArmBlend: 0,
      tourPaused: false,
    };

    // Upgrade Helper to rigged Quaternius tailored Prussian-wool suit model
    attachQuaterniusRig(helperSlot, {
      archetype: "man_suit",
      targetHeight: 1.66,
      seated: false,
      hideFolio: true,
      palette: {
        Suit: 0x163d66,      // Tailored Prussian wool jacket & trousers
        White: 0xede6d6,     // Warm Cotswold linen shirt
        Tie: 0xc9963b,       // Burnished brass tie
        Black: 0x2b2019,     // Espresso leather brogues
        Skin: 0xe4c5a8,      // Warm natural skin
        Hair: 0x2f241c,      // Dark walnut hair
        Eyebrows: 0x2b2019,
      },
    });

    // =========================================================================
    // 3. SLOTS 1..4 — TEAM LEAD NPCs (Room 2: Foundry Studio & Agent Workroom)
    // =========================================================================
    const teamLeadDefs = [
      {
        slotIndex: 1,
        defaultRole: "Studio Lead I",
        shirtColor: 0x16416e, // Prussian wool
        fabricRoughness: 0.78,
        hairColor: 0x3b2a1e,
        skinColor: 0xeadac7,
        deskPos: [6.4, -2.9],
        npcPos: [6.4, -2.06],
        homeRotY: Math.PI + 0.12, // Seated cleanly facing desk & Gallery doorway
        glb: {
          archetype: "woman_casual",
          targetHeight: 1.56,
          seatDropY: -0.22,
          seatShiftZ: -0.06,
          palette: {
            White: 0xb55a3a,      // Terracotta Donegal sweater
            Orange: 0x2c323b,     // Charcoal wool trousers
            Grey: 0x5d574f,
            Brown: 0x3b281c,      // Leather boots
            Hair_Blond: 0xb08652, // Warm honey-blonde
            Hair_Brown: 0x5c3e26,
            Skin: 0xe6c8ac,
          },
        },
      },
      {
        slotIndex: 2,
        defaultRole: "Studio Lead II",
        shirtColor: 0x476428, // Waxed moss cotton
        fabricRoughness: 0.62,
        hairColor: 0x6b4b2a,
        skinColor: 0xe6d2bd,
        deskPos: [10.2, -2.9],
        npcPos: [10.2, -2.06],
        homeRotY: Math.PI, // Facing North (-Z)
        glb: {
          archetype: "man_field",
          targetHeight: 1.62,
          seatDropY: -0.21,
          seatShiftZ: -0.06,
          palette: {
            Green: 0x476428,      // Waxed moss field overshirt
            LightGreen: 0x617a43,
            Brown: 0x82735e,      // Warm stone chinos
            Brown2: 0x523c29,     // Leather belt/boots
            Grey: 0x3e3a34,
            Black: 0x2c221b,
            Gold: 0xc9963b,
            Hair: 0x2d221a,       // Dark walnut hair & beard
            Eyebrows: 0x2d221a,
            Skin: 0xe2c1a2,
          },
        },
      },
      {
        slotIndex: 3,
        defaultRole: "Studio Lead III",
        shirtColor: 0xb85c3b, // Terracotta Donegal tweed
        fabricRoughness: 0.88,
        hairColor: 0x2a2420,
        skinColor: 0xeadac7,
        deskPos: [6.6, 0.6],
        npcPos: [6.6, 1.44],
        homeRotY: Math.PI, // Facing North (-Z)
        glb: {
          archetype: "woman_studio",
          targetHeight: 1.56,
          seatDropY: -0.22,
          seatShiftZ: -0.06,
          palette: {
            LimeGreen: 0x1e4468,  // Deep Prussian wool studio dress
            Gold: 0xc9963b,       // Brass belt
            Red: 0x763b26,        // Warm auburn hair
            Brown: 0x3b271b,      // Leather shoes
            Skin: 0xe7cab0,
          },
        },
      },
      {
        slotIndex: 4,
        defaultRole: "Studio Lead IV",
        shirtColor: 0x355872, // Slate wool
        fabricRoughness: 0.82,
        hairColor: 0x523b28,
        skinColor: 0xe3ccb4,
        deskPos: [10.2, 0.6],
        npcPos: [10.2, 1.44],
        homeRotY: Math.PI, // Facing North (-Z)
        glb: {
          archetype: "man_casual",
          targetHeight: 1.62,
          seatDropY: -0.21,
          seatShiftZ: -0.06,
          palette: {
            LightBlue: 0x355872,  // Slate wool knit sweater
            Red_Dark: 0x343a33,   // Dark olive wool trousers
            White: 0xebe4d4,
            LightBrown: 0x4b3524,
            Hair: 0x4b3524,
            Eyebrows: 0x3d2a1c,
            Skin: 0xdfbe9f,
            Skin_Darker: 0xcaa484,
          },
        },
      },
    ];

    const teamLeadSlots = [];

    teamLeadDefs.forEach((def, idx) => {
      const bay = new THREE.Group();
      bay.position.set(def.deskPos[0], 0, def.deskPos[1]);

      const existingTopY =
        materials && typeof materials.studioDeskSurfaceY === "number"
          ? materials.studioDeskSurfaceY
          : probeExistingTableTopY(def.deskPos[0], def.deskPos[1]);
      const surfaceY = existingTopY !== null ? existingTopY : 0.768;

      if (existingTopY === null) {
        // Build full architectural honey-oak Foundry Studio desk
        const dTop = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.058, 0.82), matLightOak);
        dTop.position.y = 0.74;
        bay.add(dTop);
        const apron = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.06, 0.68), matDarkOak);
        apron.position.y = 0.685;
        bay.add(apron);
        [
          [-0.69, -0.33],
          [0.69, -0.33],
          [-0.69, 0.33],
          [0.69, 0.33],
        ].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.72, 10), matDarkOak);
          leg.position.set(lx, 0.36, lz);
          const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.025, 0.05, 10), matBrass);
          foot.position.set(lx, 0.025, lz);
          bay.add(leg, foot);
        });

        contactShadow(def.deskPos[0], def.deskPos[1], 1.84, 1.24);
        boxCollider(def.deskPos[0], def.deskPos[1], 1.66, 1.04);
      }

      // Always place a crisp saddle-leather studio drafting stool cleanly underneath the seated Lead!
      {
        const stoolSeat = new THREE.Mesh(sharedStoolSeatGeo, matLeather);
        stoolSeat.position.set(0, 0, 0.84);
        stoolSeat.receiveShadow = true;
        const stoolBase = new THREE.Mesh(sharedStoolBaseGeo, matIron);
        stoolBase.position.set(0, 0, 0.84);
        stoolBase.receiveShadow = true;
        bay.add(stoolSeat, stoolBase);
        boxCollider(def.deskPos[0], def.deskPos[1] + 0.84, 0.5, 0.5);
      }

      // Live thread studio monitor & keyboard merged into 1 iron mesh + screen plane (3 -> 1 iron draw call!)
      const deskIronGeo = (() => {
        const st = new THREE.CylinderGeometry(0.02, 0.035, 0.14, 8);
        st.translate(0, surfaceY + 0.07, -0.18);
        const mn = new THREE.BoxGeometry(0.64, 0.38, 0.035);
        mn.translate(0, surfaceY + 0.31, -0.18);
        const kbg = new THREE.BoxGeometry(0.38, 0.02, 0.14);
        kbg.translate(0, surfaceY + 0.012, 0.18);
        return mergeStaticGeos([st, mn, kbg]);
      })();
      const deskHardware = new THREE.Mesh(deskIronGeo, matIron);
      deskHardware.receiveShadow = true;
      const scrMat = new THREE.MeshBasicMaterial({
        map: T.createMonitorTexture(def.defaultRole.toUpperCase(), "#143D6B", [
          "FOUNDRY STUDIO READY",
          "WAITING FOR THREAD SYNC",
          "CLICK TO OPEN THREAD",
        ]),
      });
      const scr = new THREE.Mesh(sharedScreenPlaneGeo, scrMat);
      scr.position.set(0, surfaceY + 0.31, -0.16);
      bay.add(deskHardware, scr);

      let lamp = null;
      if (existingTopY === null) {
        lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.058, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xffe2a4 })
        );
        lamp.position.set(-0.56, surfaceY + 0.22, -0.14);
        const lStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.22, 8), matBrass);
        lStem.position.set(-0.56, surfaceY + 0.11, -0.14);
        bay.add(lamp, lStem);
      }

      if (existingTopY === null) enableShadows(bay, true, true);
      if (lamp) lamp.castShadow = false;
      scr.castShadow = false;
      deskHardware.castShadow = false;

      // Living Desk Signal: warm banker's lamp status beacon (centered inside barn.js brass lamp shade!) + deliverable prop
      const statusBulbMat = new THREE.MeshBasicMaterial({ color: 0x6b6154 });
      const statusBulb = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), statusBulbMat);
      statusBulb.position.set(-0.714, surfaceY + 0.34, -0.146);
      statusBulb.castShadow = false;
      bay.add(statusBulb);

      const artifactGroup = new THREE.Group();
      artifactGroup.position.set(0.54, surfaceY + 0.015, 0.08);
      artifactGroup.rotation.y = -0.22;
      const artPaper = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.014, 0.3),
        new THREE.MeshStandardMaterial({ color: 0xf6f1e4, roughness: 0.84 })
      );
      const artClip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.042), matBrass);
      artClip.position.set(0, 0.004, -0.11);
      const artPip = new THREE.Mesh(
        new THREE.SphereGeometry(0.016, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xc96442 })
      );
      artPip.position.set(0.08, 0.02, 0.1);
      artifactGroup.add(artPaper, artClip, artPip);
      artifactGroup.visible = false;
      bay.add(artifactGroup);

      const artifactMeta = {
        type: "desk_artifact",
        label: "Open Desk Deliverable",
        artifact: null,
      };
      attachHitBox(artifactGroup, 0.32, 0.18, 0.36, 0, 0.06, 0, artifactMeta);

      scene.add(bay);

      const homePos = new THREE.Vector3(def.npcPos[0], 0, def.npcPos[1]);
      const homeRotY = def.homeRotY;

      const rig = buildSculptedNPC({
        shirtColor: def.shirtColor,
        fabricRoughness: def.fabricRoughness,
        hairColor: def.hairColor,
        skinColor: def.skinColor,
        isHelper: false,
        seated: true,
      });
      const npc = rig.npc;
      npc.position.copy(homePos);
      npc.rotation.y = homeRotY;

      // Active-thread floor ring (lit in warm clay #C96442 when this thread is selected!)
      const activeRingMat = new THREE.MeshBasicMaterial({
        color: 0xc96442,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const activeRing = new THREE.Mesh(sharedActiveRingGeo, activeRingMat);
      activeRing.rotation.x = -Math.PI / 2;
      activeRing.position.y = 0.018;
      activeRing.visible = false;
      npc.add(activeRing);

      const pillMat = new THREE.SpriteMaterial({
        map: T.createStatusPillTexture(def.defaultRole, "Idle Thread", "#56627A"),
        transparent: true,
        depthWrite: false,
      });
      const pill = new THREE.Sprite(pillMat);
      pill.position.set(0, 1.82, 0);
      pill.scale.set(1.20, 0.23, 1);
      npc.add(pill);

      // Start empty until syncThreads populates genuinely live conversations
      npc.visible = false;
      scene.add(npc);

      const interactMeta = {
        type: "lead_npc",
        label: `Talk to · ${def.defaultRole}`,
        conversationId: null,
        title: def.defaultRole,
        isMainHelper: false,
        slotIndex: def.slotIndex,
      };
      attachHitBox(bay, 1.86, 1.18, 0.92, 0, 0.59, 0, interactMeta);
      attachHitBox(npc, 0.68, 1.84, 0.68, 0, 0.92, 0, interactMeta);

      const leadSlot = {
        slotIndex: def.slotIndex,
        isMainHelper: false,
        def,
        bay,
        npc,
        fallbackGroup: rig.fallbackGroup,
        glbRig: null,
        torso: rig.torso,
        headPivot: rig.headPivot,
        handL: rig.handL,
        handR: rig.handR,
        legL: rig.legL,
        legR: rig.legR,
        scrMat,
        pillSprite: pill,
        pillMat,
        basePillTitle: def.defaultRole,
        basePillStatus: "Idle Thread",
        basePillDot: "#56627A",
        whisperText: "",
        whisperShown: false,
        whisperIdx: idx % 3,
        lastWhisperChange: -100,
        wasNearSam: false,
        welcomeNodStart: -10,
        lastNodTime: -20,
        idleVariant: idx,
        activeRing,
        activeRingMat,
        statusBulbMat,
        artifactGroup,
        artifactMeta,
        interactMeta,
        deskState: "idle",
        homePos,
        homeRotY,
        conversationId: null,
        title: def.defaultRole,
        isWorking: false,
        isSelected: false,
        occupied: idx < 2,
        lastPillKey: `${def.defaultRole}|Idle Thread|#56627A`,
        lastScrKey: `${def.defaultRole}|init`,
        phase: (idx + 1) * 1.7,
      };
      teamLeadSlots.push(leadSlot);

      if (def.glb) {
        attachQuaterniusRig(leadSlot, Object.assign({ seated: true }, def.glb));
      }
    });

    // =========================================================================
    // 4. SLOTS 5..8 — AMBIENT SUB-AGENT NPCs (North Communal Oak Drafting Bench)
    // =========================================================================
    const subagentDefs = [
      {
        slotIndex: 5,
        shirtColor: 0x6b4c35, // Waxed chestnut cotton
        fabricRoughness: 0.64,
        hairColor: 0x2e2520,
        skinColor: 0xeadac7,
        npcPos: [5.7, -7.26],
        glb: {
          archetype: "man_hoodie",
          targetHeight: 1.54,
          seatDropY: -0.22,
          seatShiftZ: -0.06,
          palette: {
            Purple: 0x6f4e37,     // Waxed chestnut studio hoodie
            LightBlue: 0x2b3a4d,  // Indigo trousers
            White: 0xe8e0d0,
            Hair: 0x2c221c,
            Eyebrows: 0x2c221c,
            Skin: 0xe3c2a4,
          },
        },
      },
      {
        slotIndex: 6,
        shirtColor: 0x385e5b, // Slate teal tweed
        fabricRoughness: 0.86,
        hairColor: 0x4b3524,
        skinColor: 0xe3ccb4,
        npcPos: [7.5, -7.26],
        glb: {
          archetype: "woman_casual",
          targetHeight: 1.52,
          seatDropY: -0.20,
          seatShiftZ: -0.06,
          palette: {
            White: 0x375c58,      // Slate teal knit
            Orange: 0x7c7160,     // Warm stone trousers
            Grey: 0x544e47,
            Brown: 0x3d2a1e,
            Hair_Blond: 0x3d2a1e,
            Hair_Brown: 0x2c1e15,
            Skin: 0xdfbe9e,
          },
        },
      },
      {
        slotIndex: 7,
        shirtColor: 0x7c5338, // Russet wool
        fabricRoughness: 0.84,
        hairColor: 0x25201c,
        skinColor: 0xeadac7,
        npcPos: [9.3, -7.26],
        glb: {
          archetype: "man_casual",
          targetHeight: 1.54,
          seatDropY: -0.22,
          seatShiftZ: -0.06,
          palette: {
            LightBlue: 0x4e6139,  // Bracken olive sweater
            Red_Dark: 0x2e3238,   // Warm charcoal trousers
            White: 0xebe4d4,
            LightBrown: 0x2c231c,
            Hair: 0x2c231c,
            Eyebrows: 0x261e18,
            Skin: 0xe5c6a8,
            Skin_Darker: 0xcfa988,
          },
        },
      },
      {
        slotIndex: 8,
        shirtColor: 0x4c5d39, // Bracken olive canvas
        fabricRoughness: 0.68,
        hairColor: 0x5c422a,
        skinColor: 0xe6d2bd,
        npcPos: [11.0, -7.26],
        glb: {
          archetype: "woman_studio",
          targetHeight: 1.52,
          seatDropY: -0.20,
          seatShiftZ: -0.06,
          palette: {
            LimeGreen: 0xa9553b,  // Terracotta wool dress
            Gold: 0xc9963b,
            Red: 0x2f231b,        // Deep brunette
            Brown: 0x3c271c,
            Skin: 0xe1bfa0,
          },
        },
      },
    ];

    // Check if barn.js already built the North Communal Oak Drafting Bench at z = -8.1
    const existingBenchTopY =
      probeExistingTableTopY(8.35, -8.1) ??
      probeExistingTableTopY(5.7, -8.1) ??
      probeExistingTableTopY(11.0, -8.1);
    const benchSurfaceY = existingBenchTopY !== null ? existingBenchTopY : 0.768;

    if (existingBenchTopY === null) {
      // Build single architectural North Communal Oak Drafting Bench (x: 5.0..11.7, z = -8.1)
      const communalBench = new THREE.Group();
      communalBench.position.set(8.35, 0, -8.1);

      const bTop = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.056, 0.86), matLightOak);
      bTop.position.y = 0.74;
      communalBench.add(bTop);

      // Architectural oak trestle legs & brass footrest rail
      [-2.95, -0.95, 0.95, 2.95].forEach((tx) => {
        const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.72, 10), matDarkOak);
        legF.position.set(tx, 0.36, 0.34);
        const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.72, 10), matDarkOak);
        legB.position.set(tx, 0.36, -0.34);
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.68), matDarkOak);
        cross.position.set(tx, 0.24, 0);
        communalBench.add(legF, legB, cross);
      });
      const brassRail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 6.0, 10), matBrass);
      brassRail.rotation.z = Math.PI / 2;
      brassRail.position.set(0, 0.22, 0.26);
      communalBench.add(brassRail);

      enableShadows(communalBench, true, true);
      scene.add(communalBench);
      contactShadow(8.35, -8.1, 6.85, 1.18);
      boxCollider(8.35, -8.1, 6.68, 1.02);
    }

    const subagentSlots = [];

    const sharedLaptopShellGeo = (() => {
      const base = new THREE.BoxGeometry(0.36, 0.018, 0.24);
      base.translate(0, benchSurfaceY + 0.009, 0.06);
      const scr = new THREE.BoxGeometry(0.36, 0.24, 0.016);
      scr.rotateX(-0.22);
      scr.translate(0, benchSurfaceY + 0.115, -0.06);
      return mergeStaticGeos([base, scr]);
    })();
    const sharedPadGlowGeo = new THREE.PlaneGeometry(0.32, 0.2);

    subagentDefs.forEach((def, idx) => {
      const station = new THREE.Group();
      station.position.set(def.npcPos[0], 0, -8.1);

      // Compact angled drafting laptop on the communal bench surface (merged shell + shared glow mat)
      const laptopShell = new THREE.Mesh(sharedLaptopShellGeo, matIron);
      laptopShell.receiveShadow = true;
      const padGlow = new THREE.Mesh(sharedPadGlowGeo, matPadGlow);
      padGlow.position.set(0, benchSurfaceY + 0.115, -0.05);
      padGlow.rotation.x = -0.22;
      station.add(laptopShell, padGlow);

      {
        const stoolSeat = new THREE.Mesh(sharedStoolSeatGeo, matLeather);
        stoolSeat.position.set(0, 0, 0.84);
        stoolSeat.scale.set(0.94, 0.96, 0.94);
        stoolSeat.receiveShadow = true;
        const stoolBase = new THREE.Mesh(sharedStoolBaseGeo, matIron);
        stoolBase.position.set(0, 0, 0.84);
        stoolBase.scale.set(0.94, 0.96, 0.94);
        stoolBase.receiveShadow = true;
        station.add(stoolSeat, stoolBase);
        boxCollider(def.npcPos[0], -7.26, 0.5, 0.5);
      }

      scene.add(station);

      const homePos = new THREE.Vector3(def.npcPos[0], 0, def.npcPos[1]);
      const homeRotY = Math.PI; // Facing North (-Z) toward the drafting bench at z = -8.1

      const rig = buildSculptedNPC({
        shirtColor: def.shirtColor,
        fabricRoughness: def.fabricRoughness,
        hairColor: def.hairColor,
        skinColor: def.skinColor,
        isHelper: false,
        isSubagent: true,
        seated: true,
      });
      const npc = rig.npc;
      npc.position.copy(homePos);
      npc.rotation.y = homeRotY;

      const glowingScroll = buildGlowingScroll();
      npc.add(glowingScroll);

      const pillMat = new THREE.SpriteMaterial({
        map: T.createStatusPillTexture("Studio Coworker", "Standby", "#56627A"),
        transparent: true,
        depthWrite: false,
      });
      const pill = new THREE.Sprite(pillMat);
      pill.position.set(0, 1.74, 0);
      pill.scale.set(1.14, 0.22, 1);
      npc.add(pill);

      npc.visible = false; // Populated strictly when real subagents are synced!
      scene.add(npc);

      const interactMeta = {
        type: "subagent_npc",
        label: "Sub-Agent Coworker (idle)",
        subagent: null,
        slotIndex: def.slotIndex,
      };
      attachHitBox(npc, 0.64, 1.78, 0.64, 0, 0.89, 0, interactMeta);

      const subSlot = {
        slotIndex: def.slotIndex,
        def,
        bench: station,
        npc,
        fallbackGroup: rig.fallbackGroup,
        glbRig: null,
        torso: rig.torso,
        headPivot: rig.headPivot,
        handL: rig.handL,
        handR: rig.handR,
        legL: rig.legL,
        legR: rig.legR,
        glowingScroll,
        pillSprite: pill,
        pillMat,
        interactMeta,
        homePos,
        homeRotY,
        subagent: null,
        state: "idle",
        occupied: false,
        lastPillKey: "Studio Coworker|Standby|#56627A",
        phase: (idx + 5) * 1.45,
        idleVariant: idx + 4,
        wasNearSam: false,
        welcomeNodStart: -10,
        lastNodTime: -20,
      };
      subagentSlots.push(subSlot);

      if (def.glb) {
        attachQuaterniusRig(subSlot, Object.assign({ seated: true }, def.glb));
      }
    });

    // =========================================================================
    // 5. LIVE SYNC & CONTROL APIs (Dirty-checked so SSE never causes GPU upload spikes!)
    // =========================================================================
    function refreshHelperPill() {
      if (helperSlot.tourActive && helperSlot.tourPill) {
        const tTitle = helperSlot.tourPill.title || "Personal Helper";
        const tStatus =
          helperSlot.tourPill.status ||
          (helperSlot.walking ? "Leading the way…" : helperSlot.speaking ? "Guiding tour…" : "Guided Tour");
        const tDot =
          helperSlot.tourPill.dot || (helperSlot.speaking ? "#C96442" : "#D9AE35");
        helperSlot.basePillTitle = tTitle;
        helperSlot.basePillStatus = tStatus;
        helperSlot.basePillDot = tDot;
        applyUnifiedPill(helperSlot, tTitle, tStatus, tDot, false);
        return;
      }
      const subText = helperSlot.speaking
        ? "Speaking…"
        : helperSlot.walking
        ? "Coming over…"
        : publicMode
        ? "Tour Guide · Click or [H]"
        : helperSlot.title && helperSlot.title !== "Main Personal Helper"
        ? truncate(helperSlot.title, 28)
        : "Ready · Click or [H]";
      const dot = helperSlot.speaking ? "#C96442" : "#D9AE35";
      helperSlot.basePillTitle = "Personal Helper";
      helperSlot.basePillStatus = subText;
      helperSlot.basePillDot = dot;
      if (!helperSlot.whisperShown || helperSlot.speaking || helperSlot.walking) {
        applyUnifiedPill(helperSlot, "Personal Helper", subText, dot, false);
      }
    }

    function applyPublicStudioLeads() {
      helperSlot.title = "Crozier Tour Guide";
      helperSlot.interactMeta.label = "Guided Tour · Personal Helper";
      helperSlot.interactMeta.title = "Personal Helper";
      refreshHelperPill();

      teamLeadSlots.forEach((slot, idx) => {
        const pub = PUBLIC_STUDIO_LEADS[idx];
        if (!pub) return;
        slot.occupied = true;
        slot.npc.visible = true;
        slot.conversationId = null;
        slot.title = pub.role;
        slot.isWorking = Boolean(pub.working);
        slot.isSelected = false;
        slot.deskState = pub.deskState || "working";
        slot.activeRingMat.opacity = 0;
        if (slot.artifactGroup) slot.artifactGroup.visible = false;
        if (slot.artifactMeta) slot.artifactMeta.artifact = null;

        slot.basePillTitle = pub.role;
        slot.basePillStatus = pub.status;
        slot.basePillDot = pub.dot;
        applyUnifiedPill(slot, pub.role, pub.status, pub.dot, false);

        const monTitle = truncate(pub.role, 22).toUpperCase();
        const scrKey = `PUBLIC|${monTitle}|${pub.dot}`;
        if (slot.lastScrKey !== scrKey) {
          slot.lastScrKey = scrKey;
          updateSpriteTexture(
            slot.scrMat,
            T.createMonitorTexture(monTitle, pub.dot, pub.monitorLines)
          );
        }

        slot.interactMeta.type = "lead_npc";
        slot.interactMeta.conversationId = null;
        slot.interactMeta.title = pub.role;
        slot.interactMeta.publicRole = pub.role;
        slot.interactMeta.publicSubtitle = pub.status;
        slot.interactMeta.publicBio = pub.bio;
        slot.interactMeta.isMainHelper = false;
        slot.interactMeta.slotIndex = slot.slotIndex;
        slot.interactMeta.label = `Meet · ${pub.role}`;
      });
    }

    function setPublicMode(isPublic) {
      publicMode = Boolean(isPublic);
      if (publicMode) {
        applyPublicStudioLeads();
      } else {
        helperSlot.interactMeta.label = "Chat · Main Personal Helper";
        refreshHelperPill();
      }
      return publicMode;
    }

    function syncThreads(conversations, activeThreadId = null, mainThreadId = null) {
      if (publicMode) {
        applyPublicStudioLeads();
        return;
      }
      const list = Array.isArray(conversations) ? conversations : [];

      const explicitMain = list.find(
        (c) => c && (c.isMainHelper || c.isMain || c.id === "main" || (mainThreadId && c.id === mainThreadId))
      );
      const leadThreads = (explicitMain
        ? list.filter((c) => c !== explicitMain)
        : list
      ).filter((c) => !isAutomatedNoiseConversation(c));

      if (explicitMain) {
        helperSlot.conversationId = explicitMain.id || null;
        helperSlot.title = explicitMain.title || "Main Personal Helper";
        helperSlot.interactMeta.conversationId = helperSlot.conversationId;
        helperSlot.interactMeta.title = helperSlot.title;
        helperSlot.isActiveThread = !activeThreadId || activeThreadId === helperSlot.conversationId;
      } else {
        helperSlot.isActiveThread = !activeThreadId || activeThreadId === helperSlot.conversationId;
      }
      refreshHelperPill();

      teamLeadSlots.forEach((slot, idx) => {
        const conv = leadThreads[idx] || null;
        if (!conv) {
          slot.occupied = false;
          slot.npc.visible = false;
          slot.conversationId = null;
          slot.title = slot.def.defaultRole;
          slot.isWorking = false;
          slot.isSelected = false;
          slot.deskState = "idle";
          slot.activeRingMat.opacity = 0;
          if (slot.statusBulbMat) slot.statusBulbMat.color.setHex(0x5a534a);
          if (slot.artifactGroup) slot.artifactGroup.visible = false;
          if (slot.artifactMeta) slot.artifactMeta.artifact = null;
          slot.interactMeta.conversationId = null;
          slot.interactMeta.title = slot.def.defaultRole;
          slot.interactMeta.label = "Studio Desk · Available";
          const standbyKey = "STUDIO DESK · STANDBY|#56627A";
          if (slot.lastScrKey !== standbyKey) {
            slot.lastScrKey = standbyKey;
            updateSpriteTexture(
              slot.scrMat,
              T.createMonitorTexture("STUDIO DESK · STANDBY", "#56627A", [
                "NO ACTIVE THREAD ASSIGNED",
                "START A NEW CONVERSATION",
                "IN AGY TO FILL THIS DESK",
              ])
            );
          }
          return;
        }

        const convId = conv.id || conv.conversationId || `thread-${idx + 1}`;
        const title = String(conv.title || conv.name || `Thread ${idx + 1}`).trim();
        const rawState = String(conv.deskState || conv.state || conv.status || (conv.active ? "active" : "idle")).toLowerCase();
        const isNeedsInput = rawState === "needs_input";
        const isWorking = rawState === "working" || rawState === "running" || rawState === "active" || Boolean(conv.active);
        const isDone = rawState === "done";
        const isSelected = Boolean(activeThreadId && convId === activeThreadId);

        slot.occupied = true;
        slot.npc.visible = true;
        slot.conversationId = convId;
        slot.title = title;
        slot.isWorking = isWorking;
        slot.isSelected = isSelected;
        slot.deskState = isNeedsInput ? "needs_input" : isWorking ? "working" : isDone ? "done" : "idle";

        const statusLabel = isNeedsInput
          ? "Needs Your Input"
          : isSelected
          ? "Selected · Active Thread"
          : isWorking
          ? "Working Now"
          : isDone
          ? "Done · Ready"
          : "Idle Thread";
        const dotColor = isNeedsInput
          ? "#E06C56"
          : isSelected
          ? "#C96442"
          : isWorking
          ? "#E6BC4C"
          : isDone
          ? "#7FA650"
          : "#56627A";

        // Update physical deliverable prop on desk corner if this thread created/touched an artifact
        const art = conv.lastArtifact && conv.lastArtifact.url ? conv.lastArtifact : null;
        if (slot.artifactGroup && slot.artifactMeta) {
          slot.artifactGroup.visible = Boolean(art);
          slot.artifactMeta.artifact = art;
          if (art) {
            slot.artifactMeta.label = `Open Deliverable · ${truncate(art.title || art.filename, 30)}`;
          }
        }

        const pillTitle = truncate(title, 28);
        slot.basePillTitle = pillTitle;
        slot.basePillStatus = statusLabel;
        slot.basePillDot = dotColor;
        if (!slot.whisperShown) {
          applyUnifiedPill(slot, pillTitle, statusLabel, dotColor, false);
        }

        const monTitle = truncate(title, 22).toUpperCase();
        const snip = conv.lastSnippet ? truncate(conv.lastSnippet, 28).toUpperCase() : "";
        const line2 = snip || `STATUS: ${statusLabel.toUpperCase()}`;
        const line3 = art
          ? `OUT: ${truncate(art.title || art.filename, 24).toUpperCase()}`
          : conv.updatedAgo
          ? `UPDATED: ${conv.updatedAgo.toUpperCase()}`
          : "CLICK NPC TO SWITCH CHAT";
        const scrKey = `${monTitle}|${dotColor}|${convId}|${statusLabel}|${line2}|${line3}`;
        if (slot.lastScrKey !== scrKey) {
          slot.lastScrKey = scrKey;
          updateSpriteTexture(
            slot.scrMat,
            T.createMonitorTexture(monTitle, dotColor, [
              `STATE: ${statusLabel.toUpperCase()}`,
              line2,
              line3,
            ])
          );
        }

        slot.interactMeta.type = "lead_npc";
        slot.interactMeta.conversationId = convId;
        slot.interactMeta.title = title;
        slot.interactMeta.isMainHelper = false;
        slot.interactMeta.slotIndex = slot.slotIndex;
        slot.interactMeta.label = `Talk to · ${truncate(title, 34)}`;
      });
    }

    function syncSubagents(subagents) {
      const list = Array.isArray(subagents) ? subagents : [];
      subagentSlots.forEach((slot, idx) => {
        const sub = list[idx] || null;
        if (!sub) {
          slot.occupied = false;
          slot.npc.visible = false;
          slot.subagent = null;
          slot.state = "idle";
          slot.glowingScroll.visible = false;
          return;
        }

        const role = cleanAgentRoleLabel(sub.role || sub.name || sub.title, idx);
        const state = String(sub.state || sub.status || "idle").toLowerCase();
        const isWorking = state === "working" || state === "running" || state === "active";
        const isDone = state === "completed" || state === "done" || Boolean(sub.hasHandoff);

        slot.occupied = true;
        slot.npc.visible = true;
        slot.subagent = sub;
        slot.state = state;
        slot.glowingScroll.visible = !isWorking && isDone;

        const dotColor = isWorking ? "#4A6B22" : isDone ? "#C96442" : "#D9AE35";
        const ageStr = formatShortAge(sub.ageSeconds);
        const statusText = isWorking
          ? sub.steps ? `Working · ${sub.steps} steps` : "Working"
          : isDone
          ? ageStr ? `Done · ${ageStr}` : "Done · Ready"
          : state || "Idle";

        slot.basePillTitle = role;
        slot.basePillStatus = statusText;
        slot.basePillDot = dotColor;
        applyUnifiedPill(slot, role, statusText, dotColor, false);

        slot.interactMeta.type = "subagent_npc";
        slot.interactMeta.subagent = sub;
        slot.interactMeta.slotIndex = slot.slotIndex;
        slot.interactMeta.label = `${truncate(role, 28)} (${state})`;
      });
    }

    function summonHelper(playerPos, yaw = 0, onArrive = null) {
      const px = playerPos ? playerPos.x : 0.15;
      const pz = playerPos ? playerPos.z : 5.2;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);

      // Keep destination cleanly inside Sam's current room so Helper never lands behind a wall
      const playerRoom = getRoomAt(px, pz);
      const cand = clampToRoom(playerRoom, px + fx * 1.65, pz + fz * 1.65, 0.72);
      const tx = cand.x;
      const tz = cand.z;

      const path = computeRoomPath(helperSlot.pos.x, helperSlot.pos.z, tx, tz);
      helperSlot.waypoints = path;
      helperSlot.targetPos.set(tx, 0, tz);
      helperSlot.walking = true;
      helperSlot.summonedCount += 1;
      helperSlot.onArrive = typeof onArrive === "function" ? onArrive : null;
      refreshHelperPill();
      return {
        target: [tx, tz],
        room: playerRoom,
        waypoints: path.map((p) => [Number(p.x.toFixed(2)), Number(p.z.toFixed(2))]),
        summonedCount: helperSlot.summonedCount,
      };
    }

    function setHelperSpeaking(isSpeaking) {
      const next = Boolean(isSpeaking);
      if (helperSlot.speaking !== next) {
        helperSlot.speaking = next;
        refreshHelperPill();
      }
      return helperSlot.speaking;
    }

    function normalizePointXZ(p) {
      if (!p) return null;
      if (Array.isArray(p) && p.length >= 2) {
        return { x: Number(p[0]) || 0, z: Number(p[p.length >= 3 ? 2 : 1]) || 0 };
      }
      if (typeof p === "object" && typeof p.x === "number" && typeof p.z === "number") {
        return { x: p.x, z: p.z };
      }
      return null;
    }

    function guideHelperTo(tx, tz, opts = {}) {
      const destX = Number(tx);
      const destZ = Number(tz);
      if (!Number.isFinite(destX) || !Number.isFinite(destZ)) return null;

      helperSlot.tourWalkSpeed =
        typeof opts.speed === "number" && opts.speed > 0 ? opts.speed : 2.55;
      helperSlot.tourFacePos = opts.facePos !== undefined ? normalizePointXZ(opts.facePos) : helperSlot.tourFacePos;
      helperSlot.tourFaceYaw = typeof opts.faceYaw === "number" ? opts.faceYaw : null;
      if (opts.exhibitPos !== undefined) {
        helperSlot.tourExhibitPos = normalizePointXZ(opts.exhibitPos);
      }
      if (typeof opts.pointYaw === "number") {
        helperSlot.tourPointYaw = opts.pointYaw;
      } else if (helperSlot.tourExhibitPos) {
        helperSlot.tourPointYaw = Math.atan2(
          helperSlot.tourExhibitPos.x - destX,
          helperSlot.tourExhibitPos.z - destZ
        );
      }
      if (opts.pill !== undefined) {
        helperSlot.tourPill = opts.pill;
      }

      if (opts.instant) {
        helperSlot.pos.set(destX, 0, destZ);
        helperSlot.targetPos.set(destX, 0, destZ);
        helperSlot.waypoints = [];
        helperSlot.walking = false;
        helperSlot.onArrive = null;
        helperSlot.root.position.set(destX, 0, destZ);
        if (typeof helperSlot.tourFaceYaw === "number") {
          helperSlot.rotY = helperSlot.tourFaceYaw;
        } else if (helperSlot.tourFacePos) {
          helperSlot.rotY = Math.atan2(
            helperSlot.tourFacePos.x - destX,
            helperSlot.tourFacePos.z - destZ
          );
        }
        helperSlot.root.rotation.y = helperSlot.rotY;
        helperSlot.tourArrivalTime = -1;
        refreshHelperPill();
        if (typeof opts.onArrive === "function") {
          opts.onArrive();
        }
        return {
          target: [destX, destZ],
          room: getRoomAt(destX, destZ),
          waypoints: [[Number(destX.toFixed(2)), Number(destZ.toFixed(2))]],
        };
      }

      const path = computeRoomPath(helperSlot.pos.x, helperSlot.pos.z, destX, destZ);
      helperSlot.waypoints = path;
      helperSlot.targetPos.set(destX, 0, destZ);
      helperSlot.walking = true;
      helperSlot.onArrive = typeof opts.onArrive === "function" ? opts.onArrive : null;
      refreshHelperPill();
      return {
        target: [destX, destZ],
        room: getRoomAt(destX, destZ),
        waypoints: path.map((p) => [Number(p.x.toFixed(2)), Number(p.z.toFixed(2))]),
      };
    }

    function setHelperTourMode(active, opts = {}) {
      const next = Boolean(active);
      helperSlot.tourActive = next;
      if (!next) {
        helperSlot.tourWalkSpeed = null;
        helperSlot.tourFacePos = null;
        helperSlot.tourFaceYaw = null;
        helperSlot.tourPointYaw = null;
        helperSlot.tourExhibitPos = null;
        helperSlot.tourPill = null;
        helperSlot.tourArrivalTime = -100;
        helperSlot.tourPaused = false;
        helperSlot.speaking = false;
        helperSlot.onArrive = null;
        helperSlot.waypoints = [];
        helperSlot.targetPos.copy(helperSlot.pos);
        helperSlot.walking = false;
        helperSlot.interactMeta.label = publicMode
          ? "Guided Tour · Personal Helper"
          : "Chat · Main Personal Helper";
        refreshHelperPill();
        return false;
      }

      helperSlot.whisperShown = false;
      helperSlot.interactMeta.label = "Tour Guide · Personal Helper";
      if (typeof opts.speaking === "boolean") {
        helperSlot.speaking = opts.speaking;
      }
      if (typeof opts.paused === "boolean") {
        helperSlot.tourPaused = opts.paused;
      }
      if (typeof opts.speed === "number" && opts.speed > 0) {
        helperSlot.tourWalkSpeed = opts.speed;
      }
      if (opts.facePos !== undefined) {
        helperSlot.tourFacePos = normalizePointXZ(opts.facePos);
      }
      if (typeof opts.faceYaw === "number") {
        helperSlot.tourFaceYaw = opts.faceYaw;
      } else if (opts.faceYaw === null) {
        helperSlot.tourFaceYaw = null;
      }
      if (opts.exhibitPos !== undefined) {
        helperSlot.tourExhibitPos = normalizePointXZ(opts.exhibitPos);
        if (helperSlot.tourExhibitPos && typeof opts.pointYaw !== "number") {
          helperSlot.tourPointYaw = Math.atan2(
            helperSlot.tourExhibitPos.x - helperSlot.pos.x,
            helperSlot.tourExhibitPos.z - helperSlot.pos.z
          );
        }
      }
      if (typeof opts.pointYaw === "number") {
        helperSlot.tourPointYaw = opts.pointYaw;
      } else if (opts.pointYaw === null) {
        helperSlot.tourPointYaw = null;
      }
      if (opts.pill !== undefined) {
        helperSlot.tourPill = opts.pill;
      }
      refreshHelperPill();
      return true;
    }

    function getHelperPosition() {
      return {
        x: helperSlot.pos.x,
        y: helperSlot.root.position.y,
        z: helperSlot.pos.z,
        yaw: helperSlot.rotY,
        walking: Boolean(helperSlot.walking),
        room: getRoomAt(helperSlot.pos.x, helperSlot.pos.z),
      };
    }

    function getLeadSlots() {
      return [
        {
          slotIndex: 0,
          isMainHelper: true,
          conversationId: helperSlot.conversationId,
          title: helperSlot.title,
          speaking: helperSlot.speaking,
          position: helperSlot.pos.clone(),
        },
        ...teamLeadSlots.map((s) => ({
          slotIndex: s.slotIndex,
          isMainHelper: false,
          occupied: s.occupied,
          conversationId: s.conversationId,
          title: s.title,
          isSelected: s.isSelected,
          isWorking: s.isWorking,
          position: s.homePos.clone(),
        })),
      ];
    }

    function getSubagentSlots() {
      return subagentSlots.map((s) => ({
        slotIndex: s.slotIndex,
        occupied: s.occupied,
        state: s.state,
        subagent: s.subagent,
        position: s.homePos.clone(),
      }));
    }

    // =========================================================================
    // 6. PER-FRAME ANIMATION UPDATE
    // =========================================================================
    const tempVec = new THREE.Vector3();

    function updateHeadTrack(headPivot, npcWorldPos, npcRotY, playerWorldPos, safeDt, maxDist = 5.0, maxYaw = 0.9) {
      const distToSam = Math.hypot(playerWorldPos.x - npcWorldPos.x, playerWorldPos.z - npcWorldPos.z);
      let desiredYaw = 0;
      let desiredPitch = 0;
      if (distToSam < maxDist && distToSam > 0.2) {
        const worldToSam = Math.atan2(playerWorldPos.x - npcWorldPos.x, playerWorldPos.z - npcWorldPos.z);
        const diff = shortestAngle(npcRotY, worldToSam);
        desiredYaw = clamp(diff, -maxYaw, maxYaw);
        const eyeDiff = (playerWorldPos.y || 1.66) - 1.32;
        desiredPitch = clamp(-Math.atan2(eyeDiff, distToSam) * 0.45, -0.22, 0.22);
      }
      const k = Math.min(1, safeDt * 4.8);
      headPivot.rotation.y += (desiredYaw - headPivot.rotation.y) * k;
      return desiredPitch;
    }

    function update(dt, elapsed, playerPos) {
      const safeDt = Math.min(dt || 0.016, 0.1);
      const pPos = playerPos || tempVec.set(0.15, 1.66, 5.2);
      const atmMood = readAtmosphereMoodCached(elapsed);
      const isWarmMood =
        atmMood.includes("dusk") ||
        atmMood.includes("evening") ||
        atmMood.includes("night") ||
        atmMood.includes("mist") ||
        atmMood.includes("rain");
      const isMorningMood = atmMood.includes("morning");
      const ringAtmMult = isWarmMood ? 1.24 : isMorningMood ? 0.78 : 1.0;
      const chatOpen = isChatOpenCached(elapsed);

      // --- A. Main Personal Helper (Slot 0): multi-room waypoint walk, breathing, head-tracking & speaking gestures ---
      const breath = Math.sin(elapsed * 2.05);
      const hGlb = helperSlot.glbRig;
      if (!hGlb && helperSlot.torso) {
        helperSlot.torso.scale.set(1 + breath * 0.006, 1 + breath * 0.015, 1 + breath * 0.006);
      }

      // Advance active waypoint queue cleanly through open archways
      let activeWp =
        helperSlot.waypoints && helperSlot.waypoints.length > 0
          ? helperSlot.waypoints[0]
          : null;

      while (activeWp && helperSlot.waypoints.length > 1) {
        const wd = Math.hypot(activeWp.x - helperSlot.pos.x, activeWp.z - helperSlot.pos.z);
        if (wd <= 0.22) {
          helperSlot.waypoints.shift();
          activeWp = helperSlot.waypoints[0];
        } else {
          break;
        }
      }

      const goalX = activeWp ? activeWp.x : helperSlot.targetPos.x;
      const goalZ = activeWp ? activeWp.z : helperSlot.targetPos.z;
      const dx = goalX - helperSlot.pos.x;
      const dz = goalZ - helperSlot.pos.z;
      const dist = Math.hypot(dx, dz);

      if (helperSlot.tourActive && helperSlot.tourPaused) {
        if (hGlb) {
          crossfadeRigState(hGlb, "idle");
        } else {
          helperSlot.legL.rotation.x *= 0.82;
          helperSlot.legR.rotation.x *= 0.82;
        }
      } else if (dist > 0.08 || (helperSlot.waypoints && helperSlot.waypoints.length > 1)) {
        helperSlot.walking = true;
        const walkSpeed =
          helperSlot.tourActive &&
          typeof helperSlot.tourWalkSpeed === "number" &&
          helperSlot.tourWalkSpeed > 0
            ? helperSlot.tourWalkSpeed
            : 3.6;
        const step = Math.min(dist, safeDt * walkSpeed);
        if (dist > 1e-4) {
          helperSlot.pos.x += (dx / dist) * step;
          helperSlot.pos.z += (dz / dist) * step;
          const moveYaw = Math.atan2(dx, dz);
          helperSlot.rotY += shortestAngle(helperSlot.rotY, moveYaw) * Math.min(1, safeDt * 10);
        }
        helperSlot.root.position.set(
          helperSlot.pos.x,
          hGlb ? 0 : Math.abs(Math.sin(elapsed * 10.2)) * 0.038,
          helperSlot.pos.z
        );
        if (hGlb) {
          crossfadeRigState(hGlb, "walk");
          if (hGlb.actions && hGlb.actions.walk) {
            hGlb.actions.walk.setEffectiveTimeScale(clamp(walkSpeed / 2.55, 0.88, 1.55));
          }
          hGlb.headYaw *= 0.86;
          hGlb.headPitch *= 0.86;
        } else {
          helperSlot.legL.rotation.x = Math.sin(elapsed * 10.2) * 0.46;
          helperSlot.legR.rotation.x = -Math.sin(elapsed * 10.2) * 0.46;
          helperSlot.handL.position.set(-0.15, 0.82, 0.22 + Math.cos(elapsed * 10.2) * 0.04);
          helperSlot.handR.position.set(0.15, 0.86, 0.24 - Math.cos(elapsed * 10.2) * 0.02);
          helperSlot.headPivot.rotation.y *= 0.88;
          helperSlot.headPivot.rotation.x *= 0.88;
        }
      } else {
        if (helperSlot.waypoints && helperSlot.waypoints.length > 0) {
          helperSlot.waypoints.length = 0;
        }
        if (helperSlot.walking) {
          helperSlot.walking = false;
          helperSlot.tourArrivalTime = elapsed;
          refreshHelperPill();
          if (typeof helperSlot.onArrive === "function") {
            const cb = helperSlot.onArrive;
            helperSlot.onArrive = null;
            cb();
          }
        } else if (helperSlot.tourActive && helperSlot.tourArrivalTime === -1) {
          helperSlot.tourArrivalTime = elapsed;
        }
        helperSlot.root.position.set(helperSlot.pos.x, 0, helperSlot.pos.z);

        // Warmly turn body toward Sam (or explicit tour face target) when stationary
        const distToSam = Math.hypot(pPos.x - helperSlot.pos.x, pPos.z - helperSlot.pos.z);
        if (helperSlot.tourActive) {
          let desiredBodyYaw = Math.atan2(pPos.x - helperSlot.pos.x, pPos.z - helperSlot.pos.z);
          if (typeof helperSlot.tourFaceYaw === "number") {
            desiredBodyYaw = helperSlot.tourFaceYaw;
          } else if (helperSlot.tourFacePos) {
            desiredBodyYaw = Math.atan2(
              helperSlot.tourFacePos.x - helperSlot.pos.x,
              helperSlot.tourFacePos.z - helperSlot.pos.z
            );
          }
          helperSlot.rotY += shortestAngle(helperSlot.rotY, desiredBodyYaw) * Math.min(1, safeDt * 5.2);
        } else if (distToSam < 7.5 || getRoomAt(pPos.x, pPos.z) === getRoomAt(helperSlot.pos.x, helperSlot.pos.z)) {
          const faceSam = Math.atan2(pPos.x - helperSlot.pos.x, pPos.z - helperSlot.pos.z);
          helperSlot.rotY += shortestAngle(helperSlot.rotY, faceSam) * Math.min(1, safeDt * 4.5);
        }

        // Trigger a subtle friendly welcome nod when Sam walks within 5.5m
        const helperNear = distToSam < 5.5;
        if (helperNear && !helperSlot.wasNearSam && elapsed - helperSlot.lastNodTime > 12) {
          helperSlot.welcomeNodStart = elapsed;
          helperSlot.lastNodTime = elapsed;
        }
        helperSlot.wasNearSam = helperNear;
        let helperWelcomeNod = 0;
        if (helperSlot.welcomeNodStart > 0) {
          const u = (elapsed - helperSlot.welcomeNodStart) / 0.85;
          if (u >= 0 && u <= 1) helperWelcomeNod = Math.sin(u * Math.PI) * 0.13;
        }

        updateSlotWhisper(
          helperSlot,
          distToSam,
          elapsed,
          safeDt,
          chatOpen || helperSlot.speaking || helperSlot.walking || helperSlot.tourActive
        );

        // Smooth blend for subtle curator presentation gesture during guided tour
        const wantPointGesture = Boolean(
          helperSlot.tourActive && helperSlot.speaking && !helperSlot.walking
        );
        helperSlot.tourArmBlend +=
          ((wantPointGesture ? 1 : 0) - helperSlot.tourArmBlend) * Math.min(1, safeDt * 4.2);

        // Brief natural glance toward the exhibit right after arriving, then warm eye contact with visitor
        let lookTargetPos = pPos;
        if (helperSlot.tourActive && helperSlot.tourExhibitPos && helperSlot.speaking) {
          const sinceArrive = elapsed - helperSlot.tourArrivalTime;
          if (sinceArrive > 0.7 && sinceArrive < 2.9) {
            lookTargetPos = { x: helperSlot.tourExhibitPos.x, y: 1.4, z: helperSlot.tourExhibitPos.z };
          }
        }

        if (hGlb) {
          crossfadeRigState(hGlb, helperSlot.speaking ? "talk" : "idle");
          let desiredYaw = 0;
          let desiredPitch = 0;
          const lookDist = Math.hypot(lookTargetPos.x - helperSlot.pos.x, lookTargetPos.z - helperSlot.pos.z);
          if ((lookDist < 5.5 || helperSlot.tourActive) && lookDist > 0.25) {
            const worldToLook = Math.atan2(lookTargetPos.x - helperSlot.pos.x, lookTargetPos.z - helperSlot.pos.z);
            desiredYaw = clamp(shortestAngle(helperSlot.rotY, worldToLook), -0.62, 0.62);
            const eyeDiff = (lookTargetPos.y || 1.66) - 1.54;
            desiredPitch = clamp(-Math.atan2(eyeDiff, lookDist) * 0.45, -0.22, 0.22);
          }
          const k = Math.min(1, safeDt * 5.2);
          hGlb.headYaw += (desiredYaw - hGlb.headYaw) * k;
          const speakNod = helperSlot.speaking ? Math.sin(elapsed * 3.6) * 0.055 : helperWelcomeNod;
          hGlb.headPitch += (desiredPitch + speakNod - hGlb.headPitch) * k;
        } else {
          helperSlot.legL.rotation.x *= 0.82;
          helperSlot.legR.rotation.x *= 0.82;
          const basePitch = updateHeadTrack(helperSlot.headPivot, helperSlot.pos, helperSlot.rotY, lookTargetPos, safeDt, helperSlot.tourActive ? 12.0 : 5.0, 0.65);

          if (helperSlot.speaking) {
            const ptRel =
              typeof helperSlot.tourPointYaw === "number"
                ? clamp(shortestAngle(helperSlot.rotY, helperSlot.tourPointYaw), -1.1, 1.1)
                : 0.35;
            const gAmt = helperSlot.tourArmBlend;
            helperSlot.handL.position.x = -0.155 + Math.sin(elapsed * 3.1) * 0.032;
            helperSlot.handL.position.y = 0.875 + Math.sin(elapsed * 5.8) * 0.052;
            helperSlot.handL.position.z = 0.255 + Math.cos(elapsed * 4.3) * 0.035;
            helperSlot.handR.position.x = 0.155 + gAmt * (0.12 + Math.sin(ptRel) * 0.11) + Math.cos(elapsed * 2.9) * 0.022;
            helperSlot.handR.position.y = 0.89 + gAmt * (0.14 + Math.sin(elapsed * 2.3) * 0.035) + Math.cos(elapsed * 5.1) * 0.025;
            helperSlot.handR.position.z = 0.255 + gAmt * (0.14 + Math.cos(ptRel) * 0.06) + Math.sin(elapsed * 3.9) * 0.02;
            const speakPitch = basePitch + Math.sin(elapsed * 3.6) * 0.062;
            helperSlot.headPivot.rotation.x += (speakPitch - helperSlot.headPivot.rotation.x) * Math.min(1, safeDt * 8);
            helperSlot.folio.rotation.x = -0.32 + Math.sin(elapsed * 4.0) * 0.05;
          } else {
            const relax = Math.min(1, safeDt * 6);
            helperSlot.handL.position.x += (-0.15 - helperSlot.handL.position.x) * relax;
            helperSlot.handL.position.y += (0.82 + breath * 0.005 - helperSlot.handL.position.y) * relax;
            helperSlot.handL.position.z += (0.22 - helperSlot.handL.position.z) * relax;
            helperSlot.handR.position.x += (0.15 - helperSlot.handR.position.x) * relax;
            helperSlot.handR.position.y += (0.82 + breath * 0.005 - helperSlot.handR.position.y) * relax;
            helperSlot.handR.position.z += (0.24 - helperSlot.handR.position.z) * relax;
            helperSlot.headPivot.rotation.x += (basePitch - helperSlot.headPivot.rotation.x) * relax;
            helperSlot.folio.rotation.x += (-0.35 - helperSlot.folio.rotation.x) * relax;
          }
        }
      }

      helperSlot.root.rotation.y = helperSlot.rotY;
      if (hGlb) {
        hGlb.mixer.update(safeDt);
        if (hGlb.bones["Head"]) {
          if (hGlb.baseQuats && hGlb.baseQuats.Head) {
            hGlb.bones["Head"].quaternion.copy(hGlb.baseQuats.Head);
          }
          rotateBoneInRootSpace(hGlb.bones["Head"], helperSlot.root, AXIS_Y, hGlb.headYaw);
          rotateBoneInRootSpace(hGlb.bones["Head"], helperSlot.root, AXIS_X, hGlb.headPitch);
        }
        // Subtle right-arm curator presentation gesture toward exhibit while speaking on tour
        if (helperSlot.tourArmBlend > 0.02 && !helperSlot.walking) {
          const uArmR = hGlb.bones["UpperArmR"] || hGlb.bones["UpperArm.R"];
          const lArmR = hGlb.bones["LowerArmR"] || hGlb.bones["LowerArm.R"];
          const ptRel =
            typeof helperSlot.tourPointYaw === "number"
              ? clamp(shortestAngle(helperSlot.rotY, helperSlot.tourPointYaw), -1.0, 1.0)
              : 0.35;
          const sway = Math.sin(elapsed * 2.15) * 0.085;
          const w = helperSlot.tourArmBlend;
          if (uArmR) {
            rotateBoneInRootSpace(uArmR, helperSlot.root, AXIS_X, (-0.34 + sway * 0.5) * w);
            rotateBoneInRootSpace(uArmR, helperSlot.root, AXIS_Z, (0.24 + clamp(ptRel, -0.45, 0.45) * 0.28) * w);
          }
          if (lArmR) {
            rotateBoneInRootSpace(lArmR, helperSlot.root, AXIS_X, (-0.42 + sway) * w);
            rotateBoneInRootSpace(lArmR, helperSlot.root, AXIS_Y, (0.22 + ptRel * 0.25) * w);
          }
        }
      } else {
        helperSlot.folio.position.y = 0.94 + Math.sin(elapsed * 2.1) * 0.015;
      }

      // Hide helper whisper cleanly while walking
      if (helperSlot.walking) {
        updateSlotWhisper(helperSlot, 99, elapsed, safeDt, true);
      }

      // Subtle glowing floor ring pulses warmly when speaking (softened in morning, warmed in dusk!)
      if (helperSlot.speaking) {
        const pulse = Math.min(0.86, (0.52 + Math.sin(elapsed * 4.5) * 0.26) * ringAtmMult);
        helperSlot.ringMat.opacity = pulse;
        if (!helperSlot._ringSpeaking) {
          helperSlot._ringSpeaking = true;
          helperSlot.ringMat.color.setHex(0xc96442);
        }
        const sc = 1.0 + Math.sin(elapsed * 4.5) * 0.07;
        helperSlot.ring.scale.set(sc, sc, 1);
      } else {
        helperSlot.ringMat.opacity = Math.min(0.32, (0.16 + Math.sin(elapsed * 1.8) * 0.05) * ringAtmMult);
        const idleHex = isWarmMood ? 0xeab552 : 0xd9ae35;
        if (helperSlot._ringSpeaking || helperSlot._ringIdleHex !== idleHex) {
          helperSlot._ringSpeaking = false;
          helperSlot._ringIdleHex = idleHex;
          helperSlot.ringMat.color.setHex(idleHex);
          helperSlot.ring.scale.set(1, 1, 1);
        }
      }

      // --- B. Team Lead NPCs (Slots 1..4): natural micro-life, 5.5m head-turn + welcome nod & quiet whispers ---
      for (let i = 0; i < teamLeadSlots.length; i++) {
        const slot = teamLeadSlots[i];
        if (!slot.npc.visible) continue;

        const distToSam = Math.hypot(pPos.x - slot.homePos.x, pPos.z - slot.homePos.z);

        // Welcome nod trigger when Sam strolls within 5.5m
        const isNear = distToSam < 5.5;
        if (isNear && !slot.wasNearSam && elapsed - slot.lastNodTime > 12) {
          slot.welcomeNodStart = elapsed;
          slot.lastNodTime = elapsed;
        }
        slot.wasNearSam = isNear;

        updateSlotWhisper(slot, distToSam, elapsed, safeDt, chatOpen);

        if (slot.activeRing) slot.activeRing.visible = slot.isSelected;
        if (slot.isSelected) {
          slot.activeRingMat.opacity = Math.min(0.76, (0.42 + Math.sin(elapsed * 3.2) * 0.16) * ringAtmMult);
        } else {
          slot.activeRingMat.opacity = 0.0;
        }

        // Living Desk Banker's Lamp signal (warms gently in dusk/mist/rain)
        if (slot.statusBulbMat) {
          if (slot.deskState === "needs_input") {
            const p = 0.5 + 0.5 * Math.sin(elapsed * 5.2 + slot.phase);
            slot.statusBulbMat.color.setRGB(0.88 + p * 0.12, 0.34 + p * 0.24, 0.24 + p * 0.12);
          } else if (slot.deskState === "working") {
            const p = 0.5 + 0.5 * Math.sin(elapsed * 2.2 + slot.phase);
            slot.statusBulbMat.color.setRGB(0.95, 0.72 + p * 0.16, 0.28 + p * 0.1);
          } else if (slot.deskState === "done") {
            slot.statusBulbMat.color.setHex(0x7fa650);
          } else {
            slot.statusBulbMat.color.setHex(isWarmMood ? 0x8a704c : 0x6b6154);
          }
        }

        const rig = slot.glbRig;
        if (rig) {
          rig.lodAccumDt += safeDt;
          rig.lodTick += 1;
          if (distToSam <= 9.5 || rig.lodTick % 3 === 0) {
            const stepDt = Math.min(rig.lodAccumDt, 0.15);
            rig.lodAccumDt = 0;
            rig.mixer.update(stepDt);

            let desiredYaw = 0;
            let desiredPitch = 0;
            if (distToSam < 5.5 && distToSam > 0.25) {
              const worldToSam = Math.atan2(pPos.x - slot.homePos.x, pPos.z - slot.homePos.z);
              desiredYaw = clamp(shortestAngle(slot.npc.rotation.y, worldToSam), -0.85, 0.85);
              const eyeDiff = (pPos.y || 1.66) - 1.24;
              desiredPitch = clamp(-Math.atan2(eyeDiff, distToSam) * 0.45, -0.22, 0.22);
            }
            const k = Math.min(1, stepDt * 5.0);
            rig.headYaw += (desiredYaw - rig.headYaw) * k;
            rig.headPitch += (desiredPitch - rig.headPitch) * k;
            applySeatedBonePose(slot, elapsed, rig.headYaw, rig.headPitch);
          }
        } else {
          const b = Math.sin(elapsed * 2.0 + slot.phase);
          slot.torso.scale.set(1 + b * 0.005, 1 + b * 0.013, 1 + b * 0.005);
          const typingSpeed = slot.isWorking || slot.isSelected ? 7.6 : 2.2;
          const typingAmp = slot.isWorking || slot.isSelected ? 0.02 : 0.006;
          slot.handL.position.y = 0.82 + Math.sin(elapsed * typingSpeed + slot.phase) * typingAmp;
          slot.handR.position.y = 0.82 + Math.cos(elapsed * (typingSpeed + 0.6) + slot.phase) * typingAmp;
          const pitch = updateHeadTrack(slot.headPivot, slot.homePos, slot.npc.rotation.y, pPos, safeDt, 5.5, 0.92);
          slot.headPivot.rotation.x += (pitch - slot.headPivot.rotation.x) * Math.min(1, safeDt * 4.5);
        }
      }

      // --- C. Ambient Sub-Agent NPCs (Slots 5..8): drafting/typing, scroll hold & 5.5m head-tracking ---
      for (let i = 0; i < subagentSlots.length; i++) {
        const slot = subagentSlots[i];
        if (!slot.npc.visible) continue;
        const working = slot.state === "working" || slot.state === "running" || slot.state === "active";
        const distToSam = Math.hypot(pPos.x - slot.homePos.x, pPos.z - slot.homePos.z);

        const isNear = distToSam < 5.5;
        if (isNear && !slot.wasNearSam && elapsed - slot.lastNodTime > 14) {
          slot.welcomeNodStart = elapsed;
          slot.lastNodTime = elapsed;
        }
        slot.wasNearSam = isNear;
        updatePillDistanceFade(slot, distToSam, safeDt, working);

        const rig = slot.glbRig;
        if (rig) {
          rig.lodAccumDt += safeDt;
          rig.lodTick += 1;
          if (distToSam <= 9.5 || rig.lodTick % 3 === 0) {
            const stepDt = Math.min(rig.lodAccumDt, 0.15);
            rig.lodAccumDt = 0;
            rig.mixer.update(stepDt);

            let desiredYaw = 0;
            let desiredPitch = 0;
            if (distToSam < 5.5 && distToSam > 0.25) {
              const worldToSam = Math.atan2(pPos.x - slot.homePos.x, pPos.z - slot.homePos.z);
              desiredYaw = clamp(shortestAngle(slot.npc.rotation.y, worldToSam), -0.82, 0.82);
              const eyeDiff = (pPos.y || 1.66) - 1.22;
              desiredPitch = clamp(-Math.atan2(eyeDiff, distToSam) * 0.45, -0.22, 0.22);
            }
            const k = Math.min(1, stepDt * 5.0);
            rig.headYaw += (desiredYaw - rig.headYaw) * k;
            rig.headPitch += (desiredPitch - rig.headPitch) * k;
            applySeatedBonePose(slot, elapsed, rig.headYaw, rig.headPitch);
          }
        } else {
          const b = Math.sin(elapsed * (working ? 3.1 : 1.9) + slot.phase);
          slot.torso.scale.set(1 + b * 0.005, 1 + b * 0.014, 1 + b * 0.005);
          const pitch = updateHeadTrack(slot.headPivot, slot.homePos, slot.npc.rotation.y, pPos, safeDt, 5.5, 0.88);
          if (working) {
            slot.handL.position.y = 0.82 + Math.sin(elapsed * 8.4 + slot.phase) * 0.022;
            slot.handR.position.y = 0.82 + Math.cos(elapsed * 9.0 + slot.phase) * 0.022;
            slot.headPivot.rotation.x = pitch + Math.sin(elapsed * 3.8 + slot.phase) * 0.04;
          } else {
            slot.handL.position.y = 0.82 + Math.sin(elapsed * 1.8 + slot.phase) * 0.006;
            slot.handR.position.y = 0.86 + Math.cos(elapsed * 2.1 + slot.phase) * 0.014;
            slot.headPivot.rotation.x += (pitch - slot.headPivot.rotation.x) * Math.min(1, safeDt * 4.5);
          }
        }

        if (slot.glowingScroll.visible) {
          slot.glowingScroll.position.y = 0.96 + Math.sin(elapsed * 2.5 + slot.phase) * 0.026;
        }
      }
    }

    return {
      syncThreads,
      syncSubagents,
      summonHelper,
      guideHelperTo,
      setHelperTourMode,
      getHelperPosition,
      computeRoomPath,
      setPublicMode,
      isHelperWalking: () => Boolean(helperSlot.walking),
      setHelperSpeaking,
      getLeadSlots,
      getSubagentSlots,
      update,
    };
  }

  window.CrozierNPCs = { createNPCSystem };
})();
