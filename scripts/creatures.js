/**
 * GemStreak v2.0.1 — Single Central Source of Truth for the 12 Mythical Creatures.
 *
 * Evolution uses LIFETIME UNIQUE ACCEPTED PROBLEMS (completely separate from
 * the daily gemstone heatmap, which counts TOTAL Accepted submissions per day).
 *
 * Mandatory exact thresholds:
 *   1 Baby Griffin:    0
 *   2 Shadow Weaver: 250
 *   3 Godzilla:      500
 *   4 Kraken:       1000
 *   5 King Kong:    1500
 *   6 Phoenix:      2000
 *   7 War Titan:    2500
 *   8 Leviathan:    3000
 *   9 Behemoth:     3500
 *  10 Cosmic Dragon:4000
 *  11 World Eater:  4500
 *  12 Eternal God:  5000
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.creatures = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STATES = Object.freeze({
    ENTERING: 'ENTERING',
    IDLE: 'IDLE',
    EXPLORING: 'EXPLORING',
    FLYING: 'FLYING',
    WALKING: 'WALKING',
    SWIMMING: 'SWIMMING',
    FLOATING: 'FLOATING',
    LANDING: 'LANDING',
    TAKING_OFF: 'TAKING_OFF',
    TURNING: 'TURNING',
    BREATHING: 'BREATHING',
    OBSERVING: 'OBSERVING',
    RESTING: 'RESTING',
    INTERACTING: 'INTERACTING',
    SPECIAL_ACTION: 'SPECIAL_ACTION',
    EVOLVING: 'EVOLVING',
  });

  const LOCOMOTION = Object.freeze({
    FLYER: 'flyer',
    WALKER: 'walker',
    SWIMMER: 'swimmer',
    FLOATER: 'floater',
    ANCHORED: 'anchored',
  });

  // Five-tier progressive physical evolution inside each creature's milestone band.
  const EVOLUTION_TIERS = Object.freeze([
    Object.freeze({ tier: 1, name: 'Awakening', scale: 0.78, detail: 1, auraAlpha: 0.28 }),
    Object.freeze({ tier: 2, name: 'Evolved', scale: 0.89, detail: 2, auraAlpha: 0.42 }),
    Object.freeze({ tier: 3, name: 'Ascendant', scale: 1.0, detail: 3, auraAlpha: 0.56 }),
    Object.freeze({ tier: 4, name: 'Legendary', scale: 1.11, detail: 4, auraAlpha: 0.72 }),
    Object.freeze({ tier: 5, name: 'Mythical Apex', scale: 1.22, detail: 5, auraAlpha: 0.9 }),
  ]);

  const CREATURES = Object.freeze([
    Object.freeze({
      id: 'baby-griffin',
      level: 1,
      name: 'BABY GRIFFIN',
      displayName: 'Baby Griffin',
      classification: 'Mythic Companion',
      locomotion: LOCOMOTION.FLYER,
      locomotionProfiles: Object.freeze(['avian_flight', 'quadrupedal_walk']),
      sleepPose: 'bird_tuck',
      personality: 'curious_playful',
      anatomy3d: Object.freeze({
        archetype: 'griffin',
        baseHeads: 1,
        wingPairs: 1,
        legs: 4,
        hasTail: true,
        breathType: null,
        accentLight: '#FDE68A',
      }),
      requiredSolved: 0,
      energyPrimary: '#806000',
      energyAccent: '#D4AF37',
      energyGlow: 'rgba(212, 175, 55, 0.36)',
      description: 'A curious young guardian that hops, blinks, flaps to safe perches, and stretches its small wings.',
      signatureName: 'Wing Stretch',
      particleType: 'feathers',
      soundProfile: 'griffin',
      clickAction: Object.freeze({
        id: 'circle_flight',
        label: 'Playful Circle Flight',
        durationMs: 2800,
        cooldownMs: 700,
        movementType: 'relocate_circle',
        waveType: 'feathers',
        burstCount: 8,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'wing', delayMs: 0 }),
          Object.freeze({ category: 'call', delayMs: 420 }),
          Object.freeze({ category: 'landing', delayMs: 2200 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'TAKING_OFF', 'FLYING', 'LANDING',
        'WALKING', 'TURNING', 'BREATHING', 'OBSERVING', 'RESTING',
        'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [3000, 5600],
        moveSpeed: 0.95,
        breathFreqSec: 2.9,
        specialProbability: 0.2,
        specialCooldownMs: 12000,
        roamZones: Object.freeze(['br', 'mr', 'bl', 'bc']),
        particleIntensity: 0.35,
        interactionResponse: 'curious_look',
        animationIntensity: 0.95,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'spider',
      level: 2,
      name: 'SHADOW WEAVER',
      displayName: 'Shadow Weaver',
      classification: 'Silk Weaver',
      specialEngine: 'web_weaver',
      locomotion: LOCOMOTION.WALKER,
      locomotionProfiles: Object.freeze(['quadrupedal_walk', 'serpentine_slither']),
      sleepPose: 'titan_crouch',
      personality: 'patient_weaver',
      anatomy3d: Object.freeze({
        archetype: 'spider',
        baseHeads: 1,
        legs: 8,
        hasTail: false,
        breathType: null,
        accentLight: '#E2E8F0',
      }),
      requiredSolved: 250,
      energyPrimary: '#1E2430',
      energyAccent: '#CBD5E1',
      energyGlow: 'rgba(203, 213, 225, 0.25)',
      description: 'A living orb-weaver that traverses profile margins, spins irregular silk webs strand by strand, and swings away to weave anew when disturbed.',
      signatureName: 'Silk Relocation',
      particleType: 'mist',
      soundProfile: 'spider',
      clickAction: Object.freeze({
        id: 'silk_relocate',
        label: 'Silk Drop & Reweave',
        durationMs: 2600,
        cooldownMs: 550,
        movementType: 'relocate_circle',
        waveType: 'mist',
        burstCount: 6,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'call', delayMs: 0 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'WALKING', 'TURNING', 'BREATHING',
        'OBSERVING', 'RESTING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [3200, 6000],
        moveSpeed: 0.72,
        breathFreqSec: 3.6,
        specialProbability: 0.16,
        specialCooldownMs: 14000,
        roamZones: Object.freeze(['tl', 'tr', 'ml', 'mr', 'bl', 'br']),
        particleIntensity: 0.2,
        interactionResponse: 'silk_drop',
        animationIntensity: 1.0,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'godzilla',
      level: 3,
      name: 'GODZILLA',
      displayName: 'Godzilla',
      classification: 'Atomic Kaiju',
      locomotion: LOCOMOTION.WALKER,
      locomotionProfiles: Object.freeze(['heavy_titan_walk', 'bipedal_walk']),
      sleepPose: 'titan_crouch',
      personality: 'colossal_ancient',
      anatomy3d: Object.freeze({
        archetype: 'kaiju',
        baseHeads: 1,
        baseSpines: 3,
        maxSpines: 7,
        legs: 2,
        hasTail: true,
        breathType: 'atomic',
        accentLight: '#BAE6FD',
      }),
      requiredSolved: 500,
      energyPrimary: '#075985',
      energyAccent: '#38BDF8',
      energyGlow: 'rgba(56, 189, 248, 0.5)',
      description: 'A colossal reptilian sovereign whose calm dorsal spine ignites with electric blue energy when charging.',
      signatureName: 'Atomic Charge',
      particleType: 'atomic',
      soundProfile: 'godzilla',
      clickAction: Object.freeze({
        id: 'atomic_charge_roar',
        label: 'Atomic Charge & Roar',
        durationMs: 3600,
        cooldownMs: 1000,
        movementType: 'short_step',
        waveType: 'atomic',
        burstCount: 12,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'footstep', delayMs: 0 }),
          Object.freeze({ category: 'special', delayMs: 350 }),
          Object.freeze({ category: 'roar', delayMs: 1900 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'WALKING', 'TURNING', 'BREATHING',
        'OBSERVING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [4200, 7800],
        moveSpeed: 0.46,
        breathFreqSec: 4.4,
        specialProbability: 0.13,
        specialCooldownMs: 24000,
        roamZones: Object.freeze(['br', 'bc', 'bl']),
        particleIntensity: 0.72,
        interactionResponse: 'dorsal_flare',
        animationIntensity: 1.05,
      }),
      cinematic: 'special',
    }),
    Object.freeze({
      id: 'kraken',
      level: 4,
      name: 'KRAKEN',
      displayName: 'Kraken',
      classification: 'Abyssal Terror',
      locomotion: LOCOMOTION.ANCHORED,
      locomotionProfiles: Object.freeze(['tentacle_locomotion', 'aquatic_undulation']),
      sleepPose: 'tentacle_wrap',
      personality: 'ancient_abyssal',
      anatomy3d: Object.freeze({
        archetype: 'kraken',
        baseTentacles: 4,
        maxTentacles: 8,
        legs: 0,
        hasTail: false,
        breathType: 'vortex',
        accentLight: '#67E8F9',
      }),
      requiredSolved: 1000,
      energyPrimary: '#0E4F66',
      energyAccent: '#06B6D4',
      energyGlow: 'rgba(6, 182, 212, 0.42)',
      description: 'Six independently curling tentacles extend, retract, and surge from unseen depths amid ocean bubbles.',
      signatureName: 'Tentacle Surge',
      particleType: 'bubbles',
      soundProfile: 'kraken',
      clickAction: Object.freeze({
        id: 'abyssal_surge',
        label: 'Abyssal Tentacle Wave',
        durationMs: 2900,
        cooldownMs: 800,
        movementType: 'anchored_appendages',
        waveType: 'aqua',
        burstCount: 10,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'breathing', delayMs: 0 }),
          Object.freeze({ category: 'special', delayMs: 420 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'SWIMMING', 'FLOATING', 'OBSERVING',
        'TURNING', 'BREATHING', 'RESTING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [3500, 6400],
        moveSpeed: 0.5,
        breathFreqSec: 3.8,
        specialProbability: 0.2,
        specialCooldownMs: 16000,
        roamZones: Object.freeze(['br', 'bl', 'bc']),
        particleIntensity: 0.65,
        interactionResponse: 'tentacle_curl',
        animationIntensity: 1.0,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'king-kong',
      level: 5,
      name: 'KING KONG',
      displayName: 'King Kong',
      classification: 'Apex Primate',
      locomotion: LOCOMOTION.WALKER,
      locomotionProfiles: Object.freeze(['knuckle_walk', 'bipedal_walk']),
      sleepPose: 'titan_crouch',
      personality: 'primal_aggressive',
      anatomy3d: Object.freeze({
        archetype: 'ape',
        baseHeads: 1,
        arms: 2,
        legs: 2,
        hasTail: false,
        breathType: null,
        accentLight: '#FCD34D',
      }),
      requiredSolved: 1500,
      energyPrimary: '#78350F',
      energyAccent: '#D97706',
      energyGlow: 'rgba(217, 119, 6, 0.42)',
      description: 'A towering titan whose heavy strides shake the ground before a rare primal chest-beating roar.',
      signatureName: 'Primal Chest Beat',
      particleType: 'dust',
      soundProfile: 'king-kong',
      clickAction: Object.freeze({
        id: 'primal_chest_beat',
        label: 'Upright Chest Beat & Roar',
        durationMs: 3100,
        cooldownMs: 900,
        movementType: 'short_step',
        waveType: 'impact',
        burstCount: 9,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'footstep', delayMs: 0 }),
          Object.freeze({ category: 'special', delayMs: 380 }),
          Object.freeze({ category: 'roar', delayMs: 1450 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'WALKING', 'TURNING', 'BREATHING',
        'OBSERVING', 'RESTING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [4000, 7400],
        moveSpeed: 0.58,
        breathFreqSec: 4.1,
        specialProbability: 0.14,
        specialCooldownMs: 21000,
        roamZones: Object.freeze(['br', 'bc', 'bl']),
        particleIntensity: 0.55,
        interactionResponse: 'fierce_gaze',
        animationIntensity: 1.0,
      }),
      cinematic: 'special',
    }),
    Object.freeze({
      id: 'phoenix',
      level: 6,
      name: 'PHOENIX',
      displayName: 'Phoenix',
      classification: 'Solar Avian',
      locomotion: LOCOMOTION.FLYER,
      locomotionProfiles: Object.freeze(['avian_flight', 'magical_floating']),
      sleepPose: 'bird_tuck',
      personality: 'radiant_fierce',
      anatomy3d: Object.freeze({
        archetype: 'phoenix',
        baseHeads: 1,
        wingPairs: 1,
        legs: 2,
        hasTail: true,
        breathType: 'flame',
        accentLight: '#FDBA74',
      }),
      requiredSolved: 2000,
      energyPrimary: '#9A3412',
      energyAccent: '#F97316',
      energyGlow: 'rgba(249, 115, 22, 0.44)',
      description: 'Born from disciplined debugging, it circles gracefully releasing embers before perching to fold its wings.',
      signatureName: 'Rebirth Flare',
      particleType: 'embers',
      soundProfile: 'phoenix',
      clickAction: Object.freeze({
        id: 'solar_rebirth',
        label: 'Solar Rebirth Burst',
        durationMs: 3100,
        cooldownMs: 800,
        movementType: 'relocate_upward',
        waveType: 'flame',
        burstCount: 10,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'takeoff', delayMs: 0 }),
          Object.freeze({ category: 'call', delayMs: 360 }),
          Object.freeze({ category: 'special', delayMs: 900 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'TAKING_OFF', 'FLYING', 'FLOATING',
        'LANDING', 'TURNING', 'BREATHING', 'OBSERVING', 'RESTING',
        'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [2800, 5000],
        moveSpeed: 1.1,
        breathFreqSec: 2.7,
        specialProbability: 0.18,
        specialCooldownMs: 15000,
        roamZones: Object.freeze(['br', 'mr', 'tr', 'bl']),
        particleIntensity: 0.65,
        interactionResponse: 'wing_flare',
        animationIntensity: 1.0,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'war-titan',
      level: 7,
      name: 'WAR TITAN',
      displayName: 'War Titan',
      classification: 'Colossal Sentinel',
      locomotion: LOCOMOTION.WALKER,
      locomotionProfiles: Object.freeze(['heavy_titan_walk', 'bipedal_walk']),
      sleepPose: 'titan_crouch',
      personality: 'stoic_martial',
      anatomy3d: Object.freeze({
        archetype: 'titan',
        baseHeads: 1,
        arms: 2,
        legs: 2,
        hasWeapon: true,
        breathType: 'shockwave',
        accentLight: '#FDA4AF',
      }),
      requiredSolved: 2500,
      energyPrimary: '#7F1D1D',
      energyAccent: '#E11D48',
      energyGlow: 'rgba(225, 29, 72, 0.46)',
      description: 'An armored juggernaut forged from relentless practice, shifting heavy plates before raising its greatsword.',
      signatureName: 'Battle Stance',
      particleType: 'sparks',
      soundProfile: 'war-titan',
      clickAction: Object.freeze({
        id: 'battle_stance_strike',
        label: 'Weapon Raise & Ground Impact',
        durationMs: 2900,
        cooldownMs: 900,
        movementType: 'short_step',
        waveType: 'impact',
        burstCount: 10,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'footstep', delayMs: 0 }),
          Object.freeze({ category: 'special', delayMs: 650 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'WALKING', 'TURNING', 'BREATHING',
        'OBSERVING', 'RESTING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [3800, 7000],
        moveSpeed: 0.42,
        breathFreqSec: 3.9,
        specialProbability: 0.16,
        specialCooldownMs: 19000,
        roamZones: Object.freeze(['br', 'bc', 'bl']),
        particleIntensity: 0.68,
        interactionResponse: 'visor_lock',
        animationIntensity: 1.0,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'leviathan',
      level: 8,
      name: 'LEVIATHAN',
      displayName: 'Leviathan',
      classification: 'Oceanic Deity',
      locomotion: LOCOMOTION.SWIMMER,
      locomotionProfiles: Object.freeze(['aquatic_undulation', 'serpentine_slither']),
      sleepPose: 'serpent_coil',
      personality: 'fluid_majestic',
      anatomy3d: Object.freeze({
        archetype: 'serpent',
        baseSegments: 7,
        maxSegments: 12,
        legs: 0,
        hasTail: true,
        breathType: 'tidal',
        accentLight: '#7DD3FC',
      }),
      requiredSolved: 3000,
      energyPrimary: '#0C4A6E',
      energyAccent: '#0EA5E9',
      energyGlow: 'rgba(14, 165, 233, 0.46)',
      description: 'An endless sea serpent undulating smoothly through spectral tidewater, diving beneath and resurfacing.',
      signatureName: 'Tidal Resurface',
      particleType: 'aqua',
      soundProfile: 'leviathan',
      clickAction: Object.freeze({
        id: 'tidal_wave_surge',
        label: 'Tidal Fin Wave',
        durationMs: 3200,
        cooldownMs: 850,
        movementType: 'swim_sweep',
        waveType: 'aqua',
        burstCount: 10,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'breathing', delayMs: 0 }),
          Object.freeze({ category: 'special', delayMs: 420 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'SWIMMING', 'FLOATING', 'TURNING',
        'BREATHING', 'OBSERVING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [3000, 5400],
        moveSpeed: 0.8,
        breathFreqSec: 3.5,
        specialProbability: 0.18,
        specialCooldownMs: 18000,
        roamZones: Object.freeze(['br', 'mr', 'bc', 'bl']),
        particleIntensity: 0.72,
        interactionResponse: 'surge_turn',
        animationIntensity: 1.05,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'behemoth',
      level: 9,
      name: 'BEHEMOTH',
      displayName: 'Behemoth',
      classification: 'Earthshaker',
      locomotion: LOCOMOTION.WALKER,
      locomotionProfiles: Object.freeze(['quadrupedal_walk', 'heavy_titan_walk']),
      sleepPose: 'titan_crouch',
      personality: 'unstoppable_heavy',
      anatomy3d: Object.freeze({
        archetype: 'behemoth',
        baseHeads: 1,
        legs: 4,
        baseHorns: 2,
        hasTail: true,
        breathType: 'quake',
        accentLight: '#FEF08A',
      }),
      requiredSolved: 3500,
      energyPrimary: '#713F12',
      energyAccent: '#EAB308',
      energyGlow: 'rgba(234, 179, 8, 0.42)',
      description: 'An immovable mountain of horned muscle whose lowering crest and seismic stomp echo across the page.',
      signatureName: 'Seismic Stomp',
      particleType: 'quake',
      soundProfile: 'behemoth',
      clickAction: Object.freeze({
        id: 'seismic_headbutt_roar',
        label: 'Seismic Stomp & Roar',
        durationMs: 3100,
        cooldownMs: 950,
        movementType: 'short_step',
        waveType: 'quake',
        burstCount: 10,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'footstep', delayMs: 0 }),
          Object.freeze({ category: 'roar', delayMs: 780 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'WALKING', 'TURNING', 'BREATHING',
        'OBSERVING', 'RESTING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [4400, 8000],
        moveSpeed: 0.38,
        breathFreqSec: 4.6,
        specialProbability: 0.15,
        specialCooldownMs: 22000,
        roamZones: Object.freeze(['br', 'bc', 'bl']),
        particleIntensity: 0.74,
        interactionResponse: 'horn_lower',
        animationIntensity: 1.0,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'cosmic-dragon',
      level: 10,
      name: 'COSMIC DRAGON',
      displayName: 'Cosmic Dragon',
      classification: 'Astral Wyrm',
      locomotion: LOCOMOTION.FLYER,
      locomotionProfiles: Object.freeze(['winged_reptilian_flight', 'quadrupedal_walk']),
      sleepPose: 'serpent_coil',
      personality: 'celestial_wise',
      anatomy3d: Object.freeze({
        archetype: 'dragon',
        baseHeads: 1,
        wingPairs: 1,
        legs: 4,
        hasTail: true,
        breathType: 'cosmic',
        accentLight: '#C7D2FE',
      }),
      requiredSolved: 4000,
      energyPrimary: '#312E81',
      energyAccent: '#818CF8',
      energyGlow: 'rgba(129, 140, 248, 0.5)',
      description: 'Starlit wings glide through deep space, circling before landing and releasing controlled astral bursts.',
      signatureName: 'Starlight Burst',
      particleType: 'stars',
      soundProfile: 'cosmic-dragon',
      clickAction: Object.freeze({
        id: 'astral_ascension',
        label: 'Astral Flight & Burst',
        durationMs: 3200,
        cooldownMs: 850,
        movementType: 'relocate_upward',
        waveType: 'cosmic',
        burstCount: 12,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'takeoff', delayMs: 0 }),
          Object.freeze({ category: 'special', delayMs: 680 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'EXPLORING', 'TAKING_OFF', 'FLYING', 'FLOATING',
        'LANDING', 'TURNING', 'BREATHING', 'OBSERVING', 'INTERACTING',
        'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [2800, 5600],
        moveSpeed: 0.92,
        breathFreqSec: 3.3,
        specialProbability: 0.18,
        specialCooldownMs: 19000,
        roamZones: Object.freeze(['br', 'mr', 'tr', 'bl']),
        particleIntensity: 0.85,
        interactionResponse: 'astral_orbit',
        animationIntensity: 1.1,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'world-eater',
      level: 11,
      name: 'WORLD EATER',
      displayName: 'World Eater',
      classification: 'Void Devourer',
      locomotion: LOCOMOTION.FLOATER,
      locomotionProfiles: Object.freeze(['heavy_titan_walk', 'magical_floating']),
      sleepPose: 'celestial_meditation',
      personality: 'apocalyptic_dread',
      anatomy3d: Object.freeze({
        archetype: 'world_eater',
        baseHeads: 1,
        wingPairs: 1,
        baseRings: 1,
        hasTail: false,
        breathType: 'void',
        accentLight: '#E9D5FF',
      }),
      requiredSolved: 4500,
      energyPrimary: '#51216F',
      energyAccent: '#A855F7',
      energyGlow: 'rgba(168, 85, 247, 0.56)',
      description: 'A vast shadowed sovereign inside an event-horizon ring whose cosmic pulse bends the atmosphere.',
      signatureName: 'Cosmic Pulse',
      particleType: 'void',
      soundProfile: 'world-eater',
      clickAction: Object.freeze({
        id: 'void_rift_pulse',
        label: 'Dimensional Void Pulse',
        durationMs: 3400,
        cooldownMs: 950,
        movementType: 'float_rise',
        waveType: 'void',
        burstCount: 12,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'special', delayMs: 0 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'FLOATING', 'EXPLORING', 'TURNING', 'BREATHING',
        'OBSERVING', 'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [3800, 7400],
        moveSpeed: 0.4,
        breathFreqSec: 4.5,
        specialProbability: 0.16,
        specialCooldownMs: 23000,
        roamZones: Object.freeze(['br', 'mr', 'bl']),
        particleIntensity: 0.92,
        interactionResponse: 'void_stare',
        animationIntensity: 1.15,
      }),
      cinematic: 'standard',
    }),
    Object.freeze({
      id: 'the-eternal-god',
      level: 12,
      name: 'THE ETERNAL GOD',
      displayName: 'The Eternal God',
      classification: 'Supreme Entity',
      locomotion: LOCOMOTION.FLOATER,
      locomotionProfiles: Object.freeze(['magical_floating']),
      sleepPose: 'celestial_meditation',
      personality: 'divine_serene',
      anatomy3d: Object.freeze({
        archetype: 'celestial',
        baseHeads: 1,
        wingPairs: 1,
        maxWingPairs: 2,
        baseRings: 1,
        maxRings: 3,
        hasTail: false,
        breathType: 'divine',
        accentLight: '#FEF9C3',
      }),
      requiredSolved: 5000,
      energyPrimary: '#4C1D95',
      energyAccent: '#FDE68A',
      energyGlow: 'rgba(253, 230, 138, 0.55)',
      description: 'Crowned by three rotating celestial rings — majestic, serene, capable of teleportation and radiant waves.',
      signatureName: 'Divine Ascension',
      particleType: 'divine',
      soundProfile: 'eternal-god',
      clickAction: Object.freeze({
        id: 'celestial_wave',
        label: 'Celestial Ring Wave',
        durationMs: 3800,
        cooldownMs: 1100,
        movementType: 'float_rise',
        waveType: 'divine',
        burstCount: 12,
        soundSequence: Object.freeze([
          Object.freeze({ category: 'call', delayMs: 0 }),
          Object.freeze({ category: 'special', delayMs: 620 }),
        ]),
      }),
      allowedStates: Object.freeze([
        'ENTERING', 'IDLE', 'FLOATING', 'BREATHING', 'OBSERVING',
        'INTERACTING', 'SPECIAL_ACTION', 'EVOLVING',
      ]),
      behaviour: Object.freeze({
        idleDurationMs: [4400, 8600],
        moveSpeed: 0.25,
        breathFreqSec: 4.8,
        specialProbability: 0.14,
        specialCooldownMs: 26000,
        roamZones: Object.freeze(['br', 'mr', 'tr']),
        particleIntensity: 1.0,
        interactionResponse: 'radiant_bow',
        animationIntensity: 1.15,
      }),
      cinematic: 'divine',
    }),
  ]);

  const CREATURE_BY_ID = Object.freeze(
    CREATURES.reduce((acc, c) => {
      acc[c.id] = c;
      return acc;
    }, {})
  );

  function getCreatureById(id) {
    return CREATURE_BY_ID[id] || CREATURES[0];
  }

  function sanitizeSolvedCount(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.floor(num);
  }

  function isCreatureUnlocked(creatureId, lifetimeUniqueSolved) {
    const creature = CREATURE_BY_ID[creatureId];
    if (!creature) return false;
    return sanitizeSolvedCount(lifetimeUniqueSolved) >= creature.requiredSolved;
  }

  function getUnlockedCreatures(lifetimeUniqueSolved) {
    const count = sanitizeSolvedCount(lifetimeUniqueSolved);
    return CREATURES.filter((c) => count >= c.requiredSolved);
  }

  /**
   * Compute the 5-tier progressive physical evolution form (1: Awakening -> 5: Mythical Apex)
   * inside the active creature's milestone band. Never alters unlock thresholds.
   */
  function computeEvolutionTier(lifetimeUniqueSolved, creature) {
    const solved = sanitizeSolvedCount(lifetimeUniqueSolved);
    if (!creature) return EVOLUTION_TIERS[0];
    const next = CREATURES.find((c) => c.level === creature.level + 1) || null;
    if (!next) {
      // Final level (Eternal God) at max unlocked threshold achieves Mythical Apex immediately.
      return { ...EVOLUTION_TIERS[4], subProgressPct: 100 };
    }
    if (solved >= next.requiredSolved) {
      // Older unlocked creature equipped by a higher-level player displays in its Apex form!
      return { ...EVOLUTION_TIERS[4], subProgressPct: 100 };
    }
    const span = Math.max(1, next.requiredSolved - creature.requiredSolved);
    const ratio = Math.min(1, Math.max(0, (solved - creature.requiredSolved) / span));
    const idx = Math.min(4, Math.floor(ratio * 5));
    return {
      ...EVOLUTION_TIERS[idx],
      subProgressPct: Math.round(ratio * 100),
    };
  }

  /**
   * Compute full evolution progression state from lifetime unique solved problems.
   */
  function computeEvolution(lifetimeUniqueSolved, selectedCreatureId = null) {
    const solved = sanitizeSolvedCount(lifetimeUniqueSolved);
    let current = CREATURES[0];
    for (const c of CREATURES) {
      if (solved >= c.requiredSolved) {
        current = c;
      } else {
        break;
      }
    }

    const next = CREATURES.find((c) => c.level === current.level + 1) || null;
    const remaining = next ? Math.max(0, next.requiredSolved - solved) : 0;
    const progressPct = next
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((solved - current.requiredSolved) /
                Math.max(1, next.requiredSolved - current.requiredSolved)) *
                100
            )
          )
        )
      : 100;

    // Respect equipped creature ONLY if genuinely unlocked.
    const active =
      selectedCreatureId && isCreatureUnlocked(selectedCreatureId, solved)
        ? CREATURE_BY_ID[selectedCreatureId]
        : current;

    const activeTier = computeEvolutionTier(solved, active);

    return {
      lifetimeUniqueSolved: solved,
      evolutionLevel: current.level,
      totalLevels: CREATURES.length,
      highestUnlocked: current,
      active,
      activeTier,
      next,
      remaining,
      progressPct,
      unlockedIds: CREATURES.filter((c) => solved >= c.requiredSolved).map((c) => c.id),
    };
  }

  return Object.freeze({
    STATES,
    LOCOMOTION,
    EVOLUTION_TIERS,
    CREATURES,
    CREATURE_BY_ID,
    getCreatureById,
    isCreatureUnlocked,
    getUnlockedCreatures,
    computeEvolutionTier,
    computeEvolution,
  });
});
