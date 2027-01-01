import { PlayerSkinItem, ShopThemeItem, getPlayerSkin } from '../data/cosmeticsCatalog';

export const SNOWFLAKE_SVG = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#e0f2fe" stroke-width="1.35" aria-hidden="true"><path d="M8 1v14M1.9 4.5l12.2 7M14.1 4.5l-12.2 7M8 3.2L6.4 1.8M8 3.2l1.6-1.4M8 12.8l-1.6 1.4M8 12.8l1.6 1.4M3.5 5.4L1.5 6M12.5 10.6l2-.6M12.5 5.4l2 .6M3.5 10.6l-2-.6"/></svg>`;

export const LIGHTBULB_SVG = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1v1.6M2.8 3.2l1.1 1.1M13.2 3.2l-1.1 1.1M1.5 7.5h1.5M13 7.5h1.5" stroke="#fde68a" stroke-width="1.2"/><path d="M8 3.8a3.6 3.6 0 0 0-2.1 6.5c.4.3.6.7.6 1.2V12h3v-.5c0-.5.2-.9.6-1.2A3.6 3.6 0 0 0 8 3.8z" fill="#fbbf24" stroke="#92400e" stroke-width="0.9"/><rect x="6.4" y="12.2" width="3.2" height="1.3" fill="#cbd5e1"/><rect x="6.9" y="13.7" width="2.2" height="1.1" fill="#94a3b8"/></svg>`;

export const VIZIER_CROWN_SVG = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 13V4.5l3.2 3L8 2l2.8 5.5L14 4.5V13H2z" fill="#e2e8f0" stroke="#475569" stroke-width="0.9"/><rect x="6.8" y="8.8" width="2.4" height="2.4" fill="#38bdf8"/><rect x="3.5" y="9.3" width="1.7" height="1.7" fill="#93c5fd"/><rect x="10.8" y="9.3" width="1.7" height="1.7" fill="#93c5fd"/></svg>`;

export const NVIDIA_LOGO_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9.05 9.15V7.55c.14-.01.28-.02.43-.02 3.98-.12 6.59 3.41 6.59 3.41s-2.82 3.91-5.84 3.91c-.44 0-.83-.07-1.18-.2v-4.26c1.56.19 1.87.87 2.81 2.43l2.08-1.75s-1.52-1.99-4.08-1.99c-.28 0-.55.02-.81.07zm0-5.15v2.4c.14-.01.28-.02.43-.03 5.53-.19 9.14 4.53 9.14 4.53s-4.14 5.04-8.46 5.04c-.39 0-.76-.04-1.11-.1v1.48c.3.04.61.06.93.06 4.02 0 6.92-2.05 9.74-4.48.47.37 2.38 1.29 2.77 1.69-2.68 2.25-8.92 4.06-12.46 4.06-.34 0-.67-.02-.95-.05v2.07H23V4H9.05zm0 10.65v1.29C5.3 15.27 4.26 11.4 4.26 11.4s1.8-1.99 4.79-2.25v1.24c-1.56-.19-2.79 1.29-2.79 1.29s.69 2.47 2.79 2.97zM2.69 11.24s2.22-3.27 6.36-3.69V6.4C4.48 6.77 1 10.89 1 10.89s2.12 6.13 8.05 6.69v-1.22c-4.38-.55-6.36-5.12-6.36-5.12z" fill="#76b900"/></svg>`;

export function getSkinAccentColor(skin: PlayerSkinItem): string {
  if (skin.badgeKind === 'FOUNDER') return '#ffbe2e';
  if (skin.badgeKind === 'VIZIER') return '#93c5fd';
  if (skin.badgeKind === 'NVIDIA_5090') return '#76b900';
  if (skin.badgeKind === 'GITHUB') return '#f0f6fc';
  if (skin.badgeKind === 'OG') return '#4fd1c5';
  if (skin.badgeKind === 'OG_ROSE') return '#f472b6';
  if (skin.badgeKind === 'WINTER') return '#7dd3fc';
  if (skin.badgeKind === 'IDEA') return '#fbbf24';
  switch (skin.styleVariant) {
    case 'FORGE': return '#e8521c';
    case 'OASIS': return '#0e7470';
    case 'MARBLE': return '#e5a91a';
    case 'APEX': return '#d91e2a';
    case 'SOVEREIGN': return '#ffd04d';
    case 'PLATINUM': return '#7de2ff';
    case 'RUBY': return '#e5913e';
    case 'EMERALD': return '#10b981';
    case 'CYBER': return '#12b8c4';
    case 'GOLD': return '#facc15';
    case 'ARCTIC': return '#cbd5e1';
    case 'COBALT': return '#3b82f6';
    case 'CRIMSON': return '#ef4444';
    case 'SLATE': return '#60a5fa';
    default: return '#475569';
  }
}

export function getThemeAccentColor(theme: ShopThemeItem): string {
  if (theme.badgeKind === 'FOUNDER') return '#ffbe2e';
  if (theme.badgeKind === 'VIZIER') return '#93c5fd';
  if (theme.badgeKind === 'NVIDIA_5090') return '#76b900';
  if (theme.badgeKind === 'GITHUB') return '#f0f6fc';
  if (theme.badgeKind === 'OG') return '#4fd1c5';
  if (theme.badgeKind === 'OG_ROSE') return '#f472b6';
  if (theme.badgeKind === 'WINTER') return '#7dd3fc';
  if (theme.badgeKind === 'IDEA') return '#fbbf24';
  return theme.awningColor;
}

export function renderSkinHeadAvatarHtml(skinId?: string, size = 28): string {
  const skin = getPlayerSkin(skinId);
  const p = skin.palette;
  const isFounder = skin.badgeKind === 'FOUNDER';
  const isVizier = skin.badgeKind === 'VIZIER';
  const isNvidia = skin.badgeKind === 'NVIDIA_5090';
  const isGithub = skin.badgeKind === 'GITHUB';
  const isOgRose = skin.badgeKind === 'OG_ROSE';
  const isWinter = skin.badgeKind === 'WINTER';
  const isIdea = skin.badgeKind === 'IDEA';
  const v = skin.styleVariant;

  const borderColor = getSkinAccentColor(skin);

  const bg = isFounder
    ? '#260b10'
    : isVizier
      ? '#121d33'
      : isNvidia
        ? '#0a140b'
        : isGithub
        ? '#0d1117'
        : isOgRose
          ? '#2d1423'
          : isWinter
            ? '#132436'
            : isIdea
              ? '#161f2e'
              : v === 'FORGE'
                ? '#261410'
                : v === 'OASIS'
                  ? '#2e2418'
                  : v === 'MARBLE'
                    ? '#1d222b'
                    : v === 'APEX'
                      ? '#111419'
                      : v === 'EMERALD'
                        ? '#0d261c'
                        : v === 'RUBY'
                          ? '#2b0f15'
                          : v === 'SOVEREIGN'
                            ? '#24151c'
                            : v === 'PLATINUM'
                              ? '#0d1b2e'
                              : '#141b24';

  let headgear = `<rect x="4" y="4.5" width="16" height="4.8" fill="${p.hair}"/>`;
  let visorOverlay = '';
  let collarExtra = '';
  let frameOverlay = '';
  let hideEyes = false;

  if (isFounder) {
    headgear = `
      <rect x="6" y="3.2" width="12" height="3.2" fill="#8b1525"/>
      <path d="M4.5 6.4L4 1.8l3.5 2.4L9.2 1.2l1.6 2.8L12 0.6l1.2 3.4 1.6-2.8 1.7 3L20 1.8l-.5 4.6H4.5z" fill="#ffbe2e" stroke="#92400e" stroke-width="0.6"/>
      <rect x="7.2" y="4.4" width="1.6" height="1.4" fill="#10b981"/>
      <rect x="11" y="4.2" width="2" height="1.6" fill="#ef4444"/>
      <rect x="15.2" y="4.4" width="1.6" height="1.4" fill="#38bdf8"/>
      <rect x="4.5" y="6.4" width="15" height="3" fill="${p.hair}"/>
    `;
    collarExtra = `
      <rect x="1.5" y="18" width="21" height="6" fill="#8b1525" opacity="0.6"/>
      <rect x="3" y="18" width="4.2" height="2.4" fill="#ffd04d"/>
      <rect x="16.8" y="18" width="4.2" height="2.4" fill="#ffd04d"/>
      <rect x="7.5" y="18" width="9" height="1.6" fill="#fef3c7"/>
    `;
  } else if (isVizier) {
    headgear = `
      <rect x="6.5" y="3.4" width="11" height="3" fill="#1e3a5f"/>
      <path d="M4.8 6.4L4.4 2.2l3.8 2.4L12 1l3.8 3.6 3.8-2.4-.4 4.2H4.8z" fill="#e2e8f0" stroke="#475569" stroke-width="0.6"/>
      <rect x="7.2" y="4.4" width="1.4" height="1.3" fill="#93c5fd"/>
      <rect x="10.9" y="4.1" width="2.2" height="1.7" fill="#38bdf8"/>
      <rect x="15.4" y="4.4" width="1.4" height="1.3" fill="#93c5fd"/>
      <rect x="4.5" y="6.4" width="15" height="3" fill="${p.hair}"/>
    `;
    collarExtra = `
      <rect x="1.5" y="18" width="21" height="6" fill="#1e3a5f" opacity="0.55"/>
      <rect x="3" y="18" width="4.2" height="2.3" fill="#e2e8f0"/>
      <rect x="16.8" y="18" width="4.2" height="2.3" fill="#e2e8f0"/>
      <rect x="7.5" y="18" width="9" height="1.5" fill="#e0f2fe"/>
    `;
  } else if (isWinter) {
    headgear = `
      <rect x="10.2" y="0.6" width="3.6" height="2.4" fill="#f8fafc"/>
      <rect x="4" y="2.8" width="16" height="4.2" fill="#dc2626"/>
      <rect x="3.5" y="6.2" width="17" height="2.8" fill="#f8fafc"/>
    `;
    collarExtra = `<rect x="4" y="18.2" width="16" height="2.4" fill="#7dd3fc"/>`;
  } else if (isIdea) {
    headgear = `
      <line x1="12" y1="0.4" x2="12" y2="1.8" stroke="#fef08a" stroke-width="1"/>
      <line x1="8.2" y1="1.8" x2="9.3" y2="2.7" stroke="#fef08a" stroke-width="0.9"/>
      <line x1="15.8" y1="1.8" x2="14.7" y2="2.7" stroke="#fef08a" stroke-width="0.9"/>
      <rect x="10.1" y="2.2" width="3.8" height="3.2" fill="#fbbf24"/>
      <rect x="10.8" y="2.9" width="2.4" height="1.6" fill="#fef9c3"/>
      <rect x="10.6" y="5.3" width="2.8" height="1.1" fill="#94a3b8"/>
      <rect x="4.5" y="6.2" width="15" height="3" fill="${p.hair}"/>
    `;
    collarExtra = `<rect x="9" y="18.4" width="6" height="2.4" fill="#fbbf24"/>`;
  } else if (v === 'FORGE') {
    headgear = `
      <rect x="4" y="4" width="16" height="4.2" fill="${p.hair}"/>
      <rect x="4" y="7" width="16" height="2" fill="#e8521c"/>
    `;
    visorOverlay = `<rect x="6" y="11" width="12" height="2.2" fill="#ff8a26"/>`;
    hideEyes = true;
  } else if (v === 'OASIS') {
    headgear = `
      <rect x="3" y="4" width="18" height="4.2" fill="#e8d5b7"/>
      <rect x="3.5" y="5.2" width="17" height="1.6" fill="#0e7470"/>
      <rect x="4" y="3.8" width="16" height="1.1" fill="#d4a31e"/>
    `;
    collarExtra = `<rect x="5" y="18.5" width="14" height="2.2" fill="#0e7470"/>`;
  } else if (v === 'MARBLE') {
    visorOverlay = `
      <rect x="5.8" y="10.4" width="5" height="2.6" fill="#111419" stroke="#e5a91a" stroke-width="0.6"/>
      <rect x="13.2" y="10.4" width="5" height="2.6" fill="#111419" stroke="#e5a91a" stroke-width="0.6"/>
      <rect x="10.8" y="11.2" width="2.4" height="0.8" fill="#e5a91a"/>
    `;
    collarExtra = `
      <rect x="3" y="18" width="4" height="2.6" fill="#e5a91a"/>
      <rect x="17" y="18" width="4" height="2.6" fill="#e5a91a"/>
    `;
    hideEyes = true;
  } else if (v === 'APEX') {
    headgear = `
      <rect x="3.5" y="3.5" width="17" height="6" fill="#181d26"/>
      <rect x="10.5" y="3.5" width="3" height="6" fill="#d91e2a"/>
    `;
    visorOverlay = `<rect x="5.2" y="9.8" width="13.6" height="3.6" fill="#0e1116" stroke="#d91e2a" stroke-width="0.7"/>`;
    hideEyes = true;
  } else if (v === 'PLATINUM') {
    visorOverlay = `<rect x="5.6" y="10.6" width="12.8" height="2.2" fill="#7de2ff"/>`;
    collarExtra = `<rect x="3.5" y="18" width="17" height="1.8" fill="#7de2ff"/>`;
    hideEyes = true;
  } else if (v === 'GOLD') {
    visorOverlay = `
      <rect x="5.8" y="10.6" width="5" height="2.4" fill="#0f172a"/>
      <rect x="13.2" y="10.6" width="5" height="2.4" fill="#0f172a"/>
      <rect x="10.8" y="11.2" width="2.4" height="0.8" fill="#facc15"/>
    `;
    hideEyes = true;
  } else if (v === 'RUBY') {
    collarExtra = `
      <rect x="3" y="18" width="4" height="2.4" fill="#e5913e"/>
      <rect x="17" y="18" width="4" height="2.4" fill="#e5913e"/>
    `;
  } else if (v === 'EMERALD' || v === 'SOVEREIGN') {
    collarExtra = `<rect x="3" y="18" width="18" height="1.8" fill="#ffd04d"/>`;
  } else if (v === 'CYBER') {
    collarExtra = `<rect x="4" y="18" width="16" height="1.8" fill="#12b8c4"/>`;
  } else if (v === 'COBALT') {
    collarExtra = `<rect x="4" y="18" width="16" height="1.6" fill="#60a5fa"/>`;
  } else if (v === 'ARCTIC') {
    collarExtra = `<rect x="4" y="18" width="16" height="1.6" fill="#f8fafc"/>`;
  } else if (isNvidia) {
    headgear = `
      <rect x="4" y="4.2" width="16" height="5" rx="1.2" fill="#17191d"/>
      <rect x="5" y="4.8" width="14" height="1.2" fill="#2b313a" opacity="0.65"/>
      <rect x="19.2" y="10.5" width="1.8" height="3.2" rx="0.6" fill="#2d333b"/>
      <rect x="19.7" y="11.4" width="0.9" height="1.2" fill="#76b900"/>
    `;
    collarExtra = `
      <polygon points="4,18 9.5,18 11,23 5,23" fill="#262c34"/>
      <polygon points="20,18 14.5,18 13,23 19,23" fill="#262c34"/>
      <line x1="9.5" y1="18" x2="11.2" y2="23.5" stroke="#76b900" stroke-width="0.9"/>
      <line x1="14.5" y1="18" x2="12.8" y2="23.5" stroke="#76b900" stroke-width="0.9"/>
    `;
    frameOverlay = `<rect x="1.5" y="1.5" width="21" height="21" fill="none" stroke="#76b900" stroke-width="0.9" opacity="0.55"/>`;
  } else if (isGithub) {
    frameOverlay = `<rect x="1.5" y="1.5" width="21" height="21" fill="none" stroke="#f0f6fc" stroke-width="0.9" opacity="0.4"/>`;
  }

  const eyesHtml = hideEyes
    ? ''
    : `<rect x="7.6" y="11.2" width="2.4" height="2.6" fill="#0d1117"/><rect x="14" y="11.2" width="2.4" height="2.6" fill="#0d1117"/>`;

  return `
    <span style="display:inline-flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;background:${bg};border:1.5px solid ${borderColor};border-radius:7px;flex-shrink:0;overflow:hidden;" title="${skin.name}">
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="18" width="18" height="6" fill="${p.jacket}"/>
        <rect x="9.5" y="18" width="5" height="6" fill="${p.shirt}"/>
        ${collarExtra}
        <rect x="5" y="8" width="14" height="10.5" fill="${p.skin}"/>
        ${headgear}
        ${eyesHtml}
        ${visorOverlay}
        ${frameOverlay}
      </svg>
    </span>
  `;
}

export function renderSkinMiniPreviewHtml(
  skin: PlayerSkinItem,
  options?: { size?: number; backView?: boolean }
): string {
  const height = options?.size ?? 68;
  const width = Math.round((height * 64) / 76);
  const back = Boolean(options?.backView);
  const p = skin.palette;
  const isFounder = skin.badgeKind === 'FOUNDER';
  const isVizier = skin.badgeKind === 'VIZIER';
  const isNvidia = skin.badgeKind === 'NVIDIA_5090';
  const isGithub = skin.badgeKind === 'GITHUB';
  const isOg = skin.badgeKind === 'OG';
  const isOgRose = skin.badgeKind === 'OG_ROSE';
  const isWinter = skin.badgeKind === 'WINTER';
  const isIdea = skin.badgeKind === 'IDEA';
  const v = skin.styleVariant;

  let aura = `<ellipse cx="32" cy="70" rx="16" ry="4.2" fill="rgba(0,0,0,0.34)"/>`;
  if (isFounder) {
    aura = `
      <ellipse cx="32" cy="69" rx="23" ry="5.5" fill="rgba(255,190,46,0.22)"/>
      <ellipse cx="32" cy="69" rx="18" ry="4.2" fill="none" stroke="#ffbe2e" stroke-width="1.2" opacity="0.8"/>
    `;
  } else if (isVizier) {
    aura = `
      <ellipse cx="32" cy="69" rx="22" ry="5.2" fill="rgba(147,197,253,0.2)"/>
      <ellipse cx="32" cy="69" rx="17.5" ry="4" fill="none" stroke="#cbd5e1" stroke-width="1.15" opacity="0.78"/>
    `;
  } else if (isNvidia) {
    aura = `
      <ellipse cx="32" cy="69" rx="22" ry="5.2" fill="rgba(118,185,0,0.26)"/>
      <ellipse cx="32" cy="69" rx="17.5" ry="4" fill="none" stroke="#76b900" stroke-width="1.3" opacity="0.9"/>
    `;
  }

  let capeBehind = '';
  let torsoDetail = '';
  let capeFront = '';
  let cuffs = '';
  let headgear = `<rect x="21" y="13" width="22" height="7" rx="1.5" fill="${p.hair}"/>`;
  let faceOverlay = back
    ? `<rect x="21" y="16" width="22" height="14" rx="1.5" fill="${p.hair}"/>`
    : `<rect x="25.5" y="23.5" width="3.2" height="3.6" rx="0.8" fill="#111827"/><rect x="35.3" y="23.5" width="3.2" height="3.6" rx="0.8" fill="#111827"/>`;

  if (isFounder) {
    capeBehind = `
      <path d="M16 32 L48 32 L55 64 L9 64 Z" fill="#8b1525" stroke="#ffbe2e" stroke-width="1.6"/>
      <rect x="11.5" y="59.5" width="41" height="3.5" fill="#f8fafc"/>
    `;
    cuffs = `
      <rect x="12" y="45.5" width="5.5" height="2.6" fill="#ffbe2e"/>
      <rect x="46.5" y="45.5" width="5.5" height="2.6" fill="#ffbe2e"/>
    `;
    if (back) {
      capeFront = `
        <path d="M16 32 L48 32 L55 64 L9 64 Z" fill="#8b1525" stroke="#ffbe2e" stroke-width="1.8"/>
        <rect x="30.5" y="34" width="3" height="24" fill="#ffbe2e"/>
        <polygon points="32,39 39,46 32,53 25,46" fill="#ffbe2e" stroke="#92400e" stroke-width="0.9"/>
        <polygon points="32,42.5 35.5,46 32,49.5 28.5,46" fill="#ef4444"/>
        <rect x="11.5" y="59.5" width="41" height="3.5" fill="#f8fafc"/>
      `;
    } else {
      torsoDetail = `
        <rect x="26.5" y="32" width="11" height="20" fill="#9b1c2c"/>
        <line x1="18.5" y1="33" x2="45.5" y2="50" stroke="#ffbe2e" stroke-width="4.2"/>
        <line x1="18.5" y1="33" x2="45.5" y2="50" stroke="#b91c1c" stroke-width="2.2"/>
        <rect x="17" y="32" width="3" height="21" fill="#ffbe2e"/>
        <rect x="44" y="32" width="3" height="21" fill="#ffbe2e"/>
        <rect x="17" y="49.5" width="30" height="3.2" fill="#ffbe2e"/>
        <rect x="22" y="31" width="20" height="3" rx="1" fill="#fef3c7"/>
        <rect x="28" y="39" width="8" height="8" rx="1" fill="#ffbe2e" stroke="#92400e" stroke-width="0.9"/>
        <rect x="30" y="41" width="4" height="4" fill="#ef4444"/>
        <rect x="13.5" y="30.5" width="9" height="4.5" rx="1" fill="#ffd04d" stroke="#b45309" stroke-width="0.9"/>
        <rect x="41.5" y="30.5" width="9" height="4.5" rx="1" fill="#ffd04d" stroke="#b45309" stroke-width="0.9"/>
      `;
    }
    headgear = `
      <rect x="22" y="8" width="20" height="6.5" fill="#8b1525"/>
      <path d="M19 15 L18 5 L25 9.5 L27.5 3.5 L30.2 8.5 L32 1.8 L33.8 8.5 L36.5 3.5 L39 9.5 L46 5 L45 15 Z" fill="#ffbe2e" stroke="#92400e" stroke-width="1.2"/>
      <rect x="24" y="10.8" width="3" height="2.6" rx="0.6" fill="#10b981"/>
      <rect x="30.2" y="10.4" width="3.6" height="3" rx="0.6" fill="#ef4444"/>
      <rect x="37" y="10.8" width="3" height="2.6" rx="0.6" fill="#38bdf8"/>
      <circle cx="32" cy="1.8" r="1.4" fill="#fef9c3"/>
      <rect x="21" y="14.5" width="22" height="5" fill="${p.hair}"/>
    `;
  } else if (isVizier) {
    capeBehind = `
      <path d="M16.5 32 L47.5 32 L54 63.5 L10 63.5 Z" fill="#152542" stroke="#cbd5e1" stroke-width="1.5"/>
      <rect x="12" y="59.8" width="40" height="2.8" fill="#60a5fa"/>
    `;
    cuffs = `
      <rect x="12" y="45.5" width="5.5" height="2.4" fill="#cbd5e1"/>
      <rect x="46.5" y="45.5" width="5.5" height="2.4" fill="#cbd5e1"/>
    `;
    if (back) {
      capeFront = `
        <path d="M16.5 32 L47.5 32 L54 63.5 L10 63.5 Z" fill="#172947" stroke="#dbeafe" stroke-width="1.7"/>
        <circle cx="32" cy="46" r="6.8" fill="#dbeafe"/>
        <circle cx="34.2" cy="45" r="5.5" fill="#172947"/>
        <rect x="35" y="43" width="2.8" height="2.8" transform="rotate(45 36.4 44.4)" fill="#38bdf8"/>
        <rect x="12" y="59.8" width="40" height="2.8" fill="#93c5fd"/>
      `;
    } else {
      torsoDetail = `
        <rect x="26.5" y="32" width="11" height="20" fill="#1e3a5f"/>
        <line x1="45.5" y1="33" x2="18.5" y2="50" stroke="#e2e8f0" stroke-width="4"/>
        <line x1="45.5" y1="33" x2="18.5" y2="50" stroke="#38bdf8" stroke-width="1.9"/>
        <rect x="17" y="32" width="3" height="21" fill="#cbd5e1"/>
        <rect x="44" y="32" width="3" height="21" fill="#cbd5e1"/>
        <rect x="17" y="49.5" width="30" height="3" fill="#cbd5e1"/>
        <rect x="22" y="31" width="20" height="2.8" rx="1" fill="#e0f2fe"/>
        <g transform="translate(32 42.5)">
          <rect x="-4.4" y="-4.4" width="8.8" height="8.8" fill="#e2e8f0" stroke="#475569" stroke-width="0.6"/>
          <rect x="-4.4" y="-4.4" width="8.8" height="8.8" transform="rotate(45)" fill="#e2e8f0" stroke="#475569" stroke-width="0.6"/>
          <rect x="-2" y="-2" width="4" height="4" fill="#38bdf8"/>
        </g>
        <rect x="14" y="30.5" width="8.6" height="4.2" rx="1" fill="#e2e8f0" stroke="#64748b" stroke-width="0.9"/>
        <rect x="41.4" y="30.5" width="8.6" height="4.2" rx="1" fill="#e2e8f0" stroke="#64748b" stroke-width="0.9"/>
      `;
    }
    headgear = `
      <rect x="23" y="8.5" width="18" height="6" fill="#1e3a5f"/>
      <path d="M20 15 L19 6.5 L26.5 10.5 L32 3 L37.5 10.5 L45 6.5 L44 15 Z" fill="#e2e8f0" stroke="#475569" stroke-width="1.2"/>
      <rect x="24" y="10.8" width="2.8" height="2.3" rx="0.5" fill="#93c5fd"/>
      <rect x="30" y="10.1" width="4" height="3.2" rx="0.6" fill="#38bdf8"/>
      <rect x="37.2" y="10.8" width="2.8" height="2.3" rx="0.5" fill="#93c5fd"/>
      <circle cx="32" cy="2.8" r="1.3" fill="#e0f2fe"/>
      <rect x="21" y="14.5" width="22" height="5" fill="${p.hair}"/>
    `;
  } else if (isNvidia) {
    // Founders Edition realistic matte-charcoal leather/tech jacket with brushed titanium panels
    cuffs = `
      <rect x="12" y="45.2" width="5.5" height="2.6" fill="#3a414c"/>
      <rect x="12" y="47.2" width="5.5" height="0.9" fill="#76b900"/>
      <rect x="46.5" y="45.2" width="5.5" height="2.6" fill="#3a414c"/>
      <rect x="46.5" y="47.2" width="5.5" height="0.9" fill="#76b900"/>
    `;
    headgear = back
      ? `
        <path d="M20.5 19 C20.5 12 24 10.5 32 10.5 C40 10.5 43.5 12 43.5 19 L43.2 29.5 C43.2 30.8 41.8 31.2 39.5 31.2 L24.5 31.2 C22.2 31.2 20.8 30.8 20.8 29.5 Z" fill="#17191d"/>
        <path d="M23 13 C27 11.5 35 11.5 40 13.5" fill="none" stroke="#374151" stroke-width="1.2" stroke-linecap="round"/>
      `
      : `
        <path d="M20.5 18 C20.5 12 24 10.5 32 10.5 C40 10.5 43.5 12 43.5 18 L43 19.8 L21 19.8 Z" fill="#17191d"/>
        <path d="M23 13 C27 11.5 35 11.5 40 13.5" fill="none" stroke="#374151" stroke-width="1.2" stroke-linecap="round"/>
        <rect x="42.5" y="22.5" width="2.2" height="4.2" rx="0.8" fill="#2d333b"/><rect x="43.1" y="23.8" width="1" height="1.6" fill="#76b900"/>
      `;
    if (back) {
      torsoDetail = `
        <rect x="17" y="33.2" width="30" height="19.8" rx="2" fill="#1c2026" stroke="#475569" stroke-width="0.9"/>
        <path d="M18 34.5 L26 43 L18 51.5 M46 34.5 L38 43 L46 51.5" fill="none" stroke="#64748b" stroke-width="1.2" opacity="0.65"/>
        <line x1="17.5" y1="33.6" x2="46.5" y2="33.6" stroke="#76b900" stroke-width="1.1"/>
        <g transform="translate(23.5 37.2) scale(0.72)">
          <path d="M9.05 9.15V7.55c.14-.01.28-.02.43-.02 3.98-.12 6.59 3.41 6.59 3.41s-2.82 3.91-5.84 3.91c-.44 0-.83-.07-1.18-.2v-4.26c1.56.19 1.87.87 2.81 2.43l2.08-1.75s-1.52-1.99-4.08-1.99c-.28 0-.55.02-.81.07zm0-5.15v2.4c.14-.01.28-.02.43-.03 5.53-.19 9.14 4.53 9.14 4.53s-4.14 5.04-8.46 5.04c-.39 0-.76-.04-1.11-.1v1.48c.3.04.61.06.93.06 4.02 0 6.92-2.05 9.74-4.48.47.37 2.38 1.29 2.77 1.69-2.68 2.25-8.92 4.06-12.46 4.06-.34 0-.67-.02-.95-.05v2.07H23V4H9.05zm0 10.65v1.29C5.3 15.27 4.26 11.4 4.26 11.4s1.8-1.99 4.79-2.25v1.24c-1.56-.19-2.79 1.29-2.79 1.29s.69 2.47 2.79 2.97zM2.69 11.24s2.22-3.27 6.36-3.69V6.4C4.48 6.77 1 10.89 1 10.89s2.12 6.13 8.05 6.69v-1.22c-4.38-.55-6.36-5.12-6.36-5.12z" fill="#76b900"/>
        </g>
      `;
    } else {
      torsoDetail = `
        <rect x="17" y="33.2" width="30" height="19.8" rx="2" fill="#1c2026"/>
        <rect x="17" y="33.2" width="6.5" height="4" rx="1" fill="#323842"/>
        <rect x="40.5" y="33.2" width="6.5" height="4" rx="1" fill="#323842"/>
        <polygon points="24,33.2 32,40 40,33.2" fill="#2b313a"/>
        <line x1="24" y1="33.2" x2="32" y2="40.2" stroke="#76b900" stroke-width="1"/>
        <line x1="40" y1="33.2" x2="32" y2="40.2" stroke="#76b900" stroke-width="1"/>
        <line x1="32" y1="40.2" x2="32" y2="52.5" stroke="#64748b" stroke-width="1"/>
        <g transform="translate(19.2 39.2) scale(0.38)">
          <path d="M9.05 9.15V7.55c.14-.01.28-.02.43-.02 3.98-.12 6.59 3.41 6.59 3.41s-2.82 3.91-5.84 3.91c-.44 0-.83-.07-1.18-.2v-4.26c1.56.19 1.87.87 2.81 2.43l2.08-1.75s-1.52-1.99-4.08-1.99c-.28 0-.55.02-.81.07zm0-5.15v2.4c.14-.01.28-.02.43-.03 5.53-.19 9.14 4.53 9.14 4.53s-4.14 5.04-8.46 5.04c-.39 0-.76-.04-1.11-.1v1.48c.3.04.61.06.93.06 4.02 0 6.92-2.05 9.74-4.48.47.37 2.38 1.29 2.77 1.69-2.68 2.25-8.92 4.06-12.46 4.06-.34 0-.67-.02-.95-.05v2.07H23V4H9.05zm0 10.65v1.29C5.3 15.27 4.26 11.4 4.26 11.4s1.8-1.99 4.79-2.25v1.24c-1.56-.19-2.79 1.29-2.79 1.29s.69 2.47 2.79 2.97zM2.69 11.24s2.22-3.27 6.36-3.69V6.4C4.48 6.77 1 10.89 1 10.89s2.12 6.13 8.05 6.69v-1.22c-4.38-.55-6.36-5.12-6.36-5.12z" fill="#76b900"/>
        </g>
        <rect x="33.8" y="41.2" width="11.6" height="5.4" rx="1.2" fill="#262c34" stroke="#64748b" stroke-width="0.6"/>
        <text x="39.6" y="45.4" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="4.3" font-weight="800" fill="#e2e8f0" letter-spacing="0.2">5090</text>
        <rect x="17.5" y="50.5" width="29" height="1.4" fill="#374151"/>
      `;
    }
  } else if (isGithub && !back) {
    torsoDetail = `
      <rect x="17" y="32" width="30" height="2.5" fill="#f0f6fc"/>
      <rect x="24" y="36" width="16" height="14" rx="2" fill="#0d1117" stroke="#f0f6fc" stroke-width="1.1"/>
      <circle cx="32" cy="42.5" r="4.5" fill="#ffffff"/>
      <polygon points="27.8,40.4 28.5,37.2 31,39.2" fill="#ffffff"/>
      <polygon points="36.2,40.4 35.5,37.2 33,39.2" fill="#ffffff"/>
      <rect x="29.5" y="45.8" width="5" height="3.2" fill="#ffffff"/>
    `;
  } else if ((isOg || isOgRose) && !back) {
    const col = isOgRose ? '#f472b6' : '#4fd1c5';
    torsoDetail = `
      <polygon points="32,36 39,43 32,50 25,43" fill="${col}" stroke="#ffd04d" stroke-width="1.4"/>
      ${isOgRose ? `<rect x="21" y="31" width="22" height="3" rx="1" fill="#f9a8d4"/>` : ''}
    `;
  } else if (isWinter) {
    headgear = `
      <rect x="27" y="4.5" width="10" height="4.8" rx="2.4" fill="#f8fafc"/>
      <rect x="19" y="8.5" width="26" height="6.8" rx="2" fill="#dc2626"/>
      <rect x="18" y="13.8" width="28" height="4.2" rx="1.5" fill="#f8fafc"/>
    `;
    torsoDetail = `
      <rect x="16.5" y="31" width="31" height="3.8" fill="#f8fafc"/>
      <rect x="16.5" y="49" width="31" height="3.8" fill="#f8fafc"/>
      <rect x="21" y="31" width="22" height="3.6" rx="1" fill="#7dd3fc"/>
      ${back ? '' : `<rect x="34" y="33" width="4.5" height="10" rx="1" fill="#7dd3fc"/>`}
    `;
  } else if (isIdea) {
    headgear = `
      <line x1="32" y1="0.8" x2="32" y2="3" stroke="#fef08a" stroke-width="1.5"/>
      <line x1="25" y1="3.4" x2="27" y2="5.2" stroke="#fef08a" stroke-width="1.3"/>
      <line x1="39" y1="3.4" x2="37" y2="5.2" stroke="#fef08a" stroke-width="1.3"/>
      <circle cx="32" cy="7.2" r="4.6" fill="#fbbf24" stroke="#92400e" stroke-width="1"/>
      <rect x="29.6" y="11.2" width="4.8" height="2.4" fill="#cbd5e1"/>
      <rect x="21" y="14" width="22" height="5.5" rx="1" fill="${p.hair}"/>
    `;
    if (!back) {
      torsoDetail = `
        <rect x="17" y="32" width="2.4" height="20.5" fill="#fbbf24"/>
        <rect x="44.6" y="32" width="2.4" height="20.5" fill="#fbbf24"/>
        <rect x="24.5" y="35.5" width="15" height="14" rx="2" fill="#0f172a" stroke="#fbbf24" stroke-width="1.1"/>
        <circle cx="32" cy="41.8" r="4.2" fill="#fbbf24"/>
        <rect x="30" y="45.2" width="4" height="2.2" fill="#cbd5e1"/>
      `;
    }
  } else if (v === 'FORGE') {
    if (!back) {
      faceOverlay = `<rect x="21.5" y="21.5" width="21" height="4.2" rx="1" fill="#e8521c"/><rect x="24" y="22.8" width="16" height="2" fill="#ffae42"/>`;
      torsoDetail = `
        <rect x="24" y="36" width="16" height="11" rx="1.5" fill="#e8521c"/>
        <rect x="27.5" y="39" width="9" height="5.5" fill="#ffae42"/>
      `;
    }
    torsoDetail += `<rect x="14" y="30.5" width="7.5" height="4.8" rx="1" fill="#475569"/><rect x="42.5" y="30.5" width="7.5" height="4.8" rx="1" fill="#475569"/>`;
  } else if (v === 'OASIS') {
    headgear = `
      <rect x="18.5" y="10.5" width="27" height="7" rx="2" fill="#e8d5b7"/>
      <rect x="19" y="14.2" width="26" height="2.4" fill="#0e7470"/>
      <rect x="19.5" y="10" width="25" height="1.8" fill="#d4a31e"/>
    `;
    torsoDetail = `
      <rect x="17" y="32" width="30" height="3" fill="#0e7470"/>
      <rect x="17" y="47" width="30" height="3.6" fill="#0e7470"/>
      <rect x="17" y="50.6" width="30" height="2" fill="#d4a31e"/>
    `;
  } else if (v === 'MARBLE') {
    if (!back) {
      faceOverlay = `
        <rect x="23" y="22.2" width="7.6" height="4.6" rx="0.8" fill="#111419" stroke="#e5a91a" stroke-width="1"/>
        <rect x="33.4" y="22.2" width="7.6" height="4.6" rx="0.8" fill="#111419" stroke="#e5a91a" stroke-width="1"/>
        <line x1="30.6" y1="24.2" x2="33.4" y2="24.2" stroke="#e5a91a" stroke-width="1.2"/>
      `;
    }
    torsoDetail = `
      <rect x="14.5" y="30.5" width="8.5" height="4.2" rx="1" fill="#e5a91a"/>
      <rect x="41" y="30.5" width="8.5" height="4.2" rx="1" fill="#e5a91a"/>
      <rect x="17" y="32" width="2.6" height="21" fill="#e5a91a"/>
      <rect x="44.4" y="32" width="2.6" height="21" fill="#e5a91a"/>
      <rect x="17" y="49.5" width="30" height="2.8" fill="#e5a91a"/>
    `;
  } else if (v === 'APEX') {
    headgear = `
      <rect x="18.5" y="10" width="27" height="10" rx="4" fill="#181d26"/>
      <rect x="29" y="10" width="6" height="10" fill="#d91e2a"/>
    `;
    if (!back) {
      faceOverlay = `<rect x="21" y="20.5" width="22" height="5.8" rx="1.6" fill="#0e1116" stroke="#d91e2a" stroke-width="1.2"/>`;
    }
    torsoDetail = `
      <rect x="28.5" y="32" width="7" height="21" fill="#d91e2a"/>
      <rect x="17" y="32" width="30" height="2.8" fill="#e2e8f0"/>
      <rect x="23" y="32.8" width="2.8" height="20" fill="#e2e8f0"/>
      <rect x="38.2" y="32.8" width="2.8" height="20" fill="#e2e8f0"/>
    `;
  } else if (v === 'SOVEREIGN' && !back) {
    torsoDetail = `
      <rect x="26.5" y="32" width="11" height="20" fill="#7a1c28"/>
      <rect x="17" y="32" width="3" height="21" fill="#ffd04d"/>
      <rect x="44" y="32" width="3" height="21" fill="#ffd04d"/>
      <rect x="17" y="49.5" width="30" height="2.8" fill="#ffd04d"/>
    `;
  } else if (v === 'PLATINUM') {
    if (!back) {
      faceOverlay = `<rect x="22" y="22.4" width="20" height="3.2" rx="0.8" fill="#7de2ff"/>`;
      torsoDetail = `<rect x="28" y="38.5" width="8" height="8" rx="1" fill="#0ea5e9"/><rect x="30" y="40.5" width="4" height="4" fill="#e0f2fe"/>`;
    }
    torsoDetail += `<rect x="14.5" y="30.8" width="8" height="3.6" fill="#7de2ff"/><rect x="41.5" y="30.8" width="8" height="3.6" fill="#7de2ff"/>`;
  } else if (v === 'RUBY' && !back) {
    torsoDetail = `
      <rect x="14.5" y="30.8" width="8" height="3.8" fill="#e5913e"/>
      <rect x="41.5" y="30.8" width="8" height="3.8" fill="#e5913e"/>
      <rect x="28" y="38.5" width="8" height="8" rx="1" fill="#e11d48" stroke="#e5913e" stroke-width="0.9"/>
    `;
  } else if (v === 'EMERALD' && !back) {
    torsoDetail = `
      <rect x="17" y="32" width="2.6" height="21" fill="#ffd04d"/>
      <rect x="44.4" y="32" width="2.6" height="21" fill="#ffd04d"/>
      <rect x="28" y="38.5" width="8" height="8" rx="1" fill="#34d399" stroke="#ffd04d" stroke-width="1"/>
    `;
  } else if (v === 'CYBER' && !back) {
    torsoDetail = `<rect x="17" y="32" width="30" height="2.8" fill="#12b8c4"/><rect x="30" y="34" width="4" height="19" fill="#12b8c4"/>`;
  } else if (v === 'GOLD' && !back) {
    faceOverlay = `
      <rect x="23" y="22.5" width="7.4" height="4.2" rx="0.6" fill="#0f172a"/>
      <rect x="33.6" y="22.5" width="7.4" height="4.2" rx="0.6" fill="#0f172a"/>
      <line x1="30.4" y1="24.4" x2="33.6" y2="24.4" stroke="#facc15" stroke-width="1.2"/>
    `;
    torsoDetail = `<rect x="17" y="32" width="2.6" height="21" fill="#facc15"/><rect x="44.4" y="32" width="2.6" height="21" fill="#facc15"/>`;
  } else if (v === 'COBALT' && !back) {
    torsoDetail = `<rect x="17" y="42.5" width="30" height="2.4" fill="#60a5fa"/><rect x="36" y="35.5" width="6.5" height="4" rx="0.8" fill="#e0f2fe"/>`;
  } else if (v === 'CRIMSON' && !back) {
    torsoDetail = `<rect x="17" y="32" width="30" height="2.5" fill="#f87171"/><rect x="30.5" y="34" width="3" height="18.5" fill="#e2e8f0"/>`;
  } else if (v === 'ARCTIC' && !back) {
    torsoDetail = `<rect x="17" y="32" width="30" height="2.5" fill="#f8fafc"/><rect x="17" y="49.5" width="30" height="2.5" fill="#334155"/>`;
  } else if (v === 'SLATE' && !back) {
    torsoDetail = `<rect x="30" y="33.5" width="4" height="15" fill="#1e293b"/><rect x="17" y="49.5" width="30" height="2.2" fill="#94a3b8"/>`;
  }

  return `
    <svg width="${width}" height="${height}" viewBox="0 0 64 76" aria-hidden="true" style="display:block;flex-shrink:0;">
      ${aura}
      ${capeBehind}
      <!-- Legs & Shoes -->
      <rect x="21" y="52.5" width="9.5" height="14.5" rx="1.5" fill="${p.pants}"/>
      <rect x="33.5" y="52.5" width="9.5" height="14.5" rx="1.5" fill="${p.pants}"/>
      <rect x="20" y="65" width="11" height="5" rx="1.8" fill="${p.shoes}"/>
      <rect x="33" y="65" width="11" height="5" rx="1.8" fill="${p.shoes}"/>
      <!-- Arms -->
      <rect x="12" y="33" width="5.5" height="15" rx="2" fill="${p.jacket}"/>
      <rect x="46.5" y="33" width="5.5" height="15" rx="2" fill="${p.jacket}"/>
      ${cuffs}
      <rect x="12.5" y="47.2" width="4.5" height="4.2" rx="1.2" fill="${p.skin}"/>
      <rect x="47" y="47.2" width="4.5" height="4.2" rx="1.2" fill="${p.skin}"/>
      <!-- Torso -->
      <rect x="17" y="32" width="30" height="21" rx="2.5" fill="${p.jacket}"/>
      ${back ? '' : `<rect x="27.5" y="32.5" width="9" height="18" fill="${p.shirt}"/>`}
      ${torsoDetail}
      ${capeFront}
      <!-- Head -->
      <rect x="21" y="15.5" width="22" height="16.5" rx="2.8" fill="${p.skin}" stroke="rgba(0,0,0,0.22)" stroke-width="0.9"/>
      ${headgear}
      ${faceOverlay}
    </svg>
  `;
}

export function renderBranchBuildingPreviewSvg(
  theme: ShopThemeItem,
  options?: { view?: 'EXTERIOR' | 'INTERIOR'; floors?: 1 | 2 | 3; compact?: boolean }
): string {
  const view = options?.view ?? 'EXTERIOR';
  const floors = options?.floors ?? 1;
  const accent = getThemeAccentColor(theme);

  if (view === 'INTERIOR') {
    return `
      <svg viewBox="0 0 220 132" width="100%" height="100%" style="display:block;" aria-label="${theme.name} içəri görünüşü">
        <rect width="220" height="132" fill="#101620"/>
        <!-- Back Wall & Trim -->
        <rect x="14" y="10" width="192" height="18" fill="${theme.wallColor}" stroke="${accent}" stroke-width="1.2"/>
        <rect x="14" y="26" width="192" height="4" fill="${theme.awningColor}"/>
        <!-- Checkerboard Interior Floor -->
        <rect x="14" y="30" width="192" height="88" fill="${theme.floorTone}"/>
        ${Array.from({ length: 4 }).map((_, r) =>
          Array.from({ length: 8 }).map((__, c) =>
            (r + c) % 2 === 0
              ? `<rect x="${14 + c * 24}" y="${30 + r * 22}" width="24" height="22" fill="rgba(255,255,255,0.045)"/>`
              : ''
          ).join('')
        ).join('')}
        <rect x="14" y="10" width="192" height="108" fill="none" stroke="${accent}" stroke-width="1.8"/>
        <!-- Left Test Bench -->
        <rect x="26" y="36" width="40" height="20" rx="2" fill="#2a3545" stroke="#475569" stroke-width="1"/>
        <rect x="30" y="42" width="18" height="10" fill="#166534" stroke="#22c55e" stroke-width="0.8"/>
        <rect x="52" y="39" width="10" height="8" fill="#0f172a" stroke="#4ade80" stroke-width="0.8"/>
        <!-- PC Builder Table -->
        <rect x="78" y="36" width="42" height="20" rx="2" fill="#2b3544" stroke="#475569" stroke-width="1"/>
        <rect x="85" y="40" width="20" height="12" fill="#0f172a" stroke="#d9822b" stroke-width="0.9"/>
        <rect x="109" y="41" width="6" height="10" fill="#1e293b"/>
        <!-- Storage Cabinet -->
        <rect x="166" y="36" width="28" height="34" rx="2" fill="#1e293b" stroke="#64748b" stroke-width="1"/>
        <rect x="170" y="40" width="9" height="6" fill="#2ea043"/>
        <rect x="181" y="40" width="9" height="6" fill="#d9822b"/>
        <rect x="170" y="49" width="9" height="6" fill="#3b82f6"/>
        <rect x="181" y="49" width="9" height="6" fill="#cbd5e1"/>
        <rect x="170" y="58" width="20" height="6" fill="#d9822b"/>
        <!-- Display Shelves (4) -->
        ${[36, 70, 104, 138].map((sx, idx) => `
          <rect x="${sx}" y="78" width="24" height="22" rx="2" fill="#263344" stroke="#64748b" stroke-width="1"/>
          <rect x="${sx + 4}" y="84" width="16" height="10" rx="1" fill="#0f172a" stroke="${idx % 2 === 0 ? theme.awningColor : '#38bdf8'}" stroke-width="0.9"/>
          <circle cx="${sx + 9}" cy="89" r="2.2" fill="${idx % 2 === 0 ? theme.awningColor : '#38bdf8'}"/>
          <circle cx="${sx + 15}" cy="89" r="2.2" fill="${idx % 2 === 0 ? theme.awningColor : '#38bdf8'}"/>
        `).join('')}
        <!-- Cash Counter -->
        <rect x="26" y="64" width="32" height="10" rx="1.5" fill="#7d5939" stroke="#d4a373" stroke-width="0.8"/>
        <rect x="30" y="65.5" width="10" height="6" fill="#14532d" stroke="#4ade80" stroke-width="0.6"/>
        <!-- Front Entrance Door Mat -->
        <rect x="96" y="109" width="28" height="10" fill="#5c4028" stroke="${theme.awningColor}" stroke-width="1.3"/>
      </svg>
    `;
  }

  let roofEmblem = '';
  let roofBase = '#242d3a';
  let roofFrame = accent;
  if (theme.id === 'founder_hq') {
    roofBase = '#090b10';
    roofFrame = '#ffbe2e';
    roofEmblem = `
      <rect x="44" y="28" width="132" height="50" fill="#3b0c14" stroke="#b45309" stroke-width="1.2"/>
      <rect x="22" y="15" width="11" height="11" fill="#ffbe2e"/>
      <rect x="187" y="15" width="11" height="11" fill="#ffbe2e"/>
      <rect x="22" y="80" width="11" height="11" fill="#ffbe2e"/>
      <rect x="187" y="80" width="11" height="11" fill="#ffbe2e"/>
      <path d="M88 64 L86 42 L99 52 L103 38 L108 49 L110 34 L112 49 L117 38 L121 52 L134 42 L132 64 Z" fill="#ffbe2e" stroke="#92400e" stroke-width="1.3"/>
      <rect x="95" y="55" width="5" height="4.5" fill="#10b981"/>
      <rect x="106.5" y="54" width="7" height="5.5" fill="#ef4444"/>
      <rect x="120" y="55" width="5" height="4.5" fill="#38bdf8"/>
    `;
  } else if (theme.id === 'vizier_hq') {
    roofBase = '#0f172a';
    roofFrame = '#cbd5e1';
    roofEmblem = `
      <rect x="44" y="28" width="132" height="50" fill="#162844" stroke="#60a5fa" stroke-width="1.2"/>
      <rect x="22" y="15" width="10" height="10" fill="#cbd5e1"/><rect x="25" y="18" width="4" height="4" fill="#38bdf8"/>
      <rect x="188" y="15" width="10" height="10" fill="#cbd5e1"/><rect x="191" y="18" width="4" height="4" fill="#38bdf8"/>
      <rect x="22" y="81" width="10" height="10" fill="#cbd5e1"/><rect x="25" y="84" width="4" height="4" fill="#38bdf8"/>
      <rect x="188" y="81" width="10" height="10" fill="#cbd5e1"/><rect x="191" y="84" width="4" height="4" fill="#38bdf8"/>
      <g transform="translate(110 53)">
        <rect x="-17" y="-17" width="34" height="34" fill="rgba(203,213,225,0.16)"/>
        <rect x="-17" y="-17" width="34" height="34" transform="rotate(45)" fill="rgba(203,213,225,0.16)"/>
      </g>
      <path d="M92 62 L90 43 L101 52 L110 36 L119 52 L130 43 L128 62 Z" fill="#e2e8f0" stroke="#475569" stroke-width="1.2"/>
      <rect x="106.5" y="53" width="7" height="5.5" fill="#38bdf8"/>
      <rect x="97.5" y="54" width="4.5" height="4" fill="#93c5fd"/>
      <rect x="118" y="54" width="4.5" height="4" fill="#93c5fd"/>
    `;
  } else if (theme.id === 'nvidia_5090_hq') {
    // Realistic RTX 5090 Founders Edition industrial titanium & dual-fan architectural roof
    roofBase = '#1c2026';
    roofFrame = '#64748b';
    roofEmblem = `
      <rect x="22" y="15" width="176" height="76" rx="10" fill="#181c22" stroke="#94a3b8" stroke-width="1.8"/>
      <rect x="25" y="18" width="170" height="70" rx="8" fill="#14181e" stroke="#334155" stroke-width="1"/>
      <line x1="34" y1="20" x2="186" y2="20" stroke="#76b900" stroke-width="1.6" opacity="0.85"/>
      <line x1="34" y1="86" x2="186" y2="86" stroke="#76b900" stroke-width="1.6" opacity="0.85"/>
      <circle cx="52" cy="53" r="22" fill="#0f1217" stroke="#64748b" stroke-width="1.6"/>
      <circle cx="52" cy="53" r="17" fill="none" stroke="#334155" stroke-width="1" stroke-dasharray="4 3"/>
      <circle cx="52" cy="53" r="6" fill="#272d36" stroke="#94a3b8" stroke-width="1"/>
      <circle cx="168" cy="53" r="22" fill="#0f1217" stroke="#64748b" stroke-width="1.6"/>
      <circle cx="168" cy="53" r="17" fill="none" stroke="#334155" stroke-width="1" stroke-dasharray="4 3"/>
      <circle cx="168" cy="53" r="6" fill="#272d36" stroke="#94a3b8" stroke-width="1"/>
      <polygon points="78,24 142,24 134,82 86,82" fill="#21262e" stroke="#64748b" stroke-width="1.2"/>
      <g transform="translate(95 27) scale(1.25)">
        <path d="M9.05 9.15V7.55c.14-.01.28-.02.43-.02 3.98-.12 6.59 3.41 6.59 3.41s-2.82 3.91-5.84 3.91c-.44 0-.83-.07-1.18-.2v-4.26c1.56.19 1.87.87 2.81 2.43l2.08-1.75s-1.52-1.99-4.08-1.99c-.28 0-.55.02-.81.07zm0-5.15v2.4c.14-.01.28-.02.43-.03 5.53-.19 9.14 4.53 9.14 4.53s-4.14 5.04-8.46 5.04c-.39 0-.76-.04-1.11-.1v1.48c.3.04.61.06.93.06 4.02 0 6.92-2.05 9.74-4.48.47.37 2.38 1.29 2.77 1.69-2.68 2.25-8.92 4.06-12.46 4.06-.34 0-.67-.02-.95-.05v2.07H23V4H9.05zm0 10.65v1.29C5.3 15.27 4.26 11.4 4.26 11.4s1.8-1.99 4.79-2.25v1.24c-1.56-.19-2.79 1.29-2.79 1.29s.69 2.47 2.79 2.97zM2.69 11.24s2.22-3.27 6.36-3.69V6.4C4.48 6.77 1 10.89 1 10.89s2.12 6.13 8.05 6.69v-1.22c-4.38-.55-6.36-5.12-6.36-5.12z" fill="#76b900"/>
      </g>
      <text x="110" y="72" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13.5" font-weight="900" fill="#f1f5f9" letter-spacing="1">RTX 5090</text>
    `;
  } else if (theme.id === 'volcanic_forge') {
    roofBase = '#140c0a';
    roofEmblem = `
      <rect x="74" y="34" width="72" height="38" fill="#1f110d" stroke="#e8521c" stroke-width="1.8"/>
      <rect x="82" y="49" width="56" height="8" fill="#ff6a26"/>
      <rect x="105" y="38" width="10" height="30" fill="#ff6a26"/>
      <rect x="96" y="49" width="28" height="8" fill="#ffcb6b"/>
    `;
  } else if (theme.id === 'dune_oasis') {
    roofBase = '#d4b082';
    roofEmblem = `
      <rect x="70" y="33" width="80" height="40" fill="#0e7470" stroke="#e8d5b7" stroke-width="2"/>
      <rect x="96" y="50" width="28" height="6" fill="#5eead4"/>
    `;
  } else if (theme.id === 'solar_marble') {
    roofBase = '#f1f5f9';
    roofEmblem = `
      <rect x="26" y="18" width="168" height="70" fill="none" stroke="#e5a91a" stroke-width="2"/>
      <rect x="26" y="18" width="12" height="12" fill="#e5a91a"/>
      <rect x="182" y="18" width="12" height="12" fill="#e5a91a"/>
      <rect x="26" y="76" width="12" height="12" fill="#e5a91a"/>
      <rect x="182" y="76" width="12" height="12" fill="#e5a91a"/>
      <polygon points="110,33 128,53 110,73 92,53" fill="#e5a91a"/>
      <rect x="105" y="48" width="10" height="10" fill="#f8fafc"/>
    `;
  } else if (theme.id === 'carbon_apex') {
    roofBase = '#0c0f14';
    roofEmblem = `
      <rect x="94" y="16" width="16" height="74" fill="#d91e2a"/>
      <rect x="115" y="16" width="8" height="74" fill="#e2e8f0"/>
    `;
  } else if (theme.id === 'winter_frost_hq') {
    roofEmblem = `
      <rect x="18" y="12" width="184" height="12" fill="#f1f5f9"/>
      <rect x="18" y="24" width="32" height="7" fill="#e0f2fe"/>
      <rect x="166" y="24" width="36" height="7" fill="#e0f2fe"/>
      <g transform="translate(110 53)" stroke="#7dd3fc" stroke-width="2.4">
        <line x1="-18" y1="0" x2="18" y2="0"/>
        <line x1="-9" y1="-15.6" x2="9" y2="15.6"/>
        <line x1="-9" y1="15.6" x2="9" y2="-15.6"/>
        <rect x="-4" y="-4" width="8" height="8" fill="#f8fafc" stroke="none"/>
      </g>
    `;
  } else if (theme.id === 'idea_studio_hq') {
    roofBase = '#0f172a';
    roofEmblem = `
      <rect x="82" y="30" width="56" height="46" fill="#0f172a" stroke="#fbbf24" stroke-width="1.8"/>
      <circle cx="110" cy="49" r="10" fill="#fbbf24"/>
      <rect x="106" y="45" width="8" height="8" fill="#fef9c3"/>
      <rect x="104" y="59" width="12" height="5" fill="#cbd5e1"/>
      <line x1="110" y1="32" x2="110" y2="37" stroke="#fef08a" stroke-width="1.6"/>
      <line x1="94" y1="39" x2="98" y2="42" stroke="#fef08a" stroke-width="1.4"/>
      <line x1="126" y1="39" x2="122" y2="42" stroke="#fef08a" stroke-width="1.4"/>
    `;
  } else if (theme.id === 'github_hq') {
    roofBase = '#0d1117';
    roofEmblem = `
      <circle cx="110" cy="53" r="22" fill="#0d1117" stroke="#f0f6fc" stroke-width="1.8"/>
      <circle cx="110" cy="51" r="11" fill="#ffffff"/>
      <polygon points="99.5,47 101,38 107,42.5" fill="#ffffff"/>
      <polygon points="120.5,47 119,38 113,42.5" fill="#ffffff"/>
      <rect x="104" y="60" width="12" height="9" fill="#ffffff"/>
    `;
  } else if (theme.id === 'og_pioneer_hq' || theme.id === 'og_rose_hq') {
    const isRose = theme.id === 'og_rose_hq';
    roofBase = isRose ? '#28101e' : '#0e1f26';
    roofEmblem = `
      <polygon points="110,32 134,53 110,74 86,53" fill="${roofBase}" stroke="${isRose ? '#f472b6' : '#4fd1c5'}" stroke-width="2.2"/>
      <polygon points="110,43 120,53 110,63 100,53" fill="#ffd04d"/>
    `;
  } else if (theme.id === 'emerald_palace') {
    roofBase = '#0a221a';
    roofEmblem = `
      <rect x="24" y="18" width="172" height="70" fill="none" stroke="#ffd04d" stroke-width="1.8"/>
      <polygon points="110,34 130,53 110,72 90,53" fill="#10b981" stroke="#ffd04d" stroke-width="1.6"/>
    `;
  } else if (theme.id === 'imperial_bronze') {
    roofBase = '#2b0d14';
    roofEmblem = `
      <rect x="24" y="18" width="172" height="70" fill="none" stroke="#e5913e" stroke-width="1.8"/>
      <rect x="94" y="40" width="32" height="26" fill="#e11d48" stroke="#e5913e" stroke-width="1.6"/>
    `;
  } else if (theme.id === 'sovereign_gold') {
    roofEmblem = `
      <rect x="24" y="18" width="172" height="70" fill="none" stroke="#ffd04d" stroke-width="2"/>
      <rect x="82" y="41" width="56" height="24" fill="#7a1c28" stroke="#ffd04d" stroke-width="1.6"/>
    `;
  } else if (theme.id === 'platinum_monolith') {
    roofBase = '#0c1829';
    roofEmblem = `
      <rect x="24" y="18" width="172" height="70" fill="none" stroke="#7de2ff" stroke-width="1.8"/>
      <rect x="76" y="50" width="68" height="6" fill="#7de2ff"/>
    `;
  } else if (theme.id === 'carbon_titanium') {
    roofEmblem = `<rect x="24" y="50" width="172" height="6" fill="#12b8c4"/>`;
  } else if (theme.id === 'obsidian_gold') {
    roofEmblem = `<rect x="24" y="18" width="172" height="70" fill="none" stroke="#c9a227" stroke-width="1.8"/>`;
  } else if (theme.id === 'crimson_overclock') {
    roofEmblem = `<rect x="103" y="14" width="14" height="78" fill="#b83b36"/>`;
  } else if (theme.id === 'cobalt_studio') {
    roofEmblem = `<rect x="26" y="76" width="168" height="6" fill="#3b82f6"/>`;
  } else if (theme.id === 'slate_tower') {
    roofEmblem = `<rect x="28" y="20" width="164" height="66" fill="none" stroke="#64748b" stroke-width="1.8"/>`;
  } else if (theme.id === 'arctic_minimal') {
    roofEmblem = `<rect x="26" y="18" width="168" height="8" fill="#e2e8f0"/>`;
  }

  const floorBandColor = floors >= 3 ? '#f5b82e' : '#38bdf8';
  const floorBand = floors >= 2
    ? `
      <rect x="20" y="79" width="180" height="10" fill="rgba(11,15,20,0.68)"/>
      ${Array.from({ length: 8 }).map((_, i) =>
        `<rect x="${28 + i * 21}" y="81.5" width="12" height="5" fill="${floors >= 3 ? 'rgba(245,200,90,0.82)' : 'rgba(56,189,248,0.72)'}"/>`
      ).join('')}
      <rect x="168" y="64" width="28" height="14" rx="2" fill="#0b0e12" stroke="${floorBandColor}" stroke-width="1.2"/>
      <text x="182" y="74.2" fill="${floorBandColor}" font-size="9.5" font-weight="700" font-family="monospace" text-anchor="middle">${floors}F</text>
    `
    : '';

  const shadowOffset = floors * 3.5;

  return `
    <svg viewBox="0 0 220 132" width="100%" height="100%" style="display:block;" aria-label="${theme.name} filial görünüşü">
      <!-- Sidewalk / ground -->
      <rect width="220" height="132" fill="#2b333e"/>
      <rect y="102" width="220" height="30" fill="#46505c"/>
      <line x1="0" y1="102" x2="220" y2="102" stroke="#64748b" stroke-width="1"/>
      <!-- Building drop shadow -->
      <rect x="${14 + shadowOffset}" y="${10 + shadowOffset}" width="192" height="92" fill="rgba(0,0,0,0.45)"/>
      <!-- Parapet & wall frame -->
      <rect x="14" y="10" width="192" height="84" fill="${theme.wallColor}" stroke="${roofFrame}" stroke-width="2"/>
      <!-- Roof membrane -->
      <rect x="20" y="16" width="180" height="72" fill="${roofBase}"/>
      <!-- Skylight -->
      <rect x="28" y="24" width="34" height="18" fill="#334d63" stroke="#607d96" stroke-width="1"/>
      <polygon points="30,26 42,26 32,40 30,40" fill="rgba(255,255,255,0.2)"/>
      <!-- HVAC unit -->
      <rect x="164" y="23" width="26" height="18" fill="#475569" stroke="#1e293b" stroke-width="1"/>
      <circle cx="174" cy="32" r="5.5" fill="#151b24"/>
      <rect x="183" y="26" width="4" height="12" fill="#293442"/>
      <!-- Theme-specific roof design -->
      ${roofEmblem}
      ${floorBand}
      <!-- Striped Storefront Awning -->
      <rect x="15" y="88" width="190" height="8" fill="${theme.awningColor}"/>
      ${Array.from({ length: 12 }).map((_, i) =>
        `<rect x="${19 + i * 16}" y="88" width="7" height="8" fill="rgba(255,255,255,0.18)"/>`
      ).join('')}
      <!-- Storefront Glass & Entrance Door -->
      <rect x="14" y="96" width="192" height="18" fill="#1b2129"/>
      <rect x="22" y="98" width="66" height="13" fill="#4a7491" stroke="#6d8299" stroke-width="0.9"/>
      <polygon points="24,99 34,99 26,110 24,110" fill="rgba(225,242,255,0.28)"/>
      <rect x="96" y="97" width="28" height="16" fill="#785537" stroke="#323c48" stroke-width="1"/>
      <rect x="102" y="99" width="16" height="7" fill="#5b84a1"/>
      <rect x="119" y="107" width="2.4" height="3.5" fill="#f0c362"/>
      <rect x="132" y="98" width="66" height="13" fill="#4a7491" stroke="#6d8299" stroke-width="0.9"/>
      <polygon points="134,99 144,99 136,110 134,110" fill="rgba(225,242,255,0.28)"/>
    </svg>
  `;
}

export function renderThemeMiniPreviewHtml(theme: ShopThemeItem, badgeHtml = ''): string {
  const border = getThemeAccentColor(theme);
  return `
    <div style="position:relative;border:1.5px solid ${border};border-radius:10px;overflow:hidden;background:#101620;aspect-ratio:220 / 132;">
      ${renderBranchBuildingPreviewSvg(theme, { view: 'EXTERIOR', floors: 1, compact: true })}
      ${
        badgeHtml
          ? `<div style="position:absolute;top:6px;right:6px;display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:8px;background:rgba(13,17,23,0.82);border:1px solid ${border};">${badgeHtml}</div>`
          : ''
      }
    </div>
  `;
}
