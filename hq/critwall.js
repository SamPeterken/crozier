/* Crozier · Cotswold Barn HQ
   Crit Wall / Photographer's Light Table & A/B Swipe Compare
   Renders inside #lightbox so Split-View with live agy PTY works seamlessly. */

(function () {
  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function createCritWallController() {
    let active = false;
    let hostMedia = null;
    let hostBar = null;
    let hostCaption = null;
    let callbacks = {};

    const state = {
      items: [], // [{ url, title, absPath, caption, isPinned }]
      mode: "single", // "single" | "ab"
      selectedIdx: 0,
      indexA: 0,
      indexB: 1,
      wipePct: 50,
      zoomed: false,
      dragging: false,
    };

    function dedupeItems(pins, allImages) {
      const seen = new Set();
      const out = [];
      const add = (it, isPinned) => {
        if (!it || !it.url) return;
        const key = it.url;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
          url: it.url,
          title: it.title || it.filename || it.url.split("/").pop() || "Image",
          absPath: it.absPath || "",
          caption: it.caption || it.date || "",
          isPinned: Boolean(isPinned),
        });
      };
      (Array.isArray(pins) ? pins : []).forEach((p) => add(p, true));
      (Array.isArray(allImages) ? allImages : []).forEach((img) => add(img, false));
      return out;
    }

    function getCurrentItem() {
      return state.items[state.selectedIdx] || state.items[0] || null;
    }

    function getItemA() {
      return state.items[state.indexA] || state.items[0] || null;
    }

    function getItemB() {
      return state.items[state.indexB] || state.items[Math.min(1, state.items.length - 1)] || state.items[0] || null;
    }

    function updateWipeDom() {
      if (!hostMedia) return;
      const pct = Math.max(2, Math.min(98, state.wipePct));
      state.wipePct = pct;
      const layerA = hostMedia.querySelector(".cw-ab-layer-a");
      const layerB = hostMedia.querySelector(".cw-ab-layer-b");
      const divider = hostMedia.querySelector(".cw-ab-divider");
      const range = hostMedia.querySelector(".cw-ab-range");
      if (layerA) layerA.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
      if (layerB) layerB.style.clipPath = `inset(0 0 0 ${pct}%)`;
      if (divider) divider.style.left = `${pct}%`;
      if (range && Number(range.value) !== Math.round(pct)) range.value = String(Math.round(pct));
    }

    function render() {
      if (!active || !hostMedia || !hostBar) return;
      const cur = getCurrentItem();
      const itemA = getItemA();
      const itemB = getItemB();
      const isAb = state.mode === "ab" && state.items.length >= 2;
      const isSide = state.mode === "side" && state.items.length >= 2;
      const isCompare = isAb || isSide;
      const isSplit = typeof callbacks.isSplit === "function" ? callbacks.isSplit() : false;

      hostBar.innerHTML = `
        <div class="reader-bar-title-wrap">
          <div class="reader-bar-kicker">Crit Wall · Light Table · ${state.items.length} plate${state.items.length === 1 ? "" : "s"}</div>
          <div class="reader-bar-title">${esc(isCompare ? `${itemA.title}  vs  ${itemB.title}` : (cur ? cur.title : "Crit Wall"))}</div>
        </div>
        <div class="reader-bar-actions">
          <button type="button" class="pill-action${!isCompare ? " is-primary" : ""}" id="cw-mode-single"><span class="gp-badge gp-a">A</span> Single</button>
          <button type="button" class="pill-action${isSide ? " is-primary" : ""}" id="cw-mode-side"${state.items.length < 2 ? " disabled" : ""}>Side-by-Side</button>
          <button type="button" class="pill-action${isAb ? " is-primary" : ""}" id="cw-mode-ab"${state.items.length < 2 ? " disabled" : ""}>A/B Swipe</button>
          ${!isCompare ? `<button type="button" class="pill-action${state.zoomed ? " is-primary" : ""}" id="cw-zoom-btn"><span class="gp-badge gp-x">X</span> ${state.zoomed ? "1× Fit" : "2× Zoom"}</button>` : ""}
          <button type="button" class="pill-action${isSplit ? " is-primary" : ""}" id="cw-split-btn"><span class="gp-badge gp-y">Y</span> Split</button>
          ${
            isCompare
              ? `<button type="button" class="pill-action" id="cw-pick-a"><span class="gp-badge gp-sys">⧉</span> Pick A</button>
                 <button type="button" class="pill-action" id="cw-pick-b">Pick B</button>`
              : `<button type="button" class="pill-action" id="cw-discuss-btn"><span class="gp-badge gp-sys">⧉</span> Ask agy</button>`
          }
          <button type="button" class="pill-action is-primary" id="cw-close-btn"><span class="gp-badge gp-b">B</span> Close</button>
        </div>
      `;
      hostBar.hidden = false;

      let stageHtml = "";
      if (!state.items.length) {
        stageHtml = `<div class="cw-empty">No comparison sheets or pinned images found yet.<br/>Use <code>hq-show pin imgA.jpg imgB.jpg</code> or drop images into <code>~/Crozier/</code>.</div>`;
      } else if (isAb) {
        stageHtml = `
          <div class="cw-ab-stage" id="cw-ab-stage">
            <div class="cw-ab-layer-b" style="clip-path: inset(0 0 0 ${state.wipePct}%);">
              <img class="cw-ab-img cw-ab-img-b" src="${esc(itemB.url)}" alt="${esc(itemB.title)}" draggable="false" />
            </div>
            <div class="cw-ab-layer-a" style="clip-path: inset(0 ${100 - state.wipePct}% 0 0);">
              <img class="cw-ab-img cw-ab-img-a" src="${esc(itemA.url)}" alt="${esc(itemA.title)}" draggable="false" />
            </div>
            <div class="cw-ab-divider" style="left: ${state.wipePct}%;">
              <div class="cw-ab-handle" aria-hidden="true">◀ ▶</div>
            </div>
            <span class="cw-ab-tag cw-ab-tag-a">A · ${esc(itemA.title)}</span>
            <span class="cw-ab-tag cw-ab-tag-b">B · ${esc(itemB.title)}</span>
            <input type="range" class="cw-ab-range" min="2" max="98" value="${Math.round(state.wipePct)}" aria-label="A/B comparison divider" />
          </div>
        `;
      } else if (isSide) {
        stageHtml = `
          <div class="cw-side-stage" id="cw-side-stage">
            <figure class="cw-side-pane">
              <span class="cw-ab-tag cw-ab-tag-a">A · ${esc(itemA.title)}</span>
              <img src="${esc(itemA.url)}" alt="${esc(itemA.title)}" draggable="false" />
            </figure>
            <figure class="cw-side-pane">
              <span class="cw-ab-tag cw-ab-tag-b">B · ${esc(itemB.title)}</span>
              <img src="${esc(itemB.url)}" alt="${esc(itemB.title)}" draggable="false" />
            </figure>
          </div>
        `;
      } else {
        stageHtml = `
          <div class="cw-loupe-stage${state.zoomed ? " is-zoomed" : ""}" id="cw-loupe-stage" title="Click image to toggle 2x loupe zoom">
            <img class="cw-loupe-img" src="${esc(cur.url)}" alt="${esc(cur.title)}" draggable="false" />
          </div>
        `;
      }

      const stripHtml = state.items.length
        ? `<div class="cw-strip" role="listbox" aria-label="Crit Wall filmstrip">
            ${state.items
              .map((it, idx) => {
                const isSel = !isCompare && idx === state.selectedIdx;
                const isA = isCompare && idx === state.indexA;
                const isB = isCompare && idx === state.indexB;
                return `
                  <div class="cw-thumb${isSel ? " is-selected" : ""}${isA ? " is-a" : ""}${isB ? " is-b" : ""}" data-cw-idx="${idx}" title="${esc(it.title)}">
                    <img src="${esc(it.url)}" alt="${esc(it.title)}" loading="lazy" />
                    ${it.isPinned ? `<span class="cw-pin-dot" title="Pinned"></span>` : ""}
                    ${isA ? `<span class="cw-badge cw-badge-a">A</span>` : ""}
                    ${isB ? `<span class="cw-badge cw-badge-b">B</span>` : ""}
                    ${
                      isCompare
                        ? `<div class="cw-ab-mini-btns">
                             <button type="button" data-set-a="${idx}" title="Set as Image A">A</button>
                             <button type="button" data-set-b="${idx}" title="Set as Image B">B</button>
                           </div>`
                        : ""
                    }
                    <span class="cw-thumb-label">${esc(it.title)}</span>
                  </div>
                `;
              })
              .join("")}
          </div>`
        : "";

      hostMedia.innerHTML = `<div class="cw-shell">${stageHtml}${stripHtml}</div>`;

      if (hostCaption) {
        if (isCompare && itemA && itemB) {
          hostCaption.innerHTML = `
            <div class="cw-caption-line">
              <span><strong>A:</strong> ${esc(itemA.absPath || itemA.title)}</span>
              <span><strong>B:</strong> ${esc(itemB.absPath || itemB.title)}</span>
              <span class="cw-caption-hint">Xbox: A Mode · LB/RB Plates · ⧉ Pick A · ☰ Menu for Plate B · Y Split</span>
            </div>
          `;
        } else if (cur) {
          hostCaption.innerHTML = `
            <div class="cw-caption-line">
              <span>${esc(cur.absPath || cur.title)}</span>
              ${cur.caption ? `<span>· ${esc(cur.caption)}</span>` : ""}
              <span class="cw-caption-hint">Xbox: LB/RB or ◀▶ Plates · X Zoom · A Compare · ⧉ Ask agy · Y Split</span>
            </div>
          `;
        } else {
          hostCaption.innerHTML = "";
        }
      }

      // Wire bar controls
      const btnSingle = hostBar.querySelector("#cw-mode-single");
      const btnSide = hostBar.querySelector("#cw-mode-side");
      const btnAb = hostBar.querySelector("#cw-mode-ab");
      const btnZoom = hostBar.querySelector("#cw-zoom-btn");
      const btnSplit = hostBar.querySelector("#cw-split-btn");
      const btnClose = hostBar.querySelector("#cw-close-btn");
      const btnDiscuss = hostBar.querySelector("#cw-discuss-btn");
      const btnPickA = hostBar.querySelector("#cw-pick-a");
      const btnPickB = hostBar.querySelector("#cw-pick-b");

      if (btnSingle) btnSingle.addEventListener("click", () => {
        if (state.mode !== "single") state.selectedIdx = state.indexA;
        state.mode = "single";
        state.zoomed = false;
        render();
      });
      if (btnSide) btnSide.addEventListener("click", () => {
        if (state.items.length < 2) return;
        if (state.mode === "single") state.indexA = state.selectedIdx;
        state.mode = "side";
        if (state.indexA === state.indexB) state.indexB = (state.indexA + 1) % state.items.length;
        render();
      });
      if (btnAb) btnAb.addEventListener("click", () => {
        if (state.items.length < 2) return;
        if (state.mode === "single") state.indexA = state.selectedIdx;
        state.mode = "ab";
        if (state.indexA === state.indexB) state.indexB = (state.indexA + 1) % state.items.length;
        render();
      });
      if (btnZoom) btnZoom.addEventListener("click", () => {
        state.zoomed = !state.zoomed;
        render();
      });
      if (btnSplit) btnSplit.addEventListener("click", () => {
        if (typeof callbacks.onToggleSplit === "function") callbacks.onToggleSplit();
        render();
      });
      if (btnClose) btnClose.addEventListener("click", () => {
        if (typeof callbacks.onClose === "function") callbacks.onClose();
      });
      if (btnDiscuss && cur) btnDiscuss.addEventListener("click", () => {
        const ref = cur.absPath || cur.title;
        if (typeof callbacks.onDiscuss === "function") {
          callbacks.onDiscuss(`Let's review this image from the Crit Wall: ${ref} — `);
        }
      });
      if (btnPickA && itemA && itemB) btnPickA.addEventListener("click", () => {
        const msg = `Crit Wall A/B decision: I prefer Option A (${itemA.absPath || itemA.title}) over Option B (${itemB.absPath || itemB.title}). `;
        if (typeof callbacks.onPickWinner === "function") callbacks.onPickWinner(msg, itemA);
      });
      if (btnPickB && itemA && itemB) btnPickB.addEventListener("click", () => {
        const msg = `Crit Wall A/B decision: I prefer Option B (${itemB.absPath || itemB.title}) over Option A (${itemA.absPath || itemA.title}). `;
        if (typeof callbacks.onPickWinner === "function") callbacks.onPickWinner(msg, itemB);
      });

      // Wire Loupe zoom + hover pan
      const loupe = hostMedia.querySelector("#cw-loupe-stage");
      if (loupe) {
        const img = loupe.querySelector(".cw-loupe-img");
        loupe.addEventListener("click", () => {
          state.zoomed = !state.zoomed;
          loupe.classList.toggle("is-zoomed", state.zoomed);
          if (!state.zoomed && img) img.style.transformOrigin = "50% 50%";
        });
        loupe.addEventListener("mousemove", (ev) => {
          if (!state.zoomed || !img) return;
          const r = loupe.getBoundingClientRect();
          const x = Math.max(0, Math.min(100, ((ev.clientX - r.left) / r.width) * 100));
          const y = Math.max(0, Math.min(100, ((ev.clientY - r.top) / r.height) * 100));
          img.style.transformOrigin = `${x}% ${y}%`;
        });
      }

      // Wire A/B wipe drag + slider
      const abStage = hostMedia.querySelector("#cw-ab-stage");
      const abRange = hostMedia.querySelector(".cw-ab-range");
      if (abRange) {
        abRange.addEventListener("input", () => {
          state.wipePct = Number(abRange.value);
          updateWipeDom();
        });
      }
      if (abStage) {
        const setFromClientX = (clientX) => {
          const r = abStage.getBoundingClientRect();
          if (r.width <= 0) return;
          state.wipePct = ((clientX - r.left) / r.width) * 100;
          updateWipeDom();
        };
        abStage.addEventListener("pointerdown", (ev) => {
          if (ev.target && ev.target.classList && ev.target.classList.contains("cw-ab-range")) return;
          state.dragging = true;
          abStage.setPointerCapture && abStage.setPointerCapture(ev.pointerId);
          setFromClientX(ev.clientX);
        });
        abStage.addEventListener("pointermove", (ev) => {
          if (!state.dragging) return;
          setFromClientX(ev.clientX);
        });
        const stopDrag = () => { state.dragging = false; };
        abStage.addEventListener("pointerup", stopDrag);
        abStage.addEventListener("pointercancel", stopDrag);
      }

      // Wire filmstrip thumbnails
      hostMedia.querySelectorAll(".cw-thumb[data-cw-idx]").forEach((el) => {
        const idx = Number(el.getAttribute("data-cw-idx"));
        el.addEventListener("click", (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest(".cw-ab-mini-btns")) return;
          if (state.mode === "ab" || state.mode === "side") {
            if (ev.shiftKey) state.indexB = idx;
            else state.indexA = idx;
          } else {
            state.selectedIdx = idx;
            state.zoomed = false;
          }
          render();
        });
      });

      hostMedia.querySelectorAll("[data-set-a]").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          state.indexA = Number(btn.getAttribute("data-set-a"));
          render();
        });
      });
      hostMedia.querySelectorAll("[data-set-b]").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          state.indexB = Number(btn.getAttribute("data-set-b"));
          render();
        });
      });

      const activeThumb = hostMedia.querySelector(".cw-thumb.is-selected, .cw-thumb.is-a");
      if (activeThumb && typeof activeThumb.scrollIntoView === "function") {
        activeThumb.scrollIntoView({ inline: "nearest", block: "nearest" });
      }
    }

    return {
      isActive: () => active,
      getMode: () => state.mode,
      open(mediaEl, barEl, captionEl, opts = {}) {
        hostMedia = mediaEl;
        hostBar = barEl;
        hostCaption = captionEl;
        callbacks = opts || {};
        state.items = dedupeItems(opts.pins, opts.allImages);
        state.zoomed = false;
        state.wipePct = 50;

        if (opts.initialUrl) {
          const found = state.items.findIndex((i) => i.url === opts.initialUrl);
          if (found >= 0) {
            state.selectedIdx = found;
            state.indexA = found;
            state.indexB = (found + 1) % Math.max(1, state.items.length);
          } else {
            state.items.unshift({
              url: opts.initialUrl,
              title: opts.initialTitle || opts.initialUrl.split("/").pop() || "Image",
              absPath: opts.initialAbsPath || "",
              caption: opts.initialCaption || "",
              isPinned: true,
            });
            state.selectedIdx = 0;
            state.indexA = 0;
            state.indexB = state.items.length > 1 ? 1 : 0;
          }
        } else {
          state.selectedIdx = 0;
          state.indexA = 0;
          state.indexB = state.items.length > 1 ? 1 : 0;
        }

        state.mode =
          opts.mode === "ab" && state.items.length >= 2
            ? "ab"
            : opts.mode === "side" && state.items.length >= 2
            ? "side"
            : "single";
        active = true;
        render();
      },
      close() {
        active = false;
        state.dragging = false;
      },
      refreshToolbar() {
        if (active) render();
      },
      step(delta, slot = "") {
        if (!active || !state.items.length) return;
        if (state.mode === "ab" || state.mode === "side") {
          if (slot === "a") {
            state.indexA = (state.indexA + delta + state.items.length) % state.items.length;
          } else {
            state.indexB = (state.indexB + delta + state.items.length) % state.items.length;
          }
        } else {
          state.selectedIdx = (state.selectedIdx + delta + state.items.length) % state.items.length;
          state.zoomed = false;
        }
        render();
      },
      toggleZoom() {
        if (!active || state.mode !== "single") return;
        state.zoomed = !state.zoomed;
        render();
      },
      pickWinner(which = "a") {
        if (!active) return;
        const itemA = state.items[state.indexA] || state.items[0];
        const itemB = state.items[state.indexB] || state.items[1] || itemA;
        if ((state.mode !== "ab" && state.mode !== "side") || !itemA || !itemB) {
          this.discussCurrent();
          return;
        }
        const pick = which === "b" ? itemB : itemA;
        const other = which === "b" ? itemA : itemB;
        const lbl = which === "b" ? "B" : "A";
        const otherLbl = which === "b" ? "A" : "B";
        if (typeof callbacks.onPickWinner === "function") {
          callbacks.onPickWinner(
            `Crit Wall A/B decision — I prefer ${lbl} (${pick.absPath || pick.title}) over ${otherLbl} (${other.absPath || other.title}): `
          );
        }
      },
      nudgeWipe(deltaPct) {
        if (!active || state.mode !== "ab") return;
        state.wipePct = Math.max(2, Math.min(98, state.wipePct + deltaPct));
        updateWipeDom();
      },
      toggleMode() {
        if (!active || state.items.length < 2) return;
        if (state.mode === "single") {
          state.indexA = state.selectedIdx;
          if (state.indexB === state.indexA) state.indexB = (state.indexA + 1) % state.items.length;
          state.mode = "side";
        } else if (state.mode === "side") {
          state.mode = "ab";
        } else {
          state.selectedIdx = state.indexA;
          state.mode = "single";
        }
        render();
      },
      discussCurrent() {
        if (!active) return;
        const cur = getCurrentItem();
        if (!cur) return;
        if (typeof callbacks.onDiscuss === "function") {
          callbacks.onDiscuss(`Let's review this image from the Crit Wall: ${cur.absPath || cur.title} — `);
        }
      },
    };
  }

  window.CrozierCritWall = createCritWallController();
})();
