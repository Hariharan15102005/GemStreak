'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const dateUtils = require('../scripts/dateUtils.js');

test('midnight boundary conversion between UTC, IST (UTC+5:30), and PST (UTC-8)', () => {
  // 2026-12-22T22:30:00Z
  const lateUtcMs = Date.UTC(2026, 11, 22, 22, 30, 0);
  const lateUtcSec = Math.floor(lateUtcMs / 1000);

  assert.equal(dateUtils.toDateKey(lateUtcSec, 'UTC'), '2026-12-22');
  assert.equal(dateUtils.toDateKey(lateUtcSec, 'Asia/Kolkata'), '2026-12-23'); // +5:30 crosses midnight
  assert.equal(dateUtils.toDateKey(lateUtcSec, 'America/Los_Angeles'), '2026-12-22'); // 14:30 PST

  // 2026-12-23T02:00:00Z
  const earlyUtcSec = Math.floor(Date.UTC(2026, 11, 23, 2, 0, 0) / 1000);
  assert.equal(dateUtils.toDateKey(earlyUtcSec, 'UTC'), '2026-12-23');
  assert.equal(dateUtils.toDateKey(earlyUtcSec, 'Asia/Kolkata'), '2026-12-23');
  assert.equal(dateUtils.toDateKey(earlyUtcSec, 'America/Los_Angeles'), '2026-12-22'); // 18:00 PST prev day
});

test('normalizeTimestampMs handles seconds, milliseconds, and numeric strings', () => {
  const sec = 1766448000;
  const ms = sec * 1000;
  assert.equal(dateUtils.normalizeTimestampMs(sec), ms);
  assert.equal(dateUtils.normalizeTimestampMs(String(sec)), ms);
  assert.equal(dateUtils.normalizeTimestampMs(ms), ms);
  assert.equal(dateUtils.normalizeTimestampMs(0), null);
  assert.equal(dateUtils.normalizeTimestampMs('invalid'), null);
});

test('leap year and DST-safe calendar arithmetic', () => {
  assert.equal(dateUtils.isLeapYear(2024), true);
  assert.equal(dateUtils.isLeapYear(2026), false);
  assert.equal(dateUtils.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(dateUtils.addDays('2024-02-29', 1), '2024-03-01');
  assert.equal(dateUtils.addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(dateUtils.listYearDateKeys(2024).length, 366);
  assert.equal(dateUtils.listYearDateKeys(2026).length, 365);
  assert.equal(dateUtils.diffDays('2026-12-20', '2026-12-23'), 3);
});

test('computeStreaks handles active today, yesterday grace, and broken streaks', () => {
  const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-21', '2026-12-22'];

  // Yesterday (Dec 22) active -> current streak = 2, longest = 4
  assert.deepEqual(dateUtils.computeStreaks(days, '2026-12-23'), {
    currentStreak: 2,
    longestStreak: 4,
  });

  // Two days later (Dec 24) -> current streak broken (0), longest still 4
  assert.deepEqual(dateUtils.computeStreaks(days, '2026-12-24'), {
    currentStreak: 0,
    longestStreak: 4,
  });

  // Duplicate dates do not inflate streak length
  assert.deepEqual(
    dateUtils.computeStreaks(['2026-12-22', '2026-12-22', '2026-12-23'], '2026-12-23'),
    { currentStreak: 2, longestStreak: 2 }
  );
});

test('parseDateFromText supports ISO, US, and day-first tooltip formats', () => {
  assert.equal(dateUtils.parseDateFromText('2026-12-23'), '2026-12-23');
  assert.equal(dateUtils.parseDateFromText('5 submissions on Dec 23, 2026'), '2026-12-23');
  assert.equal(dateUtils.parseDateFromText('12 submissions on December 3, 2026'), '2026-12-03');
  assert.equal(dateUtils.parseDateFromText('7 solved on 14 Jan 2025'), '2025-01-14');
  assert.equal(dateUtils.parseDateFromText('No date here'), null);
});

test('parseSubmissionCalendar parses LeetCode UTC JSON string safely', () => {
  const ts1 = Math.floor(Date.UTC(2026, 11, 20, 0, 0, 0) / 1000);
  const ts2 = Math.floor(Date.UTC(2026, 11, 21, 0, 0, 0) / 1000);
  const raw = JSON.stringify({ [ts1]: 4, [ts2]: 0 });

  assert.deepEqual(dateUtils.parseSubmissionCalendar(raw, 'UTC'), {
    '2026-12-20': 4,
  });
  assert.deepEqual(dateUtils.parseSubmissionCalendar('not-json', 'UTC'), {});
});
