const DEFAULT_CODE_LINES = [
      'async function dropDead() {',
      '  while (lets.go(steady, lets).go(out)) {',
      '    and.tell(the, whole).damn(world, how);',
      '    one.night(i, was).bored(in, bed);',
      '    and.stalked(you, on).the(internet);',
      '  }',
      '  if (its.feminine(intuition)) {',
      '    cuz.i(always, had).a(vision);',
      '    of.us(standing, like).this;',
      '    all.pressed(up, in);',
      '    the.bathroom("line");',
      '    you.lookin(like, an).angel;',
      '    on.the(walls, of).versailles;',
      '  }',
      '  while (the.most(alive)) {',
      '    ive.ever(been);',
      '    but.kiss(me, and).i.might;',
      '  }',
      '}'
    ];

    const DEFAULT_TERMINAL_LINES = [
      'line 4: ts(6133): never read',
      'line 9: undefined',
      'line 12: memory leak',
      'olivia-rodrigo ➜ bun run dropDead'
    ];

    // Internal clock cue intervals (seconds from start at 1:45 / 105s)
    const LYRIC_CUE_SECONDS = [
      0, 2, 4, 6, 9, 11.5, 13, 17, 18, 20,
      22, 24, 26, 26.5, 28, 30, 31, 32.8, 33.8
    ];

    const SPEED_OPTIONS = [1.0, 1.08, 1.15, 0.92];
    let speedOptionIdx = 0; // Default 1.0x real-time sync
    let lyricSpeed = SPEED_OPTIONS[speedOptionIdx];
    const LYRIC_DELAY_SEC = 0;
    const SONG_START_SECONDS_TARGET = 105; // 1:45

    const KEYWORDS = new Set(['async', 'function', 'while', 'if', 'const', 'let', 'var', 'return', 'await', 'for']);
    const FUNCTIONS = new Set([
      'dropDead', 'go', 'tell', 'night', 'bored', 'stalked',
      'feminine', 'vision', 'pressed', 'bathroom', 'lookin', 'kiss', 'ever'
    ]);

    const TEAL_PILLS = new Set(['lets', 'intuition', 'versailles']);
    const BOX_OUTLINES = new Set(['like']);
    const SQUIGGLIES = new Set(['night', 'always', 'bathroom', 'most']);
    const TAB_BADGES = new Set(['internet', 'lookin']);
    const INTELLISENSE_TIPS = {
      always: '<span class="tip-kw">(property)</span> <span class="tip-fn">always</span>: <span class="tip-type">Promise&lt;void&gt;</span>',
      ever: '<span class="tip-fn">ever</span>(lagi?: <span class="tip-type">boolean</span>): <span class="tip-kw">this</span>'
    };

    let codeLines = [...DEFAULT_CODE_LINES];
    let terminalLines = [...DEFAULT_TERMINAL_LINES];

    let isPlaying = true;
    let animationRunning = false; // Guard against double rAF loops
    let hasStarted = false;
    let startPending = false;
    let cameraFollow = true;
    let tiltMode = 'alternating'; // 'alternating' | 'once-left'
    let sfxEnabled = false;
    let useAudioSync = false;
    let audioStartOffset = 0;

    let phase = 'code'; // 'code' | 'terminal-diag' | 'terminal-prompt' | 'done'
    let currentLineIdx = 0;
    let currentCharIdx = 0;
    let totalChars = 0;
    let typedCharsCount = 0;
    let termDiagIdx = 0;
    let termPromptCharIdx = 0;
    let lastTickTime = 0;
    let nextCharDelay = 55;

    // Internal clock tracking for auto-start without audio
    let elapsedPlaybackSec = 0;
    let lastFrameTime = performance.now();

    // 3D Camera state: starts tilted RIGHT
    const cam = {
      x: 0, y: 0, scale: 1.85, rx: 6, ry: 18, rz: -1.5,
      tx: 0, ty: 0, tScale: 1.85, trx: 6, try: 18, trz: -1.5
    };

    // Caret 3D local coordinates inside #ide-window
    const caretPos = { x: 70, y: 88, z: 38, tx: 70, ty: 88, tz: 38 };

    // DOM Elements
    const cameraRig = document.getElementById('camera-rig');
    const ideWindow = document.getElementById('ide-window');
    const codeLinesEl = document.getElementById('code-lines');
    const terminalOutputEl = document.getElementById('terminal-output');
    const caretEl = document.getElementById('cinematic-caret');
    const progressFill = document.getElementById('progress-fill');
    const toastEl = document.getElementById('toast');
    const bgAudio = document.getElementById('bg-audio');

    const btnPlay = document.getElementById('btn-play');
    const btnRestart = document.getElementById('btn-restart');
    const btnCamFollow = document.getElementById('btn-cam-follow');
    const btnTiltMode = document.getElementById('btn-tilt-mode');
    const btnSpeed = document.getElementById('btn-speed');
    const btnSfx = document.getElementById('btn-sfx');
    const btnEdit = document.getElementById('btn-edit');
    const btnLoadMp3 = document.getElementById('btn-load-mp3');
    const mp3FileInput = document.getElementById('mp3-file-input');

    const editModal = document.getElementById('edit-modal');
    const inputCode = document.getElementById('input-code');
    const inputTerminal = document.getElementById('input-terminal');
    const btnCloseModal = document.getElementById('btn-close-modal');
    const btnResetDefault = document.getElementById('btn-reset-default');
    const btnApplyEdit = document.getElementById('btn-apply-edit');

    let audioCtx = null;

    function playKeySfx(isEnter = false) {
      if (!sfxEnabled) return;
      try {
        if (!audioCtx) {
          audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();

        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();

        osc.type = 'triangle';
        const baseFreq = isEnter ? 190 : 280 + Math.random() * 110;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.04);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(isEnter ? 800 : 1600, now);

        gain.gain.setValueAtTime(isEnter ? 0.14 : 0.075, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(now);
        osc.stop(now + 0.05);
      } catch (e) {
        // Ignore audio errors
      }
    }

    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastEl._t);
      toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
    }

    function escapeHtml(str) {
      return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function renderHighlightedLine(text, isLineComplete) {
      const tokenRegex = /(".*?"|'.*?'|\b[A-Za-z_]\w*\b|[(){}\[\].,;:]+|\s+)/g;
      const tokens = text.match(tokenRegex) || [];
      let html = '';

      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        const isLastToken = (i === tokens.length - 1);
        const tokenFinished = isLineComplete || !isLastToken;

        if (/^\s+$/.test(tok)) {
          html += tok;
          continue;
        }

        let cls = 'tok-ident';
        if (/^["']/.test(tok)) {
          cls = 'tok-string';
        } else if (KEYWORDS.has(tok)) {
          cls = 'tok-keyword';
        } else if (FUNCTIONS.has(tok)) {
          cls = 'tok-func';
        } else if (/^[(){}\[\].,;:]+$/.test(tok)) {
          cls = 'tok-punct';
        }

        let fxCls = '';
        let extraPopup = '';
        if (tokenFinished) {
          if (TEAL_PILLS.has(tok)) fxCls += ' fx-teal-pill';
          if (BOX_OUTLINES.has(tok)) fxCls += ' fx-box-outline';
          if (SQUIGGLIES.has(tok)) fxCls += ' fx-squiggly';

          if (TAB_BADGES.has(tok)) {
            extraPopup += '<span class="tab-badge">TAB</span>';
          }
          if (INTELLISENSE_TIPS[tok]) {
            extraPopup += `<span class="intellisense-tip">${INTELLISENSE_TIPS[tok]}</span>`;
          }
        }

        if (extraPopup) {
          html += `<span class="token-wrap"><span class="${cls}${fxCls}">${escapeHtml(tok)}</span>${extraPopup}</span>`;
        } else {
          html += `<span class="${cls}${fxCls}">${escapeHtml(tok)}</span>`;
        }
      }

      if (isLineComplete && (text.includes('bed);') || text.includes('"line");'))) {
        html += `<span class="inline-warning-pill">⚠ ts(6133)</span>`;
      }

      return html;
    }

    function formatTerminalDiag(text) {
      return escapeHtml(text)
        .replace(/^(line \d+:)/, '<span class="term-err-loc">$1</span>')
        .replace(/(ts\(\d+\):)/, '<span class="term-err-code">$1</span>');
    }

    function formatTerminalPrompt(text) {
      const parts = text.split('➜');
      if (parts.length > 1) {
        return `<span class="term-prompt-dir">${escapeHtml(parts[0])}</span><span class="term-prompt-arrow">➜</span><span class="term-prompt-cmd">${escapeHtml(parts.slice(1).join('➜'))}</span>`;
      }
      return `<span class="term-prompt-dir">${escapeHtml(text)}</span>`;
    }

    // Strict local DOM layout offset walking up to container (immune to 3D perspective drift)
    function getLocalOffset(el, container) {
      let x = 0;
      let y = 0;
      let curr = el;
      while (curr && curr !== container) {
        x += curr.offsetLeft;
        y += curr.offsetTop;
        curr = curr.offsetParent;
      }
      return { x, y };
    }

    function getCueBounds(lineIdx) {
      const start = lineIdx < LYRIC_CUE_SECONDS.length
        ? LYRIC_CUE_SECONDS[lineIdx]
        : (LYRIC_CUE_SECONDS[LYRIC_CUE_SECONDS.length - 1] + (lineIdx - LYRIC_CUE_SECONDS.length + 1) * 1.8);
      const end = (lineIdx + 1) < LYRIC_CUE_SECONDS.length
        ? LYRIC_CUE_SECONDS[lineIdx + 1]
        : start + 1.8;
      return { start, end: Math.max(start + 0.35, end) };
    }

    function initStage() {
      codeLinesEl.innerHTML = '';
      terminalOutputEl.innerHTML = '';

      codeLines.forEach((_, idx) => {
        const row = document.createElement('div');
        row.className = 'code-line';
        row.id = `code-line-${idx}`;
        row.innerHTML = `<span class="line-num">${idx + 1}</span><div class="lyric-box"><span class="line-content"></span></div>`;
        codeLinesEl.appendChild(row);
      });

      terminalLines.forEach((_, idx) => {
        const tRow = document.createElement('div');
        tRow.className = 'term-line';
        tRow.id = `term-line-${idx}`;
        terminalOutputEl.appendChild(tRow);
      });

      totalChars = codeLines.reduce((acc, l) => acc + l.length, 0) +
                   (terminalLines[terminalLines.length - 1]?.length || 0);
      typedCharsCount = 0;
      phase = 'code';
      currentLineIdx = 0;
      currentCharIdx = 0;
      termDiagIdx = 0;
      termPromptCharIdx = 0;
      elapsedPlaybackSec = 0;
      lastTickTime = performance.now();
      lastFrameTime = performance.now();
      if (progressFill) progressFill.style.width = '0%';

      setActiveLine(0);
      updateCaretAndCameraTarget();
    }

    function setActiveLine(idx) {
      document.querySelectorAll('.code-line').forEach((el, i) => {
        const isCurrent = i === idx;
        el.classList.toggle('active-line', isCurrent);

        const box = el.querySelector('.lyric-box');
        if (!box) return;

        if (idx === -1) {
          box.classList.add('revealed', 'completed-box');
          box.classList.remove('active-box');
        } else if (i === idx) {
          // Keep hidden until first non-space character is typed
          box.classList.remove('revealed', 'active-box', 'completed-box');
        } else if (i < idx) {
          box.classList.add('revealed', 'completed-box');
          box.classList.remove('active-box');
        } else {
          box.classList.remove('revealed', 'active-box', 'completed-box');
        }
      });
    }

    function updateCaretAndCameraTarget() {
      if (phase === 'code') {
        const lineEl = document.getElementById(`code-line-${currentLineIdx}`);
        if (lineEl) {
          const contentEl = lineEl.querySelector('.line-content');
          const marker = document.createElement('span');
          marker.textContent = '\u200b';
          contentEl.appendChild(marker);
          const pos = getLocalOffset(marker, ideWindow);
          contentEl.removeChild(marker);

          caretPos.tx = pos.x;
          caretPos.ty = pos.y + 3;
          caretPos.tz = 38; // Matches active .lyric-box (36px) + 2px forward
        }
      } else {
        const lastIdx = terminalLines.length - 1;
        const targetTermIdx = phase === 'terminal-diag' ? Math.max(0, termDiagIdx - 1) : lastIdx;
        const tLine = document.getElementById(`term-line-${targetTermIdx}`);
        if (tLine) {
          const marker = document.createElement('span');
          marker.textContent = '\u200b';
          tLine.appendChild(marker);
          const pos = getLocalOffset(marker, ideWindow);
          tLine.removeChild(marker);

          caretPos.tx = pos.x + 2;
          caretPos.ty = pos.y + 1;
          caretPos.tz = 4; // Sits cleanly on the terminal plane
        }
      }

      if (!cameraFollow) {
        const fitScale = Math.min(
          (window.innerWidth * 0.92) / ideWindow.offsetWidth,
          (window.innerHeight * 0.8) / ideWindow.offsetHeight,
          1.0
        );
        cam.tScale = fitScale;
        cam.tx = 0;
        cam.ty = -20;
        cam.trx = 0;
        cam.try = 0;
        cam.trz = 0;
        return;
      }

      const centerX = ideWindow.offsetWidth / 2;
      const centerY = ideWindow.offsetHeight / 2;

      if (phase === 'code') {
        const isMobile = window.innerWidth < 640;
        cam.tScale = isMobile ? 1.45 : 1.95;
        cam.tx = (centerX - caretPos.tx) * 0.82;
        cam.ty = (centerY - caretPos.ty) * 0.85;

        // Initial line 0 tilts RIGHT; new lyric lines tilt LEFT (alternating or once-left)
        const isTiltRight = tiltMode === 'alternating'
          ? (currentLineIdx % 2 === 0)
          : (currentLineIdx === 0);

        const baseRy = isTiltRight ? 18 : -18;
        const baseRz = isTiltRight ? -1.5 : 1.5;
        const baseRx = 6;

        const normX = (caretPos.tx - centerX) / centerX;
        const normY = (caretPos.ty - centerY) / centerY;
        cam.try = baseRy - normX * 5.0;
        cam.trx = baseRx + normY * 3.5;
        cam.trz = baseRz;
      } else {
        const isMobile = window.innerWidth < 640;
        cam.tScale = isMobile ? 1.35 : 1.72;
        cam.tx = (centerX - caretPos.tx) * 0.55;
        cam.ty = (centerY - (ideWindow.offsetHeight - 85)) * 0.92;
        cam.try = -12;
        cam.trx = 5;
        cam.trz = 1;
      }
    }

    function stepCodePhase(currentClockSec) {
      const line = codeLines[currentLineIdx];
      if (line === undefined) return;

      const bounds = getCueBounds(currentLineIdx);
      const progress = Math.min(1, Math.max(0, (currentClockSec - bounds.start) / (bounds.end - bounds.start)));

      // Skip leading indentation spaces so only visible characters consume typing time
      const leadingSpaces = line.match(/^\s*/)[0].length;
      const visibleLength = Math.max(1, line.length - leadingSpaces);
      const trimmed = line.trim();
      const isBraceOnly = trimmed === '}' || trimmed === '{';
      const endsWithOpenBrace = line.trimEnd().endsWith('{');

      let targetCharIdx = 0;

      if (isBraceOnly) {
        // Complete brace-only lines ('}' or '{') crisply within 0.12s
        const braceProgress = Math.min(1, Math.max(0, (currentClockSec - bounds.start) / 0.12));
        targetCharIdx = braceProgress > 0
          ? Math.min(line.length, leadingSpaces + Math.ceil(braceProgress * visibleLength))
          : 0;
      } else if (currentLineIdx === 1) {
        const letsGoOutCueSec = bounds.start + 1;
        const letsGoOutCharIdx = line.lastIndexOf('lets');
        if (currentClockSec < letsGoOutCueSec) {
          const phraseProgress = Math.min(1, Math.max(0,
            (currentClockSec - bounds.start) / (letsGoOutCueSec - bounds.start)));
          targetCharIdx = leadingSpaces + Math.floor(
            phraseProgress * (letsGoOutCharIdx - leadingSpaces)
          );
        } else {
          const phraseProgress = Math.min(1, Math.max(0,
            (currentClockSec - letsGoOutCueSec) / (bounds.end - letsGoOutCueSec)));
          targetCharIdx = letsGoOutCharIdx + Math.floor(
            phraseProgress * (line.length - letsGoOutCharIdx)
          );
        }
      } else {
        // Finish block-opening lines (ending with '{') within 82% of cue duration
        const finishRatio = endsWithOpenBrace ? 0.82 : 0.92;
        const typeProgress = Math.min(1, progress / finishRatio);
        targetCharIdx = typeProgress > 0
          ? Math.min(line.length, leadingSpaces + Math.floor(typeProgress * visibleLength))
          : 0;

        // Snap immediately when only ' {' or '{' remains so typing never stalls before '{'
        const remaining = line.slice(targetCharIdx);
        if (targetCharIdx > leadingSpaces && (remaining === ' {' || remaining === '{')) {
          targetCharIdx = line.length;
        }
      }

      if (targetCharIdx > currentCharIdx) {
        typedCharsCount += targetCharIdx - currentCharIdx;
        currentCharIdx = targetCharIdx;
        const typedText = line.slice(0, currentCharIdx);
        const lineEl = document.getElementById(`code-line-${currentLineIdx}`);
        if (lineEl) {
          lineEl.querySelector('.line-content').innerHTML = renderHighlightedLine(
            typedText,
            currentCharIdx === line.length
          );
          if (typedText.trim().length > 0) {
            lineEl.querySelector('.lyric-box').classList.add('revealed', 'active-box');
          }
        }
        playKeySfx(false);
      }

      if (progress >= 1) {
        if (currentCharIdx < line.length) {
          typedCharsCount += line.length - currentCharIdx;
          currentCharIdx = line.length;
          const lineEl = document.getElementById(`code-line-${currentLineIdx}`);
          if (lineEl) {
            lineEl.querySelector('.line-content').innerHTML = renderHighlightedLine(line, true);
            if (line.trim().length > 0) {
              lineEl.querySelector('.lyric-box').classList.add('revealed', 'active-box');
            }
          }
        }
        playKeySfx(true);
        currentLineIdx++;
        currentCharIdx = 0;
        if (currentLineIdx < codeLines.length) {
          setActiveLine(currentLineIdx);
        } else {
          setActiveLine(-1);
          phase = 'terminal-diag';
          lastTickTime = performance.now();
          nextCharDelay = 420;
        }
      }

      const pct = Math.min(100, (typedCharsCount / Math.max(1, totalChars)) * 100);
      if (progressFill) progressFill.style.width = `${pct}%`;
      updateCaretAndCameraTarget();
    }

    function stepTyping(now, dtSec) {
      if (!isPlaying || phase === 'done') return;

      if (phase === 'code') {
        let clockSec = elapsedPlaybackSec;
        if (useAudioSync && !bgAudio.paused) {
          clockSec = Math.max(0, bgAudio.currentTime - audioStartOffset);
        } else {
          elapsedPlaybackSec += dtSec;
          clockSec = elapsedPlaybackSec;
        }
        const adjustedClock = Math.max(0, (clockSec - LYRIC_DELAY_SEC) * lyricSpeed);
        stepCodePhase(adjustedClock);
        return;
      }

      if (now - lastTickTime < nextCharDelay) return;
      lastTickTime = now;

      if (phase === 'terminal-diag') {
        const diagCount = Math.max(0, terminalLines.length - 1);
        if (termDiagIdx < diagCount) {
          const tEl = document.getElementById(`term-line-${termDiagIdx}`);
          if (tEl) {
            tEl.innerHTML = formatTerminalDiag(terminalLines[termDiagIdx]);
            tEl.classList.add('visible');
          }
          termDiagIdx++;
          nextCharDelay = 340;
        } else {
          phase = 'terminal-prompt';
          const lastEl = document.getElementById(`term-line-${terminalLines.length - 1}`);
          if (lastEl) lastEl.classList.add('visible');
          nextCharDelay = 260;
        }
      } else if (phase === 'terminal-prompt') {
        const promptStr = terminalLines[terminalLines.length - 1] || '';
        if (termPromptCharIdx < promptStr.length) {
          termPromptCharIdx++;
          typedCharsCount++;
          const lastEl = document.getElementById(`term-line-${terminalLines.length - 1}`);
          if (lastEl) {
            lastEl.innerHTML = formatTerminalPrompt(promptStr.slice(0, termPromptCharIdx));
          }
          playKeySfx(false);
          nextCharDelay = 48 + Math.random() * 35;
        } else {
          phase = 'done';
          playKeySfx(true);
          btnPlay.textContent = '▶ Replay';
          btnPlay.classList.remove('active');
        }
      }

      const pct = Math.min(100, (typedCharsCount / Math.max(1, totalChars)) * 100);
      if (progressFill) progressFill.style.width = `${pct}%`;
      updateCaretAndCameraTarget();
    }

    function animate(now) {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      stepTyping(now, dtSec);

      const lerpFactor = 0.085;
      cam.x += (cam.tx - cam.x) * lerpFactor;
      cam.y += (cam.ty - cam.y) * lerpFactor;
      cam.scale += (cam.tScale - cam.scale) * lerpFactor;
      cam.rx += (cam.trx - cam.rx) * lerpFactor;
      cam.ry += (cam.try - cam.ry) * lerpFactor;
      cam.rz += (cam.trz - cam.rz) * lerpFactor;

      cameraRig.style.transform =
        `scale(${cam.scale.toFixed(4)}) translate3d(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px, 0px) rotateX(${cam.rx.toFixed(2)}deg) rotateY(${cam.ry.toFixed(2)}deg) rotateZ(${cam.rz.toFixed(2)}deg)`;

      caretPos.x += (caretPos.tx - caretPos.x) * 0.72;
      caretPos.y += (caretPos.ty - caretPos.y) * 0.36;
      caretPos.z += (caretPos.tz - caretPos.z) * 0.28;
      caretEl.style.transform = `translate3d(${caretPos.x.toFixed(1)}px, ${caretPos.y.toFixed(1)}px, ${caretPos.z.toFixed(1)}px)`;

      requestAnimationFrame(animate);
    }

    function startAnimationLoop() {
      if (animationRunning) return;
      animationRunning = true;
      lastFrameTime = performance.now();
      requestAnimationFrame(animate);
    }

    function restartAll() {
      isPlaying = true;
      btnPlay.textContent = '⏸ Pause';
      btnPlay.classList.add('active');
      if (useAudioSync) {
        bgAudio.currentTime = audioStartOffset;
        bgAudio.play().catch(() => {});
      }
      initStage();
      startAnimationLoop();
    }

    // HUD Event Listeners
    btnPlay.addEventListener('click', () => {
      if (phase === 'done') {
        restartAll();
        return;
      }
      isPlaying = !isPlaying;
      btnPlay.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
      btnPlay.classList.toggle('active', isPlaying);
      if (useAudioSync) {
        if (isPlaying) bgAudio.play().catch(() => {});
        else bgAudio.pause();
      }
    });

    btnRestart.addEventListener('click', restartAll);

    btnCamFollow.addEventListener('click', () => {
      cameraFollow = !cameraFollow;
      btnCamFollow.textContent = cameraFollow ? 'Camera: Follow' : 'Camera: Overview';
      btnCamFollow.classList.toggle('active', cameraFollow);
      updateCaretAndCameraTarget();
    });

    btnTiltMode.addEventListener('click', () => {
      tiltMode = tiltMode === 'alternating' ? 'once-left' : 'alternating';
      btnTiltMode.textContent = tiltMode === 'alternating' ? '3D Tilt: Alternating' : '3D Tilt: Once Left';
      updateCaretAndCameraTarget();
    });

    btnSpeed.addEventListener('click', () => {
      speedOptionIdx = (speedOptionIdx + 1) % SPEED_OPTIONS.length;
      lyricSpeed = SPEED_OPTIONS[speedOptionIdx];
      btnSpeed.textContent = `Speed: ${lyricSpeed.toFixed(2).replace(/\.00$/, '.0')}x`;
      showToast(`Lyric speed set to ${lyricSpeed}x`);
    });

    btnSfx.addEventListener('click', () => {
      sfxEnabled = !sfxEnabled;
      btnSfx.textContent = sfxEnabled ? '🔊 SFX: On' : '🔊 SFX: Off';
      btnSfx.classList.toggle('active', sfxEnabled);
      if (sfxEnabled) playKeySfx(false);
    });

    btnEdit.addEventListener('click', () => {
      inputCode.value = codeLines.join('\n');
      inputTerminal.value = terminalLines.join('\n');
      editModal.classList.add('open');
    });

    btnCloseModal.addEventListener('click', () => {
      editModal.classList.remove('open');
    });

    btnResetDefault.addEventListener('click', () => {
      inputCode.value = DEFAULT_CODE_LINES.join('\n');
      inputTerminal.value = DEFAULT_TERMINAL_LINES.join('\n');
    });

    btnApplyEdit.addEventListener('click', () => {
      const nextCode = inputCode.value.split('\n').filter(l => l.trim().length > 0);
      const nextTerm = inputTerminal.value.split('\n').filter(l => l.trim().length > 0);
      if (nextCode.length > 0) codeLines = nextCode;
      if (nextTerm.length > 0) terminalLines = nextTerm;
      editModal.classList.remove('open');
      restartAll();
      showToast('Lyrics updated!');
    });

    btnLoadMp3.addEventListener('click', () => mp3FileInput.click());

    const startWithSong = () => {
      if (hasStarted || startPending) return;
      if (bgAudio.error) {
        showToast('Browser tidak dapat memuat lagu.mp3. Periksa file dan lokasinya.');
        return;
      }

      startPending = true;
      const seekToCue = () => {
        audioStartOffset = bgAudio.duration > SONG_START_SECONDS_TARGET
          ? SONG_START_SECONDS_TARGET
          : 0;
        bgAudio.currentTime = audioStartOffset;
      };

      if (bgAudio.readyState >= 1) seekToCue();
      else bgAudio.addEventListener('loadedmetadata', seekToCue, { once: true });

      bgAudio.play().then(() => {
        hasStarted = true;
        startPending = false;
        useAudioSync = true;
        isPlaying = true;
        initStage();
        startAnimationLoop();
      }).catch(() => {
        startPending = false;
        showToast('Tidak dapat memutar lagu. Klik lagi untuk mencoba.');
      });
    };

    window.addEventListener('click', startWithSong);
    bgAudio.addEventListener('error', () => {
      showToast('Browser tidak dapat memuat lagu.mp3. Periksa file dan lokasinya.');
    }, { once: true });

    mp3FileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      bgAudio.src = url;
      bgAudio.addEventListener('loadedmetadata', () => {
        audioStartOffset = bgAudio.duration > SONG_START_SECONDS_TARGET ? SONG_START_SECONDS_TARGET : 0;
        bgAudio.currentTime = audioStartOffset;
        useAudioSync = true;
        bgAudio.play().then(() => {
          restartAll();
          showToast(`Synced to ${file.name} (${audioStartOffset > 0 ? '1:45' : '0:00'})`);
        }).catch(() => {
          showToast('Audio loaded — click Play to start');
        });
      }, { once: true });
      bgAudio.load();
    });

    window.addEventListener('resize', updateCaretAndCameraTarget);

    window.onload = function () {
      if (!hasStarted) initStage();
    };