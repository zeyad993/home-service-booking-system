// Visual & Behavioral JS Enhancements: Animated Counters, Scroll Progress, Reveal Observer & Promo Clipboard
const uiEffects = (() => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cardObserver = null;

  function animateNumber(el, targetValue, { suffix = '', decimals = 0, duration = 650 } = {}) {
    if (!el) return;
    const num = Number(targetValue);
    if (!Number.isFinite(num) || prefersReducedMotion) {
      el.textContent = `${decimals ? num.toFixed(decimals) : Math.round(num)}${suffix}`;
      return;
    }

    const startVal = 0;
    const startTime = performance.now();

    function frame(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (num - startVal) * eased;
      el.textContent = `${decimals ? current.toFixed(decimals) : Math.round(current)}${suffix}`;
      if (progress < 1) {
        requestAnimationFrame(frame);
      }
    }

    requestAnimationFrame(frame);
  }

  function observeReveals(container = document) {
    const targets = container.querySelectorAll('.service-card, .kpi-card, .booking-card');
    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    if (!cardObserver) {
      cardObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              cardObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
      );
    }

    targets.forEach((el, idx) => {
      el.style.transitionDelay = `${Math.min(idx * 35, 240)}ms`;
      cardObserver.observe(el);
    });
  }

  function initScrollFeatures() {
    const progressBar = document.getElementById('scrollProgressBar');
    const backTopBtn = document.getElementById('btnBackToTop');
    const navbar = document.querySelector('.navbar');

    function onScroll() {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const pct = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;

      if (progressBar) progressBar.style.width = `${pct}%`;
      if (navbar) navbar.classList.toggle('navbar-scrolled', scrollTop > 18);
      if (backTopBtn) backTopBtn.classList.toggle('hidden', scrollTop < 360);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (backTopBtn) {
      backTopBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      });
    }
  }

  async function copyPromoCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return;
    sessionStorage.setItem('homecare_active_promo', clean);
    try {
      await navigator.clipboard.writeText(clean);
    } catch {
      // Fallback if clipboard permission blocked
    }
    if (typeof showToast === 'function') {
      showToast(`Code ${clean} copied & saved for checkout!`, 'success');
    }
  }

  function initRibbonPromoClicks() {
    document.querySelectorAll('[data-copy-promo]').forEach((el) => {
      el.addEventListener('click', () => {
        const code = el.dataset.copyPromo;
        copyPromoCode(code);
        const orig = el.textContent;
        el.textContent = `${code} ✓`;
        setTimeout(() => {
          el.textContent = orig;
        }, 1400);
      });
    });
  }

  function getSavedPromo() {
    return sessionStorage.getItem('homecare_active_promo') || '';
  }

  function init() {
    initScrollFeatures();
    initRibbonPromoClicks();
  }

  return {
    init,
    animateNumber,
    observeReveals,
    copyPromoCode,
    getSavedPromo
  };
})();
