/**
 * GemStreak Battle — Shadow DOM Isolated VFX & Subtle Victory Banner.
 *
 * Respects `prefers-reduced-motion`, contains zero creature name labels,
 * cleans up completely after each encounter, and never blocks LeetCode UI.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.battleAnimation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HOST_ID = 'gemstreak-battle-vfx';

  const SHADOW_CSS = `
    :host { all: initial; position: fixed; inset: 0; pointer-events: none !important; z-index: 2147482500; }
    .gs-battle-banner {
      position: fixed;
      left: 50%;
      top: 22px;
      transform: translateX(-50%) translateY(-8px);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 8px 16px;
      border-radius: 10px;
      background: rgba(10, 12, 18, 0.92);
      border: 1px solid var(--bv-accent, rgba(255, 215, 0, 0.45));
      color: #F3F4F6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      opacity: 0;
      transition: opacity 220ms ease, transform 220ms ease;
      pointer-events: none;
    }
    .gs-battle-banner.is-visible { opacity: 1; transform: translateX(-50%) translateY(0); }
    .gs-battle-win { font-size: 11px; font-weight: 800; letter-spacing: 0.12em; color: var(--bv-accent, #FFD700); }
    .gs-battle-sub { font-size: 9.5px; font-weight: 700; letter-spacing: 0.1em; color: #CBD5E1; }
    .gs-battle-beam {
      position: fixed;
      height: 4px;
      border-radius: 999px;
      background: linear-gradient(90deg, transparent, var(--bv-accent, #FFD700), #FFFFFF);
      transform-origin: left center;
      opacity: 0;
      pointer-events: none;
    }
    .gs-battle-beam.is-firing {
      opacity: 0.92;
      animation: gs-battle-strike 520ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    @keyframes gs-battle-strike {
      0% { transform: scaleX(0.08); opacity: 0; }
      30% { transform: scaleX(1); opacity: 0.95; }
      100% { transform: scaleX(1); opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .gs-battle-banner, .gs-battle-beam { transition: none !important; animation: none !important; }
    }
  `;

  function createAnimator(parentEl = typeof document !== 'undefined' ? document.body : null) {
    let host = null;
    let shadow = null;
    let banner = null;
    let beam = null;
    let bannerTimer = null;

    function ensureRoot(accent = '#FFD700') {
      if (!parentEl || typeof document === 'undefined') return false;
      if (!host) {
        document.querySelectorAll(`#${HOST_ID}`).forEach((n) => n.remove());
        host = document.createElement('div');
        host.id = HOST_ID;
        shadow = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : host;
        const st = document.createElement('style');
        st.textContent = SHADOW_CSS;
        shadow.appendChild(st);
        parentEl.appendChild(host);
      }
      host.style.setProperty('--bv-accent', accent);
      return true;
    }

    function showNotice(text, subText = '', accent = '#CBD5E1', durationMs = 2600) {
      if (!ensureRoot(accent)) return;
      if (!banner) {
        banner = document.createElement('div');
        banner.className = 'gs-battle-banner';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        shadow.appendChild(banner);
      }
      banner.style.setProperty('--bv-accent', accent);
      banner.innerHTML =
        `<div class="gs-battle-win">${text}</div>` +
        (subText ? `<div class="gs-battle-sub">${subText}</div>` : '');
      if (bannerTimer) clearTimeout(bannerTimer);
      requestAnimationFrame(() => banner && banner.classList.add('is-visible'));
      bannerTimer = setTimeout(() => {
        bannerTimer = null;
        if (banner) banner.classList.remove('is-visible');
      }, durationMs);
    }

    function fireSpecialStrike(fromPt, toPt, accent = '#FFD700', reducedMotion = false) {
      if (reducedMotion || !ensureRoot(accent) || !fromPt || !toPt) return;
      if (!beam) {
        beam = document.createElement('div');
        beam.className = 'gs-battle-beam';
        shadow.appendChild(beam);
      }
      const dx = toPt.x - fromPt.x;
      const dy = toPt.y - fromPt.y;
      const len = Math.max(40, Math.hypot(dx, dy));
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      beam.style.setProperty('--bv-accent', accent);
      beam.style.left = `${Math.round(fromPt.x)}px`;
      beam.style.top = `${Math.round(fromPt.y)}px`;
      beam.style.width = `${Math.round(len)}px`;
      beam.style.transform = `rotate(${ang.toFixed(1)}deg)`;
      beam.classList.remove('is-firing');
      void beam.offsetWidth;
      beam.classList.add('is-firing');
    }

    function destroy() {
      if (bannerTimer) {
        clearTimeout(bannerTimer);
        bannerTimer = null;
      }
      if (host && host.parentNode) host.parentNode.removeChild(host);
      host = null;
      shadow = null;
      banner = null;
      beam = null;
    }

    return Object.freeze({
      showNotice,
      fireSpecialStrike,
      destroy,
    });
  }

  return Object.freeze({
    HOST_ID,
    createAnimator,
  });
});
