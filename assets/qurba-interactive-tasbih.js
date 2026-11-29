(() => {
  'use strict';

  const STORAGE_KEY = 'qurba-free-misbaha-v3';

  const DHIKR_LIST = [
    'سبحان الله',
    'الحمد لله',
    'الله أكبر',
    'أستغفر الله العظيم وأتوب إليه',
    'لا إله إلا الله وحده لا شريك له',
    'اللهم صلِّ وسلِّم على نبينا محمد',
    'سبحان الله وبحمده سبحان الله العظيم',
    'لا حول ولا قوة إلا بالله',
    'حسبي الله لا إله إلا هو عليه توكلت وهو رب العرش العظيم'
  ];

  // Theme-Mirrored Bead Palettes:
  // Dark Mode -> Warm Luminous Ivory / Cream Gold (Light Mode colors)
  // Light Mode -> Deep Royal Emerald Green (Dark Mode colors)
  const BEAD_FOR_DARK_MODE = {
    c1: '#fffef9',
    c2: '#eadfc5',
    c3: '#9e8c65',
    spec: '#ffffff',
    glow: '#f3d58d'
  };

  const BEAD_FOR_LIGHT_MODE = {
    c1: '#2e9c78',
    c2: '#0d5942',
    c3: '#05261c',
    spec: '#c8f7e6',
    glow: '#14825f'
  };

  const arNum = new Intl.NumberFormat('ar-EG', { useGrouping: false });

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        dhikr: DHIKR_LIST.includes(saved.dhikr) ? saved.dhikr : DHIKR_LIST[0],
        counts: (saved.counts && typeof saved.counts === 'object') ? saved.counts : {},
        soundOn: saved.soundOn !== false
      };
    } catch {
      return { dhikr: DHIKR_LIST[0], counts: {}, soundOn: true };
    }
  }

  function saveState(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch {}
  }

  // Offline tactile bead sound via Web Audio API
  let audioCtx = null;
  function playBeadClick(isMilestone) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = isMilestone ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isMilestone ? 680 : 560, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.08);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(isMilestone ? 0.14 : 0.10, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + (isMilestone ? 0.28 : 0.09));
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + (isMilestone ? 0.3 : 0.1));
    } catch {}
  }

  function initInteractiveTasbih() {
    const host = document.getElementById('tasbihCounterView');
    if (!host || host.dataset.qitReady === '10') return;
    host.dataset.qitReady = '10';

    host.querySelectorAll('.qit-shell, .qit-layout, .qit-full-stage').forEach((n) => n.remove());
    const legacyPanel = host.querySelector('.panel.tasbih');
    if (legacyPanel) legacyPanel.style.display = 'none';

    const tabCounter = document.querySelector('#tasbih .tasbihModeTab[data-tasbih-tab="counter"]');
    const tabRem = document.querySelector('#tasbih .tasbihModeTab[data-tasbih-tab="reminders"]');
    if (tabCounter && !tabCounter.textContent.includes('📿')) tabCounter.textContent = '📿 المسبحة الإلكترونية';
    if (tabRem && !tabRem.textContent.includes('🔔')) tabRem.textContent = '🔔 منظومة التذكير';

    const state = loadState();
    const getCount = () => Math.max(0, Number(state.counts[state.dhikr]) || 0);
    const setCount = (val) => { state.counts[state.dhikr] = Math.max(0, val); saveState(state); };

    const stageBox = document.createElement('div');
    stageBox.className = 'qit-full-stage';
    stageBox.innerHTML = `
      <div class="qit-top-bar">
        <div class="qit-dropdown" id="qitDhikrDropdown">
          <button type="button" class="qit-dropdown-trigger" id="qitDhikrTrigger">
            <span id="qitDhikrSelectedText"></span>
            <span aria-hidden="true">▾</span>
          </button>
          <div class="qit-dropdown-menu" id="qitDhikrMenu" role="listbox"></div>
        </div>
        <button type="button" class="qit-sound-btn" id="qitSoundBtn" title="صوت حبات السبحة" aria-label="تبديل الصوت">🔊</button>
      </div>

      <div class="qit-dhikr-banner">
        <h2 class="qit-dhikr-heading" id="qitDhikrHeading">سبحان الله</h2>
      </div>

      <div class="qit-canvas-wrap" id="qitCanvasWrap">
        <canvas id="qitCanvas"></canvas>
        <div class="qit-popup-layer" id="qitPopupLayer" aria-hidden="true"></div>
        <div class="qit-ring-counter" id="qitRingCounter">
          <span class="qit-counter-num" id="qitCountNum">٠</span>
        </div>
      </div>

      <div class="qit-bottom-actions">
        <button type="button" class="qit-reset-btn" id="qitResetBtn">↺ تصفير</button>
      </div>
    `;
    host.appendChild(stageBox);

    const canvasWrap = stageBox.querySelector('#qitCanvasWrap');
    const canvas = stageBox.querySelector('#qitCanvas');
    const ctx = canvas.getContext('2d');
    const dhikrTrigger = stageBox.querySelector('#qitDhikrTrigger');
    const dhikrSelectedText = stageBox.querySelector('#qitDhikrSelectedText');
    const dhikrMenu = stageBox.querySelector('#qitDhikrMenu');
    const dhikrHeading = stageBox.querySelector('#qitDhikrHeading');
    const soundBtn = stageBox.querySelector('#qitSoundBtn');
    const countNum = stageBox.querySelector('#qitCountNum');
    const popupLayer = stageBox.querySelector('#qitPopupLayer');
    const resetBtn = stageBox.querySelector('#qitResetBtn');

    // Populate custom Dhikr dropdown
    DHIKR_LIST.forEach((d) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qit-dropdown-item';
      btn.textContent = d;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.dhikr = d;
        dhikrMenu.classList.remove('open');
        saveState(state);
        syncUI();
      });
      dhikrMenu.appendChild(btn);
    });

    dhikrTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      dhikrMenu.classList.toggle('open');
    });
    document.addEventListener('click', () => dhikrMenu.classList.remove('open'));

    let W = 500, H = 440, dpr = 1;
    let targetAngle = 0;
    let currentAngle = 0;
    let pulseEnergy = 0;
    let tasselAngle = 0;
    let tasselVel = 0;
    let ripples = [];
    let particles = [];
    let rafId = null;

    function getRingMetrics() {
      const cx = W * 0.46;
      const cy = H * 0.50;
      const ringR = Math.min(W * 0.72, H * 0.84) * 0.42;
      const baseR = Math.max(8.5, Math.min(13.5, ringR * 0.072));
      return { cx, cy, ringR, baseR };
    }

    function isPointOnMisbaha(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const { cx, cy, ringR, baseR } = getRingMetrics();
      const dist = Math.hypot(x - cx, y - cy);
      return dist <= ringR + baseR * 2.2;
    }

    function syncUI() {
      dhikrSelectedText.textContent = state.dhikr;
      dhikrHeading.textContent = state.dhikr;
      countNum.textContent = arNum.format(getCount());
      soundBtn.textContent = state.soundOn ? '🔊' : '🔇';
      dhikrMenu.querySelectorAll('.qit-dropdown-item').forEach((item) => {
        item.classList.toggle('active', item.textContent === state.dhikr);
      });
    }

    function spawnTasbihPopup(countVal, isMilestone) {
      if (!popupLayer) return;
      // Keep max 3 active floating popups so rapid tapping stays super smooth
      while (popupLayer.children.length >= 3) popupLayer.firstChild.remove();
      const el = document.createElement('span');
      el.className = 'qit-tap-popup' + (isMilestone ? ' is-milestone' : '');
      const shortDhikr = state.dhikr.length > 22 ? state.dhikr.slice(0, 22) + '…' : state.dhikr;
      el.textContent = isMilestone
        ? `✦ ما شاء الله · ${arNum.format(countVal)} تسبيحة ✦`
        : `✦ ${shortDhikr} · +١`;
      popupLayer.appendChild(el);
      setTimeout(() => { try { el.remove(); } catch {} }, 980);
    }

    function triggerTasbih() {
      const next = getCount() + 1;
      setCount(next);
      syncUI();

      const isMilestone = next % 33 === 0;
      const isDark = document.body.classList.contains('dark');
      const mat = isDark ? BEAD_FOR_DARK_MODE : BEAD_FOR_LIGHT_MODE;

      targetAngle += (Math.PI * 2) / 33;
      pulseEnergy = 1;
      tasselVel += (Math.random() < 0.5 ? -1 : 1) * 0.055;

      countNum.classList.remove('is-pop');
      dhikrHeading.classList.remove('is-pop');
      void countNum.offsetWidth;
      countNum.classList.add('is-pop');
      dhikrHeading.classList.add('is-pop');
      setTimeout(() => {
        countNum.classList.remove('is-pop');
        dhikrHeading.classList.remove('is-pop');
      }, 145);

      const { cx, cy, ringR } = getRingMetrics();
      const topX = cx;
      const topY = cy - ringR;
      ripples.push({ x: topX, y: topY, r: 16, maxR: isMilestone ? 120 : 68, a: 0.9, color: mat.glow });
      if (isMilestone) {
        ripples.push({ x: cx, y: cy, r: ringR * 0.45, maxR: ringR * 1.25, a: 0.85, color: mat.glow });
      }

      const pCount = isMilestone ? 20 : 9;
      for (let i = 0; i < pCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        particles.push({
          x: topX + (Math.random() - 0.5) * 14,
          y: topY + (Math.random() - 0.5) * 14,
          vx: (cx - topX) * 0.03 + Math.cos(ang) * (1.2 + Math.random() * 1.8),
          vy: (cy - topY) * 0.04 + Math.sin(ang) * (1.2 + Math.random() * 1.8),
          a: 1,
          r: 2 + Math.random() * 2.4,
          color: i % 2 === 0 ? mat.glow : '#e8c46b'
        });
      }

      spawnTasbihPopup(next, isMilestone);
      if (state.soundOn) playBeadClick(isMilestone);
      if (navigator.vibrate) {
        try { navigator.vibrate(isMilestone ? 28 : 12); } catch {}
      }
    }

    // Click ONLY inside the circular Misbaha ring!
    canvas.addEventListener('click', (e) => {
      if (isPointOnMisbaha(e.clientX, e.clientY)) {
        triggerTasbih();
      }
    });

    canvas.addEventListener('mousemove', (e) => {
      canvas.style.cursor = isPointOnMisbaha(e.clientX, e.clientY) ? 'pointer' : 'default';
    });

    soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.soundOn = !state.soundOn;
      saveState(state);
      syncUI();
    });

    resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setCount(0);
      syncUI();
    });

    document.addEventListener('keydown', (e) => {
      const tasbihPage = document.getElementById('tasbih');
      if (!tasbihPage || !tasbihPage.classList.contains('active') || host.hidden) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        triggerTasbih();
      }
    });

    function resize() {
      const rect = canvasWrap.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = rect.width;
      H = rect.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }


    function drawCleanStaticIslamicPattern(cx, cy, innerR, progress, isDark, time) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.arc(0, 0, innerR - 1.5, 0, Math.PI * 2);
      ctx.clip();

      const lineMain = isDark ? 'rgba(231, 203, 128, 0.24)' : 'rgba(13, 92, 70, 0.22)';
      const lineFine = isDark ? 'rgba(231, 203, 128, 0.13)' : 'rgba(176, 132, 42, 0.22)';
      const dotGold  = isDark ? 'rgba(240, 213, 151, 0.55)' : 'rgba(176, 132, 42, 0.58)';

      // 1) STATIC Authentic 8-Pointed Islamic Star (Khatam / Rub el Hizb) — crisp & symmetrical
      const outerPts = 8;
      const rOuter = innerR * 0.80;
      const rInner = innerR * 0.56;
      ctx.strokeStyle = lineMain;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      for (let i = 0; i < outerPts * 2; i++) {
        const ang = (i * Math.PI) / outerPts - Math.PI / 2;
        const rad = i % 2 === 0 ? rOuter : rInner;
        const x = Math.cos(ang) * rad;
        const y = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      // 2) STATIC Delicate Pointed Mihrab Arches connecting the 8 outer vertices
      ctx.strokeStyle = lineFine;
      ctx.lineWidth = 1.0;
      for (let i = 0; i < outerPts; i++) {
        const a1 = (i * Math.PI * 2) / outerPts - Math.PI / 2;
        const a2 = ((i + 1) * Math.PI * 2) / outerPts - Math.PI / 2;
        const mid = (a1 + a2) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
        ctx.quadraticCurveTo(
          Math.cos(mid) * (innerR * 0.93),
          Math.sin(mid) * (innerR * 0.93),
          Math.cos(a2) * rOuter,
          Math.sin(a2) * rOuter
        );
        ctx.stroke();

        // Tiny gold jewel dot at each of the 8 star tips
        ctx.fillStyle = dotGold;
        ctx.beginPath();
        ctx.arc(Math.cos(a1) * (rOuter + 2.5), Math.sin(a1) * (rOuter + 2.5), 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3) STATIC Clean Inner Circle framing the counter cleanly (zero overlap behind digits!)
      ctx.strokeStyle = lineFine;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(0, 0, innerR * 0.55, 0, Math.PI * 2);
      ctx.stroke();

      // 4) ONLY ONE single gently rotating thin dashed halo ring around the outer rim
      ctx.save();
      ctx.rotate(time * 0.00022);
      ctx.strokeStyle = isDark ? 'rgba(240, 213, 151, 0.36)' : 'rgba(13, 107, 82, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, innerR * 0.91, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Clean solid progress arc on the same rim (advances with taps)
      if (progress > 0) {
        ctx.strokeStyle = isDark ? '#f0cf7b' : '#0d6b52';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.91, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawIslamicMandala(cx, cy, radius, progress, isDark, glowColor, time) {
      ctx.save();
      ctx.translate(cx, cy);

      const aura = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius * 1.15);
      aura.addColorStop(0, isDark ? glowColor + '26' : glowColor + '20');
      aura.addColorStop(0.65, isDark ? 'rgba(208,173,107,0.07)' : 'rgba(13,92,70,0.05)');
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
      ctx.fill();

      const rot = time * 0.00018;
      const scale = 0.90 + progress * 0.09 + pulseEnergy * 0.035;
      ctx.scale(scale, scale);

      const strokeCol = isDark ? 'rgba(240, 213, 151, 0.28)' : 'rgba(110, 20, 44, 0.22)';
      const fillCol = isDark ? 'rgba(240, 213, 151, 0.06)' : 'rgba(110, 20, 44, 0.05)';
      const sq = radius * 1.1;

      for (let k = 0; k < 2; k++) {
        ctx.save();
        ctx.rotate(rot + (k * Math.PI) / 4);
        ctx.beginPath();
        ctx.roundRect(-sq / 2, -sq / 2, sq, sq, 18);
        ctx.fillStyle = fillCol;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = strokeCol;
        ctx.stroke();
        ctx.restore();
      }

      // Blooming Progress Arc (per 33 cycle)
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.78, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.015, progress));
      ctx.strokeStyle = isDark ? '#f0cf7b' : '#8f1d3b';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.restore();
    }

    function drawBead3D(x, y, r, mat, isLit, isCrown) {
      ctx.save();
      if (isCrown) {
        const halo = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.4);
        halo.addColorStop(0, mat.glow + '77');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = isLit ? 1 : 0.45;
      const grad = ctx.createRadialGradient(x - r * 0.32, y - r * 0.34, r * 0.1, x, y, r);
      grad.addColorStop(0, mat.c1);
      grad.addColorStop(0.58, mat.c2);
      grad.addColorStop(1, mat.c3);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = mat.spec + (isCrown ? 'ee' : 'aa');
      ctx.beginPath();
      ctx.ellipse(x - r * 0.3, y - r * 0.32, r * 0.28, r * 0.16, -0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isCrown ? '#ffe8a8' : 'rgba(255,255,255,0.24)';
      ctx.lineWidth = isCrown ? 1.8 : 0.9;
      ctx.beginPath();
      ctx.arc(x, y, r - 0.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function drawLeafCharm(x, y, size, angle, col1, col2) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const lg = ctx.createLinearGradient(-size, 0, size, size * 2.1);
      lg.addColorStop(0, col1);
      lg.addColorStop(1, col2);
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(size * 1.05, size * 0.6, size * 0.95, size * 1.65, 0, size * 2.2);
      ctx.bezierCurveTo(-size * 0.95, size * 1.65, -size * 1.05, size * 0.6, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, size * 0.25);
      ctx.lineTo(0, size * 1.9);
      ctx.stroke();
      ctx.restore();
    }

    function drawMisbahaTassel(anchorX, anchorY, mat, isDark, time) {
      const ambient = Math.sin(time * 0.0026) * 0.11;
      tasselVel += (-tasselAngle * 0.062);
      tasselVel *= 0.90;
      tasselAngle += tasselVel;
      const sway = tasselAngle + ambient;

      const metalHi = isDark ? '#fff1c2' : '#f3d88e';
      const metalMid = isDark ? '#d9b25c' : '#b5862e';
      const metalLo = isDark ? '#7c5a18' : '#6c4c12';

      ctx.save();
      ctx.translate(anchorX, anchorY);
      ctx.rotate(sway);

      const bR = Math.max(7.2, Math.min(10.5, H * 0.022));
      let curY = 2;

      // 3 Stacked Matching 3D Beads separated by gleaming metallic spacer rings
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = metalMid;
        ctx.beginPath();
        ctx.arc(0, curY + 2, bR * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = metalHi;
        ctx.beginPath();
        ctx.arc(-bR * 0.1, curY + 1.4, bR * 0.13, 0, Math.PI * 2);
        ctx.fill();

        curY += bR + 3.5;
        drawBead3D(0, curY, bR, mat, true, false);
        curY += bR + 1.5;
      }

      // Connector loop ring
      ctx.strokeStyle = metalMid;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, curY + 3, 3.2, 0, Math.PI * 2);
      ctx.stroke();
      curY += 7;

      // Ornate Metallic Crown Bead + Engraved Bell Cap
      const crownGrad = ctx.createRadialGradient(-1.5, curY + 2, 0.5, 0, curY + 4, 5.2);
      crownGrad.addColorStop(0, metalHi);
      crownGrad.addColorStop(0.6, metalMid);
      crownGrad.addColorStop(1, metalLo);
      ctx.fillStyle = crownGrad;
      ctx.beginPath();
      ctx.arc(0, curY + 4, 4.8, 0, Math.PI * 2);
      ctx.fill();
      curY += 8;

      const capH = 14;
      const capGrad = ctx.createLinearGradient(-8, curY, 8, curY + capH);
      capGrad.addColorStop(0, metalLo);
      capGrad.addColorStop(0.45, metalHi);
      capGrad.addColorStop(1, metalLo);
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.moveTo(-4, curY);
      ctx.lineTo(4, curY);
      ctx.bezierCurveTo(7, curY + 5, 8.5, curY + 10, 8.5, curY + capH);
      ctx.lineTo(-8.5, curY + capH);
      ctx.bezierCurveTo(-8.5, curY + 10, -7, curY + 5, -4, curY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = metalHi;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = isDark ? 'rgba(13,92,70,0.65)' : 'rgba(11,56,47,0.45)';
      ctx.fillRect(-7.2, curY + capH - 3.5, 14.4, 2.2);
      curY += capH;

      // 6 Cascading Metallic Chains ending in Engraved Leaf & Droplet Charms
      const chains = [
        { ox: -6.0, len: 42, charm: 'drop' },
        { ox: -3.6, len: 54, charm: 'leaf' },
        { ox: -1.2, len: 62, charm: 'leafBig' },
        { ox:  1.2, len: 58, charm: 'drop' },
        { ox:  3.6, len: 49, charm: 'leaf' },
        { ox:  6.0, len: 39, charm: 'drop' }
      ];
      const lenScale = Math.max(0.82, Math.min(1.18, H / 440));

      chains.forEach((ch, idx) => {
        const cLen = ch.len * lenScale;
        const flutter = Math.sin(time * 0.0028 + idx * 0.9) * 1.8;
        const endX = ch.ox * 1.45 + flutter;
        const endY = curY + cLen;

        ctx.strokeStyle = idx % 2 === 0 ? metalHi : metalMid;
        ctx.lineWidth = 1.45;
        ctx.setLineDash([2.2, 1.5]);
        ctx.beginPath();
        ctx.moveTo(ch.ox, curY);
        ctx.quadraticCurveTo(ch.ox * 1.15 + flutter * 0.5, curY + cLen * 0.5, endX, endY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (ch.charm === 'leafBig') {
          drawLeafCharm(endX, endY, 6.4, flutter * 0.04, metalHi, metalMid);
        } else if (ch.charm === 'leaf') {
          drawLeafCharm(endX, endY, 4.6, flutter * 0.05, metalHi, metalMid);
        } else {
          ctx.fillStyle = metalHi;
          ctx.beginPath();
          ctx.arc(endX, endY + 2.5, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      ctx.restore();
    }

    function frame(ts) {
      if (!canvas.isConnected) { rafId = 0; return; }
      const tasbihPage = document.getElementById('tasbih');
      if (document.hidden || !tasbihPage || !tasbihPage.classList.contains('active') || host.hidden) {
        rafId = null;
        return;
      }
      if (!W || !H) resize();

      const isDark = document.body.classList.contains('dark');
      const mat = isDark ? BEAD_FOR_DARK_MODE : BEAD_FOR_LIGHT_MODE;
      const count = getCount();
      const progress = (count % 33) / 33 || (count > 0 ? 1 : 0);

      // Keep outer canvas completely transparent so the light-emerald container is 100% uniform!
      ctx.clearRect(0, 0, W, H);

      currentAngle += (targetAngle - currentAngle) * 0.18;
      pulseEnergy *= 0.88;

      const { cx, cy, ringR, baseR } = getRingMetrics();

      // Deep dark-emerald filled circle strictly INSIDE the Misbaha ring
      ctx.save();
      const innerR = Math.max(20, ringR - baseR * 0.35);
      const discGrad = ctx.createRadialGradient(cx, cy - innerR * 0.15, innerR * 0.1, cx, cy, innerR);
      if (isDark) {
        discGrad.addColorStop(0, '#104738');
        discGrad.addColorStop(0.68, '#092f25');
        discGrad.addColorStop(1, '#06211a');
      } else {
        discGrad.addColorStop(0, '#f3f9f6');
        discGrad.addColorStop(0.68, '#e3f0e9');
        discGrad.addColorStop(1, '#d2e5db');
      }
      ctx.fillStyle = discGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawCleanStaticIslamicPattern(cx, cy, innerR, progress, isDark, ts);

      // Golden Silk Cord Circle
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(240, 213, 151, 0.45)' : 'rgba(13, 92, 70, 0.28)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Crown Ring at 12 o'clock
      ctx.strokeStyle = mat.glow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy - ringR, Math.max(15, ringR * 0.11), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 33 Orbital 3D Beads
      const totalBeads = 33;
      const activeCount = count % 33 || (count > 0 ? 33 : 0);
      for (let i = 0; i < totalBeads; i++) {
        const ang = -Math.PI / 2 + (i / totalBeads) * Math.PI * 2 + currentAngle;
        const bx = cx + Math.cos(ang) * ringR;
        const by = cy + Math.sin(ang) * ringR;
        const normAng = Math.atan2(Math.sin(ang + Math.PI / 2), Math.cos(ang + Math.PI / 2));
        const isCrown = Math.abs(normAng) < (Math.PI / totalBeads);
        const isLit = i <= activeCount || isCrown;
        drawBead3D(bx, by, isCrown ? baseR * 1.38 : baseR, mat, isLit, isCrown);
      }

      // Right-Side Swaying Misbaha Tail (always visibly moving!)
      const tailAnchorX = cx + ringR * 0.94;
      const tailAnchorY = cy + ringR * 0.28;
      drawMisbahaTassel(tailAnchorX, tailAnchorY, mat, isDark, ts);

      // Ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 2.6;
        rp.a *= 0.91;
        if (rp.a < 0.02 || rp.r > rp.maxR) { ripples.splice(i, 1); continue; }
        ctx.save();
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = rp.a;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.a -= 0.028;
        if (pt.a <= 0) { particles.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = pt.a;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(frame);
    }

    function startLoopIfVisible() {
      const tasbihPage = document.getElementById('tasbih');
      if (!document.hidden && tasbihPage && tasbihPage.classList.contains('active') && !host.hidden) {
        resize();
        if (!rafId) rafId = requestAnimationFrame(frame);
      }
    }

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', startLoopIfVisible);
    const tasbihSec = document.getElementById('tasbih');
    if (tasbihSec) {
      new MutationObserver(startLoopIfVisible).observe(tasbihSec, { attributes: true, attributeFilter: ['class'] });
    }
    new MutationObserver(startLoopIfVisible).observe(host, { attributes: true, attributeFilter: ['hidden'] });

    // Set clean compact label on Quran "استكمل" button
    const qResumeSpan = document.querySelector('#quranBookmarkResumeBtn > span:first-child');
    if (qResumeSpan) qResumeSpan.textContent = '📖 استكمل ·';

    syncUI();
    setTimeout(startLoopIfVisible, 120);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInteractiveTasbih, { once: true });
  } else {
    initInteractiveTasbih();
  }
})();
