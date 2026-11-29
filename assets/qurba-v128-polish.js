/* ==================== 1-TAP INSTANT LIGHT/DARK THEME TOGGLE (v1.2.7.5) ==================== */
(() => {
  function syncToggleBtn(btn) {
    if (!btn) return;
    const isDark = document.body.classList.contains('dark');
    btn.textContent = isDark ? '☀️' : '🌙';
    btn.title = isDark ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي';
    btn.setAttribute('aria-label', btn.title);
  }

  function wireInstantThemeToggle() {
    const orig = document.getElementById('themePaletteBtn');
    if (!orig) return;
    // Clone button to remove old modal-opening click listeners cleanly
    const btn = orig.cloneNode(true);
    btn.id = 'themePaletteBtn';
    btn.style.minWidth = '38px';
    btn.style.padding = '7px 11px';
    btn.style.fontSize = '16px';
    btn.style.lineHeight = '1';
    orig.parentNode.replaceChild(btn, orig);
    syncToggleBtn(btn);

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isDarkNow = document.body.classList.contains('dark');
      const nextTheme = isDarkNow ? 'emerald' : 'forest';
      const modal = document.getElementById('themeModal');
      if (modal) modal.classList.remove('show');

      if (typeof window.setTheme === 'function') {
        window.setTheme(nextTheme, true);
      } else {
        const hiddenBtn = document.getElementById('themeBtn');
        if (hiddenBtn) hiddenBtn.click();
        else document.body.classList.toggle('dark', !isDarkNow);
      }
      if (typeof window.__qurbaSyncLogos === 'function') {
        try { window.__qurbaSyncLogos(); } catch {}
      }
      syncToggleBtn(btn);
    });

    new MutationObserver(() => syncToggleBtn(btn)).observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  wireInstantThemeToggle();
})();


/* ==================== FIX DUPLICATE "سورة سُورَةُ" (WITH TASHKEEL) ON ANDROID & DESKTOP (v1.2.7.7) ==================== */
(() => {
  const T = '[\\u064B-\\u065F\\u0670\\u0640]*';
  const SURAH_WORD = 'س' + T + 'و' + T + 'ر' + T + '[ةه]' + T;
  const DUP_SURAH_RE = new RegExp('(?:' + SURAH_WORD + '\\s+)+(' + SURAH_WORD + ')', 'g');

  function cleanSurahText(str) {
    if (!str) return str;
    return str.replace(DUP_SURAH_RE, 'سورة');
  }

  function cleanElement(el) {
    if (!el) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue) {
        const cleaned = cleanSurahText(node.nodeValue);
        if (cleaned !== node.nodeValue) node.nodeValue = cleaned;
      }
    }
  }

  function cleanAllBookmarks() {
    ['quranBookmarkStatus', 'quranBookmarkResumeBtn', 'homeBookmark', 'resumeQuran'].forEach((id) => {
      cleanElement(document.getElementById(id));
    });
  }

  cleanAllBookmarks();
  const obs = new MutationObserver(() => cleanAllBookmarks());
  ['quranBookmarkStatus', 'quranBookmarkResumeBtn', 'homeBookmark', 'resumeQuran'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) obs.observe(el, { childList: true, subtree: true, characterData: true });
  });
  setTimeout(cleanAllBookmarks, 600);
  setTimeout(cleanAllBookmarks, 2000);
})();


/* ==================== EXACT SINGLE-FIRE ADHAN FIX (v1.2.7.8) ==================== */
(() => {
  const ADHAN_LOCK_KEY = 'qurba-adhan-last-played-v2';
  const TEN_MIN_MS = 10 * 60 * 1000;

  function getLastAdhanLock() {
    try { return JSON.parse(localStorage.getItem(ADHAN_LOCK_KEY) || '{}'); } catch { return {}; }
  }
  function setLastAdhanLock(key) {
    try {
      localStorage.setItem(ADHAN_LOCK_KEY, JSON.stringify({ key: String(key || ''), ts: Date.now() }));
    } catch {}
  }

  // 1) Wrap playAdhan so non-preview Adhan NEVER fires twice within 10 minutes
  if (typeof window.playAdhan === 'function' && !window.playAdhan.__qurbaDeduped) {
    const origPlayAdhan = window.playAdhan;
    const wrappedPlayAdhan = function (key = 'Dhuhr', preview = false, fromVoiceSelect = false) {
      if (!preview) {
        const hasNative = Boolean(window.Capacitor?.Plugins?.QurbaAdhan);
        if (hasNative) return; // Native QurbaAdhan AlarmManager handles exact playback on Android
        const lock = getLastAdhanLock();
        if (lock.ts && (Date.now() - lock.ts) < TEN_MIN_MS) {
          console.log('[Qurba Adhan] Suppressed duplicate playback within 10m window for:', key);
          return;
        }
        setLastAdhanLock(key);
      }
      return origPlayAdhan.call(this, key, preview, fromVoiceSelect);
    };
    wrappedPlayAdhan.__qurbaDeduped = true;
    window.playAdhan = wrappedPlayAdhan;
  }

  // 2) Fix ensureCapacitorExactAlarmPermissions bug (it returned {granted:false} on 2nd+ call!)
  let cachedExactGranted = null;
  async function safeEnsureExactAlarm(LN) {
    if (LN) {
      try {
        if (typeof LN.checkPermissions === 'function') {
          const p = await LN.checkPermissions();
          if (p?.display !== 'granted' && typeof LN.requestPermissions === 'function') {
            await LN.requestPermissions();
          }
        }
      } catch {}
    }
    const nativeAdhan = window.Capacitor?.Plugins?.QurbaAdhan;
    if (nativeAdhan && typeof nativeAdhan.requestExactAlarmPermission === 'function') {
      if (cachedExactGranted === true) return { ok: true };
      try {
        const res = await nativeAdhan.requestExactAlarmPermission();
        if (res && res.granted) {
          cachedExactGranted = true;
          return { ok: true };
        }
        return { ok: false, reason: 'exact_alarm_denied' };
      } catch {
        return { ok: false, reason: 'exact_alarm_error' };
      }
    }
    return { ok: true };
  }

  // 3) Override scheduleNativeApkAlarmsIfAvailable to:
  //    - Cancel ALL legacy/duplicate LocalNotifications prayer alerts
  //    - Properly reschedule native QurbaAdhan with fresh prayerTimes on EVERY city/voice/day update
  //    - Prevent rescheduling from re-triggering a prayer that already passed!
  async function fixedScheduleNativeAlarms() {
    if (window.__qurbaAdhanSchedulingV2) return;
    const nowTs = Date.now();
    if (window.__qurbaAdhanLastSchedV2 && (nowTs - window.__qurbaAdhanLastSchedV2) < 2500) return;
    window.__qurbaAdhanSchedulingV2 = true;
    window.__qurbaAdhanLastSchedV2 = nowTs;
    try {
      const nativeAdhan = window.Capacitor?.Plugins?.QurbaAdhan;
      const LN = window.Capacitor?.Plugins?.LocalNotifications || window.LocalNotifications;

      // Cancel any duplicate LocalNotifications prayer alerts so ONLY QurbaAdhan fires!
      if (LN && typeof LN.getPending === 'function') {
        try {
          const pending = await LN.getPending();
          const toCancel = (pending?.notifications || []).filter((n) => {
            const title = String(n.title || '');
            const id = Number(n.id);
            return (id >= 1 && id <= 10) || (id >= 1000 && id <= 2500) || id === 9999 ||
              title.includes('أذان') || title.includes('صلاة') || Boolean(n.extra?.prayer);
          });
          if (toCancel.length) {
            await LN.cancel({ notifications: toCancel.map((n) => ({ id: n.id })) });
          }
        } catch {}
      }

      if (!nativeAdhan || typeof nativeAdhan.scheduleDaily !== 'function') return;

      const perm = await safeEnsureExactAlarm(LN);
      if (!perm.ok) return;

      const pt = (typeof prayerTimes !== 'undefined' && prayerTimes && Object.keys(prayerTimes).length)
        ? prayerTimes
        : null;
      if (!pt) return;

      // Strip any stray non-5-prayer keys (like Sunrise/Midnight) & ensure clean HH:MM strings
      const cleanTimes = {};
      ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].forEach((k) => {
        if (pt[k]) cleanTimes[k] = String(pt[k]).replace(/\s*\(.*?\)\s*/g, '').trim();
      });
      if (!Object.keys(cleanTimes).length) return;

      const voice = typeof getSelectedMuezzinKey === 'function' ? getSelectedMuezzinKey() : 'mishary';
      const sig = JSON.stringify(cleanTimes) + '|' + voice + '|' + new Date().toDateString();
      if (window.__qurbaLastScheduledSig === sig) return; // Avoid redundant duplicate alarm registration
      window.__qurbaLastScheduledSig = sig;

      await nativeAdhan.scheduleDaily({ prayerTimes: cleanTimes, voice });
      console.log('[Qurba Adhan] Scheduled exact daily alarms cleanly:', cleanTimes, voice);
    } catch (err) {
      console.warn('[Qurba Adhan] Reschedule warning:', err);
    } finally {
      window.__qurbaAdhanSchedulingV2 = false;
    }
  }

  window.scheduleNativeApkAlarmsIfAvailable = fixedScheduleNativeAlarms;
  setTimeout(fixedScheduleNativeAlarms, 1200);
})();
