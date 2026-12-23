/**
 * GemStreak — Procedural Web Audio Sound Engine.
 *
 * Generates original, lightweight creature-specific sound effects using the
 * Web Audio API (no ripped movie audio, zero external downloads, 100% offline).
 *
 * Strict browser-safety rules:
 * - Default MUTED (`soundEnabled: false, soundMuted: true`).
 * - Unlocks AudioContext ONLY after an explicit user gesture.
 * - Per-category cooldowns + voice cap prevent overlapping loud audio.
 * - Gracefully no-ops when AudioContext is unavailable (e.g., Node tests or restricted tabs).
 * - Cleans up AudioContext & ambient nodes on dispose().
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.soundManager = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CATEGORY_COOLDOWNS_MS = Object.freeze({
    ambient: 8000,
    breathing: 3800,
    wing: 900,
    footstep: 650,
    call: 2800,
    roar: 4200,
    special: 3600,
    landing: 1100,
    takeoff: 1100,
    evolution: 5000,
  });

  function createSoundManager(initialOptions = {}) {
    let ctx = null;
    let masterGain = null;
    let ambientNode = null;
    let unlocked = false;
    let activeVoices = 0;
    const MAX_VOICES = 3;
    const lastPlayedByCategory = new Map();

    const settings = {
      soundEnabled: Boolean(initialOptions.soundEnabled), // Default false
      soundMuted: initialOptions.soundMuted !== false, // Default true
      masterVolume: clamp01(initialOptions.masterVolume ?? 0.35),
      creatureSoundIntensity: clamp01(initialOptions.creatureSoundIntensity ?? 0.7),
      ambientSoundEnabled: Boolean(initialOptions.ambientSoundEnabled),
      specialSoundEnabled: initialOptions.specialSoundEnabled !== false,
    };

    function clamp01(v) {
      const n = Number(v);
      if (!Number.isFinite(n)) return 0.35;
      return Math.min(1, Math.max(0, n));
    }

    function getAudioCtor() {
      if (typeof window === 'undefined') return null;
      return window.AudioContext || window.webkitAudioContext || null;
    }

    function isAudible() {
      return Boolean(
        settings.soundEnabled &&
          !settings.soundMuted &&
          settings.masterVolume > 0 &&
          settings.creatureSoundIntensity > 0
      );
    }

    function ensureContext() {
      if (ctx) return ctx;
      const Ctor = getAudioCtor();
      if (!Ctor) return null;
      try {
        ctx = new Ctor();
        masterGain = ctx.createGain();
        masterGain.gain.value = isAudible() ? settings.masterVolume : 0;
        masterGain.connect(ctx.destination);
        return ctx;
      } catch (_) {
        ctx = null;
        return null;
      }
    }

    function unlock() {
      const ac = ensureContext();
      if (!ac) return false;
      try {
        if (ac.state === 'suspended') {
          ac.resume().catch(() => {});
        }
        unlocked = true;
        updateGain();
        return true;
      } catch (_) {
        return false;
      }
    }

    function updateGain() {
      if (!masterGain || !ctx) return;
      const target = isAudible() ? settings.masterVolume : 0;
      try {
        masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.04);
      } catch (_) {
        masterGain.gain.value = target;
      }
    }

    function stopAmbient() {
      if (ambientNode) {
        try {
          ambientNode.osc.stop();
          ambientNode.osc.disconnect();
          ambientNode.gain.disconnect();
        } catch (_) {
          // ignore already-stopped nodes
        }
        ambientNode = null;
      }
    }

    function updateSettings(patch = {}) {
      if (typeof patch.soundEnabled === 'boolean') settings.soundEnabled = patch.soundEnabled;
      if (typeof patch.soundMuted === 'boolean') settings.soundMuted = patch.soundMuted;
      if (patch.masterVolume !== undefined) settings.masterVolume = clamp01(patch.masterVolume);
      if (patch.creatureSoundIntensity !== undefined) {
        settings.creatureSoundIntensity = clamp01(patch.creatureSoundIntensity);
      }
      if (typeof patch.ambientSoundEnabled === 'boolean') {
        settings.ambientSoundEnabled = patch.ambientSoundEnabled;
      }
      if (typeof patch.specialSoundEnabled === 'boolean') {
        settings.specialSoundEnabled = patch.specialSoundEnabled;
      }
      updateGain();
      if (!isAudible() || !settings.ambientSoundEnabled) {
        stopAmbient();
      }
    }

    function canPlay(category, nowMs = Date.now()) {
      if (!isAudible()) return false;
      if (!unlocked || !ctx || ctx.state === 'suspended') return false;
      if (category === 'ambient' && !settings.ambientSoundEnabled) return false;
      if ((category === 'special' || category === 'roar') && !settings.specialSoundEnabled) {
        return false;
      }
      if (activeVoices >= MAX_VOICES) return false;
      const cooldown = CATEGORY_COOLDOWNS_MS[category] || 1500;
      const last = lastPlayedByCategory.get(category) || 0;
      if (nowMs - last < cooldown) return false;
      lastPlayedByCategory.set(category, nowMs);
      return true;
    }

    function trackVoice(durationSec) {
      activeVoices += 1;
      setTimeout(() => {
        activeVoices = Math.max(0, activeVoices - 1);
      }, Math.ceil(durationSec * 1000) + 60);
    }

    function playTone({ type = 'sine', startHz, endHz, durationSec, gainPeak }) {
      const ac = ensureContext();
      if (!ac || !masterGain) return false;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      const peak = Math.max(0.001, gainPeak * settings.creatureSoundIntensity);

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(25, startHz), now);
      if (endHz !== undefined && endHz !== startHz) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(25, endHz), now + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.06, durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + durationSec + 0.03);
      trackVoice(durationSec);
      return true;
    }

    function playNoiseBurst({ durationSec, filterHz = 600, filterType = 'bandpass', gainPeak = 0.2 }) {
      const ac = ensureContext();
      if (!ac || !masterGain) return false;
      const sampleRate = ac.sampleRate || 44100;
      const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
      const buffer = ac.createBuffer(1, frameCount, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const src = ac.createBufferSource();
      src.buffer = buffer;

      const filter = ac.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = filterHz;
      filter.Q.value = 1.6;

      const now = ac.currentTime;
      const gain = ac.createGain();
      const peak = Math.max(0.001, gainPeak * settings.creatureSoundIntensity);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.04, durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      src.start(now);
      src.stop(now + durationSec + 0.02);
      trackVoice(durationSec);
      return true;
    }

    /**
     * Play a creature-synchronized procedural cue for the given category.
     * Returns true if audio played, false if muted/locked/cooldown/unavailable.
     */
    function play(category, profile = 'griffin') {
      if (!canPlay(category)) return false;

      try {
        switch (category) {
          case 'wing':
          case 'takeoff':
            return playNoiseBurst({
              durationSec: category === 'takeoff' ? 0.36 : 0.24,
              filterHz: profile === 'griffin' ? 780 : profile === 'phoenix' ? 620 : 420,
              filterType: 'bandpass',
              gainPeak: 0.16,
            });

          case 'landing':
            return playTone({
              type: 'triangle',
              startHz: profile === 'griffin' ? 140 : 95,
              endHz: 42,
              durationSec: 0.28,
              gainPeak: 0.2,
            });

          case 'footstep':
            return playTone({
              type: 'sine',
              startHz: profile === 'godzilla' || profile === 'behemoth' ? 78 : 96,
              endHz: 32,
              durationSec: 0.32,
              gainPeak: 0.24,
            });

          case 'breathing':
            return playNoiseBurst({
              durationSec: 0.55,
              filterHz: profile === 'kraken' || profile === 'leviathan' ? 320 : 460,
              filterType: 'lowpass',
              gainPeak: 0.08,
            });

          case 'call':
            if (profile === 'griffin') {
              return playTone({ type: 'sine', startHz: 740, endHz: 1180, durationSec: 0.22, gainPeak: 0.12 });
            }
            if (profile === 'phoenix') {
              return playTone({ type: 'triangle', startHz: 620, endHz: 980, durationSec: 0.45, gainPeak: 0.14 });
            }
            if (profile === 'eternal-god') {
              playTone({ type: 'sine', startHz: 261.6, endHz: 392, durationSec: 0.85, gainPeak: 0.1 });
              return playTone({ type: 'sine', startHz: 523.2, endHz: 659.2, durationSec: 0.85, gainPeak: 0.08 });
            }
            return playTone({ type: 'sawtooth', startHz: 190, endHz: 120, durationSec: 0.42, gainPeak: 0.12 });

          case 'roar':
          case 'special':
            if (profile === 'godzilla') {
              // Deep atomic rising hum + harmonic discharge
              playTone({ type: 'sawtooth', startHz: 65, endHz: 290, durationSec: 1.15, gainPeak: 0.14 });
              return playTone({ type: 'sine', startHz: 130, endHz: 540, durationSec: 1.15, gainPeak: 0.12 });
            }
            if (profile === 'king-kong') {
              // Double chest-beat thump + primal growl
              playTone({ type: 'triangle', startHz: 110, endHz: 46, durationSec: 0.26, gainPeak: 0.26 });
              setTimeout(() => {
                if (isAudible() && unlocked && ctx) {
                  playTone({ type: 'triangle', startHz: 105, endHz: 44, durationSec: 0.26, gainPeak: 0.26 });
                }
              }, 240);
              return true;
            }
            if (profile === 'eternal-god') {
              playTone({ type: 'sine', startHz: 220, endHz: 440, durationSec: 1.4, gainPeak: 0.11 });
              return playTone({ type: 'triangle', startHz: 330, endHz: 660, durationSec: 1.4, gainPeak: 0.09 });
            }
            if (profile === 'kraken' || profile === 'leviathan') {
              playTone({ type: 'sine', startHz: 140, endHz: 58, durationSec: 0.72, gainPeak: 0.18 });
              return playNoiseBurst({ durationSec: 0.55, filterHz: 420, filterType: 'bandpass', gainPeak: 0.14 });
            }
            return playTone({ type: 'sawtooth', startHz: 145, endHz: 72, durationSec: 0.65, gainPeak: 0.15 });

          case 'evolution':
            playTone({ type: 'triangle', startHz: 196, endHz: 587.3, durationSec: 1.25, gainPeak: 0.14 });
            return playTone({ type: 'sine', startHz: 293.7, endHz: 880, durationSec: 1.35, gainPeak: 0.11 });

          default:
            return false;
        }
      } catch (_) {
        return false;
      }
    }

    function startAmbient(profile = 'griffin') {
      if (!canPlay('ambient')) return false;
      stopAmbient();
      const ac = ensureContext();
      if (!ac || !masterGain) return false;
      try {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value =
          profile === 'eternal-god' ? 174 : profile === 'world-eater' ? 58 : profile === 'kraken' ? 64 : 82;
        gain.gain.value = 0.018 * settings.creatureSoundIntensity;
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start();
        ambientNode = { osc, gain };
        return true;
      } catch (_) {
        return false;
      }
    }

    function getState() {
      return {
        ...settings,
        unlocked,
        available: Boolean(getAudioCtor()),
        audible: isAudible(),
        activeVoices,
      };
    }

    function dispose() {
      stopAmbient();
      lastPlayedByCategory.clear();
      activeVoices = 0;
      unlocked = false;
      if (ctx) {
        try {
          ctx.close().catch(() => {});
        } catch (_) {
          // ignore
        }
        ctx = null;
        masterGain = null;
      }
    }

    return {
      unlock,
      updateSettings,
      play,
      startAmbient,
      stopAmbient,
      getState,
      dispose,
    };
  }

  return Object.freeze({
    CATEGORY_COOLDOWNS_MS,
    createSoundManager,
  });
});
