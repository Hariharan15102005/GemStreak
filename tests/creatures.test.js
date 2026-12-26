'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const creatures = require('../scripts/creatures.js');
const creatureArt = require('../scripts/creatureArt.js');
const creatureBehaviour = require('../scripts/creatureBehaviour.js');
const soundManagerMod = require('../scripts/soundManager.js');

test('all 23 exact evolution milestone boundaries match mandatory configuration', () => {
  const cases = [
    [0, 'baby-griffin', 1],
    [249, 'baby-griffin', 1],
    [250, 'hydra', 2],
    [499, 'hydra', 2],
    [500, 'godzilla', 3],
    [999, 'godzilla', 3],
    [1000, 'kraken', 4],
    [1499, 'kraken', 4],
    [1500, 'king-kong', 5],
    [1999, 'king-kong', 5],
    [2000, 'phoenix', 6],
    [2499, 'phoenix', 6],
    [2500, 'war-titan', 7],
    [2999, 'war-titan', 7],
    [3000, 'leviathan', 8],
    [3499, 'leviathan', 8],
    [3500, 'behemoth', 9],
    [3999, 'behemoth', 9],
    [4000, 'cosmic-dragon', 10],
    [4499, 'cosmic-dragon', 10],
    [4500, 'world-eater', 11],
    [4999, 'world-eater', 11],
    [5000, 'the-eternal-god', 12],
  ];

  assert.equal(creatures.CREATURES.length, 12);
  for (const [solved, expectedId, expectedLevel] of cases) {
    const evo = creatures.computeEvolution(solved);
    assert.equal(evo.highestUnlocked.id, expectedId, `solved=${solved}`);
    assert.equal(evo.evolutionLevel, expectedLevel, `level for solved=${solved}`);
  }
});

test('exact status panel example: 2,250 -> Phoenix (6/12) -> War Titan (250 left, 50%)', () => {
  const evo = creatures.computeEvolution(2250);
  assert.equal(evo.active.id, 'phoenix');
  assert.equal(evo.active.name, 'PHOENIX');
  assert.equal(evo.evolutionLevel, 6);
  assert.equal(evo.totalLevels, 12);
  assert.equal(evo.next.id, 'war-titan');
  assert.equal(evo.next.name, 'WAR TITAN');
  assert.equal(evo.remaining, 250);
  assert.equal(evo.progressPct, 50);
  assert.equal(evo.unlockedIds.length, 6);
  assert.equal(creatures.computeEvolution(5000).next, null);
  assert.equal(creatures.computeEvolution(5000).progressPct, 100);
});

test('locked creatures cannot be equipped via computeEvolution', () => {
  const evo = creatures.computeEvolution(400, 'phoenix');
  assert.equal(evo.highestUnlocked.id, 'hydra');
  assert.equal(evo.active.id, 'hydra');
  assert.equal(creatures.isCreatureUnlocked('godzilla', 499), false);
  assert.equal(creatures.isCreatureUnlocked('godzilla', 500), true);

  const custom = creatures.computeEvolution(2250, 'baby-griffin');
  assert.equal(custom.highestUnlocked.id, 'phoenix');
  assert.equal(custom.active.id, 'baby-griffin');
});

test('all 12 creatures render distinct unlocked SVGs and locked silhouettes', () => {
  const seen = new Set();
  for (const c of creatures.CREATURES) {
    const unlocked = creatureArt.renderCreatureSvg(c.id, { locked: false, size: 120 });
    const locked = creatureArt.renderCreatureSvg(c.id, { locked: true, size: 120 });
    assert.ok(unlocked.startsWith('<svg ') && unlocked.includes('</svg>'));
    assert.ok(locked.includes('is-locked-silhouette'));
    const geoKey = unlocked.replace(new RegExp(c.id, 'g'), 'ID').replace(/#[0-9A-Fa-f]{3,6}/g, '#CLR');
    assert.ok(!seen.has(geoKey), `Duplicate geometry on ${c.id}`);
    seen.add(geoKey);
  }
  assert.equal(seen.size, 12);

  // Verify Godzilla atomic dorsal glow is dim during normal idle and only charges during SPECIAL_ACTION/INTERACTING.
  const css = fs.readFileSync(path.join(__dirname, '..', 'creatures.css'), 'utf8');
  assert.match(css, /\.gs-svg-godzilla:not\(\.is-locked-silhouette\)\s+\.c-dorsal\s*\{[^}]*opacity:\s*0\.38/);
  assert.match(css, /\.gs-state-special_action\[data-gs-creature="godzilla"\]\s+\.c-dorsal/);
});

test('16 functional states exist and locomotion lifecycles transition cleanly', () => {
  const expected = [
    'ENTERING', 'IDLE', 'EXPLORING', 'FLYING', 'WALKING', 'SWIMMING',
    'FLOATING', 'LANDING', 'TAKING_OFF', 'TURNING', 'BREATHING',
    'OBSERVING', 'RESTING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
  ];
  assert.deepEqual(Object.keys(creatures.STATES).sort(), expected.sort());

  // Flyer lifecycle: TAKING_OFF -> FLYING -> LANDING -> IDLE/RESTING
  const phoenix = creatures.getCreatureById('phoenix');
  assert.equal(creatureBehaviour.pickNextState(phoenix, { currentState: 'TAKING_OFF' }), 'FLYING');
  assert.equal(creatureBehaviour.pickNextState(phoenix, { currentState: 'FLYING' }), 'LANDING');
  const afterLand = creatureBehaviour.pickNextState(phoenix, { currentState: 'LANDING', rng: () => 0.9 });
  assert.ok(afterLand === 'IDLE' || afterLand === 'RESTING');

  // The Eternal God never walks.
  const eternal = creatures.getCreatureById('the-eternal-god');
  assert.ok(!eternal.allowedStates.includes('WALKING'));
  assert.equal(creatureBehaviour.pickNextState(eternal, { currentState: 'ENTERING' }), 'FLOATING');

  // Leviathan enters into SWIMMING.
  const leviathan = creatures.getCreatureById('leviathan');
  assert.equal(creatureBehaviour.pickNextState(leviathan, { currentState: 'ENTERING' }), 'SWIMMING');

  // King Kong respects special action cooldown.
  const kong = creatures.getCreatureById('king-kong');
  assert.notEqual(
    creatureBehaviour.pickNextState(kong, {
      currentState: 'IDLE',
      now: 10000,
      lastSpecialAt: 5000,
      rng: () => 0.01,
    }),
    'SPECIAL_ACTION'
  );
  assert.equal(
    creatureBehaviour.pickNextState(kong, {
      currentState: 'IDLE',
      now: 40000,
      lastSpecialAt: 0,
      rng: () => 0.01,
    }),
    'SPECIAL_ACTION'
  );

  // Every creature maps sound categories cleanly for key states.
  assert.equal(creatureBehaviour.getSoundCategoryForState('TAKING_OFF'), 'takeoff');
  assert.equal(creatureBehaviour.getSoundCategoryForState('LANDING'), 'landing');
  assert.equal(creatureBehaviour.getSoundCategoryForState('WALKING'), 'footstep');
  assert.equal(creatureBehaviour.getSoundCategoryForState('SPECIAL_ACTION'), 'special');
});

test('safe virtual landing zones stay strictly inside viewport boundaries', () => {
  for (const zoneId of Object.keys(creatureBehaviour.SAFE_ZONES)) {
    const pos = creatureBehaviour.computeZonePosition(zoneId, 1280, 720, 146, 146);
    assert.ok(pos.left >= 16 && pos.left <= 1280 - 146 - 16, `zone ${zoneId} left out of bounds`);
    assert.ok(pos.top >= 64 && pos.top <= 720 - 146 - 16, `zone ${zoneId} top out of bounds`);
  }
  // Tiny viewport clamping never goes negative.
  const tiny = creatureBehaviour.computeZonePosition('br', 200, 180, 146, 146);
  assert.ok(tiny.left >= 16 && tiny.top >= 16);
});

test('soundManager defaults muted, clamps volume, handles missing AudioContext, and disposes cleanly', () => {
  const snd = soundManagerMod.createSoundManager();
  const initial = snd.getState();
  assert.equal(initial.soundEnabled, false);
  assert.equal(initial.soundMuted, true);
  assert.equal(initial.audible, false);
  // Playing while muted or without AudioContext returns false safely (never throws).
  assert.equal(snd.play('special', 'godzilla'), false);

  snd.updateSettings({ soundEnabled: true, soundMuted: false, masterVolume: 2.5, creatureSoundIntensity: -1 });
  const updated = snd.getState();
  assert.equal(updated.masterVolume, 1);
  assert.equal(updated.creatureSoundIntensity, 0);
  assert.equal(updated.audible, false); // intensity 0 keeps it silent

  snd.updateSettings({ creatureSoundIntensity: 0.8 });
  assert.equal(snd.getState().audible, true);
  // Still safely returns false in Node where window.AudioContext does not exist.
  assert.equal(snd.play('roar', 'king-kong'), false);

  snd.dispose();
  assert.equal(snd.getState().unlocked, false);
  assert.equal(snd.getState().activeVoices, 0);
});

test('all 12 creatures have unique click-to-activate configs and bespoke CSS rules', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'creatures.css'), 'utf8');
  const seenActionIds = new Set();

  for (const c of creatures.CREATURES) {
    assert.ok(c.clickAction, `Missing clickAction on ${c.id}`);
    assert.ok(!seenActionIds.has(c.clickAction.id), `Duplicate clickAction.id: ${c.clickAction.id}`);
    seenActionIds.add(c.clickAction.id);
    assert.ok(c.clickAction.label && c.clickAction.durationMs >= 2000);
    assert.ok(c.clickAction.soundSequence.length >= 1);
    assert.ok(
      css.includes(`[data-gs-click-action="${c.clickAction.id}"]`),
      `Missing bespoke CSS animation rule for ${c.id} (${c.clickAction.id})`
    );
  }
  assert.equal(seenActionIds.size, 12);
});

test('click engine runs each creature individually, queues at most 1 rapid click, locks during EVOLVING, and returns cleanly', async () => {
  const makeMockEl = () => {
    const classes = new Set();
    const attrs = new Map();
    const props = {};
    return {
      classes,
      attrs,
      classList: {
        add: (...xs) => xs.forEach((x) => classes.add(x)),
        remove: (...xs) => xs.forEach((x) => classes.delete(x)),
        toggle: (x, force) => (force ? classes.add(x) : classes.delete(x)),
        contains: (x) => classes.has(x),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      style: {
        setProperty: (k, v) => { props[k] = v; },
      },
    };
  };

  for (const c of creatures.CREATURES) {
    const el = makeMockEl();
    const bursts = [];
    const sounds = [];
    const ctrl = creatureBehaviour.createController(el, c, {
      interactive: true,
      roaming: true,
      reducedMotion: true, // Uses short 700ms completion for fast deterministic test.
      soundManager: { play: (cat, prof) => sounds.push(`${cat}:${prof}`) },
      onClickBurst: ({ creature, action }) => bursts.push(`${creature.id}:${action.id}`),
    });

    // Lock check during evolution cinematic.
    ctrl.setEvolving(true);
    assert.equal(ctrl.triggerClickAction().reason, 'evolving');
    ctrl.setEvolving(false);

    // Trigger signature click action.
    const r1 = ctrl.triggerClickAction();
    assert.equal(r1.triggered, true, `${c.id} should trigger`);
    assert.equal(r1.actionId, c.clickAction.id);
    assert.ok(el.classes.has('gs-click-active'));
    assert.equal(el.attrs.get('data-gs-click-action'), c.clickAction.id);
    assert.equal(bursts.length, 1);
    assert.equal(bursts[0], `${c.id}:${c.clickAction.id}`);
    assert.ok(sounds.length >= 1, `${c.id} should emit at least its immediate sound cue`);

    // Rapid second click queues at most 1; third rapid click is ignored safely.
    const r2 = ctrl.triggerClickAction();
    const r3 = ctrl.triggerClickAction();
    assert.equal(r2.queued, true, `${c.id} should queue 1 follow-up`);
    assert.equal(r3.reason, 'busy', `${c.id} should ignore 3rd rapid click`);

    // Pause cleanly resets active click state & cancels timers (never gets stuck).
    ctrl.setPaused(true);
    assert.equal(ctrl.getClickState().isPlaying, false);
    assert.equal(el.classes.has('gs-click-active'), false);
    ctrl.destroy();
  }
});

test('universal interaction system contains zero hardcoded creature IDs and supports future creatures automatically', () => {
  const ids = creatures.CREATURES.map((c) => c.id);
  const files = [
    path.join(__dirname, '..', 'scripts', 'creatureBehaviour.js'),
    path.join(__dirname, '..', 'scripts', 'creatureStage.js'),
    path.join(__dirname, '..', 'popup.js'),
  ];
  for (const fp of files) {
    const src = fs.readFileSync(fp, 'utf8');
    for (const id of ids) {
      assert.ok(
        !src.includes(`'${id}'`) && !src.includes(`"${id}"`),
        `Hardcoded creature id '${id}' found in ${path.basename(fp)}`
      );
    }
  }

  // Brand-new hypothetical future creature (not in CREATURES catalog at all!).
  const futureCreature = {
    id: 'astral-manta',
    locomotion: 'swimmer',
    particleType: 'aqua',
    allowedStates: ['IDLE', 'OBSERVING', 'SWIMMING', 'FLOATING', 'SPECIAL_ACTION'],
    behaviour: { interactionResponse: 'fin_tilt' },
  };

  const single = creatureBehaviour.resolveInteractionProfile(futureCreature, 'single_click');
  assert.equal(single.movementType, 'swim_sweep');
  assert.equal(single.waveType, 'aqua');
  assert.equal(single.isRare, false);
  assert.equal(single.soundSequence[0].category, 'breathing');

  const dbl = creatureBehaviour.resolveInteractionProfile(futureCreature, 'double_click');
  assert.equal(dbl.isRare, true);
  assert.equal(dbl.doubleWave, true);
  assert.ok(dbl.durationMs > single.durationMs);
  assert.ok(dbl.burstCount > single.burstCount);

  const hover = creatureBehaviour.resolveInteractionProfile(futureCreature, 'hover');
  assert.equal(hover.id, 'hover_observe');
  assert.equal(hover.label, 'fin_tilt');
});

test('profile page companion never displays creature name, caption, plate, or title text', () => {
  const stageSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'creatureStage.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'creatures.css'), 'utf8');
  assert.ok(!stageSrc.includes('gs-stage-plate'));
  assert.ok(!stageSrc.includes('gs-stage-dot'));
  assert.ok(!cssSrc.includes('.gs-stage-plate'));
  assert.ok(!stageSrc.includes("actor.setAttribute(\n      'title'"));
  assert.ok(stageSrc.includes('includeLabel: false'));

  for (const c of creatures.CREATURES) {
    const svg = creatureArt.renderCreatureSvg(c.id, { size: 120, includeLabel: false });
    assert.ok(svg.includes('aria-hidden="true"'));
    assert.ok(!svg.includes('aria-label='));
    assert.ok(!svg.includes('<title'));
    assert.ok(!svg.includes('<text'));
    // Strip tags & comments: zero visible text inside the SVG.
    const visibleText = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '').trim();
    assert.equal(visibleText, '');
  }
});

test('global companion layout detection, safe zones, and persistent state hydration work across pages', () => {
  globalThis.GemStreak = globalThis.GemStreak || {};
  globalThis.GemStreak.creatures = creatures;
  globalThis.GemStreak.creatureArt = creatureArt;
  globalThis.GemStreak.creatureBehaviour = creatureBehaviour;
  const creatureStage = require('../scripts/creatureStage.js');

  assert.equal(creatureStage.detectPageLayout('/'), 'home');
  assert.equal(creatureStage.detectPageLayout('/problems/two-sum/description/'), 'problem');
  assert.equal(creatureStage.detectPageLayout('/contest/weekly-contest-420/'), 'contest');
  assert.equal(creatureStage.detectPageLayout('/submissions/'), 'submissions');
  assert.equal(creatureStage.detectPageLayout('/discuss/'), 'discuss');
  assert.equal(creatureStage.detectPageLayout('/u/coder42/'), 'profile');
  assert.equal(creatureStage.detectPageLayout('/explore/'), 'general');

  const phoenix = creatures.getCreatureById('phoenix');
  assert.deepEqual(creatureStage.getLayoutAllowedZones('problem', phoenix), ['br', 'tr']);
  assert.deepEqual(creatureStage.getLayoutAllowedZones('contest', phoenix), ['br', 'bl']);
  assert.deepEqual(creatureStage.getLayoutAllowedZones('submissions', phoenix), ['br', 'bl']);
  assert.deepEqual(creatureStage.getLayoutAllowedZones('profile', phoenix), phoenix.behaviour.roamZones);

  // Hydrating persisted snapshot skips entrance and preserves zone, facing, and state.
  const mockEl = {
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    removeAttribute() {},
    style: { setProperty() {} },
  };
  const ctrl = creatureBehaviour.createController(mockEl, phoenix, {
    initialZoneId: 'bl',
    initialFacing: -1,
    initialState: 'OBSERVING',
    initialLastSpecialAt: 123456,
    skipEntrance: true,
    reducedMotion: true,
  });

  const snap = ctrl.getSnapshot();
  assert.equal(snap.zoneId, 'bl');
  assert.equal(snap.facing, -1);
  assert.equal(snap.state, 'OBSERVING');
  assert.equal(snap.lastSpecialAt, 123456);

  // Switching to problem page layout shifts out of 'bl' into a safe edge zone without resetting state.
  ctrl.setAllowedZones(['br', 'tr']);
  assert.ok(['br', 'tr'].includes(ctrl.getZone()));
  assert.equal(ctrl.getState(), 'OBSERVING');
  ctrl.destroy();

  // Verify top-frame guard, storage fallback & label-free rule remain enforced in content.js.
  const contentSrc = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
  assert.ok(contentSrc.includes('window !== window.top'));
  assert.ok(contentSrc.includes('COMPANION_STATE'));
  assert.ok(contentSrc.includes('loadFallbackFromStorage'));

  // Verify manifest loads storageManager.js BEFORE creatureStage.js so persistence works.
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  const jsList = manifest.content_scripts[0].js;
  assert.ok(
    jsList.indexOf('scripts/storageManager.js') < jsList.indexOf('scripts/creatureStage.js'),
    'storageManager.js must load before creatureStage.js in manifest.json'
  );
  assert.deepEqual(manifest.content_scripts[0].matches, ['https://leetcode.com/*']);
});

test('5-tier progressive physical evolution grows anatomy and 3D math works with zero hardcoded names', () => {
  const creature3d = require('../scripts/creature3d.js');

  assert.equal(creatures.EVOLUTION_TIERS.length, 5);
  assert.deepEqual(
    creatures.EVOLUTION_TIERS.map((t) => t.name),
    ['Awakening', 'Evolved', 'Ascendant', 'Legendary', 'Mythical Apex']
  );

  // Inside Phoenix's band (2000..2500): Tier 1 at 2000, Tier 3 at 2250, Tier 5 at 2450+.
  const phx = creatures.getCreatureById('phoenix');
  assert.equal(creatures.computeEvolutionTier(2000, phx).tier, 1);
  assert.equal(creatures.computeEvolutionTier(2250, phx).tier, 3);
  assert.equal(creatures.computeEvolutionTier(2450, phx).tier, 5);

  // Inside Godzilla's band (500..1000): Tier 1 at 500, Tier 3 at 750, Tier 5 at 900+.
  const gz = creatures.getCreatureById('godzilla');
  assert.equal(creatures.computeEvolutionTier(500, gz).tier, 1);
  assert.equal(creatures.computeEvolutionTier(750, gz).tier, 3);
  assert.equal(creatures.computeEvolutionTier(900, gz).tier, 5);

  // Verify genuine anatomical growth across Tier 1 -> Tier 5.
  const hydra = creatures.getCreatureById('hydra');
  assert.equal(creature3d.computeTierAnatomy(hydra, 1).headCount, 2);
  assert.equal(creature3d.computeTierAnatomy(hydra, 5).headCount, 6);

  const kraken = creatures.getCreatureById('kraken');
  assert.equal(creature3d.computeTierAnatomy(kraken, 1).tentacleCount, 4);
  assert.equal(creature3d.computeTierAnatomy(kraken, 5).tentacleCount, 8);

  const godzillaT1 = creature3d.computeTierAnatomy(gz, 1);
  const godzillaT5 = creature3d.computeTierAnatomy(gz, 5);
  assert.ok(godzillaT5.spineCount > godzillaT1.spineCount);
  assert.ok(godzillaT5.scale > godzillaT1.scale);

  const leviathan = creatures.getCreatureById('leviathan');
  assert.ok(creature3d.computeTierAnatomy(leviathan, 5).segmentCount > creature3d.computeTierAnatomy(leviathan, 1).segmentCount);

  const eternal = creatures.getCreatureById('the-eternal-god');
  assert.equal(creature3d.computeTierAnatomy(eternal, 1).ringCount, 1);
  assert.equal(creature3d.computeTierAnatomy(eternal, 5).ringCount, 3);
  assert.equal(creature3d.computeTierAnatomy(eternal, 5).wingPairs, 2);

  // 3D rotation & perspective projection math.
  const r = creature3d.rotate3D({ x: 10, y: 0, z: 0 }, Math.PI / 2, 0);
  assert.ok(Math.abs(r.x) < 1e-6 && Math.abs(r.z - 10) < 1e-6);
  const near = creature3d.project3D({ x: 20, y: 0, z: -40 }, 60, 60, 260, 1);
  const far = creature3d.project3D({ x: 20, y: 0, z: 40 }, 60, 60, 260, 1);
  assert.ok(near.sx > far.sx, 'closer points must project larger than farther points');

  // Zero creature-id / creature-name branching inside creature3d.js (uses anatomy3d.archetype only).
  const src3d = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'creature3d.js'), 'utf8');
  assert.ok(!/creature\.id\s*===/.test(src3d), 'Must not branch on creature.id in creature3d.js');
  assert.ok(!/creature\.name\s*===/.test(src3d), 'Must not branch on creature.name in creature3d.js');
  assert.ok(src3d.includes('anatomy.archetype'));
});

test('shared biomechanics module covers 10 locomotion profiles, 2-bone IK, wing folding, waves, multi-head AI & sleep poses', () => {
  const bio = require('../scripts/biomechanics.js');

  assert.equal(Object.keys(bio.LOCOMOTION_PROFILES).length, 10);
  for (const c of creatures.CREATURES) {
    assert.ok(Array.isArray(c.locomotionProfiles) && c.locomotionProfiles.length >= 1);
    for (const pid of c.locomotionProfiles) {
      assert.ok(bio.LOCOMOTION_PROFILES[pid], `Unknown locomotion profile ${pid} on ${c.id}`);
    }
    assert.ok(bio.SLEEP_POSES[c.sleepPose], `Unknown sleepPose ${c.sleepPose} on ${c.id}`);
  }

  // 2-bone IK preserves exact bone lengths & never outputs NaN even beyond max reach.
  const ik = bio.solveTwoBoneIK({ x: 0, y: 0 }, { x: 100, y: 0 }, 12, 12, 1);
  assert.ok(Number.isFinite(ik.joint.x) && Number.isFinite(ik.end.x));
  const d1 = Math.hypot(ik.joint.x - ik.root.x, ik.joint.y - ik.root.y);
  const d2 = Math.hypot(ik.end.x - ik.joint.x, ik.end.y - ik.joint.y);
  assert.ok(Math.abs(d1 - 12) < 0.15);
  assert.ok(Math.abs(d2 - 12) < 0.15);

  // 3-joint wing folds noticeably during RESTING/sleep.
  const openWing = bio.solveWingJoints({ x: 0, y: 0, z: 0 }, 1, 40, 0.2, 0);
  const foldedWing = bio.solveWingJoints({ x: 0, y: 0, z: 0 }, 1, 40, 0.2, 1);
  assert.ok(foldedWing.tip.x < openWing.tip.x * 0.5, 'folded wing tip should retract close to torso');

  // Travelling wave chain generates N+1 ordered nodes and curls cleanly.
  const straight = bio.solveWaveChain({ x: 0, y: 0, z: 0 }, 5, 8, 1.0, { amp: 6, curl: 0 });
  const coiled = bio.solveWaveChain({ x: 0, y: 0, z: 0 }, 5, 8, 1.0, { amp: 6, curl: 0.8 });
  assert.equal(straight.length, 6);
  assert.notEqual(Math.round(straight[5].y), Math.round(coiled[5].y));

  // Independent Hydra multi-head AI diverges while idle, closes eyes on sleep, opens jaws on attack.
  const heads = bio.createHeadBrains(6, () => 0.3);
  assert.equal(heads.length, 6);
  assert.notEqual(heads[0].yaw, heads[5].yaw);
  bio.stepHeadBrains(heads, 0.5, { sleeping: true });
  assert.ok(heads.every((h) => h.eyeClosed === true));
  bio.stepHeadBrains(heads, 0.5, { attacking: true });
  assert.ok(heads.every((h) => h.jawOpen > 0.5));

  // Gait solver alternates limbs when moving, freezes at 0 when idle.
  const still = bio.solveGait('quadrupedal_walk', 1.2, false);
  assert.ok(still.limbs.every((l) => l.swing === 0 && l.grounded));
  const walk = bio.solveGait('quadrupedal_walk', 0.8, true);
  assert.equal(walk.limbs.length, 4);
  assert.ok(walk.limbs[0].swing !== walk.limbs[1].swing);

  // Action preparation -> execution -> recovery envelope.
  assert.equal(bio.evaluateActionPhase(0.1).stage, 'preparation');
  assert.equal(bio.evaluateActionPhase(0.5).stage, 'execution');
  assert.equal(bio.evaluateActionPhase(0.9).stage, 'recovery');

  // Sleep envelope returns distinct parameters for bird_tuck vs tentacle_wrap.
  assert.ok(bio.computeSleepEnvelope('bird_tuck', 1).headTuck > 0.5);
  assert.ok(bio.computeSleepEnvelope('tentacle_wrap', 1).curl > 0.5);

  // Zero hardcoded creature IDs inside biomechanics.js.
  const bioSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'biomechanics.js'), 'utf8');
  assert.ok(!/creature\.id\s*===/.test(bioSrc));
});

test('creature3d.mount renders all 12 creatures across IDLE, SPECIAL_ACTION & RESTING with zero errors', () => {
  const creature3d = require('../scripts/creature3d.js');

  const noop = () => {};
  const gradMock = () => ({ addColorStop: noop });
  const ctxMock = {
    save: noop, restore: noop, scale: noop, translate: noop, rotate: noop,
    clearRect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, arc: noop, ellipse: noop, fill: noop, stroke: noop,
    setLineDash: noop,
    createRadialGradient: gradMock,
    createLinearGradient: gradMock,
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'round',
    globalAlpha: 1, globalCompositeOperation: 'source-over', shadowColor: '', shadowBlur: 0,
  };
  const canvasMock = {
    width: 0, height: 0, style: {}, className: '', parentElement: null,
    setAttribute: noop, getContext: () => ctxMock,
    remove() { this.parentElement = null; },
  };
  const hostMock = {
    innerHTML: '',
    appendChild(child) { child.parentElement = hostMock; },
  };

  const prevDoc = global.document;
  const prevRaf = global.requestAnimationFrame;
  const prevCaf = global.cancelAnimationFrame;
  global.document = { createElement: () => ({ ...canvasMock, style: {} }) };
  global.requestAnimationFrame = () => 1;
  global.cancelAnimationFrame = noop;

  try {
    for (const c of creatures.CREATURES) {
      for (const tier of [1, 3, 5]) {
        const renderer = creature3d.mount(hostMock, c, {
          width: 124, height: 124, tier, reducedMotion: true,
        });
        assert.ok(renderer, `mount failed for ${c.id}`);
        // Exercise IDLE, SPECIAL_ACTION (beams/wings/heads/tentacles!), and RESTING (sleep poses!)
        renderer.update({ state: 'IDLE', tier });
        renderer.update({ state: 'SPECIAL_ACTION', tier, isRare: true });
        renderer.update({ state: 'RESTING', tier });
        renderer.destroy();
      }
    }
  } finally {
    global.document = prevDoc;
    global.requestAnimationFrame = prevRaf;
    global.cancelAnimationFrame = prevCaf;
  }
});
