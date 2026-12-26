/**
 * GemStreak Spider — Incremental SVG Silk & Web Renderer.
 *
 * Renders EVERY individual silk strand as its own SVG `<path>` element inside
 * the isolated Shadow DOM (never a single static prebuilt web image!).
 *
 * Visual quality:
 * - Thin translucent silver-white silk strands with subtle specular highlights.
 * - Micro-shadow under each thread for crisp visibility on both light and dark UIs.
 * - Natural quadratic curvature + gentle breeze sway + spring vibration when plucked.
 * - Visible attachment anchor nodes and subtle radial/spiral intersection glints.
 * - Live silk safety / dragline connecting the spider's spinnerets to its anchor.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderSilkRenderer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function strandPathD(th, time, breeze) {
    const p = Math.min(1, Math.max(0, Number(th.progress || 0)));
    const ex = lerp(th.x1, th.x2, p);
    const ey = lerp(th.y1, th.y2, p);
    const mx = (th.x1 + ex) * 0.5;
    const my = (th.y1 + ey) * 0.5;
    const sway = Math.sin(time * 1.4 + (th.x1 + th.y1) * 0.03) * 1.1 * breeze;
    const vib = th.vibration > 0.01 ? Math.sin(time * 34) * th.vibration * 3.4 : 0;
    const cy = my + (th.sag + vib) * p;
    return `M ${th.x1.toFixed(1)} ${th.y1.toFixed(1)} Q ${(mx + sway * 0.35).toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  function createRenderer(svgRoot) {
    const doc = svgRoot && svgRoot.ownerDocument ? svgRoot.ownerDocument : typeof document !== 'undefined' ? document : null;
    const strandNodes = new Map(); // threadId -> { shadow, line, node }
    let draglineEl = null;
    let handoffEl = null;
    let activeNestId = null;

    function createEl(tag, attrs = {}) {
      const el = doc.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      return el;
    }

    function clearStrands() {
      if (!svgRoot) return;
      for (const entry of strandNodes.values()) {
        if (entry.shadow && entry.shadow.parentNode) entry.shadow.parentNode.removeChild(entry.shadow);
        if (entry.line && entry.line.parentNode) entry.line.parentNode.removeChild(entry.line);
        if (entry.node && entry.node.parentNode) entry.node.parentNode.removeChild(entry.node);
      }
      strandNodes.clear();
      activeNestId = null;
    }

    function ensureLine(existing, className) {
      if (!svgRoot || !doc) return null;
      if (existing) return existing;
      const el = createEl('path', {
        class: className,
        fill: 'none',
        'stroke-linecap': 'round',
      });
      svgRoot.appendChild(el);
      return el;
    }

    function render(nest, spiderDragline, time = 0, options = {}) {
      if (!svgRoot || !doc) return;
      const breeze = options.reducedEffects ? 0 : 1;
      const handoffLine = options.handoffLine || null;

      if (!nest) {
        clearStrands();
      } else {
        if (activeNestId !== nest.nestId) {
          clearStrands();
          activeNestId = nest.nestId;
        }
        const alpha = Math.max(0, Math.min(1, Number(nest.alpha === undefined ? 1 : nest.alpha)));

        for (const th of nest.threads) {
          if (th.progress <= 0.01) continue;
          let entry = strandNodes.get(th.id);
          if (!entry) {
            const isMain = th.type === 'frame' || th.type === 'anchor';
            const sw = isMain ? 0.95 : th.type === 'radial' || th.type === 'reinforce' ? 0.78 : 0.6;
            const shadow = createEl('path', {
              class: 'gs-silk-shadow',
              fill: 'none',
              'stroke-width': (sw + 0.55).toFixed(2),
            });
            const line = createEl('path', {
              class: `gs-silk-strand gs-silk--${th.type}`,
              fill: 'none',
              'stroke-width': sw.toFixed(2),
            });
            const node =
              isMain || th.type === 'spiral'
                ? createEl('circle', {
                    class: 'gs-silk-node',
                    cx: th.x2.toFixed(1),
                    cy: th.y2.toFixed(1),
                    r: isMain ? '1.35' : '0.65',
                  })
                : null;
            svgRoot.appendChild(shadow);
            svgRoot.appendChild(line);
            if (node) svgRoot.appendChild(node);
            entry = { shadow, line, node };
            strandNodes.set(th.id, entry);
          }

          const d = strandPathD(th, time, breeze);
          const baseOp = (th.type === 'spiral' ? 0.42 : th.type === 'hub' ? 0.36 : 0.56) * alpha;
          entry.shadow.setAttribute('d', d);
          entry.shadow.setAttribute('transform', 'translate(0, 0.7)');
          entry.shadow.setAttribute('opacity', (baseOp * 0.42).toFixed(2));
          entry.line.setAttribute('d', d);
          entry.line.setAttribute('opacity', baseOp.toFixed(2));
          if (entry.node) {
            entry.node.setAttribute('opacity', (th.built ? baseOp * 0.78 : 0).toFixed(2));
          }
        }
      }

      // Primary white silk safety / swing line (stays visibly connected to anchor & spinnerets!)
      draglineEl = ensureLine(draglineEl, 'gs-silk-dragline');
      if (draglineEl) {
        if (spiderDragline) {
          if (spiderDragline.sagWeight) {
            const w = spiderDragline.sagWeight;
            const d = `M ${spiderDragline.x1.toFixed(1)} ${spiderDragline.y1.toFixed(1)} Q ${w.x.toFixed(1)} ${(w.y + 4).toFixed(1)} ${spiderDragline.x2.toFixed(1)} ${spiderDragline.y2.toFixed(1)}`;
            draglineEl.setAttribute('d', d);
          } else {
            const mx = (spiderDragline.x1 + spiderDragline.x2) * 0.5 + Math.sin(time * 3.2) * 0.8 * breeze;
            const my = (spiderDragline.y1 + spiderDragline.y2) * 0.5 + 1.2;
            const d = `M ${spiderDragline.x1.toFixed(1)} ${spiderDragline.y1.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${spiderDragline.x2.toFixed(1)} ${spiderDragline.y2.toFixed(1)}`;
            draglineEl.setAttribute('d', d);
          }
          draglineEl.setAttribute('opacity', '0.92');
        } else {
          draglineEl.setAttribute('opacity', '0');
        }
      }

      // Secondary anchor hand-off silk line (attaches BEFORE previous swing line releases!)
      handoffEl = ensureLine(handoffEl, 'gs-silk-handoff');
      if (handoffEl) {
        if (handoffLine) {
          const d = `M ${handoffLine.x1.toFixed(1)} ${handoffLine.y1.toFixed(1)} L ${handoffLine.x2.toFixed(1)} ${handoffLine.y2.toFixed(1)}`;
          handoffEl.setAttribute('d', d);
          handoffEl.setAttribute('opacity', '0.84');
        } else {
          handoffEl.setAttribute('opacity', '0');
        }
      }
    }

    function destroy() {
      clearStrands();
      if (draglineEl && draglineEl.parentNode) draglineEl.parentNode.removeChild(draglineEl);
      if (handoffEl && handoffEl.parentNode) handoffEl.parentNode.removeChild(handoffEl);
      draglineEl = null;
      handoffEl = null;
    }

    return Object.freeze({
      render,
      clearStrands,
      getStrandCount: () => strandNodes.size,
      destroy,
    });
  }

  return Object.freeze({
    strandPathD,
    createRenderer,
  });
});
