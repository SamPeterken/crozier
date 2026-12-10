/* Crozier · Cotswold Barn HQ
   3D Plinth Turntable Inspector — Orbit, Real mm Dimensions, Wireframe,
   Revision Ghost Overlay (.stl / .glb), and Click-to-Pin → agy Snapshot.
   Zero external dependencies beyond already-loaded THREE & GLTFLoader. */

(function () {
  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Lightweight binary & ASCII STL parser -> THREE.BufferGeometry
  function parseSTLBuffer(buffer) {
    const view = new DataView(buffer);
    const isBinary = (() => {
      if (buffer.byteLength < 84) return false;
      const triCount = view.getUint32(80, true);
      const expected = 84 + triCount * 50;
      if (expected === buffer.byteLength) return true;
      // Check header for "solid" ASCII
      const head = new TextDecoder("ascii").decode(new Uint8Array(buffer, 0, Math.min(80, buffer.byteLength)));
      return !head.trim().toLowerCase().startsWith("solid");
    })();

    const geo = new THREE.BufferGeometry();
    if (isBinary) {
      const faces = view.getUint32(80, true);
      const positions = new Float32Array(faces * 9);
      const normals = new Float32Array(faces * 9);
      let off = 84;
      for (let f = 0; f < faces; f++) {
        const nx = view.getFloat32(off, true);
        const ny = view.getFloat32(off + 4, true);
        const nz = view.getFloat32(off + 8, true);
        off += 12;
        for (let v = 0; v < 3; v++) {
          const base = f * 9 + v * 3;
          positions[base] = view.getFloat32(off, true);
          positions[base + 1] = view.getFloat32(off + 4, true);
          positions[base + 2] = view.getFloat32(off + 8, true);
          normals[base] = nx;
          normals[base + 1] = ny;
          normals[base + 2] = nz;
          off += 12;
        }
        off += 2; // attribute byte count
      }
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    } else {
      const text = new TextDecoder("utf-8").decode(buffer);
      const verts = [];
      const re = /vertex\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        verts.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
      }
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts), 3));
      geo.computeVertexNormals();
    }
    geo.computeBoundingBox();
    return geo;
  }

  function createInspectorController() {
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

    let mainGroup = null;
    let ghostGroup = null;
    let a1MiniCage = null;
    let modelLoadToken = 0;
    let ghostLoadToken = 0;
    let pinMesh = null;
    let primaryRoot = null;
    let explodeParts = []; // [{ mesh, restPos, explodeOffset }]
    let scaleToDisplay = 1;
    let rawUnitIsMeters = false;
    let rawMin = new THREE.Vector3();
    let rawCenter = new THREE.Vector3();

    const orbit = {
      theta: 0.65,
      phi: 1.08,
      radius: 2.8,
      target: new THREE.Vector3(0, 0.35, 0),
      dragging: false,
      lastX: 0,
      lastY: 0,
      moved: 0,
    };

    const state = {
      models: [], // [{ url, title, absPath, filename, kind }]
      currentUrl: "",
      currentTitle: "",
      currentAbsPath: "",
      ghostUrl: "",
      wireframe: false,
      autoSpin: false,
      pinMode: false,
      showA1Mini: false,
      fitsA1Mini: true,
      a1MiniStatus: "",
      explode: 0, // 0..1
      partCount: 0,
      triCount: 0,
      dimsText: "Measuring…",
      lastPinText: "",
    };

    function disposeObject(obj) {
      if (!obj) return;
      obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => m && typeof m.dispose === "function" && m.dispose());
        }
      });
    }

    function updateCamera() {
      if (!camera) return;
      orbit.phi = Math.max(0.14, Math.min(Math.PI - 0.14, orbit.phi));
      orbit.radius = Math.max(0.55, Math.min(10.0, orbit.radius));
      const sinP = Math.sin(orbit.phi);
      camera.position.set(
        orbit.target.x + orbit.radius * sinP * Math.sin(orbit.theta),
        orbit.target.y + orbit.radius * Math.cos(orbit.phi),
        orbit.target.z + orbit.radius * sinP * Math.cos(orbit.theta)
      );
      camera.lookAt(orbit.target);
    }

    async function loadAnyModel(url, isGhost = false) {
      const lower = String(url || "").toLowerCase();
      if (lower.endsWith(".stl") || lower.includes(".stl?")) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const geo = parseSTLBuffer(buf);
        const mat = isGhost
          ? new THREE.MeshStandardMaterial({
              color: 0x5ec2b7,
              transparent: true,
              opacity: 0.32,
              roughness: 0.4,
              metalness: 0.1,
              wireframe: false,
              depthWrite: false,
            })
          : new THREE.MeshStandardMaterial({
              color: 0xd9cdb8,
              roughness: 0.46,
              metalness: 0.22,
              wireframe: state.wireframe,
            });
        const mesh = new THREE.Mesh(geo, mat);
        // CAD STLs are typically Z-up; rotate -90° X so Z becomes Y-up cleanly
        mesh.rotation.x = -Math.PI / 2;
        const wrap = new THREE.Group();
        wrap.add(mesh);
        return wrap;
      }

      if (typeof THREE.GLTFLoader !== "function") {
        throw new Error("GLTFLoader unavailable");
      }
      const loader = new THREE.GLTFLoader();
      const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
      const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!root) throw new Error("Empty GLB scene");

      // Raw-millimetre CAD GLBs (e.g. build123d / FreeCAD exports like bracken_basher_system.glb)
      // are exported Z-up; rotate -90° around X so +Z becomes Three.js Y-up just like STLs.
      root.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(root);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const rawMax = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.0001);
      let outRoot = root;
      if (rawMax > 10.0) {
        const wrap = new THREE.Group();
        root.rotation.x = -Math.PI / 2;
        wrap.add(root);
        outRoot = wrap;
      }

      if (isGhost) {
        const ghostMat = new THREE.MeshStandardMaterial({
          color: 0x5ec2b7,
          transparent: true,
          opacity: 0.30,
          roughness: 0.4,
          depthWrite: false,
        });
        outRoot.traverse((c) => {
          if (c.isMesh) c.material = ghostMat;
        });
      }
      return outRoot;
    }

    function applyWireframe() {
      if (!mainGroup) return;
      mainGroup.traverse((c) => {
        if (c.isMesh && c.material) {
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          mats.forEach((m) => {
            if ("wireframe" in m) m.wireframe = state.wireframe;
          });
        }
      });
    }

    function buildExplodeIndex(root, assemblyCenter, maxDim) {
      explodeParts = [];
      let tris = 0;
      const meshes = [];
      root.traverse((c) => {
        if (c.isMesh && c.geometry) {
          meshes.push(c);
          const idx = c.geometry.index;
          const pos = c.geometry.attributes && c.geometry.attributes.position;
          tris += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
        }
      });
      state.partCount = meshes.length;
      state.triCount = Math.round(tris);
      if (meshes.length <= 1) return;

      const explodeDist = maxDim * 0.42;
      const meshBox = new THREE.Box3();
      const meshCenter = new THREE.Vector3();
      const parentWorldInv = new THREE.Matrix4();

      meshes.forEach((mesh, i) => {
        meshBox.setFromObject(mesh);
        meshBox.getCenter(meshCenter);
        const dir = meshCenter.clone().sub(assemblyCenter);
        if (dir.lengthSq() < 1e-8) {
          // Spread co-centered parts smoothly along a golden-angle spiral
          const ang = i * 2.39996;
          dir.set(Math.cos(ang), 0.35 + (i % 3) * 0.25, Math.sin(ang));
        }
        const distWeight = 0.45 + Math.min(1.0, dir.length() / Math.max(maxDim * 0.5, 1e-4));
        dir.normalize().multiplyScalar(explodeDist * distWeight);

        // Convert world-space displacement into mesh.parent's local space
        let localOffset = dir.clone();
        if (mesh.parent) {
          mesh.parent.updateMatrixWorld(true);
          parentWorldInv.copy(mesh.parent.matrixWorld).invert();
          const zero = new THREE.Vector3(0, 0, 0).applyMatrix4(parentWorldInv);
          const tipped = dir.clone().applyMatrix4(parentWorldInv);
          localOffset = tipped.sub(zero);
        }
        explodeParts.push({
          mesh,
          restPos: mesh.position.clone(),
          explodeOffset: localOffset,
        });
      });
    }

    function applyExplode() {
      const t = Math.max(0, Math.min(1, state.explode || 0));
      for (let i = 0; i < explodeParts.length; i++) {
        const p = explodeParts[i];
        p.mesh.position.copy(p.restPos).addScaledVector(p.explodeOffset, t);
      }
      const slider = hostBar && hostBar.querySelector("#i3d-explode-range");
      if (slider) slider.value = String(Math.round(t * 100));
      const btn = hostBar && hostBar.querySelector("#i3d-explode-btn");
      if (btn) {
        btn.classList.toggle("is-primary", t > 0.01);
        const lbl = btn.querySelector(".i3d-explode-pct");
        if (lbl) lbl.textContent = `${Math.round(t * 100)}%`;
      }
    }

    async function loadPrimary(url, title, absPath) {
      if (!scene || !url) return;
      state.currentUrl = url;
      state.currentTitle = title || url.split("/").pop() || "3D Part";
      state.currentAbsPath = absPath || "";
      state.dimsText = "Loading geometry…";
      updateCaption();

      if (mainGroup) {
        scene.remove(mainGroup);
        disposeObject(mainGroup);
        mainGroup = null;
      }
      if (pinMesh) {
        scene.remove(pinMesh);
        disposeObject(pinMesh);
        pinMesh = null;
      }

      const myLoadId = ++modelLoadToken;
      state.a1MiniStatus = "";
      if (a1MiniCage && scene) {
        scene.remove(a1MiniCage);
        disposeObject(a1MiniCage);
        a1MiniCage = null;
      }

      try {
        const root = await loadAnyModel(url, false);
        if (!active || myLoadId !== modelLoadToken || !scene) {
          disposeObject(root);
          return;
        }
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
        // GLB/GLTF are metres by spec (<= 10 m) unless exported raw in mm by CAD (> 10 units);
        // STLs are mm unless <= 0.5 units (metres).
        const isStlExt = /\.stl(\?|#|$)/i.test(url);
        rawUnitIsMeters = isStlExt ? maxDim <= 0.5 : maxDim <= 10.0;
        const multMm = rawUnitIsMeters ? 1000 : 1;
        const wNum = size.x * multMm;
        const hNum = size.y * multMm;
        const dNum = size.z * multMm;
        const wMm = wNum.toFixed(1);
        const hMm = hNum.toFixed(1);
        const dMm = dNum.toFixed(1);
        state.dimsText = `${wMm} × ${dMm} × ${hMm} mm`;

        // Bambu Lab A1 mini print envelope check (180 × 180 × 180 mm, axis-aligned)
        const maxAxisMm = Math.max(wNum, hNum, dNum);
        state.fitsA1Mini = wNum <= 180.05 && dNum <= 180.05 && hNum <= 180.05;
        state.a1MiniStatus = state.fitsA1Mini
          ? `A1 Mini 180mm: FITS (${Math.round(maxAxisMm)}/180 mm)`
          : `A1 Mini 180mm: EXCEEDS BED (${Math.round(maxAxisMm)} mm > 180 mm)`;
        if (isStlExt && callbacks.autoA1Mini !== false) {
          state.showA1Mini = true;
        }

        rawMin.copy(box.min);
        rawCenter.copy(center);
        scaleToDisplay = 1.65 / maxDim;

        const container = new THREE.Group();
        root.position.set(-center.x, -box.min.y, -center.z);
        container.add(root);
        container.scale.setScalar(scaleToDisplay);
        scene.add(container);
        mainGroup = container;
        primaryRoot = root;

        rebuildA1MiniCage(multMm);

        state.explode = 0;
        container.updateMatrixWorld(true);
        const worldBox = new THREE.Box3().setFromObject(container);
        const worldCenter = new THREE.Vector3();
        worldBox.getCenter(worldCenter);
        const worldSize = new THREE.Vector3();
        worldBox.getSize(worldSize);
        buildExplodeIndex(root, worldCenter, Math.max(worldSize.x, worldSize.y, worldSize.z, 0.1));

        applyWireframe();
        applyExplode();
        orbit.target.set(0, (size.y * scaleToDisplay) * 0.48, 0);
        orbit.radius = 2.65;
        updateCamera();
        updateCaption();
        renderBar();

        if (state.ghostUrl) {
          loadGhost(state.ghostUrl);
        }
      } catch (err) {
        if (myLoadId !== modelLoadToken) return;
        state.dimsText = `Could not load model (${err.message || err})`;
        state.a1MiniStatus = "";
        updateCaption();
      }
    }

    function rebuildA1MiniCage(multMm) {
      if (a1MiniCage && scene) {
        scene.remove(a1MiniCage);
        disposeObject(a1MiniCage);
        a1MiniCage = null;
      }
      if (!scene || !state.showA1Mini) return;
      const side = (180 / (multMm || 1)) * scaleToDisplay;
      if (!Number.isFinite(side) || side < 0.05) return;
      const clampedSide = Math.min(side, 28);
      const g = new THREE.Group();
      const boxGeo = new THREE.BoxGeometry(clampedSide, clampedSide, clampedSide);
      const edges = new THREE.EdgesGeometry(boxGeo);
      boxGeo.dispose();
      const col = state.fitsA1Mini ? 0x7fa650 : 0xd95338;
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.9 })
      );
      line.position.y = clampedSide * 0.5;
      g.add(line);

      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(clampedSide, clampedSide),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: state.fitsA1Mini ? 0.11 : 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      plate.rotation.x = -Math.PI / 2;
      plate.position.y = 0.002;
      g.add(plate);

      scene.add(g);
      a1MiniCage = g;
    }

    async function loadGhost(url) {
      const myGhostId = ++ghostLoadToken;
      state.ghostUrl = url || "";
      if (ghostGroup && scene) {
        scene.remove(ghostGroup);
        disposeObject(ghostGroup);
        ghostGroup = null;
      }
      if (!url || !scene) {
        updateCaption();
        return;
      }
      try {
        const root = await loadAnyModel(url, true);
        if (!active || myGhostId !== ghostLoadToken || !scene) {
          disposeObject(root);
          return;
        }
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const center = new THREE.Vector3();
        box.getCenter(center);
        const container = new THREE.Group();
        root.position.set(-center.x, -box.min.y, -center.z);
        container.add(root);
        container.scale.setScalar(scaleToDisplay);
        scene.add(container);
        ghostGroup = container;
        updateCaption();
      } catch (_) {}
    }

    async function handleMeshPin(clientX, clientY, canvasEl) {
      if (!mainGroup || !camera || !renderer) return;
      const r = canvasEl.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - r.left) / r.width) * 2 - 1,
        -((clientY - r.top) / r.height) * 2 + 1
      );
      const rc = new THREE.Raycaster();
      rc.setFromCamera(ndc, camera);
      const hits = rc.intersectObject(mainGroup, true);
      if (!hits.length) return;

      const pt = hits[0].point;
      if (pinMesh) scene.remove(pinMesh);
      pinMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xc96442 })
      );
      pinMesh.position.copy(pt);
      scene.add(pinMesh);

      // Convert display coords back to part millimeters relative to bounding min/center
      const multMm = rawUnitIsMeters ? 1000 : 1;
      const px = ((pt.x / scaleToDisplay) * multMm).toFixed(1);
      const py = ((pt.y / scaleToDisplay) * multMm).toFixed(1);
      const pz = ((pt.z / scaleToDisplay) * multMm).toFixed(1);
      state.lastPinText = `Pinned at (${px}, ${py}, ${pz}) mm`;
      updateCaption();

      // Render one crisp frame with the pin visible and upload snapshot to bridge
      renderer.render(scene, camera);
      let snapshotPath = "";
      try {
        const dataUrl = renderer.domElement.toDataURL("image/png");
        const resp = await fetch("/api/snapshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataUrl, label: "plinth3d_pin" }),
        });
        if (resp.ok) {
          const j = await resp.json();
          if (j && j.absPath) snapshotPath = j.absPath;
        }
      } catch (_) {}

      const hitPart = (hits[0].object && hits[0].object.name) ? ` (${hits[0].object.name})` : "";
      const ref = state.currentAbsPath || state.currentTitle;
      const snapBit = snapshotPath ? ` · snapshot: ${snapshotPath}` : "";
      const prompt = `[3D Part Pin: ${ref}${hitPart} at (${px}, ${py}, ${pz}) mm · dims ${state.dimsText}${snapBit}] `;
      if (typeof callbacks.onPinToAgy === "function") {
        callbacks.onPinToAgy(prompt);
      }
    }

    function updateCaption() {
      if (!hostCaption || !active) return;
      const ghostMatch = state.models.find((m) => m.url === state.ghostUrl);
      const meshMeta = state.triCount
        ? `<span><strong>Mesh:</strong> ${state.triCount.toLocaleString()} tris${state.partCount > 1 ? ` · ${state.partCount} parts` : ""}</span>`
        : "";
      hostCaption.innerHTML = `
        <div class="cw-caption-line">
          <span><strong>Dims:</strong> ${esc(state.dimsText)}</span>
          ${state.showA1Mini && state.a1MiniStatus ? `<span style="color:${state.fitsA1Mini ? "#9ec46a" : "#f07c62"};font-weight:700;">${esc(state.a1MiniStatus)}</span>` : ""}
          ${meshMeta}
          ${ghostMatch ? `<span><strong>Ghost:</strong> ${esc(ghostMatch.title)}</span>` : ""}
          ${state.lastPinText ? `<span style="color:#E6BC4C;">${esc(state.lastPinText)}</span>` : ""}
          <span class="cw-caption-hint">Drag orbit · Wheel zoom · Shift+Click pin · Xbox: ◀▶ / LB·RB Models · RS Orbit · LS/↕ Zoom · R3 / LT+↕ Explode · LT+◀▶ Ghost · A Pin · X Wire · Y Split</span>
        </div>
      `;
    }

    function renderBar() {
      if (!hostBar || !active) return;
      const isSplit = typeof callbacks.isSplit === "function" ? callbacks.isSplit() : false;
      const modelOptions = state.models
        .map((m) => `<option value="${esc(m.url)}"${m.url === state.currentUrl ? " selected" : ""}>${esc(m.title)}</option>`)
        .join("");
      const ghostOptions =
        `<option value="">No Ghost Overlay</option>` +
        state.models
          .map((m) => `<option value="${esc(m.url)}"${m.url === state.ghostUrl ? " selected" : ""}>Ghost: ${esc(m.title)}</option>`)
          .join("");

      const canExplode = explodeParts.length > 1;
      const pct = Math.round((state.explode || 0) * 100);
      hostBar.innerHTML = `
        <div class="reader-bar-title-wrap">
          <div class="reader-bar-kicker">3D Plinth Inspector · ${esc(state.dimsText)}${state.triCount ? ` · ${state.triCount.toLocaleString()} tris` : ""}</div>
          <div class="reader-bar-title">${esc(state.currentTitle || "3D Assembly")}</div>
        </div>
        <div class="reader-bar-actions">
          ${state.models.length ? `<label class="i3d-select-wrap" title="Switch 3D model (D-Pad Left/Right or LB/RB)"><span class="gp-badge gp-dpad">◀▶</span><select id="i3d-model-sel" class="i3d-select">${modelOptions}</select></label>` : ""}
          ${state.models.length ? `<label class="i3d-select-wrap" title="Overlay previous revision ghost (LT + D-Pad Left/Right)"><span class="gp-badge gp-dpad">LT+◀▶</span><select id="i3d-ghost-sel" class="i3d-select">${ghostOptions}</select></label>` : ""}
          ${
            canExplode
              ? `<div class="i3d-explode-wrap" title="Explode assembly parts (R3 toggle or LT + D-Pad Up/Down)">
                  <button type="button" class="pill-action${pct > 0 ? " is-primary" : ""}" id="i3d-explode-btn"><span class="gp-badge gp-dpad">R3</span> Explode <span class="i3d-explode-pct">${pct}%</span></button>
                  <input type="range" id="i3d-explode-range" class="i3d-explode-range" min="0" max="100" step="5" value="${pct}" aria-label="Explode assembly percentage" />
                </div>`
              : ""
          }
          <button type="button" class="pill-action${state.showA1Mini ? (state.fitsA1Mini ? " is-primary" : " is-danger") : ""}" id="i3d-a1-btn" title="Toggle true-scale 180 × 180 × 180 mm Bambu Lab A1 mini print cage">A1 Mini 180mm</button>
          <button type="button" class="pill-action${state.wireframe ? " is-primary" : ""}" id="i3d-wire-btn"><span class="gp-badge gp-x">X</span> Wire</button>
          <button type="button" class="pill-action${state.pinMode ? " is-primary" : ""}" id="i3d-pin-btn"><span class="gp-badge gp-a">A</span> Pin→agy</button>
          <button type="button" class="pill-action${isSplit ? " is-primary" : ""}" id="i3d-split-btn"><span class="gp-badge gp-y">Y</span> Split<span class="kb-only-hint"> [S]</span></button>
          <button type="button" class="pill-action is-primary" id="i3d-close-btn"><span class="gp-badge gp-b">B</span> Close</button>
        </div>
      `;
      hostBar.hidden = false;

      const mSel = hostBar.querySelector("#i3d-model-sel");
      if (mSel) {
        mSel.addEventListener("change", () => {
          const picked = state.models.find((m) => m.url === mSel.value);
          if (picked) {
            if (state.ghostUrl) loadGhost("");
            loadPrimary(picked.url, picked.title, picked.absPath);
            renderBar();
          }
        });
      }
      const gSel = hostBar.querySelector("#i3d-ghost-sel");
      if (gSel) {
        gSel.addEventListener("change", () => loadGhost(gSel.value));
      }
      const exBtn = hostBar.querySelector("#i3d-explode-btn");
      if (exBtn) {
        exBtn.addEventListener("click", () => {
          state.explode = state.explode > 0.05 ? 0 : 0.65;
          applyExplode();
        });
      }
      const exRange = hostBar.querySelector("#i3d-explode-range");
      if (exRange) {
        exRange.addEventListener("input", () => {
          state.explode = Number(exRange.value || 0) / 100;
          applyExplode();
        });
      }
      const a1Btn = hostBar.querySelector("#i3d-a1-btn");
      if (a1Btn) {
        a1Btn.addEventListener("click", () => {
          state.showA1Mini = !state.showA1Mini;
          rebuildA1MiniCage(rawUnitIsMeters ? 1000 : 1);
          updateCaption();
          renderBar();
        });
      }
      const wBtn = hostBar.querySelector("#i3d-wire-btn");
      if (wBtn) {
        wBtn.addEventListener("click", () => {
          state.wireframe = !state.wireframe;
          applyWireframe();
          renderBar();
        });
      }
      const pBtn = hostBar.querySelector("#i3d-pin-btn");
      if (pBtn) {
        pBtn.addEventListener("click", () => {
          state.pinMode = !state.pinMode;
          renderBar();
        });
      }
      const sBtn = hostBar.querySelector("#i3d-split-btn");
      if (sBtn) {
        sBtn.addEventListener("click", () => {
          if (typeof callbacks.onToggleSplit === "function") callbacks.onToggleSplit();
          renderBar();
        });
      }
      const cBtn = hostBar.querySelector("#i3d-close-btn");
      if (cBtn) {
        cBtn.addEventListener("click", () => {
          if (typeof callbacks.onClose === "function") callbacks.onClose();
        });
      }
    }

    function teardown() {
      active = false;
      modelLoadToken += 1;
      ghostLoadToken += 1;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (resizeObs) {
        try { resizeObs.disconnect(); } catch (_) {}
        resizeObs = null;
      }
      if (mainGroup) { disposeObject(mainGroup); mainGroup = null; }
      if (ghostGroup) { disposeObject(ghostGroup); ghostGroup = null; }
      if (a1MiniCage) { disposeObject(a1MiniCage); a1MiniCage = null; }
      if (pinMesh) { disposeObject(pinMesh); pinMesh = null; }
      if (renderer) {
        try { renderer.forceContextLoss(); } catch (_) {}
        try { renderer.dispose(); } catch (_) {}
        renderer = null;
      }
      scene = null;
      camera = null;
    }

    return {
      isActive: () => active,
      open(mediaEl, barEl, captionEl, opts = {}) {
        teardown();
        hostMedia = mediaEl;
        hostBar = barEl;
        hostCaption = captionEl;
        callbacks = opts || {};

        // Promote full-resolution CAD assemblies to the top and hide low-poly barn proxies
        const HERO_FULL = [
          {
            filename: "bracken_basher_system.glb",
            url: "./assets/models/crozier_cad/crozier_no1_system.glb",
            title: "Crozier No. 1 (Option C) · Full CAD",
            absPath: "/home/sam/dev/brackenBasher/cad/viewer/bracken_basher_system.glb",
          },
          {
            filename: "crozier_plywood_drive_mule.glb",
            url: "./assets/models/crozier_cad/crozier_plywood_mule.glb",
            title: "Crozier Plywood Mule · Full CAD",
            absPath: "/home/sam/dev/brackenBasher/cad/viewer/crozier_plywood_drive_mule.glb",
          },
          {
            filename: "cutter_v23_ramp_full.glb",
            url: "./assets/models/crozier_cad/cutter_v23_ramp_full.glb",
            title: "Cutter Head v2.3 Ramp · Full CAD",
            absPath: "./assets/models/crozier_cad/cutter_v23_ramp_full.glb",
          },
        ];
        const PROXIES = new Set(["crozier_no1_system.glb", "crozier_plywood_mule.glb", "cutter_v23_ramp.glb", "cutter_vitrine_4.glb"]);
        const rawList = Array.isArray(opts.models) ? opts.models.slice() : [];
        const merged = [];
        const seenUrls = new Set();
        HERO_FULL.forEach((h) => {
          merged.push(h);
          seenUrls.add(h.url);
        });
        rawList.forEach((m) => {
          if (!m || !m.url || seenUrls.has(m.url)) return;
          if (PROXIES.has(m.filename || "")) return;
          merged.push(m);
          seenUrls.add(m.url);
        });
        state.models = merged;

        const initialUrl = opts.url || (state.models[0] && state.models[0].url) || HERO_FULL[0].url;
        if (initialUrl && !state.models.some((m) => m.url === initialUrl)) {
          state.models.unshift({
            url: initialUrl,
            title: opts.title || initialUrl.split("/").pop() || "Plinth Model",
            absPath: opts.absPath || "",
          });
        }
        state.currentUrl = initialUrl;
        const initialMatch = state.models.find((m) => m.url === initialUrl) || {};
        state.currentTitle = initialMatch.title || opts.title || "3D Plinth Model";
        state.currentAbsPath = opts.absPath || initialMatch.absPath || "";
        state.showA1Mini = Boolean(opts.showA1Mini || String(initialUrl || "").toLowerCase().includes(".stl"));
        state.ghostUrl = "";
        state.wireframe = false;
        state.pinMode = false;
        state.explode = 0;
        state.partCount = 0;
        state.triCount = 0;
        state.lastPinText = "";

        hostMedia.innerHTML = `<div class="i3d-stage" id="i3d-stage"><canvas id="i3d-canvas"></canvas></div>`;
        const stage = hostMedia.querySelector("#i3d-stage");
        const canvas = hostMedia.querySelector("#i3d-canvas");

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.1;

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.05, 50);

        // Warm Cotswold studio 3-point lighting + subtle reference grid
        scene.add(new THREE.HemisphereLight(0xfff5e4, 0x26394d, 0.95));
        const keyLight = new THREE.DirectionalLight(0xfff0d4, 1.35);
        keyLight.position.set(3.2, 4.8, 3.6);
        scene.add(keyLight);
        const rimLight = new THREE.DirectionalLight(0x88b8e6, 0.55);
        rimLight.position.set(-3.5, 2.2, -3.0);
        scene.add(rimLight);

        const grid = new THREE.GridHelper(3.0, 20, 0xc9a86a, 0x2a4562);
        grid.material.opacity = 0.35;
        grid.material.transparent = true;
        scene.add(grid);

        const fitSize = () => {
          if (!renderer || !camera || !stage) return;
          const w = Math.max(320, stage.clientWidth || 640);
          const h = Math.max(240, stage.clientHeight || 420);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
        };
        fitSize();
        if (typeof ResizeObserver === "function") {
          resizeObs = new ResizeObserver(fitSize);
          resizeObs.observe(stage);
        }

        // Pointer orbit + wheel zoom + Shift-click / Pin-Mode mesh pin
        canvas.addEventListener("pointerdown", (ev) => {
          orbit.dragging = true;
          orbit.lastX = ev.clientX;
          orbit.lastY = ev.clientY;
          orbit.moved = 0;
          canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId);
        });
        canvas.addEventListener("pointermove", (ev) => {
          if (!orbit.dragging) return;
          const dx = ev.clientX - orbit.lastX;
          const dy = ev.clientY - orbit.lastY;
          orbit.lastX = ev.clientX;
          orbit.lastY = ev.clientY;
          orbit.moved += Math.hypot(dx, dy);
          orbit.theta -= dx * 0.0085;
          orbit.phi -= dy * 0.0075;
          updateCamera();
        });
        canvas.addEventListener("pointerup", (ev) => {
          const wasClick = orbit.moved < 5;
          orbit.dragging = false;
          if (wasClick && (state.pinMode || ev.shiftKey)) {
            handleMeshPin(ev.clientX, ev.clientY, canvas);
          }
        });
        canvas.addEventListener(
          "wheel",
          (ev) => {
            ev.preventDefault();
            orbit.radius *= ev.deltaY > 0 ? 1.09 : 0.92;
            updateCamera();
          },
          { passive: false }
        );

        active = true;
        orbit.theta = 0.65;
        orbit.phi = 1.08;
        orbit.radius = 2.65;
        updateCamera();
        renderBar();
        loadPrimary(state.currentUrl, state.currentTitle, state.currentAbsPath);

        const tick = () => {
          if (!active || !renderer || !scene || !camera) return;
          rafId = requestAnimationFrame(tick);
          if (state.autoSpin && !orbit.dragging) {
            orbit.theta += 0.008;
            updateCamera();
          }
          renderer.render(scene, camera);
        };
        tick();
      },
      close: teardown,
      refreshToolbar: renderBar,
      orbitBy(dTheta, dPhi, dRadius = 0) {
        if (!active) return;
        orbit.theta += dTheta;
        orbit.phi += dPhi;
        orbit.radius += dRadius;
        updateCamera();
      },
      toggleWireframe() {
        if (!active) return;
        state.wireframe = !state.wireframe;
        applyWireframe();
        renderBar();
      },
      toggleExplode() {
        if (!active || explodeParts.length <= 1) return false;
        state.explode = state.explode > 0.05 ? 0 : 0.65;
        applyExplode();
        return true;
      },
      stepExplode(delta = 0.15) {
        if (!active || explodeParts.length <= 1) return false;
        state.explode = Math.max(0, Math.min(1, (state.explode || 0) + delta));
        applyExplode();
        return true;
      },
      setExplode(val01) {
        if (!active || explodeParts.length <= 1) return false;
        state.explode = Math.max(0, Math.min(1, Number(val01) || 0));
        applyExplode();
        return true;
      },
      cycleModel(delta = 1) {
        if (!active || !state.models.length) return;
        const curIdx = state.models.findIndex((m) => m.url === state.currentUrl);
        const nextIdx = ((curIdx < 0 ? 0 : curIdx) + delta + state.models.length) % state.models.length;
        const picked = state.models[nextIdx];
        if (picked) {
          if (state.ghostUrl) loadGhost("");
          loadPrimary(picked.url, picked.title, picked.absPath);
          renderBar();
        }
      },
      cycleGhost(delta = 1) {
        if (!active || !state.models.length) return;
        const urls = [""].concat(state.models.map((m) => m.url));
        const curIdx = urls.indexOf(state.ghostUrl || "");
        const nextIdx = ((curIdx < 0 ? 0 : curIdx) + delta + urls.length) % urls.length;
        loadGhost(urls[nextIdx]);
        renderBar();
      },
      pinCenterToAgy() {
        if (!active || !renderer || !renderer.domElement) return;
        const r = renderer.domElement.getBoundingClientRect();
        handleMeshPin(r.left + r.width * 0.5, r.top + r.height * 0.5, renderer.domElement);
      },
    };
  }

  window.CrozierInspector3D = createInspectorController();
})();
