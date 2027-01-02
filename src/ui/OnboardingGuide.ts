import { MAP_ZONES, TILE_SIZE } from '../data/neighborhoodMap';
import { ShopPlot } from '../types/models';

export interface GuideStep {
  id: string;
  badge: string;
  title: string;
  description: string;
  focusX: number;
  focusY: number;
  boxW: number;
  boxH: number;
  zoom: number;
  revealPlotId?: number;
}

export function getOnboardingStepsForPlot(ownPlot?: ShopPlot): GuideStep[] {
  const px = ownPlot ? ownPlot.x : 4;
  const py = ownPlot ? ownPlot.y : 4;
  const pw = ownPlot ? ownPlot.w : 8;
  const ph = ownPlot ? ownPlot.h : 6;
  const pid = ownPlot ? ownPlot.plotId : 1;
  const doorAtBottom = ownPlot ? ownPlot.doorTileY === ownPlot.y + ownPlot.h - 1 : true;
  const backRowY = doorAtBottom ? py + 1 : py + ph - 2;
  const midY = doorAtBottom ? py + 3 : py + 2;

  const ws = MAP_ZONES.find((z) => z.id === 'WHOLESALE')!;
  const park = MAP_ZONES.find((z) => z.id === 'PARK')!;
  const alley = MAP_ZONES.find((z) => z.id === 'BACK_ALLEY')!;
  return [
    {
      id: 'shop-intro',
      badge: `1 / 8 · ${ownPlot ? ownPlot.title.toUpperCase() : 'DÜKANIN'}`,
      title: ownPlot ? ownPlot.branchName || ownPlot.title : 'Emalatxana #1',
      description: 'WASD, yerə klik və ya mobil joysticklə gəz.',
      focusX: (px + pw / 2) * TILE_SIZE,
      focusY: (py + ph / 2) * TILE_SIZE,
      boxW: pw * TILE_SIZE,
      boxH: ph * TILE_SIZE,
      zoom: 1.45,
      revealPlotId: pid,
    },
    {
      id: 'cash-counter',
      badge: '2 / 8 · KASSA',
      title: 'Müştəri Masası [E]',
      description: 'Əvvəlcə asan detal alış və təmir sifarişləri ilə başla.',
      focusX: (px + 1.5) * TILE_SIZE,
      focusY: (midY + 0.5) * TILE_SIZE,
      boxW: 48,
      boxH: 56,
      zoom: 1.9,
      revealPlotId: pid,
    },
    {
      id: 'test-bench',
      badge: '3 / 8 · TEST STENDİ',
      title: 'Hər Detala Uyğun Test',
      description: 'RAM kontaktını, GPU çipini, PSU gərginliyini yoxla və təmir et.',
      focusX: (px + 2.5) * TILE_SIZE,
      focusY: (backRowY + 0.5) * TILE_SIZE,
      boxW: 44,
      boxH: 44,
      zoom: 1.95,
      revealPlotId: pid,
    },
    {
      id: 'pc-and-shelves',
      badge: '4 / 8 · VİTRİN VƏ PC [B]',
      title: 'Satış və Kompüter Yığımı',
      description: 'Detalları vitrinə düz, Kataloq [K] ilə öyrən, sonra PC yığ.',
      focusX: (px + 4.5) * TILE_SIZE,
      focusY: (py + 2.5) * TILE_SIZE,
      boxW: 156,
      boxH: 100,
      zoom: 1.85,
      revealPlotId: pid,
    },
    {
      id: 'wholesale-depot',
      badge: '5 / 8 · TOPDAN ANBAR',
      title: 'Ləvazimat və Təzə Detal',
      description: 'Pasta, kondensator, MOSFET və təzə detallar buradadır ("Yol" [N]).',
      focusX: (ws.x + ws.w / 2) * TILE_SIZE,
      focusY: (ws.y + ws.h / 2) * TILE_SIZE,
      boxW: ws.w * TILE_SIZE,
      boxH: ws.h * TILE_SIZE,
      zoom: 1.3,
    },
    {
      id: 'neighborhood-park',
      badge: '6 / 8 · MƏHƏLLƏ PARKI',
      title: 'Mərkəzi Park və Mini Oyunlar',
      description: 'Məhəllənin mərkəzində fəvvarə, çarx, arkada, kafe və hədəf tir var.',
      focusX: (park.x + park.w / 2) * TILE_SIZE,
      focusY: (park.y + park.h / 2) * TILE_SIZE,
      boxW: park.w * TILE_SIZE,
      boxH: park.h * TILE_SIZE,
      zoom: 1.35,
    },
    {
      id: 'branches-and-rivals',
      badge: '7 / 8 · PROSPEKT',
      title: 'Rəqiblər və Yeni Filiallar',
      description: 'Rəqib vitrinindən al, boş obyektlərdə yeni filial açıb işçi götür.',
      focusX: 25 * TILE_SIZE,
      focusY: 19.5 * TILE_SIZE,
      boxW: 18 * TILE_SIZE,
      boxH: 7 * TILE_SIZE,
      zoom: 1.15,
      revealPlotId: 5,
    },
    {
      id: 'back-alley',
      badge: '8 / 8 · ARXA KÜÇƏ (20:00)',
      title: 'Gecə Bazarı',
      description: '20:00 sonrası cənubdakı Arxa Küçədə ucuz mal var, amma reyd riskinə diqqət!',
      focusX: (alley.x + alley.w / 2) * TILE_SIZE,
      focusY: (alley.y + alley.h / 2) * TILE_SIZE,
      boxW: alley.w * TILE_SIZE,
      boxH: alley.h * TILE_SIZE,
      zoom: 1.35,
    },
  ];
}

export const ONBOARDING_STEPS: GuideStep[] = getOnboardingStepsForPlot();

const GUIDE_STORAGE_KEY = 'silicon_street_guide_seen_v1';

export function hasSeenOnboardingGuide(): boolean {
  try {
    return localStorage.getItem(GUIDE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingGuideSeen(): void {
  try {
    localStorage.setItem(GUIDE_STORAGE_KEY, '1');
  } catch {
    // ignore
  }
}
