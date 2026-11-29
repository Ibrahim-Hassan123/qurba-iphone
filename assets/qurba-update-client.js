(() => {
  'use strict';

  const API = 'https://qurba-content-updates.cozyowl513.chatgpt.site/api/v1';
  const DOWNLOAD_PAGE = 'https://qurba.cozyowl513.chatgpt.site';
  const CONTENT_CACHE_KEY = 'qurba-seasonal-content-v1';
  const VERSION_CACHE_KEY = 'qurba-seasonal-content-version';
  const INSTALL_ID_KEY = 'qurba-installation-id-v1';
  const OTA_ITEM_CATEGORY = '__QURBA_OTA_MODULE__';
  const OTA_HOTFIX_CATEGORY = '__QURBA_OTA_HOTFIX__';
  const UPDATE_INTERVAL_MS = 120_000;
  const UPDATE_TIMEOUT_MS = 12_000;
  const MIN_UPDATE_SPACING_MS = 5_000;
  const isDesktop = Boolean((window.process && window.process.versions && window.process.versions.electron) || document.documentElement.dataset.qurbaPlatform === 'desktop');
  const isAndroid = Boolean(window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'android');
  const isIos = Boolean(window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'ios');
  const platform = isDesktop ? 'desktop' : (isAndroid ? 'android' : (isIos ? 'ios' : 'web'));
  const metaVersion = document.querySelector('meta[name="qurba-app-version"]')?.content || '';
  let pendingContent = null;
  let pendingBinary = null;
  let modal = null;
  let presentedContentVersion = '';
  let presentedBinaryVersion = '';
  let isCheckingUpdates = false;
  let lastUpdateCheckAt = -Infinity;
  let lastAppliedHotfixJsVersion = '';

  function getInstallationId() {
    try {
      let id = localStorage.getItem(INSTALL_ID_KEY) || '';
      if (!/^[a-f0-9]{32}$/i.test(id)) {
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        id = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(INSTALL_ID_KEY, id);
      }
      return id;
    } catch { return ''; }
  }

  async function sendUsageHeartbeat() {
    if (!platform || platform === 'web' || !navigator.onLine || document.visibilityState !== 'visible') return;
    const installationId = getInstallationId();
    if (!installationId) return;
    try {
      await fetch(API + '/analytics/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installationId, platform, version: await currentVersion() }),
        keepalive: true,
      });
    } catch {}
  }

  function compareVersions(left, right) {
    const a = String(left || '').replace(/[^0-9.]/g, '.').split('.').filter(Boolean).map((part) => Number.parseInt(part, 10) || 0);
    const b = String(right || '').replace(/[^0-9.]/g, '.').split('.').filter(Boolean).map((part) => Number.parseInt(part, 10) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const diff = (a[i] || 0) - (b[i] || 0);
      if (diff) return diff;
    }
    return 0;
  }

  async function sha256Hex(bytes) {
    if (window.crypto?.subtle) {
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
    }
    if (isDesktop && typeof window.require === 'function') {
      const nodeCrypto = window.require('crypto');
      const NodeBuffer = window.require('buffer').Buffer;
      return nodeCrypto.createHash('sha256').update(NodeBuffer.from(bytes)).digest('hex');
    }
    throw new Error('الجهاز لا يدعم التحقق من سلامة المحتوى');
  }

  function addStyles() {
    if (document.getElementById('qurba-update-client-style')) return;
    const style = document.createElement('style');
    style.id = 'qurba-update-client-style';
    style.textContent = `
      .qurbaUpdateBox{width:min(480px,100%);max-height:min(82vh,720px);overflow:auto;padding:22px!important;border:1px solid var(--gold);background:var(--card);color:var(--ink);box-shadow:0 24px 70px #0005;animation:qurbaUpdateEnter .28s cubic-bezier(.2,.75,.25,1) both}
      .qurbaUpdateBox h3{margin:0 0 8px;font-size:20px;color:var(--green-text,var(--green))}
      .qurbaUpdateBox p{line-height:1.8;white-space:pre-line}
      .qurbaUpdateActions{display:grid;gap:8px;margin-top:16px}
      .qurbaUpdateActions .soft{width:100%;margin:0;min-height:44px}
      .qurbaUpdateActions button[hidden]{display:none!important}
      .qurbaUpdatePanel{margin-top:16px!important;text-align:right!important}
      .qurbaUpdatePanel h3{margin:0 0 10px}
      .qurbaUpdateItem{margin:8px 0;padding:13px 14px;border:1px solid var(--line);border-radius:13px;background:var(--soft);line-height:1.9;overflow-wrap:anywhere}
      .qurbaUpdateItem h4{margin:0 0 5px;font-size:16px;color:var(--green-text,var(--green))}
      .qurbaUpdateItem p{white-space:pre-wrap;margin:0;font-size:15px;line-height:1.9}
      .qurbaUpdateItem small{display:block;margin-top:6px;color:var(--muted)}
      .qurbaOtaOverlay{display:none;position:fixed;inset:0;z-index:9998;background:rgba(4,16,13,.88);backdrop-filter:blur(8px);padding:16px;overflow-y:auto;direction:rtl}
      .qurbaOtaOverlay.open{display:block}
      .qurbaOtaCard{max-width:960px;margin:18px auto 76px;background:var(--card,#0e2e26);color:var(--ink,#f6f0e2);border:1px solid var(--gold,#d0ad6b);border-radius:20px;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
      .qurbaOtaHead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:12px;margin-bottom:14px;border-bottom:1px solid var(--line,rgba(208,173,107,.25))}
      .qurbaOtaHead h2{margin:0;font-size:19px;color:var(--green-text,var(--ink))}
      .qurbaOtaClose{border:1px solid var(--gold,#d0ad6b);background:var(--soft,rgba(208,173,107,.14));color:var(--ink,inherit);padding:6px 14px;border-radius:10px;cursor:pointer;font-weight:700;font-family:inherit}
      @keyframes qurbaUpdateEnter{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
      @media(prefers-reduced-motion:reduce){.qurbaUpdateBox{animation:none}}
    `;
    document.head.appendChild(style);
  }

  async function decodeGzipBase64Json(b64) {
    const binStr = atob(b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    if (typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([bytes]).stream().pipeThrough(ds);
      const text = await new Response(stream).text();
      return JSON.parse(text);
    }
    if (isDesktop && typeof window.require === 'function') {
      const zlib = window.require('zlib');
      const NodeBuffer = window.require('buffer').Buffer;
      const text = zlib.gunzipSync(NodeBuffer.from(bytes)).toString('utf8');
      return JSON.parse(text);
    }
    return null;
  }

  async function extractModulesAndHotfix(bundle) {
    const modules = [];
    const seenIds = new Set();
    let hotfix = bundle && bundle.hotfix ? bundle.hotfix : null;

    const addMod = (m) => {
      if (m && m.id && !seenIds.has(m.id)) {
        seenIds.add(m.id);
        modules.push(m);
      }
    };

    if (Array.isArray(bundle?.modules)) {
      bundle.modules.forEach(addMod);
    }

    if (Array.isArray(bundle?.items)) {
      const gzParts = [];
      bundle.items.forEach((item) => {
        if (!item || !item.text) return;
        if (item.category === 'OTA-PART') {
          const order = Number.parseInt(String(item.title || '0').split('/')[0], 10) || 0;
          gzParts.push({ order, text: String(item.text).trim() });
        } else if (item.category === OTA_ITEM_CATEGORY) {
          try { addMod(JSON.parse(item.text)); } catch {}
        } else if (item.category === OTA_HOTFIX_CATEGORY && !hotfix) {
          try { hotfix = JSON.parse(item.text); } catch {}
        }
      });

      if (gzParts.length > 0) {
        gzParts.sort((a, b) => a.order - b.order);
        try {
          const decoded = await decodeGzipBase64Json(gzParts.map((p) => p.text).join(''));
          if (decoded && Array.isArray(decoded.modules)) decoded.modules.forEach(addMod);
          if (decoded && decoded.hotfix && !hotfix) hotfix = decoded.hotfix;
        } catch (err) {
          console.warn('[Qurba OTA] Failed to decode OTA-PART chunks:', err);
        }
      }
    }
    return { modules, hotfix };
  }

  function applyOtaHotfix(hotfix, version) {
    let styleEl = document.getElementById('qurba-ota-hotfix-css');
    if (hotfix && typeof hotfix.css === 'string' && hotfix.css.trim()) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'qurba-ota-hotfix-css';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = hotfix.css;
    } else if (styleEl) {
      styleEl.remove();
    }

    if (hotfix && typeof hotfix.js === 'string' && hotfix.js.trim()) {
      const verKey = String(version || 'ota');
      if (lastAppliedHotfixJsVersion !== verKey) {
        lastAppliedHotfixJsVersion = verKey;
        try {
          const fn = new Function('appVersion', 'platform', hotfix.js);
          fn(metaVersion, platform);
        } catch (err) {
          console.warn('[Qurba OTA] Hotfix JS error:', err);
        }
      }
    }
  }

  function applyOtaModules(modules) {
    document.querySelectorAll('[data-qurba-ota-node="1"]').forEach((el) => el.remove());
    if (!modules.length) return;
    addStyles();

    const desktopNav = document.querySelector('header.top > nav.nav, header > nav.nav, nav.nav');
    const moreMenu = document.getElementById('qurbaMoreNavigation');
    const bottomNav = document.getElementById('bottomNav');

    modules.forEach((mod) => {
      if (!mod || !mod.id || !mod.title) return;
      const safeId = 'qurba-ota-' + String(mod.id).replace(/[^a-zA-Z0-9_-]/g, '-');

      if (mod.css && String(mod.css).trim()) {
        const styleEl = document.createElement('style');
        styleEl.id = safeId + '-style';
        styleEl.setAttribute('data-qurba-ota-node', '1');
        styleEl.textContent = String(mod.css);
        document.head.appendChild(styleEl);
      }

      const overlay = document.createElement('div');
      overlay.id = safeId + '-overlay';
      overlay.className = 'qurbaOtaOverlay';
      overlay.setAttribute('data-qurba-ota-node', '1');
      overlay.innerHTML =
        '<div class="qurbaOtaCard">' +
        '  <div class="qurbaOtaHead">' +
        '    <h2>' + (mod.icon || '✨') + ' ' + String(mod.title).replace(/</g, '&lt;') + '</h2>' +
        '    <button type="button" class="qurbaOtaClose" data-ota-close>إغلاق</button>' +
        '  </div>' +
        '  <div class="qurbaOtaBody"></div>' +
        '</div>';
      document.body.appendChild(overlay);

      const bodyEl = overlay.querySelector('.qurbaOtaBody');
      bodyEl.innerHTML = String(mod.html || '');
      overlay.querySelector('[data-ota-close]').addEventListener('click', () => overlay.classList.remove('open'));
      overlay.addEventListener('click', (ev) => { if (ev.target === overlay) overlay.classList.remove('open'); });

      let scriptRan = false;
      const openMod = () => {
        if (window.qurbaMoreNavigation && typeof window.qurbaMoreNavigation.close === 'function') {
          window.qurbaMoreNavigation.close(false);
        }
        overlay.classList.add('open');
        if (mod.js && String(mod.js).trim() && !scriptRan) {
          scriptRan = true;
          try {
            const runner = new Function('container', 'closeModal', String(mod.js));
            runner(bodyEl, () => overlay.classList.remove('open'));
          } catch (err) {
            console.warn('[Qurba OTA] Module script error:', err);
          }
        }
      };

      // A) Always inject into Desktop Top Navigation Bar (`header.top > nav.nav`)
      if (desktopNav) {
        const topBtn = document.createElement('button');
        topBtn.type = 'button';
        topBtn.id = safeId + '-desktop-btn';
        topBtn.setAttribute('data-qurba-ota-node', '1');
        topBtn.textContent = (mod.icon || '✨') + ' ' + mod.title;
        topBtn.addEventListener('click', openMod);
        const reviewsBtn = desktopNav.querySelector('#topNavReviewsBtn');
        if (reviewsBtn && reviewsBtn.parentElement === desktopNav) {
          desktopNav.insertBefore(topBtn, reviewsBtn);
        } else {
          desktopNav.appendChild(topBtn);
        }
      }

      // B) Also inject into Mobile Navigation (`#qurbaMoreNavigation` or `#bottomNav`)
      if (mod.placement === 'top' && bottomNav) {
        const mobTopBtn = document.createElement('button');
        mobTopBtn.type = 'button';
        mobTopBtn.id = safeId + '-mobile-top-btn';
        mobTopBtn.setAttribute('data-qurba-ota-node', '1');
        mobTopBtn.innerHTML = '<span>' + (mod.icon || '✨') + '</span>' + String(mod.title).replace(/</g, '&lt;');
        mobTopBtn.addEventListener('click', openMod);
        const moreBtn = document.getElementById('bottomNavMoreBtn');
        if (moreBtn && moreBtn.parentElement === bottomNav) {
          bottomNav.insertBefore(mobTopBtn, moreBtn);
        } else {
          bottomNav.appendChild(mobTopBtn);
        }
      } else if (moreMenu) {
        const moreItem = document.createElement('button');
        moreItem.type = 'button';
        moreItem.id = safeId + '-more-btn';
        moreItem.setAttribute('data-qurba-ota-node', '1');
        moreItem.innerHTML = '<span>' + (mod.icon || '✨') + '</span>' + String(mod.title).replace(/</g, '&lt;');
        moreItem.addEventListener('click', openMod);
        moreMenu.appendChild(moreItem);
      }
    });
  }

  async function renderBundle(bundle) {
    if (!bundle || typeof bundle !== 'object') return;
    if (Array.isArray(bundle.targets) && bundle.targets.length && platform !== 'web' && !bundle.targets.includes(platform)) return;

    const { modules, hotfix } = await extractModulesAndHotfix(bundle);
    applyOtaHotfix(hotfix, bundle.version);
    applyOtaModules(modules);

    // Render normal (non-internal) seasonal items inside #zaad
    const visibleItems = Array.isArray(bundle.items)
      ? bundle.items.filter((i) => i && i.category !== 'OTA-PART' && i.category !== OTA_ITEM_CATEGORY && i.category !== OTA_HOTFIX_CATEGORY)
      : [];

    if (visibleItems.length > 0) {
      const zaadPage = document.getElementById('zaad');
      if (zaadPage) {
        addStyles();
        let panel = document.getElementById('qurbaRemoteSeasonalPanel');
        if (!panel) {
          panel = document.createElement('article');
          panel.id = 'qurbaRemoteSeasonalPanel';
          panel.className = 'panel qurbaUpdatePanel';
          zaadPage.appendChild(panel);
        }
        panel.replaceChildren();
        const heading = document.createElement('h3');
        heading.textContent = bundle.title || 'محتوى قُربى الجديد';
        panel.appendChild(heading);
        if (bundle.season) {
          const season = document.createElement('p');
          season.className = 'muted';
          season.textContent = bundle.season;
          panel.appendChild(season);
        }
        for (const item of visibleItems) {
          const card = document.createElement('article');
          card.className = 'qurbaUpdateItem';
          if (item.category) {
            const category = document.createElement('span');
            category.className = 'pill';
            category.textContent = item.category;
            card.appendChild(category);
          }
          const title = document.createElement('h4');
          title.textContent = item.title || '';
          const text = document.createElement('p');
          text.textContent = item.text || '';
          card.append(title, text);
          if (item.source) {
            const source = document.createElement('small');
            source.textContent = 'المصدر: ' + item.source;
            card.appendChild(source);
          }
          panel.appendChild(card);
        }
        panel.hidden = false;
      }
    }
  }

  function loadCachedBundle() {
    try {
      const saved = localStorage.getItem(CONTENT_CACHE_KEY);
      if (saved) renderBundle(JSON.parse(saved));
    } catch {}
  }

  function ensureModal() {
    if (modal) return modal;
    addStyles();
    modal = document.createElement('div');
    modal.id = 'qurbaContentUpdateModal';
    modal.className = 'modal';
    modal.setAttribute('role', 'presentation');
    modal.innerHTML = '<section class="modalBox qurbaUpdateBox" role="dialog" aria-modal="true" aria-labelledby="qurbaUpdateTitle"><div class="pill">تحديث</div><h3 id="qurbaUpdateTitle">يتوفر الآن تحديث جديد</h3><p id="qurbaUpdateDescription" class="muted"></p><div class="qurbaUpdateActions"><button class="soft" id="qurbaApplyContent" type="button">تحديث</button><button class="soft secondary" id="qurbaOpenAppUpdate" type="button">تحميل إصدار التطبيق</button><button class="soft secondary" id="qurbaLaterUpdate" type="button">لاحقًا</button></div><p id="qurbaUpdateStatus" class="muted" aria-live="polite"></p></section>';
    document.body.appendChild(modal);
    modal.querySelector('#qurbaLaterUpdate').addEventListener('click', () => modal.classList.remove('show'));
    modal.addEventListener('click', (event) => { if (event.target === modal) modal.classList.remove('show'); });
    modal.querySelector('#qurbaApplyContent').addEventListener('click', applyContentUpdate);
    modal.querySelector('#qurbaOpenAppUpdate').addEventListener('click', openDownloadPage);
    return modal;
  }

  function refreshPrompt() {
    const contentVersion = pendingContent?.version || '';
    const binaryVersion = pendingBinary?.version || '';
    const hasNewUpdate = (contentVersion && contentVersion !== presentedContentVersion) ||
      (binaryVersion && binaryVersion !== presentedBinaryVersion);
    presentedContentVersion = contentVersion;
    presentedBinaryVersion = binaryVersion;
    if (!pendingContent && !pendingBinary) {
      if (modal) modal.classList.remove('show');
      return;
    }
    const alreadyVisible = modal?.classList.contains('show');
    if (!hasNewUpdate && !alreadyVisible) return;
    const dialog = ensureModal();
    const description = dialog.querySelector('#qurbaUpdateDescription');
    const contentButton = dialog.querySelector('#qurbaApplyContent');
    const binaryButton = dialog.querySelector('#qurbaOpenAppUpdate');
    description.textContent = '';
    description.style.display = 'none';
    contentButton.hidden = !pendingContent;
    contentButton.textContent = 'تحديث';
    binaryButton.hidden = !pendingBinary;
    binaryButton.textContent = isDesktop ? 'فتح صفحة تنزيل الديسكتوب' : 'فتح صفحة تنزيل APK';
    if (!alreadyVisible) dialog.querySelector('#qurbaUpdateStatus').textContent = '';
    dialog.classList.add('show');
  }

  async function applyContentUpdate() {
    if (!pendingContent) return;
    const update = pendingContent;
    const dialog = ensureModal();
    const button = dialog.querySelector('#qurbaApplyContent');
    const status = dialog.querySelector('#qurbaUpdateStatus');
    button.disabled = true;
    status.textContent = 'جارٍ التحديث…';
    try {
      const response = await fetch(update.bundleUrl + '?check=' + Date.now(), { cache: 'no-store' });
      if (!response.ok) throw new Error('تعذر تنزيل حزمة التحديث الفوري');
      const bytes = await response.arrayBuffer();
      const actualHash = await sha256Hex(bytes);
      if (actualHash !== update.sha256) throw new Error('فشل التحقق من سلامة حزمة التحديث');
      const raw = new TextDecoder().decode(bytes);
      const bundle = JSON.parse(raw);
      const hasPayload = Array.isArray(bundle.items) || Array.isArray(bundle.modules) || Boolean(bundle.hotfix);
      if (bundle.version !== update.version || !hasPayload) throw new Error('صيغة حزمة التحديث غير صالحة');
      localStorage.setItem(CONTENT_CACHE_KEY, raw);
      localStorage.setItem(VERSION_CACHE_KEY, bundle.version);
      await renderBundle(bundle);
      if (pendingContent?.version === update.version) pendingContent = null;
      status.textContent = 'تم التحديث بنجاح';
      setTimeout(refreshPrompt, 1100);
    } catch (error) {
      status.textContent = error.message || 'تعذر تطبيق التحديث الآن.';
    } finally {
      button.disabled = false;
    }
  }

  async function openDownloadPage() {
    if (isDesktop && typeof window.require === 'function') {
      try {
        const opened = await window.require('electron').ipcRenderer.invoke('qurba:open-download-page');
        if (opened) return;
      } catch {}
      const status = ensureModal().querySelector('#qurbaUpdateStatus');
      status.textContent = 'تعذر فتح صفحة التحميل. افتحها من المتصفح وحاول مرة أخرى.';
      return;
    }
    if (isAndroid && window.Capacitor?.Plugins?.Browser?.open) {
      try { await window.Capacitor.Plugins.Browser.open({ url: DOWNLOAD_PAGE }); return; } catch {}
    }
    window.open(DOWNLOAD_PAGE, '_blank', 'noopener');
  }

  async function currentVersion() {
    if (isDesktop && typeof window.require === 'function') {
      try {
        const version = await window.require('electron').ipcRenderer.invoke('qurba:get-app-version');
        if (version) return version;
      } catch {}
    }
    return metaVersion;
  }

  async function fetchManifest(path) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPDATE_TIMEOUT_MS);
    try {
      const response = await fetch(API + path + '?check=' + Date.now(), { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Update manifest request failed');
      const manifest = await response.json();
      if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('Invalid update manifest');
      return manifest;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function checkContentUpdate() {
    const manifest = await fetchManifest('/content/manifest');
    const savedVersion = localStorage.getItem(VERSION_CACHE_KEY) || metaVersion || '1.2.8';
    pendingContent = manifest.available && manifest.bundleUrl && manifest.sha256 &&
      compareVersions(manifest.version, savedVersion) > 0 ? manifest : null;
    refreshPrompt();
  }

  async function checkBinaryUpdate() {
    const manifest = await fetchManifest('/releases/manifest');
    if (!Object.prototype.hasOwnProperty.call(manifest, platform)) throw new Error('Missing platform in update manifest');
    const latest = manifest[platform];
    const installed = await currentVersion();
    pendingBinary = latest?.version && installed && compareVersions(latest.version, installed) > 0 ? latest : null;
    refreshPrompt();
  }

  async function checkUpdates() {
    const now = Date.now();
    if (!navigator.onLine || document.visibilityState !== 'visible' || isCheckingUpdates ||
      now - lastUpdateCheckAt < MIN_UPDATE_SPACING_MS) return;
    isCheckingUpdates = true;
    lastUpdateCheckAt = now;
    try {
      const checks = [checkContentUpdate()];
      if (platform && platform !== 'web') checks.push(checkBinaryUpdate());
      await Promise.allSettled(checks);
    } finally {
      isCheckingUpdates = false;
    }
  }

  function refreshWhileActive() {
    checkUpdates();
    sendUsageHeartbeat();
  }

  function start() {
    loadCachedBundle();
    setTimeout(refreshWhileActive, 1200);
    setInterval(refreshWhileActive, UPDATE_INTERVAL_MS);
    window.addEventListener('online', refreshWhileActive);
    document.addEventListener('visibilitychange', refreshWhileActive);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
