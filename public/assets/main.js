/* ── Scroll reveal ─────────────────────────────────────────── */
(function () {
  var els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    els.forEach(function (el) { el.classList.add('visible'); });
    return;
  }
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  els.forEach(function (el) { observer.observe(el); });
}());

/* ── Toast ─────────────────────────────────────────────────── */
function showToast(msg) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(function () { t.classList.remove('show'); }, 3800);
}

/* ── Email validation ──────────────────────────────────────── */
function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

/* ── Local storage fallback ────────────────────────────────── */
// Saves signups locally until a real endpoint (e.g. Formspree) is configured.
// Retrieve with: JSON.parse(localStorage.getItem('calitra_signups'))
function saveLocally(email, source, priority) {
  try {
    var key = 'calitra_signups';
    var list = JSON.parse(localStorage.getItem(key) || '[]');
    list.push({ email: email, source: source, priority: priority || null, ts: new Date().toISOString() });
    localStorage.setItem(key, JSON.stringify(list));
  } catch (e) { /* storage unavailable */ }
}

/* ── Form handler ──────────────────────────────────────────── */
function handleForm(formId, emailId, errorId, successId) {
  var form = document.getElementById(formId);
  if (!form) return;

  form.addEventListener('submit', function (e) {
    e.preventDefault();

    var emailInput = document.getElementById(emailId);
    var errorEl    = document.getElementById(errorId);
    var successEl  = document.getElementById(successId);
    var email      = emailInput.value.trim();

    emailInput.classList.remove('invalid');
    errorEl.classList.remove('visible');

    if (!isValidEmail(email)) {
      emailInput.classList.add('invalid');
      errorEl.classList.add('visible');
      emailInput.focus();
      return;
    }

    var action   = form.getAttribute('action');
    var source   = (form.querySelector('[name="source"]') || {}).value || formId;
    var priority = (document.getElementById('feature-priority') || {}).value || '';

    // Messages come from the page, in its language (data-msg-* on the form).
    var msg = function (k, fallback) { return form.getAttribute('data-msg-' + k) || fallback; };

    function onSuccess() {
      form.style.display = 'none';
      var wrap = document.getElementById('priority-wrap');
      if (wrap) wrap.style.display = 'none';
      successEl.classList.add('visible');
      showToast(msg('success', 'You\'re on the list!'));
    }

    if (action && action.indexOf('formspree') !== -1) {
      var btn = form.querySelector('button[type="submit"]');
      var label = btn.textContent;
      btn.disabled = true;
      btn.textContent = msg('sending', 'Submitting\u2026');

      fetch(action, { method: 'POST', body: new FormData(form), headers: { 'Accept': 'application/json' } })
        .then(function (res) {
          if (res.ok) { onSuccess(); }
          else { btn.disabled = false; btn.textContent = label; showToast(msg('error', 'Something went wrong. Try again?')); }
        })
        .catch(function () { btn.disabled = false; btn.textContent = label; showToast(msg('network', 'Network error. Please try again.')); });
    } else {
      saveLocally(email, source, priority);
      onSuccess();
    }
  });
}

handleForm('hero-form', 'hero-email', 'hero-email-error', 'hero-success');
handleForm('cta-form',  'cta-email',  'cta-email-error',  'cta-success');

/* ── Feature tabs ─────────────────────────────────────────────── */
(function () {
  var nav = document.querySelector('.ftabs-nav');
  if (!nav) return;
  nav.addEventListener('click', function (e) {
    var btn = e.target.closest('.ftab-btn');
    if (!btn) return;
    var tab = btn.getAttribute('data-tab');
    nav.querySelectorAll('.ftab-btn').forEach(function (b) {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    document.querySelectorAll('.ftab-panel').forEach(function (p) {
      var isActive = p.getAttribute('data-panel') === tab;
      p.classList.toggle('active', isActive);
      p.hidden = !isActive;
    });
  });
}());
