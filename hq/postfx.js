// Crozier · Cotswold Barn HQ — Lightweight Selective Filmic Bloom & Quality Post-FX
// Zero external dependencies; Three.js r160 WebGL2 native HalfFloat + hardware-linear 9-tap Gaussian bloom.
(function () {
  const QUALITY_MODES = ["performance", "balanced", "studio"];
  const STORAGE_KEY = "crozier_hq_graphics_quality";

  const FULLSCREEN_VERT = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  // 4-tap box downsample + soft-knee HDR bright-pass (anti-flicker on thin brass/lamp glints)
  const BRIGHT_FRAG = `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uThreshold;
    uniform float uKnee;
    varying vec2 vUv;

    vec3 sampleSoft(vec2 uv) {
      vec3 c = texture2D(tDiffuse, uv).rgb;
      // Clamp extreme HDR fireflies so highlights never explode
      return min(max(c, vec3(0.0)), vec3(6.5));
    }

    void main() {
      vec2 o = uTexelSize * 0.5;
      vec3 c = (
        sampleSoft(vUv + vec2(-o.x, -o.y)) +
        sampleSoft(vUv + vec2( o.x, -o.y)) +
        sampleSoft(vUv + vec2(-o.x,  o.y)) +
        sampleSoft(vUv + vec2( o.x,  o.y))
      ) * 0.25;

      float lum = max(c.r, max(c.g, c.b));
      float rq = clamp(lum - uThreshold + uKnee, 0.0, 2.0 * uKnee);
      rq = (rq * rq) / max(4.0 * uKnee, 1e-4);
      float contrib = max(rq, lum - uThreshold) / max(lum, 1e-4);
      gl_FragColor = vec4(c * contrib, 1.0);
    }
  `;

  // Separable 5-tap hardware-bilinear Gaussian (= true 9-tap Gaussian kernel)
  const BLUR_FRAG = `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 uDirection;
    varying vec2 vUv;

    void main() {
      vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.22702703;
      vec2 off1 = uDirection * 1.38461538;
      vec2 off2 = uDirection * 3.23076923;
      sum += texture2D(tDiffuse, vUv + off1).rgb * 0.31621622;
      sum += texture2D(tDiffuse, vUv - off1).rgb * 0.31621622;
      sum += texture2D(tDiffuse, vUv + off2).rgb * 0.07027027;
      sum += texture2D(tDiffuse, vUv - off2).rgb * 0.07027027;
      gl_FragColor = vec4(sum, 1.0);
    }
  `;

  // Final single-pass composite: selective bloom + ACES Filmic + subtle Cotswold grade + delicate vignette + sRGB
  const COMPOSITE_FRAG = `
    precision highp float;
    uniform sampler2D tScene;
    uniform sampler2D tBloom;
    uniform float uBloomStrength;
    uniform float uExposure;
    uniform float uVignette;
    varying vec2 vUv;

    vec3 RRTAndODTFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }

    vec3 ACESFilmic(vec3 color) {
      const mat3 ACESInputMat = mat3(
        vec3(0.59719, 0.07600, 0.02840),
        vec3(0.35458, 0.90834, 0.13383),
        vec3(0.04823, 0.01566, 0.83777)
      );
      const mat3 ACESOutputMat = mat3(
        vec3( 1.60475, -0.10208, -0.00327),
        vec3(-0.53108,  1.10813, -0.07276),
        vec3(-0.07367, -0.00605,  1.07602)
      );
      color *= uExposure / 0.6;
      color = ACESInputMat * color;
      color = RRTAndODTFit(color);
      color = ACESOutputMat * color;
      return clamp(color, 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 c) {
      vec3 lo = c * 12.92;
      vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      return mix(lo, hi, step(vec3(0.0031308), c));
    }

    void main() {
      vec3 hdr = texture2D(tScene, vUv).rgb;
      vec3 bloom = texture2D(tBloom, vUv).rgb;

      // Subtle warm-tinted selective HDR bloom
      vec3 col = hdr + bloom * uBloomStrength;

      // ACES Filmic tone mapping matched to Three.js r160 exposure
      col = ACESFilmic(col);

      // Grounded museum-grade architectural split-tone: cool-neutral shadow nuance, warm golden highlights
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowW = pow(1.0 - luma, 2.3);
      float highW = pow(luma, 1.9);
      col *= mix(vec3(1.0), vec3(0.985, 0.992, 1.016), shadowW * 0.55);
      col *= mix(vec3(1.0), vec3(1.022, 1.006, 0.980), highW * 0.48);

      // Subtle architectural micro-contrast S-curve (keeps shadows deep & plaques razor-sharp)
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.11);

      // Delicate optical edge vignette
      vec2 d = (vUv - 0.5) * vec2(1.18, 1.0);
      float vig = 1.0 - clamp(dot(d, d) * uVignette * 2.2, 0.0, 0.36);
      col *= vig;

      gl_FragColor = vec4(linearToSRGB(clamp(col, 0.0, 1.0)), 1.0);
    }
  `;

  function makeFullscreenTriangleGeo() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)
    );
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    return geo;
  }

  function readSavedQuality() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && QUALITY_MODES.includes(saved)) return saved;
    } catch (_) {}
    return "studio";
  }

  function saveQuality(mode) {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch (_) {}
  }

  function createCrozierPostFX(renderer) {
    const gl = renderer.getContext();
    const isWebGL2 = Boolean(renderer.capabilities && renderer.capabilities.isWebGL2);
    const hasHalfFloat =
      isWebGL2 ||
      Boolean(
        gl &&
          (gl.getExtension("OES_texture_half_float") ||
            gl.getExtension("EXT_color_buffer_half_float"))
      );
    const rtType = hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const msaaSamples = isWebGL2 ? Math.min(4, renderer.capabilities.maxSamples || 4) : 0;

    const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fsGeo = makeFullscreenTriangleGeo();

    const brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uThreshold: { value: 1.08 },
        uKnee: { value: 0.36 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    const blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: new THREE.Vector2(1 / 320, 0) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    const compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uBloomStrength: { value: 0.17 },
        uExposure: { value: renderer.toneMappingExposure || 1.04 },
        uVignette: { value: 0.16 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    const fsMesh = new THREE.Mesh(fsGeo, compositeMat);
    fsMesh.frustumCulled = false;
    const fsScene = new THREE.Scene();
    fsScene.add(fsMesh);

    let sceneRT = null;
    let halfRT = null;
    let quarterRTA = null;
    let quarterRTB = null;
    let curW = 0;
    let curH = 0;
    let quality = readSavedQuality();
    let rtFailed = false;

    function disposeTargets() {
      if (sceneRT) { sceneRT.dispose(); sceneRT = null; }
      if (halfRT) { halfRT.dispose(); halfRT = null; }
      if (quarterRTA) { quarterRTA.dispose(); quarterRTA = null; }
      if (quarterRTB) { quarterRTB.dispose(); quarterRTB = null; }
      curW = 0;
      curH = 0;
    }

    function ensureTargets(w, h) {
      if (rtFailed) return false;
      const bw = Math.max(2, Math.floor(w));
      const bh = Math.max(2, Math.floor(h));
      if (sceneRT && curW === bw && curH === bh) return true;
      disposeTargets();
      try {
        const linearOpts = {
          type: rtType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          generateMipmaps: false,
          depthBuffer: false,
          stencilBuffer: false,
        };
        sceneRT = new THREE.WebGLRenderTarget(bw, bh, {
          type: rtType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          generateMipmaps: false,
          depthBuffer: true,
          stencilBuffer: false,
          samples: msaaSamples,
        });
        const hw = Math.max(2, Math.floor(bw / 2));
        const hh = Math.max(2, Math.floor(bh / 2));
        const qw = Math.max(2, Math.floor(bw / 4));
        const qh = Math.max(2, Math.floor(bh / 4));
        halfRT = new THREE.WebGLRenderTarget(hw, hh, linearOpts);
        quarterRTA = new THREE.WebGLRenderTarget(qw, qh, linearOpts);
        quarterRTB = new THREE.WebGLRenderTarget(qw, qh, linearOpts);
        curW = bw;
        curH = bh;
        brightMat.uniforms.uTexelSize.value.set(1 / bw, 1 / bh);
        return true;
      } catch (err) {
        console.warn("[CrozierPostFX] Offscreen HDR target unavailable, falling back to direct render:", err);
        rtFailed = true;
        disposeTargets();
        return false;
      }
    }

    const _sizeVec = new THREE.Vector2();
    const lastStats = { calls: 0, tris: 0, sceneCalls: 0, sceneTris: 0 };

    function render(scene, camera) {
      if (quality !== "studio" || rtFailed) {
        renderer.render(scene, camera);
        lastStats.sceneCalls = renderer.info.render.calls;
        lastStats.sceneTris = renderer.info.render.triangles;
        lastStats.calls = lastStats.sceneCalls;
        lastStats.tris = lastStats.sceneTris;
        return;
      }
      renderer.getDrawingBufferSize(_sizeVec);
      if (!ensureTargets(_sizeVec.x, _sizeVec.y)) {
        renderer.render(scene, camera);
        return;
      }

      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;

      // 1. Render full 3D scene into MSAA HalfFloat target
      renderer.setRenderTarget(sceneRT);
      renderer.autoClear = true;
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
      lastStats.sceneCalls = renderer.info.render.calls;
      lastStats.sceneTris = renderer.info.render.triangles;
      lastStats.calls = lastStats.sceneCalls + 4;
      lastStats.tris = lastStats.sceneTris + 4;

      // 2. Half-res 4-tap downsample + soft-knee bright-pass
      renderer.autoClear = false;
      brightMat.uniforms.tDiffuse.value = sceneRT.texture;
      fsMesh.material = brightMat;
      renderer.setRenderTarget(halfRT);
      renderer.render(fsScene, fsCam);

      // 3. Quarter-res separable Gaussian blur (H then V)
      const qw = quarterRTA.width;
      const qh = quarterRTA.height;
      blurMat.uniforms.tDiffuse.value = halfRT.texture;
      blurMat.uniforms.uDirection.value.set(1.35 / qw, 0);
      fsMesh.material = blurMat;
      renderer.setRenderTarget(quarterRTA);
      renderer.render(fsScene, fsCam);

      blurMat.uniforms.tDiffuse.value = quarterRTA.texture;
      blurMat.uniforms.uDirection.value.set(0, 1.35 / qh);
      renderer.setRenderTarget(quarterRTB);
      renderer.render(fsScene, fsCam);

      // 4. Final fullscreen ACES Filmic + selective bloom + architectural colour grade composite
      compositeMat.uniforms.tScene.value = sceneRT.texture;
      compositeMat.uniforms.tBloom.value = quarterRTB.texture;
      compositeMat.uniforms.uExposure.value = renderer.toneMappingExposure || 1.06;
      fsMesh.material = compositeMat;
      renderer.setRenderTarget(prevTarget);
      renderer.render(fsScene, fsCam);

      renderer.autoClear = prevAutoClear;
    }

    function setQuality(mode) {
      const normalized = String(mode || "").toLowerCase();
      if (!QUALITY_MODES.includes(normalized)) return quality;
      quality = normalized;
      saveQuality(quality);
      if (quality !== "studio") {
        // Free offscreen VRAM when user chooses Balanced or Performance
        disposeTargets();
      }
      return quality;
    }

    function setSize(w, h) {
      if (quality === "studio" && !rtFailed) {
        const dpr = renderer.getPixelRatio();
        ensureTargets(Math.round(w * dpr), Math.round(h * dpr));
      }
    }

    return {
      MODES: QUALITY_MODES,
      render,
      setQuality,
      getQuality: () => quality,
      setSize,
      lastStats,
      dispose: () => {
        disposeTargets();
        fsGeo.dispose();
        brightMat.dispose();
        blurMat.dispose();
        compositeMat.dispose();
      },
      uniforms: {
        bright: brightMat.uniforms,
        composite: compositeMat.uniforms,
      },
    };
  }

  window.CrozierPostFX = {
    create: createCrozierPostFX,
    MODES: QUALITY_MODES,
    readSavedQuality,
  };
})();
