'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// Minimal in-memory chrome.storage.local mock for testing storageManager cleanly.
const mockStore = {};
global.chrome = {
  runtime: { lastError: null },
  storage: {
    local: {
      get(keys, cb) {
        const list = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const k of list) {
          if (k in mockStore) out[k] = structuredClone(mockStore[k]);
        }
        cb(out);
      },
      set(items, cb) {
        for (const [k, v] of Object.entries(items)) {
          mockStore[k] = structuredClone(v);
        }
        cb();
      },
      remove(keys, cb) {
        const list = Array.isArray(keys) ? keys : [keys];
        for (const k of list) delete mockStore[k];
        cb();
      },
    },
  },
};

const storageManager = require('../scripts/storageManager.js');

test('storageManager saves settings, user records, and deduplicates notifications', async () => {
  await storageManager.ensureSchema();
  const defaults = await storageManager.getSettings();
  assert.equal(defaults.enabled, true);
  assert.equal(defaults.timezoneMode, 'UTC');

  const updated = await storageManager.saveSettings({ timezoneMode: 'local', showLegend: false });
  assert.equal(updated.timezoneMode, 'local');
  assert.equal(updated.showLegend, false);

  await storageManager.setActiveUsername('TestUser');
  assert.equal(await storageManager.getActiveUsername(), 'TestUser');

  const user = await storageManager.getUserData('TestUser');
  user.submissions.push({
    id: '42',
    slug: 'two-sum',
    title: 'Two Sum',
    timestamp: 1766448000,
    statusDisplay: 'Accepted',
  });
  await storageManager.saveUserData(user);

  const reloaded = await storageManager.getUserData('TestUser');
  assert.equal(reloaded.submissions.length, 1);
  assert.equal(reloaded.submissions[0].slug, 'two-sum');

  // Toast notification deduplication
  assert.equal(await storageManager.hasAchievementBeenNotified('TestUser', '2026-12-23', 'gold'), false);
  const firstMark = await storageManager.markAchievementNotified('TestUser', '2026-12-23', 'gold');
  assert.equal(firstMark, true);
  assert.equal(await storageManager.hasAchievementBeenNotified('TestUser', '2026-12-23', 'gold'), true);
  const secondMark = await storageManager.markAchievementNotified('TestUser', '2026-12-23', 'gold');
  assert.equal(secondMark, false);

  await storageManager.clearUserData('TestUser');
  const afterClear = await storageManager.getUserData('TestUser');
  assert.equal(afterClear.submissions.length, 0);
});
