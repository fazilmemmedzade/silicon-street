import {
  DISTRICT_LABELS_AZ,
  MAP_COLS,
  MAP_ROWS,
  MAP_ZONES,
  NeighborhoodMapData,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getShopFurniture,
} from '../data/neighborhoodMap';
import { getSpec } from '../data/hardwareCatalog';
import { getPlayerSkin } from '../data/cosmeticsCatalog';
import { censorProfanity } from '../systems/ProfanityFilter';
import { soundEngine } from '../audio/SoundEngine';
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
  guideSpotlight?: { x: number; y: number; w: number; h: number } | null;
  activeWaypoint?: { label: string; x: number; y: number; color: string } | null;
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
}

export class WorldRenderer {
  private atlas: SpriteAtlas;
  private trafficCars: TrafficCarState[] = [];
  private lastTrafficTime = -1;
  private gpsCacheKey = '';
  private gpsRoutePoints: Array<{ x: number; y: number }> = [];
  private waypointCancelRect: { x: number; y: number; w: number; h: number } | null = null;

  constructor() {
    this.atlas = new SpriteAtlas();
    const specs: Array<Omit<TrafficCarState, 'curSpeed' | 'braking'>> = [
      { x: 180, y: 12.48 * TILE_SIZE, dir: 1, maxSpeed: 68, color: '#3b82f6', isVan: false },
      { x: 1480, y: 12.48 * TILE_SIZE, dir: 1, maxSpeed: 68, color: '#cbd5e1', isVan: false },
      { x: 640, y: 13.78 * TILE_SIZE, dir: -1, maxSpeed: 56, color: '#d9822b', isVan: true },
      { x: 1960, y: 13.82 * TILE_SIZE, dir: -1, maxSpeed: 56, color: '#64748b', isVan: false },
      { x: 310, y: 25.48 * TILE_SIZE, dir: 1, maxSpeed: 76, color: '#e2e8f0', isVan: false },
      { x: 1620, y: 25.48 * TILE_SIZE, dir: 1, maxSpeed: 76, color: '#38bdf8', isVan: false },
      { x: 1120, y: 26.82 * TILE_SIZE, dir: -1, maxSpeed: 64, color: '#2ea043', isVan: false },
      { x: 2240, y: 26.78 * TILE_SIZE, dir: -1, maxSpeed: 64, color: '#f59e0b', isVan: true },
      { x: 900, y: 38.45 * TILE_SIZE, dir: 1, maxSpeed: 60, color: '#94a3b8', isVan: true },
      { x: 2150, y: 38.48 * TILE_SIZE, dir: 1, maxSpeed: 60, color: '#22c55e', isVan: false },
      { x: 180, y: 39.82 * TILE_SIZE, dir: -1, maxSpeed: 72, color: '#ef4444', isVan: false },
      { x: 1460, y: 39.82 * TILE_SIZE, dir: -1, maxSpeed: 72, color: '#a855f7', isVan: false },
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
    // Pull the patrol car onto the nearest road lane near the player if it's far away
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
      best.y = nearestLaneY;
      const offsetDir = best.dir > 0 ? -150 : 150;
      best.x = Math.max(40, Math.min(WORLD_WIDTH - 90, px + offsetDir));
      best.curSpeed = 0;
      best.braking = true;
    }
    return { x: best.x + 24, y: best.y + (py < best.y ? -8 : 28) };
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
    // High-quality interpolation for 4x HiDPI downsampled sprites & crisp subpixel geometry
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(0, 0, viewW, viewH);

    // World Camera Transform
    ctx.save();
    ctx.translate(viewW / 2, viewH / 2);
    ctx.scale(state.zoom, state.zoom);
    ctx.translate(-state.cameraX, -state.cameraY);

    // Subtle finished perimeter outside map bounds so camera lock never breaks at edges
    ctx.fillStyle = '#121820';
    ctx.fillRect(-1200, -1200, WORLD_WIDTH + 2400, WORLD_HEIGHT + 2400);
    ctx.strokeStyle = '#2b3644';
    ctx.lineWidth = 4;
    ctx.strokeRect(-2, -2, WORLD_WIDTH + 4, WORLD_HEIGHT + 4);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    ctx.clip();

    const halfW = viewW / (2 * state.zoom) + TILE_SIZE * 2;
    const halfH = viewH / (2 * state.zoom) + TILE_SIZE * 2;
    const minCol = Math.max(0, Math.floor((state.cameraX - halfW) / TILE_SIZE));
    const maxCol = Math.min(MAP_COLS - 1, Math.ceil((state.cameraX + halfW) / TILE_SIZE));
    const minRow = Math.max(0, Math.floor((state.cameraY - halfH) / TILE_SIZE));
    const maxRow = Math.min(MAP_ROWS - 1, Math.ceil((state.cameraY + halfH) / TILE_SIZE));

    this.drawTiles(ctx, state, minCol, maxCol, minRow, maxRow);
    this.drawParkZone(ctx, state, tags);
    this.drawRoadCurbsAndMarkings(ctx, state);
    this.drawDistrictAtmosphere(ctx, state);
    this.drawShopInteriors(ctx, state, tags);
    this.drawWholesaleInterior(ctx, tags);
    this.drawProps(ctx, state, tags);
    this.drawGpsRoute(ctx, state);
    this.drawEntities(ctx, state, tags);
    this.drawShopRoofs(ctx, state, tags);
    this.collectZoneSigns(state, tags);
    this.drawInteractHighlight(ctx, state.interactTarget, state.timeSec);
    this.drawGuideSpotlight(ctx, state.guideSpotlight, state.timeSec);
    this.drawWaypointBeacon(ctx, state.activeWaypoint, state.timeSec);
    this.drawNightLighting(ctx, state);
    this.drawAmbientMotes(ctx, state);
    this.drawAtmosphereRain(ctx, state);

    ctx.restore(); // exit map clip
    ctx.restore(); // exit zoomed world transform -> back to crisp 1:1 CSS/DPR screen space!

    // Render all world signs, nameplates, and price tags at native 1:1 Retina screen pixels (ZERO blur!)
    this.renderScreenSpaceTags(ctx, viewW, viewH, state, tags);
    this.renderWaypointPointer(ctx, viewW, viewH, state);

    ctx.restore();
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

  private drawTiles(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    for (let ry = minRow; ry <= maxRow; ry++) {
      for (let rx = minCol; rx <= maxCol; rx++) {
        const t = state.map.tiles[ry][rx];
        const px = rx * TILE_SIZE;
        const py = ry * TILE_SIZE;
        switch (t) {
          case 0:
            this.drawHiSprite(ctx, this.atlas.tiles.grass, px, py);
            break;
          case 1:
            this.drawHiSprite(ctx, this.atlas.tiles.asphalt, px, py);
            break;
          case 2:
            this.drawHiSprite(ctx, this.atlas.tiles.sidewalk, px, py);
            break;
          case 3:
            ctx.fillStyle = '#2b3440';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#3d4959';
            ctx.fillRect(px, py, TILE_SIZE, 3);
            ctx.fillStyle = '#181d24';
            ctx.fillRect(px, py + TILE_SIZE - 4, TILE_SIZE, 4);
            break;
          case 4:
            ctx.fillStyle = '#26211c';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            break;
          case 5:
            this.drawHiSprite(ctx, this.atlas.tiles.glass, px, py);
            break;
          case 6:
            this.drawHiSprite(ctx, this.atlas.tiles.door, px, py);
            break;
          case 7:
            this.drawHiSprite(ctx, this.atlas.tiles.crosswalk, px, py);
            break;
          case 8:
            this.drawHiSprite(ctx, this.atlas.tiles.wholesale, px, py);
            break;
          case 9:
            this.drawHiSprite(ctx, this.atlas.tiles.plaza, px, py);
            break;
          case 10:
            this.drawHiSprite(ctx, this.atlas.tiles.alley, px, py);
            break;
        }
      }
    }
  }

  private drawRoadCurbsAndMarkings(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    // Stone curbs bordering horizontal asphalt avenues (skip vertical road intersection cols 43..45)
    ctx.fillStyle = '#737d8a';
    const hRoadRows = [12, 25, 38];
    const leftW = 43 * TILE_SIZE;
    const rightX = 46 * TILE_SIZE;
    const rightW = WORLD_WIDTH - rightX;
    for (const r of hRoadRows) {
      ctx.fillRect(0, r * TILE_SIZE - 2, leftW, 2.5);
      ctx.fillRect(rightX, r * TILE_SIZE - 2, rightW, 2.5);
      ctx.fillRect(0, (r + 3) * TILE_SIZE - 0.5, leftW, 2.5);
      ctx.fillRect(rightX, (r + 3) * TILE_SIZE - 0.5, rightW, 2.5);
    }

    // Center dashed lane dividers (strictly skip crosswalks & intersections)
    ctx.fillStyle = '#cfa846';
    for (let x = 18; x + 24 < WORLD_WIDTH; x += 48) {
      const c1 = Math.floor(x / TILE_SIZE);
      const c2 = Math.floor((x + 24) / TILE_SIZE);
      if ((c1 >= 43 && c1 <= 45) || (c2 >= 43 && c2 <= 45)) continue;
      if (c1 <= 2 || c2 <= 2) continue;
      for (const r of hRoadRows) {
        const t1 = state.map.tiles[r + 1]?.[c1];
        const t2 = state.map.tiles[r + 1]?.[c2];
        if (t1 === 1 && t2 === 1) {
          ctx.fillRect(x, (r + 1.5) * TILE_SIZE - 1.2, 24, 2.4);
        }
      }
    }
    for (let y = 16; y + 24 <= WORLD_HEIGHT; y += 48) {
      const r1 = Math.floor(y / TILE_SIZE);
      const r2 = Math.floor((y + 24) / TILE_SIZE);
      const inHoriz =
        (r1 >= 12 && r1 <= 14) ||
        (r2 >= 12 && r2 <= 14) ||
        (r1 >= 25 && r1 <= 27) ||
        (r2 >= 25 && r2 <= 27) ||
        (r1 >= 38 && r1 <= 40) ||
        (r2 >= 38 && r2 <= 40);
      if (inHoriz) continue;
      if (state.map.tiles[r1]?.[44] === 1 && state.map.tiles[r2]?.[44] === 1) {
        ctx.fillRect(44.5 * TILE_SIZE - 1.2, y, 2.4, 24);
      }
    }

    // Subtle roadside storm drain grates (only on asphalt, clear of crosswalks)
    ctx.fillStyle = '#141920';
    for (let x = 11 * TILE_SIZE; x < WORLD_WIDTH - 4 * TILE_SIZE; x += 14 * TILE_SIZE) {
      const col = Math.floor(x / TILE_SIZE);
      if (col >= 43 && col <= 45) continue;
      for (const ry of hRoadRows) {
        if (state.map.tiles[ry]?.[col] !== 1) continue;
        const gy = ry * TILE_SIZE + 3;
        ctx.fillRect(x, gy, 18, 6);
        ctx.fillStyle = '#2d3744';
        ctx.fillRect(x + 2, gy + 1, 2, 4);
        ctx.fillRect(x + 7, gy + 1, 2, 4);
        ctx.fillRect(x + 12, gy + 1, 2, 4);
        ctx.fillStyle = '#141920';
      }
    }
  }

  private drawDistrictAtmosphere(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    // 1. Mərkəzi Prospekt — warm granite promenade accent
    ctx.fillStyle = 'rgba(217, 130, 43, 0.045)';
    ctx.fillRect(0, 15 * TILE_SIZE, 43 * TILE_SIZE, 10 * TILE_SIZE);

    // 2. Gömrük Meydanı — industrial terminal hazard border
    const customs = MAP_ZONES.find((z) => z.id === 'CUSTOMS');
    if (customs) {
      const cx = customs.x * TILE_SIZE;
      const cy = customs.y * TILE_SIZE;
      const cw = customs.w * TILE_SIZE;
      ctx.fillStyle = 'rgba(245, 184, 46, 0.14)';
      for (let sx = cx + 8; sx < cx + cw - 16; sx += 24) {
        ctx.fillRect(sx, cy + 2, 12, 3);
      }
    }

    // 3. Arxa Küçə — dark wet-asphalt sheen & flickering 20:00+ neon sign
    const alley = MAP_ZONES.find((z) => z.id === 'BACK_ALLEY');
    if (alley) {
      const ax = alley.x * TILE_SIZE;
      const ay = alley.y * TILE_SIZE;
      const aw = alley.w * TILE_SIZE;
      const ah = alley.h * TILE_SIZE;
      ctx.fillStyle = 'rgba(8, 11, 16, 0.24)';
      ctx.fillRect(ax, ay, aw, ah);
      // Subtle wet puddles
      ctx.fillStyle = state.shadyActive ? 'rgba(218, 54, 51, 0.12)' : 'rgba(100, 116, 139, 0.12)';
      ctx.beginPath();
      ctx.ellipse(ax + 78, ay + 96, 22, 9, 0.2, 0, Math.PI * 2);
      ctx.ellipse(ax + 210, ay + 150, 26, 11, -0.15, 0, Math.PI * 2);
      ctx.fill();

      if (state.shadyActive) {
        const flicker = Math.sin(state.timeSec * 13) > -0.65 ? 0.85 : 0.25;
        ctx.save();
        ctx.globalAlpha = flicker;
        ctx.fillStyle = '#da3633';
        ctx.fillRect(ax + 10, ay + 6, 48, 5);
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(ax + aw - 58, ay + 6, 48, 5);
        ctx.restore();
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

    const spanX = WORLD_WIDTH + 180;
    for (const car of this.trafficCars) {
      const w = car.isVan ? 60 : 48;
      const h = car.isVan ? 24 : 22;
      const carCenterY = car.y + h / 2;
      const frontX = car.dir > 0 ? car.x + w : car.x;

      let shouldBrake = false;
      for (const p of people) {
        if (Math.abs(p.y - carCenterY) > h / 2 + 12) continue;
        const ahead = (p.x - frontX) * car.dir;
        if (ahead >= -8 && ahead <= 76) {
          shouldBrake = true;
          break;
        }
      }

      // Also keep safe following distance from another car ahead in same lane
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
      if (!wasBraking && shouldBrake && car.curSpeed > 20) {
        const distToPlayer = Math.hypot(car.x + w / 2 - state.player.x, carCenterY - state.player.y);
        if (distToPlayer < 260) {
          soundEngine.carBrake();
        }
      }
      if (shouldBrake) {
        car.curSpeed = Math.max(0, car.curSpeed - 220 * dt);
      } else {
        car.curSpeed = Math.min(car.maxSpeed, car.curSpeed + 110 * dt);
      }

      car.x += car.dir * car.curSpeed * dt;
      if (car.dir > 0 && car.x > WORLD_WIDTH + 16) {
        car.x = -w - 16;
      } else if (car.dir < 0 && car.x < -w - 16) {
        car.x = WORLD_WIDTH + 16;
      }
      void spanX;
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

    // Subtle moving exhaust puffs
    if (car.curSpeed > 12) {
      const exhaustX = car.dir > 0 ? x - 3 : x + w + 3;
      for (let p = 0; p < 2; p++) {
        const phase = ((timeSec * 2.4 + p * 0.5 + car.y * 0.01) % 1);
        const px = exhaustX - car.dir * phase * 14;
        const py = y + h * 0.68 - phase * 4;
        ctx.save();
        ctx.fillStyle = `rgba(180, 195, 210, ${(1 - phase) * 0.2})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.8 + phase * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(x + 2, y + 3, w, h);

    // Wheels
    ctx.fillStyle = '#090b0f';
    ctx.fillRect(x + 7, y - 1.5, 9, 2);
    ctx.fillRect(x + w - 16, y - 1.5, 9, 2);
    ctx.fillRect(x + 7, y + h - 0.5, 9, 2);
    ctx.fillRect(x + w - 16, y + h - 0.5, 9, 2);

    // Car body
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

    // Subtle roof highlight
    if (!car.isPolice) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(x + 4, y + 2, w - 8, 3);
    }

    // Cabin / windshield
    ctx.fillStyle = '#141c26';
    const cabX = car.isVan ? (car.dir > 0 ? x + w - 19 : x + 4) : x + 11;
    const cabW = car.isVan ? 14 : w - 22;
    ctx.fillRect(cabX, y + 3.5, cabW, h - 7);
    ctx.fillStyle = 'rgba(148, 197, 255, 0.25)';
    ctx.fillRect(car.dir > 0 ? cabX + cabW - 3 : cabX + 1, y + 4.5, 2, h - 9);

    // Headlights & taillights (glow bright red when braking for a player/NPC!)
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

  private drawAtmosphereRain(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    // Smooth evening/night drizzle fade-in around 20:00 and fade-out around 06:30
    let rainAlpha = 0;
    if (state.gameMinutes >= 1180) {
      rainAlpha = Math.min(1, (state.gameMinutes - 1180) / 40);
    } else if (state.gameMinutes < 390) {
      rainAlpha = Math.min(1, Math.max(0, (390 - state.gameMinutes) / 40));
    }
    if (rainAlpha <= 0.02) return;
    const minX = state.cameraX - 720;
    const minY = state.cameraY - 460;
    ctx.save();
    ctx.strokeStyle = `rgba(148, 197, 255, ${(0.22 * rainAlpha).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 42; i++) {
      const rx = minX + ((i * 173 + state.timeSec * 140) % 1440);
      const ry = minY + ((i * 97 + state.timeSec * 360) % 920);
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 11);
    }
    ctx.stroke();
    ctx.restore();
  }

  private collectZoneSigns(state: RenderContextState, tags: ScreenTag[]): void {
    // Placed cleanly away from streetlamp posts so nothing overlaps
    tags.push({
      wx: 20 * TILE_SIZE,
      wy: 11.2 * TILE_SIZE,
      text: DISTRICT_LABELS_AZ.USTALAR_DONGESI,
      accent: '#6c8299',
      size: 'md',
    });
    tags.push({
      wx: 20 * TILE_SIZE,
      wy: 15.85 * TILE_SIZE,
      text: DISTRICT_LABELS_AZ.MERKEZI_PROSPEKT,
      accent: '#d9822b',
      size: 'md',
    });
    tags.push({
      wx: 8 * TILE_SIZE,
      wy: 42.1 * TILE_SIZE,
      text: state.shadyActive ? 'Arxa Küçə · AÇIQ' : 'Arxa Küçə · 20:00',
      accent: state.shadyActive ? '#da3633' : '#526578',
      size: 'md',
    });
    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (park) {
      tags.push({
        wx: (park.x + park.w / 2) * TILE_SIZE,
        wy: park.y * TILE_SIZE - 10,
        text: 'MƏHƏLLƏ PARKI',
        accent: '#2ea043',
        size: 'sign',
      });
    }
  }

  private drawParkZone(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (!park) return;
    const x = park.x * TILE_SIZE;
    const y = park.y * TILE_SIZE;
    const w = park.w * TILE_SIZE;
    const h = park.h * TILE_SIZE;

    // Natural textured park grass
    const grassSpr = this.atlas.tiles.grass;
    for (let ry = park.y; ry < park.y + park.h; ry++) {
      for (let rx = park.x; rx < park.x + park.w; rx++) {
        this.drawHiSprite(ctx, grassSpr, rx * TILE_SIZE, ry * TILE_SIZE, 1, 1);
      }
    }

    // Cobblestone cross pathways leading to center fountain
    const vPathX = (park.x + 4) * TILE_SIZE;
    const hPathY = (park.y + 3) * TILE_SIZE;
    ctx.fillStyle = '#3f4752';
    ctx.fillRect(vPathX, y + 2, TILE_SIZE * 2, h - 4);
    ctx.fillRect(x + 2, hPathY, w - 4, TILE_SIZE);
    // Individual stone paver seams
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let py = y + 6; py < y + h - 8; py += 16) {
      ctx.fillRect(vPathX + 4, py, TILE_SIZE - 6, 12);
      ctx.fillRect(vPathX + TILE_SIZE + 2, py, TILE_SIZE - 6, 12);
    }
    for (let px = x + 6; px < x + w - 8; px += 16) {
      ctx.fillRect(px, hPathY + 4, 12, TILE_SIZE - 8);
    }
    ctx.strokeStyle = '#647080';
    ctx.lineWidth = 1;
    ctx.strokeRect(vPathX + 0.5, y + 2.5, TILE_SIZE * 2 - 1, h - 5);

    // Stone perimeter curb with top/bottom entrances
    ctx.fillStyle = '#737d8a';
    ctx.fillRect(x, y, TILE_SIZE * 4, 5);
    ctx.fillRect(x + TILE_SIZE * 6, y, TILE_SIZE * 4, 5);
    ctx.fillRect(x, y + h - 5, TILE_SIZE * 4, 5);
    ctx.fillRect(x + TILE_SIZE * 6, y + h - 5, TILE_SIZE * 4, 5);
    ctx.fillRect(x, y, 5, h);
    ctx.fillRect(x + w - 5, y, 5, h);

    // Lush corner & pathway flowerbeds with wooden planters
    const beds: Array<[number, number, string, string]> = [
      [x + 12, y + 12, '#f43f5e', '#fbbf24'],
      [x + w - 34, y + 12, '#fbbf24', '#f43f5e'],
      [x + 12, y + h - 22, '#38bdf8', '#a855f7'],
      [x + w - 34, y + h - 22, '#a855f7', '#38bdf8'],
    ];
    for (const [bx, by, col1, col2] of beds) {
      ctx.fillStyle = '#3b2b1d';
      ctx.fillRect(bx, by, 22, 10);
      ctx.fillStyle = '#166534';
      ctx.fillRect(bx + 2, by + 2, 18, 6);
      ctx.fillStyle = col1;
      ctx.fillRect(bx + 3, by + 3, 4, 4);
      ctx.fillRect(bx + 15, by + 3, 4, 4);
      ctx.fillStyle = col2;
      ctx.fillRect(bx + 9, by + 2, 4, 4);
    }

    // Detailed slatted oak & cast-iron benches beside the central path
    const benchSpots: Array<[number, number]> = [
      [vPathX - 30, hPathY - 30],
      [vPathX + TILE_SIZE * 2 - 4, hPathY - 30],
      [vPathX - 30, hPathY + TILE_SIZE + 2],
      [vPathX + TILE_SIZE * 2 - 4, hPathY + TILE_SIZE + 2],
    ];
    for (const [bx, by] of benchSpots) {
      this.drawHiSprite(ctx, this.atlas.props.BENCH, bx, by, 1.15, 1.15);
    }

    // Center multi-tier stone fountain (tx 28..29, ty 53)
    const f = state.map.props.find((p) => p.kind === 'FOUNTAIN');
    if (f) {
      const fx = (f.tx + 1) * TILE_SIZE;
      const fy = (f.ty + 0.5) * TILE_SIZE;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(fx, fy + 3, 30, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#6c7785';
      ctx.beginPath();
      ctx.ellipse(fx, fy, 28, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#154e7a';
      ctx.beginPath();
      ctx.ellipse(fx, fy, 23, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      const r1 = 4 + ((state.timeSec * 12) % 14);
      const r2 = 4 + (((state.timeSec * 12) + 7) % 14);
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(fx, fy, r1 * 1.4, r1 * 0.75, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(219, 234, 254, 0.45)';
      ctx.beginPath();
      ctx.ellipse(fx, fy, r2 * 1.4, r2 * 0.75, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Inner stone pedestal + animated water jet
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(fx, fy, 5, 0, Math.PI * 2);
      ctx.fill();
      const jetH = 5 + Math.abs(Math.sin(state.timeSec * 6.5)) * 5;
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(fx - 1.5, fy - jetH, 3, jetH);
    }

    // 4 interactive park attraction stalls (sharp industrial aesthetic)
    for (const p of state.map.props) {
      if (p.kind !== 'PARK_SPOT') continue;
      const sx = p.tx * TILE_SIZE;
      const sy = p.ty * TILE_SIZE;
      const id = p.parkActivityId;

      if (id === 'wheel') {
        // Spinning Prize Wheel booth
        ctx.fillStyle = '#1e252e';
        ctx.fillRect(sx - 2, sy + 6, 36, 24);
        ctx.strokeStyle = '#d9822b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx - 1.5, sy + 6.5, 35, 23);
        ctx.save();
        ctx.translate(sx + 16, sy + 14);
        ctx.rotate(state.timeSec * 1.6);
        const cols = ['#2ea043', '#d9822b', '#2f6fad', '#e6edf3'];
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = cols[i];
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 12, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        ctx.fillStyle = '#f2cc72';
        ctx.fillRect(sx + 14, sy, 4, 5);
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'ÇARX', accent: '#d9822b', size: 'sm' });
      } else if (id === 'arcade') {
        // Retro Arcade cabinet pair
        ctx.fillStyle = '#161b22';
        ctx.fillRect(sx, sy + 2, 32, 28);
        ctx.strokeStyle = '#2ea043';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 0.5, sy + 2.5, 31, 27);
        const blink = Math.floor(state.timeSec * 4) % 2 === 0;
        ctx.fillStyle = blink ? '#3fb950' : '#1f6feb';
        ctx.fillRect(sx + 4, sy + 6, 10, 9);
        ctx.fillStyle = blink ? '#d9822b' : '#f2cc72';
        ctx.fillRect(sx + 18, sy + 6, 10, 9);
        ctx.fillStyle = '#475569';
        ctx.fillRect(sx + 4, sy + 18, 24, 6);
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'ARKADA', accent: '#2ea043', size: 'sm' });
      } else if (id === 'cafe') {
        // Coffee & Tea kiosk
        ctx.fillStyle = '#2d231c';
        ctx.fillRect(sx - 2, sy + 4, 36, 26);
        ctx.fillStyle = '#b8682c';
        ctx.fillRect(sx - 2, sy + 4, 36, 8);
        ctx.fillStyle = '#f2cc72';
        ctx.fillRect(sx + 10, sy + 16, 12, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        const steam = (state.timeSec * 8) % 6;
        ctx.fillRect(sx + 13, sy + 10 - steam, 2, 4);
        ctx.fillRect(sx + 18, sy + 11 - steam, 2, 4);
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'KAFE', accent: '#c97b3e', size: 'sm' });
      } else if (id === 'shoot') {
        // Shooting gallery / Target range
        ctx.fillStyle = '#1b222c';
        ctx.fillRect(sx - 2, sy + 4, 36, 26);
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx - 1.5, sy + 4.5, 35, 25);
        ctx.fillStyle = '#e6edf3';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 17, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#da3633';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 17, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f2cc72';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 17, 2, 0, Math.PI * 2);
        ctx.fill();
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'TİR', accent: '#da3633', size: 'sm' });
      }
    }
  }

  private drawShopInteriors(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    for (const plot of state.plots) {
      // Skip expensive interior details if roof is completely closed
      const isVisibleInterior = plot.roofAlpha < 0.96;
      const showInteriorTags = plot.roofAlpha < 0.45;
      const px = plot.x * TILE_SIZE;
      const py = plot.y * TILE_SIZE;
      const pw = plot.w * TILE_SIZE;

      if (isVisibleInterior) {
        // Hardwood / architectural tile floor inside shop
        for (let ry = plot.y + 1; ry < plot.y + plot.h - 1; ry++) {
          for (let rx = plot.x + 1; rx < plot.x + plot.w - 1; rx++) {
            const fx = rx * TILE_SIZE;
            const fy = ry * TILE_SIZE;
            ctx.fillStyle = (rx + ry) % 2 === 0 ? plot.floorTone : '#23272f';
            ctx.fillRect(fx, fy, TILE_SIZE, TILE_SIZE);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(fx + 0.4, fy + 0.4, TILE_SIZE - 0.8, TILE_SIZE - 0.8);
          }
        }

        // Interior back wall header + copper accent trim (never cover a north-facing door!)
        const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
        if (doorAtBottom) {
          ctx.fillStyle = plot.wallColor;
          ctx.fillRect(px, py, pw, TILE_SIZE);
          ctx.fillStyle = plot.awningColor;
          ctx.fillRect(px, py + TILE_SIZE - 3.5, pw, 3.5);
        } else {
          const bottomY = py + (plot.h - 1) * TILE_SIZE;
          ctx.fillStyle = plot.wallColor;
          ctx.fillRect(px, bottomY, pw, TILE_SIZE);
          ctx.fillStyle = plot.awningColor;
          ctx.fillRect(px, bottomY, pw, 3.5);
        }

        // Clear threshold marker at door tile so the exit is always visible inside
        const dx = plot.doorTileX * TILE_SIZE;
        const dy = plot.doorTileY * TILE_SIZE;
        ctx.fillStyle = 'rgba(217, 130, 43, 0.16)';
        ctx.fillRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = plot.awningColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);

        const furniture = getShopFurniture(plot);
        for (const f of furniture) {
          const fx = f.tx * TILE_SIZE;
          const fy = f.ty * TILE_SIZE;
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

        // Hired active staff inside shop
        if (plot.isPlayerOwned || plot.isRivalBot) {
          const shopOff = Boolean(plot.isDisabled);
          if (!shopOff && plot.staff.cashier && !plot.disabledStaff?.cashier) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + 1.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 3.1 : plot.y + 2.1) * TILE_SIZE,
              'down',
              state.timeSec * 0.6,
              CHARACTER_PALETTES[1],
              0.92
            );
          }
          if (!shopOff && plot.staff.technician && !plot.disabledStaff?.technician) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + 2.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 2.1 : plot.y + plot.h - 2.1) * TILE_SIZE,
              'up',
              state.timeSec * 1.1,
              CHARACTER_PALETTES[2],
              0.92
            );
          }
          if (!shopOff && plot.staff.manager && !plot.disabledStaff?.manager) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + plot.w - 1.8) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 2.1 : plot.y + plot.h - 2.1) * TILE_SIZE,
              'down',
              state.timeSec * 0.4,
              CHARACTER_PALETTES[4],
              0.92
            );
          }
          if (!shopOff && plot.staff.stocker && !plot.disabledStaff?.stocker) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + plot.w - 2.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 3.2 : plot.y + 2.2) * TILE_SIZE,
              'left',
              state.timeSec * 0.85,
              CHARACTER_PALETTES[3],
              0.92
            );
          }
          if (!shopOff && plot.staff.assembler && !plot.disabledStaff?.assembler) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + 4.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 2.1 : plot.y + plot.h - 2.1) * TILE_SIZE,
              'up',
              state.timeSec * 1.25,
              CHARACTER_PALETTES[5],
              0.92
            );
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

  private drawWholesaleInterior(ctx: CanvasRenderingContext2D, tags: ScreenTag[]): void {
    const ws = MAP_ZONES[0];
    for (let rx = ws.x + 2; rx < ws.x + ws.w - 1; rx += 2) {
      this.drawHiSprite(ctx, this.atlas.furniture.STORAGE_CABINET, rx * TILE_SIZE, (ws.y + 1) * TILE_SIZE);
      this.drawHiSprite(ctx, this.atlas.furniture.STORAGE_CABINET, rx * TILE_SIZE, (ws.y + 5) * TILE_SIZE);
    }
    this.drawHiSprite(ctx, this.atlas.furniture.CASH_COUNTER, (ws.x + 4) * TILE_SIZE, (ws.y + 3) * TILE_SIZE);
    tags.push({
      wx: (ws.x + 4.5) * TILE_SIZE,
      wy: (ws.y + 2.85) * TILE_SIZE,
      text: 'TOPDAN MASA',
      accent: '#d9822b',
      size: 'sm',
    });
    tags.push({
      wx: (ws.x + ws.w / 2) * TILE_SIZE,
      wy: ws.y * TILE_SIZE - 8,
      text: 'TOPDAN ANBAR',
      accent: '#4b8bbe',
      size: 'sign',
    });
  }

  private drawProps(ctx: CanvasRenderingContext2D, state: RenderContextState, tags: ScreenTag[]): void {
    for (const p of state.map.props) {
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
          tags.push({
            wx: px + 16,
            wy: py - 18,
            text: p.label ?? 'GİZLİ SATICI',
            accent: '#da3633',
            size: 'sm',
          });
        }
        continue;
      }
      if (p.kind === 'PARK_SPOT' || p.kind === 'FOUNTAIN') {
        continue;
      }
      const spr = this.atlas.props[p.kind];
      if (spr) {
        if (p.kind === 'TREE') {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
          ctx.beginPath();
          ctx.ellipse(px + 16, py + 27, 13, 6, 0, 0, Math.PI * 2);
          ctx.fill();
          this.drawHiSprite(ctx, spr, px, py, 1, 1);
          continue;
        } else if (p.kind === 'BENCH') {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
          ctx.fillRect(px - 1, py + 25, 34, 6);
          this.drawHiSprite(ctx, spr, px - 4, py - 5, 1.25, 1.25);
          continue;
        } else if (p.kind === 'LAMP') {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
          ctx.fillRect(px + 4, py + 25, 24, 5);
        }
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

  private drawEntities(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    type DrawItem = { y: number; draw: () => void };
    const list: DrawItem[] = [];

    this.updateTrafficCars(state);
    const isNight = state.gameMinutes >= 1080 || state.gameMinutes < 420;
    const isPoliceEvening = state.gameMinutes >= 1140 || state.gameMinutes < 360;
    for (const car of this.trafficCars) {
      if (car.isPolice && !isPoliceEvening) continue;
      list.push({
        y: car.y + (car.isVan ? 24 : 22),
        draw: () => this.drawSingleTrafficCar(ctx, car, isNight, state.timeSec),
      });
    }

    // Ambient neighborhood strollers on sidewalks (purely visual street life)
    const strollerRoutes = [
      { y: 11.4 * TILE_SIZE, minX: 6 * TILE_SIZE, maxX: 40 * TILE_SIZE, speed: 24, phase: 0.1, pal: 1 },
      { y: 24.4 * TILE_SIZE, minX: 48 * TILE_SIZE, maxX: 72 * TILE_SIZE, speed: 22, phase: 1.7, pal: 2 },
      { y: 28.55 * TILE_SIZE, minX: 8 * TILE_SIZE, maxX: 38 * TILE_SIZE, speed: 26, phase: 3.2, pal: 3 },
      { y: 37.4 * TILE_SIZE, minX: 18 * TILE_SIZE, maxX: 41 * TILE_SIZE, speed: 21, phase: 4.5, pal: 4 },
      { y: 52.5 * TILE_SIZE, minX: 20 * TILE_SIZE, maxX: 36 * TILE_SIZE, speed: 19, phase: 2.3, pal: 5 },
    ];
    for (const st of strollerRoutes) {
      const span = st.maxX - st.minX;
      const cycle = ((state.timeSec * st.speed + st.phase * 180) % (span * 2));
      const goingRight = cycle <= span;
      const sx = goingRight ? st.minX + cycle : st.maxX - (cycle - span);
      const pal = CHARACTER_PALETTES[st.pal % CHARACTER_PALETTES.length];
      list.push({
        y: st.y,
        draw: () => {
          this.atlas.drawCharacter(
            ctx,
            sx,
            st.y,
            goingRight ? 'right' : 'left',
            state.timeSec * 4 + st.phase,
            pal,
            0.84
          );
        },
      });
    }

    for (const c of state.customers) {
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
          this.atlas.drawCharacter(ctx, c.x, c.y, c.dir, c.walkFrame, pal, 0.86);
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
            0.88
          );

          // Police cap + silver badge + optional siren flash
          ctx.save();
          ctx.fillStyle = '#0f2557';
          ctx.fillRect(cop.x - 6, cop.y - 25, 12, 4);
          ctx.fillStyle = '#1d4ed8';
          ctx.fillRect(cop.x - 5, cop.y - 27, 10, 3);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(cop.x - 1.5, cop.y - 26, 3, 2);
          if (cop.alertTimer > 0) {
            const sirenRed = Math.floor(state.timeSec * 10) % 2 === 0;
            ctx.fillStyle = sirenRed ? 'rgba(239, 68, 68, 0.85)' : 'rgba(59, 130, 246, 0.85)';
            ctx.beginPath();
            ctx.arc(cop.x, cop.y - 30, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          if (cop.state === 'INSPECTING') {
            // Animated inspection scanner ring around player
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
            wy: cop.y - 38,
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
            0.88
          );

          // Dark beanie/mask + cardboard box while fleeing
          ctx.save();
          ctx.fillStyle = '#090b0f';
          ctx.fillRect(thief.x - 5.5, thief.y - 28, 11, 5);
          if (thief.state === 'FLEEING') {
            const boxX = thief.dir === 'left' ? thief.x - 13 : thief.dir === 'right' ? thief.x + 2 : thief.x - 6;
            const boxY = thief.y - 17 + Math.sin(thief.walkFrame) * 1.2;
            ctx.fillStyle = '#b47b44';
            ctx.fillRect(boxX, boxY, 12, 9);
            ctx.strokeStyle = '#6e4722';
            ctx.lineWidth = 1;
            ctx.strokeRect(boxX, boxY, 12, 9);
            ctx.fillStyle = '#e6c79c';
            ctx.fillRect(boxX + 4, boxY, 4, 9);
          } else {
            // Raised hands when caught/arrested
            ctx.fillStyle = '#18181b';
            ctx.fillRect(thief.x - 9, thief.y - 24, 3, 7);
            ctx.fillRect(thief.x + 6, thief.y - 24, 3, 7);
          }
          ctx.restore();

          const ownerPlot = state.plots.find((p) => p.plotId === thief.plotId);
          const nearPlayer = Math.hypot(state.player.x - thief.x, state.player.y - thief.y) < 260;
          if (thief.state === 'FLEEING' && (ownerPlot?.hasDetector || nearPlayer)) {
            tags.push({
              wx: thief.x,
              wy: thief.y - 38,
              text: ownerPlot?.hasDetector ? 'OĞRU! · Hehe...' : 'Hehe...',
              accent: '#ef4444',
              size: 'sm',
            });
          } else if (thief.state !== 'FLEEING') {
            tags.push({
              wx: thief.x,
              wy: thief.y - 38,
              text: thief.state === 'CAUGHT' ? 'Tutuldu!' : 'Həbs edildi',
              accent: '#f59e0b',
              size: 'sm',
            });
          }
        },
      });
    }

    for (const rp of state.remotePlayers) {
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
          const remoteStyleVariant = rp.isBot
            ? undefined
            : rp.skinId === 'magma_forger'
              ? 'FORGE'
              : rp.skinId === 'desert_sheikh'
                ? 'OASIS'
                : rp.skinId === 'gilded_emperor'
                  ? 'MARBLE'
                  : rp.skinId === 'apex_racer'
                    ? 'APEX'
                    : undefined;
          this.atlas.drawCharacter(
            ctx,
            rp.x,
            rp.y,
            rp.dir,
            rp.walkFrame,
            pal,
            0.88,
            skinObj?.badgeKind,
            remoteStyleVariant
          );
          const isFounderRemote =
            !rp.isBot &&
            (rp.skinId === 'founder_skin' || rp.name.trim().toLowerCase() === 'fazil');
          const isGithubRemote = !rp.isBot && rp.skinId === 'github_contrib';
          const isIdeaRemote = !rp.isBot && rp.skinId === 'idea_innovator';
          const remoteHatOffset =
            skinObj?.badgeKind === 'FOUNDER' ||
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
              : isGithubRemote
                ? `GH · ${safeRemoteName}`
                : isIdeaRemote
                  ? `✦ İDEYA · ${safeRemoteName}`
                  : `${rp.isBot ? '' : 'ONL · '}${safeRemoteName}`,
            accent: isFounderRemote
              ? '#ffbe2e'
              : isGithubRemote
                ? '#f0f6fc'
                : isIdeaRemote
                  ? '#fbbf24'
                  : rp.isBot
                    ? '#6c8299'
                    : '#2ea043',
            textColor: isFounderRemote
              ? '#ffe082'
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
        const playerSkin = getPlayerSkin(state.player.cosmetics?.equippedSkin);
        const selfStyleVariant =
          playerSkin.id === 'magma_forger'
            ? 'FORGE'
            : playerSkin.id === 'desert_sheikh'
              ? 'OASIS'
              : playerSkin.id === 'gilded_emperor'
                ? 'MARBLE'
                : playerSkin.id === 'apex_racer'
                  ? 'APEX'
                  : undefined;
        this.atlas.drawCharacter(
          ctx,
          state.player.x,
          state.player.y,
          state.player.dir,
          state.player.walkFrame,
          playerSkin.palette,
          0.9,
          playerSkin.badgeKind,
          selfStyleVariant,
          Boolean(state.isSitting)
        );
        if (state.isCallingPolice) {
          ctx.save();
          // Smartphone held to ear + pulsing radio waves
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(state.player.x + 5, state.player.y - 25, 3.5, 6);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(state.player.x + 5.6, state.player.y - 24, 2.3, 4);
          const wave = (state.timeSec * 3) % 1;
          ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - wave) * 0.9})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(state.player.x + 8, state.player.y - 23, 3 + wave * 7, -0.7, 0.7);
          ctx.stroke();
          ctx.restore();
        }
        const isFounderSelf =
          playerSkin.id === 'founder_skin' ||
          state.player.name.trim().toLowerCase() === 'fazil';
        const isGithubSelf = playerSkin.id === 'github_contrib';
        const isIdeaSelf = playerSkin.id === 'idea_innovator';
        const selfHatOffset =
          playerSkin.badgeKind === 'FOUNDER' ||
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
            : isGithubSelf
              ? `GH · ${safeSelfName}`
              : isIdeaSelf
                ? `✦ İDEYA · ${safeSelfName}`
                : safeSelfName,
          accent: isFounderSelf
            ? '#ffbe2e'
            : isGithubSelf
              ? '#f0f6fc'
              : isIdeaSelf
                ? '#fbbf24'
                : '#d9822b',
          textColor: isFounderSelf
            ? '#ffe082'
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
    tags: ScreenTag[]
  ): void {
    for (const plot of state.plots) {
      const px = plot.x * TILE_SIZE;
      const py = plot.y * TILE_SIZE;
      const pw = plot.w * TILE_SIZE;
      const ph = plot.h * TILE_SIZE;
      const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
      const roofY = doorAtBottom ? py : py + TILE_SIZE;
      const roofH = ph - TILE_SIZE;

      // Exterior building drop shadow onto sidewalk
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fillRect(px + pw, py + 6, 7, ph - 2);
      ctx.fillRect(px + 6, py + ph, pw + 1, 5);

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

        // Exclusive roof emblem for Founder / GitHub / OG themes
        if (plot.themeId === 'founder_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0c1017';
          ctx.fillRect(cx - 22, cy - 16, 44, 32);
          ctx.strokeStyle = '#ffbe2e';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 22, cy - 16, 44, 32);
          ctx.fillStyle = '#ffbe2e';
          ctx.beginPath();
          ctx.moveTo(cx - 12, cy + 8);
          ctx.lineTo(cx - 12, cy - 5);
          ctx.lineTo(cx - 5, cy + 1);
          ctx.lineTo(cx, cy - 9);
          ctx.lineTo(cx + 5, cy + 1);
          ctx.lineTo(cx + 12, cy - 5);
          ctx.lineTo(cx + 12, cy + 8);
          ctx.closePath();
          ctx.fill();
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
        } else if (plot.themeId === 'og_pioneer_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0e1f26';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 16);
          ctx.lineTo(cx + 18, cy);
          ctx.lineTo(cx, cy + 16);
          ctx.lineTo(cx - 18, cy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#4fd1c5';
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
            : plot.themeId === 'github_hq'
              ? '#f0f6fc'
              : plot.themeId === 'og_pioneer_hq'
                ? '#4fd1c5'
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
                            : '#526275';
        ctx.lineWidth =
          plot.themeId === 'founder_hq' ||
          plot.themeId === 'github_hq' ||
          plot.themeId === 'winter_frost_hq' ||
          plot.themeId === 'idea_studio_hq' ||
          plot.themeId === 'volcanic_forge' ||
          plot.themeId === 'dune_oasis' ||
          plot.themeId === 'solar_marble' ||
          plot.themeId === 'carbon_apex'
            ? 2
            : 1.2;
        ctx.strokeRect(px + 0.6, roofY + 0.6, pw - 1.2, roofH - 1.2);
        ctx.restore();
      }

      // Crisp Signboard queued in native screen space
      const signY = doorAtBottom ? py + ph + 10 : py - 12;
      const label = plot.ownerId
        ? censorProfanity(plot.branchName.replace(/^Mərkəz\s+/i, ''))
        : `İcarə · ${plot.rentPerDay} ₼`;

      tags.push({
        wx: px + pw / 2,
        wy: signY,
        text: label,
        accent: plot.isPlayerOwned ? '#d9822b' : plot.ownerId ? '#2ea043' : '#64748b',
        textColor: plot.isPlayerOwned ? '#ffd48a' : '#e6edf3',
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
    const pulse = 0.6 + Math.sin(timeSec * 6) * 0.28;
    const hw = target.type === 'BENCH_REST' ? 20 : 14;
    const hh = target.type === 'BENCH_REST' ? 13 : 14;
    ctx.save();
    this.roundRectPath(ctx, target.x - hw, target.y - hh, hw * 2, hh * 2, 6);
    ctx.fillStyle = `rgba(217, 130, 43, ${pulse * 0.16})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(217, 130, 43, ${pulse})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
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

  private getGpsRoute(state: RenderContextState): { points: Array<{ x: number; y: number }>; meters: number } {
    const wp = state.activeWaypoint;
    if (!wp) {
      this.gpsCacheKey = '';
      this.gpsRoutePoints = [];
      return { points: [], meters: 0 };
    }

    const ptx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(state.player.x / TILE_SIZE)));
    const pty = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(state.player.y / TILE_SIZE)));
    const gtxRaw = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(wp.x / TILE_SIZE)));
    const gtyRaw = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(wp.y / TILE_SIZE)));

    const key = `${ptx},${pty}->${gtxRaw},${gtyRaw}`;
    if (key !== this.gpsCacheKey) {
      this.gpsCacheKey = key;
      this.gpsRoutePoints = this.computeTileRoute(state, ptx, pty, gtxRaw, gtyRaw);
    }

    const points: Array<{ x: number; y: number }> = [
      { x: state.player.x, y: state.player.y },
      ...this.gpsRoutePoints,
      { x: wp.x, y: wp.y },
    ];

    let pxDist = 0;
    for (let i = 1; i < points.length; i++) {
      pxDist += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return { points, meters: Math.max(1, Math.round(pxDist / 24)) };
  }

  private computeTileRoute(
    state: RenderContextState,
    sx: number,
    sy: number,
    gxRaw: number,
    gyRaw: number
  ): Array<{ x: number; y: number }> {
    const solid = state.map.solid;
    const tiles = state.map.tiles;

    let gx = gxRaw;
    let gy = gyRaw;
    if (solid[gy]?.[gx]) {
      let bestDist = Infinity;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = gxRaw + dx;
          const ny = gyRaw + dy;
          if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
          if (!solid[ny][nx]) {
            const d = dx * dx + dy * dy;
            if (d < bestDist) {
              bestDist = d;
              gx = nx;
              gy = ny;
            }
          }
        }
      }
    }

    const total = MAP_COLS * MAP_ROWS;
    const startIdx = sy * MAP_COLS + sx;
    const goalIdx = gy * MAP_COLS + gx;
    if (startIdx === goalIdx) return [];

    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const open: number[] = [startIdx];

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(gx - sx, gy - sy);

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ];

    let found = false;
    while (open.length > 0) {
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i;
      }
      const cur = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();

      if (cur === goalIdx) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cx = cur % MAP_COLS;
      const cy = Math.floor(cur / MAP_COLS);

      for (const [dx, dy, baseStep] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
        const nIdx = ny * MAP_COLS + nx;
        if (closed[nIdx]) continue;
        if (solid[ny][nx] && nIdx !== goalIdx) continue;
        if (dx !== 0 && dy !== 0 && (solid[cy][nx] || solid[ny][cx])) continue;

        const t = tiles[ny][nx];
        const weight = t === 1 ? 1.24 : t === 0 ? 1.12 : 1.0;
        const tentative = gScore[cur] + baseStep * weight;
        if (tentative < gScore[nIdx]) {
          cameFrom[nIdx] = cur;
          gScore[nIdx] = tentative;
          fScore[nIdx] = tentative + Math.hypot(gx - nx, gy - ny);
          open.push(nIdx);
        }
      }
    }

    if (!found) return [];

    const rawTiles: Array<{ tx: number; ty: number }> = [];
    let c = goalIdx;
    while (c !== -1 && c !== startIdx) {
      rawTiles.push({ tx: c % MAP_COLS, ty: Math.floor(c / MAP_COLS) });
      c = cameFrom[c];
    }
    rawTiles.reverse();

    // Remove intermediate collinear points for crisp route segments
    const simplified: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < rawTiles.length; i++) {
      const prev = rawTiles[i - 1];
      const curr = rawTiles[i];
      const next = rawTiles[i + 1];
      if (prev && next && curr.tx - prev.tx === next.tx - curr.tx && curr.ty - prev.ty === next.ty - curr.ty) {
        continue;
      }
      simplified.push({
        x: curr.tx * TILE_SIZE + TILE_SIZE / 2,
        y: curr.ty * TILE_SIZE + TILE_SIZE / 2,
      });
    }
    return simplified;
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

    // Soft ground glow
    tracePath();
    ctx.strokeStyle = wp.color;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 7;
    ctx.stroke();

    // Crisp animated dashed route line
    tracePath();
    ctx.globalAlpha = 0.86;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -state.timeSec * 30;
    ctx.stroke();
    ctx.setLineDash([]);

    // Directional chevrons spaced along route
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

  private drawWaypointBeacon(
    ctx: CanvasRenderingContext2D,
    wp: { label: string; x: number; y: number; color: string } | null | undefined,
    timeSec: number
  ): void {
    if (!wp) return;
    const pulse = (timeSec * 1.4) % 1;
    const r = 8 + pulse * 24;
    ctx.save();

    // Expanding radar ring
    ctx.strokeStyle = wp.color;
    ctx.globalAlpha = (1 - pulse) * 0.85;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, r, 0, Math.PI * 2);
    ctx.stroke();

    // Outer halo + crisp pin core
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = wp.color;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.98;
    ctx.fillStyle = wp.color;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 2.2, 0, Math.PI * 2);
    ctx.fill();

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
    ctx.font = "600 11.5px 'Segoe UI', system-ui, sans-serif";
    const lw = Math.ceil(ctx.measureText(labelText).width);
    ctx.font = "700 11px 'Consolas', 'Segoe UI', monospace";
    const dw = Math.ceil(ctx.measureText(distText).width);

    const boxW = lw + dw + 64;
    const boxH = 26;
    const marginX = Math.ceil(boxW / 2) + 12;
    const marginTop = 52;
    const marginBot = 58;
    let clampedX = Math.max(marginX, Math.min(viewW - marginX, sx));
    let clampedY = Math.max(marginTop, Math.min(viewH - marginBot, sy - 22));

    // Avoid overlapping top-right minimap
    if (clampedX + boxW / 2 > viewW - 186 && clampedY - boxH / 2 < 194) {
      clampedY = 204;
    }

    const angle = Math.atan2(dy, dx);
    const bx = Math.round(clampedX - boxW / 2);
    const by = Math.round(clampedY - boxH / 2);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    this.roundRectPath(ctx, bx, by, boxW, boxH, 13);
    ctx.fillStyle = 'rgba(13, 18, 24, 0.92)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = wp.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Tinted circle + directional arrow
    ctx.save();
    ctx.translate(bx + 14, by + boxH / 2);
    ctx.fillStyle = wp.color;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-3.5, -3.8);
    ctx.lineTo(-1.8, 0);
    ctx.lineTo(-3.5, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Label
    ctx.font = "600 11.5px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = '#e6edf3';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, bx + 27, by + boxH / 2 + 0.5);

    // Distance chip on right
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

  private drawNightLighting(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const m = state.gameMinutes;
    let darkness = 0;
    let warmTint = 0;

    // Smooth 24-hour cycle: dawn (05:00-08:00), day (08:00-17:00), golden hour/dusk (17:00-19:30), night (19:30-05:00)
    if (m >= 1020 && m < 1170) {
      // 17:00 -> 19:30 sunset transition
      const t = (m - 1020) / 150;
      warmTint = Math.sin(t * Math.PI) * 0.16;
      darkness = t * t * 0.50;
    } else if (m >= 1170 || m < 300) {
      // 19:30 -> 05:00 full night
      darkness = 0.50;
    } else if (m >= 300 && m < 480) {
      // 05:00 -> 08:00 sunrise transition
      const t = (m - 300) / 180;
      darkness = (1 - t) * (1 - t) * 0.50;
      warmTint = Math.sin(t * Math.PI) * 0.12;
    }

    if (darkness <= 0.01 && warmTint <= 0.01) return;

    ctx.save();
    if (warmTint > 0.01) {
      ctx.fillStyle = `rgba(217, 119, 46, ${warmTint.toFixed(3)})`;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }
    if (darkness > 0.01) {
      ctx.fillStyle = `rgba(6, 10, 18, ${darkness.toFixed(3)})`;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    const lampStrength = Math.min(1, darkness * 1.9);
    if (lampStrength <= 0.02) {
      ctx.restore();
      return;
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const p of state.map.props) {
      if (p.kind === 'LAMP') {
        const lx = p.tx * TILE_SIZE + 16;
        const ly = p.ty * TILE_SIZE + 16;
        const flicker = 0.94 + Math.sin(state.timeSec * 3.2 + p.tx * 1.7 + p.ty) * 0.06;
        const grad = ctx.createRadialGradient(lx, ly, 4, lx, ly, 88);
        grad.addColorStop(0, `rgba(242, 186, 92, ${(lampStrength * 0.32 * flicker).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(242, 186, 92, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, 88, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const plot of state.plots) {
      if (!plot.ownerId) continue;
      const cx = (plot.x + plot.w / 2) * TILE_SIZE;
      const cy = (plot.y + plot.h / 2) * TILE_SIZE;
      const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, plot.w * 24);
      grad.addColorStop(0, `rgba(230, 195, 130, ${(lampStrength * 0.22).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(230, 195, 130, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, plot.w * 24, 0, Math.PI * 2);
      ctx.fill();

      // Warm storefront glass spill onto sidewalk for active shops
      const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
      const doorY = doorAtBottom ? (plot.y + plot.h) * TILE_SIZE + 8 : plot.y * TILE_SIZE - 8;
      const spill = ctx.createRadialGradient(cx, doorY, 4, cx, doorY, 54);
      spill.addColorStop(
        0,
        plot.isPlayerOwned
          ? `rgba(217, 130, 43, ${(lampStrength * 0.24).toFixed(3)})`
          : `rgba(88, 166, 255, ${(lampStrength * 0.16).toFixed(3)})`
      );
      spill.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = spill;
      ctx.beginPath();
      ctx.arc(cx, doorY, 54, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAmbientMotes(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const isNight = state.gameMinutes >= 1080 || state.gameMinutes < 420;
    const minX = state.cameraX - 680;
    const minY = state.cameraY - 420;
    ctx.save();
    for (let i = 0; i < 16; i++) {
      const mx = minX + ((i * 197 + state.timeSec * (isNight ? 10 : 18)) % 1360);
      const my =
        minY +
        ((i * 131 + Math.sin(state.timeSec * 0.9 + i) * 26 + state.timeSec * 6) % 840);
      const alpha = (0.25 + 0.25 * Math.sin(state.timeSec * 2.2 + i * 1.4)) * (isNight ? 1.15 : 0.75);
      ctx.fillStyle = isNight
        ? `rgba(255, 214, 130, ${alpha})`
        : `rgba(226, 232, 240, ${alpha * 0.65})`;
      ctx.beginPath();
      ctx.arc(mx, my, isNight ? 1.6 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Native 1:1 Screen-Space Typography: razor-sharp at ANY zoom or Windows DPI scale!
  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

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
      ctx.font = isSign
        ? "600 11.5px 'Segoe UI', system-ui, sans-serif"
        : isMd
          ? "600 11px 'Segoe UI', system-ui, sans-serif"
          : "600 10.5px 'Segoe UI', system-ui, sans-serif";

      const padX = isSign ? 10 : isMd ? 9 : 7;
      const h = isSign ? 21 : isMd ? 19 : 16;
      const hasDot = !isSign && !isMd;
      const dotSpace = hasDot ? 7 : 0;
      const w = Math.max(t.minWidth ?? 0, Math.ceil(ctx.measureText(t.text).width + padX * 2 + dotSpace));
      const left = Math.round(sx - w / 2);
      const top = Math.round(sy - h / 2);
      const radius = isSign ? 5 : isMd ? 9 : 8;

      // Soft ground drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      this.roundRectPath(ctx, left, top + 1.5, w, h, radius);
      ctx.fill();

      // Warm translucent plate tailored by tag kind
      if (isSign) {
        ctx.fillStyle = t.bg ?? 'rgba(18, 22, 29, 0.92)';
        this.roundRectPath(ctx, left, top, w, h, radius);
        ctx.fill();
        ctx.strokeStyle = t.accent;
        ctx.lineWidth = 1;
        ctx.stroke();
        // Subtle top inner sheen
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillRect(left + 4, top + 1.5, w - 8, 1);
      } else if (isMd) {
        // Street / district sign pill
        ctx.fillStyle = 'rgba(15, 20, 27, 0.84)';
        this.roundRectPath(ctx, left, top, w, h, radius);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        // Player nametag / micro-label pill with subtle status dot
        ctx.fillStyle = t.bg ?? 'rgba(12, 16, 22, 0.78)';
        this.roundRectPath(ctx, left, top, w, h, radius);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = t.accent;
        ctx.beginPath();
        ctx.arc(left + padX + 1.5, top + h / 2, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp native text
      ctx.fillStyle = t.textColor ?? '#eef2f6';
      ctx.fillText(t.text, sx + (hasDot ? 3.5 : 0), top + h / 2 + 0.5);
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

    const ws = MAP_ZONES[0];
    ctx.fillStyle = '#4b8bbe';
    ctx.fillRect(ws.x * TILE_SIZE * sx, ws.y * TILE_SIZE * sy, ws.w * TILE_SIZE * sx, ws.h * TILE_SIZE * sy);

    if (state.shadyActive) {
      ctx.fillStyle = '#da3633';
      ctx.fillRect(8 * TILE_SIZE * sx - 2, 46 * TILE_SIZE * sy - 2, 5, 5);
    }

    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (park) {
      ctx.fillStyle = '#245432';
      ctx.fillRect(
        park.x * TILE_SIZE * sx,
        park.y * TILE_SIZE * sy,
        park.w * TILE_SIZE * sx,
        park.h * TILE_SIZE * sy
      );
      ctx.strokeStyle = '#3fb950';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        park.x * TILE_SIZE * sx,
        park.y * TILE_SIZE * sy,
        park.w * TILE_SIZE * sx,
        park.h * TILE_SIZE * sy
      );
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

    // Live GPS route & destination pin on minimap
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

    // Player dot on minimap
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(state.player.x * sx, state.player.y * sy, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0b0e12';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}
