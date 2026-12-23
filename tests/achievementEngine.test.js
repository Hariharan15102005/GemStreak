'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const constants = require('../scripts/constants.js');
const engine = require('../scripts/achievementEngine.js');

test('exact gemstone palette (10 HEX colors) and exactly five non-overlapping tiers exist', () => {
  assert.equal(constants.TIERS.length, 5);
  const byId = constants.TIER_BY_ID;

  assert.equal(byId.gold.primary, '#806000');
  assert.equal(byId.gold.accent, '#D4AF37');
  assert.equal(byId.diamond.primary, '#075477');
  assert.equal(byId.diamond.accent, '#168AAD');
  assert.equal(byId.ruby.primary, '#780D2D');
  assert.equal(byId.ruby.accent, '#B51645');
  assert.equal(byId.kryptonite.primary, '#14532D');
  assert.equal(byId.kryptonite.accent, '#22A447');
  assert.equal(byId.obsidian.primary, '#51216F');
  assert.equal(byId.obsidian.accent, '#A855F7');

  assert.deepEqual(
    constants.TIERS_ASCENDING.map((t) => t.id),
    ['gold', 'diamond', 'ruby', 'kryptonite', 'obsidian']
  );

  const asc = constants.TIERS_ASCENDING;
  assert.equal(byId.none.min, 0);
  assert.equal(byId.none.max, 0);
  assert.equal(asc[0].min, 1);
  for (let i = 1; i < asc.length; i++) {
    assert.equal(asc[i].min, asc[i - 1].max + 1);
  }
  assert.equal(asc[asc.length - 1].max, Infinity);
});

test('all threshold boundaries map accurately for total Accepted submissions', () => {
  const cases = [
    [0, 'none'],
    [1, 'gold'],
    [2, 'gold'],
    [3, 'diamond'],
    [4, 'diamond'],
    [5, 'diamond'],
    [6, 'ruby'],
    [9, 'ruby'],
    [10, 'kryptonite'],
    [19, 'kryptonite'],
    [20, 'obsidian'],
    [50, 'obsidian'],
  ];

  for (const [count, expectedTierId] of cases) {
    assert.equal(
      engine.getTierForCount(count).id,
      expectedTierId,
      `Expected count=${count} -> '${expectedTierId}'`
    );
  }
});

test('next-tier progress messages use Accepted submission wording', () => {
  assert.equal(engine.getNextTierProgress(0).remaining, 1);
  assert.equal(engine.getNextTierProgress(0).message, '1 more Accepted submission to unlock GOLD.');
  assert.equal(engine.getNextTierProgress(4).remaining, 2);
  assert.equal(engine.getNextTierProgress(4).message, '2 more Accepted submissions to unlock RUBY.');
  assert.equal(engine.getNextTierProgress(19).next.id, 'obsidian');
  assert.equal(engine.getNextTierProgress(19).remaining, 1);
  assert.equal(engine.getNextTierProgress(20).next, null);
  assert.equal(engine.getNextTierProgress(20).progressPct, 100);
});

test('same problem accepted once = 1 (Gold), accepted three times = 3 (Diamond)', () => {
  const ts = Math.floor(Date.UTC(2026, 11, 23, 10, 0, 0) / 1000);

  const once = engine.analyzeSubmissions(
    [{ id: 1, title_slug: 'two-sum', timestamp: ts, status_display: 'Accepted' }],
    { timeZoneMode: 'UTC', todayKey: '2026-12-23' }
  );
  assert.equal(once.today.acceptedCount, 1);
  assert.equal(once.today.tier.id, 'gold');

  const threeTimes = engine.analyzeSubmissions(
    [
      { id: 10, title_slug: 'two-sum', timestamp: ts, status_display: 'Accepted' },
      { id: 11, title_slug: 'two-sum', timestamp: ts + 30, status_display: 'Accepted' },
      { id: 12, title_slug: 'two-sum', timestamp: ts + 60, status_display: 'Accepted' },
    ],
    { timeZoneMode: 'UTC', todayKey: '2026-12-23' }
  );
  assert.equal(threeTimes.today.acceptedCount, 3);
  assert.equal(threeTimes.today.tier.id, 'diamond');
  assert.equal(threeTimes.totals.totalAcceptedSubmissions, 3);
  // Slugs metadata is still retained even though counting does not deduplicate by slug.
  assert.deepEqual(threeTimes.daily['2026-12-23'].slugs, ['two-sum']);
});

test('mixed repeated and distinct problems count every individual Accepted submission', () => {
  const ts = Math.floor(Date.UTC(2026, 11, 23, 11, 0, 0) / 1000);

  // Spec example: A, A, B, C => 4 Accepted submissions (Diamond)
  const example = [
    { id: 1, titleSlug: 'prob-a', timestamp: ts, statusDisplay: 'Accepted' },
    { id: 2, titleSlug: 'prob-a', timestamp: ts + 10, statusDisplay: 'Accepted' },
    { id: 3, titleSlug: 'prob-b', timestamp: ts + 20, statusDisplay: 'Accepted' },
    { id: 4, titleSlug: 'prob-c', timestamp: ts + 30, statusDisplay: 'Accepted' },
  ];
  const res = engine.analyzeSubmissions(example, { timeZoneMode: 'UTC', todayKey: '2026-12-23' });
  assert.equal(res.today.acceptedCount, 4);
  assert.equal(res.today.tier.id, 'diamond');

  // Three different problems accepted once each => 3 (Diamond)
  const threeDiff = engine.analyzeSubmissions(
    [
      { id: 11, titleSlug: 'p1', timestamp: ts, statusDisplay: 'Accepted' },
      { id: 12, titleSlug: 'p2', timestamp: ts + 10, statusDisplay: 'Accepted' },
      { id: 13, titleSlug: 'p3', timestamp: ts + 20, statusDisplay: 'Accepted' },
    ],
    { timeZoneMode: 'UTC', todayKey: '2026-12-23' }
  );
  assert.equal(threeDiff.today.acceptedCount, 3);
  assert.equal(threeDiff.today.tier.id, 'diamond');
});

test('excludes non-Accepted and Pending submissions strictly', () => {
  const dayTs = Math.floor(Date.UTC(2026, 11, 20, 12, 0, 0) / 1000);
  const subs = [
    { id: 1, titleSlug: 'p1', timestamp: dayTs, statusDisplay: 'Accepted' },
    { id: 2, titleSlug: 'p2', timestamp: dayTs + 10, statusDisplay: 'Wrong Answer' },
    { id: 3, titleSlug: 'p3', timestamp: dayTs + 20, statusDisplay: 'Time Limit Exceeded' },
    { id: 4, titleSlug: 'p4', timestamp: dayTs + 30, statusDisplay: 'Runtime Error' },
    { id: 5, titleSlug: 'p5', timestamp: dayTs + 40, statusDisplay: 'Compilation Error' },
    { id: 6, titleSlug: 'p6', timestamp: dayTs + 50, statusDisplay: 'Memory Limit Exceeded' },
    { id: 7, titleSlug: 'p7', timestamp: dayTs + 60, statusDisplay: 'Accepted', is_pending: 'Pending' },
    { id: 8, titleSlug: 'p8', timestamp: dayTs + 70, statusDisplay: 'Accepted', isPending: true },
    { id: 9, titleSlug: 'p9', timestamp: dayTs + 80, statusDisplay: 'Failed' },
    { id: 10, titleSlug: 'p1', timestamp: dayTs + 90, status_display: 'Accepted' },
  ];

  const analysis = engine.analyzeSubmissions(subs, {
    timeZoneMode: 'UTC',
    todayKey: '2026-12-20',
  });

  // Only ids 1 and 10 count (even though both are slug 'p1').
  assert.equal(analysis.today.acceptedCount, 2);
  assert.equal(analysis.today.tier.id, 'gold');
  assert.equal(analysis.totals.totalAcceptedSubmissions, 2);
});

test('duplicate records with identical submission ID count only once', () => {
  const ts = Math.floor(Date.UTC(2026, 11, 22, 12, 0, 0) / 1000);

  const merged = engine.mergeSubmissions(
    [
      { id: '10', title_slug: 'a', timestamp: ts, status_display: 'Accepted' },
      { id: '11', title_slug: 'b', timestamp: ts + 10, status_display: 'Wrong Answer' },
    ],
    [
      { id: 10, titleSlug: 'a', timestamp: ts, statusDisplay: 'Accepted' },
      { id: 12, titleSlug: 'a', timestamp: ts + 20, statusDisplay: 'Accepted' },
    ]
  );

  // IDs 10 and 12 are kept (same slug, different IDs). Duplicate ID 10 & WA ID 11 removed.
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, '12');
  assert.equal(merged[1].id, '10');

  // Even if duplicate IDs are passed straight into analyzeSubmissions, they count once.
  const analysis = engine.analyzeSubmissions(
    [
      { id: '500', titleSlug: 'a', timestamp: ts, statusDisplay: 'Accepted' },
      { id: '500', titleSlug: 'a', timestamp: ts, statusDisplay: 'Accepted' },
      { id: '501', titleSlug: 'a', timestamp: ts + 15, statusDisplay: 'Accepted' },
    ],
    { timeZoneMode: 'UTC', todayKey: '2026-12-22' }
  );
  assert.equal(analysis.today.acceptedCount, 2);
  assert.equal(analysis.totals.totalAcceptedSubmissions, 2);
});

test('same problem accepted on different days counts on each respective day', () => {
  const day1 = Math.floor(Date.UTC(2026, 11, 20, 15, 0, 0) / 1000);
  const day2 = Math.floor(Date.UTC(2026, 11, 21, 15, 0, 0) / 1000);

  const subs = [
    { id: 1, titleSlug: 'lru-cache', timestamp: day1, statusDisplay: 'Accepted' },
    { id: 2, titleSlug: 'lru-cache', timestamp: day2, statusDisplay: 'Accepted' },
    { id: 3, titleSlug: 'lru-cache', timestamp: day2 + 60, statusDisplay: 'Accepted' },
  ];

  const analysis = engine.analyzeSubmissions(subs, {
    timeZoneMode: 'UTC',
    todayKey: '2026-12-21',
  });

  assert.equal(analysis.daily['2026-12-20'].acceptedCount, 1);
  assert.equal(analysis.daily['2026-12-20'].tierId, 'gold');
  assert.equal(analysis.daily['2026-12-21'].acceptedCount, 2);
  assert.equal(analysis.daily['2026-12-21'].tierId, 'gold');
  assert.equal(analysis.totals.totalAcceptedSubmissions, 3);
  assert.equal(analysis.totals.goldDays, 2);
  assert.equal(analysis.totals.currentStreak, 2);
});

test('handles missing/malformed data and timezone boundaries safely', () => {
  const empty = engine.analyzeSubmissions(null, { timeZoneMode: 'UTC', todayKey: '2026-12-23' });
  assert.equal(empty.today.acceptedCount, 0);
  assert.equal(empty.today.tier.id, 'none');

  const malformed = engine.analyzeSubmissions(
    [null, undefined, {}, { id: 1 }, { id: 2, statusDisplay: 'Accepted' }],
    { timeZoneMode: 'UTC', todayKey: '2026-12-23' }
  );
  assert.equal(malformed.today.acceptedCount, 0);

  const ts = Math.floor(Date.UTC(2026, 11, 22, 22, 30, 0) / 1000); // Dec 22 UTC / Dec 23 IST
  const boundary = [
    { id: 1, titleSlug: 'p1', timestamp: ts, statusDisplay: 'Accepted' },
    { id: 2, titleSlug: 'p1', timestamp: ts + 60, statusDisplay: 'Accepted' },
    { id: 3, titleSlug: 'p1', timestamp: ts + 120, statusDisplay: 'Accepted' },
  ];
  const utc = engine.analyzeSubmissions(boundary, { timeZoneMode: 'UTC', todayKey: '2026-12-23' });
  assert.equal(utc.daily['2026-12-22'].tierId, 'diamond');
  assert.equal(utc.today.acceptedCount, 0);

  const ist = engine.analyzeSubmissions(boundary, {
    timeZoneMode: 'Asia/Kolkata',
    todayKey: '2026-12-23',
  });
  assert.equal(ist.daily['2026-12-23'].tierId, 'diamond');
  assert.equal(ist.today.acceptedCount, 3);
});

test('computes all five historical tier totals including repeated-slug days', () => {
  const makeDay = (dayOfMonth, count) => {
    const base = Math.floor(Date.UTC(2026, 10, dayOfMonth, 9, 0, 0) / 1000);
    // Repeated same problem slug intentionally — every Accepted ID counts!
    return Array.from({ length: count }, (_, idx) => ({
      id: `${dayOfMonth}_${idx}`,
      titleSlug: 'two-sum',
      timestamp: base + idx * 30,
      statusDisplay: 'Accepted',
    }));
  };

  const subs = [
    ...makeDay(1, 2),   // gold (2)
    ...makeDay(2, 5),   // diamond (5)
    ...makeDay(3, 6),   // ruby (6)
    ...makeDay(4, 10),  // kryptonite (10)
    ...makeDay(5, 20),  // obsidian (20)
  ];

  const res = engine.analyzeSubmissions(subs, {
    timeZoneMode: 'UTC',
    todayKey: '2026-11-06',
  });

  assert.equal(res.totals.goldDays, 1);
  assert.equal(res.totals.diamondDays, 1);
  assert.equal(res.totals.rubyDays, 1);
  assert.equal(res.totals.kryptoniteDays, 1);
  assert.equal(res.totals.obsidianDays, 1);
  assert.equal(res.totals.totalGemDays, 5);
  assert.equal(res.totals.totalAcceptedSubmissions, 43);
  assert.equal(res.totals.currentStreak, 5);
  assert.equal(res.highestDay.dateKey, '2026-11-05');
  assert.equal(res.highestDay.acceptedCount, 20);
  assert.equal(res.highestDay.tierId, 'obsidian');
});
