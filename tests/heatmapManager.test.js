'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const heatmapManager = require('../scripts/heatmapManager.js');
const dateUtils = require('../scripts/dateUtils.js');
const engine = require('../scripts/achievementEngine.js');

test('parseHeatmapHeading distinguishes rolling year vs specific year', () => {
  assert.deepEqual(heatmapManager.parseHeatmapHeading('412 submissions in the past one year'), {
    mode: 'rolling',
    year: null,
  });
  assert.deepEqual(heatmapManager.parseHeatmapHeading('184 submissions in 2025'), {
    mode: 'year',
    year: 2025,
  });
});

test('isVisuallyActiveFill identifies LeetCode green vs empty gray squares', () => {
  assert.equal(heatmapManager.isVisuallyActiveFill('#2cbb5d'), true);
  assert.equal(heatmapManager.isVisuallyActiveFill('rgb(44, 187, 93)'), true);
  assert.equal(heatmapManager.isVisuallyActiveFill('#016620'), true);
  assert.equal(heatmapManager.isVisuallyActiveFill('#2d2d2d'), false);
  assert.equal(heatmapManager.isVisuallyActiveFill('#ebedf0'), false);
  assert.equal(heatmapManager.isVisuallyActiveFill('transparent'), false);
});

test('mapCellsToDates prefers explicit date attributes over geometry', () => {
  const cells = [
    { el: {}, x: 0, y: 0, explicitDate: '2026-12-20' },
    { el: {}, x: 12, y: 0, explicitDate: '2026-12-21' },
    { el: {}, x: 24, y: 0, explicitDate: '2026-12-22' },
  ];
  const res = heatmapManager.mapCellsToDates(cells, { mode: 'rolling', todayKey: '2026-12-23' });
  assert.equal(res.strategy, 'explicit_attr');
  assert.equal(res.confidence, 'high');
  assert.deepEqual(
    res.mappings.map((m) => m.dateKey),
    ['2026-12-20', '2026-12-21', '2026-12-22']
  );
});

test('mapCellsToDates maps 365-day year grid and auto-verifies alignment with submissionCalendar', () => {
  const yearKeys = dateUtils.listYearDateKeys(2025);
  const activeDates = new Set(['2025-01-05', '2025-03-14', '2025-07-04', '2025-11-22']);
  const submissionCalendar = {};
  for (const dk of activeDates) {
    submissionCalendar[dk] = 6;
  }

  // Build simulated 53-week x 7-row SVG coordinate grid.
  const cells = yearKeys.map((dk, idx) => ({
    el: { id: dk },
    x: Math.floor(idx / 7) * 12,
    y: (idx % 7) * 12,
    active: activeDates.has(dk),
    explicitDate: null,
  }));

  const res = heatmapManager.mapCellsToDates(cells, {
    mode: 'year',
    year: 2025,
    submissionCalendar,
  });

  assert.equal(res.mappings.length, 365);
  assert.equal(res.confidence, 'verified');
  assert.equal(res.mappings[0].dateKey, '2025-01-01');
  assert.equal(res.mappings[364].dateKey, '2025-12-31');
});

test('applyTierToCell and restoreCell preserve and revert original SVG styles cleanly', () => {
  // Minimal mock SVG <rect> element
  const makeMockRect = (initialAttrs) => {
    const attrs = new Map(Object.entries(initialAttrs));
    const styleProps = {};
    return {
      style: {
        setProperty(k, v) { styleProps[k] = v; },
        getPropertyValue(k) { return styleProps[k] || ''; },
      },
      hasAttribute: (k) => attrs.has(k),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
    };
  };

  const rect = makeMockRect({
    x: '10',
    y: '20',
    width: '10',
    height: '10',
    rx: '2',
    ry: '2',
    fill: '#2cbb5d',
  });

  const ruby = engine.getTierForCount(7);
  heatmapManager.applyTierToCell(rect, ruby, '2026-12-23', 7);
  assert.equal(rect.getAttribute('fill'), '#780D2D');
  assert.equal(rect.getAttribute('stroke'), '#B51645');
  assert.equal(rect.getAttribute('rx'), '2');
  assert.equal(rect.getAttribute('data-gemstreak-tier'), 'ruby');

  // Upgrade to Obsidian (20+) and verify exact royal purple HEX values
  const obsidian = engine.getTierForCount(22);
  heatmapManager.applyTierToCell(rect, obsidian, '2026-12-23', 22);
  assert.equal(rect.getAttribute('fill'), '#51216F');
  assert.equal(rect.getAttribute('stroke'), '#A855F7');
  assert.equal(rect.getAttribute('data-gemstreak-tier'), 'obsidian');

  // Verify Gold (1-2), Diamond (3-5), Kryptonite (10-19)
  const gold = engine.getTierForCount(1);
  heatmapManager.applyTierToCell(rect, gold, '2026-12-23', 1);
  assert.equal(rect.getAttribute('fill'), '#806000');
  assert.equal(rect.getAttribute('stroke'), '#D4AF37');

  const diamond = engine.getTierForCount(4);
  heatmapManager.applyTierToCell(rect, diamond, '2026-12-23', 4);
  assert.equal(rect.getAttribute('fill'), '#075477');
  assert.equal(rect.getAttribute('stroke'), '#168AAD');

  const kryptonite = engine.getTierForCount(15);
  heatmapManager.applyTierToCell(rect, kryptonite, '2026-12-23', 15);
  assert.equal(rect.getAttribute('fill'), '#14532D');
  assert.equal(rect.getAttribute('stroke'), '#22A447');

  // Restore reverts back to exact original LeetCode attributes
  heatmapManager.restoreCell(rect);
  assert.equal(rect.getAttribute('fill'), '#2cbb5d');
  assert.equal(rect.getAttribute('stroke'), null);
  assert.equal(rect.getAttribute('data-gemstreak-tier'), null);
  assert.equal(rect.getAttribute('rx'), '2');
});
