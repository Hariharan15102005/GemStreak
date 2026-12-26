/**
 * GemStreak — Spider Engine Facade.
 * Delegates cleanly to the modular Shadow DOM Spider AI & Dynamic Nest Builder
 * (`scripts/spider/spiderController.js`) so existing callers stay 100% compatible.
 */
(function (root, factory) {
  let ctrlMod = null;
  let webMod = null;
  let anchorMod = null;
  if (typeof module !== 'undefined' && module.exports) {
    ctrlMod = require('./spider/spiderController.js');
    webMod = require('./spider/webBuilder.js');
    anchorMod = require('./spider/anchorManager.js');
  } else {
    const GS = root.GemStreak || {};
    ctrlMod = GS.spiderController;
    webMod = GS.spiderWebBuilder;
    anchorMod = GS.spiderAnchorManager;
  }
  const api = factory(ctrlMod, webMod, anchorMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.spiderEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (ctrlMod, webMod, anchorMod) {
  'use strict';

  function mount(containerEl, creature, initialOptions = {}) {
    return ctrlMod.mount(containerEl, creature, initialOptions);
  }

  return Object.freeze({
    HOST_ID: ctrlMod.HOST_ID,
    FULL_BUILD_DURATION_MS: webMod.FULL_BUILD_DURATION_MS,
    createSession: ctrlMod.createSession,
    computeCornerSectors: anchorMod.getCornerSectors,
    mount,
  });
});
