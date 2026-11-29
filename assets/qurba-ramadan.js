(function () {
  'use strict';

  const endpoint = 'https://qurba-content-updates.cozyowl513.chatgpt.site/api/v1/ramadan-settings';
  const defaultStart = Date.parse('2027-02-07T15:38:00.000Z');
  const scheduleKey = 'qurba_ramadan_starts_at';
  const modeKey = 'qurba_ramadan_mode';
  const page = document.getElementById('ramadan');
  const content = document.getElementById('ramadanContent');
  const backdrop = document.getElementById('ramadanLockedBackdrop');
  const dialog = document.getElementById('ramadanCountdownModal');
  const countdownDate = document.getElementById('ramadanCountdownDate');
  const buttons = document.querySelectorAll('[data-ramadan-tab]');
  const boxes = [...page.querySelectorAll('[data-ramadan-task]')];
  const units = ['days', 'hours', 'minutes', 'seconds'].map(unit => dialog.querySelector(`[data-countdown="${unit}"]`));
  const cardData = window.qurbaRamadanContent;
  const number = new Intl.NumberFormat('ar-EG', { useGrouping: false });
  const twoDigits = new Intl.NumberFormat('ar-EG', { minimumIntegerDigits: 2, useGrouping: false });
  const cairoDate = new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo', calendar: 'gregory', weekday: 'long', day: 'numeric',
    month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit'
  });

  function read(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function write(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }

  let startsAt = Date.parse(read(scheduleKey)) || defaultStart;
  let mode = (read(modeKey) === 'open' ? 'open' : 'auto');
  let clock;
  let request;
  let locked = true;
  let contentReady = false;
  let lastPage = 'home';
  let lastDate;
  let taskDate;
  let returnFocus;

  function isCurrentPage() {
    return page.classList.contains('active');
  }

  function now() {
    return clock ? clock.utc + performance.now() - clock.monotonic : Date.now();
  }

  function element(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text) item.textContent = text;
    return item;
  }

  async function openSource(event, url) {
    if (window.process?.versions?.electron && typeof window.require === 'function') {
      event.preventDefault();
      await window.require('electron').shell.openExternal(url);
      return;
    }
    const browser = window.Capacitor?.Plugins?.Browser;
    if (browser?.open) {
      event.preventDefault();
      try { await browser.open({ url }); } catch { window.open(url, '_blank', 'noopener,noreferrer'); }
    }
  }

  function fillContent() {
    if (contentReady) return;
    const guide = document.getElementById('ramadanGuide');
    const menu = document.getElementById('ramadanGuideMenu');
    document.getElementById('ramadanGuideIntro').textContent = cardData.introduction;
    for (const section of cardData.sections) {
      const jump = element('button', 'ramadanGuideJump', section.title);
      jump.type = 'button';
      const panel = element('section', 'ramadanGuideSection');
      const heading = element('h2', '', section.title);
      heading.tabIndex = -1;
      jump.addEventListener('click', () => {
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: 'start' });
      });
      menu.append(jump);
      panel.append(heading, element('p', 'ramadanGuideDescription', section.description));
      const grid = element('div', 'ramadanGuideCards');
      for (const entry of section.entries) {
        const card = element('article', 'ramadanGuideCard');
        card.append(element('h3', '', entry.title), element('p', '', entry.body));
        const sources = element('div', 'ramadanSources');
        for (const source of entry.sources) {
          const url = new URL(source.url);
          if (url.protocol !== 'https:') continue;
          const link = element('a', '', source.label);
          link.href = url.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.addEventListener('click', event => openSource(event, url.href).catch(() => {}));
          sources.append(link);
        }
        card.append(sources);
        grid.append(card);
      }
      panel.append(grid);
      guide.append(panel);
    }
    contentReady = true;
  }

  function refreshTasks() {
    const date = new Date();
    const key = `qurba_ramadan_tasks_${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    if (key !== taskDate) {
      taskDate = key;
      let saved;
      try { saved = JSON.parse(read(key)) || {}; } catch { saved = {}; }
      boxes.forEach(box => { box.checked = Boolean(saved[box.dataset.ramadanTask]); });
    }
    const done = boxes.filter(box => box.checked).length;
    document.getElementById('ramadanTaskCount').textContent = `${number.format(done)} / ${number.format(boxes.length)}`;
    document.getElementById('ramadanTaskProgress').style.width = `${100 * done / boxes.length}%`;
  }

  function render() {
    const remaining = startsAt - now();
    const wasLocked = locked;
    const manifestLocked = Boolean(window.__qurbaManifestRamadanLock === true);
    locked = manifestLocked || (mode !== 'open' && remaining > 0);
    if (locked !== wasLocked) {
      buttons.forEach(button => {
        if (locked) button.setAttribute('aria-haspopup', 'dialog');
        else button.removeAttribute('aria-haspopup');
      });
    }

    if (!isCurrentPage()) {
      if (dialog.open) dialog.close();
      return;
    }

    content.hidden = locked;
    backdrop.hidden = !locked;
    if (!locked) {
      fillContent();
      refreshTasks();
      if (dialog.open) {
        dialog.close();
        document.getElementById('ramadanPageTitle').focus({ preventScroll: true });
      }
      return;
    }

    const seconds = Math.max(0, Math.ceil(remaining / 1000));
    const values = [number.format(Math.floor(seconds / 86400)), twoDigits.format(Math.floor(seconds / 3600) % 24),
      twoDigits.format(Math.floor(seconds / 60) % 60), twoDigits.format(seconds % 60)];
    units.forEach((unit, i) => { if (unit.textContent !== values[i]) unit.textContent = values[i]; });
    if (lastDate !== startsAt) {
      countdownDate.textContent = `${cairoDate.format(startsAt)} بتوقيت القاهرة`;
      lastDate = startsAt;
    }
    if (!dialog.open) dialog.showModal();
  }

  function refreshSettings() {
    if (request) return request;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5500);
    request = (async () => {
      const response = await fetch(endpoint + '?check=' + Date.now(), { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const settings = await response.json();
      const start = Date.parse(settings.startsAt);
      const serverTime = Date.parse(settings.serverTime);
      if (!Number.isFinite(start) || !Number.isFinite(serverTime) || !['auto', 'open'].includes(settings.mode)) return;
      startsAt = start;
      mode = settings.mode;
      clock = { utc: serverTime, monotonic: performance.now() };
      write(scheduleKey, new Date(startsAt).toISOString());
      write(modeKey, mode);
      render();
    })().catch(() => {}).finally(() => {
      window.clearTimeout(timeout);
      request = undefined;
    });
    return request;
  }

  function exitCountdown() {
    const trigger = returnFocus;
    go(lastPage);
    trigger?.focus({ preventScroll: true });
  }

  boxes.forEach(box => box.addEventListener('change', () => {
    const checked = boxes.filter(item => item.checked).map(item => [item.dataset.ramadanTask, true]);
    write(taskDate, JSON.stringify(Object.fromEntries(checked)));
    refreshTasks();
  }));
  buttons.forEach(button => button.addEventListener('click', () => {
    returnFocus = document.getElementById(button.dataset.ramadanReturnFocus || '') || button;
  }, true));
  document.getElementById('closeRamadanCountdown').addEventListener('click', exitCountdown);
  dialog.addEventListener('cancel', event => { event.preventDefault(); exitCountdown(); });
  window.qurbaRamadan = {
    updatePage(id) {
      if (id !== 'ramadan') lastPage = id;
      render();
      if (id === 'ramadan') refreshSettings();
    }
  };
  window.__qurbaRamadanState = () => ({ locked, mode, startsAt });
  window.__qurbaRamadanRefresh = refreshSettings;
  window.addEventListener('online', refreshSettings);
  window.addEventListener('focus', () => { render(); refreshSettings(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { render(); refreshSettings(); }
  });
  window.setInterval(() => { if (!document.hidden) render(); }, 250);
  window.setInterval(() => { if (!document.hidden) refreshSettings(); }, 15000);
  render();
  refreshSettings();
})();
