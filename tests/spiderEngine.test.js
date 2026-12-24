'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const creatures = require('../scripts/creatures.js');
const spiderEngine = require('../scripts/spiderEngine.js');

test('level 3 creature is configured as living web-weaving spider at 500 solved', () => {
  const lv3 = creatures.CREATURES.find((c) => c.level === 3);
  assert.ok(lv3);
  assert.equal(lv3.id, 'spider');
  assert.equal(lv3.requiredSolved, 500);
  assert.equal(lv3.specialEngine, 'web_weaver');
  assert.equal(lv3.anatomy3d.legs, 8);
});

test('safe web zones stay inside margin corners and procedural web builds organically', () => {
  const zones = spiderEngine.computeSafeWebZones(1440, 900, 'viewport');
  assert.equal(zones.length, 6);
  for (const z of zones) {
    // Margin-only: never places a web hub across the central profile stats band (400..1040px).
    assert.ok(z.cx < 320 || z.cx > 1120, `Zone ${z.id} overlaps center at cx=${z.cx}`);
  }

  const web = spiderEngine.createWebPlan(zones[0]);
  assert.ok(web.frameStrands.length >= 6 && web.frameStrands.length <= 7); // 1 anchor + 5-6 frame sides
  assert.ok(web.radialStrands.length >= 10 && web.radialStrands.length <= 14);
  assert.ok(web.spiralStrands.length > 35);
  assert.equal(web.builtFrame, 0);
  assert.equal(web.builtRadials, 0);
  assert.equal(web.builtSpiral, 0);
});

test('simulation builds webs progressively strand-by-strand and relocates visibly on click', () => {
  let seed = 0.23;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const sim = spiderEngine.createSimulation({ width: 1280, height: 720, mode: 'viewport', rng });
  const initialZone = sim.getState().zoneId;
  const seenStates = new Set();

  // Step forward until web completes (progressive phases, never instant).
  for (let i = 0; i < 1800; i++) {
    sim.step(0.05);
    const st = sim.getState();
    seenStates.add(st.state);
    if (st.state === 'LINGER') break;
  }

  assert.ok(seenStates.has('TRAVELING'));
  assert.ok(seenStates.has('FRAME'));
  assert.ok(seenStates.has('RADIALS'));
  assert.ok(seenStates.has('SPIRAL'));
  assert.ok(seenStates.has('LINGER'));
  const completed = sim.getState();
  assert.equal(completed.websCompleted, 1);
  assert.equal(completed.builtFrame, completed.totalFrame);
  assert.equal(completed.builtRadials, completed.totalRadials);
  assert.equal(completed.builtSpiral, completed.totalSpiral);

  // Clicking pauses activity, triggers REACTING, moves to a DIFFERENT zone (no teleport!).
  const beforeX = completed.x;
  const beforeY = completed.y;
  const react = sim.triggerReaction();
  assert.notEqual(react.zoneId, initialZone);
  assert.equal(sim.getState().state, 'REACTING');

  // After reaction delay, spider is visibly TRAVELING toward the new web (not teleported).
  for (let i = 0; i < 12; i++) sim.step(0.05);
  const mid = sim.getState();
  assert.equal(mid.state, 'TRAVELING');
  assert.equal(mid.builtFrame, 0);
  const distMoved = Math.hypot(mid.x - beforeX, mid.y - beforeY);
  assert.ok(distMoved > 2, `Spider should visibly travel away, moved ${distMoved}px`);
});

test('spiderEngine contains zero hardcoded creature IDs and keeps overlay non-blocking & nameless', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'spiderEngine.js'), 'utf8');
  for (const c of creatures.CREATURES) {
    assert.ok(!src.includes(`'${c.id}'`) && !src.includes(`"${c.id}"`), `Hardcoded ${c.id} in spiderEngine.js`);
  }
  assert.ok(src.includes('pointer-events:none'));
  assert.ok(src.includes('aria-label\', \'Interact with companion\''));
  assert.ok(!src.includes('SHADOW WEAVER'));
  assert.ok(!src.includes('Shadow Weaver'));

  // Mocked Canvas 2D check verifies preview rendering & full teardown with zero errors.
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const mockCtx = {
    save: noop, restore: noop, scale: noop, clearRect: noop, translate: noop, rotate: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, bezierCurveTo: noop,
    quadraticCurveTo: noop, arc: noop, ellipse: noop, fill: noop, stroke: noop,
    createLinearGradient: makeGrad, createRadialGradient: makeGrad,
  };
  const removed = [];
  const makeNode = (tag) => ({
    tagName: tag.toUpperCase(),
    id: '', className: '', innerHTML: '', width: 0, height: 0,
    style: { cssText: '' },
    parentElement: true,
    setAttribute: noop, addEventListener: noop, removeEventListener: noop,
    getContext: () => mockCtx,
    appendChild: noop,
    remove() { removed.push(this.tagName); },
  });

  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  globalThis.document = {
    createElement: makeNode,
    querySelectorAll: () => [],
    body: makeNode('body'),
  };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = noop;
  try {
    const spiderCreature = creatures.getCreatureById('spider');
    const inst = spiderEngine.mount(makeNode('div'), spiderCreature, {
      mode: 'preview', width: 128, height: 118, reducedMotion: false,
    });
    assert.ok(inst);
    inst.triggerInteraction();
    assert.equal(inst.getState().reactionsTriggered, 1);
    inst.destroy();
    assert.ok(removed.includes('CANVAS'));
  } finally {
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  }
});
