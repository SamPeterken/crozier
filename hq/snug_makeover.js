/* Crozier · Cotswold Barn HQ
   Walnut Screening Snug — "House & Garden" 4-Corner Architectural Makeover
   NW · NE · SE · SW cohesive lighting, bespoke walnut joinery, pleated oatmeal-linen drapery,
   brushed-brass cylinder sconces with painted hourglass wall-wash decals, archival botanical prints,
   hand-thrown stoneware & raw terracotta woodland ferns.
   Ultra-lean GPU budget: <= 15 draw calls total, zero heavy GLBs, zero dynamic shadow lights. */

(function () {
  function mergeBufferGeos(items) {
    // items: Array<{ geo: THREE.BufferGeometry, matrix?: THREE.Matrix4 }>
    let totalVerts = 0;
    let totalIndices = 0;
    const prepared = [];

    for (let i = 0; i < items.length; i++) {
      const src = items[i].geo;
      if (!src || !src.attributes || !src.attributes.position) continue;
      const g = src.clone();
      if (items[i].matrix) g.applyMatrix4(items[i].matrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      const pos = g.attributes.position;
      const vCount = pos.count;
      const idx = g.index;
      const iCount = idx ? idx.count : vCount;
      prepared.push({ g, vCount, iCount });
      totalVerts += vCount;
      totalIndices += iCount;
    }

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

    let vOff = 0;
    let iOff = 0;
    for (let k = 0; k < prepared.length; k++) {
      const { g, vCount, iCount } = prepared[k];
      const pAttr = g.attributes.position;
      const nAttr = g.attributes.normal;
      const uAttr = g.attributes.uv;

      positions.set(pAttr.array, vOff * 3);
      if (nAttr) {
        normals.set(nAttr.array, vOff * 3);
      } else {
        for (let v = 0; v < vCount; v++) normals[(vOff + v) * 3 + 1] = 1;
      }
      if (uAttr) {
        uvs.set(uAttr.array, vOff * 2);
      }

      if (g.index) {
        const srcIdx = g.index.array;
        for (let j = 0; j < iCount; j++) {
          indices[iOff + j] = srcIdx[j] + vOff;
        }
      } else {
        for (let j = 0; j < iCount; j++) {
          indices[iOff + j] = vOff + j;
        }
      }

      vOff += vCount;
      iOff += iCount;
      g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
    merged.computeBoundingSphere();
    return merged;
  }

  function makeMat4(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "XYZ"));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    return m;
  }

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  // Photographic 2400K up/down hourglass wall-washer light decal (zero dynamic lights!)
  function createHourglassWashTexture() {
    const w = 256;
    const h = 384;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(w, h);
    const data = img.data;

    for (let py = 0; py < h; py++) {
      const v = py / (h - 1); // 0 = top, 1 = bottom
      for (let px = 0; px < w; px++) {
        const u = px / (w - 1);
        const dx = Math.abs(u - 0.5);

        let val = 0;
        // Upper beam cone radiating upward from top mouth (v = 0.455)
        if (v < 0.48) {
          const dy = Math.max(0, 0.455 - v);
          const spread = 0.062 + dy * 1.05;
          const horiz = Math.exp(-Math.pow(dx / spread, 2.0) * 1.12);
          const neck = smoothstep(0.0, 0.028, dy);
          const fade = Math.pow(Math.max(0, 1.0 - dy / 0.455), 1.38);
          const tightCore = Math.exp(-Math.pow(dx / (0.045 + dy * 0.42), 2.0) * 1.2) * Math.pow(Math.max(0, 1.0 - dy / 0.32), 1.85) * 0.65;
          val = Math.max(val, (horiz * fade * 0.96 + tightCore) * neck);
        }
        // Lower beam cone radiating downward from bottom mouth (v = 0.545)
        if (v > 0.52) {
          const dy = Math.max(0, v - 0.545);
          const spread = 0.064 + dy * 1.12;
          const horiz = Math.exp(-Math.pow(dx / spread, 2.0) * 1.12);
          const neck = smoothstep(0.0, 0.028, dy);
          const fade = Math.pow(Math.max(0, 1.0 - dy / 0.455), 1.28);
          const tightCore = Math.exp(-Math.pow(dx / (0.045 + dy * 0.44), 2.0) * 1.2) * Math.pow(Math.max(0, 1.0 - dy / 0.34), 1.78) * 0.65;
          val = Math.max(val, (horiz * fade * 0.98 + tightCore) * neck);
        }

        // Smooth edge feathering so rectangular plane edges are 100% invisible
        const edgeX = smoothstep(0.5, 0.32, dx);
        const edgeY = smoothstep(0.0, 0.11, v) * smoothstep(1.0, 0.89, v);
        val = Math.min(1.0, val * edgeX * edgeY);

        // 2400K golden-amber gradient (luminous warm cream core -> honey gold -> warm amber tail)
        const r = Math.min(255, Math.round(255 * Math.pow(val, 0.66)));
        const g = Math.min(255, Math.round(212 * Math.pow(val, 0.90) + 36 * Math.pow(val, 2.0)));
        const b = Math.min(255, Math.round(122 * Math.pow(val, 1.38) + 46 * Math.pow(val, 2.8)));
        const a = Math.min(255, Math.round(val * 255));

        const idx = (py * w + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Soft downward picture-light wall wash & reading-lamp floor pool
  function createDownwardWashTexture() {
    const w = 256;
    const h = 256;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(w, h);
    const data = img.data;

    for (let py = 0; py < h; py++) {
      const v = py / (h - 1);
      for (let px = 0; px < w; px++) {
        const u = px / (w - 1);
        const dx = Math.abs(u - 0.5);
        const topFade = smoothstep(0.02, 0.18, v);
        const downFade = Math.pow(Math.max(0, 1.0 - Math.max(0, v - 0.14) / 0.86), 1.65);
        const spread = 0.24 + v * 0.22;
        const horiz = Math.exp(-Math.pow(dx / spread, 2.0) * 1.55);
        const edgeX = smoothstep(0.5, 0.36, dx);
        const val = Math.min(1.0, topFade * downFade * horiz * edgeX);

        const idx = (py * w + px) * 4;
        data[idx] = Math.round(255 * Math.pow(val, 0.78));
        data[idx + 1] = Math.round(212 * Math.pow(val, 1.0));
        data[idx + 2] = Math.round(134 * Math.pow(val, 1.38));
        data[idx + 3] = Math.round(val * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Woven heavy Belgian oatmeal-linen drapery texture (warm #C8BFA9 with tactile slub & subtle fold shading)
  function createOatmealLinenTexture() {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#DDD4C2";
    ctx.fillRect(0, 0, size, size);

    // Deterministic subtle linen warp & weft weave + organic yarn slubs
    let s = 1337;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    // Vertical warp threads
    for (let x = 0; x < size; x += 2) {
      const shade = rand() > 0.5 ? "rgba(232,224,206,0.16)" : "rgba(138,128,110,0.15)";
      ctx.fillStyle = shade;
      ctx.fillRect(x, 0, 1, size);
    }
    // Horizontal weft threads
    for (let y = 0; y < size; y += 2) {
      const shade = rand() > 0.5 ? "rgba(225,217,198,0.12)" : "rgba(132,122,104,0.14)";
      ctx.fillStyle = shade;
      ctx.fillRect(0, y, size, 1);
    }
    // Fine natural flax slubs
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 8 + rand() * 26;
      ctx.fillStyle = rand() > 0.45 ? "rgba(116,106,88,0.12)" : "rgba(240,234,218,0.12)";
      if (rand() > 0.5) ctx.fillRect(x, y, 1.5, len);
      else ctx.fillRect(x, y, len, 1.5);
    }
    // Subtle vertical pleat-trough ambient shadow aligned with the 5 sine pleats across U
    const g = ctx.createLinearGradient(0, 0, size, 0);
    const pleats = 5;
    for (let i = 0; i <= pleats * 4; i++) {
      const t = i / (pleats * 4);
      const ridge = 0.5 + 0.5 * Math.sin(t * pleats * Math.PI * 2);
      const alpha = (1.0 - ridge) * 0.16;
      g.addColorStop(t, `rgba(74, 66, 54, ${alpha.toFixed(3)})`);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  // Two-tone handmade Cotswold stoneware glaze (raw grey-clay base + dipped speckled oatmeal glaze)
  function createStonewareTexture() {
    const w = 256;
    const h = 256;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");

    // Upper dipped oatmeal stoneware glaze (v: 0.32..1.0 -> canvas y: 0..174)
    const glazeGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    glazeGrad.addColorStop(0, "#D8D0C0");
    glazeGrad.addColorStop(0.65, "#CCC3B2");
    glazeGrad.addColorStop(1, "#BEB4A2");
    ctx.fillStyle = glazeGrad;
    ctx.fillRect(0, 0, w, Math.round(h * 0.72));

    // Raw unglazed warm grey-brown clay foot (canvas y: 174..256)
    const clayGrad = ctx.createLinearGradient(0, h * 0.7, 0, h);
    clayGrad.addColorStop(0, "#756B60");
    clayGrad.addColorStop(1, "#5C534A");
    ctx.fillStyle = clayGrad;
    ctx.fillRect(0, Math.round(h * 0.7), w, h);

    // Organic dipped glaze boundary wave
    ctx.fillStyle = "#C7BFA9";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68);
    for (let x = 0; x <= w; x += 8) {
      const wave = Math.sin((x / w) * Math.PI * 6) * 3.5 + Math.cos((x / w) * Math.PI * 10) * 1.8;
      ctx.lineTo(x, h * 0.705 + wave);
    }
    ctx.lineTo(w, h * 0.65);
    ctx.closePath();
    ctx.fill();

    // Subtle wheel-throwing ribs & iron-oxide ceramic speckles
    let s = 4209;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let y = 4; y < h; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? "rgba(255,250,240,0.06)" : "rgba(60,52,44,0.06)";
      ctx.fillRect(0, y, w, 2);
    }
    for (let i = 0; i < 900; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 0.6 + rand() * 1.4;
      ctx.fillStyle = rand() > 0.35 ? "rgba(72, 62, 52, 0.24)" : "rgba(244, 238, 226, 0.18)";
      ctx.fillRect(x, y, r, r);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  // Weathered raw matte terracotta planter texture (#A9755A with subtle mineral patination)
  function createRawTerracottaTexture() {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    const bg = ctx.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, "#B47F63");
    bg.addColorStop(0.55, "#A67156");
    bg.addColorStop(1, "#8D5D46");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    let s = 7711;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 120; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 34;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      const isPale = rand() > 0.45; // lime efflorescence patina
      g.addColorStop(0, isPale ? "rgba(218, 198, 178, 0.14)" : "rgba(92, 56, 40, 0.12)");
      g.addColorStop(1, "rgba(166, 113, 86, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(232,212,190,0.08)" : "rgba(74,44,30,0.09)";
      ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  // Crisp alpha-cutout UK woodland fern frond texture (rich botanical green #3D5533)
  function createWoodlandFernTexture() {
    const w = 256;
    const h = 512;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, w, h);

    // Central rachis stem (bottom y=506 to tip y=16)
    ctx.strokeStyle = "#3E542E";
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h - 6);
    ctx.quadraticCurveTo(w * 0.505, h * 0.5, w * 0.5, 16);
    ctx.stroke();

    // 22 pairs of serrated tapering pinnae along the frond
    const pairs = 22;
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1); // 0 = base, 1 = apex
      const py = h - 42 - t * (h - 68);
      // Natural lanceolate woodland fern silhouette (widest around 30% up, tapering to delicate point)
      const env = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94) * (1.0 - t * 0.25);
      const pinnaLen = Math.max(10, 108 * env);
      const pinnaW = Math.max(4.5, 16.5 * (0.45 + 0.55 * env));
      const sweep = 0.22 + t * 0.26;

      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(w * 0.5, py);
        ctx.rotate(side * (Math.PI * 0.5 - sweep));

        // Pinna leaflet body with serrated sub-lobes (lush woodland fern greens!)
        const g = ctx.createLinearGradient(0, 0, 0, -pinnaLen);
        g.addColorStop(0, "#355029");
        g.addColorStop(0.55, "#496938");
        g.addColorStop(1, "#628448");
        ctx.fillStyle = g;

        const lobes = Math.max(3, Math.round(pinnaLen / 11));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let l = 1; l <= lobes; l++) {
          const lt = l / lobes;
          const lw = pinnaW * (1.0 - lt * 0.78) * (0.68 + 0.32 * Math.sin(lt * Math.PI));
          const y0 = -(lt - 0.5 / lobes) * pinnaLen;
          const y1 = -lt * pinnaLen;
          ctx.lineTo(lw * 0.95, y0);
          ctx.lineTo(lw * 0.42, y1);
        }
        ctx.lineTo(0, -pinnaLen - 3);
        for (let l = lobes; l >= 1; l--) {
          const lt = l / lobes;
          const lw = pinnaW * (1.0 - lt * 0.78) * (0.68 + 0.32 * Math.sin(lt * Math.PI));
          const y0 = -(lt - 0.5 / lobes) * pinnaLen;
          const y1 = -lt * pinnaLen;
          ctx.lineTo(-lw * 0.42, y1);
          ctx.lineTo(-lw * 0.95, y0);
        }
        ctx.closePath();
        ctx.fill();

        // Fine pale-olive midrib vein
        ctx.strokeStyle = "rgba(116, 146, 86, 0.55)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -pinnaLen * 0.9);
        ctx.stroke();

        ctx.restore();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Tactile woven bookcloth linen texture for hardcover stacks & field notebooks
  function createLinenBookTexture() {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#D6CEBD";
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < size; i += 3) {
      ctx.fillStyle = i % 6 === 0 ? "rgba(120,110,94,0.08)" : "rgba(255,250,238,0.09)";
      ctx.fillRect(i, 0, 1, size);
      ctx.fillRect(0, i, size, 1);
    }
    // Subtle dark-linen spine / gold-rule edge detail
    ctx.fillStyle = "rgba(74, 64, 52, 0.16)";
    ctx.fillRect(0, 0, 14, size);
    ctx.fillStyle = "rgba(182, 145, 79, 0.35)";
    ctx.fillRect(18, 0, 2, size);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Archival museum-mounted print CanvasTexture (loads real artwork JPG or draws crisp bracken ink plate!)
  function createFramedArtTexture({ url = null, mode = "image", portrait = true, caption = "" } = {}) {
    const w = portrait ? 768 : 1024;
    const h = portrait ? 1024 : 768;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");

    const padX = Math.round(w * 0.125);
    const padTop = Math.round(h * 0.115);
    const padBot = Math.round(h * 0.145);
    const innerW = w - padX * 2;
    const innerH = h - padTop - padBot;

    function drawMountFrame() {
      // Warm cotton-rag archival mat board (#EAE3D2)
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#EFE8D8");
      bg.addColorStop(1, "#E3DAC6");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle paper rag texture flecks
      let s = portrait ? 901 : 307;
      const rand = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = rand() > 0.5 ? "rgba(130,118,98,0.045)" : "rgba(255,252,244,0.05)";
        ctx.fillRect(rand() * w, rand() * h, 2, 2);
      }

      // Recessed inner bevel shadow around mat aperture
      ctx.strokeStyle = "rgba(86, 76, 62, 0.34)";
      ctx.lineWidth = 3;
      ctx.strokeRect(padX - 2, padTop - 2, innerW + 4, innerH + 4);
      ctx.strokeStyle = "rgba(255, 250, 240, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(padX - 4, padTop - 4, innerW + 8, innerH + 8);

      if (caption) {
        ctx.fillStyle = "rgba(68, 62, 52, 0.68)";
        ctx.font = `italic ${portrait ? 16 : 15}px Georgia, serif`;
        ctx.textAlign = "center";
        ctx.fillText(caption, w * 0.5, h - padBot * 0.45);
      }
    }

    drawMountFrame();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    if (mode === "bracken_ink") {
      // Crisp Victorian Cotswold botanical ink-engraving of Pteridium aquilinum bracken frond
      ctx.save();
      ctx.fillStyle = "#F4EEE0";
      ctx.fillRect(padX, padTop, innerW, innerH);

      const cx = padX + innerW * 0.5;
      const baseY = padTop + innerH * 0.90;
      const topY = padTop + innerH * 0.11;
      const frondH = baseY - topY;

      // Delicate archival plate hairlines
      ctx.strokeStyle = "rgba(74, 68, 56, 0.18)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(padX + 14, padTop + 14, innerW - 28, innerH - 28);

      // Main tapering stipe & rachis in warm olive-charcoal ink (#3A3B32)
      ctx.strokeStyle = "#3A3B32";
      ctx.lineCap = "round";
      ctx.lineWidth = 5.2;
      ctx.beginPath();
      ctx.moveTo(cx - 2, baseY);
      ctx.bezierCurveTo(cx + 4, baseY - frondH * 0.35, cx - 5, topY + frondH * 0.35, cx + 2, topY);
      ctx.stroke();

      // 17 paired bipinnate bracken pinnae (triangular broad-base silhouette typical of Pteridium aquilinum)
      const pairs = 17;
      for (let i = 0; i < pairs; i++) {
        const t = i / (pairs - 1);
        const y = baseY - frondH * (0.14 + t * 0.84);
        const spineX = cx + Math.sin(t * Math.PI * 1.4) * 3.0;
        // Classic deltoid bracken shape: widest at bottom-third, gracefully tapering to fine tip
        const widthProfile = Math.pow(1.0 - t * 0.92, 0.88) * (0.72 + 0.34 * Math.sin(t * Math.PI * 0.85));
        const pinnaLen = Math.max(16, innerW * 0.39 * widthProfile);
        const angleUp = 0.24 + t * 0.28;

        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(spineX, y);
          ctx.rotate(side * (Math.PI * 0.5 - angleUp));

          // Secondary costa (rib of each pinna)
          ctx.strokeStyle = "#3A3B32";
          ctx.lineWidth = Math.max(1.1, 2.6 * (1 - t * 0.65));
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(side * 4, -pinnaLen * 0.5, 0, -pinnaLen);
          ctx.stroke();

          // Pinnules (serrated sub-leaflets along each pinna)
          const subCount = Math.max(4, Math.round(pinnaLen / 13));
          for (let j = 0; j < subCount; j++) {
            const st = (j + 0.4) / subCount;
            const sy = -st * pinnaLen;
            const subL = Math.max(5, 25 * (1.0 - st * 0.78) * (0.65 + 0.35 * widthProfile));
            const subW = Math.max(2.2, 5.4 * (1.0 - st * 0.5));

            for (const s2 of [-1, 1]) {
              ctx.save();
              ctx.translate(0, sy);
              ctx.rotate(s2 * 1.05);
              ctx.fillStyle = (i + j) % 2 === 0 ? "#3A3C32" : "#494B3E";
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.quadraticCurveTo(subW, -subL * 0.45, 0, -subL);
              ctx.quadraticCurveTo(-subW * 0.85, -subL * 0.45, 0, 0);
              ctx.closePath();
              ctx.fill();
              // Delicate engraved vein highlight
              ctx.strokeStyle = "rgba(234, 227, 210, 0.32)";
              ctx.lineWidth = 0.7;
              ctx.beginPath();
              ctx.moveTo(0, -1);
              ctx.lineTo(0, -subL * 0.82);
              ctx.stroke();
              ctx.restore();
            }
          }
          ctx.restore();
        }
      }

      ctx.restore();
      tex.needsUpdate = true;
      return tex;
    }

    if (url) {
      // Soft warm placeholder until JPG finishes decoding
      ctx.fillStyle = "#DDD4C0";
      ctx.fillRect(padX, padTop, innerW, innerH);
      tex.needsUpdate = true;

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        drawMountFrame();
        // Cover-fit image cleanly inside the archival mat window
        const imgAspect = img.width / Math.max(1, img.height);
        const boxAspect = innerW / Math.max(1, innerH);
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;
        if (imgAspect > boxAspect) {
          sw = img.height * boxAspect;
          sx = (img.width - sw) * 0.5;
        } else {
          sh = img.width / boxAspect;
          sy = (img.height - sh) * 0.5;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(padX, padTop, innerW, innerH);
        ctx.clip();
        ctx.drawImage(img, sx, sy, sw, sh, padX, padTop, innerW, innerH);
        // Subtle matte museum toning so prints harmonize softly with 2400K picture lights
        ctx.fillStyle = "rgba(235, 226, 206, 0.08)";
        ctx.fillRect(padX, padTop, innerW, innerH);
        ctx.restore();
        tex.needsUpdate = true;
      };
      img.src = url;
    }

    return tex;
  }

  // Sculpted sinusoidal pleated drapery panel (heavy Belgian oatmeal linen)
  function createPleatedCurtainGeo(width = 0.48, height = 3.14, depth = 0.11, pleats = 5, mirrorPhase = 0) {
    const segX = 28;
    const segY = 14;
    const geo = new THREE.PlaneGeometry(width, height, segX, segY);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const u = px / width + 0.5; // 0..1 across panel width
      const v = py / height + 0.5; // 0 = hem, 1 = rod header

      // Pinch-pleat tight at top header, fuller organic folds through body, gently relaxed at floor hem
      const topPinch = 0.65 + 0.35 * smoothstep(1.0, 0.72, v);
      const hemSoften = 0.88 + 0.12 * smoothstep(0.0, 0.18, v);
      const wave1 = Math.sin(u * pleats * Math.PI * 2 + mirrorPhase);
      const wave2 = Math.sin(u * pleats * Math.PI * 4 + 0.9 + mirrorPhase) * 0.14;
      const dz = (wave1 + wave2) * (depth * 0.5) * topPinch * hemSoften;

      // Gentle flare at the hem so linen reads with natural gravity
      const hemFlare = (1.0 - smoothstep(0.0, 0.22, v)) * 0.018 * (u - 0.5);
      // Slight pinch pull-in near curtain rod heading
      const headingTuck = smoothstep(0.84, 1.0, v) * -0.024 * (u - 0.5);

      pos.setX(i, px + hemFlare + headingTuck);
      pos.setZ(i, dz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Curved arching woodland fern frond blade geometry
  function createCurvedFernBladeGeo(width = 0.28, length = 0.68, droop = 0.28) {
    const geo = new THREE.PlaneGeometry(width, length, 2, 7);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i) + length * 0.5; // 0 at base -> length at tip
      const t = Math.max(0, Math.min(1, py / length));
      const archZ = Math.pow(t, 1.85) * droop;
      const cupZ = Math.abs(px) * 0.12 * Math.sin(t * Math.PI);
      pos.setY(i, py * (1.0 - t * 0.22));
      pos.setZ(i, archZ + cupZ);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function attach({ scene, materials, addContactShadow, addBoxCollider, maxAniso = 4 }) {
    const group = new THREE.Group();
    group.name = "SnugMakeoverGroup";
    scene.add(group);

    const matWalnut = materials.matSnugWalnut || materials.matWalnut;
    const matBrass = materials.matBrass;
    const matIron = materials.matIron;
    const matDarkShadow = new THREE.MeshStandardMaterial({
      color: 0x16110d,
      roughness: 0.96,
      metalness: 0.0,
    });
    const matWarmBulbHDR = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(1.75, 1.28, 0.64),
      toneMapped: true,
    });

    // Buckets for static geometry merging (massive draw-call savings: 1 draw call per material!)
    const walnutParts = [];
    const brassParts = [];
    const ironParts = [];
    const shadowParts = [];
    const bulbParts = [];
    const bookParts = [];
    const stonewareParts = [];
    const terracottaParts = [];
    const soilParts = [];
    const fernParts = [];

    function pushBox(bucket, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
      bucket.push({
        geo: new THREE.BoxGeometry(w, h, d),
        matrix: makeMat4(x, y, z, rx, ry, rz),
      });
    }

    function pushCyl(bucket, x, y, z, rt, rb, h, seg = 16, rx = 0, ry = 0, rz = 0) {
      bucket.push({
        geo: new THREE.CylinderGeometry(rt, rb, h, seg),
        matrix: makeMat4(x, y, z, rx, ry, rz),
      });
    }

    // =========================================================================
    // 1. THREE BRUSHED-BRASS UP/DOWN CYLINDER SCONCES + HOURGLASS WALL-WASH DECALS
    // =========================================================================
    const sconceSpecs = [
      // NW North pier (centered on x: -12.19..-9.60, wall face z = -0.318 facing +Z)
      { x: -10.895, y: 1.72, z: -0.318, nx: 0, nz: 1, rotY: 0, washW: 1.66, washH: 2.26 },
      // NE North pier (centered on x: -6.60..-4.49, wall face z = -0.318 facing +Z)
      { x: -5.545, y: 1.72, z: -0.318, nx: 0, nz: 1, rotY: 0, washW: 1.62, washH: 2.26 },
      // SE East pier (centered on z: 5.20..9.21, wall face x = -4.516 facing -X)
      { x: -4.516, y: 1.78, z: 7.205, nx: -1, nz: 0, rotY: -Math.PI / 2, washW: 1.72, washH: 2.34 },
    ];

    sconceSpecs.forEach((s) => {
      const cx = s.x + s.nx * 0.068;
      const cz = s.z + s.nz * 0.068;
      // Sleek brushed-brass cylinder shade (r=0.043m, h=0.28m)
      pushCyl(brassParts, cx, s.y, cz, 0.043, 0.043, 0.28, 18);
      // Recessed wall backplate + horizontal stem arm
      const bx = s.x + s.nx * 0.012;
      const bz = s.z + s.nz * 0.012;
      pushBox(brassParts, bx, s.y, bz, 0.056, 0.13, 0.022, 0, s.rotY, 0);
      pushBox(brassParts, s.x + s.nx * 0.036, s.y, s.z + s.nz * 0.036, 0.024, 0.042, 0.052, 0, s.rotY, 0);
      // Warm HDR glowing top & bottom inner diffuser caps
      pushCyl(bulbParts, cx, s.y + 0.138, cz, 0.037, 0.037, 0.008, 14);
      pushCyl(bulbParts, cx, s.y - 0.138, cz, 0.037, 0.037, 0.008, 14);
    });

    // 1 InstancedMesh draw call for all 3 hourglass wall-wash decals (positioned 1.8cm proud of wall!)
    const hourglassTex = createHourglassWashTexture();
    const matHourglassWash = new THREE.MeshBasicMaterial({
      map: hourglassTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const washPlaneGeo = new THREE.PlaneGeometry(1, 1);
    const hourglassIM = new THREE.InstancedMesh(washPlaneGeo, matHourglassWash, sconceSpecs.length);
    hourglassIM.castShadow = false;
    hourglassIM.receiveShadow = false;
    hourglassIM.renderOrder = 3;
    const dummy = new THREE.Object3D();
    sconceSpecs.forEach((s, idx) => {
      dummy.position.set(s.x + s.nx * 0.018, s.y, s.z + s.nz * 0.018);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(s.washW, s.washH, 1);
      dummy.updateMatrix();
      hourglassIM.setMatrixAt(idx, dummy.matrix);
    });
    hourglassIM.instanceMatrix.needsUpdate = true;
    hourglassIM.computeBoundingSphere();
    group.add(hourglassIM);

    // 1 gentle warm non-shadow SE accent PointLight (catches walnut credenza, brass frames, fern!)
    const seWarmLight = new THREE.PointLight(0xffb86c, 0.72, 6.8, 1.6);
    seWarmLight.position.set(-5.6, 1.85, 7.8);
    group.add(seWarmLight);

    // =========================================================================
    // 2. SE CORNER — BESPOKE OILED-WALNUT 4-DOOR CREDENZA + STYLING
    // =========================================================================
    {
      const cx = -6.12;
      const cz = 8.92;
      const cw = 1.86;
      const cd = 0.44;
      const legH = 0.18;
      const bodyH = 0.48;
      const topH = 0.022;

      // 4 recessed slender tapered walnut legs + subtle stretcher rails
      [
        [cx - cw * 0.44, cz - cd * 0.36],
        [cx + cw * 0.44, cz - cd * 0.36],
        [cx - cw * 0.44, cz + cd * 0.36],
        [cx + cw * 0.44, cz + cd * 0.36],
      ].forEach(([lx, lz]) => {
        pushBox(walnutParts, lx, legH * 0.5, lz, 0.042, legH, 0.042);
      });
      pushBox(walnutParts, cx, legH - 0.02, cz, cw * 0.88, 0.036, cd * 0.74);

      // Main credenza carcass + crisp cantilevered top slab (top surface y = 0.682)
      pushBox(walnutParts, cx, legH + bodyH * 0.5, cz + 0.008, cw - 0.02, bodyH, cd - 0.024);
      pushBox(walnutParts, cx, legH + bodyH + topH * 0.5, cz, cw + 0.012, topH, cd + 0.01);

      // 4 flush vertical-grain walnut door fronts facing -Z with crisp 8mm shadow-reveal seams
      const doorW = (cw - 0.06) / 4;
      const doorFrontZ = cz - cd * 0.5 + 0.01;
      for (let d = 0; d < 4; d++) {
        const dx = cx - (cw - 0.04) * 0.5 + doorW * (d + 0.5) + d * 0.008;
        pushBox(walnutParts, dx, legH + bodyH * 0.5, doorFrontZ, doorW - 0.008, bodyH - 0.016, 0.022);
      }
      // Crisp dark reveal gaps between the 4 doors + under top overhang
      for (let s = 1; s < 4; s++) {
        const sx = cx - (cw - 0.04) * 0.5 + doorW * s + (s - 0.5) * 0.008;
        pushBox(shadowParts, sx, legH + bodyH * 0.5, doorFrontZ - 0.004, 0.009, bodyH - 0.012, 0.016);
      }
      pushBox(shadowParts, cx, legH + bodyH - 0.004, doorFrontZ - 0.002, cw - 0.03, 0.008, 0.016);

      addContactShadow(cx, cz, cw + 0.18, cd + 0.16);
      addBoxCollider(cx, cz, cw + 0.04, cd + 0.06);

      const topY = legH + bodyH + topH; // 0.682m

      // Credenza styling: 2 neat linen-bound hardcover book stacks
      // Stack 1 (east/left side in SE view: x = -5.60)
      pushBox(bookParts, -5.60, topY + 0.016, 8.90, 0.30, 0.032, 0.22, 0, 0.04, 0);
      pushBox(bookParts, -5.61, topY + 0.046, 8.89, 0.27, 0.028, 0.20, 0, -0.05, 0);
      // Stack 2 (center-east: x = -6.04)
      pushBox(bookParts, -6.04, topY + 0.015, 8.91, 0.32, 0.030, 0.23, 0, -0.03, 0);
      pushBox(bookParts, -6.03, topY + 0.044, 8.90, 0.29, 0.028, 0.21, 0, 0.06, 0);
      pushBox(bookParts, -6.04, topY + 0.070, 8.91, 0.26, 0.024, 0.19, 0, -0.02, 0);

      // 2 handmade Cotswold stoneware ceramic vessels (LatheGeometry, two-tone speckled glaze + raw clay foot)
      // Vase A: bulbous hand-thrown stoneware jar at (-6.46, topY, 8.89)
      const vaseAPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.056, 0.0),
        new THREE.Vector2(0.078, 0.045),
        new THREE.Vector2(0.088, 0.095),
        new THREE.Vector2(0.076, 0.142),
        new THREE.Vector2(0.048, 0.168),
        new THREE.Vector2(0.053, 0.182),
        new THREE.Vector2(0.042, 0.182),
        new THREE.Vector2(0.038, 0.155),
      ];
      stonewareParts.push({
        geo: new THREE.LatheGeometry(vaseAPts, 18),
        matrix: makeMat4(-6.46, topY, 8.89),
      });

      // Vase B: taller stoneware Cotswold jug/pitcher with sculpted handle at (-6.78, topY, 8.89)
      const vaseBPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.058, 0.0),
        new THREE.Vector2(0.074, 0.055),
        new THREE.Vector2(0.084, 0.125),
        new THREE.Vector2(0.068, 0.195),
        new THREE.Vector2(0.054, 0.238),
        new THREE.Vector2(0.060, 0.264),
        new THREE.Vector2(0.048, 0.266),
        new THREE.Vector2(0.044, 0.225),
      ];
      stonewareParts.push({
        geo: new THREE.LatheGeometry(vaseBPts, 18),
        matrix: makeMat4(-6.78, topY, 8.89),
      });
      // Jug curved ear handle
      const jugHandleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-6.78 - 0.054, topY + 0.238, 8.89),
        new THREE.Vector3(-6.78 - 0.105, topY + 0.215, 8.89),
        new THREE.Vector3(-6.78 - 0.108, topY + 0.152, 8.89),
        new THREE.Vector3(-6.78 - 0.078, topY + 0.122, 8.89),
      ]);
      stonewareParts.push({
        geo: new THREE.TubeGeometry(jugHandleCurve, 10, 0.011, 7, false),
      });
    }

    // =========================================================================
    // 3. ARCHIVAL FRAMED PRINTS + BRUSHED-BRASS PICTURE LIGHTS (SE TWIN + NE SINGLE)
    // =========================================================================
    const downWashSpecs = [];

    function addFramedPrint({ x, y, z, w, h, rotY, nx, nz, url, mode, portrait, caption, lightW }) {
      const frameT = 0.032; // walnut rail face width
      const frameD = 0.036; // walnut frame depth
      const cx = x + nx * (frameD * 0.5);
      const cz = z + nz * (frameD * 0.5);

      // Mitred walnut frame rails (top, bottom, left, right)
      const localToWorld = (lx, ly, lz) => {
        const cY = Math.cos(rotY);
        const sY = Math.sin(rotY);
        return [cx + lx * cY + lz * sY, y + ly, cz - lx * sY + lz * cY];
      };
      const [tx, ty, tz] = localToWorld(0, h * 0.5 - frameT * 0.5, 0);
      const [bx, by, bz] = localToWorld(0, -h * 0.5 + frameT * 0.5, 0);
      const [lx, ly, lz] = localToWorld(-w * 0.5 + frameT * 0.5, 0, 0);
      const [rx, ry, rz] = localToWorld(w * 0.5 - frameT * 0.5, 0, 0);

      pushBox(walnutParts, tx, ty, tz, w, frameT, frameD, 0, rotY, 0);
      pushBox(walnutParts, bx, by, bz, w, frameT, frameD, 0, rotY, 0);
      pushBox(walnutParts, lx, ly, lz, frameT, h - frameT * 2, frameD, 0, rotY, 0);
      pushBox(walnutParts, rx, ry, rz, frameT, h - frameT * 2, frameD, 0, rotY, 0);

      // Art & archival cotton-rag mount plane seated cleanly recessed inside walnut rails
      const artTex = createFramedArtTexture({ url, mode, portrait, caption });
      artTex.anisotropy = Math.min(4, maxAniso);
      const artMat = new THREE.MeshStandardMaterial({
        map: artTex,
        roughness: 0.72,
        metalness: 0.0,
        envMapIntensity: 0.35,
      });
      const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(w - frameT * 1.85, h - frameT * 1.85), artMat);
      artMesh.position.set(x + nx * (frameD * 0.68), y, z + nz * (frameD * 0.68));
      artMesh.rotation.y = rotY;
      artMesh.receiveShadow = true;
      group.add(artMesh);

      // Slim brushed-brass picture light bar cantilevered above the frame
      const [plx, ply, plz] = localToWorld(0, h * 0.5 + 0.085, 0.135);
      // Horizontal brass light bar (rotated so cylinder axis aligns with local X!)
      pushCyl(brassParts, plx, ply, plz, 0.015, 0.015, lightW, 12, 0, rotY, Math.PI / 2);
      // Subtle hood shield atop the bar
      pushBox(brassParts, plx, ply + 0.011, plz, lightW + 0.01, 0.012, 0.026, 0, rotY, 0);
      // Warm HDR LED diffuser strip along underside of brass bar
      pushBox(bulbParts, plx, ply - 0.013, plz, lightW * 0.9, 0.006, 0.01, 0, rotY, 0);
      // Twin slender curved mounting arms + neat brass wall backplate
      [-lightW * 0.24, lightW * 0.24].forEach((ao) => {
        const [ax, ay, az] = localToWorld(ao, h * 0.5 + 0.085, 0.068);
        pushBox(brassParts, ax, ay, az, 0.01, 0.01, 0.135, 0, rotY, 0);
      });
      const [bpx, bpy, bpz] = localToWorld(0, h * 0.5 + 0.085, -frameD * 0.5 + 0.008);
      pushBox(brassParts, bpx, bpy, bpz, lightW * 0.58, 0.036, 0.016, 0, rotY, 0);

      // Soft downward warm glow wash bathing the top of the frame & archival mount
      downWashSpecs.push({
        x: x + nx * (frameD + 0.012),
        y: y + h * 0.2,
        z: z + nz * (frameD + 0.012),
        rx: 0,
        ry: rotY,
        w: w * 1.18,
        h: h * 0.95,
      });
    }

    // SE South wall (interior plaster face z = 9.173, facing -Z => rotY = Math.PI)
    // Print A (East / left in SE view): Wye Valley Wildflower Botanical Plate
    addFramedPrint({
      x: -5.66,
      y: 1.76,
      z: 9.172,
      w: 0.62,
      h: 0.80,
      rotY: Math.PI,
      nx: 0,
      nz: -1,
      url: "./assets/art/wye_botanical_plate.jpg",
      mode: "image",
      portrait: true,
      caption: "WYE VALLEY MEADOW FLORA · PLATE I",
      lightW: 0.36,
    });
    // Print B (West / right in SE view): Archival Bracken-Frond Ink Engraving
    addFramedPrint({
      x: -6.58,
      y: 1.76,
      z: 9.172,
      w: 0.62,
      h: 0.80,
      rotY: Math.PI,
      nx: 0,
      nz: -1,
      mode: "bracken_ink",
      portrait: true,
      caption: "PTERIDIUM AQUILINUM · ST BRIAVELS",
      lightW: 0.36,
    });

    // NE East pier (interior plaster face x = -4.516, facing -X => rotY = -Math.PI / 2)
    addFramedPrint({
      x: -4.517,
      y: 1.74,
      z: 0.96,
      w: 0.98,
      h: 0.76,
      rotY: -Math.PI / 2,
      nx: -1,
      nz: 0,
      url: "./assets/art/st_briavels_ridge_study.jpg",
      mode: "image",
      portrait: false,
      caption: "ST BRIAVELS RIDGE & WYE MIST · OIL STUDY",
      lightW: 0.46,
    });

    // =========================================================================
    // 4. SW CORNER & SOUTH CRITTALL WINDOW — CURTAIN ROD, PLEATED LINEN DRAPERY,
    //    ARCHED BRASS FLOOR READING LAMP, TURNED BOBBIN SIDE TABLE + MUG
    // =========================================================================
    // Continuous blackened-steel curtain rod + finials + 3 wall brackets + subtle curtain rings
    {
      const rodY = 3.16;
      const rodZ = 9.04;
      const rodLen = 4.56; // x: -11.88 .. -7.32 (cleanly flanking x: -11.35..-7.85 Crittall window!)
      pushCyl(ironParts, -9.60, rodY, rodZ, 0.013, 0.013, rodLen, 12, 0, 0, Math.PI / 2);
      // Crisp disc end finials
      [-11.89, -7.31].forEach((fx) => {
        pushCyl(ironParts, fx, rodY, rodZ, 0.026, 0.026, 0.022, 14, 0, 0, Math.PI / 2);
      });
      // 3 wall-mounted blackened-steel rod brackets reaching back to South wall (z = 9.17)
      [-11.78, -9.60, -7.42].forEach((bx) => {
        pushBox(ironParts, bx, rodY, 9.105, 0.02, 0.022, 0.135);
        pushBox(ironParts, bx, rodY, 9.166, 0.036, 0.068, 0.014);
      });
      // Curtain heading rings along West & East panels
      for (let r = 0; r < 6; r++) {
        const rxW = -11.80 + (r / 5) * 0.44;
        const rxE = -7.84 + (r / 5) * 0.44;
        pushCyl(ironParts, rxW, rodY, rodZ, 0.02, 0.02, 0.008, 10, 0, 0, Math.PI / 2);
        pushCyl(ironParts, rxE, rodY, rodZ, 0.02, 0.02, 0.008, 10, 0, 0, Math.PI / 2);
      }

      // 2 Sculpted Pleated Natural Oatmeal-Linen Curtain Panels merged into 1 single draw call!
      const linenTex = createOatmealLinenTexture();
      linenTex.anisotropy = Math.min(4, maxAniso);
      const matLinenDrapery = new THREE.MeshStandardMaterial({
        map: linenTex,
        color: 0xffffff,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.56,
        side: THREE.DoubleSide,
      });
      const curtainWGeo = createPleatedCurtainGeo(0.54, 3.13, 0.11, 5, 0.2);
      const curtainEGeo = createPleatedCurtainGeo(0.54, 3.13, 0.11, 5, Math.PI + 0.2);
      const mergedCurtains = mergeBufferGeos([
        { geo: curtainWGeo, matrix: makeMat4(-11.61, 1.575, 9.04, 0, Math.PI, 0) },
        { geo: curtainEGeo, matrix: makeMat4(-7.59, 1.575, 9.04, 0, Math.PI, 0) },
      ]);
      curtainWGeo.dispose();
      curtainEGeo.dispose();
      const curtainMesh = new THREE.Mesh(mergedCurtains, matLinenDrapery);
      curtainMesh.castShadow = true;
      curtainMesh.receiveShadow = true;
      group.add(curtainMesh);
    }

    // Slim Brushed-Brass Arched Floor Reading Lamp beside leather armchair at (-9.12, 0, 7.72)
    {
      const lx = -9.12;
      const lz = 7.72;
      // Weighted circular brass base
      pushCyl(brassParts, lx, 0.012, lz, 0.135, 0.142, 0.024, 20);
      pushCyl(brassParts, lx, 0.032, lz, 0.022, 0.03, 0.024, 12);

      // Graceful smooth semi-circular arched stem curving from (-9.12, 0.03, 7.72) up to y=1.74 and arching toward armchair
      const dirX = 0.78;
      const dirZ = -0.62;
      const lampPts = [
        new THREE.Vector3(lx, 0.03, lz),
        new THREE.Vector3(lx, 1.32, lz),
      ];
      // Smooth analytical circular arch (radius 0.24m, center at y=1.48) — zero polygonal kinks!
      const archR = 0.24;
      const archSteps = 14;
      for (let k = 0; k <= archSteps; k++) {
        const theta = Math.PI - (k / archSteps) * (Math.PI * 0.88);
        const horiz = (1.0 + Math.cos(theta)) * archR;
        const vert = 1.48 + Math.sin(theta) * archR;
        lampPts.push(new THREE.Vector3(lx + dirX * horiz, vert, lz + dirZ * horiz));
      }
      const lampCurve = new THREE.CatmullRomCurve3(lampPts);
      brassParts.push({ geo: new THREE.TubeGeometry(lampCurve, 40, 0.009, 10, false) });

      // Cylindrical brass reading head angled downward toward armchair
      const endPt = lampPts[lampPts.length - 1];
      const hx = endPt.x + dirX * 0.02;
      const hy = endPt.y - 0.06;
      const hz = endPt.z + dirZ * 0.02;
      const headMat = new THREE.Matrix4();
      const headLook = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(dirX * 0.45, -0.88, dirZ * 0.45).normalize()
      );
      headMat.compose(new THREE.Vector3(hx, hy, hz), headLook, new THREE.Vector3(1, 1, 1));
      brassParts.push({ geo: new THREE.CylinderGeometry(0.028, 0.038, 0.175, 16), matrix: headMat });
      // Warm glowing bulb lens at open tip of reading head
      const bulbMat = new THREE.Matrix4();
      bulbMat.compose(
        new THREE.Vector3(hx + dirX * 0.038, hy - 0.075, hz + dirZ * 0.038),
        headLook,
        new THREE.Vector3(1, 1, 1)
      );
      bulbParts.push({ geo: new THREE.CylinderGeometry(0.033, 0.033, 0.008, 14), matrix: bulbMat });

      // Subtle warm reading glow pool on oak floor beside armchair
      downWashSpecs.push({
        x: lx + dirX * 0.56,
        y: 0.011,
        z: lz + dirZ * 0.56,
        rx: -Math.PI / 2,
        ry: 0,
        w: 1.05,
        h: 1.05,
      });

      addContactShadow(lx, lz, 0.40, 0.40);
      addBoxCollider(lx, lz, 0.32, 0.32);
    }

    // Turned Dark-Walnut Bobbin Side Table + Handmade Stoneware Ceramic Mug at (-9.02, 0, 6.76)
    {
      const tx = -9.02;
      const tz = 6.76;
      const bobbinPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.145, 0.0),
        new THREE.Vector2(0.142, 0.022),
        new THREE.Vector2(0.105, 0.048),
        new THREE.Vector2(0.068, 0.072),
        new THREE.Vector2(0.108, 0.125),
        new THREE.Vector2(0.114, 0.165),
        new THREE.Vector2(0.088, 0.212),
        new THREE.Vector2(0.048, 0.246),
        new THREE.Vector2(0.092, 0.292),
        new THREE.Vector2(0.124, 0.342),
        new THREE.Vector2(0.115, 0.392),
        new THREE.Vector2(0.056, 0.438),
        new THREE.Vector2(0.064, 0.472),
        new THREE.Vector2(0.195, 0.492),
        new THREE.Vector2(0.215, 0.502),
        new THREE.Vector2(0.215, 0.520),
        new THREE.Vector2(0.205, 0.524),
        new THREE.Vector2(0.0, 0.524),
      ];
      walnutParts.push({
        geo: new THREE.LatheGeometry(bobbinPts, 20),
        matrix: makeMat4(tx, 0, tz),
      });

      // Handmade stoneware ceramic mug + curved handle resting on top (y = 0.524)
      const mx = tx + 0.03;
      const mz = tz - 0.02;
      const mugPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.040, 0.0),
        new THREE.Vector2(0.045, 0.025),
        new THREE.Vector2(0.046, 0.086),
        new THREE.Vector2(0.043, 0.095),
        new THREE.Vector2(0.038, 0.095),
        new THREE.Vector2(0.036, 0.022),
        new THREE.Vector2(0.0, 0.022),
      ];
      stonewareParts.push({
        geo: new THREE.LatheGeometry(mugPts, 16),
        matrix: makeMat4(mx, 0.524, mz),
      });
      const mugHandle = new THREE.CatmullRomCurve3([
        new THREE.Vector3(mx + 0.044, 0.524 + 0.074, mz),
        new THREE.Vector3(mx + 0.072, 0.524 + 0.064, mz),
        new THREE.Vector3(mx + 0.072, 0.524 + 0.032, mz),
        new THREE.Vector3(mx + 0.044, 0.524 + 0.022, mz),
      ]);
      stonewareParts.push({ geo: new THREE.TubeGeometry(mugHandle, 8, 0.006, 6, false) });

      addContactShadow(tx, tz, 0.52, 0.52);
      addBoxCollider(tx, tz, 0.44, 0.44);
    }

    // Neat linen-bound field-notebook stacks on the Snug walnut hearth (clear of plaque, vases & candles!)
    {
      const hy = 0.523;
      // South end of hearth (z = 5.85, clear of ceramic vase at z = 5.64 and hearth edge at z = 6.02)
      pushBox(bookParts, -11.62, hy + 0.015, 5.85, 0.24, 0.030, 0.19, 0, 0.08, 0);
      pushBox(bookParts, -11.61, hy + 0.042, 5.84, 0.21, 0.024, 0.165, 0, -0.06, 0);
      // North end of hearth (z = 2.93, clear of brass vase at z = 3.16 and hearth edge at z = 2.78)
      pushBox(bookParts, -11.62, hy + 0.015, 2.93, 0.24, 0.030, 0.19, 0, -0.06, 0);
      pushBox(bookParts, -11.61, hy + 0.042, 2.94, 0.21, 0.024, 0.165, 0, 0.09, 0);
    }

    // =========================================================================
    // 5. SE & SW CORNER RAW TERRACOTTA PLANTERS + LUSH WOODLAND FERNS
    // =========================================================================
    const planterPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.132, 0.0),
      new THREE.Vector2(0.148, 0.045),
      new THREE.Vector2(0.172, 0.18),
      new THREE.Vector2(0.186, 0.30),
      new THREE.Vector2(0.190, 0.345),
      new THREE.Vector2(0.176, 0.355),
      new THREE.Vector2(0.162, 0.345),
      new THREE.Vector2(0.158, 0.305),
    ];
    const basePotGeo = new THREE.LatheGeometry(planterPts, 18);
    const fernBladeInnerGeo = createCurvedFernBladeGeo(0.24, 0.56, 0.18);
    const fernBladeOuterGeo = createCurvedFernBladeGeo(0.29, 0.70, 0.32);

    function addTerracottaWoodlandFern(px, pz, scale, seedAngle, biasDirX, biasDirZ) {
      terracottaParts.push({
        geo: basePotGeo,
        matrix: makeMat4(px, 0, pz, 0, 0, 0, scale, scale, scale),
      });
      pushCyl(soilParts, px, 0.315 * scale, pz, 0.16 * scale, 0.16 * scale, 0.025, 14);

      const crownY = 0.32 * scale;
      // 7 upright inner fronds + 12 arching outer fronds, softly biased inward from corner walls so 0 fronds clip walls!
      const totalFronds = 19;
      for (let i = 0; i < totalFronds; i++) {
        const isInner = i < 7;
        const idx = isInner ? i : i - 7;
        const count = isInner ? 7 : 12;
        const ang = (idx / count) * Math.PI * 2 + seedAngle + (isInner ? 0.25 : 0);
        // Check if frond points toward corner walls (-biasDir); if so, steepen upward pitch so it clears the wall!
        const fx = Math.sin(ang);
        const fz = Math.cos(ang);
        const wallDot = -(fx * biasDirX + fz * biasDirZ); // > 0 when pointing into corner
        const wallLift = Math.max(0, wallDot) * 0.34;
        const pitchX = isInner ? Math.max(0.12, 0.32 - wallLift * 0.5) : Math.max(0.28, 0.78 - wallLift);
        const fScale = scale * (isInner ? 0.82 + (idx % 3) * 0.06 : 0.88 + (idx % 4) * 0.07);

        const m = new THREE.Matrix4();
        const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
        const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchX);
        qYaw.multiply(qPitch);
        m.compose(
          new THREE.Vector3(px + biasDirX * 0.02, crownY, pz + biasDirZ * 0.02),
          qYaw,
          new THREE.Vector3(fScale, fScale, fScale)
        );
        fernParts.push({
          geo: isInner ? fernBladeInnerGeo : fernBladeOuterGeo,
          matrix: m,
        });
      }

      addContactShadow(px, pz, 0.56 * scale, 0.56 * scale);
      addBoxCollider(px, pz, 0.44 * scale, 0.44 * scale);
    }

    // SE corner terracotta planter + woodland fern (bias inward toward -X, -Z)
    addTerracottaWoodlandFern(-4.90, 8.76, 1.16, 0.4, -0.71, -0.71);
    // SW corner terracotta planter + woodland fern (bias inward toward +X, -Z, clear of West curtain!)
    addTerracottaWoodlandFern(-11.66, 8.56, 1.20, 1.15, 0.71, -0.71);

    // =========================================================================
    // 6. FLUSH MERGED MESHES (1 DRAW CALL PER MATERIAL!)
    // =========================================================================
    function addMerged(parts, mat, castShadow = true, receiveShadow = true) {
      if (!parts.length) return null;
      const geo = mergeBufferGeos(parts);
      parts.forEach((p) => {
        if (p.geo && p.geo !== basePotGeo && p.geo !== fernBladeInnerGeo && p.geo !== fernBladeOuterGeo) {
          p.geo.dispose();
        }
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
      return mesh;
    }

    addMerged(walnutParts, matWalnut, true, true);
    addMerged(brassParts, matBrass, true, true);
    addMerged(ironParts, matIron, false, true);
    addMerged(shadowParts, matDarkShadow, false, true);
    addMerged(bulbParts, matWarmBulbHDR, false, false);

    const bookTex = createLinenBookTexture();
    const matLinenBooks = new THREE.MeshStandardMaterial({
      map: bookTex,
      color: 0xf4eee0,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.42,
    });
    addMerged(bookParts, matLinenBooks, true, true);

    const stonewareTex = createStonewareTexture();
    const matStoneware = new THREE.MeshStandardMaterial({
      map: stonewareTex,
      color: 0xffffff,
      roughness: 0.64,
      metalness: 0.02,
      envMapIntensity: 0.72,
    });
    addMerged(stonewareParts, matStoneware, true, true);

    const terracottaTex = createRawTerracottaTexture();
    const matRawTerracotta = new THREE.MeshStandardMaterial({
      map: terracottaTex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.46,
    });
    addMerged(terracottaParts, matRawTerracotta, true, true);

    const matPottingSoil = new THREE.MeshStandardMaterial({
      color: 0x2b2118,
      roughness: 0.98,
      metalness: 0.0,
    });
    addMerged(soilParts, matPottingSoil, false, true);

    const fernTex = createWoodlandFernTexture();
    fernTex.anisotropy = Math.min(4, maxAniso);
    const matWoodlandFern = new THREE.MeshStandardMaterial({
      map: fernTex,
      alphaTest: 0.36,
      roughness: 0.74,
      metalness: 0.0,
      envMapIntensity: 0.48,
      side: THREE.DoubleSide,
    });
    addMerged(fernParts, matWoodlandFern, true, true);

    basePotGeo.dispose();
    fernBladeInnerGeo.dispose();
    fernBladeOuterGeo.dispose();

    // 1 InstancedMesh draw call for all 3 picture-light downward glows + floor-lamp warm floor pool
    if (downWashSpecs.length) {
      const downWashTex = createDownwardWashTexture();
      const matDownWash = new THREE.MeshBasicMaterial({
        map: downWashTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const downIM = new THREE.InstancedMesh(washPlaneGeo, matDownWash, downWashSpecs.length);
      downIM.castShadow = false;
      downIM.receiveShadow = false;
      downIM.renderOrder = 3;
      downWashSpecs.forEach((dw, idx) => {
        dummy.position.set(dw.x, dw.y, dw.z);
        dummy.rotation.set(dw.rx, dw.ry, 0);
        dummy.scale.set(dw.w, dw.h, 1);
        dummy.updateMatrix();
        downIM.setMatrixAt(idx, dummy.matrix);
      });
      downIM.instanceMatrix.needsUpdate = true;
      downIM.computeBoundingSphere();
      group.add(downIM);
    }

    return {
      group,
      seWarmLight,
    };
  }

  window.CrozierSnugMakeover = { attach };
})();
