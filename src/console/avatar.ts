// Volt dessiné en SVG : tête de robot avec une ampoule. La bouche s'anime quand il parle (classe « parle »).
export const AVATAR_VOLT = `
<svg class="volt" viewBox="0 0 200 220" role="img" aria-label="Volt, le présentateur robot">
  <g class="ampoule">
    <path d="M100 8c-17 0-30 13-30 29 0 11 6 18 11 24 3 4 5 7 5 11h28c0-4 2-7 5-11 5-6 11-13 11-24 0-16-13-29-30-29z" />
    <rect x="86" y="74" width="28" height="6" rx="2" class="culot" />
    <rect x="89" y="82" width="22" height="6" rx="2" class="culot" />
    <path d="M92 50l8-12 8 12-8 0 6 12" class="filament" />
  </g>
  <rect x="32" y="92" width="136" height="104" rx="26" class="tete" />
  <rect x="20" y="126" width="14" height="36" rx="6" class="oreille" />
  <rect x="166" y="126" width="14" height="36" rx="6" class="oreille" />
  <g class="yeux">
    <circle cx="74" cy="134" r="13" class="oeil" />
    <circle cx="126" cy="134" r="13" class="oeil" />
    <circle cx="76" cy="132" r="5" class="pupille" />
    <circle cx="128" cy="132" r="5" class="pupille" />
  </g>
  <rect x="68" y="164" width="64" height="16" rx="8" class="bouche" />
  <g class="grille">
    <line x1="82" y1="164" x2="82" y2="180" /><line x1="94" y1="164" x2="94" y2="180" />
    <line x1="106" y1="164" x2="106" y2="180" /><line x1="118" y1="164" x2="118" y2="180" />
  </g>
</svg>`;
