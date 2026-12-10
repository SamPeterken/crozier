/* Crozier · Cotswold Barn HQ
   Pure Live `agy` PTY Passthrough Overlay (xterm.js over Frosted Cyanotype Glass)
   Zero chat abstraction: real slash commands, message queuing while thinking,
   diffs, tool approvals, Ctrl+C, and multi-thread tab / Team Lead NPC switching. */

(function () {
  function truncate(str, maxLen) {
    const s = String(str || "").trim();
    if (!s) return "";
    return s.length > maxLen ? s.slice(0, maxLen - 1) + "…" : s;
  }

  function createChatController(options = {}) {
    const getSpatialContext =
      typeof options.getSpatialContext === "function"
        ? options.getSpatialContext
        : () => ({ near: "Botanical Gallery", lookingAt: "" });
    const onOpenChange = typeof options.onOpenChange === "function" ? options.onOpenChange : () => {};
    const onActiveThreadChange =
      typeof options.onActiveThreadChange === "function" ? options.onActiveThreadChange : () => {};
    const onClosedThreadsChange =
      typeof options.onClosedThreadsChange === "function" ? options.onClosedThreadsChange : () => {};
    const onFileLink = typeof options.onFileLink === "function" ? options.onFileLink : null;

    const elOverlay = document.getElementById("chat-overlay");
    const elToggleBtn = document.getElementById("chat-toggle-btn");
    const elThreads = document.getElementById("chat-threads");
    const elNewBtn = document.getElementById("chat-new-btn");
    const elCloseBtn = document.getElementById("chat-close-btn");
    const elActiveDot = document.getElementById("chat-active-dot");
    const elActiveTitle = document.getElementById("chat-active-title");
    const elActiveSub = document.getElementById("chat-active-sub");
    const elTermHost = document.getElementById("chat-terminal");
    const elSpatialChip = document.getElementById("chat-spatial-chip");
    const elPasteCtxBtn = document.getElementById("chat-paste-ctx-btn");
    const elRedrawBtn = document.getElementById("chat-redraw-btn");
    const elRestartBtn = document.getElementById("chat-restart-btn");
    const elVoiceBanner = document.getElementById("chat-voice-banner");
    const elVoiceTimer = document.getElementById("chat-voice-timer");
    const elVoiceSendBtn = document.getElementById("chat-voice-send-btn");
    const elVoiceStopBtn = document.getElementById("chat-voice-stop-btn");
    const elVoiceDiscardBtn = document.getElementById("chat-voice-discard-btn");
    const elGpBLabel = document.getElementById("chat-gp-b-label");
    const elVoiceBadge = document.getElementById("chat-voice-badge");

    const LOCAL_PATH_RE =
      /(?:file:\/\/)?(?:\/home\/sam\/|~\/)[^\s"'<>()\[\],;`]+\.(?:html|pdf|mp4|webm|mov|jpg|jpeg|png|webp|glb|stl|wav|mp3|m4a)(?:#[^\s"'<>()\[\]]*)?/gi;
    const CLOSED_THREADS_KEY = "crozier_hq_closed_threads_v1";

    function loadClosedThreads() {
      try {
        const raw = window.localStorage.getItem(CLOSED_THREADS_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(arr) ? arr.map(String) : []);
      } catch (_) {
        return new Set();
      }
    }

    function saveClosedThreads(setObj) {
      try {
        window.localStorage.setItem(CLOSED_THREADS_KEY, JSON.stringify(Array.from(setObj).slice(-80)));
      } catch (_) {}
    }

    const state = {
      isOpen: false,
      connected: false,
      conversations: [],
      closedThreadIds: loadClosedThreads(),
      newSessions: [], // [{ key: "new-1", title: "New Session #1" }]
      defaultThreadId: "",
      mainThreadId: "",
      helperName: "Main Personal Helper",
      activeMode: "main", // "main" | "thread" | "new"
      activeThreadId: "",
      activeNewKey: "",
      activeTitle: "Main Personal Helper",
      newSessionCounter: 0,
      activeSessionKey: "",
      pendingWrite: "",
      voiceActive: false,
      lastVoiceToggleTs: 0,
      splitMode: false,
      spatial: { near: "Botanical Gallery", lookingAt: "" },
    };

    const textDecoder = typeof TextDecoder === "function" ? new TextDecoder("utf-8", { fatal: false }) : null;

    let term = null;
    let fitAddon = null;
    let ws = null;
    let resizeObserver = null;
    let reconnectTimer = null;
    let fitTimer = null;
    let voiceTimerId = null;
    let voiceStartedAt = 0;
    let connectedKey = "";

    function currentSessionKey() {
      if (state.activeMode === "new") {
        return state.activeNewKey || `new-${state.newSessionCounter}`;
      }
      if (state.activeThreadId) {
        return `conv-${state.activeThreadId}`;
      }
      return "main";
    }

    function sendControl(obj) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send("\x00" + JSON.stringify(obj));
      }
    }

    function formatVoiceElapsed(ms) {
      const sec = Math.max(0, Math.floor(ms / 1000));
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${m}:${String(s).padStart(2, "0")}`;
    }

    function updateVoiceUi() {
      const active = Boolean(state.voiceActive);
      if (elOverlay) elOverlay.classList.toggle("is-voice-recording", active);
      if (elGpBLabel) elGpBLabel.textContent = active ? "Discard Voice" : "Hide";
      if (elVoiceBadge) elVoiceBadge.hidden = !active;
      if (elVoiceBanner) elVoiceBanner.hidden = !active;
      if (active) {
        if (!voiceStartedAt) voiceStartedAt = Date.now();
        if (elVoiceTimer) elVoiceTimer.textContent = formatVoiceElapsed(Date.now() - voiceStartedAt);
        if (!voiceTimerId) {
          voiceTimerId = setInterval(() => {
            if (!state.voiceActive) {
              clearInterval(voiceTimerId);
              voiceTimerId = null;
              return;
            }
            if (elVoiceTimer) elVoiceTimer.textContent = formatVoiceElapsed(Date.now() - voiceStartedAt);
          }, 500);
        }
      } else {
        voiceStartedAt = 0;
        if (voiceTimerId) {
          clearInterval(voiceTimerId);
          voiceTimerId = null;
        }
        if (elVoiceTimer) elVoiceTimer.textContent = "0:00";
      }
    }

    function sendInput(text) {
      if (!text) return;
      if (state.voiceActive && (text.includes("\r") || text.includes("\n") || text.includes("\x1b") || text.includes("\x03"))) {
        state.voiceActive = false;
        updateVoiceUi();
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(text);
      } else {
        state.pendingWrite += text;
      }
    }

    function normalizeLocalLink(uri) {
      let s = String(uri || "").trim();
      if (!s) return "";
      if (/^file:\/\//i.test(s)) {
        s = s.replace(/^file:\/\//i, "");
        try {
          s = decodeURIComponent(s);
        } catch (_) {}
      }
      s = s.replace(/#.*$/, "");
      if (s.startsWith("/home/sam/") || s.startsWith("~/")) return s;
      return "";
    }

    function handleTerminalUri(ev, uri) {
      const localPath = normalizeLocalLink(uri);
      if (localPath && onFileLink) {
        if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
        onFileLink(localPath);
        return;
      }
      if (/^https?:\/\//i.test(String(uri || ""))) {
        if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
        window.open(uri, "_blank", "noopener,noreferrer");
      }
    }

    function ensureTerminal() {
      if (term) return term;
      if (typeof window.Terminal !== "function") {
        elTermHost.innerHTML =
          '<div style="padding:16px;color:#F5F3EE;font-family:monospace;">xterm.js failed to load.</div>';
        return null;
      }

      term = new window.Terminal({
        allowTransparency: true,
        cursorBlink: true,
        cursorStyle: "bar",
        fontFamily: '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 13,
        lineHeight: 1.28,
        scrollback: 5000,
        convertEol: false,
        linkHandler: {
          allowNonHttpProtocols: true,
          activate: (ev, uri) => handleTerminalUri(ev, uri),
        },
        theme: {
          background: "rgba(0, 0, 0, 0)",
          foreground: "#F5F3EE",
          cursor: "#C96442",
          cursorAccent: "#0B1B2C",
          selectionBackground: "rgba(201, 100, 66, 0.38)",
          selectionForeground: "#FAF9F5",
          black: "#102133",
          red: "#E06C56",
          green: "#7FA650",
          yellow: "#E6BC4C",
          blue: "#5A9AD4",
          magenta: "#C48AC9",
          cyan: "#5EC2B7",
          white: "#ECE8DF",
          brightBlack: "#7B93A8",
          brightRed: "#F28B75",
          brightGreen: "#9BC46A",
          brightYellow: "#F5D16B",
          brightBlue: "#82B9EA",
          brightMagenta: "#D9A7DE",
          brightCyan: "#84DCD2",
          brightWhite: "#FAF9F5",
        },
      });

      if (window.FitAddon && typeof window.FitAddon.FitAddon === "function") {
        fitAddon = new window.FitAddon.FitAddon();
        term.loadAddon(fitAddon);
      }
      if (window.WebLinksAddon && typeof window.WebLinksAddon.WebLinksAddon === "function") {
        try {
          term.loadAddon(
            new window.WebLinksAddon.WebLinksAddon((ev, uri) => handleTerminalUri(ev, uri))
          );
        } catch (_) {}
      }

      // Click-to-Stage local file paths emitted by agy directly into HQ rooms!
      if (typeof term.registerLinkProvider === "function" && onFileLink) {
        try {
          term.registerLinkProvider({
            provideLinks(bufferLineNumber, callback) {
              try {
                const line = term.buffer.active.getLine(bufferLineNumber - 1);
                if (!line) {
                  callback(undefined);
                  return;
                }
                const text = line.translateToString(true);
                if (!text || (!text.includes("/home/sam/") && !text.includes("~/"))) {
                  callback(undefined);
                  return;
                }
                const links = [];
                LOCAL_PATH_RE.lastIndex = 0;
                let m;
                while ((m = LOCAL_PATH_RE.exec(text)) !== null) {
                  const raw = m[0];
                  const startCol = m.index + 1;
                  const endCol = m.index + raw.length;
                  links.push({
                    range: {
                      start: { x: startCol, y: bufferLineNumber },
                      end: { x: endCol, y: bufferLineNumber },
                    },
                    text: raw,
                    decorations: { pointerCursor: true, underline: true },
                    activate: (ev, matchedText) => {
                      if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
                      onFileLink(normalizeLocalLink(matchedText) || matchedText);
                    },
                  });
                }
                callback(links.length ? links : undefined);
              } catch (_) {
                callback(undefined);
              }
            },
          });
        } catch (_) {}
      }

      // Answer OSC 11 background color queries with our dark cyanotype glass RGB
      // so `agy` chooses its crisp dark-mode syntax palette over translucent glass.
      if (term.parser && typeof term.parser.registerOscHandler === "function") {
        term.parser.registerOscHandler(11, (data) => {
          if (data === "?") {
            sendInput("\x1b]11;rgb:0b0b/1b1b/2c2c\x07");
            return true;
          }
          return false;
        });
      }

      // Intercept Ctrl+` and Alt+Space to hide/toggle the overlay, and prevent
      // browser F5 page-reload + key-repeat double-toggles when toggling agy voice.
      term.attachCustomKeyEventHandler((ev) => {
        if (ev.type === "keydown") {
          if ((ev.ctrlKey && ev.code === "Backquote") || (ev.altKey && ev.code === "Space")) {
            ev.preventDefault();
            setOpen(false);
            return false;
          }
          if (ev.code === "F5" || ev.key === "F5") {
            ev.preventDefault();
            ev.stopPropagation();
            if (ev.repeat) return false;
            triggerVoiceToggle();
            return false;
          }
        }
        return true;
      });

      term.open(elTermHost);
      term.onData((data) => {
        sendInput(data);
      });
      term.onResize(({ cols, rows }) => {
        sendControl({ type: "resize", cols, rows });
      });

      // Guarantee smooth mouse-wheel / trackpad scrolling in agy's alt-screen TUI
      elTermHost.addEventListener(
        "wheel",
        (ev) => {
          if (!term || !state.isOpen || !state.connected) return;
          ev.preventDefault();
          ev.stopPropagation();
          const lines = ev.deltaMode === 1 ? Math.round(ev.deltaY) : Math.round(ev.deltaY / 32);
          const step = lines === 0 ? (ev.deltaY > 0 ? 1 : -1) : lines;
          scrollLines(Math.max(-6, Math.min(6, step)));
        },
        { capture: true, passive: false }
      );

      // Clicking anywhere in the terminal viewport reliably focuses xterm keyboard input
      elTermHost.addEventListener("mousedown", () => {
        if (term && state.isOpen) {
          setTimeout(() => term && term.focus(), 0);
        }
      });

      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(() => {
          scheduleFit();
        });
        resizeObserver.observe(elTermHost);
      }

      return term;
    }

    function fitNow(forceRedraw = false) {
      if (!term || !fitAddon || !state.isOpen) return;
      try {
        fitAddon.fit();
        sendControl({ type: forceRedraw ? "redraw" : "resize", cols: term.cols, rows: term.rows });
      } catch (_) {}
    }

    function requestRedraw() {
      if (!term || !state.isOpen) return;
      fitNow(true);
      if (term) term.focus();
    }

    function scheduleFit() {
      if (fitTimer) clearTimeout(fitTimer);
      fitTimer = setTimeout(fitNow, 50);
    }

    function updateHeaderStatus() {
      elActiveTitle.textContent = state.activeTitle || state.helperName || "Main Personal Helper";
      elActiveDot.className = "status-dot " + (state.connected ? "is-active" : "is-waiting");
      if (state.activeMode === "new") {
        elActiveSub.textContent = state.connected ? "Live PTY · new agy" : "Launching agy…";
      } else if (state.activeThreadId) {
        elActiveSub.textContent = state.connected
          ? `Live PTY · ${state.activeThreadId.slice(0, 8)}`
          : `Connecting · ${state.activeThreadId.slice(0, 8)}`;
      } else {
        elActiveSub.textContent = state.connected ? "Live PTY · agy" : "Connecting…";
      }
    }

    function updateToggleButtonState() {
      elToggleBtn.classList.toggle("is-open", state.isOpen);
      elToggleBtn.setAttribute("aria-expanded", String(state.isOpen));
    }

    function cancelActiveVoiceBeforeSwitch() {
      // Never blindly inject Esc (\x1b) on tab switch — that can interrupt a running agy turn!
      // Orphaned mic streams are safely handled server-side by `release_other_voice` via /proc.
      state.voiceActive = false;
      updateVoiceUi();
    }

    function disconnectWs() {
      cancelActiveVoiceBeforeSwitch();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        const old = ws;
        ws = null;
        old.onopen = null;
        old.onmessage = null;
        old.onclose = null;
        old.onerror = null;
        try {
          old.close();
        } catch (_) {}
      }
      state.connected = false;
      connectedKey = "";
      updateHeaderStatus();
    }

    function connectActivePty(forceReconnect = false) {
      const t = ensureTerminal();
      if (!t) return;

      const key = currentSessionKey();
      if (!forceReconnect && ws && ws.readyState === WebSocket.OPEN && connectedKey === key) {
        scheduleFit();
        return;
      }

      disconnectWs();
      fitNow();

      const cols = Math.max(40, t.cols || 92);
      const rows = Math.max(12, t.rows || 32);
      const convId = state.activeMode === "new" ? "" : state.activeThreadId || "";

      t.reset();
      connectedKey = key;
      state.activeSessionKey = key;
      updateHeaderStatus();

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams({
        key,
        cols: String(cols),
        rows: String(rows),
      });
      if (convId) params.set("conversation", convId);
      const url = `${proto}//${window.location.host}/ws/pty?${params.toString()}`;

      const sock = new WebSocket(url);
      sock.binaryType = "arraybuffer";
      ws = sock;

      sock.onopen = () => {
        if (ws !== sock) return;
        state.connected = true;
        updateHeaderStatus();
        scheduleFit();
        if (state.pendingWrite) {
          const queued = state.pendingWrite;
          state.pendingWrite = "";
          sock.send(queued);
        }
      };

      sock.onmessage = (ev) => {
        if (ws !== sock || !term) return;
        let textSample = "";
        if (ev.data instanceof ArrayBuffer) {
          const bytes = new Uint8Array(ev.data);
          term.write(bytes);
          if (textDecoder && bytes.length < 16384) {
            textSample = textDecoder.decode(bytes);
          }
        } else if (typeof ev.data === "string") {
          term.write(ev.data);
          textSample = ev.data;
        }
        if (textSample) {
          if (textSample.includes("● Recording") || textSample.includes("Esc to discard")) {
            state.voiceActive = true;
            updateVoiceUi();
          } else if (
            state.voiceActive &&
            (textSample.includes("Could not start transcription") ||
              textSample.includes("voice input") ||
              textSample.includes("No speech") ||
              textSample.includes("discarded") ||
              textSample.includes("Interrupted"))
          ) {
            state.voiceActive = false;
            updateVoiceUi();
          }
        }
      };

      sock.onclose = () => {
        if (ws !== sock) return;
        state.connected = false;
        updateHeaderStatus();
      };

      sock.onerror = () => {
        if (ws !== sock) return;
        state.connected = false;
        updateHeaderStatus();
      };
    }

    function getVisibleLeadThreads() {
      return state.conversations
        .filter((c) => c && c.id && c.id !== state.mainThreadId && !state.closedThreadIds.has(c.id))
        .slice(0, 6);
    }

    function renderThreadTabs() {
      elThreads.innerHTML = "";

      const mainTab = document.createElement("button");
      mainTab.type = "button";
      mainTab.className = "thread-tab" + (state.activeMode === "main" ? " is-active" : "");
      mainTab.setAttribute("role", "tab");
      mainTab.setAttribute("aria-selected", String(state.activeMode === "main"));
      mainTab.innerHTML = `<span class="status-dot is-active"></span><span class="thread-tab-label">Main Helper</span>`;
      mainTab.addEventListener("click", () => switchToMainHelper());
      elThreads.appendChild(mainTab);

      getVisibleLeadThreads().forEach((conv) => {
        const active = state.activeMode === "thread" && state.activeThreadId === conv.id;
        const statusCls =
          conv.status === "running" || conv.status === "active"
            ? "is-active"
            : conv.status === "waiting"
            ? "is-waiting"
            : "is-idle";
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "thread-tab has-close" + (active ? " is-active" : "");
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(active));
        tab.title = conv.title || conv.id;
        tab.innerHTML = `<span class="status-dot ${statusCls}"></span><span class="thread-tab-label">${truncate(
          conv.title || conv.id.slice(0, 8),
          18
        )}</span><span class="thread-tab-close" role="button" tabindex="-1" title="Close thread (LT+B on Xbox)" aria-label="Close thread">×</span>`;
        tab.addEventListener("click", (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest(".thread-tab-close")) {
            ev.stopPropagation();
            closeThread({ mode: "thread", id: conv.id, title: conv.title || conv.id.slice(0, 8) });
            return;
          }
          switchToThread(conv.id, conv.title || "");
        });
        elThreads.appendChild(tab);
      });

      state.newSessions.forEach((sess) => {
        const active = state.activeMode === "new" && state.activeNewKey === sess.key;
        const newTab = document.createElement("button");
        newTab.type = "button";
        newTab.className = "thread-tab has-close" + (active ? " is-active" : "");
        newTab.setAttribute("role", "tab");
        newTab.setAttribute("aria-selected", String(active));
        newTab.title = sess.title;
        newTab.innerHTML = `<span class="status-dot is-waiting"></span><span class="thread-tab-label">${truncate(
          sess.title,
          16
        )}</span><span class="thread-tab-close" role="button" tabindex="-1" title="Close session (LT+B on Xbox)" aria-label="Close session">×</span>`;
        newTab.addEventListener("click", (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest(".thread-tab-close")) {
            ev.stopPropagation();
            closeThread({ mode: "new", key: sess.key, title: sess.title });
            return;
          }
          switchToNewSession(sess.key);
        });
        elThreads.appendChild(newTab);
      });

      updateHeaderStatus();
    }

    function setSplitMode(enabled) {
      const next = Boolean(enabled);
      state.splitMode = next;
      elOverlay.classList.toggle("is-split", next);
      document.body.classList.toggle("is-split-view", next);
      if (state.isOpen) {
        setTimeout(() => state.isOpen && fitNow(false), 60);
        setTimeout(() => state.isOpen && fitNow(true), 240);
      }
    }

    function setOpen(open, { focus = true } = {}) {
      const next = Boolean(open);
      state.isOpen = next;
      elOverlay.classList.toggle("is-open", next);
      elOverlay.setAttribute("aria-hidden", String(!next));
      if (!next && state.splitMode) {
        state.splitMode = false;
        elOverlay.classList.remove("is-split");
        document.body.classList.remove("is-split-view");
      }
      if (next) {
        updateSpatialContext(getSpatialContext());
        const alreadyOpenWs = Boolean(ws && ws.readyState === WebSocket.OPEN && connectedKey === currentSessionKey());
        connectActivePty(false);
        scheduleFit();
        setTimeout(() => {
          if (!state.isOpen) return;
          fitNow(false);
          if (focus && term) term.focus();
        }, 80);
        // Re-fit after the 200ms overlay slide transition finishes so bottom rows are never clipped
        setTimeout(() => {
          if (!state.isOpen) return;
          fitNow(alreadyOpenWs);
          if (focus && term) term.focus();
        }, 240);
      } else if (term) {
        try {
          term.blur();
        } catch (_) {}
      }
      updateToggleButtonState();
      onOpenChange(next);
    }

    function toggle(force) {
      setOpen(typeof force === "boolean" ? force : !state.isOpen);
    }

    function switchToMainHelper() {
      const mainId = state.mainThreadId || state.defaultThreadId || "";
      state.activeMode = "main";
      state.activeThreadId = mainId;
      state.activeNewKey = "";
      state.activeTitle = state.helperName || "Main Personal Helper";
      renderThreadTabs();
      onActiveThreadChange(mainId);
      if (state.isOpen) {
        connectActivePty(false);
        setTimeout(() => term && term.focus(), 60);
      }
    }

    function switchToThread(convId, title = "") {
      if (!convId) {
        switchToMainHelper();
        return;
      }
      if (state.closedThreadIds.has(convId)) {
        state.closedThreadIds.delete(convId);
        saveClosedThreads(state.closedThreadIds);
        onClosedThreadsChange(Array.from(state.closedThreadIds));
      }
      const match = state.conversations.find((c) => c.id === convId);
      const resolvedTitle = title || (match && (match.title || match.name)) || `Thread ${convId.slice(0, 8)}`;
      const isMain = Boolean(state.mainThreadId && convId === state.mainThreadId);

      state.activeMode = isMain ? "main" : "thread";
      state.activeThreadId = convId;
      state.activeNewKey = "";
      state.activeTitle = isMain ? state.helperName || "Main Personal Helper" : resolvedTitle;
      renderThreadTabs();
      onActiveThreadChange(convId);
      if (state.isOpen) {
        connectActivePty(false);
        setTimeout(() => term && term.focus(), 60);
      }
    }

    function switchToNewSession(sessKey) {
      const sess = state.newSessions.find((s) => s.key === sessKey);
      if (!sess) {
        switchToMainHelper();
        return;
      }
      state.activeMode = "new";
      state.activeThreadId = "";
      state.activeNewKey = sess.key;
      state.activeTitle = sess.title;
      renderThreadTabs();
      onActiveThreadChange("");
      if (state.isOpen) {
        connectActivePty(false);
        setTimeout(() => term && term.focus(), 60);
      }
    }

    function startNewThread() {
      state.newSessionCounter += 1;
      const key = `new-${state.newSessionCounter}`;
      const title = `New Session #${state.newSessionCounter}`;
      state.newSessions.push({ key, title });
      state.activeMode = "new";
      state.activeThreadId = "";
      state.activeNewKey = key;
      state.activeTitle = title;
      renderThreadTabs();
      onActiveThreadChange("");
      if (!state.isOpen) {
        setOpen(true);
      } else {
        connectActivePty(true);
        setTimeout(() => term && term.focus(), 80);
      }
      return { key, title };
    }

    function killPtySession(key) {
      if (!key) return;
      fetch("/api/pty/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      }).catch(() => {});
    }

    function closeThread(spec) {
      if (!spec || spec.mode === "main") {
        return { closed: false, reason: "main_pinned" };
      }
      const orderBefore = getThreadOrder();
      let idxBefore = -1;
      let ptyKey = "";
      let wasActive = false;

      if (spec.mode === "new") {
        ptyKey = spec.key || "";
        idxBefore = orderBefore.findIndex((t) => t.mode === "new" && t.key === ptyKey);
        wasActive = state.activeMode === "new" && state.activeNewKey === ptyKey;
        state.newSessions = state.newSessions.filter((s) => s.key !== ptyKey);
      } else if (spec.mode === "thread" && spec.id) {
        ptyKey = `conv-${spec.id}`;
        idxBefore = orderBefore.findIndex((t) => t.mode === "thread" && t.id === spec.id);
        wasActive = state.activeMode === "thread" && state.activeThreadId === spec.id;
        state.closedThreadIds.add(spec.id);
        saveClosedThreads(state.closedThreadIds);
        onClosedThreadsChange(Array.from(state.closedThreadIds));
      } else {
        return { closed: false, reason: "invalid" };
      }

      if (wasActive) {
        disconnectWs();
      }
      killPtySession(ptyKey);

      if (wasActive) {
        const orderAfter = getThreadOrder();
        const fallback = orderAfter[Math.max(0, Math.min(idxBefore - 1, orderAfter.length - 1))] || orderAfter[0];
        if (!fallback || fallback.mode === "main") {
          switchToMainHelper();
        } else if (fallback.mode === "thread") {
          switchToThread(fallback.id, fallback.title);
        } else if (fallback.mode === "new") {
          switchToNewSession(fallback.key);
        }
      } else {
        renderThreadTabs();
      }
      return { closed: true, title: spec.title || ptyKey, key: ptyKey };
    }

    function closeActiveThread() {
      if (state.activeMode === "new" && state.activeNewKey) {
        return closeThread({ mode: "new", key: state.activeNewKey, title: state.activeTitle });
      }
      if (state.activeMode === "thread" && state.activeThreadId) {
        return closeThread({ mode: "thread", id: state.activeThreadId, title: state.activeTitle });
      }
      return { closed: false, reason: "main_pinned" };
    }

    function updateSpatialContext(ctx) {
      if (!ctx) return;
      state.spatial = {
        near: ctx.near || "Botanical Gallery",
        lookingAt: ctx.lookingAt || "",
      };
      const label = state.spatial.lookingAt
        ? `Near: ${state.spatial.near} · ${truncate(state.spatial.lookingAt, 26)}`
        : `Near: ${state.spatial.near}`;
      if (elSpatialChip) elSpatialChip.textContent = label;
    }

    function syncThreads(conversations, defaultThreadId = "", helperName = "") {
      if (helperName) state.helperName = helperName;
      if (Array.isArray(conversations)) {
        state.conversations = conversations;
      }
      if (defaultThreadId) {
        state.defaultThreadId = defaultThreadId;
        if (!state.mainThreadId) state.mainThreadId = defaultThreadId;
        if (state.activeMode === "main" && !state.activeThreadId) {
          state.activeThreadId = state.mainThreadId;
          if (state.isOpen && connectedKey === "main") {
            connectActivePty(true);
          }
        }
      }
      if (state.activeMode === "thread" && state.activeThreadId) {
        const match = state.conversations.find((c) => c.id === state.activeThreadId);
        if (match && match.title) state.activeTitle = match.title;
      }
      renderThreadTabs();
    }

    function prefill(text, opts = {}) {
      if (!text) return;
      if (opts && typeof opts.split === "boolean") {
        setSplitMode(opts.split);
      }
      if (!state.isOpen) setOpen(true);
      sendInput(text);
      setTimeout(() => term && term.focus(), 80);
    }

    // UI button bindings
    elToggleBtn.addEventListener("click", () => toggle());
    elCloseBtn.addEventListener("click", () => setOpen(false));
    elNewBtn.addEventListener("click", () => startNewThread());

    function getThreadOrder() {
      const list = [{ mode: "main", id: state.mainThreadId || state.defaultThreadId || "", title: state.helperName || "Main Personal Helper" }];
      getVisibleLeadThreads().forEach((conv) => {
        list.push({ mode: "thread", id: conv.id, title: conv.title || conv.id.slice(0, 8) });
      });
      state.newSessions.forEach((sess) => {
        list.push({ mode: "new", key: sess.key, id: "", title: sess.title });
      });
      return list;
    }

    function cycleThread(delta = 1) {
      const list = getThreadOrder();
      if (list.length <= 1) return;
      let curIdx = 0;
      if (state.activeMode === "new") {
        const found = list.findIndex((t) => t.mode === "new" && t.key === state.activeNewKey);
        if (found >= 0) curIdx = found;
      } else if (state.activeMode === "thread") {
        const found = list.findIndex((t) => t.mode === "thread" && t.id === state.activeThreadId);
        if (found >= 0) curIdx = found;
      }
      const nextIdx = (curIdx + (delta >= 0 ? 1 : -1) + list.length) % list.length;
      const target = list[nextIdx];
      if (!target) return;
      if (target.mode === "main") switchToMainHelper();
      else if (target.mode === "thread") switchToThread(target.id, target.title);
      else if (target.mode === "new") switchToNewSession(target.key);
    }

    function pasteRoomContext() {
      const ctx = getSpatialContext();
      const parts = [`standing near ${ctx.near || "Botanical Gallery"}`];
      if (ctx.lookingAt) parts.push(`looking at ${ctx.lookingAt}`);
      sendInput(`[Crozier House: ${parts.join(", ")}] `);
      if (term) term.focus();
    }

    function sendRaw(data) {
      if (!data) return;
      sendInput(data);
    }

    function triggerVoiceToggle() {
      const now = performance.now();
      if (now - state.lastVoiceToggleTs < 420) return false;
      state.lastVoiceToggleTs = now;

      const sendF5 = () => {
        // Ask bridge to cancel any orphaned voice stream on background tabs
        // (agy allows only 1 live dictation stream per account at a time)
        sendControl({ type: "release_other_voice" });
        sendInput("\x1b[15~");
        state.voiceActive = !state.voiceActive;
        updateVoiceUi();
        if (term) term.focus();
      };

      if (!state.isOpen) {
        setOpen(true);
        // If newly connecting, queue F5 slightly after PTY connects so agy receives it cleanly
        setTimeout(sendF5, ws && ws.readyState === WebSocket.OPEN ? 60 : 450);
      } else {
        sendF5();
      }
      return true;
    }

    function discardVoice() {
      if (!state.voiceActive) return false;
      sendInput("\x1b");
      state.voiceActive = false;
      updateVoiceUi();
      if (term) term.focus();
      return true;
    }

    function stopAndSendVoice() {
      if (!state.voiceActive) return false;
      // Stop agy dictation (F5), let final transcript land, then press Enter
      sendInput("\x1b[15~");
      state.voiceActive = false;
      updateVoiceUi();
      setTimeout(() => {
        sendInput("\r");
        if (term) term.focus();
      }, 220);
      return true;
    }

    function getThreadList() {
      const order = getThreadOrder();
      return order.map((item) => {
        const isActive =
          (item.mode === "main" && state.activeMode === "main") ||
          (item.mode === "thread" && state.activeMode === "thread" && state.activeThreadId === item.id) ||
          (item.mode === "new" && state.activeMode === "new" && state.activeNewKey === item.key);
        const match = item.id ? state.conversations.find((c) => c && c.id === item.id) : null;
        return {
          mode: item.mode,
          id: item.id || "",
          key: item.key || "",
          title: item.title || "Thread",
          status: match ? match.status || "idle" : item.mode === "main" ? "active" : "active",
          deskState: match ? match.deskState || "" : "",
          active: isActive,
          pinned: item.mode === "main",
        };
      });
    }

    function restartActiveSession() {
      if (term) term.reset();
      if (ws && ws.readyState === WebSocket.OPEN) {
        sendControl({ type: "restart" });
      } else {
        connectActivePty(true);
      }
      setTimeout(() => term && term.focus(), 80);
    }

    function scrollToBottom() {
      if (!term) return;
      if (state.connected) {
        scrollLines(18);
      } else if (typeof term.scrollToBottom === "function") {
        term.scrollToBottom();
      }
    }

    function scrollLines(delta) {
      if (!term || !delta) return;
      if (state.connected) {
        // agy runs in altScreenMode: "always" (?1049h + ?1006h). Never gate on xterm's
        // local buffer.active.type because ?1049h can roll off the 256 KB replay ring
        // after browser refreshes! Always forward SGR mouse-wheel packets to agy.
        const steps = Math.min(8, Math.max(1, Math.round(Math.abs(delta))));
        const btn = delta < 0 ? 64 : 65; // 64 = wheel up, 65 = wheel down
        const col = Math.max(4, Math.floor((term.cols || 80) / 2));
        const row = Math.max(3, Math.floor((term.rows || 30) * 0.35));
        const pkt = `\x1b[<${btn};${col};${row}M`;
        sendInput(pkt.repeat(steps));
      } else if (typeof term.scrollLines === "function") {
        term.scrollLines(delta);
      }
    }

    if (elPasteCtxBtn) {
      elPasteCtxBtn.addEventListener("click", pasteRoomContext);
    }

    if (elRedrawBtn) {
      elRedrawBtn.addEventListener("click", requestRedraw);
    }

    if (elRestartBtn) {
      elRestartBtn.addEventListener("click", restartActiveSession);
    }

    if (elVoiceSendBtn) {
      elVoiceSendBtn.addEventListener("click", () => stopAndSendVoice());
    }
    if (elVoiceStopBtn) {
      elVoiceStopBtn.addEventListener("click", () => triggerVoiceToggle());
    }
    if (elVoiceDiscardBtn) {
      elVoiceDiscardBtn.addEventListener("click", () => discardVoice());
    }

    function getLatestFileLink() {
      if (!term || !term.buffer || !term.buffer.active) return "";
      const buf = term.buffer.active;
      const endRow = Math.max(0, buf.length - 1);
      const startRow = Math.max(0, endRow - 80);
      for (let y = endRow; y >= startRow; y--) {
        const line = buf.getLine(y);
        if (!line) continue;
        const text = line.translateToString(true);
        if (!text) continue;
        const matches = text.match(LOCAL_PATH_RE);
        if (matches && matches.length) {
          return matches[matches.length - 1].replace(/^file:\/\//, "").replace(/[.,;:'")\]>]+$/, "");
        }
      }
      return "";
    }

    renderThreadTabs();

    return {
      isOpen: () => state.isOpen,
      isSplitMode: () => state.splitMode,
      setSplitMode,
      isStreaming: () => false,
      getActiveThreadId: () => state.activeThreadId,
      open: (opts) => setOpen(true, opts),
      close: () => setOpen(false),
      toggle,
      openThread: (convId, title) => {
        switchToThread(convId, title);
        setOpen(true);
      },
      openMainHelper: () => {
        switchToMainHelper();
        setOpen(true);
      },
      openNewSession: (key) => {
        switchToNewSession(key);
        setOpen(true);
      },
      startNewThread,
      closeThread,
      closeActiveThread,
      getThreadList,
      isClosedThread: (id) => Boolean(id && state.closedThreadIds.has(id)),
      getClosedThreadIds: () => Array.from(state.closedThreadIds),
      isVoiceActive: () => Boolean(state.voiceActive),
      discardVoice,
      stopAndSendVoice,
      restartActiveSession,
      scrollToBottom,
      syncThreads,
      handleChatEvent: () => {},
      updateSpatialContext,
      setFocusContext: () => {},
      prefill,
      sendRaw,
      cycleThread,
      pasteRoomContext,
      triggerVoiceToggle,
      scrollLines,
      getLatestFileLink,
      redraw: requestRedraw,
    };
  }

  window.CrozierChat = {
    createChatController,
  };
})();
