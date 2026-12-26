/**
 * GemStreak Spider — Persistent Nest & State Storage (`chrome.storage.local`).
 *
 * Stores ONLY serializable geometry & anchor metadata (never DOM element refs!):
 * - Current nest ID, position, anchor metadata, construction elapsedMs/progress,
 *   thread coordinates, spider position, behavioural state, and timestamp.
 */
(function (root, factory) {
  let constants = null;
  if (typeof module !== 'undefined' && module.exports) {
    constants = require('../constants.js');
  } else if (root.GemStreak && root.GemStreak.constants) {
    constants = root.GemStreak.constants;
  }
  const api = factory(constants);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (constants) {
  'use strict';

  const STORAGE_KEY =
    (constants && constants.STORAGE_KEYS && constants.STORAGE_KEYS.SPIDER_NEST) ||
    'gemstreak_spider_nest';

  function getArea() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return chrome.storage.local;
    }
    return null;
  }

  function serializeNestState(nest, spider, aiState) {
    if (!nest) return null;
    return {
      version: 1,
      nestId: nest.nestId,
      createdAt: nest.createdAt,
      updatedAt: Date.now(),
      durationMs: nest.durationMs,
      elapsedMs: Math.round(nest.elapsedMs || 0),
      phase: nest.phase,
      progressPct: nest.progressPct || 0,
      complete: Boolean(nest.complete),
      cluster: nest.cluster
        ? {
            sectorId: nest.cluster.sectorId,
            cx: Math.round(nest.cluster.cx),
            cy: Math.round(nest.cluster.cy),
            nx: nest.cluster.nx,
            ny: nest.cluster.ny,
            radius: Math.round(nest.cluster.radius),
            anchors: (nest.cluster.anchors || []).map((a) => ({
              id: a.id,
              x: Math.round(a.x),
              y: Math.round(a.y),
              nx: a.nx,
              ny: a.ny,
              kind: a.kind,
              descriptor: a.descriptor,
            })),
          }
        : null,
      threads: (nest.threads || []).map((t) => ({
        id: t.id,
        type: t.type,
        x1: Number(t.x1.toFixed(1)),
        y1: Number(t.y1.toFixed(1)),
        x2: Number(t.x2.toFixed(1)),
        y2: Number(t.y2.toFixed(1)),
        sag: t.sag,
        startMs: t.startMs,
        endMs: t.endMs,
        built: Boolean(t.built),
        progress: Number((t.progress || 0).toFixed(3)),
        vibration: 0,
        damaged: Boolean(t.damaged),
      })),
      spider: spider
        ? {
            x: Math.round(spider.x),
            y: Math.round(spider.y),
            angle: Number((spider.angle || 0).toFixed(3)),
            travelMode: spider.travelMode || 'crawl',
          }
        : null,
      aiState: aiState || 'EXPLORING',
    };
  }

  function load() {
    const area = getArea();
    if (!area) return Promise.resolve(null);
    return new Promise((resolve) => {
      area.get([STORAGE_KEY], (items) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve((items && items[STORAGE_KEY]) || null);
      });
    });
  }

  function save(snapshot) {
    const area = getArea();
    if (!area || !snapshot) return Promise.resolve(false);
    return new Promise((resolve) => {
      area.set({ [STORAGE_KEY]: snapshot }, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(false);
          return;
        }
        resolve(true);
      });
    });
  }

  function clear() {
    const area = getArea();
    if (!area) return Promise.resolve();
    return new Promise((resolve) => {
      area.remove([STORAGE_KEY], () => resolve());
    });
  }

  return Object.freeze({
    STORAGE_KEY,
    serializeNestState,
    load,
    save,
    clear,
  });
});
