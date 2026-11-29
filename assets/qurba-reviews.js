(() => {
  'use strict';

  const API = 'https://qurba-content-updates.cozyowl513.chatgpt.site/api/v1';
  const PENDING_KEY = 'qurba-pending-reviews-v1';
  const INSTALL_ID_KEY = 'qurba-installation-id-v2';
  const LEGACY_INSTALL_ID_KEY = 'qurba-installation-id-v1';
  const SAVED_NAME_KEY = 'qurba-feedback-name-v1';
  const isDesktop = Boolean((window.process && window.process.versions && window.process.versions.electron) || document.documentElement.dataset.qurbaPlatform === 'desktop');
  const isCapacitor = Boolean(window.Capacitor && typeof window.Capacitor.getPlatform === 'function');
  const platform = isDesktop ? 'desktop' : (isCapacitor ? window.Capacitor.getPlatform() : 'web');
  const RATING_LABELS = {
    1: 'ضعيف (1 من 5 نجوم)',
    2: 'مقبول (2 من 5 نجوم)',
    3: 'جيد (3 من 5 نجوم)',
    4: 'جيد جداً (4 من 5 نجوم)',
    5: 'ممتاز (5 من 5 نجوم)'
  };

  let selectedRating = 0;
  let isSubmitting = false;
  let isSyncing = false;
  let installationId = '';

  function getInstallationId() {
    try {
      let id = localStorage.getItem(INSTALL_ID_KEY) || '';
      if (/^[a-f0-9]{64}$/i.test(id)) return id;
      const legacy = localStorage.getItem(LEGACY_INSTALL_ID_KEY) || '';
      if (/^[a-f0-9]{32}$/i.test(legacy)) id = legacy + legacy;
      if (!/^[a-f0-9]{64}$/i.test(id)) {
        const bytes = new Uint8Array(32);
        if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
        else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        id = Array.prototype.map.call(bytes, function (value) { return ('0' + value.toString(16)).slice(-2); }).join('');
      }
      localStorage.setItem(INSTALL_ID_KEY, id);
      return id;
    } catch {
      return '';
    }
  }

  function setLockedName(name) {
    if (typeof name !== 'string' || !name) return;
    const field = document.getElementById('qurbaReviewName');
    if (!field) return;
    field.value = name;
    field.readOnly = true;
    field.setAttribute('aria-readonly', 'true');
    field.title = 'هذا الاسم مثبت لهذا التثبيت ولا يمكن تغييره.';
    try { localStorage.setItem(SAVED_NAME_KEY, name); } catch {}
  }

  function renderStarButtons(hoverValue) {
    const activeValue = hoverValue || selectedRating;
    const container = document.getElementById('qurbaReviewStars');
    const label = document.getElementById('qurbaReviewStarLabel');
    if (!container) return;
    container.querySelectorAll('button[data-star]').forEach((button) => {
      const value = Number(button.getAttribute('data-star'));
      button.classList.toggle('filled', value <= activeValue);
      button.classList.toggle('is-lit', value <= activeValue);
      button.classList.toggle('is-selected', value === selectedRating);
      button.setAttribute('aria-pressed', String(value === selectedRating));
    });
    if (label) { if (activeValue) { label.style.display = 'inline-block'; label.textContent = RATING_LABELS[activeValue]; } else { label.style.display = 'none'; label.textContent = ''; } }
  }

  async function postReview(review) {
    const response = await fetch(API + '/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(review)
    });
    let payload = {};
    try { payload = await response.json(); } catch {}
    if (!response.ok) {
      const error = new Error(payload.error || ('HTTP ' + response.status));
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  }

  async function syncPendingReviews() {
    if (!navigator.onLine || isSyncing || !installationId) return;
    const pending = loadPending();
    if (!pending.length) return;
    isSyncing = true;
    let processed = 0;
    let delivered = 0;
    let rejected = false;
    try {
      for (let index = 0; index < pending.length; index++) {
        const review = pending[index];
        review.installationId = installationId;
        try {
          await postReview(review);
          if (review.name) setLockedName(review.name);
          delivered++;
        } catch (error) {
          if (error.status === 409 && error.payload && error.payload.error === 'name_locked') {
            setLockedName(error.payload.name);
            rejected = true;
          } else if (error.status === 400 || error.status === 413) {
            rejected = true;
          } else break;
        }
        processed++;
      }
      if (processed) {
        const sent = new Set(pending.slice(0, processed).map(review => review.createdAt));
        savePending(loadPending().filter(review => !sent.has(review.createdAt)));
      }
      const status = document.getElementById('qurbaReviewStatus');
      if (status && !isSubmitting && rejected) {
        status.className = 'qurbaReviewStatus err';
        status.textContent = 'تعذّر قبول أحد التقييمات المحفوظة. راجع الاسم والتقييم ثم أعد الإرسال.';
      } else if (status && !isSubmitting && delivered && processed === pending.length) {
        status.className = 'qurbaReviewStatus ok';
        status.textContent = 'وصل تقييمك المحفوظ للمطوّر. شكرًا لك.';
      }
    } finally {
      isSyncing = false;
    }
  }

  function loadPending() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function savePending(list) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-30))); } catch {}
  }

  async function loadLockedName() {
    const field = document.getElementById('qurbaReviewName');
    const status = document.getElementById('qurbaReviewStatus');
    if (!installationId || !field) return;
    try {
      const response = await fetch(API + '/reviews/identity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ installationId })
      });
      if (!response.ok) return;
      const data = await response.json();
      if (data.locked && data.name) setLockedName(data.name);
    } catch {
      let savedName = '';
      try { savedName = localStorage.getItem(SAVED_NAME_KEY) || ''; } catch {}
      if (savedName) setLockedName(savedName);
      if (status && !navigator.onLine) status.textContent = 'الاسم المثبت محفوظ على هذا الجهاز. سيجري التحقق منه عند الاتصال بالإنترنت.';
    }
  }

  async function getAppVersion() {
    if (isDesktop && window.require) {
      try { return await window.require('electron').ipcRenderer.invoke('qurba:get-app-version'); } catch {}
    }
    const meta = document.querySelector('meta[name="qurba-app-version"]');
    return (meta && meta.content) || '1.1.6';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;
    const nameField = document.getElementById('qurbaReviewName');
    const commentField = document.getElementById('qurbaReviewComment');
    const status = document.getElementById('qurbaReviewStatus');
    const submit = document.getElementById('qurbaSubmitReviewBtn');
    const name = (nameField && nameField.value || '').trim();
    const comment = (commentField && commentField.value || '').trim();

    if (!name) {
      if (status) { status.className = 'qurbaReviewStatus err'; status.textContent = 'من فضلك اكتب اسمك أولاً.'; }
      if (nameField) nameField.focus();
      return;
    }
    if (!selectedRating) {
      if (status) { status.className = 'qurbaReviewStatus err'; status.textContent = 'اختر عدد النجوم قبل إرسال التقييم.'; }
      document.querySelector('#qurbaReviewStars button')?.focus();
      return;
    }
    if (!installationId) {
      if (status) { status.className = 'qurbaReviewStatus err'; status.textContent = 'تعذر إنشاء هوية ثابتة لهذا التثبيت.'; }
      return;
    }

    isSubmitting = true;
    if (submit) submit.disabled = true;
    if (status) { status.className = 'qurbaReviewStatus info'; status.textContent = 'جارٍ إرسال تقييمك إلى المطوّر…'; }
    const review = {
      name,
      rating: selectedRating,
      comment,
      platform,
      version: await getAppVersion(),
      installationId,
      createdAt: new Date().toISOString()
    };

    try {
      if (!navigator.onLine) throw new Error('offline');
      await postReview(review);
      setLockedName(name);
      if (commentField) commentField.value = '';
      selectedRating = 0;
      renderStarButtons(0);
      document.querySelectorAll('#qurbaQuickTags .qr-qtag').forEach((b) => b.classList.remove('picked'));
      if (status) { status.className = 'qurbaReviewStatus ok'; status.textContent = '✓ وصل تقييمك إلى سيرفر قُربى بنجاح، والاسم مثبت لهذا التثبيت. شكراً لك.'; }
    } catch (error) {
      if (error.status === 409 && error.payload && error.payload.error === 'name_locked') {
        setLockedName(error.payload.name);
        if (status) { status.className = 'qurbaReviewStatus err'; status.textContent = 'هذا التثبيت مرتبط باسم سابق ولا يمكن تغييره.'; }
      } else if (error.status === 400 || error.status === 413) {
        if (status) { status.className = 'qurbaReviewStatus err'; status.textContent = 'تعذّر قبول التقييم. راجع البيانات ثم أعد الإرسال.'; }
      } else {
        const pending = loadPending();
        pending.push(review);
        savePending(pending);
        setLockedName(name);
        if (commentField) commentField.value = '';
        selectedRating = 0;
        renderStarButtons(0);
        if (status) { status.className = 'qurbaReviewStatus warn'; status.textContent = 'حُفظ تقييمك على هذا الجهاز، وسيُرسل تلقائيًا عند عودة الاتصال بالخادم.'; }
      }
    } finally {
      isSubmitting = false;
      if (submit) submit.disabled = false;
    }
  }

  function initReviewsTab() {
    const stars = document.getElementById('qurbaReviewStars');
    const form = document.getElementById('qurbaReviewForm');
    if (!stars || !form) return;
    installationId = getInstallationId();
    if (!installationId) {
      const submit = document.getElementById('qurbaSubmitReviewBtn');
      if (submit) submit.disabled = true;
      const status = document.getElementById('qurbaReviewStatus');
      if (status) status.textContent = 'تعذر حفظ هوية التثبيت على هذا الجهاز.';
      return;
    }
    let savedName = '';
    try { savedName = localStorage.getItem(SAVED_NAME_KEY) || ''; } catch {}
    if (savedName) setLockedName(savedName);
    loadLockedName();
    stars.querySelectorAll('button[data-star]').forEach((button) => {
      const value = Number(button.getAttribute('data-star'));
      button.addEventListener('click', () => { selectedRating = value; renderStarButtons(0); });
      button.addEventListener('mouseenter', () => renderStarButtons(value));
      button.addEventListener('mouseleave', () => renderStarButtons(0));
    });
    form.addEventListener('submit', handleSubmit);
    renderStarButtons(0);
    setTimeout(syncPendingReviews, 2000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReviewsTab, { once: true });
  else initReviewsTab();
  window.addEventListener('online', syncPendingReviews);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncPendingReviews(); });
  window.setInterval(syncPendingReviews, 30000);
})();

