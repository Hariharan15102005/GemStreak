'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const creatures = require('../scripts/creatures.js');
const permMod = require('../scripts/battle/battlePermissionManager.js');
const battleMod = require('../scripts/battle/creatureBattleEngine.js');
const posMod = require('../scripts/ecosystem/characterPositionManager.js');
const discMod = require('../scripts/ecosystem/creatureDiscoveryEngine.js');
const ecoMod = require('../scripts/ecosystem/ecosystemController.js');

test('non-overlapping corners: spider prefers top-right, mythical creature gets different corner', () => {
  const c1 = posMod.assignCorners({ preferredSpiderCorner: 'tr', preferredCreatureCorner: 'br' });
  assert.equal(c1.spiderCorner, 'tr');
  assert.equal(c1.creatureCorner, 'br');

  // If both request the same corner, creature automatically chooses a separate corner.
  const c2 = posMod.assignCorners({ preferredSpiderCorner: 'br', preferredCreatureCorner: 'br' });
  assert.notEqual(c2.spiderCorner, c2.creatureCorner);

  // Safe relocation avoids BOTH old spider corner AND creature corner.
  const next = posMod.pickSafeSpiderCorner('tr', 'br', () => 0.01);
  assert.notEqual(next, 'tr');
  assert.notEqual(next, 'br');
});

test('strict battle permission: ONLY clicking the mythical creature authorizes discovery & battle', () => {
  const pm = permMod.createPermissionManager();
  assert.deepEqual(pm.getStatus(), { battlePermission: false, battleActive: false });

  // Clicking the spider NEVER starts a battle!
  const spiderClick = pm.requestBattlePermission({
    explicitSpiderClick: true,
    hasEquippedCreature: true,
  });
  assert.equal(spiderClick.allowed, false);
  assert.equal(spiderClick.reason, 'spider_click_forbidden');

  // Proximity / scrolling / idle / refresh NEVER start battle!
  assert.equal(pm.requestBattlePermission({ hasEquippedCreature: true }).allowed, false);

  // Protected states block battle safely.
  assert.equal(
    pm.requestBattlePermission({ explicitCreatureClick: true, hasEquippedCreature: true, isPreviewMode: true }).reason,
    'preview_mode'
  );
  assert.equal(
    pm.requestBattlePermission({ explicitCreatureClick: true, hasEquippedCreature: true, isEvolving: true }).reason,
    'creature_evolving'
  );
  assert.equal(
    pm.requestBattlePermission({ explicitCreatureClick: true, hasEquippedCreature: true, isProtectedInteraction: true }).reason,
    'creature_busy'
  );
  assert.equal(
    pm.requestBattlePermission({ explicitCreatureClick: true, hasEquippedCreature: false }).reason,
    'no_equipped_creature'
  );

  // Valid explicit creature click authorizes!
  const ok = pm.requestBattlePermission({ explicitCreatureClick: true, hasEquippedCreature: true });
  assert.equal(ok.allowed, true);
  assert.deepEqual(pm.getStatus(), { battlePermission: true, battleActive: true });

  // Duplicate click while active is blocked.
  assert.equal(
    pm.requestBattlePermission({ explicitCreatureClick: true, hasEquippedCreature: true }).reason,
    'battle_already_active'
  );

  pm.releaseBattle();
  assert.deepEqual(pm.getStatus(), { battlePermission: false, battleActive: false });
});

test('full two-character discovery lifecycle: creature leaves corner, discovers nest, confronts, spider relocates, creature returns home', () => {
  const log = [];
  const notices = [];
  const positions = [];
  const mockVfx = {
    showNotice: (t, s) => notices.push({ t, s }),
    fireSpecialStrike: () => log.push('vfx:strike'),
  };
  let spiderNestPos = { x: 1120, y: 150 };
  const mockSpiderHandle = {
    getDiscoveryInfo: () => ({
      spiderPosition: { x: spiderNestPos.x, y: spiderNestPos.y },
      nestId: 'nest_1',
      nestPosition: { x: spiderNestPos.x, y: spiderNestPos.y, sectorId: 'tr' },
    }),
    onCreatureApproaching: () => log.push('spider:alert'),
    relocateAwayFrom: (_pos, avoidCorner) => {
      log.push(`spider:relocate:avoid_${avoidCorner}`);
      spiderNestPos = { x: 160, y: 150 };
      return { sectorId: 'tl', x: 160, y: 150, nestId: 'nest_2' };
    },
  };
  const mockCreatureHandle = {
    getPosition: () => ({ x: 1100, y: 580 }),
    requestDiscoveryControl: () => {
      log.push('creature:depart');
      return { allowed: true, savedState: 'OBSERVING' };
    },
    setPosition: (x, y, facing, phase) => positions.push({ x, y, facing, phase }),
    triggerConfrontation: () => log.push('creature:confront'),
    restoreAfterDiscovery: (saved) => log.push(`creature:return:${saved}`),
  };

  const eco = ecoMod.createEcosystemController({
    preferredSpiderCorner: 'tr',
    preferredCreatureCorner: 'br',
    manualTick: true,
    animator: mockVfx,
  });
  const phoenix = creatures.getCreatureById('phoenix');

  // Clicking spider does NOT start discovery!
  assert.equal(eco.handleCreatureClick({ explicitSpiderClick: true, creature: phoenix }).started, false);

  // Clicking mythical creature initiates full discovery!
  const started = eco.handleCreatureClick({
    explicitCreatureClick: true,
    creature: phoenix,
    creatureHandle: mockCreatureHandle,
    spiderHandle: mockSpiderHandle,
  });
  assert.equal(started.started, true);
  assert.equal(started.discoveredNestId, 'nest_1');

  // Repeated click during journey is blocked.
  assert.equal(
    eco.handleCreatureClick({
      explicitCreatureClick: true,
      creature: phoenix,
      creatureHandle: mockCreatureHandle,
      spiderHandle: mockSpiderHandle,
    }).started,
    false
  );

  // Step through entire discovery -> confront -> relocate -> victory -> return cycle.
  const seenPhases = new Set(['DEPARTING']);
  for (let i = 0; i < 120 && eco.isJourneyActive(); i++) {
    const ev = eco.step(200);
    seenPhases.add(ev.phase);
  }
  for (const ph of ['DEPARTING', 'SEARCHING', 'DISCOVERING_NEST', 'CONFRONTING', 'VICTORY', 'RETURNING', 'IDLE']) {
    assert.ok(seenPhases.has(ph), `Missing discovery phase ${ph}`);
  }

  // Smooth non-teleporting movement occurred between corners.
  const midTravel = positions.find((p) => p.phase === 'SEARCHING' && p.y < 520 && p.y > 160);
  assert.ok(midTravel, 'Creature should visibly travel between corners');

  assert.ok(log.includes('creature:depart'));
  assert.ok(log.includes('spider:alert'));
  assert.ok(log.includes('creature:confront'));
  assert.ok(log.includes('vfx:strike'));
  assert.ok(log.includes('spider:relocate:avoid_br'));
  assert.ok(log.includes('creature:return:OBSERVING'));
  assert.equal(notices[0].t, 'MYTHICAL CREATURE – VICTORY');
  assert.equal(notices[0].s, 'SPIDER – RETREATED');
  assert.equal(eco.getLastSpiderRelocation().sectorId, 'tl');
  assert.deepEqual(eco.getPermissionStatus(), { battlePermission: false, battleActive: false });

  // Clicking mythical creature AGAIN starts a brand-new encounter at spider's NEW nest (nest_2)!
  const second = eco.handleCreatureClick({
    explicitCreatureClick: true,
    creature: phoenix,
    creatureHandle: mockCreatureHandle,
    spiderHandle: {
      ...mockSpiderHandle,
      getDiscoveryInfo: () => ({
        spiderPosition: spiderNestPos,
        nestId: 'nest_2',
        nestPosition: { ...spiderNestPos, sectorId: 'tl' },
      }),
    },
  });
  assert.equal(second.started, true);
  assert.equal(second.discoveredTarget.x, 160);
  eco.destroy();
});

test('ecosystem and battle modules contain zero hardcoded creature IDs & resolve elemental effects', () => {
  for (const folder of ['battle', 'ecosystem']) {
    const dir = path.join(__dirname, '..', 'scripts', folder);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
    for (const f of files) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      for (const c of creatures.CREATURES) {
        assert.ok(!src.includes(`'${c.id}'`) && !src.includes(`"${c.id}"`), `Hardcoded ${c.id} in ${folder}/${f}`);
      }
    }
  }

  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('phoenix')).style, 'flame');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('godzilla')).style, 'atomic');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('cosmic-dragon')).style, 'cosmic');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('world-eater')).style, 'shadow');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('the-eternal-god')).style, 'divine');
  assert.equal(battleMod.resolveEffectStyle(creatures.getCreatureById('leviathan')).style, 'aqua');

  assert.ok(discMod.speedForLocomotion('flyer') > discMod.speedForLocomotion('walker'));
  const contentSrc = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
  assert.ok(contentSrc.includes('ECOSYSTEM_STATE'));
});
