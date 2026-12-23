'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const creatures = require('../scripts/creatures.js');
const previewSession = require('../scripts/previewSession.js');
const constants = require('../scripts/constants.js');

function makeTrackedResources(label, log) {
  return {
    clearTimers: () => log.push(`${label}:clearTimers`),
    stopAudio: () => log.push(`${label}:stopAudio`),
    destroyController: () => log.push(`${label}:destroyController`),
    destroyRenderer: () => log.push(`${label}:destroyRenderer`),
    removeListeners: () => log.push(`${label}:removeListeners`),
    clearDom: () => log.push(`${label}:clearDom`),
  };
}

test('initial session reflects real equipped creature and unlock rules', () => {
  const session = previewSession.createPreviewSession({
    creaturesMod: creatures,
    initialEquipped: {
      equippedCreatureId: 'phoenix',
      lifetimeUniqueSolved: 300,
    },
  });

  const view = session.getViewState();
  assert.equal(view.equippedCreatureId, 'phoenix');
  assert.equal(view.previewCreatureId, 'phoenix');
  assert.equal(view.isPreviewing, false);
  assert.equal(view.isEquippedPreview, true);
  assert.equal(view.isLockedPreview, false);
  assert.equal(view.canEquip, false);
  assert.deepEqual(view.unlockedIds, ['baby-griffin', 'phoenix']);
  assert.equal(view.previewTier.tier, 2); // 300 in [250, 500) -> Evolved (Tier 2)
  session.dispose();
});

test('previewing unlocked creature is temporary and never auto-equips', async () => {
  const persistedCalls = [];
  const session = previewSession.createPreviewSession({
    creaturesMod: creatures,
    initialEquipped: {
      equippedCreatureId: 'phoenix',
      lifetimeUniqueSolved: 600, // baby-griffin, phoenix, hydra unlocked
    },
  });

  const res = session.selectPreview('hydra');
  assert.equal(res.ok, true);
  assert.equal(res.view.previewCreatureId, 'hydra');
  assert.equal(res.view.equippedCreatureId, 'phoenix'); // unchanged!
  assert.equal(res.view.isPreviewing, true);
  assert.equal(res.view.isLockedPreview, false);
  assert.equal(res.view.canEquip, true);
  assert.equal(persistedCalls.length, 0);

  // Closing without equipping leaves equipped creature unchanged.
  session.dispose();
  assert.equal(session.isDisposed(), true);
  assert.equal(session.getViewState().equippedCreatureId, 'phoenix');
  assert.equal(persistedCalls.length, 0);
});

test('previewing locked creature works in Tier 1 without mutating progress or allowing equip', async () => {
  let persistCalled = false;
  const session = previewSession.createPreviewSession({
    creaturesMod: creatures,
    initialEquipped: {
      equippedCreatureId: 'baby-griffin',
      lifetimeUniqueSolved: 120, // only baby-griffin unlocked
    },
  });

  const res = session.selectPreview('the-eternal-god');
  assert.equal(res.ok, true);
  assert.equal(res.view.previewCreatureId, 'the-eternal-god');
  assert.equal(res.view.equippedCreatureId, 'baby-griffin');
  assert.equal(res.view.isPreviewing, true);
  assert.equal(res.view.isLockedPreview, true);
  assert.equal(res.view.canEquip, false);
  assert.equal(res.view.remainingToUnlock, 4880);
  assert.equal(res.view.previewTier.tier, 1); // Tier 1 Awakening for locked preview
  assert.equal(res.view.lifetimeUniqueSolved, 120);
  assert.deepEqual(res.view.unlockedIds, ['baby-griffin']);

  // Attempt to equip a locked creature must fail cleanly without calling persistFn.
  const equipRes = await session.equipCurrentPreview(async () => {
    persistCalled = true;
    return { ok: true };
  });
  assert.equal(equipRes.ok, false);
  assert.equal(equipRes.reason, 'locked');
  assert.equal(persistCalled, false);
  assert.equal(session.getViewState().equippedCreatureId, 'baby-griffin');

  // Return to equipped cleanly restores the real companion view.
  const back = session.returnToEquipped();
  assert.equal(back.ok, true);
  assert.equal(back.view.previewCreatureId, 'baby-griffin');
  assert.equal(back.view.isPreviewing, false);
  assert.equal(back.view.isLockedPreview, false);
  session.dispose();
});

test('rapid creature switching disposes previous resources and rejects stale mounts', () => {
  const log = [];
  const session = previewSession.createPreviewSession({
    creaturesMod: creatures,
    initialEquipped: { equippedCreatureId: 'baby-griffin', lifetimeUniqueSolved: 2250 },
  });

  const s1 = session.selectPreview('phoenix');
  assert.equal(session.registerResources(s1.seq, makeTrackedResources('phoenix', log)), true);

  // Switch rapidly to hydra -> phoenix must be fully torn down immediately.
  const s2 = session.selectPreview('hydra');
  assert.ok(log.includes('phoenix:destroyRenderer'));
  assert.ok(log.includes('phoenix:destroyController'));
  assert.ok(log.includes('phoenix:clearTimers'));
  assert.ok(log.includes('phoenix:stopAudio'));
  assert.ok(log.includes('phoenix:clearDom'));

  // Late registration from stale s1 must be disposed immediately instead of leaking.
  const lateOk = session.registerResources(s1.seq, makeTrackedResources('stale-phoenix', log));
  assert.equal(lateOk, false);
  assert.ok(log.includes('stale-phoenix:destroyRenderer'));
  assert.ok(log.includes('stale-phoenix:destroyController'));

  // Register s2, then rapidly switch to godzilla -> hydra destroyed.
  assert.equal(session.registerResources(s2.seq, makeTrackedResources('hydra', log)), true);
  const s3 = session.selectPreview('godzilla');
  assert.ok(log.includes('hydra:destroyRenderer'));
  assert.ok(log.includes('hydra:destroyController'));

  assert.equal(session.registerResources(s3.seq, makeTrackedResources('godzilla', log)), true);

  // Closing popup tears down active godzilla exactly once (dispose is idempotent).
  assert.equal(session.dispose(), true);
  assert.ok(log.includes('godzilla:destroyRenderer'));
  assert.ok(log.includes('godzilla:destroyController'));
  assert.ok(log.includes('godzilla:removeListeners'));

  const beforeSecondDispose = log.length;
  assert.equal(session.dispose(), false);
  assert.equal(log.length, beforeSecondDispose);
});

test('explicit equip persists only unlocked creature and reopening creates a fresh session', async () => {
  const persisted = [];
  let storedEquipped = 'phoenix';
  const lifetimeUniqueSolved = 2250; // up to godzilla unlocked

  // Popup session #1: preview godzilla, explicitly click Equip.
  const p1 = previewSession.createPreviewSession({
    creaturesMod: creatures,
    initialEquipped: { equippedCreatureId: storedEquipped, lifetimeUniqueSolved },
  });
  p1.selectPreview('godzilla');
  assert.equal(storedEquipped, 'phoenix'); // still unchanged while previewing

  const equipOk = await p1.equipCurrentPreview(async (creatureId) => {
    persisted.push(creatureId);
    storedEquipped = creatureId;
    return {
      ok: true,
      state: {
        evolution: creatures.computeEvolution(lifetimeUniqueSolved, storedEquipped),
      },
    };
  });
  assert.equal(equipOk.ok, true);
  assert.deepEqual(persisted, ['godzilla']);
  assert.equal(storedEquipped, 'godzilla');
  assert.equal(p1.getViewState().equippedCreatureId, 'godzilla');
  assert.equal(p1.getViewState().isPreviewing, false);
  assert.equal(p1.getViewState().canEquip, false);
  p1.dispose();

  // Popup session #2 (reopen after refresh): starts fresh at newly equipped godzilla.
  const p2 = previewSession.createPreviewSession({
    creaturesMod: creatures,
    initialEquipped: { equippedCreatureId: storedEquipped, lifetimeUniqueSolved },
  });
  assert.equal(p2.getViewState().equippedCreatureId, 'godzilla');
  assert.equal(p2.getViewState().previewCreatureId, 'godzilla');
  assert.equal(p2.getViewState().isPreviewing, false);
  assert.equal(p2.getViewState().previewTier.tier, 3); // 2250 in [2000, 2500) -> Ascendant

  // Background sync during locked preview does not hijack preview or leak unlocks.
  p2.selectPreview('world-eater');
  p2.syncEquipped({ equippedCreatureId: 'godzilla', lifetimeUniqueSolved: 2260, unlockedIds: ['world-eater'] });
  assert.equal(p2.getViewState().previewCreatureId, 'world-eater');
  assert.equal(p2.getViewState().isLockedPreview, true);
  assert.equal(p2.getViewState().unlockedIds.includes('world-eater'), false);
  p2.dispose();
});

test('previewSession and popup contain zero hardcoded creature IDs and enforce cleanup/label rules', () => {
  const rootDir = path.join(__dirname, '..');
  const sessionSrc = fs.readFileSync(path.join(rootDir, 'scripts', 'previewSession.js'), 'utf8');
  const popupSrc = fs.readFileSync(path.join(rootDir, 'popup.js'), 'utf8');
  const popupHtml = fs.readFileSync(path.join(rootDir, 'popup.html'), 'utf8');

  for (const c of creatures.CREATURES) {
    assert.ok(!sessionSrc.includes(`'${c.id}'`) && !sessionSrc.includes(`"${c.id}"`), `Hardcoded ${c.id} in previewSession.js`);
    assert.ok(!popupSrc.includes(`'${c.id}'`) && !popupSrc.includes(`"${c.id}"`), `Hardcoded ${c.id} in popup.js`);
  }

  // Popup HTML loads previewSession.js before popup.js and exposes showroom controls.
  assert.ok(popupHtml.indexOf('scripts/previewSession.js') > 0);
  assert.ok(popupHtml.indexOf('scripts/previewSession.js') < popupHtml.indexOf('popup.js'));
  assert.ok(popupHtml.includes('id="equipCreatureBtn"'));
  assert.ok(popupHtml.includes('id="returnEquippedBtn"'));
  assert.ok(popupHtml.includes('id="previewNotice"'));
  // No creature-name element inside the preview stage/showcase.
  assert.ok(!popupHtml.includes('id="showcaseName"'));
  // Locked collection cards are never disabled in popup.js.
  assert.ok(!popupSrc.includes("disabled aria-disabled=\"true\""));
  // Nameless companion SVGs inside showroom.
  assert.ok(popupSrc.includes('includeLabel: false'));
  // Full lifecycle teardown hooks wired.
  assert.ok(popupSrc.includes("window.addEventListener('pagehide', teardownPopupPreview)"));
  assert.ok(popupSrc.includes("window.addEventListener('beforeunload', teardownPopupPreview)"));
  assert.ok(popupSrc.includes("window.addEventListener('unload', teardownPopupPreview)"));
  assert.ok(popupSrc.includes('removeEventListener'));

  // Exact 5 gemstone tiers & 10 HEX colors remain untouched.
  const expectedColors = {
    gold: ['#806000', '#D4AF37'],
    diamond: ['#075477', '#168AAD'],
    ruby: ['#780D2D', '#B51645'],
    kryptonite: ['#14532D', '#22A447'],
    obsidian: ['#51216F', '#A855F7'],
  };
  for (const [id, [primary, accent]] of Object.entries(expectedColors)) {
    assert.equal(constants.TIER_BY_ID[id].primary, primary);
    assert.equal(constants.TIER_BY_ID[id].accent, accent);
  }
});
