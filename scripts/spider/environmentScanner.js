/**
 * GemStreak Spider — DOM Environment Scanner.
 *
 * Scans visible webpage structures via `getBoundingClientRect()` to identify
 * virtual climbing surfaces and silk attachment points (nav bars, card corners,
 * container borders, sidebar edges, buttons, panels, and viewport corners).
 *
 * Guarantees:
 * - Never modifies webpage layout or DOM structure.
 * - Excludes invisible, off-screen, tiny, unstable, or GemStreak-owned elements.
 * - Caches scan results and re-scans only on invalidation (scroll/resize/throttle).
 * - Stores strictly serializable anchor metadata (never DOM element references).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderEnvironmentScanner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_SELECTORS = [
    '#navbar-container',
    'header',
    'nav',
    '[role="navigation"]',
    'aside',
    '[class*="sidebar"]',
    '[data-track-load="description_content"]',
    '[class*="description"]',
    '[class*="flexlayout__tab"]',
    '#editor',
    '.monaco-editor',
    '[data-mode-id]',
    'main section',
    'article',
    '[role="region"]',
    '[class*="card"]',
    '[class*="panel"]',
    '[class*="rounded-"]',
  ].join(',');

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function isGemStreakNode(el) {
    if (!el || typeof el.closest !== 'function') return false;
    return Boolean(
      el.id === 'gemstreak-spider-host' ||
        el.id === 'gemstreak-creature-stage' ||
        el.id === 'gemstreak-evolution-overlay' ||
        el.closest('#gemstreak-spider-host, #gemstreak-creature-stage, #gemstreak-evolution-overlay, .gemstreak-legend, #gemstreak-toast')
    );
  }

  function buildDescriptor(el) {
    const tag = String(el.tagName || 'div').toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const role = el.getAttribute ? el.getAttribute('role') || '' : '';
    if (tag === 'header' || tag === 'nav' || role === 'navigation') return `nav:${tag}${id}`;
    if (tag === 'aside') return `sidebar:${tag}${id}`;
    if (tag === 'button') return `button:${tag}${id}`;
    return `surface:${tag}${id}`;
  }

  function isElementUsable(el, rect, vw, vh, getStyle) {
    if (!rect || rect.width < 28 || rect.height < 20) return false;
    const tag = String(el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return false;
    if (el.getAttribute && el.getAttribute('contenteditable') === 'true') return false;
    // Must overlap visible viewport
    if (rect.right <= 8 || rect.left >= vw - 8 || rect.bottom <= 8 || rect.top >= vh - 8) {
      return false;
    }
    // Skip full-viewport backdrop containers (prefer structural corners/edges)
    if (rect.width > vw * 0.98 && rect.height > vh * 0.98) return false;

    if (typeof getStyle === 'function') {
      try {
        const st = getStyle(el);
        if (!st) return true;
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        if (parseFloat(st.opacity || '1') < 0.08) return false;
        if (st.position === 'fixed' && rect.height > vh * 0.85) return false;
      } catch (_) {
        // Ignore style lookup failures in restricted elements
      }
    }
    return true;
  }

  /**
   * Create viewport corner anchors so the spider always has reliable nesting sites
   * even on sparse or dynamically re-rendering pages.
   */
  function buildViewportCornerAnchors(vw, vh) {
    const pad = 10;
    return [
      { id: 'vp_tl', x: pad, y: Math.min(82, vh * 0.12), kind: 'viewport_corner', corner: 'tl', descriptor: 'viewport:tl', score: 0.92 },
      { id: 'vp_tr', x: vw - pad, y: Math.min(82, vh * 0.12), kind: 'viewport_corner', corner: 'tr', descriptor: 'viewport:tr', score: 0.95 },
      { id: 'vp_ml', x: pad, y: vh * 0.48, kind: 'viewport_edge', corner: 'ml', descriptor: 'viewport:ml', score: 0.82 },
      { id: 'vp_mr', x: vw - pad, y: vh * 0.48, kind: 'viewport_edge', corner: 'mr', descriptor: 'viewport:mr', score: 0.84 },
      { id: 'vp_bl', x: pad, y: vh - pad - 12, kind: 'viewport_corner', corner: 'bl', descriptor: 'viewport:bl', score: 0.88 },
      { id: 'vp_br', x: vw - pad, y: vh - pad - 12, kind: 'viewport_corner', corner: 'br', descriptor: 'viewport:br', score: 0.9 },
    ];
  }

  function createScanner(options = {}) {
    const cacheTtlMs = Math.max(500, Number(options.cacheTtlMs || 2200));
    const maxAnchors = Math.max(12, Number(options.maxAnchors || 42));
    let cache = null;
    let lastScanAt = 0;
    let lastVw = 0;
    let lastVh = 0;
    let lastScrollY = 0;

    function scan(force = false) {
      const now = Date.now();
      const doc = options.document || (typeof document !== 'undefined' ? document : null);
      const win = options.window || (typeof window !== 'undefined' ? window : null);
      const vw = Math.max(200, (win && win.innerWidth) || Number(options.width || 1280));
      const vh = Math.max(200, (win && win.innerHeight) || Number(options.height || 720));
      const scrollY = (win && win.scrollY) || 0;

      const geometryChanged =
        Math.abs(vw - lastVw) > 8 ||
        Math.abs(vh - lastVh) > 8 ||
        Math.abs(scrollY - lastScrollY) > 24;

      if (!force && cache && !geometryChanged && now - lastScanAt < cacheTtlMs) {
        return cache;
      }

      const anchors = buildViewportCornerAnchors(vw, vh);
      const surfaces = [];
      const seenCoords = new Set(anchors.map((a) => `${Math.round(a.x / 18)}_${Math.round(a.y / 18)}`));

      if (doc && typeof doc.querySelectorAll === 'function') {
        const getStyle =
          win && typeof win.getComputedStyle === 'function'
            ? (el) => win.getComputedStyle(el)
            : null;
        let candidates = [];
        try {
          candidates = Array.from(doc.querySelectorAll(DEFAULT_SELECTORS));
        } catch (_) {
          candidates = [];
        }

        // Bound work on massive pages so CPU stays near zero.
        const step = candidates.length > 180 ? Math.ceil(candidates.length / 180) : 1;
        for (let i = 0; i < candidates.length && anchors.length < maxAnchors; i += step) {
          const el = candidates[i];
          if (!el || isGemStreakNode(el) || typeof el.getBoundingClientRect !== 'function') continue;
          const rect = el.getBoundingClientRect();
          if (!isElementUsable(el, rect, vw, vh, getStyle)) continue;

          const descriptor = buildDescriptor(el);
          const isEdgePreferred =
            rect.left < vw * 0.22 || rect.right > vw * 0.78 || rect.top < 110 || rect.bottom > vh - 120;
          const baseScore = isEdgePreferred ? 0.78 : 0.45;
          const left = clamp(rect.left, 4, vw - 4);
          const right = clamp(rect.right, 4, vw - 4);
          const top = clamp(rect.top, 4, vh - 4);
          const bottom = clamp(rect.bottom, 4, vh - 4);

          surfaces.push({
            descriptor,
            left,
            top,
            right,
            bottom,
            width: right - left,
            height: bottom - top,
          });

          const pts = [
            { x: left, y: top, corner: 'tl' },
            { x: right, y: top, corner: 'tr' },
            { x: left, y: bottom, corner: 'bl' },
            { x: right, y: bottom, corner: 'br' },
          ];

          for (const pt of pts) {
            if (anchors.length >= maxAnchors) break;
            const key = `${Math.round(pt.x / 18)}_${Math.round(pt.y / 18)}`;
            if (seenCoords.has(key)) continue;
            seenCoords.add(key);
            anchors.push({
              id: `dom_${descriptor}_${Math.round(pt.x)}_${Math.round(pt.y)}`,
              x: pt.x,
              y: pt.y,
              kind: 'dom_corner',
              corner: pt.corner,
              descriptor,
              // Persist normalized viewport coords so anchors recover cleanly after resize/reload.
              nx: Number((pt.x / vw).toFixed(4)),
              ny: Number((pt.y / vh).toFixed(4)),
              score: baseScore,
            });
          }
        }
      }

      // Normalize viewport corners too for cross-resize persistence
      for (const a of anchors) {
        if (a.nx === undefined) a.nx = Number((a.x / vw).toFixed(4));
        if (a.ny === undefined) a.ny = Number((a.y / vh).toFixed(4));
      }

      lastScanAt = now;
      lastVw = vw;
      lastVh = vh;
      lastScrollY = scrollY;
      cache = { vw, vh, scrollY, scannedAt: now, anchors, surfaces };
      return cache;
    }

    function invalidate() {
      cache = null;
      lastScanAt = 0;
    }

    function getCached() {
      return cache;
    }

    return Object.freeze({
      scan,
      invalidate,
      getCached,
    });
  }

  return Object.freeze({
    buildViewportCornerAnchors,
    createScanner,
  });
});
