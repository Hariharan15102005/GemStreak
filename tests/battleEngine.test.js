'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const creatures = require('../scripts/creatures.js');
const permMod = require('../scripts/battle/battlePermissionManager.js');
const battleMod = require('../scripts/battle/creatureBattleEngine.js');
const ctrlMod = require('../scripts/battle/battleController.js');

test('peaceful coexistence is permanent default: battlePermission=false & battleActive=false', () => {
  const pm = permMod.createPermissionManager();
  assert.deepEqual(pm.getStatus(), { battlePermission: false, battleActive: false });

  // Proximity / non-click / random / scrolling events are ALWAYS rejected!
  assert.equal(pm.requestBattlePermission({ explicitSpiderClick: false, hasEquippedCreature: true }).allowed, false);
  assert.equal(pm.requestBattlePermission({ hasEquippedCreature: true }).allowed, false);
  assert.deepEqual(pm.getStatus(), { battlePermission: false, battleActive: false });
});

test('strict creature protection guards block invalid battles with exact user-friendly messages', () => {
  const pm = permMod.createPermissionManager();

  const noCreature = pm.requestBattlePermission({ explicitSpiderClick: true, hasEquippedCreature: false });
  assert.equal(noCreature.allowed, false);
  assert.equal(noCreature.message, 'Equip a mythical creature to challenge the spider!');

  const sameSpecies = pm.requestBattlePermission({
    explicitSpiderClick: true, hasEquippedCreature: true, creatureIsSpider: true,
  });
  assert.equal(sameSpecies.allowed, false);
  assert.equal(sameSpecies.message, 'Equip a mythical creature to challenge the spider!');

  assert.equal(
    pm.requestBattlePermission({
      explicitSpiderClick: true, hasEquippedCreature: true, isPreviewMode: true,
    }).reason,
    'preview_mode'
  );
  assert.equal(
    pm.requestBattlePermission({
      explicitSpiderClick: true, hasEquippedCreature: true, isEvolving: true,
    }).reason,
    'creature_evolving'
  );
  assert.equal(
    pm.requestBattlePermission({
      explicitSpiderClick: true, hasEquippedCreature: true, isProtectedInteraction: true,
    }).reason,
    'creature_busy'
  );
  assert.equal(
    pm.requestBattlePermission({
      explicitSpiderClick: true, hasEquippedCreature: true, creatureVisible: false,
    }).reason,
    'creature_hidden'
  );
});

test('full 7-stage battle runs on explicit spider click, restores creature state, survives spider, and resets permission', () => {
  const log = [];
  const notices = [];
  const mockVfx = {
    showNotice: (t, s) => notices.push({ t, s }),
    fireSpecialStrike: () => log.push('vfx:special'),
    destroy: () => log.push('vfx:destroy'),
  };
  const mockCreatureHandle = {
    getPosition: () => ({ x: 900, y: 600 }),
    requestBattleControl: () => {
      log.push('creature:grant');
      return { allowed: true, savedState: 'OBSERVING' };
    },
    triggerBattleSpecial: () => log.push('creature:special'),
    triggerBattleVictory: () => log.push('creature:victory'),
    releaseBattleControl: (saved) => log.push(`creature:restore:${saved}`),
  };
  const mockSpiderHandle = {
    getPosition: () => ({ x: 100, y: 120 }),
    onBattleChallenge: () => log.push('spider:challenge'),
    onBattleRetreat: () => log.push('spider:retreat'),
    onBattleEnd: () => log.push('spider:end'),
  };

  const bc = ctrlMod.createBattleController({ manualTick: true, animator: mockVfx });
  const phoenix = creatures.getCreatureById('phoenix');

  // Start battle via explicit spider click
  const start = bc.requestBattleFromSpiderClick({
    explicitSpiderClick: true,
    creature: phoenix,
    creatureVisible: true,
    isPreviewMode: false,
    isEvolving: false,
    isProtectedInteraction: false,
    creatureHandle: mockCreatureHandle,
    spiderHandle: mockSpiderHandle,
    pointer: { x: 100, y: 120 },
  });
  assert.equal(start.started, true);
  assert.equal(start.stage, 'CHALLENGE');
  assert.equal(start.effect.style, 'flame');
  assert.deepEqual(bc.getPermissionStatus(), { battlePermission: true, battleActive: true });

  // Repeated clicks while active CANNOT start duplicate battle!
  const dup = bc.requestBattleFromSpiderClick({
    explicitSpiderClick: true,
    creature: phoenix,
    creatureHandle: mockCreatureHandle,
    spiderHandle: mockSpiderHandle,
  });
  assert.equal(dup.started, false);
  assert.equal(dup.reason, 'battle_already_active');

  // Step through all 7 stages cleanly until completion
  const seenStages = new Set(['CHALLENGE']);
  for (let i = 0; i < 40 && bc.isBattleActive(); i++) {
    const ev = bc.stepBattle(300);
    seenStages.add(ev.stage);
  }
  for (const st of ['CHALLENGE', 'STANDOFF', 'COMBAT', 'SPECIAL_ATTACK', 'SPIDER_RETREAT', 'VICTORY', 'RETURN', 'COMPLETE']) {
    assert.ok(seenStages.has(st), `Missing battle stage ${st}`);
  }

  // Exact lifecycle verification
  assert.ok(log.includes('creature:grant'));
  assert.ok(log.includes('spider:challenge'));
  assert.ok(log.includes('creature:special'));
  assert.ok(log.includes('vfx:special'));
  assert.ok(log.includes('spider:retreat'));
  assert.ok(log.includes('creature:victory'));
  assert.ok(log.includes('creature:restore:OBSERVING'));
  assert.ok(log.includes('spider:end'));

  // Battle result & permission reset
  assert.deepEqual(bc.getPermissionStatus(), { battlePermission: false, battleActive: false });
  assert.equal(notices[0].t, 'MYTHICAL CREATURE – VICTORY');
  assert.equal(notices[0].s, 'SPIDER – RETREATED');
  assert.equal(bc.getLastResult().outcome, 'CREATURE_VICTORY');
  bc.destroy();
});

test('all 4 battle modules contain zero hardcoded creature IDs and resolve creature-specific styles', () => {
  const dir = path.join(__dirname, '..', 'scripts', 'battle');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.equal(files.length, 4);

  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const c of creatures.CREATURES) {
      assert.ok(!src.includes(`'${c.id}'`) && !src.includes(`"${c.id}"`), `Hardcoded ${c.id} in ${f}`);
    }
  }

  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('phoenix')).style, 'flame');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('godzilla')).style, 'atomic');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('cosmic-dragon')).style, 'cosmic');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('world-eater')).style, 'shadow');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('the-eternal-god')).style, 'divine');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('leviathan')).style, 'aqua');

  const contentSrc = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
  assert.ok(contentSrc.includes('BATTLE_STATE'));
});
