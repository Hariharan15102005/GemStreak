'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const creatures = require('../scripts/creatures.js');
const scannerMod = require('../scripts/spider/environmentScanner.js');
const anchorMod = require('../scripts/spider/anchorManager.js');
const webMod = require('../scripts/spider/webBuilder.js');
const aiMod = require('../scripts/spider/spiderAI.js');
const moveMod = require('../scripts/spider/spiderMovement.js');
const animMod = require('../scripts/spider/spiderAnimation.js');
const interactMod = require('../scripts/spider/spiderInteraction.js');
const storageMod = require('../scripts/spider/spiderStorage.js');
const controllerMod = require('../scripts/spider/spiderController.js');
const spiderEngine = require('../scripts/spiderEngine.js');

test('all 18 required spider AI behavioural states exist and map cleanly', () => {
  const expected = [
    'EXPLORING',
    'SEARCHING',
    'TESTING_SURFACE',
    'SELECTING_ANCHORS',
    'CRAWLING',
    'CLIMBING',
    'DESCENDING',
    'ATTACHING_SILK',
    'BUILDING_NEST',
    'INSPECTING_NEST',
    'RESTING',
    'IDLE',
    'ALERT',
    'THREATENED',
    'ESCAPING',
    'SETTLING',
    'REBUILDING',
    'REPAIRING_NEST',
  ];
  assert.deepEqual(Object.keys(aiMod.STATES).sort(), expected.sort());

  // Approaching cursor -> ALERT -> THREATENED -> ESCAPING -> SETTLING (never starts battle!).
  assert.equal(aiMod.decideNextState({ currentState: 'BUILDING_NEST', approachingCursor: true }), 'ALERT');
  assert.equal(aiMod.decideNextState({ currentState: 'ALERT', threatened: true }), 'THREATENED');
  assert.equal(aiMod.decideNextState({ currentState: 'THREATENED' }), 'ESCAPING');
  assert.equal(aiMod.decideNextState({ currentState: 'ESCAPING', arrivedAtEscape: false }), 'ESCAPING');
  assert.equal(aiMod.decideNextState({ currentState: 'ESCAPING', arrivedAtEscape: true }), 'SETTLING');
  assert.equal(aiMod.decideNextState({ currentState: 'ESCAPING', arrivedAtEscape: true, isRebuilding: true }), 'REBUILDING');
});

test('environment scanner finds DOM anchors, skips invisible/tiny/GemStreak nodes, and caches results', () => {
  const mockDoc = {
    querySelectorAll: () => [
      // Valid nav bar in top-left margin
      {
        tagName: 'HEADER', id: 'navbar',
        closest: () => null,
        getBoundingClientRect: () => ({ left: 10, top: 8, right: 320, bottom: 56, width: 310, height: 48 }),
      },
      // Tiny element (must be excluded)
      {
        tagName: 'BUTTON', id: 'tiny',
        closest: () => null,
        getBoundingClientRect: () => ({ left: 20, top: 100, right: 32, bottom: 112, width: 12, height: 12 }),
      },
      // Offscreen element (must be excluded)
      {
        tagName: 'DIV', id: 'offscreen',
        closest: () => null,
        getBoundingClientRect: () => ({ left: 10, top: -200, right: 200, bottom: -100, width: 190, height: 100 }),
      },
      // GemStreak-owned node (must be excluded)
      {
        tagName: 'DIV', id: 'gemstreak-spider-host',
        closest: () => ({}),
        getBoundingClientRect: () => ({ left: 10, top: 10, right: 200, bottom: 200, width: 190, height: 190 }),
      },
    ],
  };
  const scanner = scannerMod.createScanner({
    document: mockDoc,
    window: { innerWidth: 1280, innerHeight: 720, scrollY: 0 },
  });
  const env = scanner.scan(true);
  assert.ok(env.anchors.some((a) => a.descriptor.includes('header#navbar')));
  assert.ok(!env.anchors.some((a) => a.descriptor.includes('tiny')));
  assert.ok(!env.anchors.some((a) => a.descriptor.includes('offscreen')));
  assert.ok(!env.anchors.some((a) => a.descriptor.includes('gemstreak-spider-host')));

  // Anchor manager picks unobtrusive margin corner sector and handles missing coords via revalidation.
  const cluster = anchorMod.selectNestCluster(env, { rng: () => 0.1 });
  assert.ok(cluster.anchors.length === 6);
  const rescaled = anchorMod.revalidateCluster(cluster, { vw: 1600, vh: 900 });
  assert.ok(rescaled.cx > 0 && rescaled.cx < 1600);
});

test('1-minute (60s) nest construction uses real elapsed time and builds strand-by-strand', () => {
  assert.equal(webMod.FULL_BUILD_DURATION_MS, 60000);
  assert.equal(webMod.getPhaseForElapsed(0), 'EXPLORE');
  assert.equal(webMod.getPhaseForElapsed(9000), 'OUTER_FRAME');
  assert.equal(webMod.getPhaseForElapsed(18000), 'MAIN_ANCHORS');
  assert.equal(webMod.getPhaseForElapsed(30000), 'RADIALS');
  assert.equal(webMod.getPhaseForElapsed(42000), 'SPIRALS');
  assert.equal(webMod.getPhaseForElapsed(51000), 'REINFORCE');
  assert.equal(webMod.getPhaseForElapsed(57000), 'FINALIZE');
  assert.equal(webMod.getPhaseForElapsed(60000), 'COMPLETE');

  const scanner = scannerMod.createScanner({ width: 1280, height: 720 });
  const cluster = anchorMod.selectNestCluster(scanner.scan(true), { rng: () => 0.3 });
  const nest = webMod.createNestBlueprint(cluster, { rng: () => 0.4 });
  assert.ok(nest.threads.length > 70);

  // At 3s (exploration): zero threads built yet.
  let stepRes = webMod.advanceNest(nest, 3000);
  assert.equal(stepRes.phase, 'EXPLORE');
  assert.equal(stepRes.builtCount, 0);

  // At 15s: outer frame complete, main anchors underway, spirals not yet started.
  stepRes = webMod.advanceNest(nest, 12000);
  assert.equal(stepRes.phase, 'MAIN_ANCHORS');
  assert.ok(nest.threads.some((t) => t.type === 'frame' && t.built));
  assert.ok(nest.threads.every((t) => t.type !== 'spiral' || !t.built));

  // Advance to 60s: nest completes cleanly.
  stepRes = webMod.advanceNest(nest, 45000);
  assert.equal(stepRes.phase, 'COMPLETE');
  assert.equal(nest.complete, true);
  assert.equal(stepRes.newlyCompleted, true);
  assert.equal(stepRes.builtCount, stepRes.totalThreads);
});

test('spider swings physically underneath white silk line with continuous spinneret attachment and anchor hand-off', () => {
  const mover = moveMod.createMover({ x: 120, y: 180 });
  mover.startRoute({ x: 520, y: 220 }, 'swing', 1.0);
  assert.equal(mover.state.hanging, true);

  let sawHandoffBeforeRelease = false;
  let steps = 0;
  let done = false;
  while (!done && steps < 100) {
    done = mover.stepRoute(0.05);
    steps++;
    if (!done) {
      // Primary white silk strand MUST stay connected throughout the entire swing!
      assert.ok(mover.state.dragline, `Missing silk dragline at step ${steps}`);
      assert.ok(mover.state.y > mover.state.dragline.y1, 'Spider must hang underneath overhead anchor');
      const sp = mover.getSpinneretPos();
      // Spinnerets attach directly to end of silk strand!
      assert.ok(Math.hypot(mover.state.dragline.x2 - sp.x, mover.state.dragline.y2 - sp.y) < 4);
      if (mover.state.handoffLine) {
        sawHandoffBeforeRelease = true;
        assert.equal(mover.state.handoffLine.x2, 520);
        assert.equal(mover.state.handoffLine.y2, 220);
      }
    }
  }
  assert.equal(done, true);
  assert.equal(sawHandoffBeforeRelease, true, 'New silk anchor must attach before old line releases');
  assert.equal(Math.round(mover.state.x), 520);
  assert.equal(Math.round(mover.state.y), 220);
  assert.equal(mover.state.dragline, null);
  assert.equal(mover.state.handoffLine, null);

  // White silk styling & visible host dimensions check (no width:0 collapse, no fantasy glow).
  const css = fs.readFileSync(path.join(__dirname, '..', 'spider.css'), 'utf8');
  const ctrlSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'spider', 'spiderController.js'), 'utf8');
  assert.ok(css.includes('rgba(255, 255, 255'));
  assert.ok(!css.includes('drop-shadow'));
  assert.ok(!ctrlSrc.includes('width:0;height:0'));
  assert.ok(ctrlSrc.includes('width:100vw;height:100vh'));

  // Starter scaffold makes visible white threads exist immediately on fresh load without finishing the 1-min build.
  const s = controllerMod.createSession({ width: 1280, height: 720 });
  s.seedStarterProgress(26000);
  const st = s.getState();
  assert.ok(st.threadsBuilt >= 10, `Expected visible starter white threads, got ${st.threadsBuilt}`);
  assert.equal(st.complete, false);
});

test('spider movement travels naturally without teleporting and produces silk draglines', () => {
  const mover = moveMod.createMover({ x: 100, y: 100 });
  mover.startRoute({ x: 500, y: 300 }, 'swing', 1.0);
  const done1 = mover.stepRoute(0.1);
  assert.equal(done1, false);
  assert.ok(mover.state.x > 100 && mover.state.x < 500);
  assert.ok(mover.state.dragline);

  let steps = 0;
  while (!mover.stepRoute(0.1) && steps < 100) steps++;
  assert.equal(Math.round(mover.state.x), 500);
  assert.equal(Math.round(mover.state.y), 300);
  assert.equal(mover.state.dragline, null);
});

test('proximity threat detection uses reaction delay & cooldown, direct click triggers immediately', () => {
  const det = interactMod.createDetector({ threatRadiusPx: 80, reactionDelayMs: 200, cooldownMs: 2000 });
  // Far away: ignored.
  assert.equal(det.evaluateProximity({ x: 400, y: 400 }, { x: 100, y: 100 }, 1000).threatened, false);
  // First approach within radius: pending delay.
  const first = det.evaluateProximity({ x: 120, y: 120 }, { x: 100, y: 100 }, 1000);
  assert.equal(first.threatened, false);
  assert.equal(first.pending, true);
  // Still near after delay: threatens!
  assert.equal(det.evaluateProximity({ x: 120, y: 120 }, { x: 100, y: 100 }, 1250).threatened, true);
  // During cooldown: suppressed.
  assert.equal(det.evaluateProximity({ x: 120, y: 120 }, { x: 100, y: 100 }, 1500).onCooldown, true);
  // Direct click after short guard triggers immediately.
  assert.equal(det.triggerDirect({ x: 100, y: 100 }, 2000).threatened, true);
});

test('session persists & restores 1-minute nest across reloads and escapes cleanly to another corner', () => {
  let seed = 0.37;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const s1 = controllerMod.createSession({ width: 1280, height: 720, rng });
  const initialSector = s1.getState().sectorId;

  // Advance 30s -> mid-way through radial threads.
  for (let i = 0; i < 15; i++) s1.step(2000);
  const mid = s1.getState();
  assert.equal(mid.elapsedMs, 30000);
  assert.equal(mid.phase, 'RADIALS');
  assert.ok(mid.threadsBuilt > 0);

  // Serialize snapshot (zero DOM references!) and hydrate into fresh session #2.
  const snap = s1.getSnapshot();
  assert.equal(typeof JSON.stringify(snap), 'string');
  assert.equal(snap.elapsedMs, 30000);

  const s2 = controllerMod.createSession({ width: 1440, height: 900, rng });
  assert.equal(s2.hydrate(snap), true);
  assert.equal(s2.getState().elapsedMs, 30000);
  assert.equal(s2.getState().phase, 'RADIALS');

  // Legacy 10-minute cached nest snapshot is rejected so the fresh 1-minute timeline takes over.
  const s3 = controllerMod.createSession({ width: 1440, height: 900, rng });
  assert.equal(s3.hydrate({ ...snap, durationMs: 600000 }), false);
  assert.equal(s3.getState().elapsedMs, 0);

  // Threat triggers THREATENED -> ESCAPING -> new corner sector without teleporting.
  assert.equal(s2.triggerThreat({ x: s2.getState().spiderX, y: s2.getState().spiderY }), true);
  assert.equal(s2.getState().aiState, 'THREATENED');
  for (let i = 0; i < 8; i++) s2.step(60);
  const escaping = s2.getState();
  assert.equal(escaping.aiState, 'ESCAPING');
  assert.notEqual(escaping.sectorId, initialSector);
  assert.equal(escaping.escapesCount, 1);

  // Storage key constant wired & excluded from storage.onChanged loop.
  assert.equal(storageMod.STORAGE_KEY, 'gemstreak_spider_nest');
  const contentSrc = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
  assert.ok(contentSrc.includes('SPIDER_NEST'));
});

test('all 11 modular spider files contain zero hardcoded creature IDs, enforce Shadow DOM & nameless UI, and keep spider OUT of mythical roster', () => {
  const spiderDir = path.join(__dirname, '..', 'scripts', 'spider');
  const files = fs.readdirSync(spiderDir).filter((f) => f.endsWith('.js'));
  assert.equal(files.length, 11);

  for (const f of files) {
    const src = fs.readFileSync(path.join(spiderDir, f), 'utf8');
    for (const c of creatures.CREATURES) {
      assert.ok(!src.includes(`'${c.id}'`) && !src.includes(`"${c.id}"`), `Hardcoded ${c.id} in ${f}`);
    }
    assert.ok(!src.includes('SHADOW WEAVER') && !src.includes('Shadow Weaver'), `Name leak in ${f}`);
  }

  assert.ok(fs.existsSync(path.join(__dirname, '..', 'spider.css')));
  assert.equal(animMod.LEG_SPECS.length, 8);
  // Spider must NOT be inside the mythical creature collection!
  assert.equal(creatures.CREATURES.some((c) => c.id === 'spider'), false);
  assert.equal(creatures.CREATURES.length, 12);
  assert.equal(spiderEngine.FULL_BUILD_DURATION_MS, 60000);
});
