import {
  MAP_COLS,
  MAP_ROWS,
  MAP_ZONES,
  NeighborhoodMapData,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getAquaparkSlideGeometry,
  getShopFurniture,
} from '../data/neighborhoodMap';
import { getSpec } from '../data/hardwareCatalog';
import { getPlayerSkin } from '../data/cosmeticsCatalog';
import { isRtx5090EventActive } from '../data/eventConfig';
import { censorProfanity } from '../systems/ProfanityFilter';
import { findPath } from '../systems/Pathfinding';
import { getShopFloors, getStaffCount } from '../systems/ShopProgressionSystem';
import {
  AssembledPC,
  CustomerNPC,
  HardwareItem,
  InteractTarget,
  PlayerState,
  PoliceOfficerState,
  PublicListing,
  RemotePlayerState,
  SaboteurNPC,
  ShopPlot,
} from '../types/models';
import { ATLAS_SCALE, CHARACTER_PALETTES, SpriteAtlas } from './SpriteGenerator';

export interface RenderContextState {
  map: NeighborhoodMapData;
  plots: ShopPlot[];
  player: PlayerState;
  customers: CustomerNPC[];
  remotePlayers: RemotePlayerState[];
  rivalListings: PublicListing[];
  gameMinutes: number;
  interactTarget: InteractTarget | null;
  cameraX: number;
  cameraY: number;
  zoom: number;
  timeSec: number;
  shadyActive: boolean;
  activeShopFloor: number;
  guideSpotlight?: { x: number; y: number; w: number; h: number } | null;
  activeWaypoint?: { label: string; x: number; y: number; color: string } | null;
  aquaSplashProgress?: number;
  lowPower?: boolean;
  policeOfficers?: PoliceOfficerState[];
  saboteurs?: SaboteurNPC[];
  isSitting?: boolean;
  isCallingPolice?: boolean;
}

interface ScreenTag {
  wx: number;
  wy: number;
  text: string;
  accent: string;
  bg?: string;
  textColor?: string;
  size?: 'sm' | 'md' | 'sign';
  minWidth?: number;
}

interface TrafficCarState {
  x: number;
  y: number;
  dir: 1 | -1;
  maxSpeed: number;
  curSpeed: number;
  color: string;
  isVan: boolean;
  isPolice?: boolean;
  braking: boolean;
  wasNearPlayer?: boolean;
}

export class WorldRenderer {
  private atlas: SpriteAtlas;
  private worldCache: HTMLCanvasElement | null = null;
  private worldCacheMapRef: NeighborhoodMapData | null = null;
  private parkCache: HTMLCanvasElement | null = null;
  private parkCacheMapRef: NeighborhoodMapData | null = null;
  private lampGlowSprite: HTMLCanvasElement;
  private plotGlowSprite: HTMLCanvasElement;
  private tagWidthCache = new Map<string, number>();
  private cachedPropsMapRef: NeighborhoodMapData | null = null;
  private cachedFountainProp: NeighborhoodMapData['props'][number] | null = null;
  private cachedAquaparkProp: NeighborhoodMapData['props'][number] | null = null;
  private trafficCars: TrafficCarState[] = [];
  private lastTrafficTime = -1;
  private pendingBrakeSound = false;
  private pendingCarHorn = false;
  private lastCarHornTime = -10;
  private pendingCarPassBy = 0;
  private lastCarPassByTime = -10;
  private gpsCacheKey = '';
  private gpsRoutePoints: Array<{ x: number; y: number }> = [];
  private waypointCancelRect: { x: number; y: number; w: number; h: number } | null = null;

  constructor() {
    this.atlas = new SpriteAtlas();
    this.lampGlowSprite = this.makeGlowSprite(176, '242, 186, 92');
    this.plotGlowSprite = this.makeGlowSprite(256, '230, 195, 130');
    const specs: Array<Omit<TrafficCarState, 'curSpeed' | 'braking'>> = [
      { x: 180, y: 12.48 * TILE_SIZE, dir: 1, maxSpeed: 68, color: '#3b82f6', isVan: false },
      { x: 1480, y: 12.48 * TILE_SIZE, dir: 1, maxSpeed: 68, color: '#cbd5e1', isVan: false },
      { x: 2480, y: 12.48 * TILE_SIZE, dir: 1, maxSpeed: 68, color: '#94a3b8', isVan: false },
      { x: 640, y: 13.78 * TILE_SIZE, dir: -1, maxSpeed: 56, color: '#d9822b', isVan: true },
      { x: 1960, y: 13.82 * TILE_SIZE, dir: -1, maxSpeed: 56, color: '#64748b', isVan: false },
      { x: 310, y: 25.48 * TILE_SIZE, dir: 1, maxSpeed: 76, color: '#e2e8f0', isVan: false },
      { x: 1620, y: 25.48 * TILE_SIZE, dir: 1, maxSpeed: 76, color: '#38bdf8', isVan: false },
      { x: 2620, y: 25.48 * TILE_SIZE, dir: 1, maxSpeed: 76, color: '#cbd5e1', isVan: false },
      { x: 1120, y: 26.82 * TILE_SIZE, dir: -1, maxSpeed: 64, color: '#2ea043', isVan: false },
      { x: 2240, y: 26.78 * TILE_SIZE, dir: -1, maxSpeed: 64, color: '#f59e0b', isVan: true },
      { x: 900, y: 38.45 * TILE_SIZE, dir: 1, maxSpeed: 60, color: '#94a3b8', isVan: true },
      { x: 2150, y: 38.48 * TILE_SIZE, dir: 1, maxSpeed: 60, color: '#22c55e', isVan: false },
      { x: 180, y: 39.82 * TILE_SIZE, dir: -1, maxSpeed: 72, color: '#ef4444', isVan: false },
      { x: 1460, y: 39.82 * TILE_SIZE, dir: -1, maxSpeed: 72, color: '#64748b', isVan: false },
      { x: 420, y: 26.82 * TILE_SIZE, dir: -1, maxSpeed: 62, color: '#0f172a', isVan: false, isPolice: true },
      { x: 760, y: 38.48 * TILE_SIZE, dir: 1, maxSpeed: 58, color: '#0f172a', isVan: false, isPolice: true },
    ];
    this.trafficCars = specs.map((s) => ({ ...s, curSpeed: s.maxSpeed, braking: false }));
  }

  public isPointOnWaypointCancel(sx: number, sy: number): boolean {
    const r = this.waypointCancelRect;
    if (!r) return false;
    return sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h;
  }

  public getTrafficCarRects(): Array<{ x: number; y: number; w: number; h: number }> {
    return this.trafficCars.map((c) => ({
      x: c.x,
      y: c.y,
      w: c.isVan ? 60 : 48,
      h: c.isVan ? 24 : 22,
    }));
  }

  public getNearestPoliceCarPos(px: number, py: number): { x: number; y: number } | null {
    const policeCars = this.trafficCars.filter((c) => c.isPolice);
    if (policeCars.length === 0) return null;
    let best = policeCars[0];
    let bestDist = Infinity;
    for (const c of policeCars) {
      const d = Math.hypot(c.x - px, c.y - py);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (bestDist > 260) {
      const roadLanes = [13.78 * TILE_SIZE, 26.82 * TILE_SIZE, 38.48 * TILE_SIZE];
      let nearestLaneY = best.y;
      let laneDist = Infinity;
      for (const ly of roadLanes) {
        if (Math.abs(ly - py) < laneDist) {
          laneDist = Math.abs(ly - py);
          nearestLaneY = ly;
        }
      }
      const offsets = best.dir > 0 ? [-150, 150, -230, 230, -310, 310] : [150, -150, 230, -230, 310, -310];
      let chosenX = Math.max(40, Math.min(WORLD_WIDTH - 90, px + offsets[0]));
      for (const off of offsets) {
        const candX = Math.max(40, Math.min(WORLD_WIDTH - 90, px + off));
        const hitsPlayer = Math.hypot(candX + 24 - px, nearestLaneY + 11 - py) < 56;
        const hitsOther = this.trafficCars.some(
          (other) => other !== best && Math.abs(other.y - nearestLaneY) < 10 && Math.abs(other.x - candX) < 76
        );
        if (!hitsPlayer && !hitsOther) {
          chosenX = candX;
          break;
        }
      }
      best.y = nearestLaneY;
      best.x = chosenX;
      best.curSpeed = 0;
      best.braking = true;
    }
    return { x: best.x + 24, y: best.y + (py < best.y ? -8 : 28) };
  }

  public consumeBrakeSound(): boolean {
    if (!this.pendingBrakeSound) return false;
    this.pendingBrakeSound = false;
    return true;
  }

  public consumeCarHornSound(): boolean {
    if (!this.pendingCarHorn) return false;
    this.pendingCarHorn = false;
    return true;
  }

  public consumeCarPassBySound(): number {
    if (this.pendingCarPassBy <= 0) return 0;
    const v = this.pendingCarPassBy;
    this.pendingCarPassBy = 0;
    return v;
  }

  private ensureMapPropRefs(map: NeighborhoodMapData): void {
    if (this.cachedPropsMapRef === map) return;
    this.cachedPropsMapRef = map;
    this.cachedFountainProp = map.props.find((p) => p.kind === 'FOUNTAIN') ?? null;
    this.cachedAquaparkProp = map.props.find((p) => p.kind === 'AQUAPARK') ?? null;
  }

  private makeGlowSprite(size: number, rgb: string): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    const half = size / 2;
    const grad = g.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0, `rgba(${rgb}, 0.85)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }

  private ensureWorldCache(map: NeighborhoodMapData): HTMLCanvasElement {
    if (this.worldCache && this.worldCacheMapRef === map) return this.worldCache;
    const c = this.worldCache ?? document.createElement('canvas');
    c.width = WORLD_WIDTH;
    c.height = WORLD_HEIGHT;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    for (let ry = 0; ry < MAP_ROWS; ry++) {
      for (let rx = 0; rx < MAP_COLS; rx++) {
        const t = map.tiles[ry][rx];
        const px = rx * TILE_SIZE;
        const py = ry * TILE_SIZE;
        switch (t) {
          case 0:
            this.drawHiSprite(g, this.atlas.tiles.grass, px, py);
            break;
          case 1:
            this.drawHiSprite(g, this.atlas.tiles.asphalt, px, py);
            break;
          case 2:
            this.drawHiSprite(g, this.atlas.tiles.sidewalk, px, py);
            break;
          case 3:
            g.fillStyle = '#2b3440';
            g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            g.fillStyle = '#3d4959';
            g.fillRect(px, py, TILE_SIZE, 3);
            g.fillStyle = '#181d24';
            g.fillRect(px, py + TILE_SIZE - 4, TILE_SIZE, 4);
            break;
          case 4:
            g.fillStyle = '#26211c';
            g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            break;
          case 5:
            this.drawHiSprite(g, this.atlas.tiles.glass, px, py);
            break;
          case 6:
            this.drawHiSprite(g, this.atlas.tiles.door, px, py);
            break;
          case 7:
            this.drawHiSprite(g, this.atlas.tiles.crosswalk, px, py);
            break;
          case 8:
            this.drawHiSprite(g, this.atlas.tiles.wholesale, px, py);
            break;
          case 9:
            this.drawHiSprite(g, this.atlas.tiles.plaza, px, py);
            break;
          case 10:
            this.drawHiSprite(g, this.atlas.tiles.alley, px, py);
            break;
        }
      }
    }
    this.drawRoadCurbsAndMarkings(g);
    this.worldCache = c;
    this.worldCacheMapRef = map;
    return c;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    dpr: number,
    state: RenderContextState
  ): void {
    const tags: ScreenTag[] = [];

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Avoid expensive bicubic resampling on both desktop & mobile!
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = state.lowPower ? 'low' : 'medium';
    this.ensureMapPropRefs(state.map);

    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(0, 0, viewW, viewH);

    // World Camera Transform
    ctx.save();
    ctx.translate(viewW / 2, viewH / 2);
    ctx.scale(state.zoom, state.zoom);
    ctx.translate(-state.cameraX, -state.cameraY);

    const halfW = viewW / (2 * state.zoom) + TILE_SIZE * 2;
    const halfH = viewH / (2 * state.zoom) + TILE_SIZE * 2;
    const minCol = Math.max(0, Math.floor((state.cameraX - halfW) / TILE_SIZE));
    const maxCol = Math.min(MAP_COLS - 1, Math.ceil((state.cameraX + halfW) / TILE_SIZE));
    const minRow = Math.max(0, Math.floor((state.cameraY - halfH) / TILE_SIZE));
    const maxRow = Math.min(MAP_ROWS - 1, Math.ceil((state.cameraY + halfH) / TILE_SIZE));

    this.drawCachedWorldLayer(ctx, state.map, minCol, maxCol, minRow, maxRow);
    this.drawParkZone(ctx, state, tags, minCol, maxCol, minRow, maxRow);
    this.drawShopInteriors(ctx, state, tags, minCol, maxCol, minRow, maxRow);
    this.drawWholesaleInterior(ctx, state, tags);
    this.drawProps(ctx, state, tags, minCol, maxCol, minRow, maxRow);
    this.drawGpsRoute(ctx, state);
    this.drawEntities(ctx, state, tags, minCol, maxCol, minRow, maxRow);
    this.drawShopRoofs(ctx, state, tags, minCol, maxCol, minRow, maxRow);
    this.collectZoneSigns(state, tags);
    this.drawInteractHighlight(ctx, state.interactTarget, state.timeSec);
    this.drawGuideSpotlight(ctx, state.guideSpotlight, state.timeSec);
    this.drawWaypointBeacon(ctx, state.activeWaypoint, state.timeSec);
    this.drawNightLighting(ctx, state, minCol, maxCol, minRow, maxRow);

    ctx.restore(); // exit zoomed world transform -> back to crisp 1:1 CSS/DPR screen space!

    // Render all world signs, nameplates, and price tags at native 1:1 screen pixels (ZERO blur!)
    this.renderScreenSpaceTags(ctx, viewW, viewH, state, tags);
    this.renderWaypointPointer(ctx, viewW, viewH, state);

    ctx.restore();
  }

  private drawCachedWorldLayer(
    ctx: CanvasRenderingContext2D,
    map: NeighborhoodMapData,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    const cache = this.ensureWorldCache(map);
    const sx = minCol * TILE_SIZE;
    const sy = minRow * TILE_SIZE;
    const sw = Math.min(WORLD_WIDTH - sx, (maxCol - minCol + 1) * TILE_SIZE);
    const sh = Math.min(WORLD_HEIGHT - sy, (maxRow - minRow + 1) * TILE_SIZE);
    if (sw > 0 && sh > 0) {
      ctx.drawImage(cache, sx, sy, sw, sh, sx, sy, sw, sh);
    }
  }

  private drawHiSprite(
    ctx: CanvasRenderingContext2D,
    spr: HTMLCanvasElement,
    wx: number,
    wy: number,
    tilesW = 1,
    tilesH = 1
  ): void {
    ctx.drawImage(
      spr,
      0,
      0,
      TILE_SIZE * ATLAS_SCALE * tilesW,
      TILE_SIZE * ATLAS_SCALE * tilesH,
      wx,
      wy,
      TILE_SIZE * tilesW,
      TILE_SIZE * tilesH
    );
  }

  private drawRoadCurbsAndMarkings(ctx: CanvasRenderingContext2D): void {
    // Stone curbs bordering asphalt avenues
    ctx.fillStyle = '#737d8a';
    ctx.fillRect(0, 12 * TILE_SIZE - 2, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 15 * TILE_SIZE - 0.5, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 25 * TILE_SIZE - 2, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 28 * TILE_SIZE - 0.5, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 38 * TILE_SIZE - 2, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 41 * TILE_SIZE - 0.5, WORLD_WIDTH, 2.5);

    // Center dashed lane dividers
    ctx.fillStyle = '#cfa846';
    for (let x = 18; x < WORLD_WIDTH; x += 48) {
      ctx.fillRect(x, 13.5 * TILE_SIZE - 1.2, 24, 2.4);
      ctx.fillRect(x, 26.5 * TILE_SIZE - 1.2, 24, 2.4);
      ctx.fillRect(x, 39.5 * TILE_SIZE - 1.2, 24, 2.4);
    }
    for (let y = 16; y < WORLD_HEIGHT; y += 48) {
      ctx.fillRect(55.5 * TILE_SIZE - 1.2, y, 2.4, 24);
    }
  }

  private collectZoneSigns(state: RenderContextState, tags: ScreenTag[]): void {
    // Keep only main zone signs visible from afar (remove noisy district banners)
    const alley = MAP_ZONES.find((z) => z.id === 'BACK_ALLEY');
    if (alley) {
      tags.push({
        wx: (alley.x + alley.w / 2) * TILE_SIZE,
        wy: alley.y * TILE_SIZE - 8,
        text: state.shadyActive ? 'Arxa Küçə · AÇIQ' : 'Arxa Küçə · 20:00',
        accent: state.shadyActive ? '#f87171' : '#94a3b8',
        size: 'md',
      });
    }
    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (park) {
      tags.push({
        wx: (park.x + park.w / 2) * TILE_SIZE,
        wy: park.y * TILE_SIZE - 10,
        text: 'PARK',
        accent: '#4ade80',
        size: 'sign',
      });
    }
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    rad: number
  ): void {
    const r = Math.min(rad, rw / 2, rh / 2);
    ctx.beginPath();
    ctx.moveTo(rx + r, ry);
    ctx.lineTo(rx + rw - r, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
    ctx.lineTo(rx + rw, ry + rh - r);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh);
    ctx.lineTo(rx + r, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r);
    ctx.lineTo(rx, ry + r);
    ctx.quadraticCurveTo(rx, ry, rx + r, ry);
    ctx.closePath();
  }

  private ensureParkCache(map: NeighborhoodMapData, lowPower: boolean): HTMLCanvasElement | null {
    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (!park) return null;
    if (this.parkCache && this.parkCacheMapRef === map) return this.parkCache;

    const pad = 24;
    const scale = lowPower ? 1.5 : 2;
    const w = park.w * TILE_SIZE;
    const h = park.h * TILE_SIZE;
    const c = this.parkCache ?? document.createElement('canvas');
    c.width = Math.ceil((w + pad * 2) * scale);
    c.height = Math.ceil((h + pad * 2) * scale);
    const ctx = c.getContext('2d')!;
    ctx.scale(scale, scale);
    // Shift world-park coords into local padded canvas coords (origin = park.x*32 - pad, park.y*32 - pad)
    const ox = park.x * TILE_SIZE - pad;
    const oy = park.y * TILE_SIZE - pad;
    ctx.translate(-ox, -oy);

    const x = park.x * TILE_SIZE;
    const y = park.y * TILE_SIZE;
    const rr = (rx: number, ry: number, rw: number, rh: number, rad: number) =>
      this.roundRectPath(ctx, rx, ry, rw, rh, rad);

    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    rr(x - 2, y + 3, w + 4, h + 2, 16);
    ctx.fill();

    ctx.save();
    rr(x, y, w, h, 14);
    ctx.clip();
    ctx.fillStyle = '#3d8f4f';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#469e58';
    for (let sy = y; sy < y + h; sy += 28) {
      ctx.fillRect(x, sy, w, 14);
    }
    const lawnGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    lawnGrad.addColorStop(0, 'rgba(254, 249, 195, 0.14)');
    lawnGrad.addColorStop(1, 'rgba(20, 83, 45, 0.18)');
    ctx.fillStyle = lawnGrad;
    ctx.fillRect(x, y, w, h);

    const specks: Array<[number, number, string]> = [
      [18, 42, '#fef08a'],
      [26, 178, '#fbcfe8'],
      [122, 68, '#fef9c3'],
      [118, 194, '#ffffff'],
      [164, 52, '#bae6fd'],
      [168, 224, '#fef08a'],
      [256, 36, '#fbcfe8'],
      [266, 212, '#fef9c3'],
      [42, 148, '#fde047'],
      [108, 142, '#f9a8d4'],
    ];
    for (const [sx, sy, col] of specks) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x + sx, y + sy, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    const promX = x + 134;
    const promW = 26;
    ctx.fillStyle = '#c8beaa';
    rr(promX - 2, y - 4, promW + 4, h + 8, 6);
    ctx.fill();
    ctx.fillStyle = '#e6decb';
    for (let py = y + 4; py < y + h - 4; py += 16) {
      rr(promX + 2, py, promW - 4, 13, 3);
      ctx.fill();
    }

    ctx.fillStyle = '#cfc5b0';
    rr(x + 18, y + 20, 114, 216, 20);
    ctx.fill();
    ctx.fillStyle = '#e8e0ce';
    rr(x + 21, y + 23, 108, 210, 18);
    ctx.fill();

    const fCenterX = x + 78;
    const fCenterY = y + 118;
    ctx.fillStyle = '#d7ceb8';
    ctx.beginPath();
    ctx.arc(fCenterX, fCenterY, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bfb49d';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(fCenterX, fCenterY, 37, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(180, 155, 118, 0.24)';
    rr(x + 24, y + 28, 106, 42, 12);
    ctx.fill();
    rr(x + 24, y + 186, 106, 42, 12);
    ctx.fill();

    const drawBench = (bx: number, by: number) => {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      rr(bx + 1, by + 3, 28, 9, 3);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      rr(bx, by, 28, 8, 3);
      ctx.fill();
      ctx.fillStyle = '#b45309';
      rr(bx + 2, by + 1, 24, 3, 1.5);
      ctx.fill();
      rr(bx + 2, by + 5, 24, 2, 1);
      ctx.fill();
    };
    drawBench(fCenterX - 14, fCenterY - 43);
    drawBench(fCenterX - 14, fCenterY + 34);

    ctx.fillStyle = '#e6decb';
    rr(promX + promW - 4, y + 28, 36, 22, 6);
    ctx.fill();
    rr(promX + promW - 4, y + 166, 24, 32, 6);
    ctx.fill();

    const drawHedge = (hx: number, hy: number, hw: number, hh: number) => {
      ctx.fillStyle = '#1f5330';
      rr(hx, hy, hw, hh, 6);
      ctx.fill();
      ctx.fillStyle = '#2d7342';
      rr(hx + 2, hy + 1, hw - 4, hh - 4, 5);
      ctx.fill();
    };
    drawHedge(x + 1, y + 1, promX - x - 5, 10);
    drawHedge(promX + promW + 4, y + 1, x + w - (promX + promW + 5), 10);
    drawHedge(x + 1, y + h - 11, promX - x - 5, 10);
    drawHedge(promX + promW + 4, y + h - 11, x + w - (promX + promW + 5), 10);
    drawHedge(x + 1, y + 8, 10, h - 16);
    drawHedge(x + w - 11, y + 8, 10, h - 16);

    const flowers: Array<[number, number, string]> = [
      [x + 28, y + 6, '#fb7185'],
      [x + 56, y + 6, '#fde047'],
      [x + 92, y + 6, '#f9a8d4'],
      [x + 206, y + 6, '#fde047'],
      [x + 244, y + 6, '#fb7185'],
      [x + 28, y + h - 6, '#fde047'],
      [x + 68, y + h - 6, '#f9a8d4'],
      [x + 216, y + h - 6, '#fb7185'],
      [x + 252, y + h - 6, '#fde047'],
    ];
    for (const [fx, fy, col] of flowers) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(fx, fy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Static marble fountain basin
    const f = map.props.find((p) => p.kind === 'FOUNTAIN');
    if (f) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(fCenterX + 2, fCenterY + 5, 29, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.ellipse(fCenterX, fCenterY, 27, 21, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.ellipse(fCenterX, fCenterY - 2, 26, 19.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const fGrad = ctx.createRadialGradient(fCenterX, fCenterY - 4, 2, fCenterX, fCenterY - 1, 22);
      fGrad.addColorStop(0, '#7dd3fc');
      fGrad.addColorStop(0.65, '#0ea5e9');
      fGrad.addColorStop(1, '#0369a1');
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.ellipse(fCenterX, fCenterY - 1, 21.5, 15.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.ellipse(fCenterX, fCenterY - 2, 7.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Static Aquapark sun deck, loungers, pool basin, ladder, slide shell, stairs, tower & umbrella
    const aq = map.props.find((p) => p.kind === 'AQUAPARK');
    if (aq) {
      const geo = getAquaparkSlideGeometry(aq.tx, aq.ty);
      const { poolX, poolY, poolW, poolH, towerX, towerY, towerW, towerH, p0, p1, p2, p3 } = geo;

      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      rr(poolX - 2, poolY + poolH - 8, poolW + 6, 26, 10);
      ctx.fill();
      ctx.fillStyle = '#a16236';
      rr(poolX - 3, poolY + poolH - 12, poolW + 6, 26, 9);
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1;
      for (let dx = poolX + 4; dx < poolX + poolW; dx += 8) {
        ctx.beginPath();
        ctx.moveTo(dx, poolY + poolH - 11);
        ctx.lineTo(dx, poolY + poolH + 13);
        ctx.stroke();
      }
      const drawLounger = (lx: number, ly: number, stripe: string) => {
        ctx.fillStyle = '#fef3c7';
        rr(lx, ly, 20, 9, 3);
        ctx.fill();
        ctx.fillStyle = stripe;
        rr(lx + 2, ly + 1, 16, 7, 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        rr(lx + 1, ly + 1, 5, 7, 2);
        ctx.fill();
      };
      drawLounger(poolX + 8, poolY + poolH + 2, '#f97316');
      drawLounger(poolX + 34, poolY + poolH + 2, '#0ea5e9');

      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      rr(poolX + 2, poolY + 4, poolW, poolH, 22);
      ctx.fill();
      ctx.fillStyle = '#e7dfd0';
      rr(poolX, poolY, poolW, poolH, 22);
      ctx.fill();
      ctx.strokeStyle = '#c5bba7';
      ctx.lineWidth = 1.5;
      rr(poolX + 0.5, poolY + 0.5, poolW - 1, poolH - 1, 22);
      ctx.stroke();

      const wx = poolX + 6;
      const wy = poolY + 6;
      const ww = poolW - 12;
      const wh = poolH - 12;
      ctx.save();
      rr(wx, wy, ww, wh, 17);
      ctx.clip();
      const wGrad = ctx.createRadialGradient(
        wx + ww * 0.48,
        wy + wh * 0.45,
        6,
        wx + ww * 0.5,
        wy + wh * 0.5,
        ww * 0.72
      );
      wGrad.addColorStop(0, '#38bdf8');
      wGrad.addColorStop(0.55, '#0284c7');
      wGrad.addColorStop(1, '#0369a1');
      ctx.fillStyle = wGrad;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.restore();

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(poolX + 14, poolY + poolH - 14);
      ctx.lineTo(poolX + 14, poolY + poolH - 2);
      ctx.moveTo(poolX + 23, poolY + poolH - 14);
      ctx.lineTo(poolX + 23, poolY + poolH - 2);
      ctx.moveTo(poolX + 14, poolY + poolH - 9);
      ctx.lineTo(poolX + 23, poolY + poolH - 9);
      ctx.stroke();

      const traceSlide = (ox = 0, oy = 0) => {
        ctx.beginPath();
        ctx.moveTo(p0.x + ox, p0.y + oy);
        ctx.bezierCurveTo(p1.x + ox, p1.y + oy, p2.x + ox, p2.y + oy, p3.x + ox, p3.y + oy);
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 26;
      traceSlide(7, 10);
      ctx.stroke();
      ctx.strokeStyle = '#c2410c';
      ctx.lineWidth = 25;
      traceSlide();
      ctx.stroke();
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 20;
      traceSlide();
      ctx.stroke();
      ctx.strokeStyle = '#0ea5e9';
      ctx.lineWidth = 13.5;
      traceSlide();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.6)';
      ctx.lineWidth = 3;
      traceSlide(-5, -1);
      ctx.stroke();
      ctx.lineCap = 'butt';

      ctx.fillStyle = '#451a03';
      ctx.fillRect(towerX + 3, towerY + towerH - 2, 5, 16);
      ctx.fillRect(towerX + towerW - 8, towerY + towerH - 2, 5, 16);

      const stX = towerX - 28;
      const stY = towerY + 4;
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      rr(stX + 2, stY + 4, 28, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#92400e';
      rr(stX, stY, 28, 20, 4);
      ctx.fill();
      for (let si = 0; si < 5; si++) {
        ctx.fillStyle = si % 2 === 0 ? '#d97706' : '#b45309';
        ctx.fillRect(stX + 2 + si * 5, stY + 2, 3.5, 16);
      }
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(stX + 1, stY + 2);
      ctx.lineTo(towerX + 2, stY + 2);
      ctx.moveTo(stX + 1, stY + 18);
      ctx.lineTo(towerX + 2, stY + 18);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      rr(towerX + 3, towerY + 6, towerW, towerH, 8);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      rr(towerX, towerY, towerW, towerH, 8);
      ctx.fill();
      ctx.fillStyle = '#d97706';
      rr(towerX + 2, towerY + 2, towerW - 4, towerH - 4, 6);
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(towerX + 4, towerY + 3);
      ctx.lineTo(towerX + towerW - 4, towerY + 3);
      ctx.moveTo(towerX + towerW - 3, towerY + 3);
      ctx.lineTo(towerX + towerW - 3, towerY + towerH - 4);
      ctx.stroke();
      ctx.fillStyle = '#0ea5e9';
      rr(towerX + 7, towerY + 6, towerW - 14, towerH - 10, 5);
      ctx.fill();

      const umX = poolX + poolW - 14;
      const umY = poolY + poolH + 2;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(umX + 2, umY + 3, 12, 0, Math.PI * 2);
      ctx.fill();
      for (let ui = 0; ui < 8; ui++) {
        ctx.fillStyle = ui % 2 === 0 ? '#f43f5e' : '#fffbeb';
        ctx.beginPath();
        ctx.moveTo(umX, umY);
        ctx.arc(umX, umY, 12, (ui * Math.PI) / 4, ((ui + 1) * Math.PI) / 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(umX, umY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawParkTree = (tx: number, ty: number, col1: string, col2: string) => {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(tx + 3, ty + 5, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col1;
      ctx.beginPath();
      ctx.arc(tx, ty, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col2;
      ctx.beginPath();
      ctx.arc(tx - 4, ty - 4, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254,249,195,0.35)';
      ctx.beginPath();
      ctx.arc(tx - 6, ty - 6, 5, 0, Math.PI * 2);
      ctx.fill();
    };
    drawParkTree(x + 8, y + 6, '#15803d', '#22c55e');
    drawParkTree(x + w - 6, y + 6, '#15803d', '#22c55e');
    drawParkTree(x + 8, y + h - 4, '#166534', '#22c55e');
    drawParkTree(x + w - 6, y + h - 4, '#166534', '#22c55e');

    const bollards: Array<[number, number]> = [
      [promX - 2, y + 34],
      [promX + promW + 2, y + 34],
      [promX - 2, y + h - 34],
      [promX + promW + 2, y + h - 34],
    ];
    for (const [bx, by] of bollards) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    this.parkCache = c;
    this.parkCacheMapRef = map;
    return c;
  }

  private drawParkZone(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[],
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (!park) return;
    // Viewport cull entire park when off-screen!
    if (
      park.x + park.w + 1 < minCol ||
      park.x - 1 > maxCol ||
      park.y + park.h + 1 < minRow ||
      park.y - 1 > maxRow
    ) {
      return;
    }
    const cache = this.ensureParkCache(state.map, Boolean(state.lowPower));
    if (!cache) return;
    const pad = 24;
    const x = park.x * TILE_SIZE;
    const y = park.y * TILE_SIZE;
    const w = park.w * TILE_SIZE;
    const h = park.h * TILE_SIZE;
    const t = state.timeSec;
    const rr = (rx: number, ry: number, rw: number, rh: number, rad: number) =>
      this.roundRectPath(ctx, rx, ry, rw, rh, rad);

    // 1 single blit draws the entire static park + aquapark + trees + hedges + fountain basin!
    ctx.drawImage(cache, x - pad, y - pad, w + pad * 2, h + pad * 2);

    // Dynamic fountain ripples + pulsing plume
    const f = this.cachedFountainProp;
    if (f) {
      const fCenterX = x + 78;
      const fCenterY = y + 118;
      const r1 = 5 + ((t * 12) % 13);
      const r2 = 5 + ((t * 12 + 6.5) % 13);
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(fCenterX, fCenterY - 1, r1 * 1.25, r1 * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224,242,254,0.42)';
      ctx.beginPath();
      ctx.ellipse(fCenterX, fCenterY - 1, r2 * 1.25, r2 * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
      const plumeH = 6 + Math.abs(Math.sin(t * 5.2)) * 4;
      ctx.strokeStyle = 'rgba(224,242,254,0.92)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(fCenterX, fCenterY - 3);
      ctx.lineTo(fCenterX, fCenterY - 3 - plumeH);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(fCenterX, fCenterY - 3 - plumeH, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dynamic Aquapark water sheen, floatie, beach ball, foam stream, splash burst & launch arrow
    const aq = this.cachedAquaparkProp;
    if (aq) {
      const geo = getAquaparkSlideGeometry(aq.tx, aq.ty);
      const { poolX, poolY, poolW, poolH, towerX, towerY, towerW, p0, p1, p2, p3 } = geo;
      const wx = poolX + 6;
      const wy = poolY + 6;
      const ww = poolW - 12;
      const wh = poolH - 12;

      ctx.strokeStyle = 'rgba(186,230,253,0.34)';
      ctx.lineWidth = 2;
      for (let ci = 0; ci < 3; ci++) {
        const cy = wy + 12 + ci * 18;
        const off = Math.sin(t * 1.4 + ci * 1.9) * 6;
        ctx.beginPath();
        ctx.moveTo(wx + 12 + off, cy);
        ctx.bezierCurveTo(wx + ww * 0.35, cy - 5, wx + ww * 0.65, cy + 5, wx + ww - 12 + off, cy);
        ctx.stroke();
      }

      const bob1 = Math.sin(t * 2.5) * 1.7;
      const fx1 = wx + ww - 20;
      const fy1 = wy + wh - 17 + bob1;
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(fx1, fy1, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff1f2';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(fx1, fy1, 5.8, t * 0.35, t * 0.35 + Math.PI * 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(fx1, fy1, 5.8, t * 0.35 + Math.PI, t * 0.35 + Math.PI * 1.8);
      ctx.stroke();
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(fx1, fy1, 3.2, 0, Math.PI * 2);
      ctx.fill();

      const bx1 = wx + 18;
      const by1 = wy + 18 + Math.cos(t * 2.2) * 1.4;
      for (let bi = 0; bi < 4; bi++) {
        ctx.fillStyle = bi % 2 === 0 ? (bi === 0 ? '#facc15' : '#ef4444') : '#ffffff';
        ctx.beginPath();
        ctx.moveTo(bx1, by1);
        ctx.arc(bx1, by1, 5, (bi * Math.PI) / 2, ((bi + 1) * Math.PI) / 2);
        ctx.closePath();
        ctx.fill();
      }

      const r1 = 6 + ((t * 16) % 13);
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(p3.x, p3.y, r1 * 1.35, r1 * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();

      const sp = state.aquaSplashProgress ?? 0;
      if (sp > 0) {
        const k = 1 - sp;
        ctx.strokeStyle = `rgba(255,255,255,${(sp * 0.96).toFixed(2)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(p3.x, p3.y + 2, 10 + k * 30, 6 + k * 15, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let di = 0; di < 8; di++) {
          const ang = (di / 8) * Math.PI * 2 + 0.15;
          const dist = 7 + k * 26;
          const dxp = p3.x + Math.cos(ang) * dist;
          const dyp = p3.y + Math.sin(ang) * dist * 0.55 - Math.sin(k * Math.PI) * 16;
          ctx.fillStyle = di % 2 === 0 ? `rgba(255,255,255,${sp.toFixed(2)})` : `rgba(125,211,252,${sp.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(dxp, dyp, 3 * (0.35 + sp * 0.65), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 12]);
      ctx.lineDashOffset = -t * 42;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'butt';

      const matY = towerY + 6;
      const pulse = (t * 4) % 2;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      const mcx = towerX + towerW / 2;
      ctx.beginPath();
      ctx.moveTo(mcx - 5, matY + 3 + pulse * 1.4);
      ctx.lineTo(mcx, matY + 8 + pulse * 1.4);
      ctx.lineTo(mcx + 5, matY + 3 + pulse * 1.4);
      ctx.stroke();

      if (Math.hypot(state.player.x - geo.padX, state.player.y - (geo.poolY + 10)) < 250) {
        tags.push({ wx: towerX + towerW / 2, wy: towerY - 12, text: 'Sürüş ↓', accent: '#38bdf8', size: 'sm' });
      }
    }

    // 4 charming rounded booths grouped cleanly on the left courtyard
    for (const p of state.map.props) {
      if (p.kind !== 'PARK_SPOT') continue;
      const sx = p.tx * TILE_SIZE;
      const sy = p.ty * TILE_SIZE;
      const id = p.parkActivityId;

      if (id === 'wheel') {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        rr(sx - 1, sy + 7, 34, 24, 9);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        rr(sx - 2, sy + 4, 36, 25, 9);
        ctx.fill();
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1.6;
        rr(sx - 2, sy + 4, 36, 25, 9);
        ctx.stroke();
        ctx.save();
        ctx.translate(sx + 16, sy + 16);
        ctx.rotate(t * 1.5);
        const cols = ['#22c55e', '#f59e0b', '#38bdf8', '#fb7185', '#facc15', '#34d399'];
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = cols[i];
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 10.5, (i * Math.PI) / 3, ((i + 1) * Math.PI) / 3);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(sx + 13, sy + 2);
        ctx.lineTo(sx + 19, sy + 2);
        ctx.lineTo(sx + 16, sy + 8);
        ctx.closePath();
        ctx.fill();
        if (Math.hypot(state.player.x - (sx + 16), state.player.y - (sy + 16)) < 210) {
          tags.push({ wx: sx + 16, wy: sy - 9, text: 'Çarx', accent: '#f59e0b', size: 'sm' });
        }
      } else if (id === 'arcade') {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        rr(sx + 1, sy + 6, 30, 25, 8);
        ctx.fill();
        ctx.fillStyle = '#0ea5e9';
        rr(sx, sy + 3, 32, 26, 8);
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.6;
        rr(sx + 1, sy + 4, 30, 24, 7);
        ctx.stroke();
        const blink = Math.floor(t * 4) % 2 === 0;
        ctx.fillStyle = blink ? '#4ade80' : '#facc15';
        rr(sx + 4, sy + 7, 10, 9, 3);
        ctx.fill();
        ctx.fillStyle = blink ? '#fb923c' : '#38bdf8';
        rr(sx + 18, sy + 7, 10, 9, 3);
        ctx.fill();
        ctx.fillStyle = '#1e293b';
        rr(sx + 5, sy + 19, 22, 6, 3);
        ctx.fill();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(sx + 10, sy + 22, 2, 0, Math.PI * 2);
        ctx.arc(sx + 22, sy + 22, 2, 0, Math.PI * 2);
        ctx.fill();
        if (Math.hypot(state.player.x - (sx + 16), state.player.y - (sy + 16)) < 210) {
          tags.push({ wx: sx + 16, wy: sy - 9, text: 'Arkada', accent: '#38bdf8', size: 'sm' });
        }
      } else if (id === 'cafe') {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        rr(sx - 1, sy + 7, 34, 24, 8);
        ctx.fill();
        ctx.fillStyle = '#fef3c7';
        rr(sx - 2, sy + 4, 36, 25, 8);
        ctx.fill();
        for (let ai = 0; ai < 6; ai++) {
          ctx.fillStyle = ai % 2 === 0 ? '#ea580c' : '#fffbeb';
          ctx.fillRect(sx - 1 + ai * 5.7, sy + 4, 5.8, 9);
        }
        ctx.strokeStyle = '#9a3412';
        ctx.lineWidth = 1.4;
        rr(sx - 2, sy + 4, 36, 25, 8);
        ctx.stroke();
        ctx.fillStyle = '#78350f';
        rr(sx + 11, sy + 17, 10, 8, 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        const steam = (t * 8) % 6;
        ctx.fillRect(sx + 14, sy + 12 - steam, 1.8, 4);
        ctx.fillRect(sx + 18, sy + 13 - steam, 1.8, 4);
        if (Math.hypot(state.player.x - (sx + 16), state.player.y - (sy + 16)) < 210) {
          tags.push({ wx: sx + 16, wy: sy - 9, text: 'Kafe', accent: '#fb923c', size: 'sm' });
        }
      } else if (id === 'shoot') {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        rr(sx - 1, sy + 7, 34, 24, 8);
        ctx.fill();
        ctx.fillStyle = '#78350f';
        rr(sx - 2, sy + 4, 36, 25, 8);
        ctx.fill();
        ctx.fillStyle = '#e11d48';
        rr(sx - 2, sy + 4, 36, 8, 6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 19, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 19, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 19, 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (Math.hypot(state.player.x - (sx + 16), state.player.y - (sy + 16)) < 210) {
          tags.push({ wx: sx + 16, wy: sy - 9, text: 'Tir', accent: '#f87171', size: 'sm' });
        }
      }
    }
  }

  private drawShopInteriors(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[],
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    for (const plot of state.plots) {
      if (plot.x + plot.w < minCol || plot.x > maxCol || plot.y + plot.h < minRow || plot.y > maxRow) {
        continue;
      }
      // Skip expensive interior details if roof is completely closed
      const isVisibleInterior = plot.roofAlpha < 0.96;
      const showInteriorTags = plot.roofAlpha < 0.45;
      const px = plot.x * TILE_SIZE;
      const py = plot.y * TILE_SIZE;
      const pw = plot.w * TILE_SIZE;

      if (isVisibleInterior) {
        const floors = getShopFloors(plot);
        const viewFloor =
          state.player.activePlotId === plot.plotId
            ? Math.max(1, Math.min(floors, Math.floor(state.activeShopFloor || 1)))
            : 1;
        const tileA = viewFloor === 3 ? '#1f1c18' : viewFloor === 2 ? '#1e2733' : plot.floorTone;
        const tileB = viewFloor === 3 ? '#29231b' : viewFloor === 2 ? '#243040' : '#23272f';
        const trimColor = viewFloor === 3 ? '#f5b82e' : viewFloor === 2 ? '#38bdf8' : plot.awningColor;

        // Hardwood / architectural tile floor inside shop
        for (let ry = plot.y + 1; ry < plot.y + plot.h - 1; ry++) {
          for (let rx = plot.x + 1; rx < plot.x + plot.w - 1; rx++) {
            const fx = rx * TILE_SIZE;
            const fy = ry * TILE_SIZE;
            ctx.fillStyle = (rx + ry) % 2 === 0 ? tileA : tileB;
            ctx.fillRect(fx, fy, TILE_SIZE, TILE_SIZE);
            ctx.strokeStyle =
              viewFloor === 3
                ? 'rgba(245, 184, 46, 0.08)'
                : viewFloor === 2
                  ? 'rgba(56, 189, 248, 0.07)'
                  : 'rgba(255, 255, 255, 0.045)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(fx + 0.4, fy + 0.4, TILE_SIZE - 0.8, TILE_SIZE - 0.8);
          }
        }

        // Interior back wall header + floor accent trim (never cover a north-facing door!)
        const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
        if (doorAtBottom) {
          ctx.fillStyle = plot.wallColor;
          ctx.fillRect(px, py, pw, TILE_SIZE);
          ctx.fillStyle = trimColor;
          ctx.fillRect(px, py + TILE_SIZE - 3.5, pw, 3.5);
        } else {
          const bottomY = py + (plot.h - 1) * TILE_SIZE;
          ctx.fillStyle = plot.wallColor;
          ctx.fillRect(px, bottomY, pw, TILE_SIZE);
          ctx.fillStyle = trimColor;
          ctx.fillRect(px, bottomY, pw, 3.5);
        }

        // Clear threshold marker at door tile so the exit is always visible inside
        const dx = plot.doorTileX * TILE_SIZE;
        const dy = plot.doorTileY * TILE_SIZE;
        ctx.fillStyle = 'rgba(217, 130, 43, 0.16)';
        ctx.fillRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = trimColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);

        const furniture = getShopFurniture(plot, viewFloor);
        for (const f of furniture) {
          const fx = f.tx * TILE_SIZE;
          const fy = f.ty * TILE_SIZE;
          if (f.kind === 'STAIRS') {
            ctx.fillStyle = '#141a23';
            ctx.fillRect(fx + 2, fy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            ctx.strokeStyle = trimColor;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(fx + 2, fy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            for (let step = 0; step < 5; step++) {
              ctx.fillStyle = step % 2 === 0 ? '#3b4a5e' : '#51657e';
              ctx.fillRect(fx + 5, fy + 5 + step * 4.5, TILE_SIZE - 10, 3);
            }
            ctx.fillStyle = trimColor;
            ctx.fillRect(fx + 14, fy + 4, 4, 2);
            if (showInteriorTags) {
              const nextFloor = viewFloor >= floors ? 1 : viewFloor + 1;
              tags.push({
                wx: fx + 16,
                wy: fy - 3,
                text: `${nextFloor}F ↑`,
                accent: trimColor,
                size: 'sm',
              });
            }
            continue;
          }
          const spr = this.atlas.furniture[f.kind];
          if (spr) {
            this.drawHiSprite(ctx, spr, fx, fy);
          }

          if (f.kind === 'DISPLAY_SHELF' && f.shelfIndex !== undefined) {
            this.drawShelfContents(ctx, state, plot, f.shelfIndex, fx, fy, showInteriorTags, tags);
          } else if (showInteriorTags) {
            if (f.kind === 'TEST_BENCH') {
              tags.push({ wx: fx + 16, wy: fy - 3, text: 'TEST', accent: '#2ea043', size: 'sm' });
            } else if (f.kind === 'PC_BUILDER') {
              tags.push({ wx: fx + 16, wy: fy - 3, text: 'YIĞIM', accent: '#d9822b', size: 'sm' });
            } else if (f.kind === 'CASH_COUNTER') {
              const hasWaitingCust = state.customers.some(
                (c) => c.targetPlotId === plot.plotId && c.state === 'WAITING_COUNTER'
              );
              if (!hasWaitingCust) {
                tags.push({ wx: fx + 16, wy: fy - 3, text: 'KASSA', accent: '#cbd5e1', size: 'sm' });
              }
            }
          }
        }

        // Hired active staff inside shop (distributed cleanly across floors)
        if (plot.isPlayerOwned || plot.isRivalBot) {
          const shopOff = Boolean(plot.isDisabled);
          if (!shopOff) {
            const cashierCount = !plot.disabledStaff?.cashier ? getStaffCount(plot, 'cashier') : 0;
            const techCount = !plot.disabledStaff?.technician ? getStaffCount(plot, 'technician') : 0;
            const mgrCount = !plot.disabledStaff?.manager ? getStaffCount(plot, 'manager') : 0;
            const stockerCount = !plot.disabledStaff?.stocker ? getStaffCount(plot, 'stocker') : 0;
            const asmCount = !plot.disabledStaff?.assembler ? getStaffCount(plot, 'assembler') : 0;
            const mktCount = !plot.disabledStaff?.marketer ? getStaffCount(plot, 'marketer') : 0;
            const secCount = !plot.disabledStaff?.security ? getStaffCount(plot, 'security') : 0;
            const vipCount = !plot.disabledStaff?.vip_consultant ? getStaffCount(plot, 'vip_consultant') : 0;

            const backY = (doorAtBottom ? plot.y + 2.1 : plot.y + plot.h - 2.1) * TILE_SIZE;
            const midStaffY = (doorAtBottom ? plot.y + 3.1 : plot.y + 2.1) * TILE_SIZE;

            if (viewFloor === 1) {
              if (cashierCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + 1.5) * TILE_SIZE, midStaffY, 'down', state.timeSec * 0.6, CHARACTER_PALETTES[1], 0.92);
              }
              if (techCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + 2.5) * TILE_SIZE, backY, 'up', state.timeSec * 1.1, CHARACTER_PALETTES[2], 0.92);
              }
              if (mgrCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + plot.w - 1.8) * TILE_SIZE, backY, 'down', state.timeSec * 0.4, CHARACTER_PALETTES[4], 0.92);
              }
              if (stockerCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + plot.w - 2.5) * TILE_SIZE, (doorAtBottom ? plot.y + 3.2 : plot.y + 2.2) * TILE_SIZE, 'left', state.timeSec * 0.85, CHARACTER_PALETTES[3], 0.92);
              }
              if (asmCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + 4.5) * TILE_SIZE, backY, 'up', state.timeSec * 1.25, CHARACTER_PALETTES[5], 0.92);
              }
            } else if (viewFloor === 2) {
              if (cashierCount >= 2) {
                this.atlas.drawCharacter(ctx, (plot.x + 1.5) * TILE_SIZE, midStaffY, 'right', state.timeSec * 0.7, CHARACTER_PALETTES[1], 0.92);
              }
              if (techCount >= 2) {
                this.atlas.drawCharacter(ctx, (plot.x + 2.5) * TILE_SIZE, backY, 'up', state.timeSec * 1.15, CHARACTER_PALETTES[2], 0.92);
              }
              if (stockerCount >= 2) {
                this.atlas.drawCharacter(ctx, (plot.x + plot.w - 2.5) * TILE_SIZE, midStaffY, 'left', state.timeSec * 0.9, CHARACTER_PALETTES[3], 0.92);
              }
              if (mktCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + 4.5) * TILE_SIZE, backY, 'down', state.timeSec * 0.65, CHARACTER_PALETTES[4], 0.92);
                if (showInteriorTags) tags.push({ wx: (plot.x + 4.5) * TILE_SIZE, wy: backY - 26, text: 'MKT', accent: '#38bdf8', size: 'sm' });
              }
            } else if (viewFloor === 3) {
              if (cashierCount >= 3) {
                this.atlas.drawCharacter(ctx, (plot.x + 1.5) * TILE_SIZE, midStaffY, 'right', state.timeSec * 0.75, CHARACTER_PALETTES[1], 0.92);
              }
              if (techCount >= 3) {
                this.atlas.drawCharacter(ctx, (plot.x + 2.4) * TILE_SIZE, backY, 'up', state.timeSec * 1.2, CHARACTER_PALETTES[2], 0.92);
              }
              if (asmCount >= 2) {
                this.atlas.drawCharacter(ctx, (plot.x + 3.5) * TILE_SIZE, backY, 'up', state.timeSec * 1.3, CHARACTER_PALETTES[5], 0.92);
              }
              if (mktCount >= 2) {
                this.atlas.drawCharacter(ctx, (plot.x + 4.6) * TILE_SIZE, backY, 'down', state.timeSec * 0.6, CHARACTER_PALETTES[4], 0.92);
              }
              if (secCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + 1.5) * TILE_SIZE, (doorAtBottom ? plot.y + plot.h - 1.9 : plot.y + 1.9) * TILE_SIZE, 'down', state.timeSec * 0.3, CHARACTER_PALETTES[0], 0.94);
                if (showInteriorTags) tags.push({ wx: (plot.x + 1.5) * TILE_SIZE, wy: (doorAtBottom ? plot.y + plot.h - 1.9 : plot.y + 1.9) * TILE_SIZE - 26, text: 'MÜH', accent: '#94a3b8', size: 'sm' });
              }
              if (vipCount >= 1) {
                this.atlas.drawCharacter(ctx, (plot.x + plot.w - 2.1) * TILE_SIZE, backY, 'down', state.timeSec * 0.5, CHARACTER_PALETTES[3], 0.94);
                if (showInteriorTags) tags.push({ wx: (plot.x + plot.w - 2.1) * TILE_SIZE, wy: backY - 26, text: 'VIP', accent: '#f5b82e', size: 'sm' });
              }
            }
          }
        }
      }
    }
  }

  private drawShelfContents(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    plot: ShopPlot,
    shelfIdx: number,
    fx: number,
    fy: number,
    showTags: boolean,
    tags: ScreenTag[]
  ): void {
    let item: HardwareItem | undefined;
    let pc: AssembledPC | undefined;
    let price = 0;

    if (plot.isPlayerOwned) {
      item = state.player.inventory.find(
        (i) => i.branchPlotId === plot.plotId && i.shelfSlotIndex === shelfIdx && i.shelfPrice
      );
      if (item) {
        price = item.shelfPrice ?? 0;
      } else {
        pc = state.player.assembledPCs.find(
          (p) => p.branchPlotId === plot.plotId && p.shelfSlotIndex === shelfIdx && p.shelfPrice
        );
        if (pc) price = pc.shelfPrice ?? 0;
      }
    } else {
      const plotListings = state.rivalListings.filter((l) => l.plotId === plot.plotId);
      let listing = plotListings.find(
        (l) => (l.shelfSlotIndex ?? l.item?.shelfSlotIndex ?? l.assembledPc?.shelfSlotIndex) === shelfIdx
      );
      if (!listing) {
        const unmatched = plotListings.filter((l) => {
          const idx = l.shelfSlotIndex ?? l.item?.shelfSlotIndex ?? l.assembledPc?.shelfSlotIndex;
          return idx === undefined || idx < 0 || idx >= plot.maxShelves;
        });
        const occupied = new Set(
          plotListings
            .map((l) => l.shelfSlotIndex ?? l.item?.shelfSlotIndex ?? l.assembledPc?.shelfSlotIndex)
            .filter((idx): idx is number => idx !== undefined && idx >= 0 && idx < plot.maxShelves)
        );
        const freeSlots: number[] = [];
        for (let s = 0; s < plot.maxShelves; s++) {
          if (!occupied.has(s)) freeSlots.push(s);
        }
        const pos = freeSlots.indexOf(shelfIdx);
        if (pos >= 0 && pos < unmatched.length) listing = unmatched[pos];
      }
      if (listing) {
        if (listing.assembledPc) {
          pc = listing.assembledPc;
          price = listing.price;
        } else if (listing.item) {
          item = listing.item;
          price = listing.price;
        }
      }
    }

    if (item) {
      const spec = getSpec(item.disguisedAsSpecId ?? item.specId);
      const color =
        spec.category === 'GPU'
          ? '#d9822b'
          : spec.category === 'CPU'
            ? '#3b82f6'
            : spec.category === 'MOTHERBOARD'
              ? '#2ea043'
              : '#cbd5e1';
      // Crisp GPU / hardware module sprite on pedestal
      ctx.fillStyle = '#141920';
      ctx.fillRect(fx + 6.5, fy + 9.5, 19, 11);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(fx + 6.5, fy + 9.5, 19, 11);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(fx + 12, fy + 15, 3, 0, Math.PI * 2);
      ctx.arc(fx + 20, fy + 15, 3, 0, Math.PI * 2);
      ctx.fill();
      if (item.undocumented) {
        ctx.fillStyle = '#da3633';
        ctx.fillRect(fx + 22, fy + 6, 4, 4);
      }
      if (showTags) {
        tags.push({ wx: fx + 16, wy: fy - 2, text: `${price} ₼`, accent: '#2ea043', size: 'sm' });
      }
    } else if (pc) {
      ctx.fillStyle = '#11161d';
      ctx.fillRect(fx + 8.5, fy + 5, 15, 19);
      ctx.strokeStyle = '#6c8299';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(fx + 8.5, fy + 5, 15, 19);
      ctx.fillStyle = '#2ea043';
      ctx.fillRect(fx + 11, fy + 7.5, 10, 2);
      ctx.fillStyle = '#d9822b';
      ctx.fillRect(fx + 11, fy + 11.5, 8.5, 8.5);
      if (showTags) {
        tags.push({ wx: fx + 16, wy: fy - 2, text: `${price} ₼`, accent: '#d9822b', size: 'sm' });
      }
    }
  }

  private drawWholesaleInterior(ctx: CanvasRenderingContext2D, state: RenderContextState, tags: ScreenTag[]): void {
    const ws = MAP_ZONES.find((z) => z.id === 'WHOLESALE')!;
    for (let rx = ws.x + 2; rx < ws.x + ws.w - 2; rx += 2) {
      this.drawHiSprite(ctx, this.atlas.furniture.STORAGE_CABINET, rx * TILE_SIZE, (ws.y + 2) * TILE_SIZE);
      this.drawHiSprite(ctx, this.atlas.furniture.STORAGE_CABINET, rx * TILE_SIZE, (ws.y + ws.h - 2) * TILE_SIZE);
    }
    const deskX = ws.x + Math.floor(ws.w / 2);
    const deskY = ws.y + Math.floor(ws.h / 2) + 1;
    this.drawHiSprite(ctx, this.atlas.furniture.CASH_COUNTER, deskX * TILE_SIZE, deskY * TILE_SIZE);
    if (Math.hypot(state.player.x - (deskX + 0.5) * TILE_SIZE, state.player.y - (deskY + 0.5) * TILE_SIZE) < 220) {
      tags.push({
        wx: (deskX + 0.5) * TILE_SIZE,
        wy: (deskY - 0.15) * TILE_SIZE,
        text: 'Masa',
        accent: '#ffa726',
        size: 'sm',
      });
    }
    tags.push({
      wx: (ws.x + ws.w / 2) * TILE_SIZE,
      wy: ws.y * TILE_SIZE - 8,
      text: 'TOPDAN ANBAR',
      accent: '#38bdf8',
      size: 'sign',
    });

    const bank = MAP_ZONES.find((z) => z.id === 'BANK');
    if (bank) {
      const bDeskX = bank.x + Math.floor(bank.w / 2);
      const bDeskY = bank.y + Math.floor(bank.h / 2) + 1;
      // Subtle warm gold floor trim inside Bank
      ctx.save();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
      ctx.fillRect((bank.x + 1) * TILE_SIZE, (bank.y + 1) * TILE_SIZE, (bank.w - 2) * TILE_SIZE, (bank.h - 2) * TILE_SIZE);

      // 4 solid seated bank teller booths (exact tiles marked solid in neighborhoodMap.ts)
      const booths: Array<{ tx: number; ty: number; dir: 'right' | 'left'; pal: number }> = [
        { tx: bank.x + 2, ty: bank.y + 2, dir: 'right', pal: 1 },
        { tx: bank.x + bank.w - 3, ty: bank.y + 2, dir: 'left', pal: 2 },
        { tx: bank.x + 2, ty: bank.y + 4, dir: 'right', pal: 3 },
        { tx: bank.x + bank.w - 3, ty: bank.y + 4, dir: 'left', pal: 4 },
      ];
      for (const b of booths) {
        const bx = b.tx * TILE_SIZE;
        const by = b.ty * TILE_SIZE;
        const cy = by + TILE_SIZE / 2;
        const isLeftSide = b.dir === 'right';

        // Soft floor shadow under booth
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.fillRect(bx + 2, by + 2, TILE_SIZE - 4, TILE_SIZE - 4);

        // Office chair backrest behind the seated clerk (opposite side from aisle)
        const chairX = isLeftSide ? bx + 1 : bx + TILE_SIZE - 8;
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(chairX, cy - 8, 7, 16);
        ctx.strokeStyle = '#374151';
        ctx.lineWidth = 1;
        ctx.strokeRect(chairX, cy - 8, 7, 16);

        // Draw clerk's upper body facing the aisle ('right' or 'left'), clipped behind the desk
        const clerkX = isLeftSide ? bx + 11 : bx + TILE_SIZE - 11;
        ctx.save();
        ctx.beginPath();
        ctx.rect(isLeftSide ? bx : bx + 14, by - 14, 18, TILE_SIZE + 14);
        ctx.clip();
        this.atlas.drawCharacter(ctx, clerkX, by + 24, b.dir, 0, CHARACTER_PALETTES[b.pal], 0.86);
        ctx.restore();

        // Wooden bank counter/desk facing the center aisle
        const deskXPos = isLeftSide ? bx + 17 : bx + 2;
        ctx.fillStyle = '#5c4028';
        ctx.fillRect(deskXPos, by + 2, 13, TILE_SIZE - 4);
        ctx.fillStyle = '#7c5838';
        ctx.fillRect(deskXPos + 1, by + 3, 5, TILE_SIZE - 6);
        ctx.strokeStyle = '#2d1e12';
        ctx.lineWidth = 1;
        ctx.strokeRect(deskXPos + 0.5, by + 2.5, 12, TILE_SIZE - 5);

        // Paper & mini terminal on desk
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(deskXPos + 3, by + 6, 6, 5);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(deskXPos + 3, by + 18, 7, 6);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(deskXPos + 4, by + 19, 5, 4);

        // Translucent glass pane (ayna) along the aisle edge of the desk
        const glassX = isLeftSide ? deskXPos + 10 : deskXPos;
        ctx.fillStyle = 'rgba(147, 197, 253, 0.28)';
        ctx.fillRect(glassX, by + 1, 3, TILE_SIZE - 2);
        ctx.strokeStyle = 'rgba(191, 219, 254, 0.88)';
        ctx.lineWidth = 1;
        ctx.strokeRect(glassX, by + 1, 3, TILE_SIZE - 2);
        // Metal corner posts
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(glassX - 1, by, 5, 2);
        ctx.fillRect(glassX - 1, by + TILE_SIZE - 2, 5, 2);
      }
      ctx.restore();

      // Center Bankomat counter
      const atmPx = bDeskX * TILE_SIZE;
      const atmPy = bDeskY * TILE_SIZE;
      this.drawHiSprite(ctx, this.atlas.furniture.CASH_COUNTER, atmPx, atmPy);
      ctx.save();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(atmPx + 5, atmPy + 5, 15, 11);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(atmPx + 6, atmPy + 6, 13, 9);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(atmPx + 22, atmPy + 7, 5, 3);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(atmPx + 22, atmPy + 12, 5, 4);
      ctx.restore();

      if (Math.hypot(state.player.x - (bDeskX + 0.5) * TILE_SIZE, state.player.y - (bDeskY + 0.5) * TILE_SIZE) < 220) {
        tags.push({
          wx: (bDeskX + 0.5) * TILE_SIZE,
          wy: (bDeskY - 0.15) * TILE_SIZE,
          text: 'Bankomat',
          accent: '#f59e0b',
          size: 'sm',
        });
      }
      tags.push({
        wx: (bank.x + bank.w / 2) * TILE_SIZE,
        wy: bank.y * TILE_SIZE - 8,
        text: 'BANK',
        accent: '#f59e0b',
        size: 'sign',
      });
    }
  }

  private drawProps(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[],
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    for (const p of state.map.props) {
      if (p.tx + 4 < minCol || p.tx - 1 > maxCol || p.ty + 2 < minRow || p.ty - 1 > maxRow) {
        continue;
      }
      const px = p.tx * TILE_SIZE;
      const py = p.ty * TILE_SIZE;
      if (p.kind === 'SHADY_SPOT') {
        if (state.shadyActive) {
          const palIdx =
            p.dealerId === 'cpu'
              ? 3
              : p.dealerId === 'core'
                ? 4
                : p.dealerId === 'scrap'
                  ? 5
                  : 6;
          this.atlas.drawCharacter(
            ctx,
            px + 16,
            py + 20,
            'down',
            state.timeSec * 0.5 + palIdx,
            CHARACTER_PALETTES[palIdx],
            1
          );
          if (Math.hypot(state.player.x - (px + 16), state.player.y - (py + 16)) < 240) {
            tags.push({
              wx: px + 16,
              wy: py - 18,
              text: p.label ?? 'GİZLİ SATICI',
              accent: '#f87171',
              size: 'sm',
            });
          }
        }
        continue;
      }
      if (p.kind === 'RTX_5090_STAND') {
        if (!isRtx5090EventActive()) continue;
        const pulse = 0.65 + 0.35 * Math.sin(state.timeSec * 3.5);
        ctx.fillStyle = `rgba(118, 185, 0, ${(0.18 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px + 16, py + 24, 20, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0d140e';
        this.roundRectPath(ctx, px + 3, py + 4, 26, 22, 5);
        ctx.fill();
        ctx.strokeStyle = '#76b900';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#76b900';
        this.roundRectPath(ctx, px + 6, py + 7, 20, 6, 2);
        ctx.fill();
        ctx.fillStyle = '#a3e635';
        ctx.font = '900 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('5090', px + 16, py + 19.5);
        const dist = Math.hypot(state.player.x - (px + 16), state.player.y - (py + 16));
        if (dist < 220) {
          tags.push({
            wx: px + 16,
            wy: py - 6,
            text: 'RTX 5090 TƏDBİRİ',
            accent: '#76b900',
            size: 'sm',
          });
        }
        continue;
      }
      if (p.kind === 'PARK_SPOT' || p.kind === 'FOUNTAIN' || p.kind === 'AQUAPARK') {
        continue;
      }
      const spr = this.atlas.props[p.kind];
      if (spr) {
        if (p.kind === 'TRUCK') {
          this.drawHiSprite(ctx, spr, px, py, 4, 2);
        } else if (p.kind === 'VAN') {
          this.drawHiSprite(ctx, spr, px, py, 2, 1);
        } else {
          this.drawHiSprite(ctx, spr, px, py, 1, 1);
        }
      }
    }
  }

  private updateTrafficCars(state: RenderContextState): void {
    const dt =
      this.lastTrafficTime < 0 ? 0.016 : Math.max(0, Math.min(0.05, state.timeSec - this.lastTrafficTime));
    this.lastTrafficTime = state.timeSec;

    const people: Array<{ x: number; y: number }> = [
      { x: state.player.x, y: state.player.y },
      ...state.customers.map((c) => ({ x: c.x, y: c.y })),
      ...state.remotePlayers.map((rp) => ({ x: rp.x, y: rp.y })),
      ...(state.policeOfficers ?? []).map((cop) => ({ x: cop.x, y: cop.y })),
      ...(state.saboteurs ?? []).map((thief) => ({ x: thief.x, y: thief.y })),
    ];

    for (const car of this.trafficCars) {
      const w = car.isVan ? 60 : 48;
      const h = car.isVan ? 24 : 22;
      const carCenterY = car.y + h / 2;
      const frontX = car.dir > 0 ? car.x + w : car.x;

      let shouldBrake = false;
      let blockedByPlayer = false;
      for (let i = 0; i < people.length; i++) {
        const p = people[i];
        if (Math.abs(p.y - carCenterY) > h / 2 + 12) continue;
        const ahead = (p.x - frontX) * car.dir;
        if (ahead >= -8 && ahead <= 76) {
          shouldBrake = true;
          if (i === 0) blockedByPlayer = true;
          break;
        }
      }

      if (!shouldBrake) {
        for (const other of this.trafficCars) {
          if (other === car || other.dir !== car.dir || Math.abs(other.y - car.y) > 4) continue;
          const otherBack = car.dir > 0 ? other.x : other.x + (other.isVan ? 60 : 48);
          const gap = (otherBack - frontX) * car.dir;
          if (gap >= 0 && gap <= 46) {
            shouldBrake = true;
            break;
          }
        }
      }

      const wasBraking = car.braking;
      car.braking = shouldBrake;
      if (!wasBraking && blockedByPlayer && state.timeSec - this.lastCarHornTime >= 1.6) {
        this.pendingCarHorn = true;
        this.lastCarHornTime = state.timeSec;
      }
      if (!wasBraking && shouldBrake && car.curSpeed > 20) {
        const distToPlayer = Math.hypot(car.x + w / 2 - state.player.x, carCenterY - state.player.y);
        if (distToPlayer < 260) {
          this.pendingBrakeSound = true;
        }
      }
      if (shouldBrake) {
        car.curSpeed = Math.max(0, car.curSpeed - 220 * dt);
      } else {
        car.curSpeed = Math.min(car.maxSpeed, car.curSpeed + 110 * dt);
      }

      car.x += car.dir * car.curSpeed * dt;
      const centerX = car.x + w / 2;
      const dy = Math.abs(carCenterY - state.player.y);
      const dist = Math.hypot(centerX - state.player.x, carCenterY - state.player.y);
      const nearNow = dist < 195 && dy < 170;
      if (nearNow && !car.wasNearPlayer && car.curSpeed > 18 && state.timeSec - this.lastCarPassByTime >= 3.4) {
        this.pendingCarPassBy = Math.max(0.45, Math.min(1, 1 - dist / 240));
        this.lastCarPassByTime = state.timeSec;
      }
      car.wasNearPlayer = nearNow;
      if (car.dir > 0 && car.x > WORLD_WIDTH + 16) {
        car.x = -w - 16;
      } else if (car.dir < 0 && car.x < -w - 16) {
        car.x = WORLD_WIDTH + 16;
      }
    }
  }

  private drawSingleTrafficCar(
    ctx: CanvasRenderingContext2D,
    car: TrafficCarState,
    isNight: boolean,
    timeSec: number
  ): void {
    const bounce = car.curSpeed > 12 ? Math.sin(timeSec * 18 + car.x * 0.05) * 0.4 : 0;
    const x = car.x;
    const y = car.y + bounce;
    const w = car.isVan ? 60 : 48;
    const h = car.isVan ? 24 : 22;

    if (car.curSpeed > 12) {
      const exhaustX = car.dir > 0 ? x - 3 : x + w + 3;
      for (let p = 0; p < 2; p++) {
        const phase = (timeSec * 2.4 + p * 0.5 + car.y * 0.01) % 1;
        const px = exhaustX - car.dir * phase * 14;
        const py = y + h * 0.68 - phase * 4;
        ctx.fillStyle = `rgba(180, 195, 210, ${(1 - phase) * 0.2})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.8 + phase * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(x + 2, y + 3, w, h);

    ctx.fillStyle = '#090b0f';
    ctx.fillRect(x + 7, y - 1.5, 9, 2);
    ctx.fillRect(x + w - 16, y - 1.5, 9, 2);
    ctx.fillRect(x + 7, y + h - 0.5, 9, 2);
    ctx.fillRect(x + w - 16, y + h - 0.5, 9, 2);

    ctx.fillStyle = car.isPolice ? '#0f172a' : car.color;
    ctx.fillRect(x, y, w, h);
    if (car.isPolice) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 13, y + 1, w - 26, h - 2);
      const redFirst = Math.floor(timeSec * 8) % 2 === 0;
      const barX = x + w / 2 - 2;
      ctx.fillStyle = redFirst ? '#ef4444' : '#3b82f6';
      ctx.fillRect(barX, y + 3, 4, (h - 6) / 2);
      ctx.fillStyle = redFirst ? '#3b82f6' : '#ef4444';
      ctx.fillRect(barX, y + h / 2, 4, (h - 6) / 2);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = redFirst ? 'rgba(239, 68, 68, 0.22)' : 'rgba(59, 130, 246, 0.22)';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#0b0e12';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    if (!car.isPolice) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(x + 4, y + 2, w - 8, 3);
    }

    ctx.fillStyle = '#141c26';
    const cabX = car.isVan ? (car.dir > 0 ? x + w - 19 : x + 4) : x + 11;
    const cabW = car.isVan ? 14 : w - 22;
    ctx.fillRect(cabX, y + 3.5, cabW, h - 7);
    ctx.fillStyle = 'rgba(148, 197, 255, 0.25)';
    ctx.fillRect(car.dir > 0 ? cabX + cabW - 3 : cabX + 1, y + 4.5, 2, h - 9);

    const frontX = car.dir > 0 ? x + w - 3 : x;
    const backX = car.dir > 0 ? x : x + w - 3;
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(frontX, y + 3, 3, 4);
    ctx.fillRect(frontX, y + h - 7, 3, 4);
    ctx.fillStyle = car.braking ? '#ff2e2e' : '#b91c1c';
    ctx.fillRect(backX, y + 3, car.braking ? 3.5 : 2.5, 4);
    ctx.fillRect(backX, y + h - 7, car.braking ? 3.5 : 2.5, 4);

    if (car.braking) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 46, 46, 0.28)';
      ctx.beginPath();
      ctx.arc(backX + 1, y + h / 2, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (isNight) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const beamX = car.dir > 0 ? x + w : x;
      const beamDir = car.dir > 0 ? 1 : -1;
      const grad = ctx.createLinearGradient(beamX, y + h / 2, beamX + beamDir * 52, y + h / 2);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.32)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(beamX, y + 2);
      ctx.lineTo(beamX + beamDir * 52, y - 6);
      ctx.lineTo(beamX + beamDir * 52, y + h + 6);
      ctx.lineTo(beamX, y + h - 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private drawEntities(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[],
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    type DrawItem = { y: number; draw: () => void };
    const list: DrawItem[] = [];
    const viewMinX = (minCol - 2) * TILE_SIZE;
    const viewMaxX = (maxCol + 2) * TILE_SIZE;
    const viewMinY = (minRow - 2) * TILE_SIZE;
    const viewMaxY = (maxRow + 2) * TILE_SIZE;

    this.updateTrafficCars(state);
    const isNight = state.gameMinutes >= 1080 || state.gameMinutes < 420;
    const isPoliceEvening = state.gameMinutes >= 1140 || state.gameMinutes < 360;
    for (const car of this.trafficCars) {
      if (car.isPolice && !isPoliceEvening) continue;
      if (car.x + 70 < viewMinX || car.x - 10 > viewMaxX || car.y + 30 < viewMinY || car.y - 10 > viewMaxY) continue;
      list.push({
        y: car.y + (car.isVan ? 24 : 22),
        draw: () => this.drawSingleTrafficCar(ctx, car, isNight, state.timeSec),
      });
    }

    for (const c of state.customers) {
      if (c.x < viewMinX || c.x > viewMaxX || c.y < viewMinY || c.y > viewMaxY) continue;
      const cPlot = state.plots.find((p) => p.plotId === c.targetPlotId);
      const hiddenUnderRoof =
        cPlot &&
        cPlot.roofAlpha > 0.7 &&
        c.x >= cPlot.x * TILE_SIZE &&
        c.x <= (cPlot.x + cPlot.w) * TILE_SIZE &&
        c.y >= cPlot.y * TILE_SIZE &&
        c.y <= (cPlot.y + cPlot.h - 0.5) * TILE_SIZE;
      if (hiddenUnderRoof) continue;

      list.push({
        y: c.y,
        draw: () => {
          const pal = CHARACTER_PALETTES[(c.paletteIndex % (CHARACTER_PALETTES.length - 1)) + 1];
          this.atlas.drawCharacter(ctx, c.x, c.y, c.dir, c.walkFrame, pal, 0.98);
          if (c.state === 'WAITING_COUNTER') {
            const color =
              c.intent === 'ANGRY_RETURN'
                ? '#da3633'
                : c.intent === 'SELL_PART'
                  ? '#d9822b'
                  : c.intent === 'ORDER_PC' || c.intent === 'REPAIR_JOB'
                    ? '#2ea043'
                    : '#4b8bbe';
            const tag =
              c.intent === 'ANGRY_RETURN'
                ? 'QƏZƏBLİ!'
                : c.intent === 'SELL_PART'
                  ? 'SATIR'
                  : c.intent === 'ORDER_PC'
                    ? 'PC SİF.'
                    : c.intent === 'REPAIR_JOB'
                      ? 'TƏMİR'
                      : 'ALIR';
            tags.push({ wx: c.x, wy: c.y - 40, text: tag, accent: color, size: 'sm' });
          }
        },
      });
    }

    const hasUndocumented = state.player.inventory.some((i) => i.undocumented && !i.shelfPrice);
    for (const cop of state.policeOfficers ?? []) {
      if (cop.x < viewMinX || cop.x > viewMaxX || cop.y < viewMinY || cop.y > viewMaxY) continue;
      list.push({
        y: cop.y,
        draw: () => {
          if (hasUndocumented || cop.alertTimer > 0) {
            ctx.save();
            const flash = cop.alertTimer > 0 && Math.floor(state.timeSec * 8) % 2 === 0;
            ctx.strokeStyle = flash ? 'rgba(239, 68, 68, 0.34)' : 'rgba(59, 130, 246, 0.22)';
            ctx.fillStyle = flash ? 'rgba(239, 68, 68, 0.05)' : 'rgba(59, 130, 246, 0.04)';
            ctx.lineWidth = 1.4;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.arc(cop.x, cop.y, 72, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }

          this.atlas.drawCharacter(
            ctx,
            cop.x,
            cop.y,
            cop.dir,
            cop.walkFrame,
            {
              skin: '#e0b490',
              hair: '#0f172a',
              jacket: '#1e3a8a',
              shirt: '#3b82f6',
              pants: '#0f172a',
              shoes: '#090d16',
            },
            0.96,
            undefined,
            undefined,
            state.timeSec
          );

          ctx.save();
          ctx.fillStyle = '#0f2557';
          ctx.fillRect(cop.x - 6, cop.y - 27, 12, 4);
          ctx.fillStyle = '#1d4ed8';
          ctx.fillRect(cop.x - 5, cop.y - 29, 10, 3);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(cop.x - 1.5, cop.y - 28, 3, 2);
          if (cop.alertTimer > 0) {
            const sirenRed = Math.floor(state.timeSec * 10) % 2 === 0;
            ctx.fillStyle = sirenRed ? 'rgba(239, 68, 68, 0.85)' : 'rgba(59, 130, 246, 0.85)';
            ctx.beginPath();
            ctx.arc(cop.x, cop.y - 32, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          if (cop.state === 'INSPECTING') {
            const scanR = 14 + Math.abs(Math.sin(state.timeSec * 6)) * 12;
            ctx.save();
            ctx.strokeStyle = 'rgba(59, 130, 246, 0.85)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(state.player.x, state.player.y - 8, scanR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          tags.push({
            wx: cop.x,
            wy: cop.y - 40,
            text:
              cop.state === 'INSPECTING'
                ? 'Yoxlanır...'
                : cop.state === 'ARRESTING'
                  ? 'Polis · Həbs!'
                  : cop.state === 'APPROACHING' || cop.alertTimer > 0
                    ? 'Polis · Yoxlama!'
                    : 'Polis',
            accent: cop.state !== 'PATROL' || cop.alertTimer > 0 ? '#ef4444' : '#3b82f6',
            size: 'sm',
          });
        },
      });
    }

    for (const thief of state.saboteurs ?? []) {
      if (thief.x < viewMinX || thief.x > viewMaxX || thief.y < viewMinY || thief.y > viewMaxY) continue;
      list.push({
        y: thief.y,
        draw: () => {
          this.atlas.drawCharacter(
            ctx,
            thief.x,
            thief.y,
            thief.dir,
            thief.walkFrame,
            {
              skin: '#d4a373',
              hair: '#090b0f',
              jacket: '#18181b',
              shirt: '#dc2626',
              pants: '#0f172a',
              shoes: '#05070a',
            },
            0.96,
            undefined,
            undefined,
            state.timeSec
          );

          ctx.save();
          ctx.fillStyle = '#090b0f';
          ctx.fillRect(thief.x - 5.5, thief.y - 30, 11, 5);
          if (thief.state === 'FLEEING') {
            const boxX = thief.dir === 'left' ? thief.x - 13 : thief.dir === 'right' ? thief.x + 2 : thief.x - 6;
            const boxY = thief.y - 18 + Math.sin(thief.walkFrame) * 1.2;
            ctx.fillStyle = '#b47b44';
            ctx.fillRect(boxX, boxY, 12, 9);
            ctx.strokeStyle = '#6e4722';
            ctx.lineWidth = 1;
            ctx.strokeRect(boxX, boxY, 12, 9);
            ctx.fillStyle = '#e6c79c';
            ctx.fillRect(boxX + 4, boxY, 4, 9);
          } else {
            ctx.fillStyle = '#18181b';
            ctx.fillRect(thief.x - 9, thief.y - 26, 3, 7);
            ctx.fillRect(thief.x + 6, thief.y - 26, 3, 7);
          }
          ctx.restore();

          const ownerPlot = state.plots.find((p) => p.plotId === thief.plotId);
          const nearPlayer = Math.hypot(state.player.x - thief.x, state.player.y - thief.y) < 260;
          if (thief.state === 'FLEEING' && (ownerPlot?.hasDetector || nearPlayer)) {
            tags.push({
              wx: thief.x,
              wy: thief.y - 40,
              text: ownerPlot?.hasDetector ? 'OĞRU! · Qaçır!' : 'Oğru!',
              accent: '#ef4444',
              size: 'sm',
            });
          } else if (thief.state !== 'FLEEING') {
            tags.push({
              wx: thief.x,
              wy: thief.y - 40,
              text: thief.state === 'CAUGHT' ? 'Tutuldu!' : 'Həbs edildi',
              accent: '#f59e0b',
              size: 'sm',
            });
          }
        },
      });
    }

    for (const rp of state.remotePlayers) {
      if (rp.x < viewMinX || rp.x > viewMaxX || rp.y < viewMinY || rp.y > viewMaxY) continue;
      if (
        !rp.isBot &&
        rp.currentPlotId !== null &&
        rp.currentPlotId === state.player.activePlotId
      ) {
        const insidePlot = state.plots.find((p) => p.plotId === rp.currentPlotId);
        if (insidePlot && getShopFloors(insidePlot) >= 2) {
          const rpFloor = Math.max(1, Math.min(getShopFloors(insidePlot), Math.floor(rp.activeFloor ?? 1)));
          const myFloor = Math.max(1, Math.min(getShopFloors(insidePlot), Math.floor(state.activeShopFloor || 1)));
          if (rpFloor !== myFloor) continue;
        }
      }
      list.push({
        y: rp.y,
        draw: () => {
          const skinObj = rp.isBot ? null : getPlayerSkin(rp.skinId ?? 'classic');
          const pal = rp.isBot
            ? {
                skin: '#e0b490',
                hair: '#1c2026',
                jacket: rp.accentColor,
                shirt: '#e2e8f0',
                pants: '#1c2128',
                shoes: '#0f1216',
              }
            : skinObj!.palette;
          const remoteStyleVariant = rp.isBot ? undefined : skinObj?.styleVariant;
          this.atlas.drawCharacter(
            ctx,
            rp.x,
            rp.y,
            rp.dir,
            rp.walkFrame,
            pal,
            1,
            skinObj?.badgeKind,
            remoteStyleVariant,
            state.timeSec
          );
          const isFounderRemote =
            !rp.isBot &&
            (rp.skinId === 'founder_skin' || rp.name.trim().toLowerCase() === 'fazil');
          const isVizierRemote = !rp.isBot && rp.skinId === 'vizier_skin';
          const isGithubRemote = !rp.isBot && rp.skinId === 'github_contrib';
          const isIdeaRemote = !rp.isBot && rp.skinId === 'idea_innovator';
          const remoteHatOffset =
            skinObj?.badgeKind === 'FOUNDER' ||
            skinObj?.badgeKind === 'VIZIER' ||
            skinObj?.badgeKind === 'WINTER' ||
            skinObj?.badgeKind === 'IDEA'
              ? 54
              : 46;
          const safeRemoteName = censorProfanity(rp.name);
          tags.push({
            wx: rp.x,
            wy: rp.y - remoteHatOffset,
            text: isFounderRemote
              ? `★ FOUNDER · ${safeRemoteName}`
              : isVizierRemote
                ? `★ VƏZİR · ${safeRemoteName}`
                : isGithubRemote
                  ? `GH · ${safeRemoteName}`
                  : isIdeaRemote
                    ? `✦ İDEYA · ${safeRemoteName}`
                    : `${rp.isBot ? '' : 'ONL · '}${safeRemoteName}`,
            accent: isFounderRemote
              ? '#ffbe2e'
              : isVizierRemote
                ? '#cbd5e1'
                : isGithubRemote
                  ? '#f0f6fc'
                  : isIdeaRemote
                    ? '#fbbf24'
                    : rp.isBot
                      ? '#6c8299'
                      : '#2ea043',
            textColor: isFounderRemote
              ? '#ffe082'
              : isVizierRemote
                ? '#e2e8f0'
                : isGithubRemote
                  ? '#ffffff'
                  : isIdeaRemote
                    ? '#fef08a'
                    : undefined,
            size: 'sm',
          });
        },
      });
    }

    list.push({
      y: state.player.y,
      draw: () => {
        const aqPool = this.cachedAquaparkProp;
        if (aqPool) {
          const g = getAquaparkSlideGeometry(aqPool.tx, aqPool.ty);
          if (
            state.player.x >= g.poolX + 6 &&
            state.player.x <= g.poolX + g.poolW - 6 &&
            state.player.y >= g.poolY + 6 &&
            state.player.y <= g.poolY + g.poolH - 6
          ) {
            const wr = 7 + ((state.timeSec * 12) % 9);
            ctx.strokeStyle = 'rgba(224,242,254,0.75)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.ellipse(state.player.x, state.player.y + 4, wr * 1.25, wr * 0.55, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        const playerSkin = getPlayerSkin(state.player.cosmetics?.equippedSkin);
        const selfStyleVariant = playerSkin.styleVariant;
        this.atlas.drawCharacter(
          ctx,
          state.player.x,
          state.player.y,
          state.player.dir,
          state.player.walkFrame,
          playerSkin.palette,
          1.05,
          playerSkin.badgeKind,
          selfStyleVariant,
          state.timeSec,
          Boolean(state.isSitting)
        );
        if (state.isCallingPolice) {
          ctx.save();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(state.player.x + 5, state.player.y - 27, 3.5, 6);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(state.player.x + 5.6, state.player.y - 26, 2.3, 4);
          const wave = (state.timeSec * 3) % 1;
          ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - wave) * 0.9})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(state.player.x + 8, state.player.y - 25, 3 + wave * 7, -0.7, 0.7);
          ctx.stroke();
          ctx.restore();
        }
        const isFounderSelf =
          playerSkin.id === 'founder_skin' ||
          state.player.name.trim().toLowerCase() === 'fazil';
        const isVizierSelf = playerSkin.id === 'vizier_skin';
        const isGithubSelf = playerSkin.id === 'github_contrib';
        const isIdeaSelf = playerSkin.id === 'idea_innovator';
        const selfHatOffset =
          playerSkin.badgeKind === 'FOUNDER' ||
          playerSkin.badgeKind === 'VIZIER' ||
          playerSkin.badgeKind === 'WINTER' ||
          playerSkin.badgeKind === 'IDEA'
            ? 57
            : 49;
        const safeSelfName = censorProfanity(state.player.name);
        tags.push({
          wx: state.player.x,
          wy: state.player.y - selfHatOffset,
          text: isFounderSelf
            ? `★ FOUNDER · ${safeSelfName}`
            : isVizierSelf
              ? `★ VƏZİR · ${safeSelfName}`
              : isGithubSelf
                ? `GH · ${safeSelfName}`
                : isIdeaSelf
                  ? `✦ İDEYA · ${safeSelfName}`
                  : safeSelfName,
          accent: isFounderSelf
            ? '#ffbe2e'
            : isVizierSelf
              ? '#cbd5e1'
              : isGithubSelf
                ? '#f0f6fc'
                : isIdeaSelf
                  ? '#fbbf24'
                  : '#d9822b',
          textColor: isFounderSelf
            ? '#ffe082'
            : isVizierSelf
              ? '#e2e8f0'
              : isGithubSelf
                ? '#ffffff'
                : isIdeaSelf
                  ? '#fef08a'
                  : '#ffd48a',
          size: 'sm',
        });
      },
    });

    list.sort((a, b) => a.y - b.y);
    for (const item of list) item.draw();
  }

  private drawShopRoofs(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[],
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    for (const plot of state.plots) {
      if (plot.x + plot.w + 1 < minCol || plot.x - 1 > maxCol || plot.y + plot.h + 1 < minRow || plot.y - 2 > maxRow) {
        continue;
      }
      const px = plot.x * TILE_SIZE;
      const py = plot.y * TILE_SIZE;
      const pw = plot.w * TILE_SIZE;
      const ph = plot.h * TILE_SIZE;
      const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
      const roofY = doorAtBottom ? py : py + TILE_SIZE;
      const roofH = ph - TILE_SIZE;

      const floors = getShopFloors(plot);
      // Exterior building drop shadow scaled by floor height
      const shadowDepth = floors * 5;
      ctx.fillStyle = floors >= 3 ? 'rgba(0, 0, 0, 0.46)' : 'rgba(0, 0, 0, 0.34)';
      ctx.fillRect(px + pw, py + shadowDepth, 5 + floors * 2, ph - 1);
      ctx.fillRect(px + shadowDepth, py + ph, pw + 1, 3 + floors * 2);

      // Solid opaque architectural roof when player is outside (ZERO ghost bleed-through!)
      if (plot.roofAlpha > 0.03) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, plot.roofAlpha);

        // Parapet outer frame
        ctx.fillStyle = '#1e252e';
        ctx.fillRect(px, roofY, pw, roofH);
        ctx.fillStyle = plot.wallColor;
        ctx.fillRect(px + 2, roofY + 2, pw - 4, roofH - 4);

        // Inner recessed roof membrane
        ctx.fillStyle = '#262f3b';
        ctx.fillRect(px + 7, roofY + 7, pw - 14, roofH - 14);

        // Crisp standing-seam architectural lines
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        for (let sx = px + 20; sx < px + pw - 10; sx += 18) {
          ctx.fillRect(sx, roofY + 8, 1.2, roofH - 16);
        }

        // Skylight glass panel
        ctx.fillStyle = '#334d63';
        ctx.fillRect(px + 18, roofY + 18, 44, 24);
        ctx.strokeStyle = '#607d96';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 18, roofY + 18, 44, 24);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.moveTo(px + 20, roofY + 20);
        ctx.lineTo(px + 34, roofY + 20);
        ctx.lineTo(px + 22, roofY + 40);
        ctx.closePath();
        ctx.fill();

        // Detailed HVAC unit with animated fan
        const hx = px + pw - 48;
        const hy = roofY + 16;
        ctx.fillStyle = '#475569';
        ctx.fillRect(hx, hy, 30, 22);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        ctx.strokeRect(hx, hy, 30, 22);
        ctx.fillStyle = '#151b24';
        ctx.beginPath();
        ctx.arc(hx + 11, hy + 11, 7, 0, Math.PI * 2);
        ctx.fill();
        // Fan blades
        ctx.save();
        ctx.translate(hx + 11, hy + 11);
        ctx.rotate(state.timeSec * 4 + plot.plotId);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-5.5, -1, 11, 2);
        ctx.fillRect(-1, -5.5, 2, 11);
        ctx.restore();
        // Vent louvers
        ctx.fillStyle = '#293442';
        ctx.fillRect(hx + 21, hy + 4, 6, 14);

        // Striped Storefront Awning overhanging entrance
        const awnY = doorAtBottom ? roofY + roofH - 7 : roofY;
        ctx.fillStyle = plot.awningColor;
        ctx.fillRect(px + 1, awnY, pw - 2, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        for (let ax = px + 6; ax < px + pw - 8; ax += 12) {
          ctx.fillRect(ax, awnY, 6, 7);
        }

        // Exclusive roof emblem for Founder / Vizier / GitHub / OG / High-tier themes
        if (plot.themeId === 'founder_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          // Royal obsidian roof with crimson velvet inner carpet & double 24K gold frame
          ctx.fillStyle = '#090b10';
          ctx.fillRect(px + 6, roofY + 6, pw - 12, roofH - 12);
          ctx.fillStyle = '#3b0c14';
          ctx.fillRect(px + 22, roofY + 18, pw - 44, roofH - 36);
          ctx.strokeStyle = '#ffbe2e';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.strokeStyle = '#b45309';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px + 22, roofY + 18, pw - 44, roofH - 36);
          // 4 gold corner turrets
          ctx.fillStyle = '#ffbe2e';
          ctx.fillRect(px + 8, roofY + 8, 10, 10);
          ctx.fillRect(px + pw - 18, roofY + 8, 10, 10);
          ctx.fillRect(px + 8, roofY + roofH - 18, 10, 10);
          ctx.fillRect(px + pw - 18, roofY + roofH - 18, 10, 10);
          // Large jeweled 5-point King Crown emblem
          ctx.fillStyle = '#ffbe2e';
          ctx.strokeStyle = '#92400e';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx - 18, cy + 11);
          ctx.lineTo(cx - 19, cy - 8);
          ctx.lineTo(cx - 9, cy + 1);
          ctx.lineTo(cx - 6, cy - 11);
          ctx.lineTo(cx - 2, cy - 2);
          ctx.lineTo(cx, cy - 14);
          ctx.lineTo(cx + 2, cy - 2);
          ctx.lineTo(cx + 6, cy - 11);
          ctx.lineTo(cx + 9, cy + 1);
          ctx.lineTo(cx + 19, cy - 8);
          ctx.lineTo(cx + 18, cy + 11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Crown jewels (emerald, ruby, sapphire)
          ctx.fillStyle = '#10b981';
          ctx.fillRect(cx - 11, cy + 4, 4, 4);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(cx - 3, cy + 3, 6, 5);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(cx + 7, cy + 4, 4, 4);
        } else if (plot.themeId === 'vizier_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          // Midnight sapphire-slate roof with double platinum frame
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(px + 6, roofY + 6, pw - 12, roofH - 12);
          ctx.fillStyle = '#162844';
          ctx.fillRect(px + 22, roofY + 18, pw - 44, roofH - 36);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.9;
          ctx.strokeRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px + 22, roofY + 18, pw - 44, roofH - 36);
          // 4 silver-sapphire corner pillars
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(px + 8, roofY + 8, 9, 9);
          ctx.fillRect(px + pw - 17, roofY + 8, 9, 9);
          ctx.fillRect(px + 8, roofY + roofH - 17, 9, 9);
          ctx.fillRect(px + pw - 17, roofY + roofH - 17, 9, 9);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(px + 10.5, roofY + 10.5, 4, 4);
          ctx.fillRect(px + pw - 14.5, roofY + 10.5, 4, 4);
          ctx.fillRect(px + 10.5, roofY + roofH - 14.5, 4, 4);
          ctx.fillRect(px + pw - 14.5, roofY + roofH - 14.5, 4, 4);
          // Octagonal Vizier seal + Platinum-Sapphire Diadem Crown
          ctx.save();
          ctx.translate(cx, cy);
          ctx.fillStyle = 'rgba(203, 213, 225, 0.14)';
          ctx.fillRect(-16, -16, 32, 32);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-16, -16, 32, 32);
          ctx.restore();
          ctx.fillStyle = '#e2e8f0';
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(cx - 15, cy + 9);
          ctx.lineTo(cx - 16, cy - 6);
          ctx.lineTo(cx - 7, cy + 1);
          ctx.lineTo(cx, cy - 12);
          ctx.lineTo(cx + 7, cy + 1);
          ctx.lineTo(cx + 16, cy - 6);
          ctx.lineTo(cx + 15, cy + 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(cx - 3, cy + 2, 6, 4.5);
          ctx.fillStyle = '#93c5fd';
          ctx.fillRect(cx - 10, cy + 3, 3.5, 3);
          ctx.fillRect(cx + 6.5, cy + 3, 3.5, 3);
        } else if (plot.themeId === 'nvidia_5090_hq') {
          // Exact Founders Edition roof matching Wardrobe SVG preview (Path2D real NVIDIA logo + trapezoid X-bridge + dual axial turbines)
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#1c2026';
          ctx.fillRect(px + 6, roofY + 6, pw - 12, roofH - 12);
          ctx.fillStyle = '#14181e';
          this.roundRectPath(ctx, px + 11, roofY + 10, pw - 22, roofH - 20, 8);
          ctx.fill();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          // Subtle precision NVIDIA green bevel strips
          ctx.fillStyle = '#76b900';
          ctx.fillRect(px + 24, roofY + 12, pw - 48, 1.8);
          ctx.fillRect(px + 24, roofY + roofH - 13.8, pw - 48, 1.8);
          // Dual Founders Edition axial fan skylights (left & right)
          const fanOffsets = [-pw * 0.29, pw * 0.29];
          for (const dx of fanOffsets) {
            const fx = cx + dx;
            ctx.fillStyle = '#0f1217';
            ctx.beginPath();
            ctx.arc(fx, cy, 20, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.arc(fx, cy, 15, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
            ctx.lineWidth = 1;
            for (let b = 0; b < 6; b++) {
              const ang = (b * Math.PI) / 3 + 0.2;
              ctx.beginPath();
              ctx.moveTo(fx + Math.cos(ang) * 5, cy + Math.sin(ang) * 5);
              ctx.lineTo(fx + Math.cos(ang + 0.38) * 16.5, cy + Math.sin(ang + 0.38) * 16.5);
              ctx.stroke();
            }
            ctx.fillStyle = '#272d36';
            ctx.beginPath();
            ctx.arc(fx, cy, 5.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
          // Sleek Founders Edition trapezoid titanium X-bridge (matches Wardrobe)
          ctx.fillStyle = '#21262e';
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(cx - 38, cy - 26);
          ctx.lineTo(cx + 38, cy - 26);
          ctx.lineTo(cx + 30, cy + 26);
          ctx.lineTo(cx - 30, cy + 26);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Real NVIDIA SVG logo rendered crisply via Path2D
          ctx.save();
          ctx.translate(cx - 17, cy - 21);
          ctx.scale(1.42, 1.42);
          ctx.fillStyle = '#76b900';
          ctx.fill(
            new Path2D(
              'M9.05 9.15V7.55c.14-.01.28-.02.43-.02 3.98-.12 6.59 3.41 6.59 3.41s-2.82 3.91-5.84 3.91c-.44 0-.83-.07-1.18-.2v-4.26c1.56.19 1.87.87 2.81 2.43l2.08-1.75s-1.52-1.99-4.08-1.99c-.28 0-.55.02-.81.07zm0-5.15v2.4c.14-.01.28-.02.43-.03 5.53-.19 9.14 4.53 9.14 4.53s-4.14 5.04-8.46 5.04c-.39 0-.76-.04-1.11-.1v1.48c.3.04.61.06.93.06 4.02 0 6.92-2.05 9.74-4.48.47.37 2.38 1.29 2.77 1.69-2.68 2.25-8.92 4.06-12.46 4.06-.34 0-.67-.02-.95-.05v2.07H23V4H9.05zm0 10.65v1.29C5.3 15.27 4.26 11.4 4.26 11.4s1.8-1.99 4.79-2.25v1.24c-1.56-.19-2.79 1.29-2.79 1.29s.69 2.47 2.79 2.97zM2.69 11.24s2.22-3.27 6.36-3.69V6.4C4.48 6.77 1 10.89 1 10.89s2.12 6.13 8.05 6.69v-1.22c-4.38-.55-6.36-5.12-6.36-5.12z'
            )
          );
          ctx.restore();
          // Sharp metallic silver RTX 5090 typography centered neatly inside trapezoid
          ctx.fillStyle = '#f1f5f9';
          ctx.font = '900 13.5px ui-sans-serif, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('RTX 5090', cx, cy + 16);
        } else if (plot.themeId === 'emerald_palace') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0a221a';
          ctx.fillRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.strokeStyle = '#ffd04d';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(px + 12, roofY + 12, pw - 24, roofH - 24);
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 13);
          ctx.lineTo(cx + 15, cy);
          ctx.lineTo(cx, cy + 13);
          ctx.lineTo(cx - 15, cy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (plot.themeId === 'imperial_bronze') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#2b0d14';
          ctx.fillRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.strokeStyle = '#e5913e';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(px + 12, roofY + 12, pw - 24, roofH - 24);
          ctx.fillStyle = '#e11d48';
          ctx.fillRect(cx - 12, cy - 10, 24, 20);
          ctx.strokeRect(cx - 12, cy - 10, 24, 20);
        } else if (plot.themeId === 'sovereign_gold') {
          ctx.strokeStyle = '#ffd04d';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.fillStyle = '#7a1c28';
          ctx.fillRect(px + pw / 2 - 22, roofY + roofH / 2 - 10, 44, 22);
          ctx.strokeRect(px + pw / 2 - 22, roofY + roofH / 2 - 10, 44, 22);
        } else if (plot.themeId === 'platinum_monolith') {
          ctx.fillStyle = '#0c1829';
          ctx.fillRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.strokeStyle = '#7de2ff';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(px + 12, roofY + 12, pw - 24, roofH - 24);
          ctx.fillStyle = '#7de2ff';
          ctx.fillRect(px + pw / 2 - 24, roofY + roofH / 2 - 2, 48, 4);
        } else if (plot.themeId === 'carbon_titanium') {
          ctx.fillStyle = '#12b8c4';
          ctx.fillRect(px + 10, roofY + roofH / 2 - 2, pw - 20, 4);
        } else if (plot.themeId === 'obsidian_gold') {
          ctx.strokeStyle = '#c9a227';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px + 12, roofY + 12, pw - 24, roofH - 24);
        } else if (plot.themeId === 'crimson_overclock') {
          ctx.fillStyle = '#b83b36';
          ctx.fillRect(px + pw / 2 - 5, roofY + 8, 10, roofH - 16);
        } else if (plot.themeId === 'cobalt_studio') {
          ctx.fillStyle = '#3b82f6';
          ctx.fillRect(px + 12, roofY + roofH - 16, pw - 24, 4);
        } else if (plot.themeId === 'slate_tower') {
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(px + 14, roofY + 14, pw - 28, roofH - 28);
        } else if (plot.themeId === 'arctic_minimal') {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(px + 10, roofY + 10, pw - 20, 5);
        } else if (plot.themeId === 'github_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0d1117';
          ctx.beginPath();
          ctx.arc(cx, cy, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f0f6fc';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          // Crisp white Octocat silhouette
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx, cy - 1, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx - 8.5, cy - 4);
          ctx.lineTo(cx - 7.5, cy - 12);
          ctx.lineTo(cx - 2.5, cy - 8);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx + 8.5, cy - 4);
          ctx.lineTo(cx + 7.5, cy - 12);
          ctx.lineTo(cx + 2.5, cy - 8);
          ctx.closePath();
          ctx.fill();
          ctx.fillRect(cx - 5, cy + 6, 10, 9);
          ctx.fillRect(cx - 10, cy + 8, 5, 3);
        } else if (plot.themeId === 'og_pioneer_hq' || plot.themeId === 'og_rose_hq') {
          const isRose = plot.themeId === 'og_rose_hq';
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = isRose ? '#28101e' : '#0e1f26';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 16);
          ctx.lineTo(cx + 18, cy);
          ctx.lineTo(cx, cy + 16);
          ctx.lineTo(cx - 18, cy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = isRose ? '#f472b6' : '#4fd1c5';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.fillStyle = '#ffd04d';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 7);
          ctx.lineTo(cx + 7, cy);
          ctx.lineTo(cx, cy + 7);
          ctx.lineTo(cx - 7, cy);
          ctx.closePath();
          ctx.fill();
        } else if (plot.themeId === 'idea_studio_hq') {
          // Dark navy roof with amber lightbulb emblem & sharp ray ticks
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(cx - 22, cy - 18, 44, 36);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 22, cy - 18, 44, 36);
          // Rays
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 14);
          ctx.lineTo(cx, cy - 10);
          ctx.moveTo(cx - 12, cy - 10);
          ctx.lineTo(cx - 8, cy - 6);
          ctx.moveTo(cx + 12, cy - 10);
          ctx.lineTo(cx + 8, cy - 6);
          ctx.moveTo(cx - 15, cy);
          ctx.lineTo(cx - 11, cy);
          ctx.moveTo(cx + 11, cy);
          ctx.lineTo(cx + 15, cy);
          ctx.stroke();
          // Bulb
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(cx, cy - 1, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef9c3';
          ctx.fillRect(cx - 2.5, cy - 3.5, 5, 5);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(cx - 4, cy + 6.5, 8, 3.5);
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(cx - 2.8, cy + 10.5, 5.6, 2.5);
        } else if (plot.themeId === 'winter_frost_hq') {
          // Crisp settled snow cap ledges + pale frost border + geometric snowflake emblem
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(px + 2, roofY + 2, pw - 4, 9);
          ctx.fillRect(px + 2, roofY + 11, 22, 6);
          ctx.fillRect(px + pw - 26, roofY + 11, 24, 6);
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(px + 10, roofY + roofH - 12, 34, 5);
          ctx.fillRect(px + pw - 42, roofY + roofH - 12, 30, 5);
          // 6-point frost snowflake emblem
          ctx.save();
          ctx.translate(cx, cy);
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(-14, 0);
            ctx.lineTo(14, 0);
            ctx.stroke();
            ctx.rotate(Math.PI / 3);
          }
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(-3.5, -3.5, 7, 7);
          ctx.restore();
        } else if (plot.themeId === 'volcanic_forge') {
          // Dark basalt forge grate with glowing molten lava channels
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#140c0a';
          ctx.fillRect(px + 14, roofY + 14, pw - 28, roofH - 28);
          ctx.strokeStyle = '#e8521c';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 28, cy - 15, 56, 30);
          ctx.fillStyle = '#ff6a26';
          ctx.fillRect(cx - 22, cy - 3, 44, 6);
          ctx.fillRect(cx - 4, cy - 12, 8, 24);
          ctx.fillStyle = '#ffcb6b';
          ctx.fillRect(cx - 10, cy - 3, 20, 6);
        } else if (plot.themeId === 'dune_oasis') {
          // Warm sandstone terrace with oasis-teal pool mosaic
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#d4b082';
          ctx.fillRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.fillStyle = '#0e7470';
          ctx.fillRect(cx - 28, cy - 15, 56, 30);
          ctx.strokeStyle = '#e8d5b7';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(cx - 24, cy - 11, 48, 22);
          ctx.fillStyle = '#5eead4';
          ctx.fillRect(cx - 10, cy - 2, 20, 4);
        } else if (plot.themeId === 'solar_marble') {
          // Bright white marble roof slab + 24K gold compass star mosaic
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(px + 7, roofY + 7, pw - 14, roofH - 14);
          ctx.strokeStyle = '#e5a91a';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 11, roofY + 11, pw - 22, roofH - 22);
          // 4 gold corner tiles
          ctx.fillStyle = '#e5a91a';
          ctx.fillRect(px + 11, roofY + 11, 10, 10);
          ctx.fillRect(px + pw - 21, roofY + 11, 10, 10);
          ctx.fillRect(px + 11, roofY + roofH - 21, 10, 10);
          ctx.fillRect(px + pw - 21, roofY + roofH - 21, 10, 10);
          ctx.beginPath();
          ctx.moveTo(cx, cy - 14);
          ctx.lineTo(cx + 14, cy);
          ctx.lineTo(cx, cy + 14);
          ctx.lineTo(cx - 14, cy);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(cx - 4, cy - 4, 8, 8);
        } else if (plot.themeId === 'carbon_apex') {
          // Carbon fiber matte roof + dual scarlet & silver F1 racing stripes
          const cx = px + pw / 2;
          ctx.fillStyle = '#0c0f14';
          ctx.fillRect(px + 7, roofY + 7, pw - 14, roofH - 14);
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          for (let sx = px + 14; sx < px + pw - 10; sx += 10) {
            ctx.fillRect(sx, roofY + 8, 2, roofH - 16);
          }
          ctx.fillStyle = '#d91e2a';
          ctx.fillRect(cx - 14, roofY + 4, 14, roofH - 8);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(cx + 3, roofY + 4, 7, roofH - 8);
        }

        ctx.strokeStyle =
          plot.themeId === 'founder_hq'
            ? '#ffbe2e'
            : plot.themeId === 'vizier_hq'
              ? '#cbd5e1'
              : plot.themeId === 'github_hq'
                ? '#f0f6fc'
                : plot.themeId === 'og_pioneer_hq'
                  ? '#4fd1c5'
                  : plot.themeId === 'og_rose_hq'
                    ? '#f472b6'
                    : plot.themeId === 'winter_frost_hq'
                      ? '#7dd3fc'
                      : plot.themeId === 'idea_studio_hq'
                        ? '#fbbf24'
                        : plot.themeId === 'volcanic_forge'
                          ? '#e8521c'
                          : plot.themeId === 'dune_oasis'
                            ? '#0e7470'
                            : plot.themeId === 'solar_marble'
                              ? '#e5a91a'
                              : plot.themeId === 'carbon_apex'
                                ? '#d91e2a'
                                : plot.themeId === 'emerald_palace'
                                  ? '#10b981'
                                  : plot.themeId === 'imperial_bronze'
                                    ? '#e5913e'
                                    : plot.themeId === 'sovereign_gold'
                                      ? '#ffd04d'
                                      : plot.themeId === 'platinum_monolith'
                                        ? '#7de2ff'
                                        : '#526275';
        ctx.lineWidth =
          plot.themeId === 'founder_hq' ||
          plot.themeId === 'vizier_hq' ||
          plot.themeId === 'github_hq' ||
          plot.themeId === 'winter_frost_hq' ||
          plot.themeId === 'idea_studio_hq' ||
          plot.themeId === 'volcanic_forge' ||
          plot.themeId === 'dune_oasis' ||
          plot.themeId === 'solar_marble' ||
          plot.themeId === 'carbon_apex' ||
          plot.themeId === 'emerald_palace' ||
          plot.themeId === 'sovereign_gold' ||
          plot.themeId === 'platinum_monolith'
            ? 2
            : 1.2;
        // Upper-story architectural facade bands for 2F/3F buildings
        if (floors >= 2) {
          const bandColor = floors >= 3 ? '#f5b82e' : '#38bdf8';
          const bandY = doorAtBottom ? roofY + roofH - 18 : roofY + 8;
          ctx.fillStyle = 'rgba(11, 15, 20, 0.55)';
          ctx.fillRect(px + 6, bandY, pw - 12, 9);
          for (let wx = px + 14; wx < px + pw - 22; wx += 22) {
            ctx.fillStyle = floors >= 3 ? 'rgba(245, 200, 90, 0.72)' : 'rgba(56, 189, 248, 0.62)';
            ctx.fillRect(wx, bandY + 2, 12, 5);
          }
          if (floors >= 3) {
            ctx.strokeStyle = 'rgba(245, 184, 46, 0.85)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(px + 4, roofY + 4, pw - 8, roofH - 8);
          }
          // Crisp rooftop floor badge (2F / 3F)
          ctx.fillStyle = '#0b0e12';
          ctx.fillRect(px + pw - 34, roofY + roofH - 26, 26, 15);
          ctx.strokeStyle = bandColor;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px + pw - 34, roofY + roofH - 26, 26, 15);
          ctx.fillStyle = bandColor;
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${floors}F`, px + pw - 21, roofY + roofH - 18.5);
        }

        ctx.strokeRect(px + 0.6, roofY + 0.6, pw - 1.2, roofH - 1.2);
        ctx.restore();
      }

      // Crisp Signboard (empty plots only show when nearby to avoid screen clutter)
      const signY = doorAtBottom ? py + ph + 7 : py - 9;
      if (!plot.ownerId && Math.hypot(state.player.x - (px + pw / 2), state.player.y - signY) > 230) {
        continue;
      }
      const baseLabel = plot.ownerId
        ? censorProfanity(plot.branchName.replace(/^Mərkəz\s+/i, ''))
        : `${plot.rentPerDay} ₼`;
      const label = plot.ownerId && floors > 1 ? `${baseLabel} · ${floors}F` : baseLabel;

      tags.push({
        wx: px + pw / 2,
        wy: signY,
        text: label,
        accent: plot.isPlayerOwned ? '#ffa726' : plot.ownerId ? '#4ade80' : '#94a3b8',
        textColor: plot.isPlayerOwned ? '#fef08a' : '#ffffff',
        size: 'sign',
      });
    }
  }

  private drawInteractHighlight(
    ctx: CanvasRenderingContext2D,
    target: InteractTarget | null,
    timeSec: number
  ): void {
    if (!target) return;
    const pulse = 0.65 + Math.sin(timeSec * 6) * 0.3;
    ctx.save();
    ctx.strokeStyle = `rgba(217, 130, 43, ${pulse})`;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(target.x - 17, target.y - 17, 34, 34);
    ctx.restore();
  }

  private drawGuideSpotlight(
    ctx: CanvasRenderingContext2D,
    spot: { x: number; y: number; w: number; h: number } | null | undefined,
    timeSec: number
  ): void {
    if (!spot) return;
    const pad = 4 + Math.sin(timeSec * 5) * 2.5;
    const left = spot.x - spot.w / 2 - pad;
    const top = spot.y - spot.h / 2 - pad;
    const w = spot.w + pad * 2;
    const h = spot.h + pad * 2;
    const corner = Math.min(14, Math.min(w, h) * 0.28);

    ctx.save();
    ctx.fillStyle = 'rgba(217, 130, 43, 0.08)';
    ctx.fillRect(left, top, w, h);

    ctx.strokeStyle = 'rgba(217, 130, 43, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(left, top, w, h);
    ctx.setLineDash([]);

    // Crisp corner brackets
    ctx.strokeStyle = '#ffd48a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(left, top + corner);
    ctx.lineTo(left, top);
    ctx.lineTo(left + corner, top);
    // Top-right
    ctx.moveTo(left + w - corner, top);
    ctx.lineTo(left + w, top);
    ctx.lineTo(left + w, top + corner);
    // Bottom-right
    ctx.moveTo(left + w, top + h - corner);
    ctx.lineTo(left + w, top + h);
    ctx.lineTo(left + w - corner, top + h);
    // Bottom-left
    ctx.moveTo(left + corner, top + h);
    ctx.lineTo(left, top + h);
    ctx.lineTo(left, top + h - corner);
    ctx.stroke();
    ctx.restore();
  }

  private drawWaypointBeacon(
    ctx: CanvasRenderingContext2D,
    wp: { label: string; x: number; y: number; color: string } | null | undefined,
    timeSec: number
  ): void {
    if (!wp) return;
    const pulse = (timeSec * 1.8) % 1;
    const r = 12 + pulse * 26;
    ctx.save();
    ctx.strokeStyle = wp.color;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(wp.x - r, wp.y - r, r * 2, r * 2);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = wp.color;
    ctx.fillRect(wp.x - 4, wp.y - 4, 8, 8);
    ctx.restore();
  }

  private getGpsRoute(state: RenderContextState): { points: Array<{ x: number; y: number }>; meters: number } {
    const wp = state.activeWaypoint;
    if (!wp) {
      this.gpsCacheKey = '';
      this.gpsRoutePoints = [];
      return { points: [], meters: 0 };
    }

    const ptx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(state.player.x / TILE_SIZE)));
    const pty = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(state.player.y / TILE_SIZE)));
    const gtx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(wp.x / TILE_SIZE)));
    const gty = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(wp.y / TILE_SIZE)));

    const key = `${ptx},${pty}->${gtx},${gty}`;
    if (key !== this.gpsCacheKey) {
      this.gpsCacheKey = key;
      this.gpsRoutePoints = findPath(
        state.map.solid,
        TILE_SIZE,
        { x: state.player.x, y: state.player.y },
        { x: wp.x, y: wp.y }
      );
    }

    const points: Array<{ x: number; y: number }> = [
      { x: state.player.x, y: state.player.y },
      ...this.gpsRoutePoints,
    ];
    if (points.length === 1 || Math.hypot(points[points.length - 1].x - wp.x, points[points.length - 1].y - wp.y) > 12) {
      points.push({ x: wp.x, y: wp.y });
    }

    let pxDist = 0;
    for (let i = 1; i < points.length; i++) {
      pxDist += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return { points, meters: Math.max(1, Math.round(pxDist / 24)) };
  }

  private drawGpsRoute(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const wp = state.activeWaypoint;
    if (!wp) return;
    const { points } = this.getGpsRoute(state);
    if (points.length < 2) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
    };

    tracePath();
    ctx.strokeStyle = wp.color;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 7;
    ctx.stroke();

    tracePath();
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -state.timeSec * 30;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = 0.92;
    ctx.lineWidth = 1.8;
    let carry = 44;
    for (let i = 1; i < points.length; i++) {
      const x1 = points[i - 1].x;
      const y1 = points[i - 1].y;
      const x2 = points[i].x;
      const y2 = points[i].y;
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen < 1) continue;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      let d = carry;
      while (d < segLen - 16) {
        const px = x1 + ((x2 - x1) * d) / segLen;
        const py = y1 + ((y2 - y1) * d) / segLen;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-3.5, -3.5);
        ctx.lineTo(2, 0);
        ctx.lineTo(-3.5, 3.5);
        ctx.stroke();
        ctx.restore();
        d += 96;
      }
      carry = Math.max(24, d - segLen);
    }

    ctx.restore();
  }

  private renderWaypointPointer(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    state: RenderContextState
  ): void {
    const wp = state.activeWaypoint;
    if (!wp) {
      this.waypointCancelRect = null;
      return;
    }

    const { meters } = this.getGpsRoute(state);
    const dx = wp.x - state.player.x;
    const dy = wp.y - state.player.y;
    const sx = (wp.x - state.cameraX) * state.zoom + viewW / 2;
    const sy = (wp.y - state.cameraY) * state.zoom + viewH / 2;

    const labelText = wp.label;
    const distText = `${meters}m`;
    ctx.save();
    ctx.font = "600 11.5px 'Baloo 2', 'Nunito', sans-serif";
    const lw = Math.ceil(ctx.measureText(labelText).width);
    ctx.font = "700 11px 'Consolas', 'Segoe UI', monospace";
    const dw = Math.ceil(ctx.measureText(distText).width);

    const boxW = lw + dw + 64;
    const boxH = 26;
    const marginX = Math.ceil(boxW / 2) + 12;
    const marginTop = 86;
    const marginBot = 96;
    let clampedX = Math.max(marginX, Math.min(viewW - marginX, sx));
    let clampedY = Math.max(marginTop, Math.min(viewH - marginBot, sy - 22));

    if (clampedX + boxW / 2 > viewW - 186 && clampedY - boxH / 2 < 194) {
      clampedY = 204;
    }

    const angle = Math.atan2(dy, dx);
    const bx = Math.round(clampedX - boxW / 2);
    const by = Math.round(clampedY - boxH / 2);

    // Cheap offset drop shadow (no shadowBlur, iOS 15 safe!)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    this.roundRectPath(ctx, bx, by + 2, boxW, boxH, 8);
    ctx.fill();

    ctx.fillStyle = 'rgba(18, 25, 36, 0.94)';
    this.roundRectPath(ctx, bx, by, boxW, boxH, 8);
    ctx.fill();
    ctx.strokeStyle = wp.color;
    ctx.lineWidth = 1.4;
    this.roundRectPath(ctx, bx + 0.5, by + 0.5, boxW - 1, boxH - 1, 8);
    ctx.stroke();

    // Directional arrow
    ctx.save();
    ctx.translate(bx + 14, by + boxH / 2);
    ctx.rotate(angle);
    ctx.fillStyle = wp.color;
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-3.5, -3.8);
    ctx.lineTo(-1.8, 0);
    ctx.lineTo(-3.5, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.font = "600 11.5px 'Baloo 2', 'Nunito', sans-serif";
    ctx.fillStyle = '#f1f5f9';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, bx + 27, by + boxH / 2 + 0.5);

    const chipX = bx + 32 + lw;
    ctx.font = "700 11px 'Consolas', 'Segoe UI', monospace";
    ctx.fillStyle = wp.color;
    ctx.fillText(distText, chipX, by + boxH / 2 + 0.5);

    // Clickable cancel (×) button
    const closeCx = bx + boxW - 13;
    const closeCy = by + boxH / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.arc(closeCx, closeCy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9aa7b6';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(closeCx - 3, closeCy - 3);
    ctx.lineTo(closeCx + 3, closeCy + 3);
    ctx.moveTo(closeCx + 3, closeCy - 3);
    ctx.lineTo(closeCx - 3, closeCy + 3);
    ctx.stroke();
    this.waypointCancelRect = { x: closeCx - 11, y: by - 2, w: 24, h: boxH + 4 };
    ctx.restore();
  }

  private drawNightLighting(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    let darkness = 0;
    if (state.gameMinutes > 1080) {
      darkness = Math.min(0.54, ((state.gameMinutes - 1080) / 180) * 0.54);
    } else if (state.gameMinutes < 540) {
      darkness = ((540 - state.gameMinutes) / 60) * 0.18;
    }
    if (darkness <= 0.02) return;

    ctx.save();
    ctx.fillStyle = `rgba(6, 10, 18, ${darkness})`;
    ctx.fillRect(
      minCol * TILE_SIZE,
      minRow * TILE_SIZE,
      (maxCol - minCol + 1) * TILE_SIZE,
      (maxRow - minRow + 1) * TILE_SIZE
    );

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, darkness * 0.65);
    for (const p of state.map.props) {
      if (p.kind !== 'LAMP') continue;
      if (p.tx + 3 < minCol || p.tx - 3 > maxCol || p.ty + 3 < minRow || p.ty - 3 > maxRow) continue;
      const lx = p.tx * TILE_SIZE + 16;
      const ly = p.ty * TILE_SIZE + 16;
      ctx.drawImage(this.lampGlowSprite, lx - 88, ly - 88, 176, 176);
    }
    ctx.globalAlpha = Math.min(1, darkness * 0.42);
    for (const plot of state.plots) {
      if (!plot.ownerId) continue;
      if (plot.x + plot.w + 4 < minCol || plot.x - 4 > maxCol || plot.y + plot.h + 4 < minRow || plot.y - 4 > maxRow) {
        continue;
      }
      const cx = (plot.x + plot.w / 2) * TILE_SIZE;
      const cy = (plot.y + plot.h / 2) * TILE_SIZE;
      const rad = plot.w * 24;
      ctx.drawImage(this.plotGlowSprite, cx - rad, cy - rad, rad * 2, rad * 2);
    }
    ctx.restore();
  }

  // Native 1:1 Screen-Space Typography: razor-sharp at ANY zoom or Windows DPI scale!
  private renderScreenSpaceTags(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const t of tags) {
      const sx = Math.round((t.wx - state.cameraX) * state.zoom + viewW / 2);
      const sy = Math.round((t.wy - state.cameraY) * state.zoom + viewH / 2);
      if (sx < -140 || sx > viewW + 140 || sy < -40 || sy > viewH + 40) continue;

      const isSign = t.size === 'sign';
      const isMd = t.size === 'md';
      const sizeKey = isSign ? 's' : isMd ? 'm' : 'n';
      ctx.font = isSign
        ? "700 12.5px 'Baloo 2', 'Nunito', sans-serif"
        : isMd
          ? "600 12px 'Baloo 2', 'Nunito', sans-serif"
          : "600 11.5px 'Baloo 2', 'Nunito', sans-serif";

      const padX = isSign ? 11 : 8;
      const h = isSign ? 22 : isMd ? 20 : 17;
      const cacheKey = `${sizeKey}|${t.text}`;
      let measured = this.tagWidthCache.get(cacheKey);
      if (measured === undefined) {
        measured = ctx.measureText(t.text).width;
        if (this.tagWidthCache.size >= 400) this.tagWidthCache.clear();
        this.tagWidthCache.set(cacheKey, measured);
      }
      const w = Math.max(t.minWidth ?? 0, Math.ceil(measured + padX * 2));
      const left = Math.round(sx - w / 2);
      const top = Math.round(sy - h / 2);

      // Soft rounded game tag plate with cheap offset shadow (no shadowBlur, iOS 15 safe!)
      const rad = isSign ? 8 : isMd ? 7 : 6;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      this.roundRectPath(ctx, left, top + 2, w, h, rad);
      ctx.fill();

      ctx.fillStyle = t.bg ?? 'rgba(18, 25, 36, 0.92)';
      this.roundRectPath(ctx, left, top, w, h, rad);
      ctx.fill();

      ctx.strokeStyle = isSign ? t.accent : 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = isSign ? 1.5 : 1;
      this.roundRectPath(ctx, left + 0.5, top + 0.5, w - 1, h - 1, rad);
      ctx.stroke();

      ctx.fillStyle = t.accent;
      this.roundRectPath(ctx, left + 4, top + Math.round(h / 2 - 3), 6, 6, 3);
      ctx.fill();

      // Crisp native text shifted slightly right for dot balance
      ctx.fillStyle = t.textColor ?? '#f1f5f9';
      ctx.fillText(t.text, sx + 4, top + h / 2 + 0.5);
    }

    ctx.restore();
  }

  public renderMinimap(
    ctx: CanvasRenderingContext2D,
    cssW: number,
    cssH: number,
    dpr: number,
    state: RenderContextState
  ): void {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0e1318';
    ctx.fillRect(0, 0, cssW, cssH);
    const sx = cssW / WORLD_WIDTH;
    const sy = cssH / WORLD_HEIGHT;

    ctx.fillStyle = '#252b34';
    ctx.fillRect(0, 12 * TILE_SIZE * sy, cssW, 3 * TILE_SIZE * sy);
    ctx.fillRect(0, 25 * TILE_SIZE * sy, cssW, 3 * TILE_SIZE * sy);
    ctx.fillRect(0, 38 * TILE_SIZE * sy, cssW, 3 * TILE_SIZE * sy);
    ctx.fillRect(43 * TILE_SIZE * sx, 0, 3 * TILE_SIZE * sx, cssH);

    for (const plot of state.plots) {
      ctx.fillStyle = plot.isPlayerOwned ? '#d9822b' : plot.ownerId ? '#2ea043' : '#475569';
      ctx.fillRect(
        plot.x * TILE_SIZE * sx,
        plot.y * TILE_SIZE * sy,
        plot.w * TILE_SIZE * sx,
        plot.h * TILE_SIZE * sy
      );
    }

    const ws = MAP_ZONES.find((z) => z.id === 'WHOLESALE')!;
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(ws.x * TILE_SIZE * sx, ws.y * TILE_SIZE * sy, ws.w * TILE_SIZE * sx, ws.h * TILE_SIZE * sy);

    const bank = MAP_ZONES.find((z) => z.id === 'BANK');
    if (bank) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bank.x * TILE_SIZE * sx, bank.y * TILE_SIZE * sy, bank.w * TILE_SIZE * sx, bank.h * TILE_SIZE * sy);
    }

    const alley = MAP_ZONES.find((z) => z.id === 'BACK_ALLEY');
    if (alley && state.shadyActive) {
      ctx.fillStyle = '#f87171';
      ctx.fillRect(
        (alley.x + alley.w / 2) * TILE_SIZE * sx - 3,
        (alley.y + alley.h / 2) * TILE_SIZE * sy - 3,
        6,
        6
      );
    }

    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (park) {
      ctx.fillStyle = '#1f6f3d';
      ctx.fillRect(
        park.x * TILE_SIZE * sx,
        park.y * TILE_SIZE * sy,
        park.w * TILE_SIZE * sx,
        park.h * TILE_SIZE * sy
      );
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        park.x * TILE_SIZE * sx,
        park.y * TILE_SIZE * sy,
        park.w * TILE_SIZE * sx,
        park.h * TILE_SIZE * sy
      );
      const aq = this.cachedAquaparkProp;
      if (aq) {
        const g = getAquaparkSlideGeometry(aq.tx, aq.ty);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(g.poolX * sx, g.poolY * sy, g.poolW * sx, g.poolH * sy);
      }
    }

    for (const rp of state.remotePlayers) {
      ctx.fillStyle = rp.isBot ? '#94a3b8' : '#2ea043';
      ctx.fillRect(rp.x * sx - 1.5, rp.y * sy - 1.5, 3, 3);
    }

    for (const cop of state.policeOfficers ?? []) {
      const flash = Math.floor(state.timeSec * 4) % 2 === 0;
      ctx.save();
      ctx.fillStyle = cop.alertTimer > 0 ? (flash ? '#ef4444' : '#3b82f6') : '#38bdf8';
      ctx.beginPath();
      ctx.arc(cop.x * sx, cop.y * sy, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e12';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    for (const thief of state.saboteurs ?? []) {
      const ownerPlot = state.plots.find((p) => p.plotId === thief.plotId);
      if (!ownerPlot?.hasDetector && thief.state === 'FLEEING') continue;
      const flash = Math.floor(state.timeSec * 6) % 2 === 0;
      ctx.save();
      ctx.fillStyle = flash ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(thief.x * sx, thief.y * sy, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (state.activeWaypoint) {
      const wp = state.activeWaypoint;
      const { points } = this.getGpsRoute(state);
      if (points.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(points[0].x * sx, points[0].y * sy);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x * sx, points[i].y * sy);
        }
        ctx.strokeStyle = wp.color;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.lineDashOffset = -state.timeSec * 12;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      const wx = wp.x * sx;
      const wy = wp.y * sy;
      const pulse = (state.timeSec * 1.4) % 1;
      ctx.save();
      ctx.strokeStyle = wp.color;
      ctx.globalAlpha = (1 - pulse) * 0.9;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(wx, wy, 3 + pulse * 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = wp.color;
      ctx.beginPath();
      ctx.arc(wx, wy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e12';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(state.player.x * sx - 2.5, state.player.y * sy - 2.5, 5, 5);
    ctx.restore();
  }
}
