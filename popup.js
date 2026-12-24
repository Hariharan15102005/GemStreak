/**
 * GemStreak v2.0 — Popup Controller.
 * Connects the AAA Creature Sanctuary, 12-Creature Collection, Daily 5-Tier
 * Gemstone Heatmap stats, and Resumable History Sync Engine.
 */
(function () {
  'use strict';

  const GS = globalThis.GemStreak;
  const {
    constants,
    dateUtils,
    achievementEngine,
    creatures,
    creatureArt,
    creature3d,
    spiderEngine,
    creatureBehaviour,
    soundManager,
    previewSession: previewSessionMod,
  } = GS;
  const { MESSAGES, TIER_BY_ID } = constants;

  const LOCK_ICON_SVG =
    '<svg viewBox="0 0 16 16" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.2" y="7.2" width="9.6" height="6.8" rx="1.6"/><path d="M5.4 7.2V5a2.6 2.6 0 0 1 5.2 0v2.2"/></svg>';
  const CHECK_ICON_SVG =
    '<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3.2 8.4 6.6 11.8 12.8 4.4"/></svg>';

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
    // Showroom / temporary preview arena
    creatureShowcase: document.getElementById('creatureShowcase'),
    showcaseStatusPill: document.getElementById('showcaseStatusPill'),
    showcaseStatusText: document.getElementById('showcaseStatusText'),
    showcaseLevelPill: document.getElementById('showcaseLevelPill'),
    showcaseStage: document.getElementById('showcaseStage'),
    showcaseClass: document.getElementById('showcaseClass'),
    showcaseTierTag: document.getElementById('showcaseTierTag'),
    showcaseActionTag: document.getElementById('showcaseActionTag'),
    equipCreatureBtn: document.getElementById('equipCreatureBtn'),
    returnEquippedBtn: document.getElementById('returnEquippedBtn'),
    previewNotice: document.getElementById('previewNotice'),
    userChip: document.getElementById('userChip'),
    // Real progression status panel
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
    silverDays: document.getElementById('silverDays'),
    goldDays: document.getElementById('goldDays'),
    diamondDays: document.getElementById('diamondDays'),
    rubyDays: document.getElementById('rubyDays'),
    kryptoniteDays: document.getElementById('kryptoniteDays'),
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
  let isEquipping = false;
  let showcaseController = null;
  let showcaseRenderer3d = null;
  let mountedCreatureId = null;
  let showcaseClickTimer = null;
  let previewBurstTimers = new Set();
  let popupDisposed = false;
  let stageListenersBound = false;
  let popupSound = soundManager ? soundManager.createSoundManager(constants.DEFAULT_SETTINGS) : null;
  const session = previewSessionMod.createPreviewSession({ creaturesMod: creatures });

  function renderGemSvg(tierId) {
    const tier = TIER_BY_ID[tierId] || TIER_BY_ID.none;
    if (tierId === 'kryptonite') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="8,2 16,2 21.5,7.5 21.5,16.5 16,22 8,22 2.5,16.5 2.5,7.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/><polygon points="9.5,5.5 14.5,5.5 18.5,9.5 18.5,14.5 14.5,18.5 9.5,18.5 5.5,14.5 5.5,9.5" fill="${tier.accent}" fill-opacity="0.32"/></svg>`;
    }
    if (tierId === 'ruby') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="12,1.5 20.5,6.5 20.5,17.5 12,22.5 3.5,17.5 3.5,6.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/><polygon points="12,5 17,8 17,16 12,19 7,16 7,8" fill="${tier.accent}" fill-opacity="0.32"/></svg>`;
    }
    if (tierId === 'diamond') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="7,3 17,3 21.5,9.5 12,21.5 2.5,9.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/></svg>`;
    }
    if (tierId === 'gold') {
      return `<svg viewBox="0 0 24 24" width="18" height="18"><polygon points="12,2 20,9.5 12,22 4,9.5" fill="${tier.primary}" stroke="${tier.accent}" stroke-width="1.6"/></svg>`;
    }
    if (tierId === 'silver') {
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
  }

  function clearPreviewBurstTimers() {
    for (const id of previewBurstTimers) {
      clearTimeout(id);
    }
    previewBurstTimers.clear();
    if (els.showcaseStage) {
      els.showcaseStage.querySelectorAll('.gs-burst-layer').forEach((n) => n.remove());
    }
  }

  function spawnShowcaseBurst(creature, action, reducedEffects) {
    if (popupDisposed || !els.showcaseStage) return;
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
    const tid = setTimeout(() => {
      previewBurstTimers.delete(tid);
      if (layer.parentElement) layer.remove();
    }, 1300);
    previewBurstTimers.add(tid);
  }

  function updateShowcaseControls(view) {
    const creature = view.previewCreature;
    const tierObj = view.previewTier || creatures.EVOLUTION_TIERS[0];

    document.documentElement.style.setProperty('--creature-primary', creature.energyPrimary);
    document.documentElement.style.setProperty('--creature-accent', creature.energyAccent);
    document.documentElement.style.setProperty('--creature-glow', creature.energyGlow);

    els.creatureShowcase.classList.toggle('is-previewing', view.isPreviewing);
    els.creatureShowcase.classList.toggle('is-locked-preview', view.isLockedPreview);

    els.showcaseStatusPill.className = 'showcase-status-pill';
    if (view.isLockedPreview) {
      els.showcaseStatusPill.classList.add('is-locked-preview');
      els.showcaseStatusText.textContent = 'LOCKED PREVIEW';
    } else if (view.isPreviewing) {
      els.showcaseStatusPill.classList.add('is-preview');
      els.showcaseStatusText.textContent = 'PREVIEWING';
    } else {
      els.showcaseStatusPill.classList.add('is-equipped');
      els.showcaseStatusText.textContent = 'EQUIPPED';
    }

    els.showcaseLevelPill.textContent = `LVL ${creature.level} / ${creatures.CREATURES.length}`;
    els.showcaseClass.textContent = creature.classification;
    els.showcaseTierTag.textContent = tierObj.name;
    els.showcaseActionTag.textContent = creature.signatureName;

    // Explicit Equip button state (strictly gated by real unlock status).
    els.equipCreatureBtn.className = 'btn btn-equip';
    if (isEquipping) {
      els.equipCreatureBtn.disabled = true;
      els.equipCreatureBtn.textContent = 'Equipping…';
    } else if (view.isLockedPreview) {
      els.equipCreatureBtn.disabled = true;
      els.equipCreatureBtn.classList.add('is-locked');
      els.equipCreatureBtn.innerHTML = `${LOCK_ICON_SVG} Locked · ${view.remainingToUnlock.toLocaleString()} more solved`;
    } else if (view.isEquippedPreview) {
      els.equipCreatureBtn.disabled = true;
      els.equipCreatureBtn.classList.add('is-equipped');
      els.equipCreatureBtn.innerHTML = `${CHECK_ICON_SVG} Equipped`;
    } else {
      els.equipCreatureBtn.disabled = false;
      els.equipCreatureBtn.textContent = 'Equip This Creature';
    }

    els.returnEquippedBtn.hidden = !view.isPreviewing;
    if (view.isPreviewing) {
      els.previewNotice.hidden = false;
      els.previewNotice.className = `preview-notice${view.isLockedPreview ? ' is-locked' : ''}`;
      els.previewNotice.textContent = view.isLockedPreview
        ? 'Temporary preview — real progress & LeetCode companion are unchanged.'
        : 'Temporary preview — click Equip to update your LeetCode companion.';
    } else {
      els.previewNotice.hidden = true;
    }
  }

  function mountPreviewCreature(view, settings, forcedSeq = null) {
    if (popupDisposed || !view) return;
    const creature = view.previewCreature;
    const tierObj = view.previewTier || creatures.EVOLUTION_TIERS[0];
    const intensity = settings.animationIntensity || 'normal';
    const particleIntensity = settings.particleIntensity || intensity;
    const reducedEffects = Boolean(settings.reducedEffects);
    const reducedMotion = Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    if (popupSound) popupSound.updateSettings(settings);
    updateShowcaseControls(view);

    // If the exact same creature is already mounted and no fresh switch seq was requested, update in place.
    if (forcedSeq === null && mountedCreatureId === creature.id && showcaseController) {
      if (showcaseRenderer3d) {
        showcaseRenderer3d.update({ tier: tierObj.tier, reducedEffects, paused: document.hidden });
      }
      showcaseController.updateOptions({
        roaming: false,
        interactive: settings.creatureInteractive !== false,
        intensity,
        reducedEffects,
      });
      return;
    }

    let seq = forcedSeq;
    if (seq === null) {
      const mountStart = session.beginMount();
      if (!mountStart.ok) return;
      seq = mountStart.seq;
    }

    clearPreviewBurstTimers();
    if (showcaseClickTimer) {
      clearTimeout(showcaseClickTimer);
      showcaseClickTimer = null;
    }

    const host = document.createElement('div');
    host.className = 'gs-creature-host3d';
    els.showcaseStage.innerHTML = '';
    els.showcaseStage.appendChild(host);

    let localRenderer = null;
    if (creature.specialEngine === 'web_weaver' && spiderEngine && typeof spiderEngine.mount === 'function') {
      localRenderer = spiderEngine.mount(host, creature, {
        mode: 'preview',
        width: 128,
        height: 118,
        particleIntensity,
        reducedEffects,
        reducedMotion,
        paused: document.hidden,
        interactive: settings.creatureInteractive !== false,
        soundManager: popupSound,
      });
    } else if (creature3d && typeof creature3d.mount === 'function') {
      localRenderer = creature3d.mount(host, creature, {
        width: 128,
        height: 118,
        tier: tierObj.tier,
        particleIntensity,
        reducedEffects,
        reducedMotion,
        paused: document.hidden,
      });
    }
    if (!localRenderer) {
      host.innerHTML =
        (reducedEffects ? '' : buildShowcaseParticles(creature, particleIntensity)) +
        creatureArt.renderCreatureSvg(creature.id, { size: 114, includeLabel: false });
    }

    const localController = creatureBehaviour.createController(els.showcaseStage, creature, {
      roaming: false,
      interactive: settings.creatureInteractive !== false,
      intensity,
      reducedEffects,
      reducedMotion,
      soundManager: popupSound,
      onClickBurst: ({ creature: c, action, reducedEffects: red }) => {
        if (popupDisposed || session.getSessionSeq() !== seq) return;
        els.showcaseActionTag.textContent = action.label;
        if (localRenderer) {
          localRenderer.update({
            state: 'SPECIAL_ACTION',
            tier: tierObj.tier,
            isRare: Boolean(action && action.isRare),
          });
        }
        spawnShowcaseBurst(c, action, red);
      },
      onStateChange: (nextState, c, action) => {
        if (popupDisposed || session.getSessionSeq() !== seq) return;
        if (localRenderer) {
          localRenderer.update({
            state: nextState,
            tier: tierObj.tier,
            isRare: Boolean(action && action.isRare),
          });
        }
        if (nextState !== 'SPECIAL_ACTION') {
          els.showcaseActionTag.textContent = c.signatureName;
        }
      },
    });

    const registered = session.registerResources(seq, {
      clearTimers: () => {
        clearPreviewBurstTimers();
        if (showcaseClickTimer) {
          clearTimeout(showcaseClickTimer);
          showcaseClickTimer = null;
        }
      },
      stopAudio: () => {
        if (popupSound) popupSound.stopAmbient();
      },
      destroyController: () => {
        localController.destroy();
        if (showcaseController === localController) showcaseController = null;
      },
      destroyRenderer: () => {
        if (localRenderer) localRenderer.destroy();
        if (showcaseRenderer3d === localRenderer) showcaseRenderer3d = null;
      },
      clearDom: () => {
        if (els.showcaseStage) els.showcaseStage.innerHTML = '';
        if (session.getSessionSeq() === seq) mountedCreatureId = null;
      },
    });

    if (!registered) return; // Stale mount from rapid switching already disposed.

    showcaseRenderer3d = localRenderer;
    showcaseController = localController;
    mountedCreatureId = creature.id;
  }

  function renderRealStatusPanel(evolution) {
    // Strictly reflects REAL persistent LeetCode progress — never affected by temporary preview!
    els.headerLevelPill.textContent = `LVL ${evolution.evolutionLevel} / ${evolution.totalLevels}`;
    els.spCurrentCreature.textContent = `LVL ${evolution.active.level} · ${evolution.active.classification}`;
    els.spLifetimeSolved.textContent = evolution.lifetimeUniqueSolved.toLocaleString();
    els.spEvoLevel.textContent = `${evolution.evolutionLevel} / ${evolution.totalLevels}`;
    els.spNextEvo.textContent = evolution.next ? `LVL ${evolution.next.level} · ${evolution.next.classification}` : 'SUPREME';
    els.spRemaining.textContent = evolution.next ? evolution.remaining.toLocaleString() : '0';
    els.evoProgressFill.style.width = `${evolution.progressPct}%`;
    els.evoProgressFill.style.background = evolution.active.energyAccent;
    els.evoProgressPct.textContent = `${evolution.progressPct}%`;
  }

  function startPreview(creatureId) {
    if (popupDisposed || !currentState) return;
    const res = session.selectPreview(creatureId);
    if (!res.ok) return;
    const settings = currentState.settings || constants.DEFAULT_SETTINGS;
    mountPreviewCreature(res.view, settings, res.seq);
    renderCollection(res.view);
  }

  function handleReturnToEquipped() {
    if (popupDisposed || !currentState) return;
    const res = session.returnToEquipped();
    if (!res.ok) return;
    const settings = currentState.settings || constants.DEFAULT_SETTINGS;
    mountPreviewCreature(res.view, settings, res.seq);
    renderCollection(res.view);
  }

  async function handleEquipPreview() {
    if (popupDisposed || isEquipping || !currentState) return;
    const before = session.getViewState();
    if (!before.canEquip) return;

    isEquipping = true;
    updateShowcaseControls(before);
    const res = await session.equipCurrentPreview((creatureId) =>
      sendMessage({ type: MESSAGES.SELECT_CREATURE, creatureId })
    );
    isEquipping = false;

    if (popupDisposed) return;
    if (res && res.ok && res.result && res.result.state) {
      renderState(res.result.state);
    } else {
      updateShowcaseControls(session.getViewState());
    }
  }

  function renderCollection(view) {
    const unlockedSet = new Set(view.unlockedIds || []);
    els.collectionCountPill.textContent = `${unlockedSet.size}/${creatures.CREATURES.length}`;

    const html = creatures.CREATURES.map((c) => {
      const unlocked = unlockedSet.has(c.id);
      const isEquipped = view.equippedCreatureId === c.id;
      const isPreviewing = view.previewCreatureId === c.id;
      const badgeClass = isEquipped
        ? 'is-equipped'
        : isPreviewing
          ? 'is-previewing'
          : unlocked
            ? 'is-unlocked'
            : 'is-locked';
      const badgeHtml = isEquipped
        ? `${CHECK_ICON_SVG} Equipped`
        : isPreviewing
          ? 'Previewing'
          : unlocked
            ? 'Unlocked'
            : `${LOCK_ICON_SVG} Locked`;
      const reqLabel =
        c.requiredSolved === 0
          ? 'Starter'
          : `${c.requiredSolved.toLocaleString()} solved`;

      return `<button
        type="button"
        class="col-card${isEquipped ? ' is-equipped' : ''}${isPreviewing ? ' is-previewing' : ''}${unlocked ? '' : ' is-locked'}"
        data-creature-id="${c.id}"
        aria-pressed="${String(isPreviewing)}"
        aria-label="Preview Level ${c.level} ${c.classification} (${unlocked ? (isEquipped ? 'Equipped' : 'Unlocked') : `Locked, requires ${reqLabel}`})"
        style="--card-primary:${c.energyPrimary};--card-accent:${c.energyAccent};--card-glow:${c.energyGlow};"
      >
        <div class="col-card-head">
          <span class="col-lvl">LVL ${c.level}</span>
          <span class="col-badge ${badgeClass}">${badgeHtml}</span>
        </div>
        <div class="col-art">${creatureArt.renderCreatureSvg(c.id, { locked: !unlocked, size: 74, includeLabel: false })}</div>
        <div class="col-class">${c.classification}</div>
        <div class="col-desc">${c.description}</div>
        <div class="col-req">
          <span>${unlocked ? c.signatureName : reqLabel}</span>
          <span class="col-preview-hint">${isPreviewing ? 'Live' : 'Preview'}</span>
        </div>
      </button>`;
    }).join('');

    els.collectionGrid.innerHTML = html;

    els.collectionGrid.querySelectorAll('.col-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const creatureId = btn.getAttribute('data-creature-id');
        if (!creatureId) return;
        startPreview(creatureId);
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

    // Sync real persistent equipped state into isolated preview session without hijacking active preview.
    const view = session.syncEquipped({
      equippedCreatureId: evolution.active && evolution.active.id,
      lifetimeUniqueSolved: evolution.lifetimeUniqueSolved,
      unlockedIds: evolution.unlockedIds,
    });

    // Live 3D preview showroom (temporary) + Collection + Real progression status panel
    mountPreviewCreature(view, settings);
    renderCollection(view);
    renderRealStatusPanel(evolution);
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
      tierId === 'kryptonite' ? '#C8A2FF' : today.progress.next ? today.progress.next.primary : '#C0C0C0';
    els.progressFill.style.width = `${today.progress.progressPct}%`;
    els.progressFill.style.background = barColor;
    els.progressFill.style.boxShadow = `0 0 8px ${barColor}`;
    els.progressMessage.textContent = today.progress.message;

    els.silverDays.textContent = String(totals.silverDays);
    els.goldDays.textContent = String(totals.goldDays);
    els.diamondDays.textContent = String(totals.diamondDays);
    els.rubyDays.textContent = String(totals.rubyDays);
    els.kryptoniteDays.textContent = String(totals.kryptoniteDays);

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

  // Named preview stage interaction listeners (explicitly removable on popup teardown).
  function onStageClick() {
    if (popupDisposed) return;
    if (popupSound) popupSound.unlock();
    if (showcaseClickTimer) {
      clearTimeout(showcaseClickTimer);
      showcaseClickTimer = null;
      if (showcaseController) showcaseController.triggerInteractionEvent('double_click');
      return;
    }
    showcaseClickTimer = setTimeout(() => {
      showcaseClickTimer = null;
      if (!popupDisposed && showcaseController) {
        showcaseController.triggerInteractionEvent('single_click');
      }
    }, 220);
  }

  function onStageDblClick(e) {
    e.preventDefault();
    if (popupDisposed) return;
    if (showcaseClickTimer) {
      clearTimeout(showcaseClickTimer);
      showcaseClickTimer = null;
    }
    if (popupSound) popupSound.unlock();
    if (showcaseController) showcaseController.triggerInteractionEvent('double_click');
  }

  function onStageKeyDown(e) {
    if (popupDisposed) return;
    if ((e.key === 'Enter' || e.key === ' ') && showcaseController) {
      e.preventDefault();
      if (popupSound) popupSound.unlock();
      showcaseController.triggerInteractionEvent(e.shiftKey ? 'double_click' : 'single_click');
    }
  }

  function onStageMouseEnter() {
    if (!popupDisposed && showcaseController) showcaseController.triggerHover();
  }

  function bindStageListeners() {
    if (stageListenersBound || !els.showcaseStage) return;
    els.showcaseStage.addEventListener('click', onStageClick);
    els.showcaseStage.addEventListener('dblclick', onStageDblClick);
    els.showcaseStage.addEventListener('keydown', onStageKeyDown);
    els.showcaseStage.addEventListener('mouseenter', onStageMouseEnter);
    stageListenersBound = true;
  }

  function unbindStageListeners() {
    if (!stageListenersBound || !els.showcaseStage) return;
    els.showcaseStage.removeEventListener('click', onStageClick);
    els.showcaseStage.removeEventListener('dblclick', onStageDblClick);
    els.showcaseStage.removeEventListener('keydown', onStageKeyDown);
    els.showcaseStage.removeEventListener('mouseenter', onStageMouseEnter);
    stageListenersBound = false;
  }

  function onVisibilityChange() {
    if (popupDisposed) return;
    document.body.classList.toggle('is-paused', document.hidden);
    if (document.hidden) {
      clearPreviewBurstTimers();
      if (showcaseClickTimer) {
        clearTimeout(showcaseClickTimer);
        showcaseClickTimer = null;
      }
      if (showcaseController) showcaseController.setPaused(true);
      if (showcaseRenderer3d) showcaseRenderer3d.update({ paused: true });
      if (popupSound) popupSound.stopAmbient();
    } else {
      if (showcaseController) showcaseController.setPaused(false);
      if (showcaseRenderer3d) showcaseRenderer3d.update({ paused: false });
    }
  }

  function onRuntimeMessage(message) {
    if (!popupDisposed && message && message.type === MESSAGES.STATE_UPDATED && message.payload) {
      renderState(message.payload);
    }
  }

  function teardownPopupPreview() {
    if (popupDisposed) return;
    popupDisposed = true;
    unbindStageListeners();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (chrome && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
    }
    if (showcaseClickTimer) {
      clearTimeout(showcaseClickTimer);
      showcaseClickTimer = null;
    }
    clearPreviewBurstTimers();
    session.dispose();
    if (showcaseRenderer3d) {
      showcaseRenderer3d.destroy();
      showcaseRenderer3d = null;
    }
    if (showcaseController) {
      showcaseController.destroy();
      showcaseController = null;
    }
    mountedCreatureId = null;
    if (popupSound) {
      popupSound.dispose();
      popupSound = null;
    }
  }

  // Event bindings
  els.tabSanctuary.addEventListener('click', () => setActiveTab('sanctuary'));
  els.tabCollection.addEventListener('click', () => setActiveTab('collection'));
  els.equipCreatureBtn.addEventListener('click', handleEquipPreview);
  els.returnEquippedBtn.addEventListener('click', handleReturnToEquipped);
  bindStageListeners();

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

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', teardownPopupPreview);
  window.addEventListener('beforeunload', teardownPopupPreview);
  window.addEventListener('unload', teardownPopupPreview);

  chrome.runtime.onMessage.addListener(onRuntimeMessage);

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
