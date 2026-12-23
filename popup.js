/**
 * GemStreak v2.0 — Popup Controller.
 * Connects the AAA Creature Sanctuary, 12-Creature Collection, Daily 5-Tier
 * Gemstone Heatmap stats, and Resumable History Sync Engine.
 */
(function () {
  'use strict';

  const GS = globalThis.GemStreak;
  const { constants, dateUtils, achievementEngine, creatures, creatureArt, creature3d, creatureBehaviour, soundManager } = GS;
  const { MESSAGES, TIER_BY_ID } = constants;

  const els = {
    headerLevelPill: document.getElementById('headerLevelPill'),
    todayDateLabel: document.getElementById('todayDateLabel'),
    tzBadge: document.getElementById('tzBadge'),
    refreshBtn: document.getElementById('refreshBtn'),
    settingsToggleBtn: document.getElementById('settingsToggleBtn'),
    statusBanner: document.getElementById('statusBanner'),
    statusBannerText: document.getElementById('statusBannerText'),
    statusBannerAction: document.getElementById('statusBannerAction'),
    tabSanctuary: document.getElementById('tabSanctuary'),
    tabCollection: document.getElementById('tabCollection'),
    panelSanctuary: document.getElementById('panelSanctuary'),
    panelCollection: document.getElementById('panelCollection'),
    collectionCountPill: document.getElementById('collectionCountPill'),
    collectionGrid: document.getElementById('collectionGrid'),
    // Showcase & status panel
    creatureShowcase: document.getElementById('creatureShowcase'),
    showcaseStage: document.getElementById('showcaseStage'),
    showcaseName: document.getElementById('showcaseName'),
    showcaseClass: document.getElementById('showcaseClass'),
    showcaseActionTag: document.getElementById('showcaseActionTag'),
    userChip: document.getElementById('userChip'),
    spCurrentCreature: document.getElementById('spCurrentCreature'),
    spLifetimeSolved: document.getElementById('spLifetimeSolved'),
    spEvoLevel: document.getElementById('spEvoLevel'),
    spNextEvo: document.getElementById('spNextEvo'),
    spRemaining: document.getElementById('spRemaining'),
    evoProgressFill: document.getElementById('evoProgressFill'),
    evoProgressPct: document.getElementById('evoProgressPct'),
    lifetimeSourceNote: document.getElementById('lifetimeSourceNote'),
    // Daily gemstones
    achievementCard: document.getElementById('achievementCard'),
    gemIconContainer: document.getElementById('gemIconContainer'),
    tierTitle: document.getElementById('tierTitle'),
    todayAcceptedCount: document.getElementById('todayAcceptedCount'),
    nextTierGoal: document.getElementById('nextTierGoal'),
    progressFill: document.getElementById('progressFill'),
    progressMessage: document.getElementById('progressMessage'),
    currentStreak: document.getElementById('currentStreak'),
    longestStreak: document.getElementById('longestStreak'),
    coverageTag: document.getElementById('coverageTag'),
    goldDays: document.getElementById('goldDays'),
    diamondDays: document.getElementById('diamondDays'),
    rubyDays: document.getElementById('rubyDays'),
    kryptoniteDays: document.getElementById('kryptoniteDays'),
    obsidianDays: document.getElementById('obsidianDays'),
    totalAcceptedSubmissions: document.getElementById('totalAcceptedSubmissions'),
    totalGemDays: document.getElementById('totalGemDays'),
    totalActiveDays: document.getElementById('totalActiveDays'),
    // Sync panel
    syncStatusBadge: document.getElementById('syncStatusBadge'),
    syncRecordsRetrieved: document.getElementById('syncRecordsRetrieved'),
    syncPagesCompleted: document.getElementById('syncPagesCompleted'),
    syncDateCoverage: document.getElementById('syncDateCoverage'),
    syncLastSuccess: document.getElementById('syncLastSuccess'),
    syncRetryLine: document.getElementById('syncRetryLine'),
    syncErrorLine: document.getElementById('syncErrorLine'),
    resumeSyncBtn: document.getElementById('resumeSyncBtn'),
    pauseSyncBtn: document.getElementById('pauseSyncBtn'),
    // Settings
    settingsPanel: document.getElementById('settingsPanel'),
    toggleCreatureVisible: document.getElementById('toggleCreatureVisible'),
    toggleCreatureRoaming: document.getElementById('toggleCreatureRoaming'),
    toggleCreatureInteractive: document.getElementById('toggleCreatureInteractive'),
    toggleEvolutionNotif: document.getElementById('toggleEvolutionNotif'),
    intensitySelect: document.getElementById('intensitySelect'),
    particleIntensitySelect: document.getElementById('particleIntensitySelect'),
    toggleReducedEffects: document.getElementById('toggleReducedEffects'),
    toggleSoundEnabled: document.getElementById('toggleSoundEnabled'),
    toggleSoundMuted: document.getElementById('toggleSoundMuted'),
    masterVolumeSlider: document.getElementById('masterVolumeSlider'),
    creatureSoundSlider: document.getElementById('creatureSoundSlider'),
    toggleAmbientSound: document.getElementById('toggleAmbientSound'),
    toggleSpecialSound: document.getElementById('toggleSpecialSound'),
    resetPositionBtn: document.getElementById('resetPositionBtn'),
    toggleEnabled: document.getElementById('toggleEnabled'),
    toggleToasts: document.getElementById('toggleToasts'),
    toggleTooltip: document.getElementById('toggleTooltip'),
    toggleLegend: document.getElementById('toggleLegend'),
    timezoneSelect: document.getElementById('timezoneSelect'),
    fullSyncBtn: document.getElementById('fullSyncBtn'),
    clearCacheBtn: document.getElementById('clearCacheBtn'),
    syncFooterNote: document.getElementById('syncFooterNote'),
    lastSyncedLabel: document.getElementById('lastSyncedLabel'),
    openProfileLink: document.getElementById('openProfileLink'),
  };

  const STATUS_LABELS = Object.freeze({
    not_started: 'Not Started',
    syncing: 'Syncing',
    complete: 'Complete',
    partial: 'Partial',
    failed: 'Failed',
  });

  let currentState = null;
  let isSyncing = false;
  let showcaseController = null;
  let showcaseRenderer3d = null;
  let showcaseCreatureId = null;
  let popupSound = soundManager ? soundManager.createSoundManager(constants.DEFAULT_SETTINGS) : null;

  function renderGemSvg(tierId) {
    const tier = TIER_BY_ID[tierId] || TIER_BY_ID.none;
    if (tierId === 'obsidian') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="8,2 16,2 21.5,7.5 21.5,16.5 16,22 8,22 2.5,16.5 2.5,7.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/><polygon points="9.5,5.5 14.5,5.5 18.5,9.5 18.5,14.5 14.5,18.5 9.5,18.5 5.5,14.5 5.5,9.5" fill="${tier.accent}" fill-opacity="0.32"/></svg>`;
    }
    if (tierId === 'kryptonite') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="12,1.5 20.5,6.5 20.5,17.5 12,22.5 3.5,17.5 3.5,6.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/><polygon points="12,5 17,8 17,16 12,19 7,16 7,8" fill="${tier.accent}" fill-opacity="0.32"/></svg>`;
    }
    if (tierId === 'ruby') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="7,3 17,3 21.5,9.5 12,21.5 2.5,9.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/></svg>`;
    }
    if (tierId === 'diamond') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="12,2 20,9.5 12,22 4,9.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/></svg>`;
    }
    if (tierId === 'gold') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="12,2.5 19.5,12 12,21.5 4.5,12" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="12,2.5 19.5,12 12,21.5 4.5,12" fill="none" stroke="#4B5565" stroke-width="1.5" stroke-dasharray="2.5 2"/></svg>`;
  }

  function buildShowcaseParticles(creature, intensity) {
    const base = Math.round((creature.behaviour.particleIntensity || 0.5) * 9);
    const scale = intensity === 'low' ? 0.45 : intensity === 'high' ? 1.25 : 1.0;
    const count = Math.max(0, Math.min(12, Math.round(base * scale)));
    let html = '';
    for (let i = 0; i < count; i++) {
      const left = 10 + ((i * 23) % 80);
      const top = 16 + ((i * 29) % 68);
      const size = 2.5 + ((i * 1.2) % 3.5);
      const dur = 2.4 + ((i * 0.65) % 2.6);
      const delay = ((i * 0.48) % 3).toFixed(2);
      html += `<span class="gs-particle" style="left:${left}%;top:${top}%;width:${size}px;height:${size}px;--p-dur:${dur}s;--p-delay:${delay}s;"></span>`;
    }
    return `<div class="gs-particles gs-particles--${creature.particleType}" aria-hidden="true">${html}</div>`;
  }

  function formatRelativeTime(iso) {
    if (!iso) return 'Not synced yet';
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return 'Not synced yet';
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 15) return 'Synced just now';
    if (diffSec < 60) return `Synced ${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Synced ${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `Synced ${diffHr}h ago`;
    return `Synced ${Math.floor(diffHr / 24)}d ago`;
  }

  function setBanner(text, variant = 'warning', actionLabel = null, onAction = null) {
    if (!text) {
      els.statusBanner.hidden = true;
      els.statusBannerAction.hidden = true;
      return;
    }
    els.statusBanner.hidden = false;
    els.statusBanner.className = 'status-banner';
    if (variant === 'error') els.statusBanner.classList.add('is-error');
    if (variant === 'info') els.statusBanner.classList.add('is-info');
    els.statusBannerText.textContent = text;
    if (actionLabel && typeof onAction === 'function') {
      els.statusBannerAction.hidden = false;
      els.statusBannerAction.textContent = actionLabel;
      els.statusBannerAction.onclick = onAction;
    } else {
      els.statusBannerAction.hidden = true;
      els.statusBannerAction.onclick = null;
    }
  }

  function sendMessage(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: 'Empty response.' });
      });
    });
  }

  function setActiveTab(tab) {
    const isSanctuary = tab === 'sanctuary';
    els.tabSanctuary.classList.toggle('is-active', isSanctuary);
    els.tabSanctuary.setAttribute('aria-selected', String(isSanctuary));
    els.panelSanctuary.hidden = !isSanctuary;

    els.tabCollection.classList.toggle('is-active', !isSanctuary);
    els.tabCollection.setAttribute('aria-selected', String(!isSanctuary));
    els.panelCollection.hidden = isSanctuary;

    if (showcaseController) {
      showcaseController.setPaused(!isSanctuary || document.hidden);
    }
  }

  function spawnShowcaseBurst(creature, action, reducedEffects) {
    els.showcaseStage.querySelectorAll('.gs-burst-layer').forEach((n) => n.remove());
    const layer = document.createElement('div');
    layer.className = 'gs-burst-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.setProperty('--gs-energy', creature.energyAccent);

    const wave = document.createElement('span');
    wave.className = `gs-burst-wave gs-burst-wave--${action.waveType || 'energy'}`;
    layer.appendChild(wave);
    if (action.doubleWave) {
      const wave2 = document.createElement('span');
      wave2.className = `gs-burst-wave gs-burst-wave--${action.waveType || 'energy'} gs-burst-wave--secondary`;
      layer.appendChild(wave2);
    }

    if (!reducedEffects) {
      const count = Math.min(12, Math.max(4, Number(action.burstCount || 8)));
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count;
        const dist = 36 + (i % 3) * 14;
        const bp = document.createElement('span');
        bp.className = 'gs-burst-particle';
        bp.style.setProperty('--bp-x', `${Math.round(Math.cos(angle) * dist)}px`);
        bp.style.setProperty('--bp-y', `${Math.round(Math.sin(angle) * dist)}px`);
        bp.style.setProperty('--bp-delay', `${(i % 4) * 45}ms`);
        layer.appendChild(bp);
      }
    }

    els.showcaseStage.appendChild(layer);
    setTimeout(() => {
      if (layer.parentElement) layer.remove();
    }, 1300);
  }

  function renderShowcase(evolution, settings) {
    const creature = evolution.active;
    const tierObj = evolution.activeTier || { tier: 1, name: 'Awakening' };
    document.documentElement.style.setProperty('--creature-primary', creature.energyPrimary);
    document.documentElement.style.setProperty('--creature-accent', creature.energyAccent);
    document.documentElement.style.setProperty('--creature-glow', creature.energyGlow);

    els.headerLevelPill.textContent = `LVL ${evolution.evolutionLevel} / ${evolution.totalLevels}`;
    els.showcaseName.textContent = creature.name;
    els.showcaseClass.textContent = `${creature.classification} · ${tierObj.name}`;
    els.showcaseActionTag.textContent = creature.signatureName;

    // Status panel
    els.spCurrentCreature.textContent = creature.name;
    els.spLifetimeSolved.textContent = evolution.lifetimeUniqueSolved.toLocaleString();
    els.spEvoLevel.textContent = `${evolution.evolutionLevel} / ${evolution.totalLevels}`;
    els.spNextEvo.textContent = evolution.next ? evolution.next.name : 'SUPREME';
    els.spRemaining.textContent = evolution.next ? evolution.remaining.toLocaleString() : '0';
    els.evoProgressFill.style.width = `${evolution.progressPct}%`;
    els.evoProgressFill.style.background = creature.energyAccent;
    els.evoProgressPct.textContent = `${evolution.progressPct}%`;

    const intensity = settings.animationIntensity || 'normal';
    const particleIntensity = settings.particleIntensity || intensity;
    const reducedEffects = Boolean(settings.reducedEffects);
    if (popupSound) popupSound.updateSettings(settings);

    if (showcaseCreatureId !== creature.id || !showcaseController) {
      if (showcaseRenderer3d) {
        showcaseRenderer3d.destroy();
        showcaseRenderer3d = null;
      }
      if (showcaseController) showcaseController.destroy();
      showcaseCreatureId = creature.id;
      const host = document.createElement('div');
      host.className = 'gs-creature-host3d';
      els.showcaseStage.innerHTML = '';
      els.showcaseStage.appendChild(host);

      if (creature3d && typeof creature3d.mount === 'function') {
        showcaseRenderer3d = creature3d.mount(host, creature, {
          width: 128,
          height: 124,
          tier: tierObj.tier,
          particleIntensity,
          reducedEffects,
        });
      }
      if (!showcaseRenderer3d) {
        host.innerHTML =
          (reducedEffects ? '' : buildShowcaseParticles(creature, particleIntensity)) +
          creatureArt.renderCreatureSvg(creature.id, { size: 120 });
      }

      showcaseController = creatureBehaviour.createController(els.showcaseStage, creature, {
        roaming: false, // Keep centered cleanly in popup showcase arena.
        interactive: settings.creatureInteractive !== false,
        intensity,
        reducedEffects,
        soundManager: popupSound,
        onClickBurst: ({ creature: c, action, reducedEffects: red }) => {
          els.showcaseActionTag.textContent = action.label;
          if (showcaseRenderer3d) {
            showcaseRenderer3d.update({ state: 'SPECIAL_ACTION', tier: tierObj.tier, isRare: Boolean(action && action.isRare) });
          }
          spawnShowcaseBurst(c, action, red);
        },
        onStateChange: (nextState, c, action) => {
          if (showcaseRenderer3d) {
            showcaseRenderer3d.update({ state: nextState, tier: tierObj.tier, isRare: Boolean(action && action.isRare) });
          }
          if (nextState !== 'SPECIAL_ACTION') {
            els.showcaseActionTag.textContent = c.signatureName;
          }
        },
      });
    } else {
      if (showcaseRenderer3d) {
        showcaseRenderer3d.update({ tier: tierObj.tier, reducedEffects });
      }
      showcaseController.updateOptions({
        roaming: false,
        interactive: settings.creatureInteractive !== false,
        intensity,
        reducedEffects,
      });
    }
  }

  function renderCollection(evolution) {
    const unlockedSet = new Set(evolution.unlockedIds || []);
    els.collectionCountPill.textContent = `${unlockedSet.size}/${creatures.CREATURES.length}`;

    const html = creatures.CREATURES.map((c) => {
      const unlocked = unlockedSet.has(c.id);
      const active = evolution.active && evolution.active.id === c.id;
      const badgeClass = active ? 'is-active' : unlocked ? 'is-unlocked' : '';
      const badgeLabel = active ? 'Active' : unlocked ? 'Unlocked' : 'Locked';
      const reqLabel =
        c.requiredSolved === 0
          ? 'Unlocked at start'
          : `${c.requiredSolved.toLocaleString()} unique solved`;

      return `<button
        type="button"
        class="col-card${active ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}"
        data-creature-id="${c.id}"
        style="--card-primary:${c.energyPrimary};--card-accent:${c.energyAccent};--card-glow:${c.energyGlow};"
        ${unlocked ? '' : 'disabled aria-disabled="true"'}
      >
        <div class="col-card-head">
          <span class="col-lvl">LVL ${c.level}</span>
          <span class="col-badge ${badgeClass}">${badgeLabel}</span>
        </div>
        <div class="col-art">${creatureArt.renderCreatureSvg(c.id, { locked: !unlocked, size: 74 })}</div>
        <div class="col-name">${c.name}</div>
        <div class="col-class">${c.classification}</div>
        <div class="col-desc">${c.description}</div>
        <div class="col-req">${unlocked ? c.signatureName : `Requires ${reqLabel}`}</div>
      </button>`;
    }).join('');

    els.collectionGrid.innerHTML = html;

    els.collectionGrid.querySelectorAll('.col-card:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const creatureId = btn.getAttribute('data-creature-id');
        if (!creatureId) return;
        const res = await sendMessage({ type: MESSAGES.SELECT_CREATURE, creatureId });
        if (res && res.ok && res.state) {
          renderState(res.state);
          setActiveTab('sanctuary');
        }
      });
    });
  }

  function renderState(state) {
    if (!state) return;
    currentState = state;

    const settings = state.settings || constants.DEFAULT_SETTINGS;
    const analysis =
      state.analysis || achievementEngine.analyzeSubmissions([], { timeZoneMode: settings.timezoneMode });
    const evolution = state.evolution || creatures.computeEvolution(0, null);
    const syncMeta = state.syncMeta || {};
    const today = analysis.today;
    const totals = analysis.totals;

    // Header
    els.todayDateLabel.textContent = dateUtils.formatDisplayDate(analysis.todayKey) || '—';
    els.tzBadge.textContent = dateUtils.resolveTimeZone(settings.timezoneMode) === 'UTC' ? 'UTC' : 'LOCAL';

    if (state.username) {
      els.userChip.hidden = false;
      els.userChip.textContent = `@${state.username}`;
      els.openProfileLink.href = `https://leetcode.com/u/${encodeURIComponent(state.username)}/`;
      els.openProfileLink.textContent = 'View Profile';
    } else {
      els.userChip.hidden = true;
      els.openProfileLink.href = 'https://leetcode.com';
      els.openProfileLink.textContent = 'Open LeetCode';
    }

    // Creature showcase & collection
    renderShowcase(evolution, settings);
    renderCollection(evolution);
    els.lifetimeSourceNote.textContent =
      state.lifetimeSolvedSource === 'leetcode_stats'
        ? 'LeetCode lifetime stats'
        : state.username
          ? 'From synced Accepted history'
          : 'Awaiting LeetCode sync';

    // Daily Gemstone Achievement Card (TOTAL Accepted submissions/day)
    const tierId = today.tier.id;
    els.achievementCard.className = `achievement-card tier-${tierId}`;
    els.gemIconContainer.innerHTML = renderGemSvg(tierId);
    els.tierTitle.textContent = tierId === 'none' ? 'No achievement unlocked yet.' : today.tier.name;
    els.todayAcceptedCount.textContent = String(today.acceptedCount);
    els.nextTierGoal.textContent = today.progress.next
      ? `${today.progress.next.name} (${today.progress.next.min}+)`
      : 'MAX TIER';

    const barColor =
      tierId === 'obsidian' ? '#A855F7' : today.progress.next ? today.progress.next.accent : '#D4AF37';
    els.progressFill.style.width = `${today.progress.progressPct}%`;
    els.progressFill.style.background = barColor;
    els.progressMessage.textContent = today.progress.message;

    els.goldDays.textContent = String(totals.goldDays);
    els.diamondDays.textContent = String(totals.diamondDays);
    els.rubyDays.textContent = String(totals.rubyDays);
    els.kryptoniteDays.textContent = String(totals.kryptoniteDays);
    els.obsidianDays.textContent = String(totals.obsidianDays);

    els.currentStreak.textContent = String(totals.currentStreak);
    els.longestStreak.textContent = String(totals.longestStreak);
    els.totalAcceptedSubmissions.textContent = String(totals.totalAcceptedSubmissions);
    els.totalGemDays.textContent = String(totals.totalGemDays);
    els.totalActiveDays.textContent = String(totals.activeDays);

    // Sync status & coverage
    const syncStatus = syncMeta.status || 'not_started';
    els.coverageTag.className = 'coverage-tag';
    if (!state.username || syncStatus === 'not_started') {
      els.coverageTag.textContent = 'Not Started';
    } else if (syncStatus === 'syncing') {
      els.coverageTag.textContent = 'Syncing';
    } else if (syncStatus === 'complete' && syncMeta.historyComplete) {
      els.coverageTag.textContent = 'Complete';
      els.coverageTag.classList.add('is-complete');
    } else if (syncMeta.source === 'recent_ac') {
      els.coverageTag.textContent = 'Partial (~20 ACs)';
      els.coverageTag.classList.add('is-partial');
    } else if (syncStatus === 'partial') {
      els.coverageTag.textContent = 'Partial';
      els.coverageTag.classList.add('is-partial');
    } else {
      els.coverageTag.textContent = 'Failed';
    }

    els.syncStatusBadge.className = `sync-status-badge status-${syncStatus}`;
    els.syncStatusBadge.textContent = STATUS_LABELS[syncStatus] || 'Not Started';
    els.syncRecordsRetrieved.textContent = `${Number(syncMeta.recordsRetrieved || 0)} (${totals.totalAcceptedSubmissions} AC)`;
    els.syncPagesCompleted.textContent = String(Number(syncMeta.pagesCompleted || syncMeta.pagesFetched || 0));

    if (syncMeta.oldestSyncedTimestamp && syncMeta.newestSyncedTimestamp) {
      const oldest = dateUtils.formatDisplayDate(dateUtils.toDateKey(syncMeta.oldestSyncedTimestamp, settings.timezoneMode));
      const newest = dateUtils.formatDisplayDate(dateUtils.toDateKey(syncMeta.newestSyncedTimestamp, settings.timezoneMode));
      els.syncDateCoverage.textContent = `${oldest} → ${newest}`;
    } else if (syncMeta.earliestCalendarDate) {
      els.syncDateCoverage.textContent = `Calendar back to ${dateUtils.formatDisplayDate(syncMeta.earliestCalendarDate)}`;
    } else {
      els.syncDateCoverage.textContent = 'No records yet';
    }

    els.syncLastSuccess.textContent = syncMeta.lastSuccessfulSyncAt
      ? formatRelativeTime(syncMeta.lastSuccessfulSyncAt)
      : 'Never';

    if (syncMeta.retryStatus) {
      const r = syncMeta.retryStatus;
      els.syncRetryLine.hidden = false;
      els.syncRetryLine.textContent = `${r.reason} — retrying (${r.attempt}/${r.maxRetries}) in ${Math.max(1, Math.round(r.waitMs / 1000))}s...`;
    } else {
      els.syncRetryLine.hidden = true;
    }

    if (syncMeta.lastError) {
      els.syncErrorLine.hidden = false;
      els.syncErrorLine.textContent = syncMeta.lastError;
    } else if (syncMeta.calendarGapDetected && syncMeta.notice) {
      els.syncErrorLine.hidden = false;
      els.syncErrorLine.textContent = syncMeta.notice;
    } else {
      els.syncErrorLine.hidden = true;
    }

    const activeRun = isSyncing || syncStatus === 'syncing';
    els.pauseSyncBtn.hidden = !activeRun;
    els.resumeSyncBtn.hidden = activeRun || !syncMeta.canResume;
    els.refreshBtn.disabled = activeRun;
    els.fullSyncBtn.disabled = activeRun;
    els.refreshBtn.classList.toggle('is-spinning', activeRun);

    // Banner
    if (!state.username && !syncMeta.unauthenticated && syncStatus === 'not_started') {
      setBanner('Sign in on leetcode.com and click Sync to awaken your guardian.', 'info', 'Sync Now', () =>
        triggerSync('incremental')
      );
    } else if (syncMeta.unauthenticated) {
      setBanner('Sign in to leetcode.com in this browser, then retry.', 'warning', 'Retry', () =>
        triggerSync('incremental')
      );
    } else if (syncStatus === 'failed') {
      setBanner(syncMeta.lastError || syncMeta.notice || 'Sync failed.', 'error', 'Retry', () =>
        triggerSync(syncMeta.canResume ? 'resume' : 'incremental')
      );
    } else if (syncStatus === 'partial' && syncMeta.notice) {
      setBanner(
        syncMeta.notice,
        'warning',
        syncMeta.canResume ? 'Resume Sync' : 'Full Sync',
        () => triggerSync(syncMeta.canResume ? 'resume' : 'full')
      );
    } else {
      setBanner(null);
    }

    // Settings controls
    els.toggleCreatureVisible.checked = settings.creatureVisible !== false;
    els.toggleCreatureRoaming.checked = settings.creatureRoaming !== false;
    els.toggleCreatureInteractive.checked = settings.creatureInteractive !== false;
    els.toggleEvolutionNotif.checked = settings.evolutionNotifications !== false;
    els.intensitySelect.value = settings.animationIntensity || 'normal';
    els.particleIntensitySelect.value = settings.particleIntensity || 'normal';
    els.toggleReducedEffects.checked = Boolean(settings.reducedEffects);
    els.toggleSoundEnabled.checked = Boolean(settings.soundEnabled);
    els.toggleSoundMuted.checked = settings.soundMuted !== false;
    els.masterVolumeSlider.value = String(Math.round((settings.masterVolume ?? 0.35) * 100));
    els.creatureSoundSlider.value = String(Math.round((settings.creatureSoundIntensity ?? 0.7) * 100));
    els.toggleAmbientSound.checked = Boolean(settings.ambientSoundEnabled);
    els.toggleSpecialSound.checked = settings.specialSoundEnabled !== false;
    els.toggleEnabled.checked = settings.enabled !== false;
    els.toggleToasts.checked = settings.showToasts !== false;
    els.toggleTooltip.checked = settings.showTooltip !== false;
    els.toggleLegend.checked = settings.showLegend !== false;
    els.timezoneSelect.value = settings.timezoneMode === 'local' ? 'local' : 'UTC';

    els.syncFooterNote.textContent = syncMeta.lastSyncedAt
      ? `${totals.totalAcceptedSubmissions} Accepted submissions cached.`
      : 'No local data synced yet.';
    els.lastSyncedLabel.textContent = formatRelativeTime(syncMeta.lastSyncedAt);
  }

  async function triggerSync(mode = 'incremental') {
    if (isSyncing) return;
    isSyncing = true;
    els.pauseSyncBtn.hidden = false;
    els.resumeSyncBtn.hidden = true;
    els.refreshBtn.disabled = true;
    els.refreshBtn.classList.add('is-spinning');

    const map = {
      incremental: MESSAGES.SYNC_NOW,
      full: MESSAGES.FULL_SYNC,
      resume: MESSAGES.RESUME_SYNC,
    };
    const response = await sendMessage({ type: map[mode] || MESSAGES.SYNC_NOW });
    isSyncing = false;
    if (response.state) renderState(response.state);
  }

  async function updateSettings(patch) {
    const response = await sendMessage({ type: MESSAGES.UPDATE_SETTINGS, patch });
    if (response && response.ok && response.state) renderState(response.state);
  }

  // Event bindings
  els.tabSanctuary.addEventListener('click', () => setActiveTab('sanctuary'));
  els.tabCollection.addEventListener('click', () => setActiveTab('collection'));
  let showcaseClickTimer = null;
  els.showcaseStage.addEventListener('click', () => {
    if (popupSound) popupSound.unlock();
    if (showcaseClickTimer) {
      clearTimeout(showcaseClickTimer);
      showcaseClickTimer = null;
      if (showcaseController) showcaseController.triggerInteractionEvent('double_click');
      return;
    }
    showcaseClickTimer = setTimeout(() => {
      showcaseClickTimer = null;
      if (showcaseController) showcaseController.triggerInteractionEvent('single_click');
    }, 220);
  });
  els.showcaseStage.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (showcaseClickTimer) {
      clearTimeout(showcaseClickTimer);
      showcaseClickTimer = null;
    }
    if (popupSound) popupSound.unlock();
    if (showcaseController) showcaseController.triggerInteractionEvent('double_click');
  });
  els.showcaseStage.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && showcaseController) {
      e.preventDefault();
      if (popupSound) popupSound.unlock();
      showcaseController.triggerInteractionEvent(e.shiftKey ? 'double_click' : 'single_click');
    }
  });
  els.showcaseStage.addEventListener('mouseenter', () => {
    if (showcaseController) showcaseController.triggerHover();
  });

  els.refreshBtn.addEventListener('click', () => triggerSync('incremental'));
  els.fullSyncBtn.addEventListener('click', () => triggerSync('full'));
  els.resumeSyncBtn.addEventListener('click', () => triggerSync('resume'));
  els.pauseSyncBtn.addEventListener('click', () => sendMessage({ type: MESSAGES.STOP_SYNC }));

  els.settingsToggleBtn.addEventListener('click', () => {
    const nextHidden = !els.settingsPanel.hidden;
    els.settingsPanel.hidden = nextHidden;
    els.settingsToggleBtn.classList.toggle('is-active', !nextHidden);
    els.settingsToggleBtn.setAttribute('aria-expanded', String(!nextHidden));
  });

  els.toggleCreatureVisible.addEventListener('change', (e) => updateSettings({ creatureVisible: e.target.checked }));
  els.toggleCreatureRoaming.addEventListener('change', (e) => updateSettings({ creatureRoaming: e.target.checked }));
  els.toggleCreatureInteractive.addEventListener('change', (e) => updateSettings({ creatureInteractive: e.target.checked }));
  els.toggleEvolutionNotif.addEventListener('change', (e) => updateSettings({ evolutionNotifications: e.target.checked }));
  els.intensitySelect.addEventListener('change', (e) => updateSettings({ animationIntensity: e.target.value }));
  els.particleIntensitySelect.addEventListener('change', (e) => updateSettings({ particleIntensity: e.target.value }));
  els.toggleReducedEffects.addEventListener('change', (e) => updateSettings({ reducedEffects: e.target.checked }));
  els.toggleSoundEnabled.addEventListener('change', (e) => {
    if (popupSound && e.target.checked) popupSound.unlock();
    updateSettings({ soundEnabled: e.target.checked, ...(e.target.checked ? { soundMuted: false } : {}) });
  });
  els.toggleSoundMuted.addEventListener('change', (e) => updateSettings({ soundMuted: e.target.checked }));
  els.masterVolumeSlider.addEventListener('input', (e) =>
    updateSettings({ masterVolume: Number(e.target.value) / 100 })
  );
  els.creatureSoundSlider.addEventListener('input', (e) =>
    updateSettings({ creatureSoundIntensity: Number(e.target.value) / 100 })
  );
  els.toggleAmbientSound.addEventListener('change', (e) => updateSettings({ ambientSoundEnabled: e.target.checked }));
  els.toggleSpecialSound.addEventListener('change', (e) => updateSettings({ specialSoundEnabled: e.target.checked }));
  els.resetPositionBtn.addEventListener('click', () => sendMessage({ type: MESSAGES.RESET_CREATURE_POSITION }));
  els.toggleEnabled.addEventListener('change', (e) => updateSettings({ enabled: e.target.checked }));
  els.toggleToasts.addEventListener('change', (e) => updateSettings({ showToasts: e.target.checked }));
  els.toggleTooltip.addEventListener('change', (e) => updateSettings({ showTooltip: e.target.checked }));
  els.toggleLegend.addEventListener('change', (e) => updateSettings({ showLegend: e.target.checked }));
  els.timezoneSelect.addEventListener('change', (e) => updateSettings({ timezoneMode: e.target.value }));

  els.clearCacheBtn.addEventListener('click', async () => {
    if (isSyncing) return;
    const response = await sendMessage({ type: MESSAGES.RESET_CACHE });
    if (response && response.ok && response.state) renderState(response.state);
  });

  document.addEventListener('visibilitychange', () => {
    document.body.classList.toggle('is-paused', document.hidden);
    if (showcaseController) showcaseController.setPaused(document.hidden);
    if (showcaseRenderer3d) showcaseRenderer3d.update({ paused: document.hidden });
    if (popupSound && document.hidden) popupSound.stopAmbient();
  });

  window.addEventListener('unload', () => {
    if (showcaseRenderer3d) showcaseRenderer3d.destroy();
    if (showcaseController) showcaseController.destroy();
    if (popupSound) popupSound.dispose();
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === MESSAGES.STATE_UPDATED && message.payload) {
      renderState(message.payload);
    }
  });

  (async function init() {
    const response = await sendMessage({ type: MESSAGES.GET_STATE, refreshIfStale: false });
    if (response && response.ok && response.state) {
      renderState(response.state);
      const syncMeta = response.state.syncMeta || {};
      const stale =
        !syncMeta.lastSyncedAt || Date.now() - Date.parse(syncMeta.lastSyncedAt) > constants.API.CACHE_TTL_MS;
      if (syncMeta.status !== 'syncing' && stale && !syncMeta.canResume) {
        triggerSync('incremental');
      }
    } else {
      setBanner('Could not initialize GemStreak background worker.', 'error');
    }
  })();
})();
