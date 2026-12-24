/**
 * GemStreak — Resilient LeetCode Activity Heatmap Manager.
 *
 * Pure geometry & date-mapping functions are exported for Node.js testing.
 * DOM helpers safely locate the LeetCode activity SVG, map every <rect> cell
 * to its exact calendar date, verify alignment against submissionCalendar when
 * available, apply the 5 gemstone tiers non-destructively, and restore original
 * LeetCode appearance for days with 0 Accepted submissions.
 */
(function (root, factory) {
  let constants;
  let dateUtils;
  let achievementEngine;
  if (typeof module !== 'undefined' && module.exports) {
    constants = require('./constants.js');
    dateUtils = require('./dateUtils.js');
    achievementEngine = require('./achievementEngine.js');
  } else {
    constants = root.GemStreak.constants;
    dateUtils = root.GemStreak.dateUtils;
    achievementEngine = root.GemStreak.achievementEngine;
  }
  const api = factory(constants, dateUtils, achievementEngine);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.heatmapManager = api;
})(
  typeof globalThis !== 'undefined' ? globalThis : this,
  function (constants, dateUtils, achievementEngine) {
    'use strict';

    const { TIERS_ASCENDING, TIER_BY_ID } = constants;

    const ORIG_ATTRS = Object.freeze({
      fill: 'data-gemstreak-orig-fill',
      stroke: 'data-gemstreak-orig-stroke',
      strokeWidth: 'data-gemstreak-orig-stroke-width',
      style: 'data-gemstreak-orig-style',
      hasFill: 'data-gemstreak-had-fill',
      hasStroke: 'data-gemstreak-had-stroke',
      hasStrokeWidth: 'data-gemstreak-had-stroke-width',
      hasStyle: 'data-gemstreak-had-style',
      origActive: 'data-gemstreak-orig-active',
    });

    const LEGEND_ATTR = 'data-gemstreak-legend';
    const TOOLTIP_ID = 'gemstreak-hover-tooltip';

    /**
     * Parse the target calendar mode/year from heading text inside the heatmap card.
     * Examples:
     *   "412 submissions in the past one year" -> { mode: 'rolling', year: null }
     *   "184 submissions in 2025"              -> { mode: 'year', year: 2025 }
     */
    function parseHeatmapHeading(text) {
      if (!text || typeof text !== 'string') {
        return { mode: 'rolling', year: null };
      }
      const lower = text.toLowerCase();
      if (lower.includes('past one year') || lower.includes('past year') || lower.includes('current')) {
        return { mode: 'rolling', year: null };
      }
      const yearMatch = /\bin\s+(20\d{2})\b/i.exec(text);
      if (yearMatch) {
        return { mode: 'year', year: Number(yearMatch[1]) };
      }
      return { mode: 'rolling', year: null };
    }

    /**
     * Extract an explicit YYYY-MM-DD date from a cell's attributes or <title> child.
     */
    function extractDateFromCell(cell) {
      if (!cell || typeof cell.getAttribute !== 'function') return null;
      const attrs = ['data-date', 'data-day', 'aria-label', 'data-title', 'data-tooltip-content', 'title'];
      for (const name of attrs) {
        const val = cell.getAttribute(name);
        if (val) {
          const parsed = dateUtils.parseDateFromText(val);
          if (parsed) return parsed;
        }
      }
      if (typeof cell.querySelector === 'function') {
        const titleEl = cell.querySelector('title');
        if (titleEl && titleEl.textContent) {
          const parsed = dateUtils.parseDateFromText(titleEl.textContent);
          if (parsed) return parsed;
        }
      }
      return null;
    }

    /**
     * Pure geometric sorting: group cell descriptors into vertical week columns
     * ordered left-to-right (by x), each column ordered top-to-bottom (by y).
     *
     * @param {Array<{el: any, x: number, y: number, active?: boolean}>} cells
     * @returns {Array<Array<{el: any, x: number, y: number, active?: boolean}>>}
     */
    function groupIntoColumns(cells) {
      if (!Array.isArray(cells) || cells.length === 0) return [];
      const sorted = [...cells].sort((a, b) => a.x - b.x || a.y - b.y);

      const columns = [];
      const colTolerance = 2.5;
      for (const cell of sorted) {
        const lastCol = columns[columns.length - 1];
        if (lastCol && Math.abs(cell.x - lastCol.centerX) <= colTolerance) {
          lastCol.items.push(cell);
          lastCol.centerX =
            lastCol.items.reduce((sum, item) => sum + item.x, 0) / lastCol.items.length;
        } else {
          columns.push({ centerX: cell.x, items: [cell] });
        }
      }

      return columns.map((col) => col.items.sort((a, b) => a.y - b.y));
    }

    /**
     * Split ordered columns into month clusters wherever there is a larger
     * horizontal gap between adjacent columns (LeetCode's 12-month split layout).
     */
    function splitMonthClusters(columns) {
      if (columns.length < 2) return [columns];
      const gaps = [];
      for (let i = 1; i < columns.length; i++) {
        const prevX = columns[i - 1][0].x;
        const currX = columns[i][0].x;
        gaps.push(currX - prevX);
      }
      const sortedGaps = [...gaps].sort((a, b) => a - b);
      const medianGap = sortedGaps[Math.floor(sortedGaps.length / 2)] || 1;
      const splitThreshold = medianGap * 1.45;

      const clusters = [[columns[0]]];
      for (let i = 1; i < columns.length; i++) {
        if (gaps[i - 1] > splitThreshold) {
          clusters.push([columns[i]]);
        } else {
          clusters[clusters.length - 1].push(columns[i]);
        }
      }
      return clusters;
    }

    /**
     * Score how well a proposed cell->dateKey mapping agrees with LeetCode's
     * submissionCalendar non-zero days (where cell.active indicates a visually
     * colored/non-empty square).
     */
    function scoreAlignment(mappings, submissionCalendar) {
      if (!submissionCalendar || Object.keys(submissionCalendar).length === 0) {
        return { matched: 0, totalActive: 0, score: 0, verifiable: false };
      }
      let totalActive = 0;
      let matched = 0;
      let expectedActive = 0;
      for (const m of mappings) {
        const calHas = Number(submissionCalendar[m.dateKey] || 0) > 0;
        const domHas = Boolean(m.cell.active);
        if (domHas) totalActive += 1;
        if (calHas) expectedActive += 1;
        if (domHas && calHas) matched += 1;
      }
      const denom = Math.max(1, totalActive + expectedActive - matched);
      return {
        matched,
        totalActive,
        expectedActive,
        score: matched / denom,
        verifiable: totalActive > 0 && expectedActive > 0,
      };
    }

    /**
     * Map an ordered array of SVG heatmap cell descriptors to YYYY-MM-DD dates.
     *
     * Strategies (in priority order):
     * 1. Explicit date attributes/titles on every cell (if >= 80% of cells provide them).
     * 2. Fixed year / rolling year sequential calendar geometry (handles both
     *    12-month split SVGs and continuous week-column SVGs).
     * 3. Optional alignment check vs submissionCalendar (tests -1, 0, +1 day shift
     *    to handle subtle UTC/local boundary rendering differences on LeetCode).
     *
     * @param {Array<{el: any, x: number, y: number, active?: boolean, explicitDate?: string|null}>} cells
     * @param {Object} options
     * @param {'rolling'|'year'} [options.mode='rolling']
     * @param {number|null} [options.year=null]
     * @param {string} [options.todayKey] - YYYY-MM-DD reference date (UTC by default).
     * @param {Object|null} [options.submissionCalendar=null]
     * @returns {{ mappings: Array<{cell: any, dateKey: string}>, strategy: string, confidence: string }}
     */
    function mapCellsToDates(cells, options = {}) {
      if (!Array.isArray(cells) || cells.length === 0) {
        return { mappings: [], strategy: 'none', confidence: 'low' };
      }

      // Strategy 1: Explicit attributes/titles.
      const withExplicit = cells
        .filter((c) => c.explicitDate && dateUtils.isValidDateKey(c.explicitDate))
        .map((c) => ({ cell: c, dateKey: c.explicitDate }));

      if (withExplicit.length >= Math.max(1, Math.floor(cells.length * 0.8))) {
        return {
          mappings: withExplicit,
          strategy: 'explicit_attr',
          confidence: 'high',
        };
      }

      // Build geometric reading order: left-to-right columns, top-to-bottom within each column.
      const columns = groupIntoColumns(cells);
      const clusters = splitMonthClusters(columns);
      const orderedCells = [];
      for (const cluster of clusters) {
        for (const col of cluster) {
          for (const cell of col) {
            orderedCells.push(cell);
          }
        }
      }

      const mode = options.mode === 'year' && options.year ? 'year' : 'rolling';
      const todayKey =
        options.todayKey && dateUtils.isValidDateKey(options.todayKey)
          ? options.todayKey
          : dateUtils.getTodayKey('UTC');

      let baseDateKeys;
      let strategy;
      if (mode === 'year') {
        const yearKeys = dateUtils.listYearDateKeys(Number(options.year));
        baseDateKeys = yearKeys;
        strategy = clusters.length === 12 ? 'year_monthly_geometry' : 'year_grid_geometry';
      } else {
        // Rolling view: walk backward so the last cell aligns with today (UTC).
        const startKey = dateUtils.addDays(todayKey, -(orderedCells.length - 1));
        baseDateKeys = dateUtils.listDateKeys(startKey, todayKey);
        strategy = clusters.length >= 12 ? 'rolling_monthly_geometry' : 'rolling_grid_geometry';
      }

      const buildShifted = (shiftDays) => {
        const out = [];
        const len = Math.min(orderedCells.length, baseDateKeys.length);
        for (let i = 0; i < len; i++) {
          const dateKey =
            shiftDays === 0 ? baseDateKeys[i] : dateUtils.addDays(baseDateKeys[i], shiftDays);
          if (dateKey) {
            out.push({ cell: orderedCells[i], dateKey });
          }
        }
        return out;
      };

      let bestMappings = buildShifted(0);
      let confidence = orderedCells.length === baseDateKeys.length ? 'high' : 'medium';

      // Verify & auto-align ±1 day if submissionCalendar is available and cells expose active fills.
      const submissionCalendar = options.submissionCalendar;
      if (submissionCalendar && Object.keys(submissionCalendar).length > 0) {
        const baseCheck = scoreAlignment(bestMappings, submissionCalendar);
        if (baseCheck.verifiable) {
          let bestCheck = baseCheck;
          for (const shift of [-1, 1]) {
            const candidate = buildShifted(shift);
            const check = scoreAlignment(candidate, submissionCalendar);
            if (check.score > bestCheck.score + 0.05) {
              bestCheck = check;
              bestMappings = candidate;
            }
          }
          if (bestCheck.score >= 0.85) {
            confidence = 'verified';
          } else if (bestCheck.score >= 0.5) {
            confidence = 'medium';
          } else {
            confidence = 'low';
          }
        }
      }

      return { mappings: bestMappings, strategy, confidence };
    }

    /**
     * Heuristic: decide whether an SVG <rect> fill color looks like an active
     * (non-empty) submission square on LeetCode light or dark theme.
     */
    function isVisuallyActiveFill(fillStr) {
      if (!fillStr || typeof fillStr !== 'string') return false;
      const f = fillStr.trim().toLowerCase();
      if (!f || f === 'none' || f === 'transparent') return false;

      // Parse hex color (#rgb or #rrggbb)
      let r;
      let g;
      let b;
      const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(f);
      if (hex) {
        const h = hex[1];
        if (h.length === 3) {
          r = parseInt(h[0] + h[0], 16);
          g = parseInt(h[1] + h[1], 16);
          b = parseInt(h[2] + h[2], 16);
        } else {
          r = parseInt(h.slice(0, 2), 16);
          g = parseInt(h.slice(2, 4), 16);
          b = parseInt(h.slice(4, 6), 16);
        }
      } else {
        const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(f);
        if (!rgb) return false;
        r = Number(rgb[1]);
        g = Number(rgb[2]);
        b = Number(rgb[3]);
      }

      // LeetCode green cells have g noticeably higher than r and b; grayscale empty cells have r ≈ g ≈ b.
      const isGreenish = g - r >= 12 && g - b >= 12;
      return isGreenish;
    }

    /**
     * Find LeetCode's submission activity heatmap SVG on the current page.
     * Returns { svg, container, headingText } or null.
     */
    function findHeatmapSvg(doc = document) {
      if (!doc || typeof doc.querySelectorAll !== 'function') return null;
      const svgs = Array.from(doc.querySelectorAll('svg'));
      let best = null;
      let bestScore = -1;

      for (const svg of svgs) {
        const rects = Array.from(svg.querySelectorAll('rect'));
        if (rects.length < 150 || rects.length > 420) continue;

        // Check that rects are small uniform square-ish day cells.
        let squareCount = 0;
        for (const rect of rects.slice(0, 40)) {
          const w = parseFloat(rect.getAttribute('width') || '0');
          const h = parseFloat(rect.getAttribute('height') || '0');
          if (w >= 5 && w <= 22 && h >= 5 && h <= 22 && Math.abs(w - h) <= 3) {
            squareCount += 1;
          }
        }
        if (squareCount < 25) continue;

        // Walk up a few ancestors to find the enclosing card text (for year/mode detection).
        let container = svg.parentElement;
        let headingText = '';
        let score = 10;
        for (let depth = 0; depth < 6 && container; depth++) {
          const text = container.textContent || '';
          if (/submissions?\s+in\s+(the\s+past|20\d{2})/i.test(text)) {
            headingText = text;
            score += 100 - depth;
            break;
          }
          if (text.length > 1500) break;
          container = container.parentElement;
        }

        if (rects.length >= 360 && rects.length <= 371) {
          score += 20;
        }

        if (score > bestScore) {
          bestScore = score;
          best = {
            svg,
            container: container || svg.parentElement,
            headingText,
          };
        }
      }

      return best;
    }

    /**
     * Save a cell's original SVG styling attributes before GemStreak modifies it.
     */
    function snapshotOriginalStyle(rect) {
      if (rect.hasAttribute(ORIG_ATTRS.hasFill)) return;
      // Record whether the cell was originally green/active BEFORE overriding fill.
      let origFill = rect.getAttribute('fill');
      if ((!origFill || origFill === 'currentColor') && typeof getComputedStyle === 'function') {
        try {
          origFill = getComputedStyle(rect).fill;
        } catch (_) {
          // ignore
        }
      }
      rect.setAttribute(ORIG_ATTRS.origActive, isVisuallyActiveFill(origFill) ? '1' : '0');

      const saveAttr = (attrName, origKey, hasKey) => {
        if (rect.hasAttribute(attrName)) {
          rect.setAttribute(hasKey, '1');
          rect.setAttribute(origKey, rect.getAttribute(attrName) || '');
        } else {
          rect.setAttribute(hasKey, '0');
        }
      };
      saveAttr('fill', ORIG_ATTRS.fill, ORIG_ATTRS.hasFill);
      saveAttr('stroke', ORIG_ATTRS.stroke, ORIG_ATTRS.hasStroke);
      saveAttr('stroke-width', ORIG_ATTRS.strokeWidth, ORIG_ATTRS.hasStrokeWidth);
      saveAttr('style', ORIG_ATTRS.style, ORIG_ATTRS.hasStyle);
    }

    /**
     * Restore a cell to its exact original LeetCode SVG appearance.
     */
    function restoreCell(rect) {
      if (!rect || !rect.hasAttribute(ORIG_ATTRS.hasFill)) return;
      const restoreAttr = (attrName, origKey, hasKey) => {
        if (rect.getAttribute(hasKey) === '1') {
          rect.setAttribute(attrName, rect.getAttribute(origKey) || '');
        } else {
          rect.removeAttribute(attrName);
        }
        rect.removeAttribute(hasKey);
        rect.removeAttribute(origKey);
      };
      restoreAttr('fill', ORIG_ATTRS.fill, ORIG_ATTRS.hasFill);
      restoreAttr('stroke', ORIG_ATTRS.stroke, ORIG_ATTRS.hasStroke);
      restoreAttr('stroke-width', ORIG_ATTRS.strokeWidth, ORIG_ATTRS.hasStrokeWidth);
      restoreAttr('style', ORIG_ATTRS.style, ORIG_ATTRS.hasStyle);

      rect.removeAttribute('data-gemstreak-tier');
      rect.removeAttribute('data-gemstreak-count');
      rect.removeAttribute('data-gemstreak-date');
      rect.removeAttribute(ORIG_ATTRS.origActive);
    }

    /**
     * Apply a gemstone tier cleanly to a single SVG <rect> cell without altering
     * dimensions, rounded corners (rx/ry), coordinates, or native tooltips.
     */
    function applyTierToCell(rect, tier, dateKey, acceptedCount) {
      if (!tier || tier.id === 'none') {
        restoreCell(rect);
        return;
      }

      snapshotOriginalStyle(rect);

      // Avoid redundant DOM mutations if already styled identically.
      if (
        rect.getAttribute('data-gemstreak-tier') === tier.id &&
        rect.getAttribute('data-gemstreak-date') === dateKey &&
        rect.getAttribute('data-gemstreak-count') === String(acceptedCount)
      ) {
        return;
      }

      const strokeWidth = tier.id === 'kryptonite' ? '1.2' : tier.id === 'ruby' ? '1.0' : '0.8';
      rect.setAttribute('fill', tier.primary);
      rect.setAttribute('stroke', tier.accent);
      rect.setAttribute('stroke-width', strokeWidth);
      rect.style.fill = tier.primary;
      rect.style.stroke = tier.accent;
      rect.style.strokeWidth = `${strokeWidth}px`;
      rect.style.setProperty('--gemstreak-accent', tier.accent);
      rect.style.setProperty('--gemstreak-glow', tier.glow);

      rect.setAttribute('data-gemstreak-tier', tier.id);
      rect.setAttribute('data-gemstreak-date', dateKey);
      rect.setAttribute('data-gemstreak-count', String(acceptedCount));
    }

    /**
     * Extract cell descriptor objects (with SVG-space absolute coordinates) from an SVG element.
     */
    function collectSvgCells(svg) {
      const svgRect = typeof svg.getBoundingClientRect === 'function'
        ? svg.getBoundingClientRect()
        : { left: 0, top: 0 };
      const rects = Array.from(svg.querySelectorAll('rect'));
      const cells = [];

      for (const el of rects) {
        const w = parseFloat(el.getAttribute('width') || '0');
        const h = parseFloat(el.getAttribute('height') || '0');
        if (w < 5 || w > 24 || h < 5 || h > 24) continue;

        let x = 0;
        let y = 0;
        if (typeof el.getBoundingClientRect === 'function') {
          const box = el.getBoundingClientRect();
          if (box.width > 0 && box.height > 0) {
            x = Math.round((box.left - svgRect.left) * 10) / 10;
            y = Math.round((box.top - svgRect.top) * 10) / 10;
          } else {
            x = parseFloat(el.getAttribute('x') || '0');
            y = parseFloat(el.getAttribute('y') || '0');
          }
        } else {
          x = parseFloat(el.getAttribute('x') || '0');
          y = parseFloat(el.getAttribute('y') || '0');
        }

        // Preserve original active/green state if GemStreak already styled this rect
        // (prevents CSS-class-colored rects from losing alignment data on re-render).
        let active;
        if (el.hasAttribute(ORIG_ATTRS.origActive)) {
          active = el.getAttribute(ORIG_ATTRS.origActive) === '1';
        } else {
          let rawFill = el.getAttribute('fill');
          if ((!rawFill || rawFill === 'currentColor') && typeof getComputedStyle === 'function') {
            try {
              rawFill = getComputedStyle(el).fill;
            } catch (_) {
              // ignore
            }
          }
          active = isVisuallyActiveFill(rawFill);
        }

        cells.push({
          el,
          x,
          y,
          active,
          explicitDate: extractDateFromCell(el),
        });
      }

      return cells;
    }

    /**
     * Render or remove the subtle GemStreak tier legend below the heatmap.
     */
    function syncLegend(container, show, meta = {}) {
      if (!container) return;
      const existing = container.querySelector(`[${LEGEND_ATTR}="1"]`);
      if (!show) {
        if (existing) existing.remove();
        return;
      }

      const statusText = meta.historyComplete
        ? 'Verified Accepted submissions'
        : meta.source === 'recent_ac'
          ? 'Partial (~20 recent ACs)'
          : 'Partial history cached';

      const tzBadge = dateUtils.getTimeZoneLabel(meta.timeZone || 'UTC');

      const legend = existing || document.createElement('div');
      if (!existing) {
        legend.setAttribute(LEGEND_ATTR, '1');
        legend.className = 'gemstreak-legend';
        container.appendChild(legend);
      }

      const keySig = `${statusText}|${tzBadge}`;
      if (legend.getAttribute('data-gemstreak-sig') === keySig) return;
      legend.setAttribute('data-gemstreak-sig', keySig);

      const itemsHtml = TIERS_ASCENDING.map(
        (t) =>
          `<span class="gemstreak-legend-item" title="${t.label}: ${t.max === Infinity ? `${t.min}+` : `${t.min}–${t.max}`} Accepted submissions per day">` +
          `<span class="gemstreak-legend-swatch" style="background:${t.primary};border-color:${t.accent};box-shadow:0 0 7px ${t.glow};"></span>` +
          `<span class="gemstreak-legend-label">${t.label} ${t.max === Infinity ? `${t.min}+` : `${t.min}–${t.max}`}</span>` +
          `</span>`
      ).join('');

      legend.innerHTML =
        `<div class="gemstreak-legend-brand">GEMSTREAK</div>` +
        `<div class="gemstreak-legend-tiers">${itemsHtml}</div>` +
        `<div class="gemstreak-legend-meta">${statusText} · ${tzBadge}</div>`;
    }

    /**
     * Ensure the non-blocking GemStreak hover tooltip exists and binds once per SVG.
     */
    function ensureTooltipBindings(svg, enabled) {
      if (!svg) return;
      if (svg.getAttribute('data-gemstreak-tooltip-bound') === '1') return;
      svg.setAttribute('data-gemstreak-tooltip-bound', '1');

      const getOrCreateTooltip = () => {
        let tip = document.getElementById(TOOLTIP_ID);
        if (!tip) {
          tip = document.createElement('div');
          tip.id = TOOLTIP_ID;
          tip.className = 'gemstreak-hover-tooltip';
          tip.setAttribute('role', 'tooltip');
          tip.setAttribute('aria-hidden', 'true');
          document.body.appendChild(tip);
        }
        return tip;
      };

      const hide = () => {
        const tip = document.getElementById(TOOLTIP_ID);
        if (tip) {
          tip.classList.remove('is-visible');
          tip.setAttribute('aria-hidden', 'true');
        }
      };

      svg.addEventListener(
        'mouseover',
        (event) => {
          if (!enabled()) {
            hide();
            return;
          }
          const target = event.target;
          if (!target || target.tagName.toLowerCase() !== 'rect') {
            hide();
            return;
          }
          const tierId = target.getAttribute('data-gemstreak-tier');
          const dateKey = target.getAttribute('data-gemstreak-date');
          const count = Number(target.getAttribute('data-gemstreak-count') || '0');
          if (!tierId || !dateKey || count < 1) {
            hide();
            return;
          }
          const tier = TIER_BY_ID[tierId];
          if (!tier || tier.id === 'none') {
            hide();
            return;
          }

          const tip = getOrCreateTooltip();
          tip.style.setProperty('--gemstreak-tip-accent', tier.accent);
          tip.style.setProperty('--gemstreak-tip-primary', tier.primary);
          tip.innerHTML =
            `<span class="gemstreak-tip-dot" style="background:${tier.primary};border-color:${tier.accent};"></span>` +
            `<strong class="gemstreak-tip-tier" style="color:${tier.text};">${tier.name}</strong>` +
            `<span class="gemstreak-tip-sep">·</span>` +
            `<span>${count} ${count === 1 ? 'Accepted submission' : 'Accepted submissions'}</span>` +
            `<span class="gemstreak-tip-sep">·</span>` +
            `<span class="gemstreak-tip-date">${dateUtils.formatDisplayDate(dateKey)}</span>`;

          const rect = target.getBoundingClientRect();
          const top = Math.max(8, rect.top - 42);
          const left = Math.min(window.innerWidth - 260, Math.max(8, rect.left + rect.width / 2 - 110));
          tip.style.top = `${top}px`;
          tip.style.left = `${left}px`;
          tip.classList.add('is-visible');
          tip.setAttribute('aria-hidden', 'false');
        },
        { passive: true }
      );

      svg.addEventListener('mouseleave', hide, { passive: true });
    }

    /**
     * Restore all GemStreak-styled cells inside the document and remove the legend.
     */
    function restoreAll(doc = document) {
      if (!doc) return;
      doc.querySelectorAll(`rect[${ORIG_ATTRS.hasFill}], rect[data-gemstreak-tier]`).forEach(restoreCell);
      doc.querySelectorAll(`[${LEGEND_ATTR}="1"]`).forEach((el) => el.remove());
      const tip = doc.getElementById(TOOLTIP_ID);
      if (tip) tip.classList.remove('is-visible');
    }

    /**
     * Apply GemStreak colors across the detected LeetCode activity heatmap.
     */
    function applyHeatmap(options = {}) {
      const doc = options.doc || document;
      const enabled = options.enabled !== false;
      const daily = options.daily || {};
      const submissionCalendar = options.submissionCalendar || null;
      const timeZone = options.timeZone || 'UTC';
      const showLegend = options.showLegend !== false;
      const tooltipEnabledGetter =
        typeof options.isTooltipEnabled === 'function' ? options.isTooltipEnabled : () => true;

      if (!enabled) {
        restoreAll(doc);
        return { found: false, applied: 0, restored: true };
      }

      const found = findHeatmapSvg(doc);
      if (!found) {
        return { found: false, applied: 0 };
      }

      const { svg, container, headingText } = found;
      const headingInfo = parseHeatmapHeading(headingText);
      const todayKey = dateUtils.getTodayKey(timeZone);
      const cells = collectSvgCells(svg);

      const { mappings, strategy, confidence } = mapCellsToDates(cells, {
        mode: headingInfo.mode,
        year: headingInfo.year,
        todayKey,
        submissionCalendar,
      });

      let applied = 0;
      for (const { cell, dateKey } of mappings) {
        const dayRecord = daily[dateKey];
        const acceptedCount = dayRecord ? dayRecord.acceptedCount : 0;
        const tier = achievementEngine.getTierForCount(acceptedCount);
        if (tier.id !== 'none') {
          applyTierToCell(cell.el, tier, dateKey, acceptedCount);
          applied += 1;
        } else {
          restoreCell(cell.el);
        }
      }

      ensureTooltipBindings(svg, tooltipEnabledGetter);
      syncLegend(container, showLegend, {
        historyComplete: Boolean(options.historyComplete),
        source: options.source || null,
        timeZone,
      });

      return {
        found: true,
        applied,
        totalCells: cells.length,
        strategy,
        confidence,
        mode: headingInfo.mode,
        year: headingInfo.year,
      };
    }

    return Object.freeze({
      parseHeatmapHeading,
      extractDateFromCell,
      groupIntoColumns,
      splitMonthClusters,
      scoreAlignment,
      mapCellsToDates,
      isVisuallyActiveFill,
      findHeatmapSvg,
      applyTierToCell,
      restoreCell,
      restoreAll,
      applyHeatmap,
      syncLegend,
    });
  }
);
