/**
 * GemStreak — 12 Distinct Anatomically Articulated Mythical Creature SVGs.
 *
 * Every creature has a unique silhouette, body plan, and articulated semantic
 * layers (.c-head, .c-wing-l/r, .c-tail, .c-dorsal, .c-chest, .c-arm-l/r,
 * .c-tentacle-1..6, .c-head-1..3, .c-ring-1..3, .c-weapon, .c-fin, .c-horns)
 * animated independently by creatures.css & creatureBehaviour.js.
 */
(function (root, factory) {
  let creaturesMod;
  if (typeof module !== 'undefined' && module.exports) {
    creaturesMod = require('./creatures.js');
  } else {
    creaturesMod = root.GemStreak.creatures;
  }
  const api = factory(creaturesMod);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GemStreak = root.GemStreak || {};
  root.GemStreak.creatureArt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (creaturesMod) {
  'use strict';

  function renderInner(id, primary, accent) {
    switch (id) {
      case 'baby-griffin':
        return `
          <g class="c-body">
            <!-- Ground shadow -->
            <ellipse cx="60" cy="100" rx="28" ry="5" fill="#000" opacity="0.45"/>
            <!-- Tail -->
            <path class="c-tail" d="M35 76 C22 74, 18 62, 26 56 C23 62, 27 69, 36 72 Z" fill="${primary}" stroke="${accent}" stroke-width="1.2"/>
            <!-- Back wing -->
            <path class="c-wing-l" d="M48 64 C32 48, 30 34, 42 38 C46 40, 50 50, 53 60 Z" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
            <!-- Paws & legs -->
            <path class="c-legs" d="M42 82 L40 97 L47 97 L48 84 M54 84 L54 97 L61 97 L61 84 M67 82 L68 97 L75 97 L74 82" fill="#2A241A" stroke="${accent}" stroke-width="1"/>
            <!-- Lion cub torso -->
            <ellipse cx="58" cy="74" rx="22" ry="15" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
            <!-- Front feathered chest -->
            <path class="c-chest" d="M64 62 C78 62, 82 74, 72 84 C65 82, 60 72, 64 62 Z" fill="${accent}" fill-opacity="0.25"/>
            <!-- Front wing -->
            <path class="c-wing-r" d="M56 62 C44 40, 48 26, 58 34 C63 39, 64 52, 63 62 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
            <path class="c-wing-r" d="M54 44 L48 36 M57 48 L51 42 M58 53 L53 49" stroke="${accent}" stroke-width="0.9" opacity="0.7"/>
            <!-- Eagle head -->
            <g class="c-head">
              <circle cx="77" cy="54" r="12" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
              <path d="M69 44 L65 34 L74 42 M79 42 L85 33 L84 44" fill="${primary}" stroke="${accent}" stroke-width="1.1"/>
              <path d="M87 52 L97 56 L87 60 Z" fill="${accent}" stroke="#3F2F00" stroke-width="0.8"/>
              <circle cx="80" cy="52" r="2.2" fill="#FFF7CC"/>
              <circle cx="80.6" cy="52" r="1" fill="#1C1400"/>
            </g>
          </g>`;

      case 'phoenix':
        return `
          <g class="c-body c-hover-unit">
            <ellipse class="c-aura" cx="60" cy="60" rx="44" ry="38" fill="${accent}" opacity="0.1"/>
            <!-- Tail plumes -->
            <g class="c-tail">
              <path d="M58 68 C52 84, 40 96, 36 108 C46 98, 56 88, 60 72 Z" fill="${primary}" stroke="${accent}" stroke-width="1.2"/>
              <path d="M62 68 C62 88, 58 100, 60 112 C66 98, 68 84, 65 70 Z" fill="${accent}" opacity="0.85"/>
              <path d="M65 66 C72 82, 82 92, 86 106 C76 96, 68 84, 64 70 Z" fill="${primary}" stroke="${accent}" stroke-width="1.2"/>
            </g>
            <!-- Left sweeping wing -->
            <path class="c-wing-l" d="M54 54 C36 30, 14 22, 6 38 C16 40, 22 46, 14 52 C26 52, 30 58, 22 64 C36 62, 46 60, 56 62 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.3"/>
            <!-- Right sweeping wing -->
            <path class="c-wing-r" d="M66 54 C84 30, 106 22, 114 38 C104 40, 98 46, 106 52 C94 52, 90 58, 98 64 C84 62, 74 60, 64 62 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.3"/>
            <!-- Core fiery body -->
            <path class="c-chest" d="M60 36 C70 44, 71 62, 60 76 C49 62, 50 44, 60 36 Z" fill="${primary}" stroke="${accent}" stroke-width="1.4"/>
            <ellipse cx="60" cy="54" rx="5.5" ry="11" fill="#FDE68A" opacity="0.55"/>
            <!-- Crowned head -->
            <g class="c-head">
              <circle cx="60" cy="31" r="7.5" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
              <path d="M56 24 L51 12 L59 22 L62 10 L64 22 L71 14 L65 25 Z" fill="${accent}"/>
              <path d="M66 30 L74 32 L66 35 Z" fill="#FDE68A"/>
              <circle cx="63" cy="30" r="1.5" fill="#FFF7ED"/>
            </g>
          </g>`;

      case 'spider':
        return `
          <g class="c-body">
            <!-- Delicate silk web frame hint -->
            <path d="M12 18 L60 60 L108 16 M60 60 L14 96 M60 60 L106 94 M28 32 Q60 44 92 30 M26 78 Q60 72 94 78" fill="none" stroke="${accent}" stroke-opacity="0.3" stroke-width="0.9"/>
            <!-- Eight independently articulated legs -->
            <g stroke="${accent}" stroke-linecap="round" stroke-linejoin="round" fill="none">
              <path d="M53 60 L35 46 L22 24" stroke-width="2.1"/>
              <path d="M51 64 L29 56 L12 46" stroke-width="2.0"/>
              <path d="M51 69 L30 78 L15 94" stroke-width="1.9"/>
              <path d="M54 73 L36 90 L26 110" stroke-width="2.0"/>
              <path d="M67 60 L85 46 L98 24" stroke-width="2.1"/>
              <path d="M69 64 L91 56 L108 46" stroke-width="2.0"/>
              <path d="M69 69 L90 78 L105 94" stroke-width="1.9"/>
              <path d="M66 73 L84 90 L94 110" stroke-width="2.0"/>
            </g>
            <!-- Sculpted teardrop abdomen -->
            <path d="M60 32 C74 34, 78 52, 68 62 C64 65, 56 65, 52 62 C42 52, 46 34, 60 32 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.3"/>
            <polygon points="60,40 65,48 60,55 55,48" fill="${accent}" fill-opacity="0.28"/>
            <!-- Distinct cephalothorax -->
            <ellipse cx="60" cy="69" rx="10" ry="9" fill="#141821" stroke="${accent}" stroke-width="1.3"/>
            <!-- Fangs & pedipalps -->
            <path d="M55 77 Q52 84 56 87 M65 77 Q68 84 64 87" fill="none" stroke="${accent}" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M57 77 L58 84 M63 77 L62 84" stroke="#E2E8F0" stroke-width="1.3" stroke-linecap="round"/>
            <!-- Reflective eyes cluster -->
            <g class="c-head" fill="#E2E8F0">
              <circle cx="57" cy="74" r="1.4"/><circle cx="63" cy="74" r="1.4"/>
              <circle cx="54" cy="72.5" r="0.9"/><circle cx="66" cy="72.5" r="0.9"/>
            </g>
          </g>`;

      case 'kraken':
        return `
          <g class="c-body">
            <!-- Swirling abyss ring -->
            <ellipse cx="60" cy="96" rx="46" ry="9" fill="${accent}" opacity="0.16"/>
            <!-- 6 independent curving tentacles -->
            <path class="c-tentacle-1" d="M36 66 C18 72, 8 54, 14 38 C16 48, 24 62, 40 62 Z" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
            <path class="c-tentacle-2" d="M44 72 C24 88, 12 88, 8 100 C20 96, 34 86, 48 76 Z" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
            <path class="c-tentacle-3" d="M50 74 C40 94, 28 98, 26 110 C38 102, 48 92, 56 76 Z" fill="#0A3B4C" stroke="${accent}" stroke-width="1.2"/>
            <path class="c-tentacle-4" d="M70 74 C80 94, 92 98, 94 110 C82 102, 72 92, 64 76 Z" fill="#0A3B4C" stroke="${accent}" stroke-width="1.2"/>
            <path class="c-tentacle-5" d="M76 72 C96 88, 108 88, 112 100 C100 96, 86 86, 72 76 Z" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
            <path class="c-tentacle-6" d="M84 66 C102 72, 112 54, 106 38 C104 48, 96 62, 80 62 Z" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
            <!-- Bulbous mantle dome -->
            <path class="c-chest" d="M60 12 C82 16, 88 46, 78 68 C70 76, 50 76, 42 68 C32 46, 38 16, 60 12 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.5"/>
            <path d="M48 28 C54 22, 66 22, 72 28" fill="none" stroke="${accent}" stroke-opacity="0.5" stroke-width="1.2"/>
            <!-- Bioluminescent eyes -->
            <g class="c-head">
              <ellipse cx="50" cy="54" rx="4.2" ry="2.6" fill="#67E8F9"/>
              <ellipse cx="70" cy="54" rx="4.2" ry="2.6" fill="#67E8F9"/>
              <circle cx="50" cy="54" r="1.2" fill="#083344"/>
              <circle cx="70" cy="54" r="1.2" fill="#083344"/>
            </g>
          </g>`;

      case 'king-kong':
        return `
          <g class="c-body">
            <ellipse class="c-shadow" cx="60" cy="106" rx="36" ry="6" fill="#000" opacity="0.5"/>
            <!-- Heavy grounded legs -->
            <path class="c-legs" d="M40 78 L34 104 L48 104 L53 84 M67 84 L72 104 L86 104 L80 78" fill="#1F1611" stroke="${accent}" stroke-width="1.1"/>
            <!-- Massive left arm -->
            <path class="c-arm-l" d="M36 42 C18 48, 12 72, 16 94 L30 98 L33 78 L42 62 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
            <!-- Massive right arm -->
            <path class="c-arm-r" d="M84 42 C102 48, 108 72, 104 94 L90 98 L87 78 L78 62 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
            <!-- Broad hunched muscular torso -->
            <path class="c-chest" d="M34 40 C42 26, 78 26, 86 40 L80 82 L40 82 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.5"/>
            <!-- Sculpted pectoral ridge -->
            <path d="M44 50 C52 58, 60 56, 60 50 C60 56, 68 58, 76 50" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="1.3"/>
            <path d="M48 64 L72 64 M50 72 L70 72" stroke="${accent}" stroke-opacity="0.25" stroke-width="1.1"/>
            <!-- Apex head & brow -->
            <g class="c-head">
              <path d="M46 28 C46 14, 74 14, 74 28 L72 40 L48 40 Z" fill="#2A1D14" stroke="${accent}" stroke-width="1.4"/>
              <path d="M48 27 L72 27" stroke="${accent}" stroke-width="2" opacity="0.5"/>
              <circle cx="54" cy="29" r="2" fill="#FDE68A"/>
              <circle cx="66" cy="29" r="2" fill="#FDE68A"/>
              <path class="c-jaw" d="M52 35 Q60 40 68 35" fill="none" stroke="#F59E0B" stroke-width="1.4" opacity="0.8"/>
            </g>
          </g>`;

      case 'godzilla':
        return `
          <g class="c-body">
            <ellipse cx="60" cy="107" rx="38" ry="6" fill="${accent}" opacity="0.16"/>
            <!-- Thick sweeping tail -->
            <path class="c-tail" d="M44 82 C22 86, 8 78, 4 64 C16 74, 30 76, 48 70 Z" fill="${primary}" stroke="${accent}" stroke-width="1.2"/>
            <!-- Jagged glowing dorsal plates -->
            <g class="c-dorsal">
              <polygon points="36,70 28,60 40,62" fill="${accent}"/>
              <polygon points="40,60 28,46 44,50" fill="${accent}"/>
              <polygon points="45,48 32,32 50,38" fill="#7DD3FC"/>
              <polygon points="51,36 42,20 57,28" fill="#BAE6FD"/>
            </g>
            <!-- Pillar kaiju legs -->
            <path class="c-legs" d="M46 82 L40 105 L56 105 L58 84 M66 84 L68 105 L84 105 L78 82" fill="#0B1F2E" stroke="${accent}" stroke-width="1.1"/>
            <!-- Towering body -->
            <path class="c-chest" d="M48 34 C66 32, 84 48, 82 86 L42 86 C40 62, 42 46, 48 34 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.5"/>
            <!-- Glowing atomic core chest veins -->
            <path class="c-atomic-core" d="M58 46 L68 58 L62 72" fill="none" stroke="${accent}" stroke-width="1.6" opacity="0.5"/>
            <!-- Reptilian arm -->
            <path d="M74 52 L88 58 L84 66 L72 60 Z" fill="#0C354F" stroke="${accent}" stroke-width="1.1"/>
            <!-- Fierce kaiju head -->
            <g class="c-head">
              <path d="M52 24 C56 14, 72 14, 86 22 L82 32 L54 34 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
              <path class="c-jaw" d="M62 32 L85 28 L80 37 L58 36 Z" fill="#082436" stroke="${accent}" stroke-width="1"/>
              <circle cx="67" cy="23" r="2.2" fill="#BAE6FD"/>
            </g>
          </g>`;

      case 'war-titan':
        return `
          <g class="c-body">
            <ellipse cx="60" cy="107" rx="34" ry="5.5" fill="${accent}" opacity="0.18"/>
            <!-- Colossal greatsword weapon -->
            <g class="c-weapon">
              <rect x="92" y="14" width="5" height="72" rx="1" fill="#3F151E" stroke="${accent}" stroke-width="1.2"/>
              <polygon points="94.5,4 101,18 88,18" fill="${accent}"/>
              <rect x="86" y="72" width="17" height="4" rx="1" fill="${accent}"/>
            </g>
            <!-- Armored legs -->
            <path class="c-legs" d="M44 76 L38 105 L54 105 L56 78 M64 78 L66 105 L82 105 L76 76" fill="#211216" stroke="${accent}" stroke-width="1.2"/>
            <!-- Layered armor torso -->
            <g class="c-armor">
              <path d="M36 40 L60 28 L84 40 L76 78 L44 78 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.5"/>
              <!-- Pauldrons -->
              <polygon points="22,42 40,28 44,50 26,56" fill="${primary}" stroke="${accent}" stroke-width="1.4"/>
              <polygon points="98,42 80,28 76,50 94,56" fill="${primary}" stroke="${accent}" stroke-width="1.4"/>
              <polygon points="50,48 60,40 70,48 60,64" fill="#2D0A14" stroke="${accent}" stroke-width="1.2"/>
              <circle cx="60" cy="51" r="3" fill="${accent}"/>
            </g>
            <!-- Helm & blazing visor -->
            <g class="c-head">
              <polygon points="50,14 70,14 74,30 60,36 46,30" fill="#1C1013" stroke="${accent}" stroke-width="1.4"/>
              <path d="M51 24 L69 24" stroke="#FF4D6D" stroke-width="2.6" stroke-linecap="round"/>
              <polygon points="58,6 62,6 64,14 56,14" fill="${accent}"/>
            </g>
          </g>`;

      case 'leviathan':
        return `
          <g class="c-body c-hover-unit">
            <ellipse cx="60" cy="100" rx="44" ry="7" fill="${accent}" opacity="0.2"/>
            <!-- Flowing undulating sea-serpent body -->
            <g class="c-body-wave">
              <path d="M12 84 C20 50, 48 92, 62 56 C74 26, 94 26, 102 42 C90 40, 82 54, 70 76 C54 104, 24 72, 16 96 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.5"/>
              <!-- Sweeping dorsal aquatic fins -->
              <path class="c-fin" d="M24 68 L18 52 L32 62 M44 76 L46 60 L54 72 M66 48 L72 28 L78 44" fill="${accent}" opacity="0.78"/>
              <!-- Tail fluke -->
              <path class="c-tail" d="M14 88 L4 74 L18 82 L6 98 Z" fill="${accent}"/>
            </g>
            <!-- Horned serpent head -->
            <g class="c-head">
              <path d="M84 30 C92 20, 106 24, 112 36 L98 44 L86 40 Z" fill="${primary}" stroke="${accent}" stroke-width="1.4"/>
              <path d="M90 24 L82 10 L96 20 M98 22 L106 10 L102 24" fill="${accent}"/>
              <circle cx="99" cy="31" r="2" fill="#BAE6FD"/>
            </g>
          </g>`;

      case 'behemoth':
        return `
          <g class="c-body">
            <ellipse class="c-shadow" cx="60" cy="104" rx="42" ry="7" fill="#000" opacity="0.5"/>
            <!-- Massive pillar legs -->
            <path class="c-legs" d="M26 74 L24 102 L40 102 L42 78 M46 80 L46 102 L60 102 L60 80 M70 78 L72 102 L86 102 L84 74" fill="#2A1F0B" stroke="${accent}" stroke-width="1.2"/>
            <!-- Mountain-like armored hump torso -->
            <path class="c-chest" d="M18 76 C16 44, 46 22, 76 34 C94 42, 98 64, 92 80 L24 80 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.6"/>
            <!-- Stone back plates -->
            <polygon points="34,42 46,24 58,38" fill="${primary}" stroke="${accent}" stroke-width="1.2"/>
            <polygon points="54,36 68,20 78,38" fill="${primary}" stroke="${accent}" stroke-width="1.2"/>
            <!-- Low-slung horned head -->
            <g class="c-head">
              <path d="M80 54 C94 48, 108 58, 104 76 L80 78 Z" fill="#3B290C" stroke="${accent}" stroke-width="1.4"/>
              <path class="c-horns" d="M88 52 C102 42, 114 34, 112 22 C106 34, 96 42, 82 48 Z" fill="${accent}"/>
              <circle cx="94" cy="61" r="2.2" fill="#FEF08A"/>
            </g>
          </g>`;

      case 'cosmic-dragon':
        return `
          <g class="c-body c-hover-unit">
            <ellipse class="c-aura" cx="60" cy="58" rx="46" ry="34" fill="${accent}" opacity="0.12"/>
            <!-- Sinuous starlit tail -->
            <path class="c-tail" d="M58 68 C40 84, 24 94, 10 92 C28 102, 48 94, 64 74 Z" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
            <!-- Sweeping astral wings -->
            <path class="c-wing-l" d="M52 50 C34 22, 10 18, 6 38 C20 38, 28 46, 18 58 C34 54, 46 56, 54 62 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
            <path class="c-wing-r" d="M68 50 C86 22, 110 18, 114 38 C100 38, 92 46, 102 58 C86 54, 74 56, 66 62 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.4"/>
            <!-- Constellation nodes on wings -->
            <g fill="#E0E7FF">
              <circle cx="26" cy="36" r="1.4"/><circle cx="38" cy="44" r="1.1"/>
              <circle cx="94" cy="36" r="1.4"/><circle cx="82" cy="44" r="1.1"/>
            </g>
            <!-- Armored wyrm torso -->
            <path class="c-chest" d="M60 28 C72 40, 72 64, 60 80 C48 64, 48 40, 60 28 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.5"/>
            <circle cx="60" cy="52" r="3.8" fill="#C7D2FE"/>
            <!-- Horned astral head -->
            <g class="c-head">
              <polygon points="52,24 60,12 68,24 60,34" fill="${primary}" stroke="${accent}" stroke-width="1.3"/>
              <path d="M54 18 L44 6 L56 14 M66 18 L76 6 L64 14" fill="${accent}"/>
              <circle cx="57" cy="24" r="1.6" fill="#FFFFFF"/>
              <circle cx="63" cy="24" r="1.6" fill="#FFFFFF"/>
            </g>
          </g>`;

      case 'world-eater':
        return `
          <g class="c-body c-hover-unit">
            <!-- Event horizon distortion ring -->
            <ellipse class="c-ring-1" cx="60" cy="58" rx="48" ry="18" fill="none" stroke="${accent}" stroke-width="1.8" stroke-dasharray="14 6" opacity="0.65"/>
            <!-- Massive tattered void wings -->
            <path class="c-wing-l" d="M50 48 C26 14, 4 12, 4 46 C14 48, 12 64, 24 70 C36 62, 44 60, 52 64 Z" fill="#160921" stroke="${accent}" stroke-width="1.5"/>
            <path class="c-wing-r" d="M70 48 C94 14, 116 12, 116 46 C106 48, 108 64, 96 70 C84 62, 76 60, 68 64 Z" fill="#160921" stroke="${accent}" stroke-width="1.5"/>
            <!-- Monolithic shadow body -->
            <path class="c-chest" d="M60 18 L82 44 L74 96 L60 108 L46 96 L38 44 Z" fill="url(#g_${id})" stroke="${accent}" stroke-width="1.6"/>
            <!-- Singularity core -->
            <circle cx="60" cy="56" r="11" fill="#09030F" stroke="${accent}" stroke-width="2"/>
            <circle cx="60" cy="56" r="4.5" fill="${accent}" opacity="0.8"/>
            <!-- Crowned dread head -->
            <g class="c-head">
              <polygon points="48,28 54,10 60,20 66,10 72,28 60,38" fill="#1D0B2B" stroke="${accent}" stroke-width="1.4"/>
              <path d="M53 28 L67 28" stroke="#E9D5FF" stroke-width="2.2" stroke-linecap="round"/>
            </g>
          </g>`;

      case 'the-eternal-god':
        return `
          <g class="c-body c-hover-unit">
            <!-- Three counter-rotating divine mandala rings -->
            <g class="c-ring-1">
              <circle cx="60" cy="56" r="50" fill="none" stroke="#FDE68A" stroke-width="1.3" stroke-dasharray="10 6" opacity="0.68"/>
            </g>
            <g class="c-ring-2">
              <ellipse cx="60" cy="56" rx="44" ry="20" fill="none" stroke="#C084FC" stroke-width="1.4" opacity="0.72"/>
            </g>
            <g class="c-ring-3">
              <polygon points="60,8 102,56 60,104 18,56" fill="none" stroke="#FDE68A" stroke-width="1" opacity="0.4"/>
            </g>
            <!-- Radiant seraphic wings -->
            <path class="c-wing-l" d="M52 50 C34 26, 14 26, 10 48 C22 48, 30 56, 20 68 C34 64, 44 62, 54 64 Z" fill="url(#g_${id})" stroke="#FDE68A" stroke-width="1.3"/>
            <path class="c-wing-r" d="M68 50 C86 26, 106 26, 110 48 C98 48, 90 56, 100 68 C86 64, 76 62, 66 64 Z" fill="url(#g_${id})" stroke="#FDE68A" stroke-width="1.3"/>
            <!-- Majestic ascending silhouette -->
            <path class="c-chest" d="M60 26 L74 48 L68 92 L60 102 L52 92 L46 48 Z" fill="url(#g_${id})" stroke="#FDE68A" stroke-width="1.5"/>
            <polygon points="60,44 67,56 60,68 53,56" fill="#FEF9C3" opacity="0.9"/>
            <!-- Luminous halo & serene head -->
            <g class="c-head">
              <circle cx="60" cy="24" r="11" fill="none" stroke="#FDE68A" stroke-width="1.5" opacity="0.85"/>
              <circle cx="60" cy="24" r="6.5" fill="#FFFBEB" stroke="#C084FC" stroke-width="1.2"/>
            </g>
          </g>`;

      default:
        return `<circle cx="60" cy="60" r="24" fill="${primary}" stroke="${accent}" stroke-width="2"/>`;
    }
  }

  /**
   * Render a complete self-contained SVG markup string for a creature.
   *
   * @param {string} creatureId
   * @param {Object} [options]
   * @param {boolean} [options.locked=false] - Renders dark mythical silhouette when true.
   * @param {string} [options.className='']
   * @param {number} [options.size=120]
   */
  function renderCreatureSvg(creatureId, options = {}) {
    const creature = creaturesMod.getCreatureById(creatureId);
    const locked = Boolean(options.locked);
    const primary = locked ? '#0F1218' : creature.energyPrimary;
    const accent = locked ? '#2B3242' : creature.energyAccent;
    const gradTop = locked ? '#1A202B' : accent;
    const gradBot = locked ? '#080A0F' : primary;
    const cls = `gs-creature-svg gs-svg-${creature.id}${locked ? ' is-locked-silhouette' : ''}${options.className ? ` ${options.className}` : ''}`;

    const includeLabel = options.includeLabel !== false;
    const a11yAttrs = includeLabel
      ? `role="img" aria-label="${locked ? `Locked creature: ${creature.displayName}` : creature.displayName}"`
      : `aria-hidden="true"`;

    return `<svg class="${cls}" viewBox="0 0 120 120" width="${options.size || 120}" height="${options.size || 120}" ${a11yAttrs} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g_${creature.id}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${gradTop}" stop-opacity="${locked ? '0.9' : '0.82'}"/>
          <stop offset="100%" stop-color="${gradBot}" stop-opacity="1"/>
        </linearGradient>
      </defs>
      ${renderInner(creature.id, primary, accent)}
    </svg>`;
  }

  return Object.freeze({
    renderCreatureSvg,
  });
});
